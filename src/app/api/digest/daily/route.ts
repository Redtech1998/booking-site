import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { Booking, StaffMember, StudioActivityLog } from "@/types";
import { STAFF as SEED_STAFF } from "@/data/seed";
import {
  isMongoConfigured,
  fetchBookingsFromMongo,
  fetchStaffFromMongo,
  fetchActivitiesFromMongo,
  fetchStudioSettingsFromMongo,
  saveStudioSettingsToMongo,
} from "@/lib/mongodb";
import { dispatchDailyDigestEmails, DigestMode, getIstHourMinute } from "@/lib/dailyDigest";
import { isAuthorizedStudioRequest, unauthorizedStudioResponse } from "@/lib/studioAuth";

function loadJson<T>(filename: string, fallback: T): T {
  try {
    const p = path.join(process.cwd(), "src/data", filename);
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, "utf-8")) as T;
    }
  } catch {}
  return fallback;
}

function isDigestAuthorized(req: NextRequest): boolean {
  if (isAuthorizedStudioRequest(req)) return true;
  if (req.headers.get("x-vercel-cron")) return true;
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && req.headers.get("authorization") === `Bearer ${cronSecret}`) return true;
  return false;
}

async function runDigest(modeParam: string | null, force = false) {
  const { hour, minute, ymd } = getIstHourMinute();

  let bookings: Booking[] = [];
  let staff: StaffMember[] = [];
  let activities: StudioActivityLog[] = [];
  let settings: any = { id: "default" };

  if (isMongoConfigured()) {
    const [mb, ms, ma, mst] = await Promise.all([
      fetchBookingsFromMongo().catch(() => null),
      fetchStaffFromMongo().catch(() => null),
      fetchActivitiesFromMongo(250).catch(() => null),
      fetchStudioSettingsFromMongo().catch(() => null),
    ]);
    bookings = mb || loadJson<Booking[]>("bookings-live.json", []);
    staff = ms || loadJson<StaffMember[]>("staff-live.json", SEED_STAFF);
    activities = ma || loadJson<StudioActivityLog[]>("activities-live.json", []);
    if (mst) settings = mst;
  } else {
    bookings = loadJson<Booking[]>("bookings-live.json", []);
    staff = loadJson<StaffMember[]>("staff-live.json", SEED_STAFF);
    activities = loadJson<StudioActivityLog[]>("activities-live.json", []);
  }

  let resolvedMode: DigestMode | null =
    modeParam === "morning" || modeParam === "evening" ? modeParam : null;

  // Auto mode checks current IST clock (Morning >= 09:30 & < 14:00, Evening >= 20:30)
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

  if (isMongoConfigured()) {
    const updatedSettings = {
      ...settings,
      ...(resolvedMode === "morning"
        ? { lastMorningDigestDate: ymd }
        : { lastEveningDigestDate: ymd }),
    };
    delete updatedSettings.id;
    await saveStudioSettingsToMongo(updatedSettings).catch(() => false);
  }

  return NextResponse.json({ success: true, skipped: false, ...result });
}

export async function GET(req: NextRequest) {
  if (!isDigestAuthorized(req)) return unauthorizedStudioResponse();
  const mode = req.nextUrl.searchParams.get("mode");
  const force = req.nextUrl.searchParams.get("force") === "true";
  return runDigest(mode, force);
}

export async function POST(req: NextRequest) {
  if (!isDigestAuthorized(req)) return unauthorizedStudioResponse();
  const body = await req.json().catch(() => ({}));
  const mode = typeof body?.mode === "string" ? body.mode : null;
  const force = body?.force !== false; // Manual POST forces immediate send by default
  return runDigest(mode, force);
}
