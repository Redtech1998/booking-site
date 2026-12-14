"use client";

import React, { useMemo, useState } from "react";
import {
  Sparkles,
  Send,
  UserCheck,
  TrendingUp,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Mail,
} from "lucide-react";
import { Booking, Client, LeaveRequest, StaffMember } from "@/types";
import { StudioHoliday } from "@/data/servicesData";
import { generateStudioAdvisorReport } from "@/lib/studioIntelligence";

interface AiAdvisorPanelProps {
  bookings: Booking[];
  staff: StaffMember[];
  clients: Client[];
  holidays: StudioHoliday[];
  leaves?: LeaveRequest[];
  onAssignBooking: (bookingId: string, staffId: string) => void;
  onOpenBooking: (booking: Booking) => void;
}

export default function AiAdvisorPanel({
  bookings,
  staff,
  clients,
  holidays,
  leaves = [],
  onAssignBooking,
  onOpenBooking,
}: AiAdvisorPanelProps) {
  const report = useMemo(
    () => generateStudioAdvisorReport(bookings, staff, clients, holidays, leaves),
    [bookings, staff, clients, holidays, leaves]
  );

  const [question, setQuestion] = useState("");
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [aiMode, setAiMode] = useState<string>("studio_engine");
  const [isAsking, setIsAsking] = useState(false);

  const askAdvisor = async (promptText: string) => {
    const q = promptText.trim();
    if (!q || isAsking) return;
    setIsAsking(true);
    try {
      const res = await fetch("/api/ai/studio-advisor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, bookings, staff, clients, holidays }),
      });
      const data = await res.json();
      if (data?.answer) {
        setAiReply(data.answer);
        setAiMode(data.aiMode || "studio_engine");
      }
    } catch {
      setAiReply(report.summaryHeadline);
    } finally {
      setIsAsking(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Studio Health & Summary Card */}
      <div className="bg-white rounded-2xl border border-[#E4E1DA] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center space-x-2 px-2.5 py-1 rounded-full bg-[#6B2E4C]/10 text-[#6B2E4C] text-[11px] font-bold">
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI સ્ટુડિયો સલાહકાર & બિઝનેસ રડાર</span>
          </div>
          <h3 className="text-base font-extrabold text-[#1C1C1E]">{report.summaryHeadline}</h3>
          <p className="text-xs text-[#6E6E73]">
            દરેક એડિટરનો વર્કલોડ, આગામી ફ્રી તારીખ, ખાલી સ્લોટ્સ અને પેમેન્ટ ઉઘરાણી પર લાઇવ નજર.
          </p>
        </div>

        <div className="flex items-center space-x-4 shrink-0 bg-[#FAF9F6] px-4 py-3 rounded-2xl border border-[#E4E1DA]">
          <div className="text-center">
            <span className="text-[11px] text-[#6E6E73] block">સ્ટુડિયો સ્કોર</span>
            <span className="text-2xl font-black text-[#6B2E4C] tabular-nums">
              {report.healthScore}%
            </span>
          </div>
          <div className="h-9 w-px bg-[#E4E1DA]" />
          <div className="text-center">
            <span className="text-[11px] text-[#6E6E73] block">ખાલી સ્લોટ (7d)</span>
            <span className="text-2xl font-black text-emerald-700 tabular-nums">
              {report.metrics.openSlotsNext7Days}
            </span>
          </div>
        </div>
      </div>

      {/* Interactive AI Question Bar */}
      <div className="bg-white rounded-2xl border border-[#E4E1DA] p-4 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            askAdvisor(question);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="AI ને પૂછો: દા.ત. 'આ અઠવાડિયે કયો એડિટર ફ્રી છે?' અથવા 'નવું કામ ક્યારે લેવાય?'…"
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#D1D1D6] bg-[#FAF9F6] focus:bg-white text-xs focus:outline-none focus:border-[#6B2E4C]"
          />
          <button
            type="submit"
            disabled={isAsking}
            className="px-4 py-2.5 rounded-xl bg-[#6B2E4C] text-white text-xs font-bold hover:bg-[#58243E] disabled:opacity-60 flex items-center justify-center space-x-1.5 cursor-pointer shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{isAsking ? "વિશ્લેષણ…" : "AI સલાહ લો"}</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {[
            "કયો એડિટર ક્યારે ફ્રી થશે?",
            "નવું કામ કઈ તારીખે લેવાય?",
            "બિઝનેસ અને પેમેન્ટ સજેશન આપો",
          ].map((preset) => (
            <button
              type="button"
              key={preset}
              onClick={() => {
                setQuestion(preset);
                askAdvisor(preset);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#FAF9F6] border border-[#E4E1DA] hover:border-[#6B2E4C] text-[#3A3A3C] font-medium cursor-pointer"
            >
              {preset}
            </button>
          ))}
        </div>

        {aiReply && (
          <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#6B2E4C]/25 text-xs text-[#1C1C1E] whitespace-pre-line leading-relaxed">
            <div className="text-[10px] font-bold text-[#6B2E4C] uppercase mb-1">
              {aiMode === "gemini_live" ? "✨ Gemini AI + Live Studio Data" : "🧠 Studio Intelligence Report"}
            </div>
            {aiReply}
          </div>
        )}
      </div>

      {/* Editor Workload & "When to Assign Next Work" Planner */}
      <div className="bg-white rounded-2xl border border-[#E4E1DA] p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-[#E4E1DA] pb-2.5">
          <div className="flex items-center space-x-2">
            <UserCheck className="h-4 w-4 text-[#6B2E4C]" />
            <h4 className="text-sm font-bold text-[#1C1C1E]">
              એડિટર વર્કલોડ & આગામી કામ ક્યારે આપવું (Smart Scheduler)
            </h4>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {report.editorWorkloads.map((ed) => {
            const badgeCls =
              ed.loadLevel === "heavy"
                ? "bg-red-100 text-red-800"
                : ed.loadLevel === "balanced"
                ? "bg-amber-100 text-amber-800"
                : "bg-emerald-100 text-emerald-800";
            return (
              <div
                key={ed.staffId}
                className="p-4 rounded-2xl border border-[#E4E1DA] bg-[#FAF9F6] space-y-2.5"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h5 className="font-bold text-sm text-[#1C1C1E]">{ed.name}</h5>
                    <span className="text-[11px] text-[#6E6E73] capitalize">{ed.role}</span>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${badgeCls}`}>
                    {ed.activeCount} ચાલુ કામ
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-white p-2.5 rounded-xl border border-[#E4E1DA]">
                  <div>
                    <span className="text-[10px] text-[#6E6E73] block">કુલ લોડ</span>
                    <span className="font-bold text-[#1C1C1E] tabular-nums">
                      ~{ed.totalEditorDaysQueued} દિવસ
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#6E6E73] block">આગલું કામ ક્યારે?</span>
                    <span className="font-mono font-bold text-[#6B2E4C]">{ed.nextFreeDate}</span>
                  </div>
                </div>

                <p className="text-[11px] text-[#3A3A3C] leading-snug">{ed.recommendation}</p>

                {ed.activeProjects.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-[#E4E1DA]">
                    {ed.activeProjects.slice(0, 3).map((p) => (
                      <div
                        key={p.id}
                        className="text-[11px] flex items-center justify-between text-[#6E6E73]"
                      >
                        <span className="truncate font-semibold text-[#1C1C1E] max-w-[140px]">
                          {p.code} · {p.coupleNames}
                        </span>
                        <span className="font-mono">{p.deliveryDate}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Unassigned Slots: 1-Click AI Assignment + Email */}
      {report.unassignedRecommendations.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#E4E1DA] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#E4E1DA] pb-2.5">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <h4 className="text-sm font-bold text-[#1C1C1E]">
                અન-અસાઇન્ડ સ્લોટ્સ માટે AI એડિટર સજેશન ({report.unassignedRecommendations.length})
              </h4>
            </div>
          </div>

          <div className="space-y-2">
            {report.unassignedRecommendations.map((rec) => {
              const bObj = bookings.find((b) => b.id === rec.bookingId);
              return (
                <div
                  key={rec.bookingId}
                  className="p-3 rounded-xl border border-[#E4E1DA] bg-[#FAF9F6] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => bObj && onOpenBooking(bObj)}
                      className="font-bold text-[#1C1C1E] hover:text-[#6B2E4C] text-left cursor-pointer"
                    >
                      <span className="font-mono text-[#6B2E4C] mr-1.5">{rec.code}</span>
                      {rec.coupleNames} ({rec.studioOrClient})
                    </button>
                    <p className="text-[11px] text-[#6E6E73]">
                      સ્લોટ: {rec.slotDate} → ડિલિવરી: {rec.deliveryDate} •{" "}
                      <span className="text-[#1C1C1E] font-medium">{rec.reason}</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onAssignBooking(rec.bookingId, rec.recommendedStaffId)}
                    className="px-3.5 py-2 rounded-xl bg-[#6B2E4C] text-white font-bold text-xs hover:bg-[#58243E] flex items-center space-x-1.5 shrink-0 cursor-pointer"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>✨ {rec.recommendedStaffName.split(" ")[0]} ને સોંપો + ઈમેઈલ</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SOP Progress & Editor Bottlenecks Radar */}
      {report.sopProgressList.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#E4E1DA] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E1DA] pb-2">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="h-4 w-4 text-[#6B2E4C]" />
              <h4 className="text-sm font-bold text-[#1C1C1E]">
                SOP પાર્ટ પ્રોગ્રેસ &amp; ક્યાં અટવાયા (Live Bottleneck Radar)
              </h4>
            </div>
            {report.sopBottlenecks.length > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 text-[11px] font-bold">
                ⚠️ {report.sopBottlenecks.length} અટકેલા કામ
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {report.sopProgressList.slice(0, 9).map((item) => {
              const bObj = bookings.find((b) => b.id === item.bookingId);
              return (
                <button
                  key={item.bookingId}
                  type="button"
                  onClick={() => bObj && onOpenBooking(bObj)}
                  className={`text-left p-3 rounded-xl border transition cursor-pointer space-y-1.5 ${
                    item.isStuck
                      ? "bg-red-50/70 border-red-300 hover:border-red-400"
                      : "bg-[#FAF9F6] border-[#E4E1DA] hover:border-[#6B2E4C]/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#6B2E4C]">{item.code}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-black/10">
                      {item.doneCount}/{item.totalCount} ({item.percent}%)
                    </span>
                  </div>
                  <div className="font-bold text-[#1C1C1E] truncate">{item.coupleNames}</div>
                  <div className="w-full h-1.5 rounded-full bg-black/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${item.isStuck ? "bg-red-600" : "bg-[#6B2E4C]"}`}
                      style={{ width: `${item.percent}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-[#6E6E73] flex justify-between gap-2">
                    <span className={item.isStuck ? "text-red-700 font-bold truncate" : "truncate"}>
                      {item.isStuck ? `⚠️ ${item.currentStepTitle}` : `હાલ: ${item.currentStepTitle}`}
                    </span>
                    <span className="font-semibold text-[#1C1C1E] shrink-0">
                      {item.editorName.split(" ")[0]}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Business Development Insights & 14-Day Capacity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-[#E4E1DA] p-4 space-y-3">
          <div className="flex items-center space-x-2 border-b border-[#E4E1DA] pb-2">
            <TrendingUp className="h-4 w-4 text-[#6B2E4C]" />
            <h4 className="text-sm font-bold text-[#1C1C1E]">બિઝનેસ ડેવલપમેન્ટ & એક્શન પ્લાન</h4>
          </div>
          <div className="space-y-2.5">
            {report.businessSuggestions.map((s, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl border text-xs space-y-1 ${
                  s.priority === "high"
                    ? "bg-amber-50/70 border-amber-200"
                    : s.priority === "growth"
                    ? "bg-emerald-50/70 border-emerald-200"
                    : "bg-[#FAF9F6] border-[#E4E1DA]"
                }`}
              >
                <div className="font-bold text-[#1C1C1E] flex items-center space-x-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#6B2E4C] shrink-0" />
                  <span>{s.title}</span>
                </div>
                <p className="text-[11px] text-[#3A3A3C] leading-relaxed">{s.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E4E1DA] p-4 space-y-3">
          <div className="flex items-center space-x-2 border-b border-[#E4E1DA] pb-2">
            <Calendar className="h-4 w-4 text-[#6B2E4C]" />
            <h4 className="text-sm font-bold text-[#1C1C1E]">આગામી 14 દિવસની કામ લેવાની ક્ષમતા</h4>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {report.openCapacityDays.map((day) => (
              <div
                key={day.date}
                className={`p-2.5 rounded-xl border ${
                  day.isHolidayOrSunday
                    ? "bg-gray-50 border-gray-200 text-gray-500"
                    : day.freeSlots === 0
                    ? "bg-red-50 border-red-200 text-red-800"
                    : day.freeSlots === 3
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-amber-50 border-amber-200 text-amber-900"
                }`}
              >
                <div className="font-mono font-bold text-[11px]">{day.date.slice(5)}</div>
                <div className="text-[10px]">{day.dayName}</div>
                <div className="font-bold mt-1">
                  {day.isHolidayOrSunday
                    ? "રજા"
                    : day.freeSlots === 0
                    ? "ફુલ (0)"
                    : `${day.freeSlots}/3 ખાલી`}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
