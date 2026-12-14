import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { StaffMember } from "@/types";
import {
  isMongoConfigured,
  fetchStaffFromMongo,
  saveStaffMemberToMongo,
  deleteStaffMemberFromMongo,
  syncAllStaffToMongo,
} from "@/lib/mongodb";
import { getInitialSeedStaff } from "@/lib/serverSeed";
import { getStudioCorsHeaders } from "@/lib/studioAuth";
import { requireStudioPermission } from "@/lib/studioServerAuth";
import { hashPassword, isHashedPassword } from "@/lib/passwordHash";

const DATA_FILE = path.join(process.cwd(), "src/data/staff-live.json");
const TMP_FILE = "/tmp/rse_staff_live.json";

function loadStoredStaff(): StaffMember[] {
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, "utf-8"));
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {}
  }
  return getInitialSeedStaff();
}

function saveStaff(staffList: StaffMember[]) {
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      fs.writeFileSync(file, JSON.stringify(staffList, null, 2), "utf-8");
    } catch (_) {}
  }
}

function sanitizeStaffForViewer(
  staffList: StaffMember[],
  viewerId: string,
  canManage: boolean
): StaffMember[] {
  return staffList.map((s) => {
    if (canManage || s.id === viewerId) {
      return { ...s, password: "" };
    }
    return {
      id: s.id,
      name: s.name,
      email: "",
      password: "",
      role: s.role,
      baseSalary: 0,
      isActive: s.isActive,
      isSuperAdmin: s.isSuperAdmin,
    };
  });
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 200,
    headers: getStudioCorsHeaders(req, "GET, POST, DELETE, OPTIONS"),
  });
}

export async function GET(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, DELETE, OPTIONS");
  const auth = await requireStudioPermission(req, undefined, cors);
  if (!auth.ok) return auth.response;
  const { actor } = auth;
  const canManage = actor.isSuperAdmin || actor.perms.canManageStaffAndSalary;

  if (isMongoConfigured()) {
    try {
      let mongoStaff = await fetchStaffFromMongo();
      if (mongoStaff && mongoStaff.length === 0) {
        const seed = getInitialSeedStaff();
        await syncAllStaffToMongo(seed);
        mongoStaff = seed;
      }
      if (mongoStaff && Array.isArray(mongoStaff) && mongoStaff.length > 0) {
        saveStaff(mongoStaff);
        return NextResponse.json(
          {
            staff: sanitizeStaffForViewer(mongoStaff, actor.staffId, canManage),
            count: mongoStaff.length,
            source: "mongodb",
          },
          { headers: cors }
        );
      }
    } catch (_) {}
  }

  const local = loadStoredStaff();
  return NextResponse.json(
    {
      staff: sanitizeStaffForViewer(local, actor.staffId, canManage),
      count: local.length,
      source: "local",
    },
    { headers: cors }
  );
}

export async function POST(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, DELETE, OPTIONS");
  const auth = await requireStudioPermission(req, "canManageStaffAndSalary", cors);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const current = loadStoredStaff();
    const existingMongoList = isMongoConfigured() ? await fetchStaffFromMongo() : null;

    if (Array.isArray(body)) {
      const processed: StaffMember[] = body.map((raw: StaffMember) => {
        const existing = existingMongoList?.find((x) => x.id === raw.id) || current.find((x) => x.id === raw.id);
        const trimmedNew = raw.password?.trim() || "";
        const preservedPassword =
          trimmedNew.length > 0
            ? isHashedPassword(trimmedNew)
              ? trimmedNew
              : hashPassword(trimmedNew)
            : existing?.password || "";
        return { ...raw, password: preservedPassword };
      });
      let savedToMongo = false;
      if (isMongoConfigured()) {
        savedToMongo = await syncAllStaffToMongo(processed).catch(() => false);
      }
      saveStaff(processed);
      return NextResponse.json(
        { success: true, count: processed.length, savedToMongo },
        { headers: cors }
      );
    }

    const rawMember: StaffMember = body;
    if (!rawMember || !rawMember.id || !rawMember.name) {
      return NextResponse.json(
        { error: "Invalid staff member. ID and name required." },
        { status: 400, headers: cors }
      );
    }

    const existingLocal = current.find((s) => s.id === rawMember.id);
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
      savedToMongo = await saveStaffMemberToMongo(member).catch(() => false);
    }

    const idx = current.findIndex((s) => s.id === member.id);
    if (idx >= 0) current[idx] = member;
    else current.push(member);
    saveStaff(current);

    return NextResponse.json(
      { success: true, member: { ...member, password: "" }, savedToMongo },
      { status: 200, headers: cors }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save staff member" },
      { status: 500, headers: cors }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, DELETE, OPTIONS");
  const auth = await requireStudioPermission(req, "canManageStaffAndSalary", cors);
  if (!auth.ok) return auth.response;

  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id || id === "s1") {
      return NextResponse.json(
        { error: "Cannot delete Super Admin or missing staff id." },
        { status: 400, headers: cors }
      );
    }

    let deletedFromMongo = false;
    if (isMongoConfigured()) {
      deletedFromMongo = await deleteStaffMemberFromMongo(id).catch(() => false);
    }

    const current = loadStoredStaff().filter((s) => s.id !== id);
    saveStaff(current);

    return NextResponse.json(
      { success: true, id, deletedFromMongo },
      { status: 200, headers: cors }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete staff member" },
      { status: 500, headers: cors }
    );
  }
}
