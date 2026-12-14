import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { Booking, StaffMember, StudioActivityLog } from "@/types";
import {
  isMongoConfigured,
  fetchBookingsFromMongo,
  fetchStaffFromMongo,
  fetchActivitiesFromMongo,
  fetchStudioSettingsFromMongo,
  saveStudioSettingsToMongo,
} from "@/lib/mongodb";
import { getInitialSeedStaff } from "@/lib/serverSeed";
import { dispatchDailyDigestEmails, DigestMode, getIstHourMinute } from "@/lib/dailyDigest";
import { unauthorizedStudioResponse } from "@/lib/studioAuth";
import { resolveStudioActor } from "@/lib/studioServerAuth";

const SETTINGS_FILE = path.join(process.cwd(), "src/data/studio-settings-live.json");
const SETTINGS_TMP = "/tmp/rse_studio_settings_live.json";

function loadJson<T>(filename: string, fallback: T): T {
  for (const base of [path.join(process.cwd(), "src/data", filename), `/tmp/rse_${filename.replace("-live.json", "_live.json")}`]) {
    try {
      if (fs.existsSync(base)) {
        return JSON.parse(fs.readFileSync(base, "utf-8")) as T;
      }
    } catch {}
  }
  return fallback;
}

function saveLocalSettings(settings: any) {
  for (const file of [SETTINGS_FILE, SETTINGS_TMP]) {
    try {
      fs.writeFileSync(file, JSON.stringify(settings, null, 2), "utf-8");
    } catch {}
  }
}

async function isDigestAuthorized(req: NextRequest): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && req.headers.get("authorization") === `Bearer ${cronSecret}`) {
    return true;
  }
  const actor = await resolveStudioActor(req);
  if (actor && (actor.isSuperAdmin || actor.perms.canManageSettings || actor.perms.canViewAllBookings)) {
    return true;
  }
  return false;
}

async function runDigest(modeParam: string | null, force = false) {
  const { hour, minute, ymd } = getIstHourMinute();

  let bookings: Booking[] = [];
  let staff: StaffMember[] = [];
  let activities: StudioActivityLog[] = [];
  let settings: any = loadJson("studio-settings-live.json", { id: "default" });

  if (isMongoConfigured()) {
    const [mb, ms, ma, mst] = await Promise.all([
      fetchBookingsFromMongo().catch(() => null),
      fetchStaffFromMongo().catch(() => null),
      fetchActivitiesFromMongo(250).catch(() => null),
      fetchStudioSettingsFromMongo().catch(() => null),
    ]);
    bookings = mb || loadJson<Booking[]>("bookings-live.json", []);
    staff = ms || loadJson<StaffMember[]>("staff-live.json", getInitialSeedStaff());
    activities = ma || loadJson<StudioActivityLog[]>("activities-live.json", []);
    if (mst) settings = mst;
  } else {
    bookings = loadJson<Booking[]>("bookings-live.json", []);
    staff = loadJson<StaffMember[]>("staff-live.json", getInitialSeedStaff());
    activities = loadJson<StudioActivityLog[]>("activities-live.json", []);
  }

  let resolvedMode: DigestMode | null =
    modeParam === "morning" || modeParam === "evening" ? modeParam : null;

  if (!resolvedMode) {
    const totalMinutes = hour * 60 + minute;
    if (totalMinutes >= 9 * 60 + 30 && totalMinutes < 14 * 60 && settings.lastMorningDigestDate !== ymd) {
      resolvedMode = "morning";
    } else if (totalMinutes >= 20 * 60 + 30 && settings.lastEveningDigestDate !== ymd) {
      resolvedMode = "evening";
    }
  }

  if (!resolvedMode) {
    return NextResponse.json({
      success: true,
      skipped: true,
      reason: "Already sent today or outside scheduled window",
      dateIst: ymd,
    });
  }

  if (!force) {
    if (resolvedMode === "morning" && settings.lastMorningDigestDate === ymd) {
      return NextResponse.json({ success: true, skipped: true, mode: "morning", dateIst: ymd });
    }
    if (resolvedMode === "evening" && settings.lastEveningDigestDate === ymd) {
      return NextResponse.json({ success: true, skipped: true, mode: "evening", dateIst: ymd });
    }
  }

  const result = await dispatchDailyDigestEmails({
    mode: resolvedMode,
    bookings,
    staff,
    activities,
  });

  const updatedSettings = {
    ...settings,
    id: "default",
    ...(resolvedMode === "morning"
      ? { lastMorningDigestDate: ymd }
      : { lastEveningDigestDate: ymd }),
    updatedAt: new Date().toISOString(),
  };

  if (isMongoConfigured()) {
    const copy = { ...updatedSettings };
    delete copy.id;
    await saveStudioSettingsToMongo(copy).catch(() => false);
  }
  saveLocalSettings(updatedSettings);

  return NextResponse.json({ success: true, skipped: false, ...result });
}

export async function GET(req: NextRequest) {
  if (!(await isDigestAuthorized(req))) return unauthorizedStudioResponse();
  const mode = req.nextUrl.searchParams.get("mode");
  const force = req.nextUrl.searchParams.get("force") === "true";
  return runDigest(mode, force);
}

export async function POST(req: NextRequest) {
  if (!(await isDigestAuthorized(req))) return unauthorizedStudioResponse();
  const body = await req.json().catch(() => ({}));
  const mode = typeof body?.mode === "string" ? body.mode : null;
  const force = body?.force !== false;
  return runDigest(mode, force);
}
