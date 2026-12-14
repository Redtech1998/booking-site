"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Booking, BookingStatus, Client, ClientLanguage } from "@/types";
import {
  buildClientStatusWhatsAppMessage,
  buildSafeWhatsAppUrl,
  getBookingPaymentSummary,
  resolveClientLanguage,
} from "@/lib/clientMessages";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  CreditCard,
  Globe,
  Mail,
  MessageSquare,
  Send,
  X,
} from "lucide-react";

const STAGE_LABELS: Record<BookingStatus, string> = {
  new_deposit_pending: "નવું / ૫૦% જમા",
  awaiting_footage: "ફૂટેજ / ડેટા",
  in_selection_cut: "કટિંગ & સિલેક્શન",
  in_edit_polish: "એડિટ & કલર",
  preview_sent: "પ્રિવ્યૂ મોકલાયેલ",
  in_client_review: "ક્લાયન્ટ રિવ્યૂ",
  in_revision: "રિવિઝન",
  ready_for_final: "આખરી ૫૦% જમા",
  delivered_done: "ડિલિવર થયેલ ✅",
};

interface StageMoveWhatsAppModalProps {
  booking: Booking;
  previousStatus?: BookingStatus;
  client?: Client;
  canViewPricingAndInvoices: boolean;
  isSendingEmail?: boolean;
  onSendWhatsAppDirect: (booking: Booking, message: string, lang: ClientLanguage) => void;
  onSendWhatsAppGroup: (groupUrl: string, booking: Booking, message: string, lang: ClientLanguage) => void;
  onSendEmail?: (booking: Booking) => void;
  onToggleLanguage?: (booking: Booking, nextLang: ClientLanguage) => void;
  onDismiss: () => void;
}

export default function StageMoveWhatsAppModal({
  booking,
  previousStatus,
  client,
  canViewPricingAndInvoices,
  isSendingEmail = false,
  onSendWhatsAppDirect,
  onSendWhatsAppGroup,
  onSendEmail,
  onToggleLanguage,
  onDismiss,
}: StageMoveWhatsAppModalProps) {
  const payment = useMemo(() => getBookingPaymentSummary(booking), [booking]);

  const initialLang = useMemo(
    () => resolveClientLanguage(booking, client),
    [booking, client]
  );
  const [lang, setLang] = useState<ClientLanguage>(initialLang);

  // Auto-enable payment reminder when 50% advance is unpaid on active work, or at Ready/Deposit stages
  const defaultIncludePayment = useMemo(() => {
    if (!canViewPricingAndInvoices || !payment.hasAnyPendingPayment) return false;
    if (payment.hasUnpaidAdvance) return true;
    return booking.status === "ready_for_final" || booking.status === "new_deposit_pending";
  }, [canViewPricingAndInvoices, payment.hasAnyPendingPayment, payment.hasUnpaidAdvance, booking.status]);

  const [includePaymentReminder, setIncludePaymentReminder] = useState<boolean>(defaultIncludePayment);
  const [copied, setCopied] = useState(false);

  const generatedMessage = useMemo(
    () =>
      buildClientStatusWhatsAppMessage(
        { ...booking, clientLanguage: lang },
        {
          includeFinancials: canViewPricingAndInvoices,
          includePaymentReminder: canViewPricingAndInvoices ? includePaymentReminder : false,
          client,
        }
      ),
    [booking, lang, canViewPricingAndInvoices, includePaymentReminder, client]
  );

  const [draftMessage, setDraftMessage] = useState<string>(generatedMessage);

  useEffect(() => {
    setLang(resolveClientLanguage(booking, client));
    setIncludePaymentReminder(defaultIncludePayment);
  }, [booking.id, booking.status, booking, client, defaultIncludePayment]);

  useEffect(() => {
    setDraftMessage(generatedMessage);
  }, [generatedMessage]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onDismiss]);

  const groupUrl = (booking.whatsappGroupUrl || client?.whatsappGroupUrl || "").trim();
  const hasPhone = Boolean((booking.phone || "").replace(/\D/g, ""));
  const directWaUrl = buildSafeWhatsAppUrl(booking.phone, draftMessage, booking.region);

  const handleCopy = () => {
    try {
      navigator.clipboard?.writeText(draftMessage).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div
      role="dialog"
      aria-label="ક્લાયન્ટ WhatsApp સ્ટેટસ અપડેટ"
      className="fixed bottom-16 md:bottom-5 inset-x-3 md:inset-x-auto md:right-5 md:w-[445px] z-[60] rounded-3xl bg-white border border-[#D8D3C8] shadow-[0_18px_50px_rgba(28,28,30,0.22)] overflow-hidden animate-fadeIn"
    >
      {/* Top Header */}
      <div className="bg-gradient-to-r from-[#6B2E4C] to-[#522139] text-white px-4 py-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center space-x-1.5 text-[11px] font-semibold text-white/85">
            <MessageSquare className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
            <span>સ્ટેજ મૂવ · ક્લાયન્ટ WhatsApp અપડેટ</span>
          </div>
          <p className="text-xs font-extrabold truncate mt-0.5">
            <span className="font-mono text-amber-200">{booking.code}</span> · {booking.coupleNames}
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="બંધ કરો"
          className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3.5 space-y-2.5 text-xs">
        {/* Stage Transition + Language Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-1.5 text-[11px] font-bold">
            {previousStatus && previousStatus !== booking.status && (
              <>
                <span className="px-2 py-0.5 rounded-lg bg-[#F2F2F7] text-[#6E6E73]">
                  {STAGE_LABELS[previousStatus] || previousStatus}
                </span>
                <ArrowRight className="h-3 w-3 text-[#6B2E4C]" />
              </>
            )}
            <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-200">
              {STAGE_LABELS[booking.status] || booking.status}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              const next: ClientLanguage = lang === "gu" ? "en" : "gu";
              setLang(next);
              onToggleLanguage?.(booking, next);
            }}
            className="px-2 py-1 rounded-lg border border-[#D1D1D6] bg-[#FAF9F6] hover:bg-white text-[11px] font-bold text-[#1C1C1E] flex items-center space-x-1 cursor-pointer"
          >
            <Globe className="h-3 w-3 text-[#6B2E4C]" />
            <span>{lang === "gu" ? "ગુજરાતી" : "English"}</span>
          </button>
        </div>

        {/* Unpaid Advance / Pending Payment Alert */}
        {canViewPricingAndInvoices && payment.hasAnyPendingPayment && (
          <div
            className={`p-2.5 rounded-2xl border space-y-1.5 ${
              payment.hasUnpaidAdvance
                ? "bg-red-50 border-red-300 text-red-950"
                : "bg-amber-50 border-amber-300 text-amber-950"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-[11px] flex items-center space-x-1.5">
                {payment.hasUnpaidAdvance ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-red-600 shrink-0" />
                ) : (
                  <CreditCard className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                )}
                <span>
                  {payment.hasUnpaidAdvance
                    ? `⚠️ 50% એડવાન્સ બાકી (${payment.currencySym}${payment.advanceDue.toLocaleString("en-IN")}) — કામ આગળ વધ્યું!`
                    : `💳 બાકી પેમેન્ટ: ${payment.currencySym}${payment.balanceDue.toLocaleString("en-IN")}`}
                </span>
              </span>
            </div>
            <label className="flex items-center space-x-2 text-[11px] font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includePaymentReminder}
                onChange={(e) => setIncludePaymentReminder(e.target.checked)}
                className="rounded text-[#6B2E4C] h-3.5 w-3.5"
              />
              <span>મેસેજમાં બાકી પેમેન્ટ રિમાઇન્ડર આપોઆપ ઉમેરો</span>
            </label>
          </div>
        )}

        {/* Editable WhatsApp Message Preview */}
        <textarea
          rows={5}
          value={draftMessage}
          onChange={(e) => setDraftMessage(e.target.value)}
          className="w-full p-2.5 rounded-2xl border border-[#D1D1D6] bg-[#FAF9F6] focus:bg-white text-[11px] leading-relaxed font-sans text-[#1C1C1E] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C] resize-y"
        />

        {/* Quick Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center space-x-1.5">
            <button
              type="button"
              onClick={handleCopy}
              className="px-2.5 py-2 rounded-xl border border-[#D1D1D6] bg-white hover:bg-[#FAF9F6] text-[11px] font-bold text-[#1C1C1E] flex items-center space-x-1 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? "કોપી!" : "કોપી"}</span>
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="px-2.5 py-2 rounded-xl text-[11px] font-semibold text-[#6E6E73] hover:text-[#1C1C1E] cursor-pointer"
            >
              પછી મોકલીશ
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {booking.email && onSendEmail && (
              <button
                type="button"
                disabled={isSendingEmail}
                onClick={() => onSendEmail(booking)}
                className="px-2.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>{isSendingEmail ? "…" : "Email"}</span>
              </button>
            )}

            {groupUrl ? (
              <>
                <button
                  type="button"
                  onClick={() => onSendWhatsAppGroup(groupUrl, booking, draftMessage, lang)}
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center space-x-1 shadow-sm cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>WA ગ્રુપ (કોપી + Open)</span>
                </button>
                {hasPhone && (
                  <a
                    href={directWaUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => onSendWhatsAppDirect(booking, draftMessage, lang)}
                    className="px-2.5 py-2 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 hover:bg-emerald-100 text-[11px] font-bold cursor-pointer"
                  >
                    ડાયરેક્ટ WA
                  </a>
                )}
              </>
            ) : hasPhone ? (
              <a
                href={directWaUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => onSendWhatsAppDirect(booking, draftMessage, lang)}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center space-x-1.5 shadow-sm cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>WhatsApp મોકલો ↗</span>
              </a>
            ) : (
              <span className="text-[11px] text-amber-700 font-semibold">ફોન નંબર નથી (કોપી કરો)</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
