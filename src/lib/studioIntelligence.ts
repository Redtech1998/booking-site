import { Booking, Client, LeaveRequest, StaffMember } from "@/types";
import { STUDIO_CONFIG, StudioHoliday, isSameDayEditBooking } from "@/data/servicesData";
import { summarizeSopProgress } from "@/lib/sopWorkflow";
import { addDaysYmd, getIstTodayString, isBookingOccupyingCapacity } from "@/lib/slotCapacity";

export interface EditorWorkloadReport {
  staffId: string;
  name: string;
  role: string;
  email: string;
  activeCount: number;
  overdueCount: number;
  totalEditorDaysQueued: number;
  activeProjects: {
    id: string;
    code: string;
    coupleNames: string;
    studioOrClient: string;
    packageType: string;
    slotDate: string;
    deliveryDate: string;
    status: string;
  }[];
  nextFreeDate: string;
  loadLevel: "light" | "balanced" | "heavy";
  recommendation: string;
}

export interface UnassignedRecommendation {
  bookingId: string;
  code: string;
  coupleNames: string;
  studioOrClient: string;
  slotDate: string;
  deliveryDate: string;
  recommendedStaffId: string;
  recommendedStaffName: string;
  recommendedStaffEmail: string;
  reason: string;
}

export interface OpenCapacityDay {
  date: string;
  dayName: string;
  occupied: number;
  freeSlots: number;
  isHolidayOrSunday: boolean;
}

export interface StudioAdvisorReport {
  generatedAt: string;
  summaryHeadline: string;
  healthScore: number; // 0-100
  metrics: {
    totalActive: number;
    unassignedCount: number;
    dueSoonCount: number;
    overdueCount: number;
    totalPendingBalance: number;
    openSlotsNext7Days: number;
  };
  editorWorkloads: EditorWorkloadReport[];
  unassignedRecommendations: UnassignedRecommendation[];
  openCapacityDays: OpenCapacityDay[];
  pendingCollections: {
    studioName: string;
    phone: string;
    totalPending: number;
    region: string;
    slotsCount: number;
  }[];
  businessSuggestions: {
    title: string;
    detail: string;
    priority: "high" | "medium" | "growth";
  }[];
  sopProgressList: {
    bookingId: string;
    code: string;
    coupleNames: string;
    studioOrClient: string;
    editorName: string;
    templateLabel: string;
    doneCount: number;
    totalCount: number;
    percent: number;
    currentStepTitle: string;
    isStuck: boolean;
    stuckNote?: string;
    deliveryDate: string;
  }[];
  sopBottlenecks: {
    bookingId: string;
    code: string;
    coupleNames: string;
    editorName: string;
    stuckStepTitle: string;
    reason: string;
  }[];
}

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isNonWorkingDay(ymd: string, holidays: StudioHoliday[]): boolean {
  const d = new Date(`${ymd}T00:00:00`);
  if (d.getDay() === 0) return true;
  return holidays.some((h) => h.date === ymd);
}

function addWorkingDays(startYmd: string, daysToAdd: number, holidays: StudioHoliday[]): string {
  const cursor = new Date(`${startYmd}T00:00:00`);
  let added = 0;
  const target = Math.max(0, Math.round(daysToAdd));
  while (added < target) {
    cursor.setDate(cursor.getDate() + 1);
    const ymd = toYmd(cursor);
    if (!isNonWorkingDay(ymd, holidays)) {
      added += 1;
    }
  }
  while (isNonWorkingDay(toYmd(cursor), holidays)) {
    cursor.setDate(cursor.getDate() + 1);
  }
  return toYmd(cursor);
}

export function generateStudioAdvisorReport(
  bookings: Booking[],
  staff: StaffMember[],
  clients: Client[],
  holidays: StudioHoliday[],
  leaves: LeaveRequest[] = []
): StudioAdvisorReport {
  const todayYmd = getIstTodayString();
  const twoDaysYmd = addDaysYmd(todayYmd, 2);
  const now = new Date(`${todayYmd}T12:00:00`);

  const activeBookings = bookings.filter((b) => b.status !== "delivered_done");
  const editors = staff.filter(
    (s) => s.isActive && (s.role === "editor" || s.role === "admin")
  );

  // 1. Per-editor workload & next free date analysis
  const editorWorkloads: EditorWorkloadReport[] = editors.map((ed) => {
    const mine = activeBookings
      .filter((b) => b.assignedTo === ed.id)
      .sort((a, b) => new Date(a.deliveryDate).getTime() - new Date(b.deliveryDate).getTime());

    const overdueCount = mine.filter((b) => b.deliveryDate && b.deliveryDate < todayYmd).length;
    const totalEditorDaysQueued = mine.reduce(
      (sum, b) => sum + Math.max(1, Math.ceil(b.editorDays || 2)),
      0
    );

    // Estimate next free date from latest queued deliveryDate or today + queued editorDays
    let baseStart = todayYmd;
    for (const b of mine) {
      if (b.deliveryDate && b.deliveryDate > baseStart) {
        baseStart = b.deliveryDate;
      }
    }
    const nextFreeDate =
      mine.length === 0
        ? todayYmd
        : addWorkingDays(
            mine[mine.length - 1].deliveryDate >= todayYmd
              ? mine[mine.length - 1].deliveryDate
              : todayYmd,
            1,
            holidays
          );

    const loadLevel: "light" | "balanced" | "heavy" =
      mine.length >= 4 || totalEditorDaysQueued >= 12
        ? "heavy"
        : mine.length >= 2 || totalEditorDaysQueued >= 5
        ? "balanced"
        : "light";

    const firstName = ed.name.split(" ")[0];
    const activeLeave = leaves.find(
      (l) =>
        l.staffId === ed.id &&
        l.status === "approved" &&
        l.startDate <= todayYmd &&
        l.endDate >= todayYmd
    );
    const recommendation = activeLeave
      ? `${firstName} હાલ મંજૂર રજા પર છે (${activeLeave.startDate} → ${activeLeave.endDate}). રજા પછી જ નવું કામ સોંપવું.`
      : mine.length === 0
      ? `${firstName} હાલ સંપૂર્ણ ફ્રી છે — આજે (${todayYmd}) જ નવું પ્રોજેક્ટ સોંપી શકાય.`
      : loadLevel === "heavy"
      ? `${firstName} પર ${mine.length} કામ (${totalEditorDaysQueued} દિવસનો લોડ) છે. નવું કામ ${nextFreeDate} પછી જ આપવું.`
      : `${firstName} પર ${mine.length} સક્રિય પ્રોજેક્ટ્સ છે; ${nextFreeDate} આસપાસ આગલો સ્લોટ ખાલી થશે.`;

    return {
      staffId: ed.id,
      name: ed.name,
      role: ed.role,
      email: ed.email,
      activeCount: mine.length,
      overdueCount,
      totalEditorDaysQueued,
      activeProjects: mine.map((b) => ({
        id: b.id,
        code: b.code,
        coupleNames: b.coupleNames,
        studioOrClient: b.studioOrClient,
        packageType: b.packageType,
        slotDate: b.slotDate,
        deliveryDate: b.deliveryDate,
        status: b.status,
      })),
      nextFreeDate,
      loadLevel,
      recommendation,
    };
  });

  // Sort active, non-on-leave editors from lightest to heaviest load
  const isOnLeaveToday = (staffId: string) =>
    leaves.some(
      (l) =>
        l.staffId === staffId &&
        l.status === "approved" &&
        l.startDate <= todayYmd &&
        l.endDate >= todayYmd
    );
  const availableWorkloads = editorWorkloads.filter((e) => !isOnLeaveToday(e.staffId));
  const poolForAssign = availableWorkloads.length > 0 ? availableWorkloads : editorWorkloads;
  const sortedByAvailability = [...poolForAssign].sort(
    (a, b) => a.totalEditorDaysQueued - b.totalEditorDaysQueued || a.activeCount - b.activeCount
  );

  // 2. Unassigned Slot Recommendations
  const unassigned = activeBookings.filter((b) => !b.assignedTo);
  const unassignedRecommendations: UnassignedRecommendation[] = unassigned.map((b, idx) => {
    const pick =
      sortedByAvailability.length > 0
        ? sortedByAvailability[idx % sortedByAvailability.length]
        : null;
    const recName = pick?.name || "Keyur Rao";
    const recId = pick?.staffId || "s1";
    const recEmail = pick?.email || "Keyur@rse-edit.com";
    return {
      bookingId: b.id,
      code: b.code,
      coupleNames: b.coupleNames,
      studioOrClient: b.studioOrClient,
      slotDate: b.slotDate,
      deliveryDate: b.deliveryDate,
      recommendedStaffId: recId,
      recommendedStaffName: recName,
      recommendedStaffEmail: recEmail,
      reason: pick
        ? `${recName.split(" ")[0]} પાસે સૌથી ઓછો લોડ (${pick.activeCount} કામ) છે અને ${pick.nextFreeDate} થી ઉપલબ્ધ છે.`
        : "સંતુલિત વર્કલોડ મુજબ પસંદગી.",
    };
  });

  // 3. Open Capacity Next 14 Days (for Business Development)
  const openCapacityDays: OpenCapacityDay[] = [];
  const DAY_NAMES = ["રવિ", "સોમ", "મંગળ", "બુધ", "ગુરુ", "શુક્ર", "શનિ"];
  let openSlotsNext7Days = 0;

  for (let i = 0; i < 14; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() + i);
    const ymd = toYmd(d);
    const holidayOrSun = isNonWorkingDay(ymd, holidays);

    let occupied = 0;
    if (!holidayOrSun) {
      let hasSdeOnDay = false;
      for (const b of activeBookings) {
        if (!isBookingOccupyingCapacity(b, ymd)) continue;
        if (isSameDayEditBooking(b) && b.slotDate === ymd) {
          hasSdeOnDay = true;
          occupied = STUDIO_CONFIG.DAILY_MAX_SLOTS;
          break;
        }
        const bStart = new Date(`${b.slotDate}T00:00:00`);
        const dur = Math.max(1, Math.ceil((b.editorDays || 1) + (b.delayDays || 0)));
        const bEnd = new Date(bStart);
        bEnd.setDate(bStart.getDate() + dur - 1);
        const cur = new Date(`${ymd}T00:00:00`);
        if (cur >= bStart && cur <= bEnd) occupied += 1;
      }
      if (hasSdeOnDay) occupied = STUDIO_CONFIG.DAILY_MAX_SLOTS;
    }

    const freeSlots = holidayOrSun ? 0 : Math.max(0, STUDIO_CONFIG.DAILY_MAX_SLOTS - occupied);
    if (i < 7 && !holidayOrSun) openSlotsNext7Days += freeSlots;

    openCapacityDays.push({
      date: ymd,
      dayName: DAY_NAMES[d.getDay()],
      occupied,
      freeSlots,
      isHolidayOrSunday: holidayOrSun,
    });
  }

  // 4. Deadlines & Pending Collections
  const overdueCount = activeBookings.filter((b) => b.deliveryDate && b.deliveryDate < todayYmd).length;
  const dueSoonCount = activeBookings.filter(
    (b) => b.deliveryDate && b.deliveryDate >= todayYmd && b.deliveryDate <= twoDaysYmd
  ).length;

  const pendingCollections = clients
    .filter((c) => (c.totalPending || 0) > 0)
    .sort((a, b) => (b.totalPending || 0) - (a.totalPending || 0))
    .slice(0, 6)
    .map((c) => ({
      studioName: c.studioName,
      phone: c.phone,
      totalPending: c.totalPending || 0,
      region: c.region,
      slotsCount: c.totalBookings || 1,
    }));

  const totalPendingBalance = clients
    .filter((c) => c.region !== "foreign")
    .reduce((sum, c) => sum + (c.totalPending || 0), 0);

  // 5. Business Suggestions (Gujarati)
  const businessSuggestions: StudioAdvisorReport["businessSuggestions"] = [];

  if (unassigned.length > 0) {
    businessSuggestions.push({
      title: `${unassigned.length} સ્લોટ્સ હજી કોઈ એડિટરને સોંપાયા નથી`,
      detail: `નીચે આપેલા "✨ ઑટો-અસાઇન" બટનથી એડિટરને કામ સોંપો — જેથી કામ સમયસર શરૂ થાય અને એડિટરને ઈમેઈલ પણ પહોંચી જાય.`,
      priority: "high",
    });
  }
  if (overdueCount > 0 || dueSoonCount > 0) {
    businessSuggestions.push({
      title: `${overdueCount} ઓવરડ્યુ અને ${dueSoonCount} આગામી ૪૮ કલાકમાં ડિલિવરી`,
      detail: `આ પ્રોજેક્ટ્સને પ્રાથમિકતા આપી આજે જ Frame.io પ્રિવ્યૂ લિંક મોકલવાથી ક્લાયન્ટનો વિશ્વાસ વધશે.`,
      priority: "high",
    });
  }
  if (totalPendingBalance > 0) {
    businessSuggestions.push({
      title: `₹${totalPendingBalance.toLocaleString("en-IN")} બાકી ઉઘરાણી (Pending Cashflow)`,
      detail: `${pendingCollections.length} ક્લાયન્ટ્સ પાસેથી ૫૦% એડવાન્સ/ફાઇનલ બાકી છે. ક્લાયન્ટ લેજરમાંથી ૧-ક્લિક WhatsApp સ્ટેટમેન્ટ મોકલો.`,
      priority: "medium",
    });
  }
  if (openSlotsNext7Days >= 6) {
    businessSuggestions.push({
      title: `આગામી ૭ દિવસમાં ${openSlotsNext7Days} સ્લોટ્સ ખાલી છે (બિઝનેસ તક)`,
      detail: `નવા કામ લેવા માટે આ શ્રેષ્ઠ સમય છે! જૂના સ્ટુડિયોઝ (${clients.length} ક્લાયન્ટ્સ) ને બલ્ક રીલ્સ/હાઇલાઇટ ઓફર અથવા WhatsApp ફોલો-અપ મોકલો.`,
      priority: "growth",
    });
  }
  if (businessSuggestions.length === 0) {
    businessSuggestions.push({
      title: "સ્ટુડિયો પાઇપલાઇન સંપૂર્ણ સંતુલિત છે",
      detail: "બધા સ્લોટ્સ સમયસર ચાલી રહ્યા છે. આગામી મહિનાના પ્રી-બુકિંગ અને ફોરેન ક્લાયન્ટ 5-મિનિટ ફ્રી ડેમો પર ફોકસ કરી શકાય.",
      priority: "growth",
    });
  }

  let healthScore = 100;
  healthScore -= Math.min(25, overdueCount * 10);
  healthScore -= Math.min(20, unassigned.length * 4);
  healthScore -= Math.min(15, dueSoonCount * 3);

  // 6. SOP Progress & Editor Bottleneck Radar across active projects
  const staffMap = new Map(staff.map((s) => [s.id, s.name]));
  const sopProgressList: StudioAdvisorReport["sopProgressList"] = activeBookings.map((b) => {
    const sum = summarizeSopProgress(b);
    const stuck = sum.stuckSteps[0];
    return {
      bookingId: b.id,
      code: b.code,
      coupleNames: b.coupleNames,
      studioOrClient: b.studioOrClient,
      editorName: (b.assignedTo && staffMap.get(b.assignedTo)) || "અનઅસાઇન્ડ",
      templateLabel: sum.templateLabel,
      doneCount: sum.doneCount,
      totalCount: sum.totalCount,
      percent: sum.percent,
      currentStepTitle: stuck
        ? stuck.title
        : sum.activeStep?.title || "તમામ પાર્ટ પૂર્ણ",
      isStuck: sum.stuckSteps.length > 0,
      stuckNote: stuck?.note,
      deliveryDate: b.deliveryDate,
    };
  });

  const sopBottlenecks: StudioAdvisorReport["sopBottlenecks"] = sopProgressList
    .filter((p) => p.isStuck)
    .map((p) => ({
      bookingId: p.bookingId,
      code: p.code,
      coupleNames: p.coupleNames,
      editorName: p.editorName,
      stuckStepTitle: p.currentStepTitle,
      reason: p.stuckNote || "એડિટર દ્વારા અટકાવ નોંધાયો છે",
    }));

  if (sopBottlenecks.length > 0) {
    businessSuggestions.unshift({
      title: `⚠️ ${sopBottlenecks.length} પ્રોજેક્ટમાં એડિટર અટવાયા છે`,
      detail: sopBottlenecks
        .slice(0, 3)
        .map((x) => `${x.code} (${x.editorName}): ${x.stuckStepTitle}`)
        .join(" • "),
      priority: "high",
    });
    healthScore -= Math.min(15, sopBottlenecks.length * 5);
  }
  healthScore = Math.max(40, healthScore);

  const summaryHeadline = `સ્ટુડિયોમાં હાલ ${activeBookings.length} સક્રિય પ્રોજેક્ટ્સ છે (${unassigned.length} અન-અસાઇન્ડ${
    sopBottlenecks.length > 0 ? `, ${sopBottlenecks.length} અટકેલા` : ""
  }). આગામી ૭ દિવસમાં ${openSlotsNext7Days} નવા સ્લોટ્સ લેવાની ક્ષમતા ખાલી છે.`;

  return {
    generatedAt: new Date().toISOString(),
    summaryHeadline,
    healthScore,
    metrics: {
      totalActive: activeBookings.length,
      unassignedCount: unassigned.length,
      dueSoonCount,
      overdueCount,
      totalPendingBalance,
      openSlotsNext7Days,
    },
    editorWorkloads,
    unassignedRecommendations,
    openCapacityDays,
    pendingCollections,
    businessSuggestions,
    sopProgressList,
    sopBottlenecks,
  };
}

export function answerStudioQuestion(
  question: string,
  report: StudioAdvisorReport
): string {
  const q = (question || "").toLowerCase();

  if (
    q.includes("અટક") ||
    q.includes("પાર્ટ") ||
    q.includes("sop") ||
    q.includes("intro") ||
    q.includes("ઇન્ટ્રો") ||
    q.includes("પ્રોગ્રેસ") ||
    q.includes("ક્યાં") ||
    q.includes("stuck")
  ) {
    const stuckLines = report.sopBottlenecks.map(
      (b) => `• ⚠️ **${b.code} (${b.coupleNames})** [${b.editorName}]: **${b.stuckStepTitle}** — ${b.reason}`
    );
    const progLines = report.sopProgressList
      .slice(0, 6)
      .map(
        (p) =>
          `• **${p.code} (${p.coupleNames})** [${p.editorName}]: **${p.doneCount}/${p.totalCount} (${p.percent}%)** — હાલ: ${p.currentStepTitle}`
      );
    return `🧩 **SOP પાર્ટ પ્રોગ્રેસ & અટકાવ રિપોર્ટ:**\n${
      stuckLines.length > 0
        ? `**🚨 અટકેલા કામ:**\n${stuckLines.join("\n")}\n\n`
        : "✅ હાલ કોઈ પ્રોજેક્ટ અટકેલો નથી.\n\n"
    }**હાલના પ્રોજેક્ટ પાર્ટ્સ:**\n${progLines.join("\n")}`;
  }

  if (q.includes("ફ્રી") || q.includes("free") || q.includes("ક્યારે") || q.includes("કોને") || q.includes("editor") || q.includes("એડિટર")) {
    const lines = report.editorWorkloads.map(
      (e) =>
        `• **${e.name}** (${e.activeCount} કામ, ~${e.totalEditorDaysQueued} દિવસ): ફ્રી તારીખ **${e.nextFreeDate}** — ${e.recommendation}`
    );
    const nextUnassigned = report.unassignedRecommendations[0];
    const extra = nextUnassigned
      ? `\n\n🎯 સજેશન: અન-અસાઇન્ડ **${nextUnassigned.code} (${nextUnassigned.coupleNames})** હાલ **${nextUnassigned.recommendedStaffName}** ને આપી શકાય.`
      : "";
    return `📊 **એડિટર વર્કલોડ અને આગામી ફ્રી તારીખ:**\n${lines.join("\n")}${extra}`;
  }

  if (q.includes("નવું") || q.includes("કામ લે") || q.includes("slot") || q.includes("સ્લોટ") || q.includes("જગ્યા") || q.includes("capacity")) {
    const openDays = report.openCapacityDays.filter((d) => !d.isHolidayOrSunday && d.freeSlots > 0).slice(0, 6);
    const list = openDays.map((d) => `• **${d.date} (${d.dayName})**: ${d.freeSlots}/3 સ્લોટ્સ ખાલી`).join("\n");
    return `📅 **આગામી ખાલી સ્લોટ્સ (નવું કામ લેવા માટે):**\n${list || "આગામી અઠવાડિયું ફુલ છે."}\n\nઆગામી ૭ દિવસમાં કુલ **${report.metrics.openSlotsNext7Days}** સ્લોટ્સ ખાલી છે.`;
  }

  if (q.includes("પૈસા") || q.includes("બાકી") || q.includes("બિઝનેસ") || q.includes("business") || q.includes("payment") || q.includes("grow")) {
    const topClients = report.pendingCollections
      .slice(0, 4)
      .map((c) => `• **${c.studioName}**: ${c.region === "foreign" ? "$" : "₹"}${c.totalPending.toLocaleString("en-IN")} બાકી (${c.slotsCount} સ્લોટ્સ)`)
      .join("\n");
    const tips = report.businessSuggestions.map((s) => `• **${s.title}**: ${s.detail}`).join("\n");
    return `🚀 **બિઝનેસ ગ્રોથ અને પેમેન્ટ સલાહ:**\n${tips}\n\n💰 **મુખ્ય બાકી ઉઘરાણી:**\n${topClients || "કોઈ પેમેન્ટ બાકી નથી."}`;
  }

  return `${report.summaryHeadline}\n\n**ટોચના પગલાં:**\n${report.businessSuggestions
    .map((s) => `• **${s.title}**: ${s.detail}`)
    .join("\n")}`;
}
