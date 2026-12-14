import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { Invoice } from "@/types";
import {
  isMongoConfigured,
  fetchInvoicesFromMongo,
  saveInvoiceToMongo,
  deleteInvoiceFromMongo,
} from "@/lib/mongodb";
import { getStudioCorsHeaders } from "@/lib/studioAuth";
import { requireStudioPermission } from "@/lib/studioServerAuth";

const DATA_FILE = path.join(process.cwd(), "src/data/invoices-live.json");
const TMP_FILE = "/tmp/rse_invoices_live.json";

function loadStoredInvoices(): Invoice[] {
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

function saveInvoices(invoices: Invoice[]) {
  for (const file of [DATA_FILE, TMP_FILE]) {
    try {
      fs.writeFileSync(file, JSON.stringify(invoices, null, 2), "utf-8");
    } catch (_) {}
  }
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 200,
    headers: getStudioCorsHeaders(req, "GET, POST, PUT, DELETE, OPTIONS"),
  });
}

export async function GET(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, PUT, DELETE, OPTIONS");
  const auth = await requireStudioPermission(req, "canViewPricingAndInvoices", cors);
  if (!auth.ok) return auth.response;

  if (isMongoConfigured()) {
    try {
      const mongoInvoices = await fetchInvoicesFromMongo();
      if (mongoInvoices && Array.isArray(mongoInvoices)) {
        saveInvoices(mongoInvoices);
        return NextResponse.json(
          { invoices: mongoInvoices, count: mongoInvoices.length, source: "mongodb" },
          { headers: cors }
        );
      }
    } catch (_) {}
  }

  const local = loadStoredInvoices();
  return NextResponse.json(
    { invoices: local, count: local.length, source: "local" },
    { headers: cors }
  );
}

export async function POST(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, PUT, DELETE, OPTIONS");
  const auth = await requireStudioPermission(req, "canViewPricingAndInvoices", cors);
  if (!auth.ok) return auth.response;

  try {
    const invoice: Invoice = await req.json();
    if (!invoice || !invoice.id || !invoice.invoiceNumber) {
      return NextResponse.json(
        { error: "Invalid invoice data. ID and invoiceNumber required." },
        { status: 400, headers: cors }
      );
    }

    const current =
      (isMongoConfigured() ? await fetchInvoicesFromMongo().catch(() => null) : null) ||
      loadStoredInvoices();

    // Prevent duplicate invoiceNumber collision when creating a new invoice across multiple PCs
    const isNew = !current.some((i) => i.id === invoice.id);
    if (isNew && current.some((i) => i.invoiceNumber === invoice.invoiceNumber)) {
      const prefix = invoice.invoiceNumber.replace(/\/\d+$/, "");
      const maxSeq = current.reduce((mx, i) => {
        if (!i.invoiceNumber?.startsWith(prefix)) return mx;
        const m = i.invoiceNumber.match(/(\d+)$/);
        return m ? Math.max(mx, Number(m[1])) : mx;
      }, 0);
      invoice.invoiceNumber = `${prefix}/${String(maxSeq + 1).padStart(3, "0")}`;
    }

    if (!invoice.createdAt) invoice.createdAt = new Date().toISOString();
    invoice.updatedAt = new Date().toISOString();

    let savedToMongo = false;
    if (isMongoConfigured()) {
      savedToMongo = await saveInvoiceToMongo(invoice).catch(() => false);
    }

    const idx = current.findIndex((i) => i.id === invoice.id);
    if (idx >= 0) current[idx] = invoice;
    else current.unshift(invoice);
    saveInvoices(current);

    return NextResponse.json(
      { success: true, invoice, savedToMongo },
      { status: 200, headers: cors }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save invoice" },
      { status: 500, headers: cors }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const cors = getStudioCorsHeaders(req, "GET, POST, PUT, DELETE, OPTIONS");
  const auth = await requireStudioPermission(req, "canViewPricingAndInvoices", cors);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing id parameter" }, { status: 400, headers: cors });
    }

    let deletedFromMongo = false;
    if (isMongoConfigured()) {
      deletedFromMongo = await deleteInvoiceFromMongo(id).catch(() => false);
    }

    const updated = loadStoredInvoices().filter((i) => i.id !== id);
    saveInvoices(updated);

    return NextResponse.json(
      { success: true, id, deletedFromMongo },
      { status: 200, headers: cors }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete invoice" },
      { status: 500, headers: cors }
    );
  }
}
