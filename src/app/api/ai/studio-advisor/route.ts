import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { DEFAULT_HOLIDAYS } from "@/data/servicesData";
import {
  isMongoConfigured,
  fetchBookingsFromMongo,
  fetchStaffFromMongo,
  fetchClientsFromMongo,
  fetchStudioSettingsFromMongo,
  fetchLeavesFromMongo,
} from "@/lib/mongodb";
import { getInitialSeedStaff } from "@/lib/serverSeed";
import { reconcileClientsFromBookings } from "@/lib/clientSync";
import { generateStudioAdvisorReport, answerStudioQuestion } from "@/lib/studioIntelligence";
import { requireStudioPermission } from "@/lib/studioServerAuth";
import { mergeAnnualFestivals } from "@/lib/annualFestivals";

export const dynamic = "force-dynamic";

function readJsonFallback<T>(filename: string, fallback: T): T {
  try {
    const p = path.join(process.cwd(), "src/data", filename);
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, "utf-8")) as T;
    }
  } catch {}
  return fallback;
}

export async function POST(req: NextRequest) {
  const auth = await requireStudioPermission(req, "canViewAllBookings");
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const question = typeof body?.question === "string" ? body.question : "";

    let bookings = Array.isArray(body?.bookings) ? body.bookings : [];
    let staff = Array.isArray(body?.staff) ? body.staff : [];
    let clients = Array.isArray(body?.clients) ? body.clients : [];
    let leaves = Array.isArray(body?.leaves) ? body.leaves : [];
    let holidays = Array.isArray(body?.holidays)
      ? body.holidays
      : mergeAnnualFestivals(DEFAULT_HOLIDAYS);

    if (bookings.length === 0) {
      bookings =
        (isMongoConfigured() ? await fetchBookingsFromMongo().catch(() => null) : null) ||
        readJsonFallback("bookings-live.json", []);
    }
    if (staff.length === 0) {
      staff =
        (isMongoConfigured() ? await fetchStaffFromMongo().catch(() => null) : null) ||
        readJsonFallback("staff-live.json", getInitialSeedStaff());
    }
    if (clients.length === 0) {
      const mc =
        (isMongoConfigured() ? await fetchClientsFromMongo().catch(() => null) : null) ||
        readJsonFallback("clients-live.json", []);
      clients = reconcileClientsFromBookings(bookings, mc);
    }
    if (leaves.length === 0) {
      leaves =
        (isMongoConfigured() ? await fetchLeavesFromMongo().catch(() => null) : null) ||
        readJsonFallback("leaves-live.json", []);
    }
    if (isMongoConfigured()) {
      const st = await fetchStudioSettingsFromMongo().catch(() => null);
      if (st?.holidays && st.holidays.length > 0) holidays = mergeAnnualFestivals(st.holidays);
    }

    const report = generateStudioAdvisorReport(bookings, staff, clients, holidays, leaves);
    let answer = question ? answerStudioQuestion(question, report) : report.summaryHeadline;

    const geminiKey = process.env.GEMINI_API_KEY;
    if (question && geminiKey) {
      try {
        const promptText = `You are the Studio Operations & Business Growth AI Advisor for RSE Post Production House (Gandhinagar, Gujarat). Reply cleanly in Gujarati using real studio metrics below.\nQuestion: ${question}\nStudio Metrics JSON: ${JSON.stringify(
          {
            metrics: report.metrics,
            editors: report.editorWorkloads.map((e) => ({
              name: e.name,
              activeCount: e.activeCount,
              totalEditorDaysQueued: e.totalEditorDaysQueued,
              nextFreeDate: e.nextFreeDate,
            })),
            unassigned: report.unassignedRecommendations.slice(0, 5),
            openCapacityNext7Days: report.openCapacityDays.slice(0, 7),
            pendingCollections: report.pendingCollections,
          }
        )}`;
        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: promptText }] }],
            }),
          }
        );
        if (gRes.ok) {
          const gJson = await gRes.json();
          const text = gJson?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text && typeof text === "string") {
            answer = text.trim();
          }
        }
      } catch {
        // Silently fall back to deterministic Studio Intelligence answer
      }
    }

    return NextResponse.json({
      success: true,
      report,
      answer,
      aiMode: geminiKey ? "gemini_live" : "studio_engine",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to generate AI advisor report" },
      { status: 500 }
    );
  }
}
