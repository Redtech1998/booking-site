import crypto from "crypto";
import { NextRequest } from "next/server";
import { Role } from "@/types";

export const STUDIO_COOKIE_NAME = "rse_os_token";

export interface SessionClaims {
  sub?: string;
  role?: Role;
  exp: number;
}

export function getSigningSecret(): string {
  return (
    process.env.STUDIO_AUTH_SECRET ||
    process.env.ZOHO_PASSWORD ||
    process.env.MONGODB_URI ||
    "rse_gandhinagar_2026_hmac_fallback"
  );
}

/**
 * Creates an HMAC-SHA256 signed session cookie carrying staffId & role claims (16h TTL).
 */
export function createSignedSessionToken(identity?: { staffId: string; role: Role }): string {
  const exp = Date.now() + 16 * 3600 * 1000;
  if (identity?.staffId) {
    const body = Buffer.from(
      JSON.stringify({ sub: identity.staffId, role: identity.role, exp }),
      "utf-8"
    ).toString("base64url");
    const payload = `rse_v3.${body}`;
    const sig = crypto
      .createHmac("sha256", getSigningSecret())
      .update(payload)
      .digest("hex");
    return `${payload}.${sig}`;
  }

  const payload = `rse_v2.${exp}`;
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function parseAndVerifySessionToken(token?: string | null): SessionClaims | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [ver, rawPayload, rawSig] = parts;
  if (ver !== "rse_v3" && ver !== "rse_v2") return null;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(`${ver}.${rawPayload}`)
    .digest("hex");

  try {
    const a = Buffer.from(rawSig, "hex");
    const b = Buffer.from(expectedSig, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }

  if (ver === "rse_v2") {
    const exp = Number(rawPayload);
    if (!Number.isFinite(exp) || Date.now() > exp) return null;
    return { exp };
  }

  try {
    const decoded = JSON.parse(Buffer.from(rawPayload, "base64url").toString("utf-8"));
    const exp = Number(decoded?.exp);
    if (!Number.isFinite(exp) || Date.now() > exp) return null;
    if (typeof decoded?.sub !== "string" || !decoded.sub) return null;
    return {
      sub: decoded.sub,
      role: decoded.role,
      exp,
    };
  } catch {
    return null;
  }
}

export function verifySignedSessionToken(token?: string | null): boolean {
  return parseAndVerifySessionToken(token) !== null;
}

export function extractCookieToken(req: NextRequest | Request): string | null {
  if ("cookies" in req && typeof req.cookies?.get === "function") {
    const c = req.cookies.get(STUDIO_COOKIE_NAME)?.value;
    if (c) return c;
  }
  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${STUDIO_COOKIE_NAME}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function isValidSyncSecretHeader(req: NextRequest | Request): boolean {
  const secret = process.env.STUDIO_SYNC_SECRET;
  const provided = req.headers.get("x-rse-studio-sync");
  if (!secret || !provided) return false;
  try {
    const a = Buffer.from(secret, "utf-8");
    const b = Buffer.from(provided, "utf-8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Checks whether an incoming request carries a valid signed RSE OS session cookie
 * (or verified server-to-server sync secret). Never trusts spoofable Host headers.
 */
export function isAuthorizedStudioRequest(req: NextRequest | Request): boolean {
  if (isValidSyncSecretHeader(req)) return true;
  const token = extractCookieToken(req);
  return verifySignedSessionToken(token);
}

export function unauthorizedStudioResponse(
  headers?: Record<string, string>,
  status: number = 403,
  message: string = "Unauthorized studio request."
) {
  return new Response(JSON.stringify({ success: false, error: message }), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...(headers || {}),
    },
  });
}

export function sanitizeHttpUrl(url?: unknown): string | undefined {
  if (typeof url !== "string") return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

const ALLOWED_ORIGINS = new Set([
  "https://book.rsegnr.in",
  "https://os.rsegnr.in",
  "https://www.os.rsegnr.in",
  "https://rsegnr.in",
  "https://www.rsegnr.in",
  "http://localhost:3100",
  "http://os.localhost:3100",
  "http://127.0.0.1:3100",
  "http://localhost:3000",
  "http://os.localhost:3000",
  "http://127.0.0.1:3000",
]);

export function getStudioCorsHeaders(
  req?: NextRequest | Request,
  methods: string = "GET, POST, DELETE, OPTIONS",
  extraHeaders: string = "Content-Type, Authorization"
): Record<string, string> {
  const origin = req?.headers?.get("origin") || "";
  const reqHost = (req?.headers?.get("x-forwarded-host") || req?.headers?.get("host") || "").toLowerCase();
  const fallbackOrigin = reqHost.startsWith("os.") ? "https://os.rsegnr.in" : "https://book.rsegnr.in";
  const allowedOrigin =
    origin && (ALLOWED_ORIGINS.has(origin) || origin.endsWith(".vercel.app"))
      ? origin
      : fallbackOrigin;

  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Allow-Headers": extraHeaders,
    "Cache-Control": "no-store, no-cache, must-revalidate",
    Vary: "Origin",
  };
}

export function escapeHtml(str: unknown): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
