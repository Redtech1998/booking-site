import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { LeaveRequest } from "@/types";
import { isMongoConfigured, fetchLeavesFromMongo, saveLeaveToMongo } from "@/lib/mongodb";
import { getStudioCorsHeaders } from "@/lib/studioAuth";
import { requireStudioPermission } from "@/lib/studioServerAuth";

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
      const mongoLeaves = await fetchLeavesFromMongo();
      if (mongoLeaves && Array.isArray(mongoLeaves)) {
        saveLeaves(mongoLeaves);
        const out = canViewAll ? mongoLeaves : mongoLeaves.filter((l) => l.staffId === actor.staffId);
        return NextResponse.json(
          { leaves: out, count: out.length, source: "mongodb" },
          { headers: cors }
        );
      }
    } catch (_) {}
  }

  const local = loadStoredLeaves();
  const out = canViewAll ? local : local.filter((l) => l.staffId === actor.staffId);
  return NextResponse.json({ leaves: out, count: out.length, source: "local" }, { headers: cors });
}

export async function POST(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, OPTIONS");
  const auth = await requireStudioPermission(req, undefined, cors);
  if (!auth.ok) return auth.response;
  const { actor } = auth;

  try {
    const leave: LeaveRequest = await req.json();
    if (!leave || !leave.id || !leave.staffId) {
      return NextResponse.json(
        { error: "Invalid leave record. id and staffId required." },
        { status: 400, headers: cors }
      );
    }

    const canManageLeaves = actor.isSuperAdmin || actor.perms.canManageStaffAndSalary;
    if (!canManageLeaves) {
      if (leave.staffId !== actor.staffId) {
        return NextResponse.json({ error: "Cannot submit leave for another staff member." }, { status: 403, headers: cors });
      }
      // Prevent self-approval of leave requests
      leave.status = "pending";
      delete leave.reviewedAt;
      delete leave.adminComment;
    }

    let savedToMongo = false;
    if (isMongoConfigured()) {
      savedToMongo = await saveLeaveToMongo(leave).catch(() => false);
    }

    const current = loadStoredLeaves();
    const idx = current.findIndex((l) => l.id === leave.id);
    if (idx >= 0) current[idx] = leave;
    else current.unshift(leave);
    saveLeaves(current);

    return NextResponse.json(
      { success: true, leave, savedToMongo },
      { status: 200, headers: cors }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save leave request" },
      { status: 500, headers: cors }
    );
  }
}
