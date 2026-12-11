"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Booking, Client, ClientLanguage } from "@/types";
import {
  buildClientStatusWhatsAppMessage,
  buildSafeWhatsAppUrl,
  hasTodayWhatsAppUpdate,
  resolveClientLanguage,
} from "@/lib/clientMessages";
import { getIstTodayString, isSlotSkippedForMissingData } from "@/lib/slotCapacity";
import { summarizeSopProgress } from "@/lib/sopWorkflow";
import { playStudioNotificationSound, showBrowserNotification } from "@/lib/soundAlerts";
import { Bell, CheckCircle2, Globe, Send, X } from "lucide-react";

interface SixPmClientUpdateBannerProps {
  bookings: Booking[];
  clients: Client[];
  currentUserId: string;
  currentUserName: string;
  canViewClientContacts: boolean;
  canViewPricingAndInvoices: boolean;
  onLogWhatsAppUpdate: (booking: Booking, message: string, langOverride?: ClientLanguage) => void;
  onToggleLanguage?: (booking: Booking, nextLang: ClientLanguage) => void;
}

function getIstClock(): { hour: number; minute: number; ymd: string } {
  const now = new Date();
  const ymd = getIstTodayString();
  const hm = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  const [hStr, mStr] = hm.split(":");
  return {
    hour: Number(hStr) || 0,
    minute: Number(mStr) || 0,
    ymd,
  };
}

export default function SixPmClientUpdateBanner({
  bookings,
  clients,
  currentUserId,
  canViewClientContacts,
  canViewPricingAndInvoices,
  onLogWhatsAppUpdate,
  onToggleLanguage,
}: SixPmClientUpdateBannerProps) {
  const [clock, setClock] = useState(getIstClock);
  const [manualOpen, setManualOpen] = useState(false);
  const [dismissedToday, setDismissedToday] = useState(false);

  useEffect(() => {
    const tick = () => setClock(getIstClock());
    const id = setInterval(tick, 60000);
    return () => clearInterval(id);
  }, []);

  const isSixPmWindow = clock.hour >= 18;

  const pendingUpdateProjects = useMemo(() => {
    return bookings.filter((b) => {
      if (b.status === "delivered_done") return false;
      if (hasTodayWhatsAppUpdate(b, clock.ymd)) return false;
      // Show active editing/revision/waiting/footage-delayed jobs for this user (or all for view)
      const isMineOrReady = b.assignedTo === currentUserId || b.slotDate <= clock.ymd;
      return isMineOrReady;
    });
  }, [bookings, currentUserId, clock.ymd]);

  // Fire 1-time 6:00 PM IST sound + browser notification
  useEffect(() => {
    if (!isSixPmWindow || pendingUpdateProjects.length === 0) return;
    try {
      const storageKey = `rse_6pm_notified_${clock.ymd}_${currentUserId}`;
      if (localStorage.getItem(storageKey)) return;
      localStorage.setItem(storageKey, "1");
      playStudioNotificationSound("default");
      showBrowserNotification(
        "⏰ સાંજે ૬ વાગ્યાનો ક્લાયન્ટ WhatsApp અપડેટ રિમાઇન્ડર",
        `તમારા ${pendingUpdateProjects.length} પ્રોજેક્ટ્સ માટે આજે ક્લાયન્ટને કામની સ્થિતિ મોકલવાની બાકી છે.`
      );
    } catch {}
  }, [isSixPmWindow, pendingUpdateProjects.length, clock.ymd, currentUserId]);

  if (!canViewClientContacts || pendingUpdateProjects.length === 0) {
    return null;
  }

  // Before 6 PM IST, show compact pill button to preview/send updates anytime
  if ((!isSixPmWindow || dismissedToday) && !manualOpen) {
    return (
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => {
            setDismissedToday(false);
            setManualOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold hover:bg-amber-100 transition cursor-pointer"
        >
          <Bell className="h-3.5 w-3.5 text-amber-700" />
          <span>સાંજે ૬ PM ક્લાયન્ટ અપડેટ્સ ({pendingUpdateProjects.length} બાકી)</span>
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-amber-50 via-white to-orange-50/70 p-3.5 shadow-sm space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
            <Bell className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-xs font-extrabold text-[#1C1C1E]">
              {isSixPmWindow
                ? "⏰ સાંજે ૬ વાગ્યાનું ક્લાયન્ટ WhatsApp અપડેટ રિમાઇન્ડર"
                : "📲 ક્લાયન્ટને આજની કામની સ્થિતિ WhatsApp પર મોકલો"}
            </h4>
            <p className="text-[11px] text-[#525252]">
              ફોરેન & ગુજરાત બહારના ક્લાયન્ટ માટે આપોઆપ English અને ગુજરાત માટે ગુજરાતી મેસેજ તૈયાર છે.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setManualOpen(false);
            setDismissedToday(true);
          }}
          aria-label="રિમાઇન્ડર છુપાવો"
          className="p-1.5 rounded-lg text-[#525252] hover:bg-black/[0.06] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
        {pendingUpdateProjects.slice(0, 6).map((b) => {
          const matchedClient = clients.find(
            (c) =>
              c.id === b.clientId ||
              (b.phone &&
                c.phone.replace(/\D/g, "").slice(-10) === b.phone.replace(/\D/g, "").slice(-10))
          );
          const lang = resolveClientLanguage(b, matchedClient);
          const sop = summarizeSopProgress(b);
          const skipped = isSlotSkippedForMissingData(b, clock.ymd);
          const msg = buildClientStatusWhatsAppMessage(b, {
            client: matchedClient,
            includeFinancials: canViewPricingAndInvoices,
            todayIst: clock.ymd,
          });
          const groupUrl = b.whatsappGroupUrl || matchedClient?.whatsappGroupUrl;
          const waUrl = buildSafeWhatsAppUrl(b.phone, msg, b.region);

          return (
            <div
              key={b.id}
              className="rounded-xl border border-[#E4E1DA] bg-white p-2.5 flex flex-col justify-between gap-2 text-xs"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-mono font-bold text-[#6B2E4C] text-[11px]">{b.code}</span>
                  <button
                    type="button"
                    onClick={() => onToggleLanguage?.(b, lang === "gu" ? "en" : "gu")}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FAF9F6] border border-[#E4E1DA] text-[10px] font-bold text-[#3A3A3C] hover:border-[#6B2E4C] cursor-pointer"
                    title="ભાષા બદલો (ગુજરાતી / English)"
                  >
                    <Globe className="h-2.5 w-2.5 text-[#6B2E4C]" />
                    <span>{lang === "gu" ? "ગુજરાતી" : "English"}</span>
                  </button>
                </div>
                <p className="font-bold text-[#1C1C1E] truncate">
                  {b.coupleNames} · {b.studioOrClient}
                </p>
                <p className="text-[10px] text-[#525252] truncate">
                  {skipped
                    ? "⚠️ સ્લોટ સ્કીપ / ડેટા વેઇટિંગ"
                    : sop.activeStep
                    ? `▶ ${sop.activeStep.title.split(" (")[0]} (${sop.doneCount}/${sop.totalCount})`
                    : `${sop.doneCount}/${sop.totalCount} પૂર્ણ`}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {groupUrl ? (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(msg).catch(() => {});
                      window.open(groupUrl, "_blank", "noopener,noreferrer");
                      onLogWhatsAppUpdate(b, msg, lang);
                    }}
                    className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Send className="h-3 w-3" />
                    <span>WA ગ્રુપ (કોપી + Open)</span>
                  </button>
                ) : (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => onLogWhatsAppUpdate(b, msg, lang)}
                    className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center justify-center gap-1"
                  >
                    <Send className="h-3 w-3" />
                    <span>WhatsApp મોકલો</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onLogWhatsAppUpdate(b, msg, lang)}
                  aria-label="આજની અપડેટ માર્ક કરો"
                  title="આજે અપડેટ મોકલી દીધી છે"
                  className="p-1.5 rounded-lg border border-[#E4E1DA] text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
