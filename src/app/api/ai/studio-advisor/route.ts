import { NextRequest, NextResponse } from "next/server";
import { STAFF as SEED_STAFF } from "@/data/seed";
import { DEFAULT_HOLIDAYS } from "@/data/servicesData";
import {
  isMongoConfigured,
  fetchBookingsFromMongo,
  fetchStaffFromMongo,
  fetchClientsFromMongo,
  fetchStudioSettingsFromMongo,
} from "@/lib/mongodb";
import { reconcileClientsFromBookings } from "@/lib/clientSync";
import { generateStudioAdvisorReport, answerStudioQuestion } from "@/lib/studioIntelligence";
import fs from "fs";
import path from "path";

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
  try {
    const body = await req.json().catch(() => ({}));
    const question = typeof body?.question === "string" ? body.question : "";

    let bookings = Array.isArray(body?.bookings) ? body.bookings : [];
    let staff = Array.isArray(body?.staff) ? body.staff : [];
    let clients = Array.isArray(body?.clients) ? body.clients : [];
    let holidays = Array.isArray(body?.holidays) ? body.holidays : DEFAULT_HOLIDAYS;

    if (bookings.length === 0 && isMongoConfigured()) {
      bookings = (await fetchBookingsFromMongo()) || readJsonFallback("bookings-live.json", []);
    }
    if (staff.length === 0 && isMongoConfigured()) {
      staff = (await fetchStaffFromMongo()) || readJsonFallback("staff-live.json", SEED_STAFF);
    }
    if (clients.length === 0 && isMongoConfigured()) {
      const mc = (await fetchClientsFromMongo()) || [];
      clients = reconcileClientsFromBookings(bookings, mc);
    }
    if (isMongoConfigured()) {
      const st = await fetchStudioSettingsFromMongo();
      if (st?.holidays && st.holidays.length > 0) holidays = st.holidays;
    }

    const report = generateStudioAdvisorReport(bookings, staff, clients, holidays);
    let answer = question ? answerStudioQuestion(question, report) : report.summaryHeadline;

    // Optional live Gemini AI enrichment if GEMINI_API_KEY is configured in environment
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
