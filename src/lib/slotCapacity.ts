import { Booking } from "@/types";
import { STUDIO_CONFIG, isSameDayEditBooking } from "@/data/servicesData";

export interface HolidayLike {
  date: string;
  name?: string;
}

export function getIstTodayString(): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(new Date());
}

export function addDaysYmd(ymd: string, days: number): string {
  const dt = new Date(`${ymd}T00:00:00`);
  if (isNaN(dt.getTime())) return ymd;
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isSundayYmd(ymd: string): boolean {
  const dt = new Date(`${ymd}T00:00:00`);
  return !isNaN(dt.getTime()) && dt.getDay() === 0;
}

/**
 * Checks whether a booking is stalled in Data Waiting after its slot date arrived.
 * Once skipped to Data Waiting, it stops blocking daily production seat capacity
 * until footage is received and it re-enters active production.
 */
export function isSlotSkippedForMissingData(
  booking: Pick<Booking, "status" | "slotDate" | "footageSkippedAt" | "deliveryMethod" | "ssdStatus">,
  todayIst: string = getIstTodayString()
): boolean {
  if (booking.footageSkippedAt && (booking.status === "awaiting_footage" || booking.status === "new_deposit_pending")) {
    return true;
  }
  if (
    (booking.status === "awaiting_footage" || booking.status === "new_deposit_pending") &&
    booking.slotDate &&
    booking.slotDate < todayIst
  ) {
    if (booking.deliveryMethod === "courier" && booking.ssdStatus === "received") {
      return false;
    }
    return true;
  }
  return false;
}

/**
 * Checks whether a booking actively occupies editing capacity on any studio date.
 */
export function isBookingOccupyingCapacity(
  booking: Pick<
    Booking,
    "status" | "slotDate" | "footageSkippedAt" | "deliveryMethod" | "ssdStatus"
  >,
  todayIst: string = getIstTodayString()
): boolean {
  if (!booking.slotDate) return false;
  if (
    booking.status === "delivered_done" ||
    booking.status === "preview_sent" ||
    booking.status === "in_client_review"
  ) {
    return false;
  }
  if (isSlotSkippedForMissingData(booking, todayIst)) {
    return false;
  }
  return true;
}

export interface RangeValidationResult {
  available: boolean;
  conflictType?: "invalid_date" | "sunday" | "holiday" | "sde_locked" | "sde_requires_empty_day" | "capacity_full";
  conflictDate?: string;
  conflictingBookings: { id: string; code: string; coupleNames: string; studioOrClient: string }[];
  reason: string;
}

/**
 * Validates full multi-day production range [slotDate, slotDate + dur - 1]
 * for Sunday/holidays, Same Day Edit full-day exclusivity, and DAILY_MAX_SLOTS.
 */
export function validateBookingSlotRange(params: {
  slotDate: string;
  editorDays?: number;
  isSdeRequest: boolean;
  bookings: Booking[];
  holidays?: HolidayLike[];
  excludeBookingId?: string;
  maxDailySlots?: number;
  todayIst?: string;
}): RangeValidationResult {
  const {
    slotDate,
    editorDays = 1,
    isSdeRequest,
    bookings,
    holidays = [],
    excludeBookingId,
    maxDailySlots = STUDIO_CONFIG.DAILY_MAX_SLOTS,
    todayIst = getIstTodayString(),
  } = params;

  const baseDt = new Date(`${slotDate}T00:00:00`);
  if (isNaN(baseDt.getTime())) {
    return {
      available: false,
      conflictType: "invalid_date",
      conflictingBookings: [],
      reason: "અમાન્ય સ્લોટ તારીખ.",
    };
  }

  const holidayMap = new Map(holidays.map((h) => [h.date, h.name || "Studio Holiday"]));
  const checkSpan = isSdeRequest ? 1 : Math.max(1, Math.ceil(editorDays));

  for (let offset = 0; offset < checkSpan; offset++) {
    const dayStr = addDaysYmd(slotDate, offset);

    if (offset === 0 && isSundayYmd(dayStr)) {
      return {
        available: false,
        conflictType: "sunday",
        conflictDate: dayStr,
        conflictingBookings: [],
        reason: `${dayStr} રવિવાર છે — સ્ટુડિયો બંધ રહે છે.`,
      };
    }

    if (offset === 0 && holidayMap.has(dayStr)) {
      return {
        available: false,
        conflictType: "holiday",
        conflictDate: dayStr,
        conflictingBookings: [],
        reason: `${dayStr} ના રોજ ${holidayMap.get(dayStr)} ની રજા છે.`,
      };
    }

    const occupiedOnDay: Booking[] = [];
    for (const b of bookings) {
      if (excludeBookingId && b.id === excludeBookingId) continue;
      if (!isBookingOccupyingCapacity(b, todayIst)) continue;

      const bIsSde = isSameDayEditBooking(b);
      if (bIsSde && b.slotDate === dayStr) {
        return {
          available: false,
          conflictType: "sde_locked",
          conflictDate: dayStr,
          conflictingBookings: [
            { id: b.id, code: b.code, coupleNames: b.coupleNames, studioOrClient: b.studioOrClient },
          ],
          reason: `${dayStr} તારીખે ${b.code} (${b.coupleNames}) નું Same Day Edit બુક છે — આ દિવસે અન્ય કામ લઈ શકાય નહીં.`,
        };
      }

      const bDur = bIsSde ? 1 : Math.max(1, Math.ceil((b.editorDays || 1) + (b.delayDays || 0)));
      const bEnd = addDaysYmd(b.slotDate, bDur - 1);
      if (dayStr >= b.slotDate && dayStr <= bEnd) {
        occupiedOnDay.push(b);
      }
    }

    if (isSdeRequest && occupiedOnDay.length > 0) {
      return {
        available: false,
        conflictType: "sde_requires_empty_day",
        conflictDate: dayStr,
        conflictingBookings: occupiedOnDay.map((b) => ({
          id: b.id,
          code: b.code,
          coupleNames: b.coupleNames,
          studioOrClient: b.studioOrClient,
        })),
        reason: `${dayStr} તારીખે પહેલેથી ${occupiedOnDay.length} સ્લોટ (${occupiedOnDay
          .map((b) => b.code)
          .join(", ")}) બુક છે; Same Day Edit માટે સંપૂર્ણ ખાલી દિવસ જરૂરી છે.`,
      };
    }

    if (occupiedOnDay.length >= maxDailySlots) {
      return {
        available: false,
        conflictType: "capacity_full",
        conflictDate: dayStr,
        conflictingBookings: occupiedOnDay.map((b) => ({
          id: b.id,
          code: b.code,
          coupleNames: b.coupleNames,
          studioOrClient: b.studioOrClient,
        })),
        reason: `${dayStr} તારીખે સ્ટુડિયો કેપેસિટી ફુલ છે (${occupiedOnDay.length}/${maxDailySlots}).`,
      };
    }
  }

  return {
    available: true,
    conflictingBookings: [],
    reason: "Available",
  };
}
