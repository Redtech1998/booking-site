import { NextRequest, NextResponse } from "next/server";
import { MongoClient } from "mongodb";
import fs from "fs";
import path from "path";
import { isMongoConfigured, getMongoDb, resetMongoClient } from "@/lib/mongodb";
import { requireStudioPermission } from "@/lib/studioServerAuth";
import { Booking } from "@/types";

const ENV_PATH = path.join(process.cwd(), ".env.local");
const DATA_FILE = path.join(process.cwd(), "src/data/bookings-live.json");

function getLocalBookings(): Booking[] {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const data = fs.readFileSync(DATA_FILE, "utf-8");
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (_) {}
  return [];
}

// GET /api/database-config -> Check live DB status (Settings permission only)
export async function GET(req: NextRequest) {
  const auth = await requireStudioPermission(req, "canManageSettings");
  if (!auth.ok) return auth.response;

  const isConfigured = isMongoConfigured();
  if (!isConfigured) {
    return NextResponse.json({
      configured: false,
      connected: false,
      type: "local_file_sync",
      message: "હાલમાં લોકલ ફાઈલ & સર્વર સિંક સક્રિય છે (MongoDB કનેક્ટ કરી શકાય છે)",
    });
  }

  try {
    const db = await getMongoDb();
    if (!db) throw new Error("Database unavailable");
    const count = await db.collection("bookings").countDocuments();
    return NextResponse.json({
      configured: true,
      connected: true,
      type: "mongodb_atlas",
      totalBookingsInCloud: count,
      message: "🟢 MongoDB Atlas ક્લાઉડ ડેટાબેઝ સક્રિય & કનેક્ટેડ છે",
    });
  } catch (err: any) {
    return NextResponse.json({
      configured: true,
      connected: false,
      type: "mongodb_atlas",
      error: err?.message || "કનેક્શન અસફળ",
      message: "⚠️ MongoDB કન્ફિગર કરેલ છે પણ કનેક્શનમાં ક્ષતિ છે",
    });
  }
}

// POST /api/database-config -> Connect new MongoDB URI (Super Admin / canManageSettings only)
export async function POST(req: NextRequest) {
  const auth = await requireStudioPermission(req, "canManageSettings");
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const rawUri = typeof body?.uri === "string" ? body.uri.trim() : "";

    if (
      !rawUri ||
      (!rawUri.startsWith("mongodb://") && !rawUri.startsWith("mongodb+srv://")) ||
      /[\r\n]/.test(rawUri)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "અમાન્ય MongoDB URI. તે 'mongodb://' અથવા 'mongodb+srv://' થી શરૂ થવું જોઈએ (newline વગર).",
        },
        { status: 400 }
      );
    }

    const testClient = new MongoClient(rawUri, {
      serverSelectionTimeoutMS: 6000,
      connectTimeoutMS: 6000,
    });
    await testClient.connect();
    const testDb = testClient.db("rse_studio");
    await testDb.command({ ping: 1 });

    let migratedCount = 0;
    if (body?.migrateLocal === true) {
      const localList = getLocalBookings();
      const collection = testDb.collection("bookings");
      for (const b of localList) {
        if (b.id) {
          await collection.updateOne({ id: b.id }, { $set: b }, { upsert: true });
          migratedCount++;
        }
      }
    }

    await testClient.close();

    process.env.MONGODB_URI = rawUri;
    resetMongoClient();

    if (process.env.VERCEL !== "1") {
      try {
        let envContent = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, "utf-8") : "";
        if (envContent.includes("MONGODB_URI=")) {
          envContent = envContent.replace(/MONGODB_URI=.*/g, `MONGODB_URI=${rawUri}`);
        } else {
          envContent = `${envContent.trim()}\nMONGODB_URI=${rawUri}\n`;
        }
        fs.writeFileSync(ENV_PATH, envContent, "utf-8");
      } catch {}
    }

    return NextResponse.json({
      success: true,
      message: `🎉 MongoDB Atlas સફળતાપૂર્વક જોડાયું!${migratedCount > 0 ? ` (${migratedCount} સ્લોટ્સ સિંક થયા)` : ""}`,
      migratedCount,
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: `MongoDB કનેક્શન નિષ્ફળ: ${err?.message || "ચકાસો કે પાસવર્ડ અને IP વ્હાઇટલિસ્ટ (0.0.0.0/0) સાચું છે."}`,
      },
      { status: 500 }
    );
  }
}
