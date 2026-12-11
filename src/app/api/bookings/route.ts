import crypto from "crypto";
import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { Booking, StaffPermissions } from "@/types";
import { generateBookingCode } from "@/lib/bookingCode";
import { STUDIO_CONFIG, isSameDayEditBooking, DEFAULT_HOLIDAYS } from "@/data/servicesData";
import { getStudioCorsHeaders, sanitizeHttpUrl } from "@/lib/studioAuth";
import {
  checkRateLimit,
  getClientIp,
  requireStudioPermission,
  resolveStudioActor,
} from "@/lib/studioServerAuth";
import { validateBookingSlotRange } from "@/lib/slotCapacity";
import { mergeAnnualFestivals } from "@/lib/annualFestivals";
import {
  isMongoConfigured,
  fetchBookingsFromMongo,
  saveBookingToMongo,
  deleteBookingFromMongo,
  fetchClientsFromMongo,
  saveClientToMongo,
  saveActivityToMongo,
  fetchStudioSettingsFromMongo,
} from "@/lib/mongodb";
import { reconcileClientsFromBookings } from "@/lib/clientSync";

const DATA_FILE = path.join(process.cwd(), "src/data/bookings-live.json");
const TMP_FILE = "/tmp/rse_bookings_live.json";
const REMOTE_BOOKINGS_URL = "https://book.rsegnr.in/api/bookings";

function loadStoredBookings(): Booking[] {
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

function saveBookings(bookings: Booking[]) {
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      fs.writeFileSync(file, JSON.stringify(bookings, null, 2), "utf-8");
    } catch (_) {}
  }
}

function maskBookingsForActor(
  bookings: Booking[],
  staffId: string,
  perms: StaffPermissions,
  isSuperAdmin: boolean
): Booking[] {
  const canViewAll = isSuperAdmin || perms.canViewAllBookings;
  const canSeeMoney = isSuperAdmin || perms.canViewPricingAndInvoices;
  const canSeeContacts = isSuperAdmin || perms.canViewClientContacts;

  const visible = canViewAll ? bookings : bookings.filter((b) => b.assignedTo === staffId);

  return visible.map((b) => {
    const out = { ...b };
    if (!canSeeMoney) {
      out.pricing = {
        totalAmount: 0,
        advanceAmount: 0,
        finalAmount: 0,
        advancePaid: Boolean(b.pricing?.advancePaid),
        finalPaid: Boolean(b.pricing?.finalPaid),
        currency: b.pricing?.currency || "INR",
      };
    }
    if (!canSeeContacts) {
      out.phone = "";
      out.email = "";
      out.whatsappGroupUrl = "";
    }
    return out;
  });
}

function sanitizePublicBookingInput(body: any) {
  const cleanCurrency =
    body?.pricing?.currency === "USD" ||
    body?.pricing?.currency === "GBP" ||
    body?.pricing?.currency === "EUR"
      ? body.pricing.currency
      : body?.region === "foreign"
      ? "USD"
      : "INR";

  const totalAmount = Math.max(0, Math.round(Number(body?.pricing?.totalAmount) || 0));
  const advanceAmount = Math.max(0, Math.round(Number(body?.pricing?.advanceAmount) || Math.round(totalAmount / 2)));
  const finalAmount = Math.max(0, totalAmount - advanceAmount);

  return {
    region: body?.region === "foreign" ? ("foreign" as const) : ("indian" as const),
    customerType: body?.customerType === "new" ? ("new" as const) : ("existing" as const),
    coupleNames: String(body?.coupleNames || "").trim().slice(0, 140),
    studioOrClient: String(body?.studioOrClient || "").trim().slice(0, 140),
    contactPerson: body?.contactPerson ? String(body.contactPerson).trim().slice(0, 120) : undefined,
    phone: String(body?.phone || "").trim().slice(0, 32),
    email: String(body?.email || "").trim().slice(0, 120),
    country: body?.country ? String(body.country).trim().slice(0, 80) : undefined,
    city: body?.city ? String(body.city).trim().slice(0, 80) : undefined,
    clientLanguage:
      body?.clientLanguage === "gu" || body?.clientLanguage === "en"
        ? (body.clientLanguage as "gu" | "en")
        : undefined,
    eventDate: String(body?.eventDate || body?.slotDate || "").trim().slice(0, 10),
    slotDate: String(body?.slotDate || "").trim().slice(0, 10),
    deliveryDate: String(body?.deliveryDate || body?.slotDate || "").trim().slice(0, 10),
    serviceId: String(body?.serviceId || "manual_custom").slice(0, 80),
    packageType: String(body?.packageType || "").trim().slice(0, 300),
    serviceIds: Array.isArray(body?.serviceIds)
      ? body.serviceIds.map((x: unknown) => String(x).slice(0, 80)).slice(0, 20)
      : undefined,
    packagesList: Array.isArray(body?.packagesList)
      ? body.packagesList.map((x: unknown) => String(x).slice(0, 160)).slice(0, 20)
      : undefined,
    editorDays: Math.max(0.5, Math.min(45, Number(body?.editorDays) || 1)),
    clientDays: Math.max(0, Math.min(60, Number(body?.clientDays) ?? 5)),
    deliveryMethod: body?.deliveryMethod === "courier" ? ("courier" as const) : ("online" as const),
    courierName: body?.courierName ? String(body.courierName).trim().slice(0, 80) : undefined,
    docketNumber: body?.docketNumber ? String(body.docketNumber).trim().slice(0, 80) : undefined,
    onlineDriveLink: sanitizeHttpUrl(body?.onlineDriveLink),
    rseDriveRequested: Boolean(body?.rseDriveRequested),
    rawLink: sanitizeHttpUrl(body?.rawLink) || "https://drive.google.com/sample",
    footageSizeGB: typeof body?.footageSizeGB === "number" ? Math.max(0, body.footageSizeGB) : undefined,
    cameraProfile: body?.cameraProfile ? String(body.cameraProfile).trim().slice(0, 100) : undefined,
    songPreference: body?.songPreference ? String(body.songPreference).trim().slice(0, 200) : undefined,
    notes: String(body?.notes || "").trim().slice(0, 1000),
    ndaAccepted: Boolean(body?.ndaAccepted),
    ndaAcceptedAt: body?.ndaAccepted ? new Date().toISOString() : undefined,
    offerType: body?.offerType === "labh_pancham_2026" ? ("labh_pancham_2026" as const) : undefined,
    discountPercent: typeof body?.discountPercent === "number" ? Math.max(0, Math.min(50, body.discountPercent)) : undefined,
    pricing: {
      totalAmount,
      advanceAmount,
      finalAmount,
      advancePaid: false,
      finalPaid: false,
      currency: cleanCurrency,
    },
  };
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 200,
    headers: getStudioCorsHeaders(req, "GET, POST, PUT, PATCH, DELETE, OPTIONS", "Content-Type, Authorization, x-rse-studio-sync"),
  });
}

// GET /api/bookings -> Studio OS authenticated & RBAC-filtered bookings
export async function GET(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, PUT, PATCH, DELETE, OPTIONS", "Content-Type, Authorization, x-rse-studio-sync");
  const auth = await requireStudioPermission(req, undefined, cors);
  if (!auth.ok) return auth.response;
  const { actor } = auth;

  const syncBridgeEnabled = process.env.ENABLE_REMOTE_BRIDGE === "true" && Boolean(process.env.STUDIO_SYNC_SECRET);
  let remoteBookings: Booking[] = [];
  if (syncBridgeEnabled) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(REMOTE_BOOKINGS_URL, {
        signal: controller.signal,
        cache: "no-store",
        headers: { "x-rse-studio-sync": process.env.STUDIO_SYNC_SECRET || "" },
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.bookings)) remoteBookings = data.bookings;
      }
    } catch (_) {}
  }

  if (isMongoConfigured()) {
    try {
      let mongoBookings = await fetchBookingsFromMongo();
      if (mongoBookings !== null) {
        if (remoteBookings.length > 0) {
          const mongoMap = new Map<string, Booking>();
          for (const b of mongoBookings) if (b.id) mongoMap.set(b.id, b);

          let hasNew = false;
          for (const rb of remoteBookings) {
            if (rb.id && !mongoMap.has(rb.id)) {
              const existingCodes = new Set(Array.from(mongoMap.values()).map((x) => (x.code || "").toUpperCase()));
              if (!rb.code || !/^RSE\/[A-Z]{3}\/\d{3}$/.test(rb.code) || existingCodes.has(rb.code.toUpperCase())) {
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

        saveBookings(mongoBookings);
        const filtered = maskBookingsForActor(mongoBookings, actor.staffId, actor.perms, actor.isSuperAdmin);
        return NextResponse.json(
          { success: true, count: filtered.length, bookings: filtered, source: "mongodb_atlas" },
          { headers: cors }
        );
      }
    } catch (_) {}
  }

  const current = loadStoredBookings();
  const filtered = maskBookingsForActor(current, actor.staffId, actor.perms, actor.isSuperAdmin);
  return NextResponse.json(
    { success: true, count: filtered.length, bookings: filtered, source: "local_synced" },
    { headers: cors }
  );
}

// POST /api/bookings -> Creates public website booking OR creates/updates Studio OS booking
export async function POST(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, PUT, PATCH, DELETE, OPTIONS", "Content-Type, Authorization, x-rse-studio-sync");
  try {
    const body = await req.json();
    const actor = await resolveStudioActor(req);

    let current: Booking[] = [];
    if (isMongoConfigured()) {
      const mb = await fetchBookingsFromMongo().catch(() => null);
      current = Array.isArray(mb) ? mb : loadStoredBookings();
    } else {
      current = loadStoredBookings();
    }

    const exists = body?.id ? current.find((b) => b.id === body.id) : undefined;
    let finalBooking: Booking;
    let updatedList = [...current];

    if (exists) {
      if (!actor) {
        return NextResponse.json(
          { success: false, error: "Unauthorized booking update." },
          { status: 403, headers: cors }
        );
      }

      const canFullEdit = actor.isSuperAdmin || actor.perms.canEditBooking;
      const isAssignedEditor = exists.assignedTo === actor.staffId;

      if (!canFullEdit && !isAssignedEditor) {
        return NextResponse.json(
          { success: false, error: "Permission denied to modify this booking." },
          { status: 403, headers: cors }
        );
      }

      if (!canFullEdit && isAssignedEditor) {
        // Editor may only update workflow progress on their own assigned booking
        const patch: Partial<Booking> = {};
        if (body.status !== undefined) patch.status = body.status;
        if (Array.isArray(body.sopSteps)) patch.sopSteps = body.sopSteps;
        if (body.sopTemplateKey !== undefined) patch.sopTemplateKey = body.sopTemplateKey;
        if (body.frameIoLink !== undefined) {
          patch.frameIoLink = sanitizeHttpUrl(body.frameIoLink) || "";
          if (patch.frameIoLink && !exists.previewSentAt) {
            const now = new Date();
            patch.previewSentAt = now.toISOString();
            const due = new Date(now);
            due.setDate(due.getDate() + STUDIO_CONFIG.FRAME_IO_EXPIRY_DAYS);
            patch.correctionDueAt = due.toISOString();
          }
        }
        if (body.revisionRound !== undefined) patch.revisionRound = body.revisionRound;
        if (body.revisionNotes !== undefined) patch.revisionNotes = body.revisionNotes;
        if (Array.isArray(body.correctionsLog)) patch.correctionsLog = body.correctionsLog;
        if (Array.isArray(body.reminderHistory)) patch.reminderHistory = body.reminderHistory;
        if (body.footageSkippedAt !== undefined) patch.footageSkippedAt = body.footageSkippedAt;
        if (body.footageSkippedCount !== undefined) patch.footageSkippedCount = body.footageSkippedCount;
        finalBooking = { ...exists, ...patch };
      } else {
        const sanitizedBody = { ...body };
        delete sanitizedBody.forceSdeOverride;
        if (sanitizedBody.frameIoLink !== undefined) {
          sanitizedBody.frameIoLink = sanitizeHttpUrl(sanitizedBody.frameIoLink) || "";
          if (sanitizedBody.frameIoLink && !exists.previewSentAt && !sanitizedBody.previewSentAt) {
            const now = new Date();
            sanitizedBody.previewSentAt = now.toISOString();
            const due = new Date(now);
            due.setDate(due.getDate() + STUDIO_CONFIG.FRAME_IO_EXPIRY_DAYS);
            sanitizedBody.correctionDueAt = due.toISOString();
          }
        }
        if (sanitizedBody.whatsappGroupUrl !== undefined) {
          sanitizedBody.whatsappGroupUrl = sanitizeHttpUrl(sanitizedBody.whatsappGroupUrl) || "";
        }
        if (sanitizedBody.rawLink !== undefined) {
          sanitizedBody.rawLink = sanitizeHttpUrl(sanitizedBody.rawLink) || exists.rawLink;
        }
        finalBooking = { ...exists, ...sanitizedBody };
      }

      // Auto-advance: 50% advance verified -> Waiting for Raw Footage (unless already further along)
      if (finalBooking.pricing?.advancePaid && finalBooking.status === "new_deposit_pending") {
        finalBooking.status = "awaiting_footage";
      }

      updatedList = updatedList.map((b) => (b.id === exists.id ? finalBooking : b));
    } else {
      // Create new booking
      const isPublicWebsite = !actor || body?.source === "website";
      if (!actor && body?.source && body.source !== "website") {
        return NextResponse.json(
          { success: false, error: "Manual studio bookings require authentication." },
          { status: 401, headers: cors }
        );
      }

      if (!actor) {
        if (body?.website_url && String(body.website_url).trim().length > 0) {
          return NextResponse.json(
            { success: false, error: "Invalid submission." },
            { status: 400, headers: cors }
          );
        }
        const ip = getClientIp(req);
        const rate = checkRateLimit("public_booking", ip, 15, 10 * 60 * 1000);
        if (!rate.allowed) {
          return NextResponse.json(
            { success: false, error: "Too many booking requests. Please wait a few minutes." },
            { status: 429, headers: { ...cors, "Retry-After": String(rate.retryAfterSec) } }
          );
        }
      } else if (body?.source !== "website" && !actor.isSuperAdmin && !actor.perms.canCreateBooking) {
        return NextResponse.json(
          { success: false, error: "Permission denied to create studio bookings." },
          { status: 403, headers: cors }
        );
      }

      if (!body?.studioOrClient || !body?.phone || !body?.slotDate) {
        return NextResponse.json(
          { success: false, error: "Missing required booking fields (studio, phone, or slotDate)." },
          { status: 400, headers: cors }
        );
      }

      const mongoSettings = isMongoConfigured()
        ? await fetchStudioSettingsFromMongo().catch(() => null)
        : null;
      const holidays = mergeAnnualFestivals(mongoSettings?.holidays || DEFAULT_HOLIDAYS);

      const incomingIsSde = isSameDayEditBooking(body);
      const allowAdminOverride =
        Boolean(actor && (actor.isSuperAdmin || (actor.perms.canCreateBooking && actor.perms.canEditBooking))) &&
        Boolean(body?.forceSdeOverride);

      if (!allowAdminOverride) {
        const rangeCheck = validateBookingSlotRange({
          slotDate: String(body.slotDate).trim(),
          editorDays: incomingIsSde ? 1 : Number(body.editorDays) || 1,
          isSdeRequest: incomingIsSde,
          bookings: current,
          holidays,
        });
        if (!rangeCheck.available) {
          return NextResponse.json(
            {
              success: false,
              error: rangeCheck.reason,
              conflictType: rangeCheck.conflictType,
              conflictingBookings: rangeCheck.conflictingBookings,
            },
            { status: 409, headers: cors }
          );
        }
      }

      // Unique RSE/<MONTH>/<SEQ> code generation
      let assignedCode = typeof body.code === "string" ? body.code.trim() : "";
      const isCodeTaken =
        !assignedCode ||
        current.some((b) => (b.code || "").toUpperCase() === assignedCode.toUpperCase());
      const isInvalidFormat = !assignedCode || !/^RSE\/[A-Z]{3}\/\d{3}$/.test(assignedCode);
      if (isCodeTaken || isInvalidFormat) {
        assignedCode = generateBookingCode(body.slotDate || body.eventDate, current);
      }

      const uniqueId =
        typeof body.id === "string" && body.id.trim() && !current.some((b) => b.id === body.id)
          ? body.id.trim()
          : `b_${crypto.randomUUID().slice(0, 12)}`;

      if (isPublicWebsite && !actor) {
        const clean = sanitizePublicBookingInput(body);
        finalBooking = {
          ...clean,
          id: uniqueId,
          code: assignedCode,
          source: "website",
          status: "new_deposit_pending",
          createdAt: new Date().toISOString(),
        };
      } else {
        const safePayload = { ...body };
        delete safePayload.forceSdeOverride;
        const advPaid = Boolean(safePayload?.pricing?.advancePaid);
        const initialStatus =
          advPaid && (!safePayload.status || safePayload.status === "new_deposit_pending")
            ? "awaiting_footage"
            : safePayload.status || (advPaid ? "awaiting_footage" : "new_deposit_pending");

        finalBooking = {
          ...safePayload,
          rawLink: sanitizeHttpUrl(safePayload.rawLink) || "https://drive.google.com/sample",
          onlineDriveLink: sanitizeHttpUrl(safePayload.onlineDriveLink),
          whatsappGroupUrl: sanitizeHttpUrl(safePayload.whatsappGroupUrl),
          frameIoLink: sanitizeHttpUrl(safePayload.frameIoLink),
          id: uniqueId,
          code: assignedCode,
          status: initialStatus,
          createdAt: safePayload.createdAt || new Date().toISOString(),
        };
      }

      updatedList = [finalBooking, ...updatedList];
    }

    saveBookings(updatedList);

    if (isMongoConfigured()) {
      await saveBookingToMongo(finalBooking);
      if (!exists) {
        await saveActivityToMongo({
          id: `act_${crypto.randomUUID().slice(0, 10)}`,
          type: "booking_created",
          bookingId: finalBooking.id,
          bookingCode: finalBooking.code,
          clientName: finalBooking.coupleNames,
          studioName: finalBooking.studioOrClient,
          actorName: actor ? actor.staff.name : "Website (book.rsegnr.in)",
          title: `નવું બુકિંગ આવ્યું (${finalBooking.code})`,
          detail: `${finalBooking.coupleNames} · ${finalBooking.packageType || ""} · સ્લોટ: ${finalBooking.slotDate}`,
          createdAt: new Date().toISOString(),
        }).catch(() => false);
      }
      try {
        const existingClients = await fetchClientsFromMongo();
        const reconciled = reconcileClientsFromBookings(updatedList, existingClients || []);
        await Promise.allSettled(reconciled.map((c) => saveClientToMongo(c)));
      } catch (_) {}
    }

    if (process.env.ENABLE_REMOTE_BRIDGE === "true" && process.env.STUDIO_SYNC_SECRET) {
      fetch(REMOTE_BOOKINGS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-rse-studio-sync": process.env.STUDIO_SYNC_SECRET,
        },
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
      { status: 201, headers: cors }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to sync booking" },
      { status: 500, headers: cors }
    );
  }
}

// DELETE /api/bookings?id=<id> -> deletes a booking (canDeleteBooking permission only)
export async function DELETE(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, PUT, PATCH, DELETE, OPTIONS", "Content-Type, Authorization, x-rse-studio-sync");
  const auth = await requireStudioPermission(req, "canDeleteBooking", cors);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ success: false, error: "Missing booking id" }, { status: 400, headers: cors });
    }

    let authoritativeList: Booking[] = loadStoredBookings().filter((b) => b.id !== id);
    if (isMongoConfigured()) {
      await deleteBookingFromMongo(id);
      const mb = await fetchBookingsFromMongo().catch(() => null);
      if (Array.isArray(mb)) {
        authoritativeList = mb;
      }
      try {
        const existingClients = await fetchClientsFromMongo();
        if (Array.isArray(existingClients)) {
          const reconciled = reconcileClientsFromBookings(authoritativeList, existingClients);
          await Promise.allSettled(reconciled.map((rc) => saveClientToMongo(rc)));
        }
      } catch (_) {}
    }
    saveBookings(authoritativeList);

    return NextResponse.json(
      { success: true, message: "Booking deleted successfully", totalBookings: authoritativeList.length },
      { headers: cors }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to delete booking" },
      { status: 500, headers: cors }
    );
  }
}
