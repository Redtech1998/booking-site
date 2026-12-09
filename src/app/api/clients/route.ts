import { NextRequest, NextResponse } from "next/server";
import { Client } from "@/types";
import { SEED_CLIENTS } from "@/data/seed";
import fs from "fs";
import path from "path";
import {
  isMongoConfigured,
  fetchClientsFromMongo,
  saveClientToMongo,
  fetchBookingsFromMongo,
} from "@/lib/mongodb";
import { reconcileClientsFromBookings } from "@/lib/clientSync";
import { isAuthorizedStudioRequest, unauthorizedStudioResponse } from "@/lib/studioAuth";

const DATA_FILE = path.join(process.cwd(), "src/data/clients-live.json");
const TMP_FILE = "/tmp/rse_clients_live.json";

function loadStoredClients(): Client[] {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const data = fs.readFileSync(DATA_FILE, "utf-8");
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (_) {}

  try {
    if (fs.existsSync(TMP_FILE)) {
      const data = fs.readFileSync(TMP_FILE, "utf-8");
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (_) {}

  return [...SEED_CLIENTS];
}

function saveClients(clientsList: Client[]) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(clientsList, null, 2), "utf-8");
  } catch (_) {}
  try {
    fs.writeFileSync(TMP_FILE, JSON.stringify(clientsList, null, 2), "utf-8");
  } catch (_) {}
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: CORS_HEADERS,
  });
}

// GET /api/clients -> returns permanent client records reconciled automatically from all bookings
export async function GET(req: NextRequest) {
  if (!isAuthorizedStudioRequest(req)) return unauthorizedStudioResponse(CORS_HEADERS);
  if (isMongoConfigured()) {
    try {
      const [mongoClients, mongoBookings] = await Promise.all([
        fetchClientsFromMongo(),
        fetchBookingsFromMongo(),
      ]);
      const baseClients = Array.isArray(mongoClients) ? mongoClients : [];
      const bookingsList = Array.isArray(mongoBookings) ? mongoBookings : [];
      const reconciled =
        bookingsList.length > 0
          ? reconcileClientsFromBookings(bookingsList, baseClients)
          : baseClients;

      // Persist newly reconciled clients back to MongoDB if any new studio/client was derived from bookings
      if (reconciled.length > baseClients.length) {
        await Promise.allSettled(reconciled.map((c) => saveClientToMongo(c)));
      }

      if (reconciled.length > 0) {
        saveClients(reconciled);
        return NextResponse.json(
          { clients: reconciled, count: reconciled.length, source: "mongodb" },
          { headers: CORS_HEADERS }
        );
      }
    } catch (_) {}
  }

  const local = loadStoredClients();
  return NextResponse.json(
    { clients: local, count: local.length, source: "local" },
    { headers: CORS_HEADERS }
  );
}

// POST /api/clients -> add or update permanent client record
export async function POST(req: NextRequest) {
  if (!isAuthorizedStudioRequest(req)) return unauthorizedStudioResponse(CORS_HEADERS);
  try {
    const client: Client = await req.json();
    if (!client || !client.id || !client.contactPerson) {
      return NextResponse.json(
        { error: "Invalid client data. ID and contactPerson required." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    let savedToMongo = false;
    if (isMongoConfigured()) {
      try {
        savedToMongo = await saveClientToMongo(client);
      } catch (_) {}
    }

    const current = loadStoredClients();
    const idx = current.findIndex((c) => c.id === client.id);
    if (idx >= 0) {
      current[idx] = client;
    } else {
      current.push(client);
    }
    saveClients(current);

    return NextResponse.json(
      { success: true, client, savedToMongo },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save client" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
