import { NextRequest, NextResponse } from "next/server";
import { LeaveRequest } from "@/types";
import fs from "fs";
import path from "path";
import { isMongoConfigured, fetchLeavesFromMongo, saveLeaveToMongo } from "@/lib/mongodb";
import { isAuthorizedStudioRequest, unauthorizedStudioResponse } from "@/lib/studioAuth";

const DATA_FILE = path.join(process.cwd(), "src/data/leaves-live.json");
const TMP_FILE = "/tmp/rse_leaves_live.json";

function loadStoredLeaves(): LeaveRequest[] {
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

function saveLeaves(list: LeaveRequest[]) {
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      fs.writeFileSync(file, JSON.stringify(list, null, 2), "utf-8");
    } catch (_) {}
  }
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  if (!isAuthorizedStudioRequest(req)) return unauthorizedStudioResponse(CORS_HEADERS);
  if (isMongoConfigured()) {
    try {
      const mongoLeaves = await fetchLeavesFromMongo();
      if (mongoLeaves && Array.isArray(mongoLeaves)) {
        saveLeaves(mongoLeaves);
        return NextResponse.json(
          { leaves: mongoLeaves, count: mongoLeaves.length, source: "mongodb" },
          { headers: CORS_HEADERS }
        );
      }
    } catch (_) {}
  }

  const local = loadStoredLeaves();
  return NextResponse.json(
    { leaves: local, count: local.length, source: "local" },
    { headers: CORS_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedStudioRequest(req)) return unauthorizedStudioResponse(CORS_HEADERS);
  try {
    const leave: LeaveRequest = await req.json();
    if (!leave || !leave.id || !leave.staffId) {
      return NextResponse.json(
        { error: "Invalid leave record. id and staffId required." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    let savedToMongo = false;
    if (isMongoConfigured()) {
      savedToMongo = await saveLeaveToMongo(leave);
    }

    const current = loadStoredLeaves();
    const idx = current.findIndex((l) => l.id === leave.id);
    if (idx >= 0) current[idx] = leave;
    else current.unshift(leave);
    saveLeaves(current);

    return NextResponse.json(
      { success: true, leave, savedToMongo },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save leave request" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
