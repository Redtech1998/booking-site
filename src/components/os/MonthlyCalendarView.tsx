"use client";

import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Calendar as CalendarIcon, Clock, User } from "lucide-react";
import { Booking, BookingStatus, StaffMember } from "@/types";
import { STUDIO_CONFIG, StudioHoliday, isSameDayEditBooking } from "@/data/servicesData";
import { getIstTodayString, isBookingOccupyingCapacity } from "@/lib/slotCapacity";

const STATUS_LABELS_GUJ: Record<BookingStatus, string> = {
  new_deposit_pending: "૫૦% એડવાન્સ બાકી",
  awaiting_footage: "ડેટા વેઇટિંગ",
  in_selection_cut: "સિલેક્શન & કટ",
  in_edit_polish: "મેઈન એડિટિંગ",
  preview_sent: "પ્રિવ્યૂ મોકલ્યો",
  in_client_review: "ક્લાયન્ટ રિવ્યુ",
  in_revision: "કરેક્શન ચાલુ",
  ready_for_final: "ફાઇનલ તૈયાર",
  delivered_done: "ડિલિવર થયું",
};

interface MonthlyCalendarViewProps {
  bookings: Booking[];
  staff: StaffMember[];
  holidays: StudioHoliday[];
  onSelectBooking: (booking: Booking) => void;
  onAddBookingForDate?: (dateStr: string) => void;
}

const WEEKDAYS_GUJ = ["સોમ", "મંગળ", "બુધ", "ગુરુ", "શુક્ર", "શનિ", "રવિ"];
const MONTHS_GUJ = [
  "જાન્યુઆરી",
  "ફેબ્રુઆરી",
  "માર્ચ",
  "એપ્રિલ",
  "મે",
  "જૂન",
  "જુલાઈ",
  "ઓગસ્ટ",
  "સપ્ટેમ્બર",
  "ઓક્ટોબર",
  "નવેમ્બર",
  "ડિસેમ્બર",
];

function toYmd(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export default function MonthlyCalendarView({
  bookings,
  staff,
  holidays,
  onSelectBooking,
  onAddBookingForDate,
}: MonthlyCalendarViewProps) {
  const todayYmd = getIstTodayString();
  const today = new Date(`${todayYmd}T00:00:00`);

  const [viewYear, setViewYear] = useState<number>(today.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(today.getMonth());
  const [selectedDay, setSelectedDay] = useState<string>(todayYmd);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // Build calendar cells (Monday-first grid)
  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    // Monday-first offset: Sun(0) -> 6, Mon(1) -> 0, ...
    const startOffset = (firstOfMonth.getDay() + 6) % 7;

    const cells: { ymd: string; dayNum: number; isSunday: boolean }[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ ymd: `pad-${i}`, dayNum: 0, isSunday: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(viewYear, viewMonth, d);
      cells.push({
        ymd: toYmd(viewYear, viewMonth, d),
        dayNum: d,
        isSunday: dt.getDay() === 0,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  // Index bookings per day: slots starting on day, running on day, or due on day
  const dayDataMap = useMemo(() => {
    const map = new Map<
      string,
      {
        starting: Booking[];
        running: Booking[];
        dueToday: Booking[];
        occupiedCount: number;
      }
    >();

    const ensure = (ymd: string) => {
      if (!map.has(ymd)) {
        map.set(ymd, { starting: [], running: [], dueToday: [], occupiedCount: 0 });
      }
      return map.get(ymd)!;
    };

    for (const b of bookings) {
      if (b.slotDate) {
        const startEntry = ensure(b.slotDate);
        startEntry.starting.push(b);
      }
      if (b.deliveryDate) {
        const dueEntry = ensure(b.deliveryDate);
        dueEntry.dueToday.push(b);
      }

      if (isBookingOccupyingCapacity(b, todayYmd)) {
        if (isSameDayEditBooking(b)) {
          const entry = ensure(b.slotDate);
          if (!entry.running.some((x) => x.id === b.id)) entry.running.push(b);
          entry.occupiedCount = STUDIO_CONFIG.DAILY_MAX_SLOTS;
          continue;
        }
        const bStart = new Date(`${b.slotDate}T00:00:00`);
        const span = Math.max(1, Math.ceil((b.editorDays || 1) + (b.delayDays || 0)));
        for (let i = 0; i < span; i++) {
          const cur = new Date(bStart);
          cur.setDate(bStart.getDate() + i);
          const curYmd = toYmd(cur.getFullYear(), cur.getMonth(), cur.getDate());
          const entry = ensure(curYmd);
          if (!entry.running.some((x) => x.id === b.id)) {
            entry.running.push(b);
          }
          entry.occupiedCount += 1;
        }
      }
    }

    return map;
  }, [bookings]);

  const selectedDayInfo = dayDataMap.get(selectedDay) || {
    starting: [],
    running: [],
    dueToday: [],
    occupiedCount: 0,
  };
  const selectedHoliday = holidays.find((h) => h.date === selectedDay);
  const selectedIsSunday = new Date(`${selectedDay}T00:00:00`).getDay() === 0;
  const selectedFreeSlots =
    selectedIsSunday || selectedHoliday
      ? 0
      : Math.max(0, STUDIO_CONFIG.DAILY_MAX_SLOTS - selectedDayInfo.occupiedCount);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Left: Visual Month Calendar Grid (8 cols) */}
      <div className="xl:col-span-8 bg-white rounded-2xl border border-[#E4E1DA] p-4 space-y-3">
        {/* Month Navigation Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E4E1DA]">
          <div className="flex items-center space-x-2">
            <CalendarIcon className="h-4 w-4 text-[#6B2E4C]" />
            <h3 className="text-sm font-extrabold text-[#1C1C1E]">
              {MONTHS_GUJ[viewMonth]} {viewYear}
            </h3>
          </div>

          <div className="flex items-center space-x-1.5 text-xs">
            <span className="hidden sm:inline-flex items-center space-x-2 mr-2 text-[11px] text-[#6E6E73]">
              <span className="inline-flex items-center space-x-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span>ખાલી સ્લોટ</span>
              </span>
              <span className="inline-flex items-center space-x-1">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                <span>ભરાઈ રહ્યું</span>
              </span>
              <span className="inline-flex items-center space-x-1">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                <span>ફુલ (3/3)</span>
              </span>
            </span>

            <button
              type="button"
              onClick={prevMonth}
              className="p-1.5 rounded-lg border border-[#E4E1DA] hover:bg-[#FAF9F6] cursor-pointer"
              aria-label="પાછલો મહિનો"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setViewYear(today.getFullYear());
                setViewMonth(today.getMonth());
                setSelectedDay(todayYmd);
              }}
              className="px-2.5 py-1 rounded-lg border border-[#E4E1DA] hover:bg-[#FAF9F6] font-semibold cursor-pointer"
            >
              આજ
            </button>
            <button
              type="button"
              onClick={nextMonth}
              className="p-1.5 rounded-lg border border-[#E4E1DA] hover:bg-[#FAF9F6] cursor-pointer"
              aria-label="આગલો મહિનો"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-[#6E6E73] uppercase">
          {WEEKDAYS_GUJ.map((w, idx) => (
            <div key={w} className={idx === 6 ? "text-red-600" : ""}>
              {w}
            </div>
          ))}
        </div>

        {/* Days Grid */}
        <div className="grid grid-cols-7 gap-1.5">
          {calendarCells.map((cell) => {
            if (cell.dayNum === 0) {
              return <div key={cell.ymd} className="min-h-[82px] rounded-xl bg-[#FAF9F6]/50" />;
            }

            const dayInfo = dayDataMap.get(cell.ymd);
            const holiday = holidays.find((h) => h.date === cell.ymd);
            const occupied = dayInfo?.occupiedCount || 0;
            const isClosed = cell.isSunday || !!holiday;
            const isSelected = selectedDay === cell.ymd;
            const isToday = cell.ymd === todayYmd;

            const capColor = isClosed
              ? "bg-gray-100 text-gray-500"
              : occupied >= STUDIO_CONFIG.DAILY_MAX_SLOTS
              ? "bg-red-100 text-red-800"
              : occupied > 0
              ? "bg-amber-100 text-amber-800"
              : "bg-emerald-50 text-emerald-700";

            const dayItems = [
              ...(dayInfo?.starting || []),
              ...(dayInfo?.running || []).filter(
                (r) => !(dayInfo?.starting || []).some((s) => s.id === r.id)
              ),
            ];

            return (
              <button
                type="button"
                key={cell.ymd}
                onClick={() => setSelectedDay(cell.ymd)}
                className={`min-h-[60px] sm:min-h-[84px] p-1 sm:p-1.5 rounded-lg sm:rounded-xl border text-left flex flex-col justify-between transition-colors cursor-pointer overflow-hidden ${
                  isSelected
                    ? "border-[#6B2E4C] bg-[#6B2E4C]/[0.04] ring-2 ring-[#6B2E4C]/20"
                    : isClosed
                    ? "border-[#E4E1DA]/70 bg-[#F3F1EC]/60 hover:border-[#D1D1D6]"
                    : "border-[#E4E1DA] bg-white hover:border-[#6B2E4C]/40"
                }`}
              >
                <div className="flex items-center justify-between w-full gap-0.5 sm:gap-1">
                  <span
                    className={`text-[11px] sm:text-xs font-bold tabular-nums px-1 sm:px-1.5 py-0.5 rounded-md ${
                      isToday
                        ? "bg-[#6B2E4C] text-white"
                        : cell.isSunday
                        ? "text-red-600"
                        : "text-[#1C1C1E]"
                    }`}
                  >
                    {cell.dayNum}
                  </span>
                  <span className={`hidden sm:inline-block text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${capColor}`}>
                    {isClosed ? "બંધ" : `${occupied}/${STUDIO_CONFIG.DAILY_MAX_SLOTS}`}
                  </span>
                </div>

                {/* Mobile compact indicator */}
                <div className="flex sm:hidden items-center justify-between w-full mt-1">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isClosed
                        ? "bg-stone-300"
                        : occupied >= STUDIO_CONFIG.DAILY_MAX_SLOTS
                        ? "bg-red-500"
                        : occupied > 0
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                    }`}
                  />
                  {dayItems.length > 0 && (
                    <span className="text-[9px] font-mono font-bold text-[#6B2E4C]">
                      {dayItems.length}
                    </span>
                  )}
                </div>

                <div className="hidden sm:block space-y-0.5 w-full mt-1">
                  {holiday && (
                    <div className="text-[9px] font-semibold text-amber-800 bg-amber-50 px-1 rounded truncate">
                      {holiday.name}
                    </div>
                  )}
                  {dayItems.slice(0, 2).map((b) => (
                    <div
                      key={b.id}
                      className={`text-[10px] px-1 py-0.5 rounded truncate font-semibold ${
                        b.deliveryDate === cell.ymd
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-[#6B2E4C]/10 text-[#6B2E4C]"
                      }`}
                    >
                      {b.coupleNames}
                    </div>
                  ))}
                  {dayItems.length > 2 && (
                    <div className="text-[9px] text-[#6E6E73] font-bold px-1">
                      +{dayItems.length - 2} વધુ
                    </div>
                  )}
                  {(dayInfo?.dueToday?.length || 0) > 0 && (
                    <div className="text-[9px] font-bold text-emerald-700 px-1 truncate">
                      🎯 {dayInfo!.dueToday.length} ડિલિવરી
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Day Work & Capacity Inspector (4 cols) */}
      <div className="xl:col-span-4 bg-white rounded-2xl border border-[#E4E1DA] p-4 flex flex-col justify-between space-y-4">
        <div className="space-y-3">
          <div className="flex items-start justify-between border-b border-[#E4E1DA] pb-3">
            <div>
              <span className="text-[11px] font-semibold text-[#6E6E73] uppercase block">
                પસંદ કરેલ તારીખ
              </span>
              <h4 className="text-base font-extrabold text-[#1C1C1E] font-mono">{selectedDay}</h4>
              {selectedIsSunday && (
                <span className="text-xs font-bold text-red-600">રવિવાર • સ્ટુડિયો રજા</span>
              )}
              {selectedHoliday && (
                <span className="text-xs font-bold text-amber-700">{selectedHoliday.name}</span>
              )}
            </div>

            <div className="text-right">
              <span
                className={`inline-block px-2.5 py-1 rounded-xl text-xs font-bold ${
                  selectedFreeSlots > 0
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-red-100 text-red-800"
                }`}
              >
                {selectedIsSunday || selectedHoliday
                  ? "રજા (0 સ્લોટ)"
                  : selectedFreeSlots > 0
                  ? `${selectedFreeSlots} સ્લોટ્સ ખાલી`
                  : "દિવસ ફુલ (3/3)"}
              </span>
            </div>
          </div>

          {/* Running / Starting Work on this Date */}
          <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
            <p className="text-xs font-bold text-[#1C1C1E]">
              આ દિવસે ચાલુ / શરૂ થતાં કામ ({selectedDayInfo.running.length + selectedDayInfo.starting.filter(s => !selectedDayInfo.running.some(r => r.id === s.id)).length})
            </p>
            {selectedDayInfo.running.length === 0 && selectedDayInfo.starting.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#FAF9F6] border border-dashed border-[#D1D1D6] text-xs text-[#6E6E73] text-center">
                આ દિવસે કોઈ ચાલુ એડિટિંગ સ્લોટ નથી — નવું કામ આરામથી લઈ શકાય છે!
              </div>
            ) : (
              [
                ...selectedDayInfo.starting,
                ...selectedDayInfo.running.filter(
                  (r) => !selectedDayInfo.starting.some((s) => s.id === r.id)
                ),
              ].map((b) => {
                const ed = staff.find((s) => s.id === b.assignedTo);
                return (
                  <button
                    type="button"
                    key={b.id}
                    onClick={() => onSelectBooking(b)}
                    className="w-full p-2.5 rounded-xl border border-[#E4E1DA] bg-[#FAF9F6] hover:border-[#6B2E4C] text-left space-y-1 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono font-bold text-[#6B2E4C]">{b.code}</span>
                      <span className="text-[#6E6E73] font-mono">ડિલિવરી: {b.deliveryDate}</span>
                    </div>
                    <p className="text-xs font-bold text-[#1C1C1E] truncate">{b.coupleNames}</p>
                    <div className="flex items-center justify-between text-[11px] text-[#6E6E73]">
                      <span className="truncate">{b.studioOrClient}</span>
                      <span className="flex items-center space-x-1 font-semibold text-[#3A3A3C]">
                        <User className="h-3 w-3" />
                        <span>{ed ? ed.name.split(" ")[0] : "અનસાઇન્ડ"}</span>
                      </span>
                    </div>
                  </button>
                );
              })
            )}

            {/* Deliveries Due on Selected Date */}
            {selectedDayInfo.dueToday.length > 0 && (
              <div className="pt-2 space-y-2 border-t border-[#E4E1DA]">
                <p className="text-xs font-bold text-emerald-800 flex items-center space-x-1">
                  <Clock className="h-3.5 w-3.5" />
                  <span>આ તારીખે ડિલિવરી ટાર્ગેટ ({selectedDayInfo.dueToday.length})</span>
                </p>
                {selectedDayInfo.dueToday.map((b) => (
                  <button
                    type="button"
                    key={`due-${b.id}`}
                    onClick={() => onSelectBooking(b)}
                    className="w-full p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 text-left space-y-0.5 cursor-pointer"
                  >
                    <div className="flex justify-between text-[11px]">
                      <span className="font-mono font-bold text-emerald-900">{b.code}</span>
                      <span className="font-semibold text-emerald-800">{STATUS_LABELS_GUJ[b.status] || b.status}</span>
                    </div>
                    <p className="text-xs font-bold text-[#1C1C1E] truncate">
                      {b.coupleNames} • {b.studioOrClient}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {onAddBookingForDate && !selectedIsSunday && !selectedHoliday && (
          <button
            type="button"
            onClick={() => onAddBookingForDate(selectedDay)}
            className="w-full py-2.5 rounded-xl bg-[#6B2E4C] text-white text-xs font-bold hover:bg-[#58243E] transition-colors flex items-center justify-center space-x-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>{selectedDay} પર નવું સ્લોટ ઉમેરો</span>
          </button>
        )}
      </div>
    </div>
  );
}
