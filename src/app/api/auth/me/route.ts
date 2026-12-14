import { NextRequest, NextResponse } from "next/server";
import { resolveStudioActor } from "@/lib/studioServerAuth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const actor = await resolveStudioActor(req);
  if (!actor || actor.isSystemSync) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    user: actor.staff,
    perms: actor.perms,
    isSuperAdmin: actor.isSuperAdmin,
  });
}
