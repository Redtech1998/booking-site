import crypto from "crypto";
import { NextRequest } from "next/server";

export const STUDIO_COOKIE_NAME = "rse_os_token";

function getSigningSecret(): string {
  return (
    process.env.STUDIO_AUTH_SECRET ||
    process.env.ZOHO_PASSWORD ||
    process.env.MONGODB_URI ||
    "rse_gandhinagar_2026_hmac_fallback"
  );
}

/**
 * Creates an HMAC-SHA256 signed session cookie valid for 16 hours.
 */
export function createSignedSessionToken(): string {
  const exp = Date.now() + 16 * 3600 * 1000;
  const payload = `rse_v2.${exp}`;
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifySignedSessionToken(token?: string | null): boolean {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "rse_v2") return false;

  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(`${parts[0]}.${parts[1]}`)
    .digest("hex");

  try {
    const a = Buffer.from(parts[2], "hex");
    const b = Buffer.from(expectedSig, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function extractCookieToken(req: NextRequest | Request): string | null {
  if ("cookies" in req && typeof req.cookies?.get === "function") {
    const c = req.cookies.get(STUDIO_COOKIE_NAME)?.value;
    if (c) return c;
  }
  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${STUDIO_COOKIE_NAME}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Checks whether an incoming request originates from the local studio network
 * or carries a valid signed RSE OS session cookie.
 */
export function isAuthorizedStudioRequest(req: NextRequest | Request): boolean {
  const host = req.headers.get("host") || "";
  const isLocalNetwork =
    host.includes("localhost") ||
    host.includes("127.0.0.1") ||
    host.includes(".local") ||
    host.startsWith("192.168.") ||
    host.startsWith("10.") ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host);

  if (isLocalNetwork) return true;

  const token = extractCookieToken(req);
  return verifySignedSessionToken(token);
}

export function unauthorizedStudioResponse(headers?: Record<string, string>) {
  return new Response(
    JSON.stringify({ success: false, error: "Unauthorized studio request." }),
    {
      status: 403,
      headers: {
        "Content-Type": "application/json",
        ...(headers || {}),
      },
    }
  );
}

export function escapeHtml(str: unknown): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
