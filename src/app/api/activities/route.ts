import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { StudioActivityLog } from "@/types";
import {
  isMongoConfigured,
  fetchActivitiesFromMongo,
  saveActivityToMongo,
} from "@/lib/mongodb";
import { isAuthorizedStudioRequest, unauthorizedStudioResponse } from "@/lib/studioAuth";

const DATA_FILE = path.join(process.cwd(), "src/data/activities-live.json");
const TMP_FILE = "/tmp/rse_activities_live.json";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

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

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  if (!isAuthorizedStudioRequest(req)) {
    return unauthorizedStudioResponse(CORS_HEADERS);
  }

  if (isMongoConfigured()) {
    try {
      const mongoActivities = await fetchActivitiesFromMongo(250);
      if (mongoActivities && Array.isArray(mongoActivities)) {
        saveLocalActivities(mongoActivities);
        return NextResponse.json(
          { activities: mongoActivities, count: mongoActivities.length, source: "mongodb" },
          { headers: CORS_HEADERS }
        );
      }
    } catch (_) {}
  }

  const local = loadLocalActivities();
  return NextResponse.json(
    { activities: local, count: local.length, source: "local" },
    { headers: CORS_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedStudioRequest(req)) {
    return unauthorizedStudioResponse(CORS_HEADERS);
  }

  try {
    const entry: StudioActivityLog = await req.json();
    if (!entry || !entry.id || !entry.title) {
      return NextResponse.json(
        { error: "Invalid activity entry" },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    let savedToMongo = false;
    if (isMongoConfigured()) {
      savedToMongo = await saveActivityToMongo(entry);
    }

    const current = loadLocalActivities().filter((a) => a.id !== entry.id);
    saveLocalActivities([entry, ...current]);

    return NextResponse.json(
      { success: true, activity: entry, savedToMongo },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to log activity" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
