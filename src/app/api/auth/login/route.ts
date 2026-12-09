import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { STAFF as SEED_STAFF } from "@/data/seed";
import {
  fetchStaffFromMongo,
  isMongoConfigured,
  saveStaffMemberToMongo,
  syncAllStaffToMongo,
} from "@/lib/mongodb";
import { hashPassword, verifyPassword } from "@/lib/passwordHash";
import { createSignedSessionToken, STUDIO_COOKIE_NAME } from "@/lib/studioAuth";
import { StaffMember } from "@/types";

export const dynamic = "force-dynamic";

const DATA_FILE = path.join(process.cwd(), "src", "data", "staff-live.json");
const TMP_FILE = "/tmp/rse_staff_live.json";

function readLocalStaffFallback(): StaffMember[] {
  for (const file of [TMP_FILE, DATA_FILE]) {
    try {
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, "utf-8"));
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore invalid JSON fallback
    }
  }
  return SEED_STAFF;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const rawEmail = typeof body?.email === "string" ? body.email : "";
    const rawPassword = typeof body?.password === "string" ? body.password : "";

    const cleanEmail = rawEmail.trim().toLowerCase();
    if (!cleanEmail || !rawPassword) {
      return NextResponse.json(
        { success: false, error: "⚠️ કૃપા કરીને ઈમેઈલ અને પાસવર્ડ બંને દાખલ કરો." },
        { status: 400 }
      );
    }

    let staffList: StaffMember[] | null = null;
    if (isMongoConfigured()) {
      staffList = await fetchStaffFromMongo();
      if (staffList && staffList.length === 0) {
        await syncAllStaffToMongo(SEED_STAFF);
        staffList = SEED_STAFF;
      }
    }

    if (!staffList || staffList.length === 0) {
      staffList = readLocalStaffFallback();
    }

    const found = staffList.find(
      (s) => s.email.trim().toLowerCase() === cleanEmail
    );

    const pwdCheck = verifyPassword(rawPassword, found?.password);
    if (!found || !pwdCheck.valid) {
      return NextResponse.json(
        { success: false, error: "ઈમેઈલ અથવા પાસવર્ડ ખોટો છે." },
        { status: 401 }
      );
    }

    // Transparently upgrade legacy plaintext password to scrypt hash on first login
    if (pwdCheck.needsRehash) {
      const upgraded: StaffMember = { ...found, password: hashPassword(rawPassword.trim()) };
      if (isMongoConfigured()) {
        await saveStaffMemberToMongo(upgraded).catch(() => false);
      }
      try {
        const updatedList = staffList.map((s) => (s.id === found.id ? upgraded : s));
        fs.writeFileSync(DATA_FILE, JSON.stringify(updatedList, null, 2), "utf-8");
      } catch {}
    }

    if (!found.isActive) {
      return NextResponse.json(
        {
          success: false,
          error: "તમારું ખાતું બંધ (Deactivated) કરેલ છે. એડમિનનો સંપર્ક કરો.",
        },
        { status: 403 }
      );
    }

    const isHttps =
      request.nextUrl.protocol === "https:" ||
      request.headers.get("x-forwarded-proto") === "https";
    const res = NextResponse.json({
      success: true,
      user: { ...found, password: "" },
    });
    res.cookies.set(STUDIO_COOKIE_NAME, createSignedSessionToken(), {
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secure: isHttps,
      maxAge: 60 * 60 * 16,
    });
    return res;
  } catch (error) {
    return NextResponse.json(
      { success: false, error: `લોગિન સર્વર એરર: ${String(error)}` },
      { status: 500 }
    );
  }
}
