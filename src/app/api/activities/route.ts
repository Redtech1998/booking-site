import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { StudioActivityLog } from "@/types";
import { isMongoConfigured, fetchActivitiesFromMongo, saveActivityToMongo } from "@/lib/mongodb";
import { getStudioCorsHeaders } from "@/lib/studioAuth";
import { requireStudioPermission } from "@/lib/studioServerAuth";

const DATA_FILE = path.join(process.cwd(), "src/data/activities-live.json");
const TMP_FILE = "/tmp/rse_activities_live.json";

function loadLocalActivities(): StudioActivityLog[] {
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, "utf-8"));
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
  }
  return [];
}

function saveLocalActivities(items: StudioActivityLog[]) {
  const trimmed = items.slice(0, 300);
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      fs.writeFileSync(file, JSON.stringify(trimmed, null, 2), "utf-8");
    } catch (_) {}
  }
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 200,
    headers: getStudioCorsHeaders(req, "GET, POST, OPTIONS"),
  });
}

export async function GET(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, OPTIONS");
  const auth = await requireStudioPermission(req, undefined, cors);
  if (!auth.ok) return auth.response;
  const { actor } = auth;
  const canViewAll = actor.isSuperAdmin || actor.perms.canViewAllBookings;

  const filterList = (list: StudioActivityLog[]) =>
    canViewAll
      ? list
      : list.filter(
          (a) => a.targetStaffId === actor.staffId || a.actorId === actor.staffId
        );

  if (isMongoConfigured()) {
    try {
      const mongoActivities = await fetchActivitiesFromMongo(250);
      if (mongoActivities && Array.isArray(mongoActivities)) {
        saveLocalActivities(mongoActivities);
        const filtered = filterList(mongoActivities);
        return NextResponse.json(
          { activities: filtered, count: filtered.length, source: "mongodb" },
          { headers: cors }
        );
      }
    } catch (_) {}
  }

  const filtered = filterList(loadLocalActivities());
  return NextResponse.json(
    { activities: filtered, count: filtered.length, source: "local" },
    { headers: cors }
  );
}

export async function POST(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, OPTIONS");
  const auth = await requireStudioPermission(req, undefined, cors);
  if (!auth.ok) return auth.response;

  try {
    const entry: StudioActivityLog = await req.json();
    if (!entry || !entry.id || !entry.title) {
      return NextResponse.json({ error: "Invalid activity entry" }, { status: 400, headers: cors });
    }

    let savedToMongo = false;
    if (isMongoConfigured()) {
      savedToMongo = await saveActivityToMongo(entry).catch(() => false);
    }

    const current = loadLocalActivities().filter((a) => a.id !== entry.id);
    saveLocalActivities([entry, ...current]);

    return NextResponse.json({ success: true, activity: entry, savedToMongo }, { headers: cors });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to log activity" },
      { status: 500, headers: cors }
    );
  }
}
