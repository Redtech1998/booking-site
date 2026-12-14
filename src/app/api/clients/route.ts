import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { Client } from "@/types";
import {
  isMongoConfigured,
  fetchClientsFromMongo,
  saveClientToMongo,
  fetchBookingsFromMongo,
} from "@/lib/mongodb";
import { reconcileClientsFromBookings } from "@/lib/clientSync";
import { getStudioCorsHeaders, sanitizeHttpUrl } from "@/lib/studioAuth";
import { requireStudioPermission } from "@/lib/studioServerAuth";

const DATA_FILE = path.join(process.cwd(), "src/data/clients-live.json");
const TMP_FILE = "/tmp/rse_clients_live.json";

function loadStoredClients(): Client[] {
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, "utf-8"));
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {}
  }
  return [];
}

function saveClients(clientsList: Client[]) {
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      fs.writeFileSync(file, JSON.stringify(clientsList, null, 2), "utf-8");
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

  const { actor } = auth;
  const allowed =
    actor.isSuperAdmin ||
    actor.perms.canViewClientsDirectory ||
    actor.perms.canViewAllBookings ||
    actor.perms.canViewPricingAndInvoices;
  if (!allowed) {
    return NextResponse.json({ clients: [], count: 0 }, { headers: cors });
  }

  const maskSensitive = (list: Client[]) =>
    list.map((c) => ({
      ...c,
      phone: actor.isSuperAdmin || actor.perms.canViewClientContacts ? c.phone : "",
      email: actor.isSuperAdmin || actor.perms.canViewClientContacts ? c.email : "",
      whatsappGroupUrl: actor.isSuperAdmin || actor.perms.canViewClientContacts ? c.whatsappGroupUrl : "",
      totalBilled: actor.isSuperAdmin || actor.perms.canViewPricingAndInvoices ? c.totalBilled : 0,
      totalPaid: actor.isSuperAdmin || actor.perms.canViewPricingAndInvoices ? c.totalPaid : 0,
      totalPending: actor.isSuperAdmin || actor.perms.canViewPricingAndInvoices ? c.totalPending : 0,
    }));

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

      if (reconciled.length > baseClients.length) {
        await Promise.allSettled(reconciled.map((c) => saveClientToMongo(c)));
      }

      if (reconciled.length > 0) {
        saveClients(reconciled);
        return NextResponse.json(
          { clients: maskSensitive(reconciled), count: reconciled.length, source: "mongodb" },
          { headers: cors }
        );
      }
    } catch (_) {}
  }

  const local = loadStoredClients();
  return NextResponse.json(
    { clients: maskSensitive(local), count: local.length, source: "local" },
    { headers: cors }
  );
}

export async function POST(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, OPTIONS");
  const auth = await requireStudioPermission(req, undefined, cors);
  if (!auth.ok) return auth.response;

  const { actor } = auth;
  if (
    !actor.isSuperAdmin &&
    !actor.perms.canEditBooking &&
    !actor.perms.canCreateBooking &&
    !actor.perms.canViewClientsDirectory
  ) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403, headers: cors });
  }

  try {
    const rawClient: Client = await req.json();
    if (!rawClient || !rawClient.id || !rawClient.studioName) {
      return NextResponse.json(
        { error: "Invalid client data. ID and studioName required." },
        { status: 400, headers: cors }
      );
    }

    const client: Client = {
      ...rawClient,
      whatsappGroupUrl: sanitizeHttpUrl(rawClient.whatsappGroupUrl) || "",
    };

    let savedToMongo = false;
    if (isMongoConfigured()) {
      savedToMongo = await saveClientToMongo(client).catch(() => false);
    }

    const current = loadStoredClients();
    const idx = current.findIndex((c) => c.id === client.id);
    if (idx >= 0) current[idx] = client;
    else current.unshift(client);
    saveClients(current);

    return NextResponse.json({ success: true, client, savedToMongo }, { status: 200, headers: cors });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save client" },
      { status: 500, headers: cors }
    );
  }
}
