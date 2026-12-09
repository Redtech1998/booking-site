"use client";

import React, { useState } from "react";
import { Booking, BookingStatus, SopStep, SopStepStatus, SopTemplateKey } from "@/types";
import {
  getBookingSopSteps,
  SOP_TEMPLATES,
  suggestBookingStatusFromSop,
  summarizeSopProgress,
} from "@/lib/sopWorkflow";
import { AlertTriangle, CheckCircle2, Clock, ListChecks, Plus } from "lucide-react";

interface SopChecklistCardProps {
  booking: Booking;
  currentUserName: string;
  canEditStructure?: boolean;
  onSaveSop: (params: {
    steps: SopStep[];
    templateKey?: SopTemplateKey;
    suggestedStatus: BookingStatus | null;
    changedStepTitle: string;
    nextStatus: SopStepStatus;
    stuckNote?: string;
  }) => void;
}

const STATUS_PILLS: Array<{ key: SopStepStatus; label: string; activeCls: string }> = [
  { key: "pending", label: "બાકી", activeCls: "bg-gray-200 text-gray-800 border-gray-300" },
  { key: "in_progress", label: "ચાલુ", activeCls: "bg-blue-600 text-white border-blue-600" },
  { key: "done", label: "પૂર્ણ ✓", activeCls: "bg-emerald-600 text-white border-emerald-600" },
  { key: "stuck", label: "અટકેલ ⚠️", activeCls: "bg-red-600 text-white border-red-600" },
  { key: "na", label: "N/A", activeCls: "bg-slate-600 text-white border-slate-600" },
];

export default function SopChecklistCard({
  booking,
  currentUserName,
  canEditStructure = false,
  onSaveSop,
}: SopChecklistCardProps) {
  const steps = getBookingSopSteps(booking);
  const summary = summarizeSopProgress(booking);

  const [stuckPromptStepId, setStuckPromptStepId] = useState<string | null>(null);
  const [stuckNoteInput, setStuckNoteInput] = useState("");
  const [newStepTitle, setNewStepTitle] = useState("");
  const [showAddStep, setShowAddStep] = useState(false);

  const applyStepStatus = (step: SopStep, nextStatus: SopStepStatus, note?: string) => {
    const nowIso = new Date().toISOString();
    const updatedSteps = steps.map((s) =>
      s.id === step.id
        ? {
            ...s,
            status: nextStatus,
            updatedAt: nowIso,
            updatedBy: currentUserName,
            note: note !== undefined ? note : nextStatus === "stuck" ? s.note : undefined,
          }
        : s
    );
    const suggestedStatus = suggestBookingStatusFromSop(updatedSteps, booking.status);
    onSaveSop({
      steps: updatedSteps,
      templateKey: booking.sopTemplateKey || summary.templateKey,
      suggestedStatus,
      changedStepTitle: step.title,
      nextStatus,
      stuckNote: note,
    });
  };

  const handleSwitchTemplate = (key: Exclude<SopTemplateKey, "custom">) => {
    const def = SOP_TEMPLATES[key];
    const nextSteps: SopStep[] = def.steps.map((s) => ({
      ...s,
      status: "pending",
    }));
    onSaveSop({
      steps: nextSteps,
      templateKey: key,
      suggestedStatus: null,
      changedStepTitle: `SOP Template (${def.label})`,
      nextStatus: "pending",
    });
  };

  const handleAddCustomStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStepTitle.trim()) return;
    const added: SopStep = {
      id: `custom_${Date.now()}`,
      order: steps.length + 1,
      title: newStepTitle.trim(),
      group: "edit",
      status: "pending",
    };
    onSaveSop({
      steps: [...steps, added],
      templateKey: "custom",
      suggestedStatus: null,
      changedStepTitle: added.title,
      nextStatus: "pending",
    });
    setNewStepTitle("");
    setShowAddStep(false);
  };

  return (
    <div className="bg-[#FAF9F6] border border-[#E4E1DA] rounded-2xl p-3.5 space-y-3">
      {/* Header & Progress Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center space-x-1.5 text-xs font-bold text-[#1C1C1E]">
            <ListChecks className="h-4 w-4 text-[#6B2E4C] shrink-0" />
            <span>કામના ભાગ &amp; SOP ચેકલિસ્ટ</span>
            <span className="px-2 py-0.5 rounded-md bg-[#6B2E4C]/10 text-[#6B2E4C] text-[10px] font-bold">
              {summary.doneCount}/{summary.totalCount} ({summary.percent}%)
            </span>
          </div>
          <p className="text-[10px] text-[#6E6E73] mt-0.5 truncate">{summary.templateLabel}</p>
        </div>

        <div className="flex items-center gap-1.5">
          {canEditStructure && (
            <>
              <select
                value={summary.templateKey}
                onChange={(e) =>
                  handleSwitchTemplate(e.target.value as Exclude<SopTemplateKey, "custom">)
                }
                className="px-2 py-1 rounded-lg border border-black/10 bg-white text-[10px] font-semibold text-[#1C1C1E]"
                title="SOP પ્રોસેસ ટેમ્પ્લેટ બદલો"
              >
                <option value="regular_traditional">Regular / Full Film (Parts 1–4)</option>
                <option value="creative_highlight">Creative (Intro / Mid / Outro)</option>
                <option value="same_day_edit">Same Day Edit (On-Spot)</option>
              </select>
              <button
                type="button"
                onClick={() => setShowAddStep((v) => !v)}
                className="px-2 py-1 rounded-lg bg-white border border-black/10 text-[10px] font-bold text-[#6B2E4C] hover:bg-[#6B2E4C]/5 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>પાર્ટ</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Progress Track */}
      <div className="w-full h-2 rounded-full bg-black/10 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            summary.stuckSteps.length > 0 ? "bg-amber-600" : "bg-emerald-600"
          }`}
          style={{ width: `${summary.percent}%` }}
        />
      </div>

      {showAddStep && (
        <form onSubmit={handleAddCustomStep} className="flex gap-2">
          <input
            type="text"
            value={newStepTitle}
            onChange={(e) => setNewStepTitle(e.target.value)}
            placeholder="નવો કસ્ટમ પાર્ટ / સ્ટેપ લખો..."
            className="flex-1 px-2.5 py-1.5 rounded-lg border border-black/15 bg-white text-xs"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-[#6B2E4C] text-white text-[11px] font-bold cursor-pointer"
          >
            ઉમેરો
          </button>
        </form>
      )}

      {/* SOP Steps List */}
      <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
        {steps.map((step) => {
          const isStuck = step.status === "stuck";
          const isDone = step.status === "done";
          const isActive = step.status === "in_progress";

          return (
            <div
              key={step.id}
              className={`p-2 rounded-xl border text-xs transition ${
                isStuck
                  ? "bg-red-50 border-red-300"
                  : isDone
                  ? "bg-emerald-50/70 border-emerald-200"
                  : isActive
                  ? "bg-blue-50/70 border-blue-200"
                  : "bg-white border-black/[0.06]"
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start space-x-2 min-w-0">
                  <span className="mt-0.5 shrink-0">
                    {isDone ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : isStuck ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-[#8E8E93]" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`font-semibold text-[11.5px] leading-snug ${
                        step.status === "na"
                          ? "line-through text-[#8E8E93]"
                          : isDone
                          ? "text-emerald-950"
                          : isStuck
                          ? "text-red-900 font-bold"
                          : "text-[#1C1C1E]"
                      }`}
                    >
                      {step.order}. {step.title}
                    </div>
                    {step.note && (
                      <div className="text-[10px] text-red-700 font-medium mt-0.5">
                        📌 નોંધ: {step.note}
                      </div>
                    )}
                    {step.updatedBy && step.updatedAt && (
                      <div className="text-[9.5px] text-[#8E8E93]">
                        {step.updatedBy} ·{" "}
                        {new Date(step.updatedAt).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Status Switch Pills */}
                <div className="flex items-center gap-1 shrink-0 flex-wrap">
                  {STATUS_PILLS.map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => {
                        if (pill.key === "stuck") {
                          setStuckPromptStepId(step.id);
                          setStuckNoteInput(step.note || "");
                        } else {
                          setStuckPromptStepId(null);
                          applyStepStatus(step, pill.key);
                        }
                      }}
                      className={`px-1.5 py-0.5 rounded-md border text-[9.5px] font-bold transition cursor-pointer ${
                        step.status === pill.key
                          ? pill.activeCls
                          : "bg-white text-[#6E6E73] border-black/10 hover:bg-black/5"
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
              </div>

              {stuckPromptStepId === step.id && (
                <div className="mt-2 pt-2 border-t border-red-200 flex gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={stuckNoteInput}
                    onChange={(e) => setStuckNoteInput(e.target.value)}
                    placeholder="ક્યાં અટવાયા છો? (દા.ત. સોંગ બાકી / ડેટા કરપ્ટ)"
                    className="flex-1 px-2.5 py-1 rounded-lg border border-red-300 bg-white text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      applyStepStatus(step, "stuck", stuckNoteInput.trim() || "અટકાવ નોંધાયો");
                      setStuckPromptStepId(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                  >
                    સેવ ⚠️
                  </button>
                  <button
                    type="button"
                    onClick={() => setStuckPromptStepId(null)}
                    className="px-2 py-1 rounded-lg border border-black/10 bg-white text-[10px]"
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
