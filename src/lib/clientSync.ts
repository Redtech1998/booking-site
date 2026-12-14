import { Booking, Client } from "@/types";

function normalizePhoneKey(phone?: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function makeClientKey(phone?: string, studioOrClient?: string): string {
  const p = normalizePhoneKey(phone);
  if (p) return `p:${p}`;
  const s = (studioOrClient || "direct").trim().toLowerCase();
  return `s:${s}`;
}

/**
 * Derive and reconcile unified Studio/Client profiles from all separate-slot Bookings
 * while preserving manually added client metadata (WhatsApp group links, LUT notes, city).
 */
export function reconcileClientsFromBookings(
  bookings: Booking[],
  existingClients: Client[] = []
): Client[] {
  const byKey = new Map<string, Client>();

  for (const c of existingClients) {
    const key = makeClientKey(c.phone, c.studioName || c.contactPerson);
    byKey.set(key, {
      ...c,
      totalBookings: 0,
      totalBilled: 0,
      totalPaid: 0,
      totalPending: 0,
    });
  }

  for (const b of bookings) {
    const key = makeClientKey(b.phone, b.studioOrClient || b.coupleNames);
    const prev = byKey.get(key);

    const totalAmount = Number(b.pricing?.totalAmount || 0);
    const paymentsSum = Array.isArray(b.pricing?.payments) && b.pricing.payments.length > 0
      ? b.pricing.payments.reduce((s, p) => s + (Number(p?.amount) || 0), 0)
      : (b.pricing?.advancePaid ? Number(b.pricing?.advanceAmount || 0) : 0) +
        (b.pricing?.finalPaid ? Number(b.pricing?.finalAmount || 0) : 0);
    const paid = Math.min(totalAmount || paymentsSum, paymentsSum);
    const pending = Math.max(0, totalAmount - paid);

    if (prev) {
      const latestDate =
        new Date(b.createdAt || 0).getTime() > new Date(prev.lastActive || 0).getTime()
          ? b.createdAt
          : prev.lastActive;
      byKey.set(key, {
        ...prev,
        studioName:
          prev.studioName && prev.studioName !== "ડાયરેક્ટ ક્લાયન્ટ"
            ? prev.studioName
            : b.studioOrClient || prev.studioName || "ડાયરેક્ટ ક્લાયન્ટ",
        contactPerson: prev.contactPerson || b.contactPerson || b.coupleNames || prev.studioName,
        phone: prev.phone || b.phone || "",
        email: prev.email || b.email || "",
        whatsappGroupUrl: prev.whatsappGroupUrl || b.whatsappGroupUrl,
        totalBookings: prev.totalBookings + 1,
        totalBilled: prev.totalBilled + totalAmount,
        totalPaid: prev.totalPaid + paid,
        totalPending: prev.totalPending + pending,
        lastActive: latestDate || prev.lastActive || new Date().toISOString(),
      });
    } else {
      const studioTitle = (b.studioOrClient || "").trim() || b.coupleNames || "ડાયરેક્ટ ક્લાયન્ટ";
      byKey.set(key, {
        id: `c_${key.replace(/[^a-z0-9]/gi, "_")}`,
        studioName: studioTitle,
        contactPerson: b.contactPerson || b.coupleNames || studioTitle,
        phone: b.phone || "",
        email: b.email || "",
        region: b.region || "indian",
        customerType: b.customerType || "new",
        country: b.country,
        city: b.city,
        whatsappGroupUrl: b.whatsappGroupUrl,
        notes: b.notes,
        totalBookings: 1,
        totalBilled: totalAmount,
        totalPaid: paid,
        totalPending: pending,
        createdAt: b.createdAt || new Date().toISOString(),
        lastActive: b.createdAt || new Date().toISOString(),
      });
    }
  }

  return Array.from(byKey.values()).sort(
    (a, b) => new Date(b.lastActive || 0).getTime() - new Date(a.lastActive || 0).getTime()
  );
}
