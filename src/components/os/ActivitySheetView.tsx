"use client";

import React, { useMemo, useState } from "react";
import { ActivityEventType, Booking, StudioActivityLog } from "@/types";
import { Download, ExternalLink, Filter, History, Search } from "lucide-react";

interface ActivitySheetViewProps {
  activities: StudioActivityLog[];
  bookings: Booking[];
  onOpenBooking: (booking: Booking) => void;
}

const EVENT_BADGES: Record<
  ActivityEventType,
  { label: string; bg: string; text: string; border: string }
> = {
  booking_created: {
    label: "નવું બુકિંગ",
    bg: "bg-purple-50",
    text: "text-purple-800",
    border: "border-purple-200",
  },
  task_assigned: {
    label: "ટાસ્ક અસાઈન",
    bg: "bg-blue-50",
    text: "text-blue-800",
    border: "border-blue-200",
  },
  status_changed: {
    label: "સ્ટેજ બદલાયો",
    bg: "bg-slate-100",
    text: "text-slate-800",
    border: "border-slate-200",
  },
  work_link_added: {
    label: "કામની લિંક",
    bg: "bg-emerald-50",
    text: "text-emerald-800",
    border: "border-emerald-200",
  },
  revision_logged: {
    label: "કરેક્શન / રિવિઝન",
    bg: "bg-amber-50",
    text: "text-amber-900",
    border: "border-amber-300",
  },
  payment_recorded: {
    label: "પેમેન્ટ જમા",
    bg: "bg-green-50",
    text: "text-green-800",
    border: "border-green-200",
  },
  email_sent: {
    label: "ક્લાયન્ટ ઈમેઇલ",
    bg: "bg-indigo-50",
    text: "text-indigo-800",
    border: "border-indigo-200",
  },
  whatsapp_sent: {
    label: "WhatsApp અપડેટ",
    bg: "bg-emerald-50",
    text: "text-emerald-800",
    border: "border-emerald-200",
  },
  booking_updated: {
    label: "વિગત અપડેટ",
    bg: "bg-gray-50",
    text: "text-gray-700",
    border: "border-gray-200",
  },
  booking_deleted: {
    label: "ડિલીટ",
    bg: "bg-red-50",
    text: "text-red-700",
    border: "border-red-200",
  },
};

function formatIstDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return iso;
  }
}

export default function ActivitySheetView({
  activities,
  bookings,
  onOpenBooking,
}: ActivitySheetViewProps) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | ActivityEventType>("all");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities.filter((a) => {
      if (typeFilter !== "all" && a.type !== typeFilter) return false;
      if (!q) return true;
      return (
        (a.bookingCode || "").toLowerCase().includes(q) ||
        (a.clientName || "").toLowerCase().includes(q) ||
        (a.studioName || "").toLowerCase().includes(q) ||
        (a.actorName || "").toLowerCase().includes(q) ||
        (a.targetStaffName || "").toLowerCase().includes(q) ||
        (a.title || "").toLowerCase().includes(q) ||
        (a.detail || "").toLowerCase().includes(q)
      );
    });
  }, [activities, search, typeFilter]);

  const counts = useMemo(() => {
    return {
      total: activities.length,
      links: activities.filter((a) => a.type === "work_link_added").length,
      revisions: activities.filter((a) => a.type === "revision_logged").length,
      assigns: activities.filter((a) => a.type === "task_assigned").length,
      emails: activities.filter((a) => a.type === "email_sent").length,
    };
  }, [activities]);

  const exportCsv = () => {
    const headers = [
      "Date Time",
      "Event Type",
      "Booking Code",
      "Client / Couple",
      "Studio",
      "Title",
      "Detail",
      "Done By",
    ];
    const escapeCsv = (val?: string) =>
      `"${String(val || "").replace(/"/g, '""')}"`;

    const rows = filtered.map((a) => [
      escapeCsv(formatIstDateTime(a.createdAt)),
      escapeCsv(EVENT_BADGES[a.type]?.label || a.type),
      escapeCsv(a.bookingCode),
      escapeCsv(a.clientName),
      escapeCsv(a.studioName),
      escapeCsv(a.title),
      escapeCsv(a.detail),
      escapeCsv(a.actorName),
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `rse-activity-sheet-${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Header & Summary Strip */}
      <div className="bg-white border border-black/[0.06] rounded-[18px] p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-[15px] font-bold text-[#1d1d1f] flex items-center gap-2">
            <History className="w-4 h-4 text-[#4c1c36]" />
            <span>એક્ટિવિટી શીટ — કામ, લિંક્સ અને કરેક્શનનો પૂરો હિસાબ</span>
          </h3>
          <p className="text-[12px] text-[#86868b] mt-0.5">
            કયા ક્લાયન્ટને ક્યારે કામ અપાયું, લિંક ક્યારે ગઈ, એડિટર બદલાયા કે ક્લાયન્ટના કરેક્શન ક્યારે આવ્યા તેની પૂરી સમય-નોંધ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="px-3 py-1.5 rounded-xl bg-[#f5f5f7] font-bold text-[#1d1d1f]">
            કુલ: {counts.total}
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 font-bold text-emerald-800">
            કામની લિંક્સ: {counts.links}
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 font-bold text-amber-900">
            કરેક્શન: {counts.revisions}
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 font-bold text-blue-800">
            અસાઈન: {counts.assigns}
          </span>
          <button
            type="button"
            onClick={exportCsv}
            className="px-3.5 py-1.5 rounded-xl bg-[#4c1c36] hover:bg-[#3a1428] text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV એક્સપોર્ટ</span>
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white border border-black/[0.06] rounded-[18px] p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-[#86868b] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="કોડ, ક્લાયન્ટ, સ્ટુડિયો, લિંક અથવા એડિટર શોધો..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#f5f5f7] border border-black/[0.06] text-[12px] text-[#1d1d1f] outline-none focus:border-[#4c1c36]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            <Filter className="w-3.5 h-3.5 text-[#86868b] mr-1" />
            {(
              [
                ["all", "બધા"],
                ["revision_logged", "કરેક્શન"],
                ["work_link_added", "કામની લિંક"],
                ["task_assigned", "અસાઈન"],
                ["booking_created", "નવું બુકિંગ"],
                ["email_sent", "ઈમેઇલ"],
                ["payment_recorded", "પેમેન્ટ"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTypeFilter(key)}
                className={`px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                  typeFilter === key
                    ? "bg-[#4c1c36] text-white border-[#4c1c36]"
                    : "bg-[#f9f9fb] text-[#6e6e73] border-black/10 hover:bg-black/5"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto border border-black/[0.06] rounded-xl">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-[#f5f5f7] text-[#6e6e73] text-[10px] uppercase font-bold border-b border-black/[0.06]">
              <tr>
                <th className="px-3.5 py-2.5">તારીખ & સમય</th>
                <th className="px-3.5 py-2.5">પ્રકાર</th>
                <th className="px-3.5 py-2.5">ક્લાયન્ટ / પ્રોજેક્ટ</th>
                <th className="px-3.5 py-2.5">શું થયું / વિગત</th>
                <th className="px-3.5 py-2.5">કોણે કર્યું</th>
                <th className="px-3.5 py-2.5 text-right">ખોલો</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] bg-white">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#86868b] text-[12px]">
                    હજી સુધી કોઈ એક્ટિવિટી નોંધાઈ નથી. નવું કામ અસાઈન, લિંક અથવા કરેક્શન ઉમેરતાં અહીં લાઇવ લિસ્ટ દેખાશે.
                  </td>
                </tr>
              ) : (
                filtered.map((act) => {
                  const badge = EVENT_BADGES[act.type] || EVENT_BADGES.booking_updated;
                  const targetBooking = bookings.find(
                    (b) => (act.bookingId && b.id === act.bookingId) || (act.bookingCode && b.code === act.bookingCode)
                  );
                  return (
                    <tr key={act.id} className="hover:bg-[#fafafa]">
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#6e6e73] whitespace-nowrap">
                        {formatIstDateTime(act.createdAt)}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.bg} ${badge.text} ${badge.border}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-bold text-[#1d1d1f]">
                          {act.bookingCode ? (
                            <span className="font-mono text-[#4c1c36] mr-1.5">{act.bookingCode}</span>
                          ) : null}
                          {act.clientName || "-"}
                        </div>
                        {act.studioName && (
                          <div className="text-[10px] text-[#86868b]">{act.studioName}</div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 max-w-[360px]">
                        <div className="font-semibold text-[#1d1d1f]">{act.title}</div>
                        {act.detail && (
                          <div className="text-[11px] text-[#6e6e73] break-words mt-0.5">
                            {act.detail}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-[11px] font-semibold text-[#1d1d1f] whitespace-nowrap">
                        {act.actorName}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        {targetBooking ? (
                          <button
                            type="button"
                            onClick={() => onOpenBooking(targetBooking)}
                            className="px-2.5 py-1 rounded-lg bg-[#4c1c36]/10 hover:bg-[#4c1c36] text-[#4c1c36] hover:text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                          >
                            <span>જુઓ</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        ) : (
                          <span className="text-[10px] text-[#86868b]">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
