import { NextRequest, NextResponse } from "next/server";

const STUDIO_COOKIE_NAME = "rse_os_token";

function getSigningSecret(): string {
  return (
    process.env.STUDIO_AUTH_SECRET ||
    process.env.ZOHO_PASSWORD ||
    process.env.MONGODB_URI ||
    "rse_gandhinagar_2026_hmac_fallback"
  );
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function decodeBase64Url(str: string): string {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function verifySessionTokenEdge(token?: string | null): Promise<boolean> {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [ver, rawPayload, rawSig] = parts;
  if (ver !== "rse_v3" && ver !== "rse_v2") return false;

  const sigBytes = hexToBytes(rawSig);
  if (!sigBytes) return false;

  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(getSigningSecret()),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const sigBuffer = new ArrayBuffer(sigBytes.length);
    new Uint8Array(sigBuffer).set(sigBytes);
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBuffer,
      encoder.encode(`${ver}.${rawPayload}`)
    );
    if (!ok) return false;

    if (ver === "rse_v2") {
      const exp = Number(rawPayload);
      return Number.isFinite(exp) && Date.now() <= exp;
    }

    const decoded = JSON.parse(decodeBase64Url(rawPayload));
    const exp = Number(decoded?.exp);
    return Number.isFinite(exp) && Date.now() <= exp && typeof decoded?.sub === "string";
  } catch {
    return false;
  }
}

const STATIC_EXACT = new Set([
  "/favicon.ico",
  "/icon.png",
  "/rse-logo.png",
  "/manifest.webmanifest",
  "/manifest-os.json",
  "/sw.js",
  "/robots.txt",
  "/sitemap.xml",
]);

const PROTECTED_API_PREFIXES = [
  "/api/staff",
  "/api/invoices",
  "/api/clients",
  "/api/attendance",
  "/api/leaves",
  "/api/studio-settings",
  "/api/ai",
  "/api/activities",
  "/api/database-config",
  "/api/auth/me",
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const rawHost = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").toLowerCase();
  const hostname = rawHost.split(":")[0];
  const isOsHost =
    hostname === "os.rsegnr.in" || hostname === "www.os.rsegnr.in" || hostname === "os.localhost";

  if (isOsHost && pathname === "/manifest-os.json") {
    return NextResponse.rewrite(new URL("/manifest.webmanifest", req.url));
  }

  if (pathname.startsWith("/_next") || STATIC_EXACT.has(pathname)) {
    return NextResponse.next();
  }

  // Note: `/os` HTML shell always renders cleanly so remote staff can reach the Email+Password login screen;
  // all private studio APIs enforce HMAC session cookies + server RBAC.
  const isProtectedApi = PROTECTED_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  if (isProtectedApi) {
    const token = req.cookies.get(STUDIO_COOKIE_NAME)?.value;
    const valid = await verifySessionTokenEdge(token);
    if (!valid) {
      return new NextResponse(
        JSON.stringify({ success: false, error: "Authentication required. Internal studio endpoint." }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      );
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  // Host-aware isolation: `os.rsegnr.in` serves Studio OS directly at `/` and blocks indexing;
  // `book.rsegnr.in` remains dedicated to public client booking.
  if (isOsHost) {
    if (
      pathname === "/book" ||
      pathname.startsWith("/book/") ||
      pathname === "/labh-pancham" ||
      pathname.startsWith("/labh-pancham/")
    ) {
      return NextResponse.redirect(new URL(pathname + req.nextUrl.search, "https://book.rsegnr.in"));
    }
    if (pathname === "/") {
      const res = NextResponse.rewrite(new URL("/os", req.url));
      res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
      return res;
    }
    const res = NextResponse.next();
    res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    return res;
  }

  // Optional clean redirect from `book.rsegnr.in/os` -> `https://os.rsegnr.in` once DNS cutover flag is enabled
  if (pathname === "/os" || pathname.startsWith("/os/")) {
    if (
      process.env.NEXT_PUBLIC_OS_SUBDOMAIN_READY === "true" &&
      hostname === "book.rsegnr.in"
    ) {
      return NextResponse.redirect(new URL("/", "https://os.rsegnr.in"));
    }
    const res = NextResponse.next();
    res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    return res;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
