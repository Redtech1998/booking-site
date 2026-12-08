import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { Booking } from "@/types";
import { fetchBookingsFromMongo, isMongoConfigured } from "@/lib/mongodb";

const DATA_FILE = path.join(process.cwd(), "src/data/bookings-live.json");
const TMP_FILE = "/tmp/rse_bookings_live.json";

function loadLocalBookings(): Booking[] {
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, "utf-8"));
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
  }
  return [];
}

/**
 * POST /api/bookings/track
 * Server-side project lookup by exact Booking Code OR registered phone (>= 6 digits).
 * Never exposes full client list or internal notes/raw links.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawQuery = String(body?.query || "").trim();

    if (!rawQuery || rawQuery.length < 3) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid Booking Code or Phone Number." },
        { status: 400 }
      );
    }

    let bookings: Booking[] = [];
    if (isMongoConfigured()) {
      const mongoBookings = await fetchBookingsFromMongo().catch(() => null);
      bookings = Array.isArray(mongoBookings) ? mongoBookings : loadLocalBookings();
    } else {
      bookings = loadLocalBookings();
    }

    const cleanLower = rawQuery.toLowerCase();
    const cleanDigits = rawQuery.replace(/\D/g, "");

    const matched = bookings.find((b) => {
      const codeMatch = (b.code || "").toLowerCase() === cleanLower;
      if (codeMatch) return true;

      if (cleanDigits.length >= 6) {
        const bDigits = (b.phone || "").replace(/\D/g, "");
        if (bDigits && (bDigits === cleanDigits || bDigits.endsWith(cleanDigits.slice(-8)))) {
          return true;
        }
      }
      return false;
    });

    if (!matched) {
      return NextResponse.json({ success: true, booking: null });
    }

    return NextResponse.json({
      success: true,
      booking: {
        code: matched.code,
        status: matched.status,
        coupleNames: matched.coupleNames,
        studioOrClient: matched.studioOrClient,
        slotDate: matched.slotDate,
        deliveryDate: matched.deliveryDate,
        packageType: matched.packageType,
        whatsappGroupUrl: matched.whatsappGroupUrl,
        frameIoLink: matched.frameIoLink,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to track booking" },
      { status: 500 }
    );
  }
}
