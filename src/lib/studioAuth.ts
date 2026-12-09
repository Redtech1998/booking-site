import { NextRequest } from "next/server";

/**
 * Checks whether an incoming request originates from the local studio network
 * or carries a valid RSE OS session cookie.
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

  // Check NextRequest cookies if available, or raw Cookie header
  if ("cookies" in req && typeof req.cookies?.get === "function") {
    if (req.cookies.get("rse_os_token")?.value === "rse_studio_keyur") {
      return true;
    }
  }

  const cookieHeader = req.headers.get("cookie") || "";
  return cookieHeader.includes("rse_os_token=rse_studio_keyur");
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
