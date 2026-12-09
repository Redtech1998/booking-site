import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import {
  isMongoConfigured,
  fetchStudioSettingsFromMongo,
  saveStudioSettingsToMongo,
  PersistedStudioSettings,
} from "@/lib/mongodb";
import { isAuthorizedStudioRequest, unauthorizedStudioResponse } from "@/lib/studioAuth";

const DATA_FILE = path.join(process.cwd(), "src/data/studio-settings-live.json");
const TMP_FILE = "/tmp/rse_studio_settings_live.json";

function loadLocalSettings(): PersistedStudioSettings {
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, "utf-8"));
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch (_) {}
  }
  return { id: "default" };
}

function saveLocalSettings(settings: PersistedStudioSettings) {
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      fs.writeFileSync(file, JSON.stringify(settings, null, 2), "utf-8");
    } catch (_) {}
  }
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: CORS_HEADERS });
}

export async function GET() {
  if (isMongoConfigured()) {
    try {
      const mongoSettings = await fetchStudioSettingsFromMongo();
      if (mongoSettings) {
        saveLocalSettings(mongoSettings);
        return NextResponse.json(
          { settings: mongoSettings, source: "mongodb" },
          { headers: CORS_HEADERS }
        );
      }
    } catch (_) {}
  }

  return NextResponse.json(
    { settings: loadLocalSettings(), source: "local" },
    { headers: CORS_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedStudioRequest(req)) return unauthorizedStudioResponse(CORS_HEADERS);
  try {
    const incoming = await req.json();
    const existing =
      (isMongoConfigured() ? await fetchStudioSettingsFromMongo() : null) ||
      loadLocalSettings();

    const merged: PersistedStudioSettings = {
      id: "default",
      servicePrices:
        incoming.servicePrices !== undefined ? incoming.servicePrices : existing.servicePrices,
      servicesCatalog:
        incoming.servicesCatalog !== undefined
          ? incoming.servicesCatalog
          : existing.servicesCatalog,
      holidays: incoming.holidays !== undefined ? incoming.holidays : existing.holidays,
      lastMorningDigestDate:
        incoming.lastMorningDigestDate !== undefined
          ? incoming.lastMorningDigestDate
          : existing.lastMorningDigestDate,
      lastEveningDigestDate:
        incoming.lastEveningDigestDate !== undefined
          ? incoming.lastEveningDigestDate
          : existing.lastEveningDigestDate,
      updatedAt: new Date().toISOString(),
    };

    let savedToMongo = false;
    if (isMongoConfigured()) {
      savedToMongo = await saveStudioSettingsToMongo(merged);
    }
    saveLocalSettings(merged);

    return NextResponse.json(
      { success: true, settings: merged, savedToMongo },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save studio settings" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
