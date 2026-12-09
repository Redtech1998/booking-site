"use client";

import React, { useState } from "react";
import { Booking, BookingStatus, SopStep, SopStepStatus } from "@/types";
import { ParsedWorkUpdateProposal } from "@/lib/sopAiParser";
import { getBookingSopSteps } from "@/lib/sopWorkflow";
import { AlertTriangle, Bot, Check, Send, Sparkles, X } from "lucide-react";

interface EditorAiUpdateBarProps {
  bookings: Booking[];
  currentUserName: string;
  onApplyProposal: (params: {
    booking: Booking;
    nextSteps: SopStep[];
    suggestedStatus: BookingStatus | null;
    summaryText: string;
    isStuckAlert: boolean;
    firstStepTitle: string;
    firstStepStatus: SopStepStatus;
  }) => void;
}

const EXAMPLE_PROMPTS = [
  "પાર્ટ ૧ (ઇન્ટ્રો) પૂરો થયો",
  "ડેટા કોપી અને કટિંગ થઈ ગયું",
  "પાર્ટ ૨ મિડ પાર્ટ ચાલુ",
  "સોંગની રાહ છે / અટકાયો છું",
];

export default function EditorAiUpdateBar({
  bookings,
  currentUserName,
  onApplyProposal,
}: EditorAiUpdateBarProps) {
  const activePool = bookings.filter((b) => b.status !== "delivered_done");
  const [selectedBookingId, setSelectedBookingId] = useState<string>("");
  const [message, setMessage] = useState("");
  const [isParsing, setIsParsing] = useState(false);
  const [proposal, setProposal] = useState<ParsedWorkUpdateProposal | null>(null);

  const handleAnalyze = async (e?: React.FormEvent, textOverride?: string) => {
    if (e) e.preventDefault();
    const text = (textOverride ?? message).trim();
    if (!text || isParsing) return;

    setIsParsing(true);
    setProposal(null);
    try {
      const res = await fetch("/api/ai/work-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          bookingId: selectedBookingId || undefined,
          bookings: activePool.length > 0 ? activePool : bookings,
        }),
      });
      const data = await res.json();
      if (data?.proposal) {
        setProposal(data.proposal);
      }
    } catch {
      setProposal({
        matched: false,
        confidence: "low",
        operations: [],
        isStuckAlert: false,
        replyGujarati: "સર્વર સાથે કનેક્શન એરર આવ્યો. ફરી પ્રયાસ કરો.",
        aiMode: "studio_nlp",
      });
    } finally {
      setIsParsing(false);
    }
  };

  const handleConfirmApply = () => {
    if (!proposal?.matched || !proposal.bookingId) return;
    const targetBooking = bookings.find((b) => b.id === proposal.bookingId);
    if (!targetBooking) return;

    const currentSteps = getBookingSopSteps(targetBooking);
    const nowIso = new Date().toISOString();
    const opMap = new Map(proposal.operations.map((o) => [o.stepId, o]));

    const nextSteps = currentSteps.map((s) => {
      const op = opMap.get(s.id);
      if (!op) return s;
      return {
        ...s,
        status: op.nextStatus,
        updatedAt: nowIso,
        updatedBy: currentUserName,
        note: op.note ?? (op.nextStatus === "stuck" ? message.trim() : s.note),
      };
    });

    onApplyProposal({
      booking: targetBooking,
      nextSteps,
      suggestedStatus: proposal.suggestedStatus || null,
      summaryText: proposal.replyGujarati,
      isStuckAlert: proposal.isStuckAlert,
      firstStepTitle: proposal.operations[0]?.stepTitle || "SOP Step",
      firstStepStatus: proposal.operations[0]?.nextStatus || "done",
    });

    setProposal(null);
    setMessage("");
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E4E1DA] px-4 py-3 space-y-2.5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center space-x-2">
          <div className="h-7 w-7 rounded-xl bg-[#6B2E4C]/10 text-[#6B2E4C] flex items-center justify-center shrink-0">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-[#1C1C1E] flex items-center gap-1.5">
              <span>AI વર્ક અપડેટ બોટ (મેસેજથી SOP અપડેટ કરો)</span>
              <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold">
                1-Click Confirm
              </span>
            </div>
            <p className="text-[10.5px] text-[#6E6E73]">
              સાદા શબ્દોમાં લખો (દા.ત. &quot;Dev &amp; Yashvi નો ઇન્ટ્રો પૂરો&quot; અથવા &quot;RSE/DEC/007 પાર્ટ ૧ પૂરો&quot;)
            </p>
          </div>
        </div>

        {/* Quick example chips */}
        <div className="hidden xl:flex items-center gap-1.5">
          {EXAMPLE_PROMPTS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setMessage((prev) => (prev ? `${prev} · ${chip}` : chip))}
              className="px-2 py-1 rounded-lg bg-[#FAF9F6] hover:bg-[#6B2E4C]/10 border border-[#E4E1DA] text-[10px] font-medium text-[#3A3A3C] cursor-pointer transition"
            >
              + {chip}
            </button>
          ))}
        </div>
      </div>

      {/* Input Row */}
      <form onSubmit={handleAnalyze} className="flex flex-col sm:flex-row gap-2">
        <select
          value={selectedBookingId}
          onChange={(e) => setSelectedBookingId(e.target.value)}
          className="sm:w-56 px-2.5 py-2 rounded-xl border border-[#D1D1D6] bg-[#FAF9F6] text-xs font-semibold text-[#1C1C1E]"
        >
          <option value="">✨ મેસેજ પરથી પ્રોજેક્ટ ઓળખો</option>
          {activePool.map((b) => (
            <option key={b.id} value={b.id}>
              {b.code} · {b.coupleNames}
            </option>
          ))}
        </select>

        <div className="flex-1 flex gap-2">
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="અહીં કામની અપડેટ લખો... (દા.ત. 'RSE/DEC/001 નો ઇન્ટ્રો પાર્ટ પૂરો, મિડ ચાલુ')"
            className="flex-1 px-3 py-2 rounded-xl border border-[#D1D1D6] bg-[#FAF9F6] focus:bg-white text-xs text-[#1C1C1E] outline-none focus:border-[#6B2E4C]"
          />
          <button
            type="submit"
            disabled={isParsing || !message.trim()}
            className="px-4 py-2 rounded-xl bg-[#6B2E4C] hover:bg-[#58243E] disabled:opacity-50 text-white text-xs font-bold flex items-center space-x-1.5 shrink-0 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{isParsing ? "સમજી રહ્યું છે..." : "AI ચેક કરો"}</span>
          </button>
        </div>
      </form>

      {/* AI Proposal 1-Click Confirm Card */}
      {proposal && (
        <div
          className={`p-3 rounded-xl border text-xs space-y-2 ${
            proposal.matched
              ? proposal.isStuckAlert
                ? "bg-red-50 border-red-300"
                : "bg-emerald-50/70 border-emerald-300"
              : "bg-amber-50 border-amber-300"
          }`}
        >
          {proposal.matched ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="font-bold text-[#1C1C1E] flex items-center gap-1.5">
                  {proposal.isStuckAlert ? (
                    <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                  ) : (
                    <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                  )}
                  <span>પ્રોજેક્ટ: {proposal.bookingLabel}</span>
                </div>
                <div className="text-[11.5px] font-semibold text-[#1C1C1E]">
                  {proposal.replyGujarati}
                </div>
                {proposal.suggestedStatus && (
                  <div className="text-[10.5px] font-bold text-[#6B2E4C]">
                    → બોર્ડ સ્ટેજ પણ અપડેટ થશે: {proposal.suggestedStatus.replace(/_/g, " ")}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setProposal(null)}
                  className="px-3 py-1.5 rounded-lg border border-black/15 bg-white text-[11px] font-semibold text-[#6E6E73] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5 inline mr-1" />
                  રદ્દ કરો
                </button>
                <button
                  type="button"
                  onClick={handleConfirmApply}
                  className="px-4 py-1.5 rounded-lg bg-[#047857] hover:bg-[#065f46] text-white text-[11px] font-bold flex items-center gap-1 shadow-xs cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Confirm &amp; સેવ કરો</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-amber-950">{proposal.replyGujarati}</span>
                <button
                  type="button"
                  onClick={() => setProposal(null)}
                  className="text-xs text-[#8E8E93] hover:text-[#1C1C1E]"
                >
                  ✕
                </button>
              </div>
              {proposal.candidateBookings && proposal.candidateBookings.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {proposal.candidateBookings.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedBookingId(c.id);
                        handleAnalyze(undefined, `${c.code} ${message}`);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[11px] font-bold text-[#6B2E4C] hover:bg-[#6B2E4C] hover:text-white cursor-pointer"
                    >
                      {c.code} · {c.coupleNames}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
