import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { AttendanceRecord } from "@/types";
import {
  isMongoConfigured,
  fetchAttendanceFromMongo,
  saveAttendanceRecordToMongo,
} from "@/lib/mongodb";
import { getStudioCorsHeaders } from "@/lib/studioAuth";
import { requireStudioPermission } from "@/lib/studioServerAuth";

const DATA_FILE = path.join(process.cwd(), "src/data/attendance-live.json");
const TMP_FILE = "/tmp/rse_attendance_live.json";

function loadStoredAttendance(): AttendanceRecord[] {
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

function saveAttendance(records: AttendanceRecord[]) {
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      fs.writeFileSync(file, JSON.stringify(records, null, 2), "utf-8");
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
  const canViewAll = actor.isSuperAdmin || actor.perms.canManageStaffAndSalary || actor.perms.canViewAllBookings;

  if (isMongoConfigured()) {
    try {
      const mongoAttendance = await fetchAttendanceFromMongo();
      if (mongoAttendance) {
        saveAttendance(mongoAttendance);
        const out = canViewAll ? mongoAttendance : mongoAttendance.filter((a) => a.staffId === actor.staffId);
        return NextResponse.json(
          { attendance: out, count: out.length, source: "mongodb" },
          { headers: cors }
        );
      }
    } catch (_) {}
  }

  const local = loadStoredAttendance();
  const out = canViewAll ? local : local.filter((a) => a.staffId === actor.staffId);
  return NextResponse.json({ attendance: out, count: out.length, source: "local" }, { headers: cors });
}

export async function POST(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, OPTIONS");
  const auth = await requireStudioPermission(req, undefined, cors);
  if (!auth.ok) return auth.response;
  const { actor } = auth;

  try {
    const record: AttendanceRecord = await req.json();
    if (!record || !record.id || !record.staffId) {
      return NextResponse.json({ error: "Invalid attendance record" }, { status: 400, headers: cors });
    }

    if (record.staffId !== actor.staffId && !actor.isSuperAdmin && !actor.perms.canManageStaffAndSalary) {
      return NextResponse.json({ error: "Permission denied for another staff attendance." }, { status: 403, headers: cors });
    }

    let savedToMongo = false;
    if (isMongoConfigured()) {
      savedToMongo = await saveAttendanceRecordToMongo(record).catch(() => false);
    }

    const current = loadStoredAttendance();
    const idx = current.findIndex((a) => a.id === record.id);
    if (idx >= 0) current[idx] = record;
    else current.unshift(record);
    saveAttendance(current);

    return NextResponse.json({ success: true, record, savedToMongo }, { headers: cors });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save attendance" },
      { status: 500, headers: cors }
    );
  }
}
