import { NextResponse } from "next/server";
import { STUDIO_COOKIE_NAME } from "@/lib/studioAuth";

export async function POST() {
  const res = NextResponse.json({ success: true });
  res.cookies.set(STUDIO_COOKIE_NAME, "", {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    maxAge: 0,
  });
  return res;
}
