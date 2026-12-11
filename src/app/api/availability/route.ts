import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { Booking } from "@/types";
import {
  ALL_SERVICES,
  DEFAULT_HOLIDAYS,
  STUDIO_CONFIG,
  StudioHoliday,
  ServiceDefinition,
  isSameDayEditBooking,
} from "@/data/servicesData";
import { fetchBookingsFromMongo, fetchStudioSettingsFromMongo, isMongoConfigured } from "@/lib/mongodb";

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

function formatYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function GET() {
  try {
    let bookings: Booking[] = [];
    let holidays: StudioHoliday[] = DEFAULT_HOLIDAYS;
    let servicesCatalog: ServiceDefinition[] = ALL_SERVICES;
    let servicePrices: Record<string, number> | undefined;

    if (isMongoConfigured()) {
      const [mongoBookings, mongoSettings] = await Promise.all([
        fetchBookingsFromMongo().catch(() => null),
        fetchStudioSettingsFromMongo().catch(() => null),
      ]);
      if (Array.isArray(mongoBookings)) {
        bookings = mongoBookings;
      } else {
        bookings = loadLocalBookings();
      }
      if (mongoSettings?.holidays && Array.isArray(mongoSettings.holidays) && mongoSettings.holidays.length > 0) {
        holidays = mongoSettings.holidays;
      }
      if (Array.isArray(mongoSettings?.servicesCatalog) && mongoSettings.servicesCatalog.length > 0) {
        const dbIds = new Set(mongoSettings.servicesCatalog.map((s) => s.id));
        servicesCatalog = [
          ...mongoSettings.servicesCatalog,
          ...ALL_SERVICES.filter((def) => !dbIds.has(def.id)),
        ];
      }
      if (mongoSettings?.servicePrices) {
        servicePrices = mongoSettings.servicePrices;
      }
    } else {
      bookings = loadLocalBookings();
    }

    if (servicePrices) {
      servicesCatalog = servicesCatalog.map((srv) =>
        typeof servicePrices?.[srv.id] === "number"
          ? { ...srv, basePriceINR: servicePrices[srv.id] }
          : srv
      );
    }

    // Build PII-free daily occupied slot count map
    const occupiedByDate: Record<string, number> = {};
    const exclusiveSdeDates: Record<string, boolean> = {};
    let activeEditsCount = 0;

    for (const b of bookings) {
      if (b.status === "in_edit_polish" || b.status === "in_selection_cut") {
        activeEditsCount += 1;
      }

      if (
        !b.slotDate ||
        b.status === "delivered_done" ||
        b.status === "preview_sent" ||
        b.status === "in_client_review"
      ) {
        continue;
      }

      if (isSameDayEditBooking(b)) {
        occupiedByDate[b.slotDate] = STUDIO_CONFIG.DAILY_MAX_SLOTS;
        exclusiveSdeDates[b.slotDate] = true;
        continue;
      }

      const start = new Date(`${b.slotDate}T00:00:00`);
      if (isNaN(start.getTime())) continue;

      const durationDays = Math.max(1, Math.ceil((b.editorDays || 1) + (b.delayDays || 0)));
      let blockedDays = 0;
      let offset = 0;
      while (blockedDays < durationDays && offset < 30) {
        const cursor = new Date(start);
        cursor.setDate(start.getDate() + offset);
        offset += 1;
        if (cursor.getDay() === 0) continue; // Studio closed on Sundays
        const ymd = formatYmd(cursor);
        occupiedByDate[ymd] = (occupiedByDate[ymd] || 0) + 1;
        blockedDays += 1;
      }
    }

    return NextResponse.json(
      {
        success: true,
        occupiedByDate,
        exclusiveSdeDates,
        activeEditsCount,
        holidays,
        servicesCatalog,
        maxSlots: STUDIO_CONFIG.DAILY_MAX_SLOTS,
        minLeadDays: STUDIO_CONFIG.MIN_LEAD_DAYS,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load availability" },
      { status: 500 }
    );
  }
}
