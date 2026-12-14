import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { StaffMember, StaffPermissions } from "@/types";
import { fetchStaffFromMongo, isMongoConfigured, syncAllStaffToMongo } from "@/lib/mongodb";
import { getEffectivePermissions, isSuperAdminUser } from "@/lib/permissions";
import { getInitialSeedStaff } from "@/lib/serverSeed";
import {
  extractCookieToken,
  isValidSyncSecretHeader,
  parseAndVerifySessionToken,
  unauthorizedStudioResponse,
} from "@/lib/studioAuth";

const DATA_FILE = path.join(process.cwd(), "src/data/staff-live.json");
const TMP_FILE = "/tmp/rse_staff_live.json";

export interface AuthenticatedStudioActor {
  staffId: string;
  staff: StaffMember;
  perms: StaffPermissions;
  isSuperAdmin: boolean;
  isSystemSync?: boolean;
}

export async function loadStudioStaffServer(): Promise<StaffMember[]> {
  if (isMongoConfigured()) {
    try {
      let mongoStaff = await fetchStaffFromMongo();
      if (mongoStaff && mongoStaff.length === 0) {
        const seed = getInitialSeedStaff();
        await syncAllStaffToMongo(seed).catch(() => false);
        mongoStaff = seed;
      }
      if (Array.isArray(mongoStaff) && mongoStaff.length > 0) {
        return mongoStaff;
      }
    } catch {}
  }

  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, "utf-8"));
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
  }

  return getInitialSeedStaff();
}

/**
 * Resolves the authenticated studio staff member + server-computed RBAC permissions.
 */
export async function resolveStudioActor(
  req: NextRequest | Request
): Promise<AuthenticatedStudioActor | null> {
  if (isValidSyncSecretHeader(req)) {
    const seed = getInitialSeedStaff()[0];
    return {
      staffId: "system_sync",
      staff: { ...seed, id: "system_sync", name: "RSE Sync Bridge", password: "" },
      perms: getEffectivePermissions(seed),
      isSuperAdmin: true,
      isSystemSync: true,
    };
  }

  const token = extractCookieToken(req);
  const claims = parseAndVerifySessionToken(token);
  if (!claims || !claims.sub) return null;

  const staffList = await loadStudioStaffServer();
  const member = staffList.find((s) => s.id === claims.sub);
  if (!member || !member.isActive) return null;

  return {
    staffId: member.id,
    staff: { ...member, password: "" },
    perms: getEffectivePermissions(member),
    isSuperAdmin: isSuperAdminUser(member),
  };
}

export async function requireStudioPermission(
  req: NextRequest | Request,
  permission?: keyof StaffPermissions,
  corsHeaders?: Record<string, string>
): Promise<
  | { ok: true; actor: AuthenticatedStudioActor }
  | { ok: false; response: NextResponse | Response }
> {
  const actor = await resolveStudioActor(req);
  if (!actor) {
    return {
      ok: false,
      response: unauthorizedStudioResponse(
        corsHeaders,
        401,
        "Authentication required. Please log in to RSE | OS."
      ),
    };
  }

  if (permission && !actor.isSuperAdmin && !actor.perms[permission]) {
    return {
      ok: false,
      response: unauthorizedStudioResponse(
        corsHeaders,
        403,
        "Permission denied for this operation."
      ),
    };
  }

  return { ok: true, actor };
}

// ─── Sliding-Window Rate Limiter ──────────────────────────────
const rateLimitBuckets = new Map<string, number[]>();

export function getClientIp(req: NextRequest | Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "local";
}

export function checkRateLimit(
  bucket: string,
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const mapKey = `${bucket}:${key}`;
  const prev = rateLimitBuckets.get(mapKey) || [];
  const valid = prev.filter((ts) => now - ts < windowMs);

  if (valid.length >= limit) {
    const oldest = valid[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateLimitBuckets.set(mapKey, valid);
    return { allowed: false, retryAfterSec };
  }

  valid.push(now);
  rateLimitBuckets.set(mapKey, valid);

  if (rateLimitBuckets.size > 2000) {
    // Periodic cleanup of expired buckets
    for (const [k, stamps] of rateLimitBuckets.entries()) {
      if (stamps.every((s) => now - s >= windowMs)) rateLimitBuckets.delete(k);
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}
