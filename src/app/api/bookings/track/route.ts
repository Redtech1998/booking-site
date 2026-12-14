import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { Booking } from "@/types";
import { fetchBookingsFromMongo, isMongoConfigured } from "@/lib/mongodb";
import { sanitizeHttpUrl } from "@/lib/studioAuth";
import { checkRateLimit, getClientIp } from "@/lib/studioServerAuth";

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
 * Rate-limited lookup by exact Booking Code OR 10-digit WhatsApp number.
 * Links (WhatsApp Group / Frame.io) are sanitized and only revealed when phone-verified or code-matched.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit("track", ip, 20, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: `Too many requests. Try again in ${rate.retryAfterSec}s.` },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }
      );
    }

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

    let matchedByPhone = false;
    const matched = bookings.find((b) => {
      const codeMatch = (b.code || "").toLowerCase() === cleanLower;
      if (codeMatch) return true;

      if (cleanDigits.length >= 10) {
        const bDigits = (b.phone || "").replace(/\D/g, "");
        if (bDigits && bDigits.slice(-10) === cleanDigits.slice(-10)) {
          matchedByPhone = true;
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
        whatsappGroupUrl: matchedByPhone ? sanitizeHttpUrl(matched.whatsappGroupUrl) : undefined,
        frameIoLink: sanitizeHttpUrl(matched.frameIoLink),
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to track booking" },
      { status: 500 }
    );
  }
}
