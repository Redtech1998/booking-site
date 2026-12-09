import { NextRequest, NextResponse } from "next/server";
import { StaffMember } from "@/types";
import { STAFF as SEED_STAFF } from "@/data/seed";
import fs from "fs";
import path from "path";
import {
  isMongoConfigured,
  fetchStaffFromMongo,
  saveStaffMemberToMongo,
  deleteStaffMemberFromMongo,
  syncAllStaffToMongo,
} from "@/lib/mongodb";
import { isAuthorizedStudioRequest, unauthorizedStudioResponse } from "@/lib/studioAuth";
import { hashPassword, isHashedPassword } from "@/lib/passwordHash";

const DATA_FILE = path.join(process.cwd(), "src/data/staff-live.json");
const TMP_FILE = "/tmp/rse_staff_live.json";

function loadStoredStaff(): StaffMember[] {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const data = fs.readFileSync(DATA_FILE, "utf-8");
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (_) {}

  try {
    if (fs.existsSync(TMP_FILE)) {
      const data = fs.readFileSync(TMP_FILE, "utf-8");
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (_) {}

  return [...SEED_STAFF];
}

function saveStaff(staffList: StaffMember[]) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(staffList, null, 2), "utf-8");
  } catch (_) {}
  try {
    fs.writeFileSync(TMP_FILE, JSON.stringify(staffList, null, 2), "utf-8");
  } catch (_) {}
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: CORS_HEADERS,
  });
}

function sanitizeStaff(staffList: StaffMember[]): StaffMember[] {
  return staffList.map((s) => ({ ...s, password: "" }));
}

// GET /api/staff -> returns all staff members with salaries from MongoDB Atlas (passwords stripped)
export async function GET(req: NextRequest) {
  if (!isAuthorizedStudioRequest(req)) return unauthorizedStudioResponse(CORS_HEADERS);
  if (isMongoConfigured()) {
    try {
      let mongoStaff = await fetchStaffFromMongo();
      if (!mongoStaff || mongoStaff.length === 0) {
        // Seed initial official team into MongoDB Atlas
        await syncAllStaffToMongo(SEED_STAFF);
        mongoStaff = SEED_STAFF;
      }
      if (mongoStaff && Array.isArray(mongoStaff) && mongoStaff.length > 0) {
        saveStaff(mongoStaff);
        return NextResponse.json(
          { staff: sanitizeStaff(mongoStaff), count: mongoStaff.length, source: "mongodb" },
          { headers: CORS_HEADERS }
        );
      }
    } catch (_) {}
  }

  const local = loadStoredStaff();
  return NextResponse.json(
    { staff: sanitizeStaff(local), count: local.length, source: "local" },
    { headers: CORS_HEADERS }
  );
}

// POST /api/staff -> update staff member, salary, or add new staff
export async function POST(req: NextRequest) {
  if (!isAuthorizedStudioRequest(req)) return unauthorizedStudioResponse(CORS_HEADERS);
  try {
    const body = await req.json();
    
    // Support either single member or bulk array
    if (Array.isArray(body)) {
      let savedToMongo = false;
      if (isMongoConfigured()) {
        try {
          savedToMongo = await syncAllStaffToMongo(body);
        } catch (_) {}
      }
      saveStaff(body);
      return NextResponse.json({ success: true, count: body.length, savedToMongo }, { headers: CORS_HEADERS });
    }

    const rawMember: StaffMember = body;
    if (!rawMember || !rawMember.id || !rawMember.name) {
      return NextResponse.json(
        { error: "Invalid staff member. ID and name required." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    // Preserve existing hashed password when admin edits profile/permissions without typing a new password
    const current = loadStoredStaff();
    const existingLocal = current.find((s) => s.id === rawMember.id);
    const existingMongoList = isMongoConfigured() ? await fetchStaffFromMongo() : null;
    const existingMongo = existingMongoList?.find((s) => s.id === rawMember.id);
    const trimmedNew = rawMember.password?.trim() || "";
    const preservedPassword =
      trimmedNew.length > 0
        ? isHashedPassword(trimmedNew)
          ? trimmedNew
          : hashPassword(trimmedNew)
        : existingMongo?.password || existingLocal?.password || "";

    const member: StaffMember = {
      ...rawMember,
      password: preservedPassword,
    };

    let savedToMongo = false;
    if (isMongoConfigured()) {
      try {
        savedToMongo = await saveStaffMemberToMongo(member);
      } catch (_) {}
    }

    const idx = current.findIndex((s) => s.id === member.id);
    if (idx >= 0) {
      current[idx] = member;
    } else {
      current.push(member);
    }
    saveStaff(current);

    return NextResponse.json(
      { success: true, member: { ...member, password: "" }, savedToMongo },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save staff member" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

// DELETE /api/staff?id=xxx -> delete staff member from MongoDB Atlas and local cache
export async function DELETE(req: NextRequest) {
  if (!isAuthorizedStudioRequest(req)) return unauthorizedStudioResponse(CORS_HEADERS);
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id || id === "s1") {
      return NextResponse.json(
        { error: "Cannot delete Super Admin or missing staff id." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    let deletedFromMongo = false;
    if (isMongoConfigured()) {
      try {
        deletedFromMongo = await deleteStaffMemberFromMongo(id);
      } catch (_) {}
    }

    const current = loadStoredStaff().filter((s) => s.id !== id);
    saveStaff(current);

    return NextResponse.json(
      { success: true, id, deletedFromMongo },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete staff member" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
