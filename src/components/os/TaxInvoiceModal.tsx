"use client";

import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Invoice } from "@/types";
import {
  formatInvoiceDateDDMMYYYY,
  numberToIndianWords,
  RSE_BANK_DEFAULTS,
  RSE_COMPANY_INFO,
} from "@/lib/invoiceDefaults";
import { Check, MessageSquare, Printer, X } from "lucide-react";

import { buildSafeWhatsAppUrl } from "@/lib/clientMessages";

interface TaxInvoiceModalProps {
  invoice: Invoice;
  onClose: () => void;
  onMarkPaid: (updated: Invoice) => void;
}

export default function TaxInvoiceModal({
  invoice,
  onClose,
  onMarkPaid,
}: TaxInvoiceModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  const bank = {
    accountName: invoice.bankDetails?.accountName || RSE_BANK_DEFAULTS.accountName,
    accountNumber: invoice.bankDetails?.accountNumber || RSE_BANK_DEFAULTS.accountNumber,
    ifsc: invoice.bankDetails?.ifsc || RSE_BANK_DEFAULTS.ifsc,
    bankName: invoice.bankDetails?.bankName || RSE_BANK_DEFAULTS.bankName,
    upiId: invoice.bankDetails?.upiId || RSE_BANK_DEFAULTS.upiId,
  };

  const currency = invoice.currency || "INR";
  const currSym = currency === "USD" ? "$" : currency === "GBP" ? "£" : currency === "EUR" ? "€" : "₹";
  const taxMode =
    invoice.taxMode ||
    (currency !== "INR"
      ? "export_lut"
      : (invoice.placeOfSupply || "Gujarat").toLowerCase().includes("gujarat")
      ? "cgst_sgst"
      : "igst");

  const previousBalance = Math.max(0, invoice.previousBalance ?? 0);
  const advancePaid = Math.max(0, invoice.advancePaid ?? 0);
  const invoiceTotal = Math.max(0, invoice.totalAmount ?? 0);
  const subtotal = Math.max(0, invoice.subtotal ?? invoiceTotal);
  const discountAmt = Math.max(0, invoice.discount ?? 0);
  const taxAmt = Math.max(0, invoice.taxAmount ?? 0);
  const currentBalance = Math.max(0, invoiceTotal + previousBalance - advancePaid);
  const qrPayAmount = currentBalance > 0 ? currentBalance : invoiceTotal;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (currency !== "INR") {
      setQrDataUrl("");
      return;
    }
    const upiUri = `upi://pay?pa=${encodeURIComponent(bank.upiId)}&pn=${encodeURIComponent(
      RSE_COMPANY_INFO.legalName
    )}${qrPayAmount > 0 ? `&am=${qrPayAmount}` : ""}&cu=INR`;
    QRCode.toDataURL(upiUri, {
      width: 140,
      margin: 1,
      color: { dark: "#111827", light: "#ffffff" },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(""));
  }, [bank.upiId, qrPayAmount, currency]);

  const totalQty = useMemo(
    () => invoice.items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0),
    [invoice.items]
  );

  // Group HSN/SAC tax summary rows with proportional discount distribution
  const taxBreakdown = useMemo(() => {
    const gstPct = taxMode === "export_lut" ? 0 : Math.max(0, invoice.gstPercent ?? 0);
    const halfPct = gstPct / 2;
    const disc = Math.max(0, invoice.discount ?? 0);
    const groups = new Map<string, number>();
    let totalRaw = 0;

    for (const item of invoice.items) {
      const key = (item.sacCode || "-").trim() || "-";
      const amt = item.amount || 0;
      groups.set(key, (groups.get(key) || 0) + amt);
      totalRaw += amt;
    }

    let remainingDisc = Math.min(disc, totalRaw);
    const rawEntries = Array.from(groups.entries());
    const entries = rawEntries.map(([sac, rawVal], i) => {
      const shareDisc =
        totalRaw > 0
          ? i === rawEntries.length - 1
            ? remainingDisc
            : Math.min(remainingDisc, Math.round((rawVal / totalRaw) * disc))
          : 0;
      remainingDisc = Math.max(0, remainingDisc - shareDisc);
      const taxable = Math.max(0, rawVal - shareDisc);
      const totalTax = Math.round((taxable * gstPct) / 100);
      const halfTax = taxMode === "cgst_sgst" ? Math.round((totalTax / 2) * 100) / 100 : 0;
      return {
        sac,
        taxable,
        cgstPct: taxMode === "cgst_sgst" ? halfPct : 0,
        cgstAmt: halfTax,
        sgstPct: taxMode === "cgst_sgst" ? halfPct : 0,
        sgstAmt: halfTax,
        igstPct: taxMode === "igst" ? gstPct : 0,
        igstAmt: taxMode === "igst" ? totalTax : 0,
        totalTax,
      };
    });

    if (entries.length === 0) {
      entries.push({
        sac: "-",
        taxable: Math.max(0, invoice.subtotal - disc),
        cgstPct: taxMode === "cgst_sgst" ? halfPct : 0,
        cgstAmt: 0,
        sgstPct: taxMode === "cgst_sgst" ? halfPct : 0,
        sgstAmt: 0,
        igstPct: taxMode === "igst" ? gstPct : 0,
        igstAmt: 0,
        totalTax: invoice.taxAmount || 0,
      });
    }

    const totalTaxable = entries.reduce((s, e) => s + e.taxable, 0);
    const totalCgst = entries.reduce((s, e) => s + e.cgstAmt, 0);
    const totalSgst = entries.reduce((s, e) => s + e.sgstAmt, 0);
    const totalIgst = entries.reduce((s, e) => s + e.igstAmt, 0);
    const totalTaxAmt = entries.reduce((s, e) => s + e.totalTax, 0);

    return { entries, totalTaxable, totalCgst, totalSgst, totalIgst, totalTaxAmt };
  }, [invoice, taxMode]);

  const waMessage = `નમસ્તે ${invoice.studioName || invoice.clientName} 🙏\n\n*Red Smile Entertainments* તરફથી તમારું બિલ *${
    invoice.invoiceNumber
  }*:\n• તારીખ: ${formatInvoiceDateDDMMYYYY(
    invoice.issueDate
  )}\n• આ બિલની રકમ: ${currSym}${invoiceTotal.toLocaleString("en-IN")}${
    previousBalance > 0
      ? `\n• અગાઉની બાકી: ${currSym}${previousBalance.toLocaleString("en-IN")}`
      : ""
  }\n• કુલ બાકી રકમ (Current Balance): *${currSym}${currentBalance.toLocaleString(
    "en-IN"
  )}*${currency === "INR" ? `\n\nUPI ID: ${bank.upiId}` : ""}\nBank: ${bank.bankName} (A/C: ${
    bank.accountNumber
  }, IFSC: ${bank.ifsc})\n\nઆભાર!\nRed Smile Entertainments`;

  const whatsappUrl = buildSafeWhatsAppUrl(
    invoice.phone,
    waMessage,
    currency === "INR" ? "indian" : "foreign"
  );

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-5 overflow-y-auto print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={`Tax Invoice ${invoice.invoiceNumber}`}
      onClick={onClose}
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              body * { visibility: hidden !important; }
              #printableTaxInvoiceArea, #printableTaxInvoiceArea * {
                visibility: visible !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              #printableTaxInvoiceArea {
                position: static !important;
                width: 100% !important;
                margin: 0 !important;
                padding: 12px !important;
                background: white !important;
                box-shadow: none !important;
              }
            }
          `,
        }}
      />
      <div
        className="bg-white border border-black/15 rounded-[18px] w-full max-w-[820px] shadow-2xl overflow-hidden print:border-0 print:rounded-none print:shadow-none print:max-w-none my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Action Bar (Hidden when printing) */}
        <div className="bg-[#f5f5f7] px-5 py-3 border-b border-black/10 flex flex-wrap justify-between items-center gap-2 print:hidden">
          <div className="flex items-center gap-2.5">
            <span className="text-[13px] font-bold text-[#1d1d1f]">
              {invoice.invoiceNumber}
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                invoice.status === "paid"
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {invoice.status === "paid" ? "PAID" : "UNPAID / PENDING"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {invoice.status !== "paid" && (
              <button
                type="button"
                onClick={() =>
                  onMarkPaid({
                    ...invoice,
                    advancePaid: invoiceTotal,
                    balanceDue: 0,
                    status: "paid",
                    updatedAt: new Date().toISOString(),
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-[#047857] hover:bg-[#065f46] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Mark Paid
              </button>
            )}
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              WhatsApp મોકલો
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-lg bg-[#4c1c36] hover:bg-[#3a1428] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-full bg-black/5 hover:bg-black/10 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4 text-[#1d1d1f]" />
            </button>
          </div>
        </div>

        {/* Printable Exact MyBillBook Tax Invoice Sheet */}
        <div
          id="printableTaxInvoiceArea"
          className="p-6 sm:p-8 bg-white text-[#111827] text-[11px] leading-[1.4]"
        >
          {/* Title Row */}
          <div className="flex items-center gap-2.5 mb-2.5">
            <span className="text-[12px] font-extrabold tracking-wide text-[#111827]">
              TAX INVOICE
            </span>
            <span className="px-2 py-0.5 border border-[#d1d5db] rounded text-[9px] font-bold text-[#6b7280] uppercase tracking-wide">
              ORIGINAL FOR RECIPIENT
            </span>
          </div>

          {/* Main Outer Box 1: Company Header + Invoice Meta + Bill To */}
          <div className="border border-[#1f2937]">
            <div className="grid grid-cols-1 sm:grid-cols-12 border-b border-[#1f2937]">
              {/* Left: Logo + Company Details */}
              <div className="sm:col-span-7 p-3.5 flex gap-3.5 sm:border-r border-b sm:border-b-0 border-[#1f2937]">
                <img
                  src="/rse-logo.png"
                  alt="Red Smile Entertainments Logo"
                  className="w-[74px] h-[74px] object-contain rounded shrink-0 self-center"
                />
                <div className="min-w-0">
                  <div className="text-[15px] font-extrabold text-[#111827] leading-tight">
                    {RSE_COMPANY_INFO.legalName}
                  </div>
                  <p className="text-[10px] text-[#374151] mt-1 leading-snug">
                    {RSE_COMPANY_INFO.address}
                  </p>
                  <div className="grid grid-cols-2 gap-x-3 mt-1.5 text-[10px]">
                    <div>
                      <span className="font-bold">GSTIN:</span> {RSE_COMPANY_INFO.gstin}
                    </div>
                    <div>
                      <span className="font-bold">Mobile:</span> {RSE_COMPANY_INFO.mobile}
                    </div>
                  </div>
                  <div className="text-[10px] mt-0.5">
                    <span className="font-bold">PAN Number:</span> {RSE_COMPANY_INFO.pan}
                  </div>
                  <div className="text-[10px] mt-0.5">
                    <span className="font-bold">Email:</span> {RSE_COMPANY_INFO.email}
                  </div>
                  <div className="text-[10px] mt-0.5 break-all">
                    <span className="font-bold">Instagram:</span> {RSE_COMPANY_INFO.instagram}
                  </div>
                </div>
              </div>

              {/* Right: Invoice No, Date, Due Date */}
              <div className="sm:col-span-5 p-3.5 flex items-center justify-center">
                <div className="grid grid-cols-3 gap-2 w-full text-center">
                  <div>
                    <div className="text-[10px] font-bold text-[#111827]">Invoice No.</div>
                    <div className="text-[10px] font-semibold mt-0.5 break-all">
                      {invoice.invoiceNumber}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-[#111827]">Invoice Date</div>
                    <div className="text-[10px] font-semibold mt-0.5">
                      {formatInvoiceDateDDMMYYYY(invoice.issueDate)}
                      {invoice.issueTime ? ` ${invoice.issueTime}` : ""}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-[#111827]">Due Date</div>
                    <div className="text-[10px] font-semibold mt-0.5">
                      {invoice.dueDate
                        ? formatInvoiceDateDDMMYYYY(invoice.dueDate)
                        : "-"}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* BILL TO Section */}
            <div className="p-3 bg-white">
              <div className="text-[10px] font-bold uppercase text-[#111827]">BILL TO</div>
              <div className="text-[12px] font-extrabold text-[#111827] mt-0.5">
                {invoice.studioName || invoice.clientName}
              </div>
              {invoice.studioName && invoice.clientName && invoice.studioName !== invoice.clientName && (
                <div className="text-[10px] text-[#374151]">Kind Attn: {invoice.clientName}</div>
              )}
              {(invoice.address || invoice.city) && (
                <div className="text-[10px] text-[#374151] mt-0.5">
                  Address: {invoice.address || `${invoice.city}${invoice.country ? `, ${invoice.country}` : ""}`}
                </div>
              )}
              <div className="flex flex-wrap gap-x-5 text-[10px] text-[#374151] mt-0.5">
                <span>Place of Supply: {invoice.placeOfSupply || RSE_COMPANY_INFO.placeOfSupply}</span>
                {invoice.phone && <span>Phone: {invoice.phone}</span>}
              </div>
            </div>
          </div>

          {/* Services Table */}
          <div className="mt-2.5 border border-[#1f2937] overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-[10.5px]">
              <thead>
                <tr className="bg-[#e5e7eb] border-b border-[#1f2937] font-bold text-[#111827]">
                  <th className="py-1.5 px-2 text-center border-r border-[#1f2937] w-[48px]">
                    S.NO.
                  </th>
                  <th className="py-1.5 px-3 text-center border-r border-[#1f2937]">
                    SERVICES
                  </th>
                  <th className="py-1.5 px-2 text-center border-r border-[#1f2937] w-[72px]">
                    QTY.
                  </th>
                  <th className="py-1.5 px-2.5 text-center border-r border-[#1f2937] w-[76px]">
                    RATE
                  </th>
                  <th className="py-1.5 px-3 text-center w-[92px]">AMOUNT</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((item, idx) => (
                  <tr key={item.id || idx} className="align-top">
                    <td className="py-2 px-2 text-center border-r border-[#1f2937]">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3 border-r border-[#1f2937]">
                      <div className="font-semibold text-[#111827]">{item.description}</div>
                      {(item.subDescription || item.duration) && (
                        <div className="text-[9.5px] text-[#4b5563] mt-0.5 whitespace-pre-line">
                          {item.subDescription || `Duration: ${item.duration}`}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right border-r border-[#1f2937] whitespace-nowrap">
                      {item.quantity} {item.unit || "UNT"}
                    </td>
                    <td className="py-2 px-2.5 text-right border-r border-[#1f2937] font-mono">
                      {(item.unitPrice || 0).toLocaleString("en-IN")}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">
                      {(item.amount || 0).toLocaleString("en-IN")}
                    </td>
                  </tr>
                ))}

                {/* Spacer to preserve clean invoice proportions */}
                <tr className="h-[110px]">
                  <td className="border-r border-[#1f2937]" />
                  <td className="border-r border-[#1f2937]" />
                  <td className="border-r border-[#1f2937]" />
                  <td className="border-r border-[#1f2937]" />
                  <td />
                </tr>

                {/* SUBTOTAL Row */}
                <tr className="bg-[#f3f4f6] border-t border-[#1f2937] font-semibold">
                  <td className="py-1.5 px-2 border-r border-[#1f2937]" />
                  <td className="py-1.5 px-3 text-right border-r border-[#1f2937]">SUBTOTAL</td>
                  <td className="py-1.5 px-2 text-right border-r border-[#1f2937]">
                    {totalQty}
                  </td>
                  <td className="py-1.5 px-2.5 border-r border-[#1f2937]" />
                  <td className="py-1.5 px-3 text-right font-mono">
                    {currSym} {subtotal.toLocaleString("en-IN")}
                  </td>
                </tr>

                {/* DISCOUNT Row (when > 0) */}
                {discountAmt > 0 && (
                  <tr className="border-t border-[#1f2937]">
                    <td className="py-1.5 px-2 border-r border-[#1f2937]" />
                    <td className="py-1.5 px-3 text-right font-bold border-r border-[#1f2937]">
                      DISCOUNT
                    </td>
                    <td className="py-1.5 px-2 border-r border-[#1f2937]" />
                    <td className="py-1.5 px-2.5 border-r border-[#1f2937]" />
                    <td className="py-1.5 px-3 text-right font-mono">
                      - {currSym} {discountAmt.toLocaleString("en-IN")}
                    </td>
                  </tr>
                )}

                {/* GST Row (when > 0) */}
                {taxAmt > 0 && (
                  <tr className="border-t border-[#1f2937]">
                    <td className="py-1.5 px-2 border-r border-[#1f2937]" />
                    <td className="py-1.5 px-3 text-right font-bold border-r border-[#1f2937]">
                      {taxMode === "igst" ? `IGST (${invoice.gstPercent || 18}%)` : `GST (${invoice.gstPercent || 18}%)`}
                    </td>
                    <td className="py-1.5 px-2 border-r border-[#1f2937]" />
                    <td className="py-1.5 px-2.5 border-r border-[#1f2937]" />
                    <td className="py-1.5 px-3 text-right font-mono">
                      + {currSym} {taxAmt.toLocaleString("en-IN")}
                    </td>
                  </tr>
                )}

                {/* TOTAL Row */}
                <tr className="bg-[#e5e7eb] border-t border-[#1f2937] font-bold">
                  <td className="py-1.5 px-2 border-r border-[#1f2937]" />
                  <td className="py-1.5 px-3 text-right border-r border-[#1f2937]">TOTAL</td>
                  <td className="py-1.5 px-2 text-right border-r border-[#1f2937]" />
                  <td className="py-1.5 px-2.5 border-r border-[#1f2937]" />
                  <td className="py-1.5 px-3 text-right font-mono">
                    {currSym} {invoiceTotal.toLocaleString("en-IN")}
                  </td>
                </tr>

                {/* PREVIOUS BALANCE Row */}
                <tr className="border-t border-[#1f2937]">
                  <td className="py-1.5 px-2 border-r border-[#1f2937]" />
                  <td className="py-1.5 px-3 text-right font-bold border-r border-[#1f2937]">
                    PREVIOUS BALANCE
                  </td>
                  <td className="py-1.5 px-2 border-r border-[#1f2937]" />
                  <td className="py-1.5 px-2.5 border-r border-[#1f2937]" />
                  <td className="py-1.5 px-3 text-right font-bold font-mono">
                    {currSym} {previousBalance.toLocaleString("en-IN")}
                  </td>
                </tr>

                {/* ADVANCE PAID Row (when > 0) */}
                {advancePaid > 0 && (
                  <tr className="border-t border-[#1f2937]">
                    <td className="py-1.5 px-2 border-r border-[#1f2937]" />
                    <td className="py-1.5 px-3 text-right font-bold border-r border-[#1f2937]">
                      ADVANCE / RECEIVED
                    </td>
                    <td className="py-1.5 px-2 border-r border-[#1f2937]" />
                    <td className="py-1.5 px-2.5 border-r border-[#1f2937]" />
                    <td className="py-1.5 px-3 text-right font-bold font-mono text-emerald-700">
                      - {currSym} {advancePaid.toLocaleString("en-IN")}
                    </td>
                  </tr>
                )}

                {/* CURRENT BALANCE Row */}
                <tr className="border-t border-[#1f2937]">
                  <td className="py-1.5 px-2 border-r border-[#1f2937]" />
                  <td className="py-1.5 px-3 text-right font-extrabold border-r border-[#1f2937]">
                    CURRENT BALANCE
                  </td>
                  <td className="py-1.5 px-2 border-r border-[#1f2937]" />
                  <td className="py-1.5 px-2.5 border-r border-[#1f2937]" />
                  <td className="py-1.5 px-3 text-right font-extrabold font-mono">
                    {currSym} {currentBalance.toLocaleString("en-IN")}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* HSN / SAC Tax Breakdown Table */}
          <div className="mt-2.5 border border-[#1f2937] overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-[10px]">
              <thead>
                <tr className="bg-[#e5e7eb] border-b border-[#1f2937] font-bold">
                  <th
                    rowSpan={2}
                    className="py-1 px-2 text-center border-r border-[#1f2937] w-[130px]"
                  >
                    HSN/SAC
                  </th>
                  <th
                    rowSpan={2}
                    className="py-1 px-2 text-center border-r border-[#1f2937]"
                  >
                    Taxable Value
                  </th>
                  {taxMode === "igst" ? (
                    <th colSpan={2} className="py-0.5 px-2 text-center border-r border-[#1f2937] border-b border-[#1f2937]">
                      IGST
                    </th>
                  ) : (
                    <>
                      <th colSpan={2} className="py-0.5 px-2 text-center border-r border-[#1f2937] border-b border-[#1f2937]">
                        CGST
                      </th>
                      <th colSpan={2} className="py-0.5 px-2 text-center border-r border-[#1f2937] border-b border-[#1f2937]">
                        SGST
                      </th>
                    </>
                  )}
                  <th rowSpan={2} className="py-1 px-2 text-center w-[155px]">
                    Total Tax Amount
                  </th>
                </tr>
                <tr className="bg-[#e5e7eb] border-b border-[#1f2937] font-bold">
                  {taxMode === "igst" ? (
                    <>
                      <th className="py-0.5 px-2 text-center border-r border-[#1f2937]">Rate</th>
                      <th className="py-0.5 px-2 text-center border-r border-[#1f2937]">Amount</th>
                    </>
                  ) : (
                    <>
                      <th className="py-0.5 px-2 text-center border-r border-[#1f2937]">Rate</th>
                      <th className="py-0.5 px-2 text-center border-r border-[#1f2937]">Amount</th>
                      <th className="py-0.5 px-2 text-center border-r border-[#1f2937]">Rate</th>
                      <th className="py-0.5 px-2 text-center border-r border-[#1f2937]">Amount</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {taxBreakdown.entries.map((row, idx) => (
                  <tr key={idx} className="border-b border-[#1f2937]">
                    <td className="py-1 px-2 text-center border-r border-[#1f2937]">{row.sac}</td>
                    <td className="py-1 px-2 text-right border-r border-[#1f2937] font-mono">
                      {row.taxable.toLocaleString("en-IN")}
                    </td>
                    {taxMode === "igst" ? (
                      <>
                        <td className="py-1 px-2 text-right border-r border-[#1f2937]">{row.igstPct}%</td>
                        <td className="py-1 px-2 text-right border-r border-[#1f2937] font-mono">
                          {row.igstAmt.toLocaleString("en-IN")}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-1 px-2 text-right border-r border-[#1f2937]">{row.cgstPct}%</td>
                        <td className="py-1 px-2 text-right border-r border-[#1f2937] font-mono">
                          {row.cgstAmt.toLocaleString("en-IN")}
                        </td>
                        <td className="py-1 px-2 text-right border-r border-[#1f2937]">{row.sgstPct}%</td>
                        <td className="py-1 px-2 text-right border-r border-[#1f2937] font-mono">
                          {row.sgstAmt.toLocaleString("en-IN")}
                        </td>
                      </>
                    )}
                    <td className="py-1 px-2 text-right font-mono">
                      {currSym} {row.totalTax.toLocaleString("en-IN")}
                    </td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td className="py-1 px-2 text-right border-r border-[#1f2937]">Total</td>
                  <td className="py-1 px-2 text-right border-r border-[#1f2937] font-mono">
                    {taxBreakdown.totalTaxable.toLocaleString("en-IN")}
                  </td>
                  {taxMode === "igst" ? (
                    <>
                      <td className="py-1 px-2 border-r border-[#1f2937]" />
                      <td className="py-1 px-2 text-right border-r border-[#1f2937] font-mono">
                        {taxBreakdown.totalIgst.toLocaleString("en-IN")}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="py-1 px-2 border-r border-[#1f2937]" />
                      <td className="py-1 px-2 text-right border-r border-[#1f2937] font-mono">
                        {taxBreakdown.totalCgst.toLocaleString("en-IN")}
                      </td>
                      <td className="py-1 px-2 border-r border-[#1f2937]" />
                      <td className="py-1 px-2 text-right border-r border-[#1f2937] font-mono">
                        {taxBreakdown.totalSgst.toLocaleString("en-IN")}
                      </td>
                    </>
                  )}
                  <td className="py-1 px-2 text-right font-mono">
                    {currSym} {taxBreakdown.totalTaxAmt.toLocaleString("en-IN")}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Total Amount in Words */}
          <div className="mt-2.5 border border-[#1f2937] px-3 py-2">
            <div className="text-[10px] font-bold text-[#111827]">
              Total Amount (in words)
            </div>
            <div className="text-[10.5px] font-medium text-[#111827] mt-0.5">
              {currency === "INR"
                ? numberToIndianWords(invoiceTotal)
                : `${currency} ${invoiceTotal.toLocaleString("en-US")} Only`}
              {taxMode === "export_lut" ? " (Export of Services under LUT — 0% Tax)" : ""}
            </div>
          </div>

          {/* 3-Column Footer: Bank Details + Payment QR + Signatory */}
          <div className="mt-2.5 border border-[#1f2937] grid grid-cols-1 sm:grid-cols-12">
            {/* Bank Details */}
            <div className="sm:col-span-4 p-3 sm:border-r border-b sm:border-b-0 border-[#1f2937] text-[10px]">
              <div className="font-bold text-[#111827] mb-1">Bank Details</div>
              <div className="grid grid-cols-12 gap-y-0.5">
                <span className="col-span-5 text-[#374151]">Name:</span>
                <span className="col-span-7 font-medium">{bank.accountName}</span>
                <span className="col-span-5 text-[#374151]">IFSC Code:</span>
                <span className="col-span-7 font-mono">{bank.ifsc}</span>
                <span className="col-span-5 text-[#374151]">Account No:</span>
                <span className="col-span-7 font-mono">{bank.accountNumber}</span>
                <span className="col-span-5 text-[#374151]">Bank:</span>
                <span className="col-span-7 leading-snug">{bank.bankName}</span>
              </div>
            </div>

            {/* Payment QR Code / International Wire */}
            <div className="sm:col-span-4 p-3 sm:border-r border-b sm:border-b-0 border-[#1f2937] flex items-center justify-between gap-2">
              {currency === "INR" ? (
                <>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-[#111827]">Payment QR Code</div>
                    <div className="text-[9.5px] font-bold text-[#111827] mt-1">UPI ID:</div>
                    <div className="text-[9.5px] text-[#374151] break-all">{bank.upiId}</div>
                    <div className="flex flex-wrap items-center gap-1 mt-2 text-[8px] font-bold text-[#4b5563]">
                      <span className="px-1 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">
                        PhonePe
                      </span>
                      <span className="px-1 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                        GPay
                      </span>
                      <span className="px-1 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                        Paytm
                      </span>
                      <span className="px-1 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-200">
                        UPI
                      </span>
                    </div>
                  </div>
                  {qrDataUrl && (
                    <img
                      src={qrDataUrl}
                      alt="UPI Payment QR Code"
                      className="w-[84px] h-[84px] shrink-0 border border-black/10 rounded"
                    />
                  )}
                </>
              ) : (
                <div className="min-w-0 space-y-1 text-[9.5px]">
                  <div className="text-[10px] font-bold text-[#111827]">
                    International Wire / Wise
                  </div>
                  <p className="text-[#374151]">
                    Remit <strong>{currSym}{qrPayAmount.toLocaleString("en-US")} {currency}</strong> via Wire / Wise / Remitly using IFSC <strong>{bank.ifsc}</strong>.
                  </p>
                  <p className="text-[#525252]">Email receipt: Hello@rse-edit.com</p>
                </div>
              )}
            </div>

            {/* Authorised Signatory */}
            <div className="sm:col-span-4 p-3 flex flex-col items-center justify-end text-center">
              <div className="font-serif italic text-[17px] text-[#4b5563] tracking-wider mb-1 select-none">
                K. S. Rao
              </div>
              <div className="text-[9.5px] font-bold text-[#111827] leading-snug">
                Authorised Signatory For
                <br />
                {RSE_COMPANY_INFO.legalName}
              </div>
            </div>
          </div>

          {invoice.notes && (
            <div className="mt-2 text-[9.5px] text-[#4b5563]">
              <span className="font-bold">Notes:</span> {invoice.notes}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
