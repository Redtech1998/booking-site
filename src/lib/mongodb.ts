import { MongoClient, Db } from "mongodb";
import { Booking, Invoice, StaffMember, Client, AttendanceRecord, LeaveRequest, StudioActivityLog } from "@/types";
import { StudioHoliday, ServiceDefinition } from "@/data/servicesData";

const uri = process.env.MONGODB_URI || "";

let client: MongoClient | null = null;
let clientPromise: Promise<MongoClient> | null = null;
let connectedUri: string | null = null;
let indexesEnsured = false;

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  var _mongoConnectedUri: string | undefined;
}

export function isMongoConfigured(): boolean {
  return !!process.env.MONGODB_URI && process.env.MONGODB_URI.startsWith("mongodb");
}

export function resetMongoClient(): void {
  if (client) {
    client.close().catch(() => {});
  }
  client = null;
  clientPromise = null;
  connectedUri = null;
  indexesEnsured = false;
  if (typeof global !== "undefined") {
    global._mongoClientPromise = undefined;
    global._mongoConnectedUri = undefined;
  }
}

export async function getMongoClient(): Promise<MongoClient | null> {
  const currentUri = process.env.MONGODB_URI;
  if (!currentUri || !currentUri.startsWith("mongodb")) return null;

  if ((connectedUri && connectedUri !== currentUri) || (global._mongoConnectedUri && global._mongoConnectedUri !== currentUri)) {
    resetMongoClient();
  }

  try {
    if (process.env.NODE_ENV === "development") {
      if (!global._mongoClientPromise) {
        client = new MongoClient(currentUri, {
          serverSelectionTimeoutMS: 10000,
          connectTimeoutMS: 10000,
          family: 4,
        });
        global._mongoConnectedUri = currentUri;
        global._mongoClientPromise = client.connect();
      }
      return await global._mongoClientPromise;
    } else {
      if (!clientPromise) {
        client = new MongoClient(currentUri, {
          serverSelectionTimeoutMS: 10000,
          connectTimeoutMS: 10000,
          family: 4,
        });
        connectedUri = currentUri;
        clientPromise = client.connect();
      }
      const c = await clientPromise;
      return c;
    }
  } catch (err) {
    resetMongoClient();
    console.warn("MongoDB connection failed, falling back to local storage:", err);
    return null;
  }
}

export async function getMongoDb(dbName = "rse_studio"): Promise<Db | null> {
  const c = await getMongoClient();
  if (!c) return null;
  const db = c.db(dbName);
  if (!indexesEnsured) {
    indexesEnsured = true;
    Promise.allSettled([
      db.collection("bookings").createIndex({ id: 1 }, { unique: true, background: true }),
      db.collection("bookings").createIndex({ slotDate: 1, status: 1 }, { background: true }),
      db.collection("bookings").createIndex({ code: 1 }, { background: true }),
      db.collection("invoices").createIndex({ id: 1 }, { unique: true, background: true }),
      db.collection("invoices").createIndex({ invoiceNumber: 1 }, { background: true }),
      db.collection("staff").createIndex({ id: 1 }, { unique: true, background: true }),
      db.collection("clients").createIndex({ id: 1 }, { unique: true, background: true }),
    ]).catch(() => {});
  }
  return db;
}

export async function fetchAvailabilityBookingsFromMongo(): Promise<
  Pick<
    Booking,
    | "id"
    | "slotDate"
    | "editorDays"
    | "delayDays"
    | "status"
    | "serviceId"
    | "serviceIds"
    | "packageType"
    | "deliveryMethod"
    | "ssdStatus"
    | "footageSkippedAt"
  >[] | null
> {
  try {
    const db = await getMongoDb();
    if (!db) return null;
    const docs = await db
      .collection<Booking>("bookings")
      .find(
        {
          status: { $nin: ["delivered_done", "preview_sent", "in_client_review"] },
        },
        {
          projection: {
            _id: 0,
            id: 1,
            slotDate: 1,
            editorDays: 1,
            delayDays: 1,
            status: 1,
            serviceId: 1,
            serviceIds: 1,
            packageType: 1,
            deliveryMethod: 1,
            ssdStatus: 1,
            footageSkippedAt: 1,
          },
        }
      )
      .toArray();
    return docs as any;
  } catch {
    return null;
  }
}

export async function fetchBookingsFromMongo(): Promise<Booking[] | null> {
  try {
    const db = await getMongoDb();
    if (!db) return null;
    const collection = db.collection<Booking>("bookings");
    const docs = await collection
      .find({})
      .sort({ slotDate: 1 })
      .toArray();

    // Strip MongoDB _id before returning
    return docs.map(({ _id, ...rest }: any) => rest as Booking);
  } catch (err) {
    console.warn("Error reading bookings from MongoDB:", err);
    return null;
  }
}

export async function saveBookingToMongo(booking: Booking): Promise<boolean> {
  try {
    const db = await getMongoDb();
    if (!db) return false;
    const collection = db.collection("bookings");
    await collection.updateOne(
      { id: booking.id },
      { $set: booking },
      { upsert: true }
    );
    return true;
  } catch (err) {
    console.warn("Error saving booking to MongoDB:", err);
    return false;
  }
}

export async function deleteBookingFromMongo(id: string): Promise<boolean> {
  try {
    const db = await getMongoDb();
    if (!db) return false;
    const collection = db.collection("bookings");
    await collection.deleteOne({ id });
    return true;
  } catch (err) {
    console.warn("Error deleting booking from MongoDB:", err);
    return false;
  }
}

export async function syncLocalBookingsToMongo(localList: Booking[]): Promise<number> {
  try {
    const db = await getMongoDb();
    if (!db) return 0;
    const collection = db.collection("bookings");
    let count = 0;
    for (const b of localList) {
      if (b.id) {
        await collection.updateOne(
          { id: b.id },
          { $set: b },
          { upsert: true }
        );
        count++;
      }
    }
    return count;
  } catch (err) {
    console.warn("Failed to bulk sync to MongoDB:", err);
    return 0;
  }
}

// ─── Permanent Invoices Storage (10+ Years Cloud Archive) ─────────

export async function fetchInvoicesFromMongo(): Promise<Invoice[] | null> {
  try {
    const db = await getMongoDb();
    if (!db) return null;
    const collection = db.collection<Invoice>("invoices");
    const docs = await collection
      .find({})
      .sort({ createdAt: -1 })
      .toArray();
    return docs.map(({ _id, ...rest }: any) => rest as Invoice);
  } catch (err) {
    console.warn("Error reading invoices from MongoDB:", err);
    return null;
  }
}

export async function saveInvoiceToMongo(invoice: Invoice): Promise<boolean> {
  try {
    const db = await getMongoDb();
    if (!db) return false;
    const collection = db.collection("invoices");
    await collection.updateOne(
      { id: invoice.id },
      { $set: invoice },
      { upsert: true }
    );
    return true;
  } catch (err) {
    console.warn("Error saving invoice to MongoDB:", err);
    return false;
  }
}

export async function deleteInvoiceFromMongo(id: string): Promise<boolean> {
  try {
    const db = await getMongoDb();
    if (!db) return false;
    const collection = db.collection("invoices");
    await collection.deleteOne({ id });
    return true;
  } catch (err) {
    console.warn("Error deleting invoice from MongoDB:", err);
    return false;
  }
}

// ─── Staff & Salary Permanent Storage ──────────────────────────────

export async function fetchStaffFromMongo(): Promise<StaffMember[] | null> {
  try {
    const db = await getMongoDb();
    if (!db) return null;
    const collection = db.collection<StaffMember>("staff");
    const docs = await collection.find({}).toArray();
    return docs.map(({ _id, ...rest }: any) => rest as StaffMember);
  } catch (err) {
    console.warn("Error reading staff from MongoDB:", err);
    return null;
  }
}

export async function saveStaffMemberToMongo(member: StaffMember): Promise<boolean> {
  try {
    const db = await getMongoDb();
    if (!db) return false;
    const collection = db.collection("staff");
    await collection.updateOne(
      { id: member.id },
      { $set: member },
      { upsert: true }
    );
    return true;
  } catch (err) {
    console.warn("Error saving staff member to MongoDB:", err);
    return false;
  }
}

export async function deleteStaffMemberFromMongo(id: string): Promise<boolean> {
  try {
    const db = await getMongoDb();
    if (!db) return false;
    const collection = db.collection("staff");
    await collection.deleteOne({ id });
    return true;
  } catch (err) {
    console.warn("Error deleting staff member from MongoDB:", err);
    return false;
  }
}

export async function syncAllStaffToMongo(staffList: StaffMember[]): Promise<boolean> {
  try {
    const db = await getMongoDb();
    if (!db) return false;
    const collection = db.collection("staff");
    for (const s of staffList) {
      await collection.updateOne({ id: s.id }, { $set: s }, { upsert: true });
    }
    return true;
  } catch (err) {
    console.warn("Error syncing staff to MongoDB:", err);
    return false;
  }
}

// ─── Clients Directory Permanent Storage ─────────────────────────

export async function fetchClientsFromMongo(): Promise<Client[] | null> {
  try {
    const db = await getMongoDb();
    if (!db) return null;
    const collection = db.collection<Client>("clients");
    const docs = await collection.find({}).sort({ lastActive: -1 }).toArray();
    return docs.map(({ _id, ...rest }: any) => rest as Client);
  } catch (err) {
    console.warn("Error reading clients from MongoDB:", err);
    return null;
  }
}

export async function saveClientToMongo(client: Client): Promise<boolean> {
  try {
    const db = await getMongoDb();
    if (!db) return false;
    const collection = db.collection("clients");
    await collection.updateOne(
      { id: client.id },
      { $set: client },
      { upsert: true }
    );
    return true;
  } catch (err) {
    console.warn("Error saving client to MongoDB:", err);
    return false;
  }
}

// ─── Daily Attendance Permanent Storage ──────────────────────────

export async function fetchAttendanceFromMongo(): Promise<AttendanceRecord[] | null> {
  try {
    const db = await getMongoDb();
    if (!db) return null;
    const collection = db.collection<AttendanceRecord>("attendance");
    const docs = await collection.find({}).sort({ date: -1 }).toArray();
    return docs.map(({ _id, ...rest }: any) => rest as AttendanceRecord);
  } catch (err) {
    console.warn("Error reading attendance from MongoDB:", err);
    return null;
  }
}

export async function saveAttendanceRecordToMongo(record: AttendanceRecord): Promise<boolean> {
  try {
    const db = await getMongoDb();
    if (!db) return false;
    const collection = db.collection("attendance");
    await collection.updateOne(
      { id: record.id },
      { $set: record },
      { upsert: true }
    );
    return true;
  } catch (err) {
    console.warn("Error saving attendance to MongoDB:", err);
    return false;
  }
}

// ─── Leave Requests Permanent Storage ────────────────────────────

export async function fetchLeavesFromMongo(): Promise<LeaveRequest[] | null> {
  try {
    const db = await getMongoDb();
    if (!db) return null;
    const collection = db.collection<LeaveRequest>("leaves");
    const docs = await collection.find({}).sort({ createdAt: -1 }).toArray();
    return docs.map(({ _id, ...rest }: any) => rest as LeaveRequest);
  } catch (err) {
    console.warn("Error reading leaves from MongoDB:", err);
    return null;
  }
}

export async function saveLeaveToMongo(leave: LeaveRequest): Promise<boolean> {
  try {
    const db = await getMongoDb();
    if (!db) return false;
    const collection = db.collection("leaves");
    await collection.updateOne({ id: leave.id }, { $set: leave }, { upsert: true });
    return true;
  } catch (err) {
    console.warn("Error saving leave to MongoDB:", err);
    return false;
  }
}

// ─── Studio Settings (Service Prices & Holidays) ─────────────────

export interface PersistedStudioSettings {
  id: string;
  servicePrices?: Record<string, number>;
  servicesCatalog?: ServiceDefinition[];
  holidays?: StudioHoliday[];
  annualFestivalsBootstrappedYears?: number[];
  lastMorningDigestDate?: string;
  lastEveningDigestDate?: string;
  updatedAt?: string;
}

export async function fetchStudioSettingsFromMongo(): Promise<PersistedStudioSettings | null> {
  try {
    const db = await getMongoDb();
    if (!db) return null;
    const collection = db.collection<PersistedStudioSettings>("studio_settings");
    const doc = await collection.findOne({ id: "default" });
    if (!doc) return null;
    const { _id, ...rest } = doc as any;
    return rest as PersistedStudioSettings;
  } catch (err) {
    console.warn("Error reading studio settings from MongoDB:", err);
    return null;
  }
}

export async function saveStudioSettingsToMongo(
  settings: Omit<PersistedStudioSettings, "id">
): Promise<boolean> {
  try {
    const db = await getMongoDb();
    if (!db) return false;
    const collection = db.collection("studio_settings");
    await collection.updateOne(
      { id: "default" },
      { $set: { id: "default", ...settings, updatedAt: new Date().toISOString() } },
      { upsert: true }
    );
    return true;
  } catch (err) {
    console.warn("Error saving studio settings to MongoDB:", err);
    return false;
  }
}

// ─── Activity Logs (એક્ટિવિટી શીટ + નોટિફિકેશન) ────────────────

export async function fetchActivitiesFromMongo(limitCount = 250): Promise<StudioActivityLog[] | null> {
  try {
    const db = await getMongoDb();
    if (!db) return null;
    const collection = db.collection<StudioActivityLog>("activity_logs");
    const docs = await collection
      .find({})
      .sort({ createdAt: -1 })
      .limit(limitCount)
      .toArray();
    return docs.map((d: any) => {
      const { _id, ...rest } = d;
      return rest as StudioActivityLog;
    });
  } catch (err) {
    console.warn("Error fetching activities from MongoDB:", err);
    return null;
  }
}

export async function saveActivityToMongo(entry: StudioActivityLog): Promise<boolean> {
  try {
    const db = await getMongoDb();
    if (!db) return false;
    const collection = db.collection("activity_logs");
    await collection.updateOne({ id: entry.id }, { $set: entry }, { upsert: true });
    return true;
  } catch (err) {
    console.warn("Error saving activity to MongoDB:", err);
    return false;
  }
}

