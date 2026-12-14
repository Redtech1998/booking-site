"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Booking, Client, Invoice, InvoiceItem } from "@/types";
import { ServiceDefinition } from "@/data/servicesData";
import {
  getCurrentFinancialYearCode,
  RSE_BANK_DEFAULTS,
  RSE_COMPANY_INFO,
} from "@/lib/invoiceDefaults";
import { Plus, Receipt, Trash2, X } from "lucide-react";

import { getIstTodayString } from "@/lib/slotCapacity";

interface CreateInvoiceModalProps {
  bookings: Booking[];
  clients: Client[];
  invoices: Invoice[];
  services: ServiceDefinition[];
  initialBookingId?: string;
  onClose: () => void;
  onCreateInvoice: (inv: Omit<Invoice, "id" | "createdAt">) => Promise<Invoice>;
  onCreated: (created: Invoice) => void;
}

interface DraftRow {
  id: string;
  serviceId: string;
  description: string;
  subDescription: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  sacCode: string;
}

function getDefaultDueDate(): string {
  const d = new Date(Date.now() + 7 * 86400000);
  return d.toISOString().split("T")[0];
}

function getNowTimeLabel(): string {
  return new Date()
    .toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
    .toUpperCase();
}

function getDefaultItemRate(srv: ServiceDefinition): number {
  if (srv.unitName === "MIN" && srv.ratePerMinute) return srv.ratePerMinute;
  if (srv.unitName === "HRS" && srv.ratePerHour) return srv.ratePerHour;
  if (srv.pricingType === "per_minute" && srv.ratePerMinute) return srv.ratePerMinute;
  if (srv.pricingType === "per_hour" && srv.ratePerHour) return srv.ratePerHour;
  return srv.basePriceINR ?? 0;
}

function getDefaultItemUnit(srv: ServiceDefinition): string {
  if (srv.unitName) return srv.unitName;
  if (srv.pricingType === "per_minute") return "MIN";
  if (srv.pricingType === "per_hour") return "HRS";
  if (srv.category === "reel") return "REEL";
  return "UNT";
}

export default function CreateInvoiceModal({
  bookings,
  clients,
  invoices,
  services,
  initialBookingId,
  onClose,
  onCreateInvoice,
  onCreated,
}: CreateInvoiceModalProps) {
  const [bookingId, setBookingId] = useState(initialBookingId || "");
  const [clientName, setClientName] = useState("");
  const [studioName, setStudioName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [placeOfSupply, setPlaceOfSupply] = useState(RSE_COMPANY_INFO.placeOfSupply);
  const [issueDate, setIssueDate] = useState(() => getIstTodayString());
  const [dueDate, setDueDate] = useState(getDefaultDueDate());
  const [currency, setCurrency] = useState<"INR" | "USD" | "GBP" | "EUR">("INR");
  const [taxMode, setTaxMode] = useState<"cgst_sgst" | "igst" | "export_lut">("cgst_sgst");
  const [discount, setDiscount] = useState("0");
  const [gstPercent, setGstPercent] = useState("0");
  const [previousBalance, setPreviousBalance] = useState("0");
  const [advancePaid, setAdvancePaid] = useState("0");
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Dynamic unique invoice number matching selected issueDate's Financial Year
  const nextNumber = useMemo(() => {
    const dt = issueDate ? new Date(`${issueDate}T00:00:00`) : new Date();
    const fy = getCurrentFinancialYearCode(isNaN(dt.getTime()) ? new Date() : dt);
    const prefix = `RS/SL/${fy}/`;
    const maxSeq = invoices.reduce((mx, inv) => {
      if (!inv.invoiceNumber?.startsWith(prefix)) return mx;
      const m = inv.invoiceNumber.match(/(\d+)$/);
      return m ? Math.max(mx, Number(m[1])) : mx;
    }, 0);
    return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
  }, [invoices, issueDate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const [rows, setRows] = useState<DraftRow[]>([
    {
      id: `row_${Date.now()}`,
      serviceId: "",
      description: "",
      subDescription: "",
      quantity: 1,
      unit: "UNT",
      unitPrice: 0,
      sacCode: "998386",
    },
  ]);

  const normalizeDigits = (val?: string) => (val || "").replace(/\D/g, "").slice(-10);

  const computeClientPreviousBalance = (targetPhone: string, excludeBookingId?: string): number => {
    const cleanPhone = normalizeDigits(targetPhone);
    if (!cleanPhone) return 0;

    // Sum unpaid balances on existing archived invoices for this client
    const invDue = invoices
      .filter((i) => normalizeDigits(i.phone) === cleanPhone && i.status !== "cancelled")
      .reduce((acc, i) => acc + Math.max(0, i.balanceDue || 0), 0);

    const getBookingPaid = (b: Booking) =>
      Array.isArray(b.pricing?.payments) && b.pricing.payments.length > 0
        ? b.pricing.payments.reduce((s, p) => s + (Number(p?.amount) || 0), 0)
        : (b.pricing?.advancePaid ? Number(b.pricing?.advanceAmount || 0) : 0) +
          (b.pricing?.finalPaid ? Number(b.pricing?.finalAmount || 0) : 0);

    // Sum pending balances on uninvoiced bookings (plus any unpaid older archived invoices)
    const invoicedBookingIds = new Set(invoices.map((i) => i.bookingId).filter(Boolean));
    const uninvoicedBookingsDue = bookings
      .filter((b) => normalizeDigits(b.phone) === cleanPhone && b.id !== excludeBookingId && !invoicedBookingIds.has(b.id))
      .reduce((acc, b) => acc + Math.max(0, (b.pricing?.totalAmount || 0) - getBookingPaid(b)), 0);

    return invDue + uninvoicedBookingsDue;
  };

  const handleSelectBooking = (bId: string) => {
    setBookingId(bId);
    const bk = bookings.find((b) => b.id === bId);
    if (!bk) return;

    const paidAmt =
      Array.isArray(bk.pricing?.payments) && bk.pricing.payments.length > 0
        ? bk.pricing.payments.reduce((s, p) => s + (Number(p?.amount) || 0), 0)
        : (bk.pricing?.advancePaid ? bk.pricing?.advanceAmount || 0 : 0) +
          (bk.pricing?.finalPaid ? bk.pricing?.finalAmount || 0 : 0);

    const nextCurr = bk.pricing?.currency || (bk.region === "foreign" ? "USD" : "INR");
    const pos = bk.country && bk.country !== "India" ? bk.country : bk.city || "Gujarat";
    setCurrency(nextCurr);
    setTaxMode(
      bk.region === "foreign" || nextCurr !== "INR"
        ? "export_lut"
        : pos.toLowerCase().includes("gujarat")
        ? "cgst_sgst"
        : "igst"
    );
    if (bk.region === "foreign") setGstPercent("0");

    setClientName(bk.coupleNames || bk.contactPerson || bk.studioOrClient);
    setStudioName(bk.studioOrClient || "");
    setPhone(bk.phone);
    setAddress(bk.city ? `${bk.city}, ${bk.country || "India"}` : bk.country || "");
    setPlaceOfSupply(pos);
    setAdvancePaid(String(paidAmt));
    setPreviousBalance(String(computeClientPreviousBalance(bk.phone, bk.id)));

    const matchedSrv = services.find((s) => s.id === bk.serviceId);
    const total = bk.pricing?.totalAmount || matchedSrv?.basePriceINR || 0;

    setRows([
      {
        id: `row_${Date.now()}`,
        serviceId: matchedSrv?.id || "",
        description: bk.packageType || matchedSrv?.name || "Video Editing Service",
        subDescription: `Slot: ${bk.slotDate}${bk.deliveryDate ? ` · Delivery: ${bk.deliveryDate}` : ""}`,
        quantity: 1,
        unit: matchedSrv ? getDefaultItemUnit(matchedSrv) : "UNT",
        unitPrice: total,
        sacCode: matchedSrv?.sacCode || "998386",
      },
    ]);
  };

  useEffect(() => {
    if (initialBookingId) {
      handleSelectBooking(initialBookingId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBookingId]);

  const handlePickClient = (clientId: string) => {
    const cl = clients.find((c) => c.id === clientId);
    if (!cl) return;
    setBookingId("");
    setClientName(cl.contactPerson || cl.studioName);
    setStudioName(cl.studioName || "");
    setPhone(cl.phone);
    setAddress(cl.city ? `${cl.city}, ${cl.country || "India"}` : cl.country || "");
    setPlaceOfSupply(cl.country && cl.country !== "India" ? cl.country : cl.city || "Gujarat");
    setCurrency(cl.region === "foreign" ? "USD" : "INR");
    setTaxMode(cl.region === "foreign" ? "export_lut" : "cgst_sgst");
    setPreviousBalance(String(computeClientPreviousBalance(cl.phone) || cl.totalPending || 0));
  };

  const addRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        serviceId: "",
        description: "",
        subDescription: "",
        quantity: 1,
        unit: "UNT",
        unitPrice: 0,
        sacCode: "998386",
      },
    ]);
  };

  const updateRow = (rowId: string, patch: Partial<DraftRow>) => {
    setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, ...patch } : r)));
  };

  const handlePickRowService = (rowId: string, srvId: string) => {
    const srv = services.find((s) => s.id === srvId);
    if (!srv) {
      updateRow(rowId, { serviceId: "" });
      return;
    }
    updateRow(rowId, {
      serviceId: srv.id,
      description: srv.name,
      unit: getDefaultItemUnit(srv),
      unitPrice: getDefaultItemRate(srv),
      sacCode: srv.sacCode || "998386",
    });
    if (typeof srv.gstPercent === "number" && Number(gstPercent) === 0 && srv.gstPercent > 0) {
      setGstPercent(String(srv.gstPercent));
    }
  };

  const totals = useMemo(() => {
    const subtotal = rows.reduce(
      (sum, r) => sum + Math.round((Number(r.quantity) || 0) * (Number(r.unitPrice) || 0)),
      0
    );
    const disc = Math.max(0, Number(discount) || 0);
    const taxableValue = Math.max(0, subtotal - disc);
    const gstPct = Math.max(0, Number(gstPercent) || 0);
    const taxAmount = Math.round((taxableValue * gstPct) / 100);
    const totalAmount = taxableValue + taxAmount;
    const prevBal = Math.max(0, Number(previousBalance) || 0);
    const advPaid = Math.max(0, Number(advancePaid) || 0);
    const invoiceBalanceDue = Math.max(0, totalAmount - advPaid);
    const currentBalance = Math.max(0, totalAmount + prevBal - advPaid);

    return {
      subtotal,
      disc,
      taxableValue,
      gstPct,
      taxAmount,
      totalAmount,
      prevBal,
      advPaid,
      invoiceBalanceDue,
      currentBalance,
    };
  }, [rows, discount, gstPercent, previousBalance, advancePaid]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    setSaveError(null);

    try {
      const linkedBooking = bookings.find((b) => b.id === bookingId);
      const items: InvoiceItem[] = rows
        .filter((r) => r.description.trim() || r.unitPrice > 0)
        .map((r) => {
          const qty = Math.max(0.01, Number(r.quantity) || 1);
          const rate = Math.max(0, Number(r.unitPrice) || 0);
          return {
            id: r.id,
            description: r.description.trim() || "Video Post Production Service",
            subDescription: r.subDescription.trim() || undefined,
            unit: r.unit || "UNT",
            sacCode: r.sacCode.trim() || "998386",
            unitPrice: rate,
            quantity: qty,
            rateType: r.unit === "MIN" ? "per_min" : r.unit === "HRS" ? "per_hour" : "fixed",
            gstPercent: totals.gstPct,
            amount: Math.round(qty * rate),
          };
        });

      const status =
        totals.invoiceBalanceDue === 0
          ? "paid"
          : totals.advPaid > 0
            ? "partially_paid"
            : "unpaid";

      const created = await onCreateInvoice({
        invoiceNumber: nextNumber,
        bookingId: bookingId || undefined,
        bookingCode: linkedBooking?.code,
        clientName: clientName.trim(),
        studioName: studioName.trim() || undefined,
        phone: phone.trim(),
        address: address.trim() || undefined,
        placeOfSupply: placeOfSupply.trim() || "Gujarat",
        issueDate,
        issueTime: getNowTimeLabel(),
        dueDate: dueDate || undefined,
        items:
          items.length > 0
            ? items
            : [
                {
                  id: `item_${Date.now()}`,
                  description: "Video Editing Service",
                  unit: "UNT",
                  sacCode: "998386",
                  unitPrice: 0,
                  quantity: 1,
                  rateType: "fixed",
                  amount: 0,
                },
              ],
        subtotal: totals.subtotal,
        discount: totals.disc,
        gstPercent: taxMode === "export_lut" ? 0 : totals.gstPct,
        taxMode,
        taxAmount: taxMode === "export_lut" ? 0 : totals.taxAmount,
        previousBalance: totals.prevBal,
        totalAmount: taxMode === "export_lut" ? totals.taxableValue : totals.totalAmount,
        advancePaid: totals.advPaid,
        balanceDue: Math.max(
          0,
          (taxMode === "export_lut" ? totals.taxableValue : totals.totalAmount) - totals.advPaid
        ),
        status,
        currency,
        notes: notes.trim() || undefined,
        bankDetails: RSE_BANK_DEFAULTS,
      });
      onCreated(created);
    } catch (err: any) {
      setSaveError(err?.message || "ઇન્વોઇસ સેવ કરવામાં ભૂલ આવી. ફરી પ્રયાસ કરો.");
    } finally {
      setIsSaving(false);
    }
  };

  const currSym = currency === "USD" ? "$" : currency === "GBP" ? "£" : currency === "EUR" ? "€" : "₹";

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex items-start sm:items-center justify-center p-4 overflow-y-auto overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-label="નવું Tax Invoice બનાવો"
      onClick={onClose}
    >
      <div
        className="bg-white border border-black/10 rounded-[22px] w-full max-w-3xl max-h-[92vh] overflow-y-auto shadow-2xl p-6 custom-scrollbar my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-start mb-4">
          <div>
            <h3 className="text-[18px] font-bold text-[#1d1d1f]">
              નવું Tax Invoice બનાવો ({nextNumber})
            </h3>
            <p className="text-[12px] text-[#86868b] mt-0.5">
              {RSE_COMPANY_INFO.legalName} — બિલ MongoDB માં કાયમ માટે સેવ થશે
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-black/5 hover:bg-black/10 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 text-[#1d1d1f]" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Quick Pick Booking or Client */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#f5f5f7] border border-black/[0.06]">
            <div>
              <label className="block text-[11px] font-bold text-[#4c1c36] mb-1">
                બુકિંગ સ્લોટમાંથી ભરો (વૈકલ્પિક)
              </label>
              <select
                value={bookingId}
                onChange={(e) => handleSelectBooking(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white border border-black/10 text-[12px] text-[#1d1d1f]"
              >
                <option value="">-- બુકિંગ પસંદ કરો --</option>
                {bookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.coupleNames || b.studioOrClient} ({b.packageType})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#1d1d1f] mb-1">
                અથવા ક્લાયન્ટ ડિરેક્ટરીમાંથી પસંદ કરો
              </label>
              <select
                defaultValue=""
                onChange={(e) => handlePickClient(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white border border-black/10 text-[12px] text-[#1d1d1f]"
              >
                <option value="">-- ક્લાયન્ટ પસંદ કરો --</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.studioName || c.contactPerson} ({c.phone})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Client Billing Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#6e6e73] mb-1">
                ક્લાયન્ટ / પાર્ટી નામ *
              </label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="દા.ત. Rakeshbhai"
                className="w-full px-3 py-2 rounded-xl bg-[#f5f5f7] border border-black/10 text-[13px] text-[#1d1d1f]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#6e6e73] mb-1">
                સ્ટુડિયો / ડિપાર્ટમેન્ટ નામ
              </label>
              <input
                type="text"
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                placeholder="સ્ટુડિયો અથવા કંપની"
                className="w-full px-3 py-2 rounded-xl bg-[#f5f5f7] border border-black/10 text-[13px] text-[#1d1d1f]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#6e6e73] mb-1">
                WhatsApp / મોબાઈલ *
              </label>
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98..."
                className="w-full px-3 py-2 rounded-xl bg-[#f5f5f7] border border-black/10 text-[13px] text-[#1d1d1f]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-[#6e6e73] mb-1">
                સરનામું (Bill To Address)
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="ઓફિસ / સ્ટુડિયો સરનામું અને પિનકોડ"
                className="w-full px-3 py-2 rounded-xl bg-[#f5f5f7] border border-black/10 text-[12px] text-[#1d1d1f]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#6e6e73] mb-1">
                Place of Supply
              </label>
              <input
                type="text"
                value={placeOfSupply}
                onChange={(e) => setPlaceOfSupply(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#f5f5f7] border border-black/10 text-[12px] text-[#1d1d1f]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-semibold text-[#6e6e73] mb-1">
                  બિલ તારીખ
                </label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="w-full px-2 py-2 rounded-xl bg-[#f5f5f7] border border-black/10 text-[11px] text-[#1d1d1f]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[#6e6e73] mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-2 py-2 rounded-xl bg-[#f5f5f7] border border-black/10 text-[11px] text-[#1d1d1f]"
                />
              </div>
            </div>
          </div>

          {/* Line Items Builder */}
          <div className="border border-black/10 rounded-2xl overflow-hidden">
            <div className="bg-[#f5f5f7] px-4 py-2.5 flex items-center justify-between border-b border-black/10">
              <span className="text-[12px] font-bold text-[#1d1d1f]">
                સર્વિસ અને આઈટમ વિગતો (Services / Items)
              </span>
              <button
                type="button"
                onClick={addRow}
                className="px-2.5 py-1 rounded-lg bg-[#4c1c36] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                લાઈન ઉમેરો
              </button>
            </div>

            <div className="divide-y divide-black/[0.06] p-3 space-y-3">
              {rows.map((row, idx) => {
                const rowAmt = Math.round(
                  (Number(row.quantity) || 0) * (Number(row.unitPrice) || 0)
                );
                return (
                  <div key={row.id} className="pt-2 first:pt-0 space-y-2">
                    <div className="grid grid-cols-12 gap-2 items-end">
                      <div className="col-span-12 sm:col-span-5">
                        <label className="block text-[10px] font-bold text-[#86868b] mb-1">
                          #{idx + 1} કેટલોગમાંથી પસંદ કરો અથવા નામ લખો
                        </label>
                        <select
                          value={row.serviceId}
                          onChange={(e) => handlePickRowService(row.id, e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#f9f9fb] border border-black/10 text-[11px] text-[#1d1d1f] mb-1.5"
                        >
                          <option value="">-- સર્વિસ માસ્ટરમાંથી પસંદ કરો --</option>
                          {services.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} (₹{getDefaultItemRate(s).toLocaleString("en-IN")}/
                              {getDefaultItemUnit(s)})
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          required
                          value={row.description}
                          onChange={(e) => updateRow(row.id, { description: e.target.value })}
                          placeholder="સર્વિસનું નામ (દા.ત. Wedding Highlight)"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-black/15 text-[12px] font-bold text-[#1d1d1f]"
                        />
                      </div>

                      <div className="col-span-4 sm:col-span-2">
                        <label className="block text-[10px] font-bold text-[#86868b] mb-1">
                          QTY
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={row.quantity}
                          onChange={(e) =>
                            updateRow(row.id, { quantity: parseFloat(e.target.value) || 0 })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-black/15 text-[12px] font-bold text-[#1d1d1f]"
                        />
                      </div>

                      <div className="col-span-4 sm:col-span-2">
                        <label className="block text-[10px] font-bold text-[#6e6e73] mb-1">
                          UNIT
                        </label>
                        <select
                          value={row.unit}
                          onChange={(e) => updateRow(row.id, { unit: e.target.value })}
                          className="w-full px-1.5 py-1.5 rounded-lg bg-white border border-black/15 text-[11px] font-semibold"
                        >
                          <option value="UNT">UNT</option>
                          <option value="MIN">MIN</option>
                          <option value="HRS">HRS</option>
                          <option value="REEL">REEL</option>
                        </select>
                      </div>

                      <div className="col-span-4 sm:col-span-2">
                        <label className="block text-[10px] font-bold text-[#6e6e73] mb-1">
                          RATE ({currSym})
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={row.unitPrice}
                          onChange={(e) =>
                            updateRow(row.id, { unitPrice: parseFloat(e.target.value) || 0 })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-black/15 text-[12px] font-bold font-mono text-[#1d1d1f]"
                        />
                      </div>

                      <div className="col-span-10 sm:col-span-2 text-right">
                        <label className="block text-[10px] font-bold text-[#6e6e73] mb-1">
                          AMT
                        </label>
                        <div className="py-1.5 text-[12px] font-bold font-mono text-[#1d1d1f] tabular-nums">
                          {currSym}{rowAmt.toLocaleString("en-IN")}
                        </div>
                      </div>

                      <div className="col-span-2 sm:col-span-1 flex justify-end">
                        {rows.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setRows((prev) => prev.filter((item) => item.id !== row.id))
                            }
                            className="p-1.5 rounded-lg text-[#86868b] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            title="લાઈન કાઢી નાખો"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-9">
                        <input
                          type="text"
                          value={row.subDescription}
                          onChange={(e) =>
                            updateRow(row.id, { subDescription: e.target.value })
                          }
                          placeholder="વધારાની વિગત / તારીખ / સમય (દા.ત. કાર્યક્રમ કવરેજ વિગત - વૈકલ્પિક)"
                          className="w-full px-2.5 py-1 rounded-lg bg-[#f9f9fb] border border-black/[0.06] text-[11px] text-[#6e6e73]"
                        />
                      </div>
                      <div className="col-span-3">
                        <input
                          type="text"
                          value={row.sacCode}
                          onChange={(e) => updateRow(row.id, { sacCode: e.target.value })}
                          placeholder="SAC (998386)"
                          className="w-full px-2.5 py-1 rounded-lg bg-[#f9f9fb] border border-black/[0.06] text-[11px] font-mono text-[#6e6e73]"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Currency, Tax Mode, Discount, GST, Previous Balance, Advance */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                ચલણ (Currency)
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-[#f5f5f7] border border-black/10 text-[13px] font-semibold"
              >
                <option value="INR">🇮🇳 INR (₹)</option>
                <option value="USD">🇺🇸 USD ($)</option>
                <option value="GBP">🇬🇧 GBP (£)</option>
                <option value="EUR">🇪🇺 EUR (€)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                GST પ્રકાર (Tax Mode)
              </label>
              <select
                value={taxMode}
                onChange={(e) => {
                  const m = e.target.value as any;
                  setTaxMode(m);
                  if (m === "export_lut") setGstPercent("0");
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#f5f5f7] border border-black/10 text-[13px] font-semibold"
              >
                <option value="cgst_sgst">ગુજરાત (CGST + SGST)</option>
                <option value="igst">ગુજરાત બહાર (IGST)</option>
                <option value="export_lut">ફોરેન Export (0% LUT)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                GST %
              </label>
              <select
                value={taxMode === "export_lut" ? "0" : gstPercent}
                disabled={taxMode === "export_lut"}
                onChange={(e) => setGstPercent(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#f5f5f7] border border-black/10 text-[13px] font-semibold disabled:opacity-60"
              >
                <option value="0">0% (No Tax / Exempt)</option>
                <option value="18">
                  {taxMode === "igst" ? "18% IGST" : "18% (9% CGST + 9% SGST)"}
                </option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                ડિસ્કાઉન્ટ ({currSym})
              </label>
              <input
                type="number"
                min="0"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#f5f5f7] border border-black/10 text-[13px] font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                અગાઉની બાકી (Previous Balance {currSym})
              </label>
              <input
                type="number"
                min="0"
                value={previousBalance}
                onChange={(e) => setPreviousBalance(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#fff8f1] border border-amber-300 text-[13px] font-bold font-mono text-amber-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                જમા / એડવાન્સ (Advance Paid {currSym})
              </label>
              <input
                type="number"
                min="0"
                value={advancePaid}
                onChange={(e) => setAdvancePaid(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#f0fdf4] border border-emerald-300 text-[13px] font-bold font-mono text-emerald-700"
              />
            </div>
          </div>

          {saveError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-800">
              ⚠️ {saveError}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-[#6e6e73] mb-1">
              બિલ નોંધ (Terms / Notes - વૈકલ્પિક)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="વધારાની નોંધ..."
              className="w-full px-3 py-2 rounded-xl bg-[#f5f5f7] border border-black/10 text-[12px]"
            />
          </div>

          {/* Summary Bar */}
          <div className="p-4 rounded-xl bg-[#4c1c36]/5 border border-[#4c1c36]/15 flex flex-wrap justify-between items-center gap-3 text-[12px]">
            <div className="flex flex-wrap gap-4">
              <div>
                <span className="text-[#525252]">આ બિલની રકમ: </span>
                <strong className="font-mono text-[#1d1d1f]">
                  {currSym}{(taxMode === "export_lut" ? totals.taxableValue : totals.totalAmount).toLocaleString("en-IN")}
                </strong>
              </div>
              {totals.prevBal > 0 && (
                <div>
                  <span className="text-[#525252]">+ અગાઉની બાકી: </span>
                  <strong className="font-mono text-amber-700">
                    {currSym}{totals.prevBal.toLocaleString("en-IN")}
                  </strong>
                </div>
              )}
              {totals.advPaid > 0 && (
                <div>
                  <span className="text-[#525252]">- જમા: </span>
                  <strong className="font-mono text-emerald-700">
                    {currSym}{totals.advPaid.toLocaleString("en-IN")}
                  </strong>
                </div>
              )}
            </div>
            <div>
              <span className="text-[#525252] font-semibold">કુલ બાકી (Current Balance): </span>
              <strong className="text-[16px] font-bold font-mono text-[#4c1c36]">
                {currSym}
                {Math.max(
                  0,
                  (taxMode === "export_lut" ? totals.taxableValue : totals.totalAmount) +
                    totals.prevBal -
                    totals.advPaid
                ).toLocaleString("en-IN")}
              </strong>
            </div>
          </div>

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-black/10 text-[#6e6e73] font-semibold text-[13px] cursor-pointer"
            >
              રદ કરો
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-[1.5] py-2.5 rounded-xl bg-[#4c1c36] hover:bg-[#3a1428] disabled:opacity-60 text-white font-bold text-[13px] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Receipt className="w-4 h-4" />
              {isSaving ? "બિલ સેવ થઈ રહ્યું છે..." : "Tax Invoice સેવ કરો અને જુઓ"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
