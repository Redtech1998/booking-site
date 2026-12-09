import { NextRequest, NextResponse } from "next/server";
import { SEED_BOOKINGS } from "@/data/seed";
import { Booking } from "@/types";
import { generateBookingCode } from "@/lib/bookingCode";
import { STUDIO_CONFIG, isSameDayEditBooking } from "@/data/servicesData";
import { isAuthorizedStudioRequest } from "@/lib/studioAuth";
import fs from "fs";
import path from "path";
import {
  isMongoConfigured,
  fetchBookingsFromMongo,
  saveBookingToMongo,
  deleteBookingFromMongo,
  syncLocalBookingsToMongo,
  fetchClientsFromMongo,
  saveClientToMongo,
  saveActivityToMongo,
} from "@/lib/mongodb";
import { reconcileClientsFromBookings } from "@/lib/clientSync";

const DATA_FILE = path.join(process.cwd(), "src/data/bookings-live.json");
const TMP_FILE = "/tmp/rse_bookings_live.json";

function loadStoredBookings(): Booking[] {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const data = fs.readFileSync(DATA_FILE, "utf-8");
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (_) {}

  try {
    if (fs.existsSync(TMP_FILE)) {
      const data = fs.readFileSync(TMP_FILE, "utf-8");
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (_) {}

  saveBookings([]);
  return [];
}

function saveBookings(bookings: Booking[]) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(bookings, null, 2), "utf-8");
  } catch (_) {}

  try {
    fs.writeFileSync(TMP_FILE, JSON.stringify(bookings, null, 2), "utf-8");
  } catch (_) {}
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

const REMOTE_BOOKINGS_URL = "https://book.rsegnr.in/api/bookings";

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: CORS_HEADERS,
  });
}

// GET /api/bookings -> returns all synchronized bookings (Studio OS / authorized sync only)
export async function GET(req: NextRequest) {
  const syncHeader = req.headers.get("x-rse-studio-sync") === "rse_studio_keyur";
  if (!isAuthorizedStudioRequest(req) && !syncHeader) {
    return NextResponse.json(
      { success: false, error: "Access denied. Use /api/availability for public slot checks." },
      { status: 403, headers: CORS_HEADERS }
    );
  }

  const host = req.headers.get("host") || "";
  const isLocalServer = !host.includes("book.rsegnr.in");

  // 1. If local server, ALWAYS poll remote book.rsegnr.in to pull newly submitted client forms
  let remoteBookings: Booking[] = [];
  if (isLocalServer) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(REMOTE_BOOKINGS_URL, {
        signal: controller.signal,
        cache: "no-store",
        headers: { "x-rse-studio-sync": "rse_studio_keyur" },
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data?.bookings && Array.isArray(data.bookings) && data.bookings.length > 0) {
          remoteBookings = data.bookings;
        }
      }
    } catch (_) {
      // Offline fallback: continue with cloud / local data
    }
  }

  // 2. Try MongoDB Atlas if configured
  if (isMongoConfigured()) {
    try {
      let mongoBookings = (await fetchBookingsFromMongo()) || [];

      // Auto-ingest any new bookings discovered on remote live website into MongoDB Atlas
      if (remoteBookings.length > 0) {
        const mongoMap = new Map<string, Booking>();
        for (const b of mongoBookings) {
          if (b.id) mongoMap.set(b.id, b);
        }

        let hasNew = false;
        for (const rb of remoteBookings) {
          if (rb.id && !mongoMap.has(rb.id)) {
            // Ensure format RSE/<MONTH>/<SEQ> and uniqueness
            const existingCodes = new Set(Array.from(mongoMap.values()).map((x) => (x.code || "").toUpperCase()));
            const isInvalidFormat = !rb.code || !/^RSE\/[A-Z]{3}\/\d{3}$/.test(rb.code);
            if (isInvalidFormat || existingCodes.has(rb.code.toUpperCase())) {
              rb.code = generateBookingCode(rb.slotDate || rb.eventDate, Array.from(mongoMap.values()));
            }

            mongoMap.set(rb.id, rb);
            await saveBookingToMongo(rb);
            hasNew = true;
          }
        }

        if (hasNew) {
          mongoBookings = Array.from(mongoMap.values()).sort(
            (a, b) => new Date(a.slotDate || 0).getTime() - new Date(b.slotDate || 0).getTime()
          );
        }
      }

      if (mongoBookings.length > 0) {
        saveBookings(mongoBookings); // Local backup
        return NextResponse.json(
          {
            success: true,
            count: mongoBookings.length,
            bookings: mongoBookings,
            source: "mongodb_atlas",
          },
          { headers: CORS_HEADERS }
        );
      } else if (mongoBookings.length === 0) {
        const local = loadStoredBookings();
        await syncLocalBookingsToMongo(local);
        return NextResponse.json(
          {
            success: true,
            count: local.length,
            bookings: local,
            source: "mongodb_atlas_seeded",
          },
          { headers: CORS_HEADERS }
        );
      }
    } catch (_) {
      // Fallback to local file
    }
  }

  // 3. Fallback: Local file + 2-Way Live Sync with book.rsegnr.in
  let current = loadStoredBookings();
  if (remoteBookings.length > 0) {
    const map = new Map<string, Booking>();
    for (const b of remoteBookings) {
      if (b.id) map.set(b.id, b);
    }
    for (const b of current) {
      if (b.id) {
        const remoteMatch = map.get(b.id);
        map.set(b.id, remoteMatch ? { ...remoteMatch, ...b } : b);
      }
    }
    current = Array.from(map.values()).sort(
      (a, b) => new Date(a.slotDate || 0).getTime() - new Date(b.slotDate || 0).getTime()
    );
    saveBookings(current);
  }

  return NextResponse.json(
    { success: true, count: current.length, bookings: current, source: "live_synced" },
    { headers: CORS_HEADERS }
  );
}

// POST /api/bookings -> creates or syncs a new booking
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    let current = loadStoredBookings();

    // Merge with MongoDB Atlas so cold serverless instances see all existing codes
    if (isMongoConfigured()) {
      try {
        const mongoBookings = await fetchBookingsFromMongo();
        if (mongoBookings && mongoBookings.length > 0) {
          const map = new Map<string, Booking>();
          for (const b of mongoBookings) {
            if (b.id) map.set(b.id, b);
          }
          for (const b of current) {
            if (b.id && !map.has(b.id)) map.set(b.id, b);
          }
          current = Array.from(map.values());
        }
      } catch (_) {}
    }

    // Only match existing by unique id
    const exists = current.find((b) => body.id && b.id === body.id);

    let finalBooking: Booking;
    let updatedList = [...current];

    if (exists) {
      if (!isAuthorizedStudioRequest(req)) {
        return NextResponse.json(
          { success: false, error: "Unauthorized booking update." },
          { status: 403, headers: CORS_HEADERS }
        );
      }
      finalBooking = { ...exists, ...body };
      updatedList = updatedList.map((b) =>
        b.id === exists.id ? finalBooking : b
      );
    } else {
      // Basic payload validation for new bookings
      if (!body.studioOrClient || !body.phone || !body.slotDate) {
        return NextResponse.json(
          { success: false, error: "Missing required booking fields (studio, phone, or slotDate)." },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      // Server-side slot capacity validation for public website bookings
      if (body.source === "website") {
        const targetStart = new Date(`${body.slotDate}T00:00:00`);
        if (isNaN(targetStart.getTime()) || targetStart.getDay() === 0) {
          return NextResponse.json(
            { success: false, error: "Selected slot date is invalid or studio is closed on Sunday." },
            { status: 400, headers: CORS_HEADERS }
          );
        }

        let occupiedOnDate = 0;
        let hasSdeConflict = false;
        const incomingIsSde = isSameDayEditBooking(body);
        for (const b of current) {
          if (
            !b.slotDate ||
            b.status === "delivered_done" ||
            b.status === "preview_sent" ||
            b.status === "in_client_review"
          ) {
            continue;
          }
          if (isSameDayEditBooking(b) && b.slotDate === body.slotDate) {
            hasSdeConflict = true;
            occupiedOnDate = STUDIO_CONFIG.DAILY_MAX_SLOTS;
            break;
          }
          const bStart = new Date(`${b.slotDate}T00:00:00`);
          const dur = Math.max(1, Math.ceil((b.editorDays || 1) + (b.delayDays || 0)));
          const bEnd = new Date(bStart);
          bEnd.setDate(bStart.getDate() + dur - 1);
          if (targetStart >= bStart && targetStart <= bEnd) {
            occupiedOnDate += 1;
          }
        }

        if (hasSdeConflict || (incomingIsSde && occupiedOnDate > 0) || occupiedOnDate >= STUDIO_CONFIG.DAILY_MAX_SLOTS) {
          return NextResponse.json(
            {
              success: false,
              error: hasSdeConflict || (incomingIsSde && occupiedOnDate > 0)
                ? `Selected date (${body.slotDate}) has an exclusive Same Day Edit conflict. Please choose another date.`
                : `Selected slot (${body.slotDate}) just reached full studio capacity. Please choose the next available date.`,
            },
            { status: 409, headers: CORS_HEADERS }
          );
        }
      }

      // For a new booking, ensure code is uniquely generated in RSE/<MONTH>/<SEQ> format
      let assignedCode = body.code;
      const isCodeTaken =
        !assignedCode ||
        current.some((b) => b.code.toUpperCase() === String(assignedCode).toUpperCase());
      const isInvalidFormat = !assignedCode || !/^RSE\/[A-Z]{3}\/\d{3}$/.test(assignedCode);

      if (isCodeTaken || isInvalidFormat) {
        assignedCode = generateBookingCode(body.slotDate || body.eventDate, current);
      }

      finalBooking = {
        ...body,
        id: body.id || `b_${Date.now()}`,
        code: assignedCode,
        createdAt: body.createdAt || new Date().toISOString(),
      };
      updatedList = [finalBooking, ...updatedList];
    }

    saveBookings(updatedList);

    // Save to MongoDB (await to guarantee persistence before serverless freeze) & reconcile clients
    if (isMongoConfigured()) {
      await saveBookingToMongo(finalBooking);
      if (!exists) {
        await saveActivityToMongo({
          id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          type: "booking_created",
          bookingId: finalBooking.id,
          bookingCode: finalBooking.code,
          clientName: finalBooking.coupleNames,
          studioName: finalBooking.studioOrClient,
          actorName: body.source === "website" ? "Website (book.rsegnr.in)" : "RSE Studio OS",
          title: `નવું બુકિંગ આવ્યું (${finalBooking.code})`,
          detail: `${finalBooking.coupleNames} · ${finalBooking.packageType || ""} · સ્લોટ: ${finalBooking.slotDate}`,
          createdAt: new Date().toISOString(),
        }).catch(() => false);
      }
      try {
        const existingClients = await fetchClientsFromMongo();
        const reconciled = reconcileClientsFromBookings(
          updatedList,
          existingClients || []
        );
        await Promise.allSettled(reconciled.map((c) => saveClientToMongo(c)));
      } catch (_) {}
    }

    // Forward to remote live website if local
    const host = req.headers.get("host") || "";
    if (!host.includes("book.rsegnr.in")) {
      fetch(REMOTE_BOOKINGS_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(finalBooking),
      }).catch(() => {});
    }

    return NextResponse.json(
      {
        success: true,
        message: "Booking synchronized successfully",
        booking: finalBooking,
        totalBookings: updatedList.length,
      },
      { status: 201, headers: CORS_HEADERS }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to sync booking" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

// DELETE /api/bookings?id=<id> -> deletes a booking by id (Studio OS only)
export async function DELETE(req: NextRequest) {
  if (!isAuthorizedStudioRequest(req)) {
    return NextResponse.json(
      { success: false, error: "Unauthorized delete request." },
      { status: 403, headers: CORS_HEADERS }
    );
  }
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Missing booking id" },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const current = loadStoredBookings();
    const updatedList = current.filter((b) => b.id !== id);
    saveBookings(updatedList);

    if (isMongoConfigured()) {
      await deleteBookingFromMongo(id);
      try {
        const existingClients = await fetchClientsFromMongo();
        if (Array.isArray(existingClients)) {
          const reconciled = reconcileClientsFromBookings(updatedList, existingClients);
          for (const rc of reconciled) {
            await saveClientToMongo(rc);
          }
        }
      } catch (_) {}
    }

    return NextResponse.json(
      { success: true, message: "Booking deleted successfully", totalBookings: updatedList.length },
      { headers: CORS_HEADERS }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to delete booking" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
