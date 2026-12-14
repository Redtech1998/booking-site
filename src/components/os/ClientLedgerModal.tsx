"use client";

import React, { useEffect, useState } from "react";
import { BookOpen, Phone, Printer, Plus, CheckCircle2, X } from "lucide-react";
import { Booking, Client } from "@/types";
import { buildSafeWhatsAppUrl } from "@/lib/clientMessages";

interface ClientLedgerModalProps {
  client: Client;
  bookings: Booking[];
  onClose: () => void;
  onRecordPayment: (
    bookingId: string,
    amountPaidNow: number,
    paymentType: "advance" | "final" | "partial",
    mode: string,
    note?: string
  ) => void;
  onAddRepeatSlot: (client: Client) => void;
}

function normalizePhone(phone?: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export default function ClientLedgerModal({
  client,
  bookings,
  onClose,
  onRecordPayment,
  onAddRepeatSlot,
}: ClientLedgerModalProps) {
  const clientPhoneKey = normalizePhone(client.phone);
  const clientBookings = bookings
    .filter((b) => {
      const bPhone = normalizePhone(b.phone);
      if (clientPhoneKey && bPhone) return bPhone === clientPhoneKey;
      return (b.studioOrClient || "").trim().toLowerCase() === (client.studioName || "").trim().toLowerCase();
    })
    .sort((a, b) => new Date(a.slotDate).getTime() - new Date(b.slotDate).getTime());

  const [payingBookingId, setPayingBookingId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payType, setPayType] = useState<"advance" | "final" | "partial">("partial");
  const [payMode, setPayMode] = useState<string>("UPI");
  const [payNote, setPayNote] = useState<string>("");

  const sym = client.region === "foreign" ? "$" : "₹";

  let totalBilled = 0;
  let totalPaid = 0;
  const rows = clientBookings.map((b) => {
    const total = Number(b.pricing?.totalAmount || 0);
    const paymentsSum =
      Array.isArray(b.pricing?.payments) && b.pricing.payments.length > 0
        ? b.pricing.payments.reduce((s, p) => s + (Number(p?.amount) || 0), 0)
        : (b.pricing?.advancePaid ? Number(b.pricing?.advanceAmount || 0) : 0) +
          (b.pricing?.finalPaid ? Number(b.pricing?.finalAmount || 0) : 0);
    const paid = Math.min(total || paymentsSum, paymentsSum);
    const pending = Math.max(0, total - paid);
    totalBilled += total;
    totalPaid += paid;
    return { booking: b, total, paid, pending };
  });
  const totalPending = Math.max(0, totalBilled - totalPaid);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const waStatementLines = rows
    .map(
      (r, idx) =>
        `${idx + 1}. ${r.booking.code} (${r.booking.coupleNames}) • ${sym}${r.total.toLocaleString("en-IN")} | જમા: ${sym}${r.paid.toLocaleString("en-IN")} | બાકી: ${sym}${r.pending.toLocaleString("en-IN")}`
    )
    .join("\n");

  const waMessage = `નમસ્તે ${client.studioName},\nRSE Post Production House તરફથી આપની ખાતાવહી (Account Ledger):\n\n${waStatementLines}\n\nકુલ બિલ: ${sym}${totalBilled.toLocaleString("en-IN")}\nકુલ જમા: ${sym}${totalPaid.toLocaleString("en-IN")}\nકુલ બાકી રકમ: ${sym}${totalPending.toLocaleString("en-IN")}\n\nઆભાર 🙏`;

  const waUrl = buildSafeWhatsAppUrl(client.phone, waMessage, client.region);

  return (
    <div
      className="fixed inset-0 z-[65] flex items-start sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={`ક્લાયન્ટ ખાતાવહી — ${client.studioName}`}
      onClick={onClose}
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              body * { visibility: hidden !important; }
              #printableClientLedgerArea, #printableClientLedgerArea * { visibility: visible !important; }
              #printableClientLedgerArea {
                position: static !important;
                width: 100% !important;
                max-height: none !important;
                overflow: visible !important;
                border: none !important;
                box-shadow: none !important;
              }
            }
          `,
        }}
      />
      <div
        id="printableClientLedgerArea"
        className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-[#E4E1DA] max-h-[90vh] flex flex-col overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#FAF9F6] border-b border-[#E4E1DA] flex items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="h-10 w-10 rounded-2xl bg-[#6B2E4C] text-white flex items-center justify-center shrink-0">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#1C1C1E]">
                ક્લાયન્ટ ખાતાવહી (Account Ledger) — {client.studioName}
              </h3>
              <p className="text-xs text-[#6E6E73]">
                {client.contactPerson} • {client.phone} {client.email ? `• ${client.email}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-xl border border-[#D1D1D6] bg-white text-xs font-semibold hover:bg-[#FAF9F6] flex items-center space-x-1 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>પ્રિન્ટ / PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-black/[0.06] text-[#6E6E73] cursor-pointer"
              aria-label="Close Ledger"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 px-6 py-4 bg-white border-b border-[#E4E1DA]">
          <div className="p-3 rounded-2xl bg-[#FAF9F6] border border-[#E4E1DA]">
            <span className="text-[11px] font-semibold text-[#6E6E73] block">કુલ બિલિંગ ({rows.length} સ્લોટ્સ)</span>
            <span className="text-lg font-extrabold text-[#1C1C1E] tabular-nums">
              {sym}{totalBilled.toLocaleString("en-IN")}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200">
            <span className="text-[11px] font-semibold text-emerald-800 block">કુલ જમા (Received)</span>
            <span className="text-lg font-extrabold text-emerald-800 tabular-nums">
              {sym}{totalPaid.toLocaleString("en-IN")}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-[#6B2E4C]/[0.06] border border-[#6B2E4C]/25">
            <span className="text-[11px] font-semibold text-[#6B2E4C] block">નેટ બાકી ઉઘરાણી (Due)</span>
            <span className="text-lg font-extrabold text-[#6B2E4C] tabular-nums">
              {sym}{totalPending.toLocaleString("en-IN")}
            </span>
          </div>
        </div>

        {/* Statement Table */}
        <div className="flex-1 overflow-auto px-6 py-4 space-y-3">
          {rows.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#525252] border border-dashed border-[#E4E1DA] rounded-2xl">
              આ ક્લાયન્ટ માટે હજી સુધી કોઈ બુકિંગ કે બિલિંગ એન્ટ્રી નથી.
            </div>
          ) : (
          <table className="w-full min-w-[540px] text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E4E1DA] text-[11px] uppercase text-[#6E6E73] font-bold">
                <th className="py-2 pr-2">કોડ / તારીખ</th>
                <th className="py-2 px-2">કામ / કપલ</th>
                <th className="py-2 px-2 text-right">કુલ રકમ</th>
                <th className="py-2 px-2 text-right">જમા</th>
                <th className="py-2 px-2 text-right">બાકી</th>
                <th className="py-2 pl-2 text-right">પેમેન્ટ એન્ટ્રી</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E1DA]">
              {rows.map(({ booking: b, total, paid, pending }) => (
                <React.Fragment key={b.id}>
                  <tr className="hover:bg-[#FAF9F6]/70">
                    <td className="py-2.5 pr-2 whitespace-nowrap">
                      <span className="font-mono font-bold text-[#6B2E4C] block">{b.code}</span>
                      <span className="text-[11px] text-[#6E6E73] font-mono">{b.slotDate}</span>
                    </td>
                    <td className="py-2.5 px-2">
                      <span className="font-bold text-[#1C1C1E] block">{b.coupleNames}</span>
                      <span className="text-[11px] text-[#6E6E73] line-clamp-1">{b.packageType}</span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold tabular-nums">
                      {sym}{total.toLocaleString("en-IN")}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-700 tabular-nums">
                      {sym}{paid.toLocaleString("en-IN")}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-extrabold tabular-nums text-[#6B2E4C]">
                      {sym}{pending.toLocaleString("en-IN")}
                    </td>
                    <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                      {pending > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPayingBookingId(payingBookingId === b.id ? null : b.id);
                            setPayAmount(pending);
                            setPayType(paid === 0 ? "advance" : "final");
                            setPayNote("");
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#6B2E4C]/10 hover:bg-[#6B2E4C] text-[#6B2E4C] hover:text-white text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          + જમા કરો
                        </button>
                      ) : (
                        <span className="inline-flex items-center space-x-1 text-emerald-700 font-bold text-[11px]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>ક્લીયર</span>
                        </span>
                      )}
                    </td>
                  </tr>

                  {payingBookingId === b.id && (
                    <tr className="bg-[#FAF9F6]">
                      <td colSpan={6} className="p-3 rounded-xl">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <input
                            type="number"
                            min={1}
                            value={payAmount}
                            onChange={(e) => setPayAmount(Number(e.target.value))}
                            className="w-28 px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white font-mono font-bold"
                            placeholder="રકમ"
                          />
                          <select
                            value={payType}
                            onChange={(e) => setPayType(e.target.value as any)}
                            className="px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white"
                          >
                            <option value="advance">એડવાન્સ</option>
                            <option value="partial">પાર્ટ પેમેન્ટ</option>
                            <option value="final">ફાઇનલ પેમેન્ટ</option>
                          </select>
                          <select
                            value={payMode}
                            onChange={(e) => setPayMode(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white"
                          >
                            <option value="UPI">UPI / GPay</option>
                            <option value="Bank">Bank Transfer</option>
                            <option value="Cash">Cash</option>
                          </select>
                          <input
                            type="text"
                            value={payNote}
                            onChange={(e) => setPayNote(e.target.value)}
                            placeholder="નોંધ (વૈકલ્પિક)…"
                            className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (payAmount > 0) {
                                onRecordPayment(b.id, payAmount, payType, payMode, payNote);
                                setPayingBookingId(null);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 cursor-pointer"
                          >
                            ✓ સેવ કરો
                          </button>
                          <button
                            type="button"
                            onClick={() => setPayingBookingId(null)}
                            className="px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white cursor-pointer"
                          >
                            રદ
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 bg-[#FAF9F6] border-t border-[#E4E1DA] flex flex-wrap items-center justify-between gap-2 print:hidden">
          <button
            type="button"
            onClick={() => {
              onClose();
              onAddRepeatSlot(client);
            }}
            className="px-3.5 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-bold text-[#1C1C1E] hover:border-[#6B2E4C] flex items-center space-x-1.5 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-[#6B2E4C]" />
            <span>આ ક્લાયન્ટનો બીજો સ્લોટ ઉમેરો</span>
          </button>

          {client.phone && (
            <a
              href={waUrl}
              target="_blank"
              rel="noreferrer"
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 flex items-center space-x-1.5"
            >
              <Phone className="h-3.5 w-3.5" />
              <span>WhatsApp પર ખાતાવહી મોકલો</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
