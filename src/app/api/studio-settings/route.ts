import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import {
  isMongoConfigured,
  fetchStudioSettingsFromMongo,
  saveStudioSettingsToMongo,
  PersistedStudioSettings,
} from "@/lib/mongodb";
import { getStudioCorsHeaders } from "@/lib/studioAuth";
import { requireStudioPermission } from "@/lib/studioServerAuth";
import { getIstCurrentYear, mergeAnnualFestivals } from "@/lib/annualFestivals";
import { DEFAULT_HOLIDAYS } from "@/data/servicesData";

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

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 200,
    headers: getStudioCorsHeaders(req, "GET, POST, OPTIONS"),
  });
}

export async function GET(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, OPTIONS");
  const auth = await requireStudioPermission(req, undefined, cors);
  if (!auth.ok) return auth.response;

  const baseYear = getIstCurrentYear();
  const targetYears = Array.from(new Set([baseYear, baseYear + 1, Math.max(baseYear + 2, 2027)]));

  let settings: PersistedStudioSettings = loadLocalSettings();
  let source: "mongodb" | "local" = "local";

  if (isMongoConfigured()) {
    try {
      const mongoSettings = await fetchStudioSettingsFromMongo();
      if (mongoSettings) {
        settings = mongoSettings;
        source = "mongodb";
      }
    } catch (_) {}
  }

  // Auto-bootstrap recurring annual festivals once per upcoming year (never re-adds manually deleted dates)
  const existingBoot = Array.isArray(settings.annualFestivalsBootstrappedYears)
    ? settings.annualFestivalsBootstrappedYears
    : [];
  const missingYears = targetYears.filter((y) => !existingBoot.includes(y));
  if (missingYears.length > 0 || !settings.holidays || settings.holidays.length === 0) {
    const mergedHolidays = mergeAnnualFestivals(
      settings.holidays && settings.holidays.length > 0 ? settings.holidays : DEFAULT_HOLIDAYS,
      baseYear
    );
    settings = {
      ...settings,
      id: "default",
      holidays: mergedHolidays,
      annualFestivalsBootstrappedYears: Array.from(new Set([...existingBoot, ...targetYears])),
      updatedAt: new Date().toISOString(),
    };
    if (isMongoConfigured()) {
      await saveStudioSettingsToMongo(settings).catch(() => false);
    }
    saveLocalSettings(settings);
  }

  return NextResponse.json({ settings, source }, { headers: cors });
}

export async function POST(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, OPTIONS");
  const auth = await requireStudioPermission(req, "canManageSettings", cors);
  if (!auth.ok) return auth.response;

  try {
    const incoming = await req.json();
    const existing =
      (isMongoConfigured() ? await fetchStudioSettingsFromMongo() : null) ||
      loadLocalSettings();

    const baseYear = getIstCurrentYear();
    const nextHolidays =
      incoming.holidays !== undefined
        ? incoming.holidays
        : existing.holidays || mergeAnnualFestivals(DEFAULT_HOLIDAYS, baseYear);

    const merged: PersistedStudioSettings = {
      id: "default",
      servicePrices:
        incoming.servicePrices !== undefined ? incoming.servicePrices : existing.servicePrices,
      servicesCatalog:
        incoming.servicesCatalog !== undefined
          ? incoming.servicesCatalog
          : existing.servicesCatalog,
      holidays: nextHolidays,
      annualFestivalsBootstrappedYears:
        incoming.annualFestivalsBootstrappedYears !== undefined
          ? incoming.annualFestivalsBootstrappedYears
          : existing.annualFestivalsBootstrappedYears || [baseYear, baseYear + 1, Math.max(baseYear + 2, 2027)],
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
      { status: 200, headers: cors }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save studio settings" },
      { status: 500, headers: cors }
    );
  }
}
