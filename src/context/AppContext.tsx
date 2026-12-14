"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import { usePathname } from "next/navigation";
import {
  Booking,
  Client,
  BookingStatus,
  StaffMember,
  AttendanceRecord,
  LeaveRequest,
  Invoice,
  StudioActivityLog,
  ActivityEventType,
} from "@/types";
import {
  STAFF as SEED_STAFF,
  SEED_BOOKINGS,
  SEED_CLIENTS,
  SEED_ATTENDANCE,
  SEED_LEAVES,
} from "@/data/seed";
import {
  ALL_SERVICES,
  ServiceDefinition,
  STUDIO_CONFIG,
  DEFAULT_HOLIDAYS,
  StudioHoliday,
  isSameDayEditBooking,
  isSameDayEditServiceId,
} from "@/data/servicesData";
import { generateBookingCode } from "@/lib/bookingCode";
import { reconcileClientsFromBookings } from "@/lib/clientSync";
import { mergeAnnualFestivals } from "@/lib/annualFestivals";
import { buildClientStatusWhatsAppMessage } from "@/lib/clientMessages";
import {
  getIstTodayString,
  isBookingOccupyingCapacity,
  validateBookingSlotRange,
} from "@/lib/slotCapacity";

interface AppState {
  // Auth
  hydrated: boolean;
  currentUser: StaffMember | null;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;

  // Staff Management
  staff: StaffMember[];
  addStaff: (member: Omit<StaffMember, "id">) => StaffMember;
  updateStaff: (id: string, updates: Partial<StaffMember>) => void;
  deleteStaff: (id: string) => void;

  // Attendance
  attendance: AttendanceRecord[];
  punchIn: (device?: "mac" | "iphone" | "workstation") => void;
  punchOut: () => void;
  todayRecord: AttendanceRecord | undefined;

  // Leave Management (રજા અરજી)
  leaveRequests: LeaveRequest[];
  submitLeaveRequest: (
    req: Omit<LeaveRequest, "id" | "createdAt" | "status" | "staffName">
  ) => LeaveRequest;
  updateLeaveStatus: (
    id: string,
    status: "approved" | "rejected",
    adminComment?: string
  ) => void;

  // Live Website Cloud Sync
  syncLiveBookings: () => Promise<{ success: boolean; count: number; error?: string }>;
  isSyncing: boolean;
  lastSyncedAt: Date | null;

  // Bookings Pipeline
  bookings: Booking[];
  publicActiveEditsCount: number;
  availabilityLoaded: boolean;
  addBooking: (b: Omit<Booking, "id" | "code" | "createdAt">) => Booking;
  addBookingSynced: (b: Omit<Booking, "id" | "code" | "createdAt">) => Promise<Booking>;
  updateBooking: (b: Booking) => void;
  deleteBooking: (id: string) => void;
  updateBookingStatus: (id: string, status: BookingStatus) => void;
  assignBooking: (id: string, staffId: string) => void;
  recordBookingPayment: (
    bookingId: string,
    amountPaidNow: number,
    paymentType: "advance" | "final" | "partial",
    mode?: string,
    note?: string
  ) => void;
  updateFrameIo: (id: string, frameIoLink: string) => void;
  rescheduleBooking: (id: string, newSlotDate: string, reason: string) => Booking;
  sendFootageReminder: (id: string, channel: "whatsapp" | "email") => string;

  // Clients Directory
  clients: Client[];
  findClientByPhone: (phone: string) => Client | undefined;
  updateClientWhatsAppGroup: (clientId: string, groupUrl: string) => void;

  // Permanent Invoices Archive (વર્ષો સુધી સુરક્ષિત બિલ હિસાબ)
  invoices: Invoice[];
  addInvoice: (inv: Omit<Invoice, "id" | "createdAt">) => Promise<Invoice>;
  updateInvoice: (inv: Invoice) => Promise<void>;
  deleteInvoice: (id: string) => Promise<void>;

  // Activity Audit Log & Notifications
  activities: StudioActivityLog[];
  logActivity: (params: {
    type: ActivityEventType;
    bookingId?: string;
    bookingCode?: string;
    clientName?: string;
    studioName?: string;
    targetStaffId?: string;
    targetStaffName?: string;
    title: string;
    detail?: string;
    actorName?: string;
    actorId?: string;
  }) => void;

  // Services & Capacity
  services: ServiceDefinition[];
  updateServicePrice: (serviceId: string, newPriceINR: number) => void;
  addServiceItem: (item: ServiceDefinition) => void;
  updateServiceItem: (serviceId: string, patch: Partial<ServiceDefinition>) => void;
  deleteServiceItem: (serviceId: string) => void;
  holidays: StudioHoliday[];
  addHoliday: (holiday: StudioHoliday) => void;
  removeHoliday: (date: string) => void;

  // Calculation & Slot Logic
  calculateDeliveryDate: (
    serviceId: string,
    slotDateStr: string,
    deliveryMethod: "courier" | "online",
    customDays?: number
  ) => string;
  getSlotAvailability: (dateStr: string) => {
    isAvailable: boolean;
    reason?: string;
    occupiedCount: number;
    maxSlots: number;
  };
  findNextAvailableSlot: (fromSlotDateStr: string, editorDays: number) => string;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const isOsRoute = pathname.startsWith("/os");

  // Authentication & Staff (Strict Login Required - Zero credentials shipped in client bundle)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const currentUser = useMemo(
    () => staff.find((s) => s.id === currentUserId && s.isActive) || null,
    [staff, currentUserId]
  );
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(SEED_ATTENDANCE);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>(SEED_LEAVES);

  // Bookings & Clients (kept empty on client until verified login on /os)
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [publicOccupiedByDate, setPublicOccupiedByDate] = useState<Record<string, number>>({});
  const [publicExclusiveSdeDates, setPublicExclusiveSdeDates] = useState<Record<string, boolean>>({});
  const [publicActiveEditsCount, setPublicActiveEditsCount] = useState<number>(0);
  const [availabilityLoaded, setAvailabilityLoaded] = useState<boolean>(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [activities, setActivities] = useState<StudioActivityLog[]>([]);
  const [services, setServices] = useState<ServiceDefinition[]>(ALL_SERVICES);
  const [holidays, setHolidays] = useState<StudioHoliday[]>(() =>
    mergeAnnualFestivals(DEFAULT_HOLIDAYS)
  );
  const [hydrated, setHydrated] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  // Hydrate & sync: Public routes poll PII-free /api/availability only; /os polls full Studio APIs
  useEffect(() => {
    if (!isOsRoute) {
      setHydrated(true);
      const fetchPublicAvailability = async () => {
        try {
          const res = await fetch("/api/availability", { cache: "no-store" });
          if (res.ok) {
            const data = await res.json();
            if (data?.occupiedByDate && typeof data.occupiedByDate === "object") {
              setPublicOccupiedByDate(data.occupiedByDate);
            }
            if (data?.exclusiveSdeDates && typeof data.exclusiveSdeDates === "object") {
              setPublicExclusiveSdeDates(data.exclusiveSdeDates);
            }
            if (typeof data?.activeEditsCount === "number") {
              setPublicActiveEditsCount(data.activeEditsCount);
            }
            if (Array.isArray(data?.holidays) && data.holidays.length > 0) {
              setHolidays(data.holidays);
            }
            if (Array.isArray(data?.servicesCatalog) && data.servicesCatalog.length > 0) {
              setServices(data.servicesCatalog);
            }
            setAvailabilityLoaded(true);
          }
        } catch (_) {}
      };

      fetchPublicAvailability();
      const interval = setInterval(() => {
        if (typeof document === "undefined" || document.visibilityState === "visible") {
          fetchPublicAvailability();
        }
      }, 30000);
      const handleFocus = () => fetchPublicAvailability();
      window.addEventListener("focus", handleFocus);
      return () => {
        clearInterval(interval);
        window.removeEventListener("focus", handleFocus);
      };
    }

    // Verify signed HttpOnly cookie via /api/auth/me (plus sleep/overnight idle lock)
    const restoreSession = async () => {
      try {
        localStorage.removeItem("rse_user_id");
        localStorage.removeItem("rse_user");

        const todayIst = getIstTodayString();
        const loginDay = localStorage.getItem("rse_login_date_ist");
        const lastActiveTs = Number(localStorage.getItem("rse_last_active_ts") || "0");
        const isIdleExpired = lastActiveTs > 0 && Date.now() - lastActiveTs > 4 * 3600 * 1000;
        const isOvernightChanged = Boolean(loginDay && loginDay !== todayIst);

        if (isIdleExpired || isOvernightChanged) {
          sessionStorage.removeItem("rse_session_user_id");
          localStorage.removeItem("rse_last_active_ts");
          localStorage.removeItem("rse_login_date_ist");
          await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
          setCurrentUserId(null);
          setHydrated(true);
          return;
        }

        const meRes = await fetch("/api/auth/me", { cache: "no-store" });
        if (meRes.ok) {
          const meData = await meRes.json();
          if (meData?.authenticated && meData?.user?.id) {
            const u: StaffMember = meData.user;
            setStaff((prev) =>
              prev.some((s) => s.id === u.id)
                ? prev.map((s) => (s.id === u.id ? u : s))
                : [u, ...prev]
            );
            setCurrentUserId(u.id);
            localStorage.setItem("rse_last_active_ts", String(Date.now()));
            if (!loginDay) localStorage.setItem("rse_login_date_ist", todayIst);
          } else {
            setCurrentUserId(null);
          }
        } else {
          setCurrentUserId(null);
        }

        const s = localStorage.getItem("rse_services_v2");
        if (s) setServices(JSON.parse(s));
        const h = localStorage.getItem("rse_holidays_v2");
        if (h) setHolidays(mergeAnnualFestivals(JSON.parse(h)));
      } catch (_) {}
      setHydrated(true);
    };

    restoreSession();
  }, [isOsRoute]);

  // Initial & continuous parallel sync ONLY after verified login on /os (Zero PII pre-login)
  useEffect(() => {
    if (!isOsRoute || !currentUserId) return;

    const checkSessionActivity = async () => {
      const todayIst = getIstTodayString();
      const loginDay = localStorage.getItem("rse_login_date_ist");
      const lastTs = Number(localStorage.getItem("rse_last_active_ts") || "0");
      if ((loginDay && loginDay !== todayIst) || (lastTs > 0 && Date.now() - lastTs > 4 * 3600 * 1000)) {
        sessionStorage.removeItem("rse_session_user_id");
        localStorage.removeItem("rse_last_active_ts");
        localStorage.removeItem("rse_login_date_ist");
        await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
        setCurrentUserId(null);
        return false;
      }
      return true;
    };

    const touchActivity = () => {
      try {
        localStorage.setItem("rse_last_active_ts", String(Date.now()));
        if (!localStorage.getItem("rse_login_date_ist")) {
          localStorage.setItem("rse_login_date_ist", getIstTodayString());
        }
      } catch {}
    };

    const fetchStudioData = async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (!(await checkSessionActivity())) return;

      const [bRes, invRes, stRes, clRes, attRes, lvRes, setRes, actRes] = await Promise.all([
        fetch("/api/bookings", { cache: "no-store" }).catch(() => null),
        fetch("/api/invoices", { cache: "no-store" }).catch(() => null),
        fetch("/api/staff", { cache: "no-store" }).catch(() => null),
        fetch("/api/clients", { cache: "no-store" }).catch(() => null),
        fetch("/api/attendance", { cache: "no-store" }).catch(() => null),
        fetch("/api/leaves", { cache: "no-store" }).catch(() => null),
        fetch("/api/studio-settings", { cache: "no-store" }).catch(() => null),
        fetch("/api/activities", { cache: "no-store" }).catch(() => null),
      ]);

      try {
        if (bRes?.ok) {
          const data = await bRes.json();
          if (Array.isArray(data?.bookings)) {
            setBookings(data.bookings);
            setLastSyncedAt(new Date());
          }
        }
        if (invRes?.ok) {
          const data = await invRes.json();
          if (Array.isArray(data?.invoices)) setInvoices(data.invoices);
        }
        if (stRes?.ok) {
          const data = await stRes.json();
          if (Array.isArray(data?.staff) && data.staff.length > 0) setStaff(data.staff);
        }
        if (clRes?.ok) {
          const data = await clRes.json();
          if (Array.isArray(data?.clients)) setClients(data.clients);
        }
        if (attRes?.ok) {
          const data = await attRes.json();
          if (Array.isArray(data?.attendance)) setAttendance(data.attendance);
        }
        if (lvRes?.ok) {
          const data = await lvRes.json();
          if (Array.isArray(data?.leaves)) setLeaveRequests(data.leaves);
        }
        if (setRes?.ok) {
          const data = await setRes.json();
          const st = data?.settings;
          const catalogFromDb: ServiceDefinition[] =
            Array.isArray(st?.servicesCatalog) && st.servicesCatalog.length > 0
              ? st.servicesCatalog
              : [];
          const dbIds = new Set(catalogFromDb.map((s) => s.id));
          const baseList: ServiceDefinition[] =
            catalogFromDb.length > 0
              ? [...catalogFromDb, ...ALL_SERVICES.filter((def) => !dbIds.has(def.id))]
              : ALL_SERVICES;
          if (st?.servicePrices && typeof st.servicePrices === "object") {
            setServices(
              baseList.map((srv) =>
                typeof st.servicePrices[srv.id] === "number"
                  ? { ...srv, basePriceINR: st.servicePrices[srv.id] }
                  : srv
              )
            );
          } else {
            setServices(baseList);
          }
          if (Array.isArray(st?.holidays)) {
            setHolidays(st.holidays);
          }
        }
        if (actRes?.ok) {
          const data = await actRes.json();
          if (Array.isArray(data?.activities)) setActivities(data.activities);
        }
      } catch (_) {}
    };

    fetchStudioData();

    const checkDigest = () => {
      fetch("/api/digest/daily", { cache: "no-store" }).catch(() => {});
    };
    const digestTimer = setTimeout(checkDigest, 5000);
    const digestInterval = setInterval(checkDigest, 60000);
    const interval = setInterval(fetchStudioData, 15000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchStudioData();
      }
    };
    window.addEventListener("focus", fetchStudioData);
    window.addEventListener("pointerdown", touchActivity);
    window.addEventListener("keydown", touchActivity);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      clearTimeout(digestTimer);
      clearInterval(digestInterval);
      clearInterval(interval);
      window.removeEventListener("focus", fetchStudioData);
      window.removeEventListener("pointerdown", touchActivity);
      window.removeEventListener("keydown", touchActivity);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isOsRoute, currentUserId]);

  // Persist locally as fallback cache (OS route only when logged in; never store passwords)
  useEffect(() => {
    if (!hydrated || !isOsRoute || !currentUserId) return;
    try {
      sessionStorage.setItem("rse_session_user_id", currentUserId);
      localStorage.removeItem("rse_user_id");

      localStorage.setItem(
        "rse_staff_v2",
        JSON.stringify(staff.map((m) => ({ ...m, password: "" })))
      );
      localStorage.setItem("rse_attendance_v2", JSON.stringify(attendance));
      localStorage.setItem("rse_leaves_v2", JSON.stringify(leaveRequests));
      localStorage.setItem("rse_bookings_v3", JSON.stringify(bookings));
      localStorage.setItem("rse_clients_v2", JSON.stringify(clients));
      localStorage.setItem("rse_invoices_v2", JSON.stringify(invoices));
      localStorage.setItem("rse_services_v2", JSON.stringify(services));
      localStorage.setItem("rse_holidays_v2", JSON.stringify(holidays));
    } catch (_) {}
  }, [currentUserId, staff, attendance, leaveRequests, bookings, clients, invoices, services, holidays, hydrated, isOsRoute]);

  // Auth Functions — verifies strictly via /api/auth/login (signed HttpOnly cookie)
  const login = useCallback(
    async (email: string, pass: string): Promise<{ success: boolean; error?: string }> => {
      const cleanEmail = email.trim().toLowerCase();
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: cleanEmail, password: pass }),
        });
        const data = await res.json();
        if (res.ok && data?.success && data?.user) {
          const loggedInUser: StaffMember = data.user;
          setStaff((prev) => {
            const exists = prev.some((s) => s.id === loggedInUser.id);
            return exists
              ? prev.map((s) => (s.id === loggedInUser.id ? loggedInUser : s))
              : [...prev, loggedInUser];
          });
          setCurrentUserId(loggedInUser.id);
          try {
            localStorage.setItem("rse_last_active_ts", String(Date.now()));
            localStorage.setItem("rse_login_date_ist", getIstTodayString());
          } catch {}
          return { success: true };
        }
        return { success: false, error: data?.error || "ઈમેઈલ અથવા પાસવર્ડ ખોટો છે." };
      } catch {
        return { success: false, error: "સર્વર સાથે કનેક્ટ થઈ શકાયું નથી. ફરી પ્રયાસ કરો." };
      }
    },
    []
  );

  const logout = useCallback(() => {
    setCurrentUserId(null);
    setBookings([]);
    setClients([]);
    setInvoices([]);
    setActivities([]);
    try {
      sessionStorage.removeItem("rse_session_user_id");
      localStorage.removeItem("rse_last_active_ts");
      localStorage.removeItem("rse_login_date_ist");
      localStorage.removeItem("rse_bookings_v3");
      localStorage.removeItem("rse_clients_v2");
      localStorage.removeItem("rse_invoices_v2");
      localStorage.removeItem("rse_staff_v2");
      fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    } catch {}
  }, []);

  // Staff Management
  const addStaff = useCallback((memberData: Omit<StaffMember, "id">): StaffMember => {
    const newStaff: StaffMember = {
      ...memberData,
      id: `s_${Date.now()}`,
    };
    setStaff((prev) => [...prev, newStaff]);
    if (typeof window !== "undefined") {
      fetch("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newStaff),
      }).catch(() => {});
    }
    return newStaff;
  }, []);

  const updateStaff = useCallback((id: string, updates: Partial<StaffMember>) => {
    setStaff((prev) => {
      const updated = prev.map((s) => (s.id === id ? { ...s, ...updates } : s));
      const target = updated.find((s) => s.id === id);
      if (target && typeof window !== "undefined") {
        fetch("/api/staff", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(target),
        }).catch(() => {});
      }
      return updated;
    });
  }, []);

  const deleteStaff = useCallback((id: string) => {
    if (id === "s1") return;
    setStaff((prev) => prev.filter((s) => s.id !== id));
    if (typeof window !== "undefined") {
      fetch(`/api/staff?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      }).catch(() => {});
    }
  }, []);

  // Attendance (IST standardized + supports midnight Punch Out)
  const punchIn = useCallback(
    (device: "mac" | "iphone" | "workstation" = "workstation") => {
      if (!currentUser) return;
      const today = getIstTodayString();
      const existing = attendance.find(
        (a) => a.staffId === currentUser.id && (a.date === today || !a.punchOut)
      );
      if (existing) return;

      const record: AttendanceRecord = {
        id: `att_${Date.now()}`,
        staffId: currentUser.id,
        date: today,
        punchIn: new Date().toISOString(),
        device,
      };
      setAttendance((prev) => [record, ...prev]);
      if (typeof window !== "undefined") {
        fetch("/api/attendance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(record),
        }).catch(() => {});
      }
    },
    [currentUser, attendance]
  );

  const punchOut = useCallback(() => {
    if (!currentUser) return;
    setAttendance((prev) => {
      const openIdx = prev.findIndex((a) => a.staffId === currentUser.id && !a.punchOut);
      if (openIdx < 0) return prev;
      const updated = { ...prev[openIdx], punchOut: new Date().toISOString() };
      if (typeof window !== "undefined") {
        fetch("/api/attendance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updated),
        }).catch(() => {});
      }
      return prev.map((a, i) => (i === openIdx ? updated : a));
    });
  }, [currentUser]);

  const todayRecord = currentUser
    ? attendance.find((a) => a.staffId === currentUser.id && !a.punchOut) ||
      attendance.find((a) => a.staffId === currentUser.id && a.date === getIstTodayString())
    : undefined;

  // Leave Management
  const submitLeaveRequest = useCallback(
    (req: Omit<LeaveRequest, "id" | "createdAt" | "status" | "staffName">): LeaveRequest => {
      const staffMember = staff.find((s) => s.id === req.staffId);
      const newLeave: LeaveRequest = {
        ...req,
        id: `lv_${Date.now()}`,
        staffName: staffMember?.name || "Staff Member",
        status: "pending",
        createdAt: new Date().toISOString(),
      };
      setLeaveRequests((prev) => [newLeave, ...prev]);
      if (typeof window !== "undefined") {
        fetch("/api/leaves", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(newLeave),
        }).catch(() => {});
      }
      return newLeave;
    },
    [staff]
  );

  const updateLeaveStatus = useCallback(
    (id: string, status: "approved" | "rejected", adminComment?: string) => {
      setLeaveRequests((prev) =>
        prev.map((l) => {
          if (l.id !== id) return l;
          const updated = { ...l, status, adminComment, reviewedAt: new Date().toISOString() };
          if (typeof window !== "undefined") {
            fetch("/api/leaves", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(updated),
            }).catch(() => {});
          }
          return updated;
        })
      );
    },
    []
  );

  // Check Slot Availability (With Current Week Lock, Preview Release, and Delay Cascade)
  const getSlotAvailability = useCallback(
    (dateStr: string): { isAvailable: boolean; reason?: string; occupiedCount: number; maxSlots: number } => {
      const targetDate = new Date(`${dateStr}T00:00:00`);
      const now = new Date();
      now.setHours(0, 0, 0, 0);

      // 1. Current Week Lock (No same-day & No current week bookings)
      const dayOfWeek = now.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
      const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
      const currentWeekSunday = new Date(now);
      currentWeekSunday.setDate(now.getDate() + daysUntilSunday);
      currentWeekSunday.setHours(23, 59, 59, 999);

      // Minimum notice buffer
      const minNoticeDate = new Date(now);
      minNoticeDate.setDate(now.getDate() + STUDIO_CONFIG.MIN_LEAD_DAYS);
      minNoticeDate.setHours(23, 59, 59, 999);

      const cutoffDate = new Date(
        Math.max(currentWeekSunday.getTime(), minNoticeDate.getTime())
      );

      if (targetDate <= now) {
        return {
          isAvailable: false,
          reason: "Past date (cannot select historical dates)",
          occupiedCount: STUDIO_CONFIG.DAILY_MAX_SLOTS,
          maxSlots: STUDIO_CONFIG.DAILY_MAX_SLOTS,
        };
      }

      if (targetDate <= cutoffDate) {
        const isCurrentWeek = targetDate <= currentWeekSunday;
        return {
          isAvailable: false,
          reason: isCurrentWeek
            ? "Current Week Closed (Advance bookings open next week onwards)"
            : `Minimum ${STUDIO_CONFIG.MIN_LEAD_DAYS} days advance booking notice required`,
          occupiedCount: STUDIO_CONFIG.DAILY_MAX_SLOTS,
          maxSlots: STUDIO_CONFIG.DAILY_MAX_SLOTS,
        };
      }

      // 2. Sunday check
      if (targetDate.getDay() === 0) {
        return {
          isAvailable: false,
          reason: "Sunday (Studio Closed)",
          occupiedCount: STUDIO_CONFIG.DAILY_MAX_SLOTS,
          maxSlots: STUDIO_CONFIG.DAILY_MAX_SLOTS,
        };
      }

      // 3. Holiday check
      const holidayMatch = holidays.find((h) => h.date === dateStr);
      if (holidayMatch) {
        return {
          isAvailable: false,
          reason: `Public Holiday: ${holidayMatch.name}`,
          occupiedCount: STUDIO_CONFIG.DAILY_MAX_SLOTS,
          maxSlots: STUDIO_CONFIG.DAILY_MAX_SLOTS,
        };
      }

      // 4. Daily Capacity check with Same Day Edit exclusivity & Data-Waiting release
      let activeOccupied = 0;
      let hasExclusiveSde = false;
      const todayIst = getIstTodayString();
      if (!isOsRoute) {
        activeOccupied = publicOccupiedByDate[dateStr] || 0;
        hasExclusiveSde = Boolean(publicExclusiveSdeDates[dateStr]);
      } else {
        for (const b of bookings) {
          if (!isBookingOccupyingCapacity(b, todayIst)) continue;

          if (isSameDayEditBooking(b) && b.slotDate === dateStr) {
            hasExclusiveSde = true;
            activeOccupied = STUDIO_CONFIG.DAILY_MAX_SLOTS;
            break;
          }

          const bStart = new Date(`${b.slotDate}T00:00:00`);
          const durationDays = Math.max(
            1,
            Math.ceil((b.editorDays || 1) + (b.delayDays || 0))
          );
          const bEnd = new Date(bStart);
          bEnd.setDate(bStart.getDate() + durationDays - 1);

          if (targetDate >= bStart && targetDate <= bEnd) {
            activeOccupied += 1;
          }
        }
      }

      if (hasExclusiveSde) {
        return {
          isAvailable: false,
          reason: "Same Day Edit બુક છે — આ દિવસે અન્ય કોઈ કામ લેવાશે નહીં",
          occupiedCount: STUDIO_CONFIG.DAILY_MAX_SLOTS,
          maxSlots: STUDIO_CONFIG.DAILY_MAX_SLOTS,
        };
      }

      if (activeOccupied >= STUDIO_CONFIG.DAILY_MAX_SLOTS) {
        return {
          isAvailable: false,
          reason: `Daily Capacity Full (Sold Out)`,
          occupiedCount: activeOccupied,
          maxSlots: STUDIO_CONFIG.DAILY_MAX_SLOTS,
        };
      }

      return {
        isAvailable: true,
        occupiedCount: activeOccupied,
        maxSlots: STUDIO_CONFIG.DAILY_MAX_SLOTS,
      };
    },
    [bookings, holidays, isOsRoute, publicOccupiedByDate, publicExclusiveSdeDates]
  );

  // Helper: format Date as local YYYY-MM-DD (avoids UTC off-by-one shift in IST)
  const formatLocalYmd = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  // Calculate Delivery Date with Sundays, Holidays, and Online buffer
  const calculateDeliveryDate = useCallback(
    (
      serviceId: string,
      slotDateStr: string,
      deliveryMethod: "courier" | "online",
      customDays?: number
    ): string => {
      const svc = services.find((s) => s.id === serviceId);
      const standardDays =
        customDays !== undefined && customDays >= 0
          ? customDays
          : svc
          ? svc.clientDays
          : 5;

      // Same Day Edit (0 clientDays) delivers on the exact event/slot date without online buffer
      if (isSameDayEditServiceId(serviceId) || standardDays === 0) {
        return slotDateStr;
      }

      const cursor = new Date(`${slotDateStr}T00:00:00`);
      let countedDays = 0;

      while (countedDays < standardDays) {
        cursor.setDate(cursor.getDate() + 1);
        const ymd = formatLocalYmd(cursor);
        const isSunday = cursor.getDay() === 0;
        const isHoliday = holidays.some((h) => h.date === ymd);

        if (!isSunday && !isHoliday) {
          countedDays += 1;
        }
      }

      if (deliveryMethod === "online") {
        let bufferAdded = 0;
        while (bufferAdded < 1) {
          cursor.setDate(cursor.getDate() + 1);
          const ymd = formatLocalYmd(cursor);
          const isSunday = cursor.getDay() === 0;
          const isHoliday = holidays.some((h) => h.date === ymd);
          if (!isSunday && !isHoliday) {
            bufferAdded += 1;
          }
        }
      }

      return formatLocalYmd(cursor);
    },
    [services, holidays]
  );

  // Find Next Available Slot (Checks entire editorDays range + SDE exclusivity)
  const findNextAvailableSlot = useCallback(
    (fromSlotDateStr: string, editorDays: number): string => {
      const cursor = new Date(`${fromSlotDateStr}T00:00:00`);
      cursor.setDate(cursor.getDate() + 1);
      const isSde = editorDays === 0;

      for (let i = 0; i < 60; i++) {
        const ymd = formatLocalYmd(cursor);
        const avail = getSlotAvailability(ymd);
        if (avail.isAvailable) {
          if (!isOsRoute) return ymd;
          const rangeCheck = validateBookingSlotRange({
            slotDate: ymd,
            editorDays: isSde ? 1 : editorDays,
            isSdeRequest: isSde,
            bookings,
            holidays,
          });
          if (rangeCheck.available) return ymd;
        }
        cursor.setDate(cursor.getDate() + 1);
      }
      return formatLocalYmd(cursor);
    },
    [getSlotAvailability, isOsRoute, bookings, holidays]
  );

  // Lookup client by phone (normalizes leading 0 / country codes to last 8-10 digits)
  const findClientByPhone = useCallback(
    (phone: string): Client | undefined => {
      const cleanPhone = phone.replace(/\D/g, "").replace(/^0+/, "");
      if (cleanPhone.length < 8) return undefined;
      const tail = cleanPhone.slice(-10);
      return clients.find((c) => {
        const cClean = c.phone.replace(/\D/g, "").replace(/^0+/, "");
        return cClean.includes(tail) || tail.includes(cClean.slice(-10));
      });
    },
    [clients]
  );

  // Sync client profile locally and persist to MongoDB via /api/clients
  const syncClientDirectory = (booking: Booking, nextBookings: Booking[]) => {
    setClients((prev) => {
      const reconciled = reconcileClientsFromBookings(nextBookings, prev);
      const changed = reconciled.find((c) => {
        const phoneKey = (booking.phone || "").replace(/\D/g, "").slice(-10);
        const cKey = (c.phone || "").replace(/\D/g, "").slice(-10);
        return (phoneKey && cKey === phoneKey) || c.studioName === booking.studioOrClient;
      });
      if (changed && typeof window !== "undefined") {
        fetch("/api/clients", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(changed),
        }).catch(() => {});
      }
      return reconciled;
    });
  };

  const logActivity = useCallback(
    (params: {
      type: ActivityEventType;
      bookingId?: string;
      bookingCode?: string;
      clientName?: string;
      studioName?: string;
      targetStaffId?: string;
      targetStaffName?: string;
      title: string;
      detail?: string;
      actorName?: string;
      actorId?: string;
    }) => {
      const entry: StudioActivityLog = {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: params.type,
        bookingId: params.bookingId,
        bookingCode: params.bookingCode,
        clientName: params.clientName,
        studioName: params.studioName,
        actorId: params.actorId ?? currentUser?.id,
        actorName: params.actorName || currentUser?.name || "System",
        targetStaffId: params.targetStaffId,
        targetStaffName: params.targetStaffName,
        title: params.title,
        detail: params.detail,
        createdAt: new Date().toISOString(),
      };
      setActivities((prev) => [entry, ...prev].slice(0, 300));
      if (typeof window !== "undefined") {
        fetch("/api/activities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(entry),
        }).catch(() => {});
      }
    },
    [currentUser]
  );

  // Synced Add Booking (awaits server persistence + returns authoritative server bookingCode)
  const addBookingSynced = useCallback(
    async (data: Omit<Booking, "id" | "code" | "createdAt">): Promise<Booking> => {
      const candidate: Booking = {
        ...data,
        id: `b_${Date.now()}`,
        code: generateBookingCode(data.slotDate, bookings),
        createdAt: new Date().toISOString(),
      };

      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(candidate),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.booking) {
        throw new Error(payload?.error || "Could not reserve slot on server. Please try again.");
      }

      const savedBooking: Booking = payload.booking;
      setBookings((prev) => [savedBooking, ...prev]);

      // Update local public occupancy immediately
      if (savedBooking.slotDate) {
        setPublicOccupiedByDate((prev) => {
          const next = { ...prev };
          const start = new Date(`${savedBooking.slotDate}T00:00:00`);
          const dur = Math.max(1, Math.ceil(savedBooking.editorDays || 1));
          for (let i = 0; i < dur; i++) {
            const c = new Date(start);
            c.setDate(start.getDate() + i);
            const ymd = formatLocalYmd(c);
            next[ymd] = (next[ymd] || 0) + 1;
          }
          return next;
        });
      }

      return savedBooking;
    },
    [bookings]
  );

  // Add Booking (Sync wrapper + authoritative code reconcile + advance->awaiting_footage)
  const addBooking = useCallback(
    (data: Omit<Booking, "id" | "code" | "createdAt">): Booking => {
      const code = generateBookingCode(data.slotDate, bookings);
      const autoStatus: BookingStatus =
        data.pricing?.advancePaid && (!data.status || data.status === "new_deposit_pending")
          ? "awaiting_footage"
          : data.status || (data.pricing?.advancePaid ? "awaiting_footage" : "new_deposit_pending");
      const newBooking: Booking = {
        ...data,
        status: autoStatus,
        id: `b_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        code,
        createdAt: new Date().toISOString(),
      };

      const nextBookings = [newBooking, ...bookings];
      setBookings(nextBookings);
      syncClientDirectory(newBooking, nextBookings);

      if (typeof window !== "undefined") {
        fetch("/api/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(newBooking),
        })
          .then(async (res) => {
            if (!res.ok) return;
            const payload = await res.json().catch(() => null);
            if (payload?.booking?.id) {
              setBookings((prev) =>
                prev.map((x) => (x.id === newBooking.id ? payload.booking : x))
              );
            }
          })
          .catch((e) => console.warn("Failed to sync booking to server:", e));
      }

      logActivity({
        type: "booking_created",
        bookingId: newBooking.id,
        bookingCode: newBooking.code,
        clientName: newBooking.coupleNames,
        studioName: newBooking.studioOrClient,
        targetStaffId: newBooking.assignedTo,
        targetStaffName: staff.find((s) => s.id === newBooking.assignedTo)?.name,
        title: `નવું સ્લોટ બુકિંગ ઉમેરાયું (${newBooking.code})`,
        detail: `${newBooking.coupleNames} · ${newBooking.packageType} · ડિલિવરી ${newBooking.deliveryDate}`,
      });

      return newBooking;
    },
    [bookings, logActivity, staff]
  );

  // Update Booking Complete
  const updateBooking = useCallback(
    (updatedBooking: Booking) => {
      const prevMatch = bookings.find((b) => b.id === updatedBooking.id);
      setBookings((prev) => {
        const updated = prev.map((b) => (b.id === updatedBooking.id ? updatedBooking : b));
        if (typeof window !== "undefined") {
          fetch("/api/bookings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(updatedBooking),
          }).catch(() => {});
        }
        return updated;
      });

      const prevRev = prevMatch?.revisionRound || 0;
      const nextRev = updatedBooking.revisionRound || 0;
      if (nextRev > prevRev) {
        logActivity({
          type: "revision_logged",
          bookingId: updatedBooking.id,
          bookingCode: updatedBooking.code,
          clientName: updatedBooking.coupleNames,
          studioName: updatedBooking.studioOrClient,
          targetStaffId: updatedBooking.assignedTo,
          title: `ક્લાયન્ટ કરેક્શન / રિવિઝન Round #${nextRev} (${updatedBooking.code})`,
          detail: updatedBooking.revisionNotes || "સુધારાની નોંધ ઉમેરાઈ",
        });
      } else {
        logActivity({
          type: "booking_updated",
          bookingId: updatedBooking.id,
          bookingCode: updatedBooking.code,
          clientName: updatedBooking.coupleNames,
          studioName: updatedBooking.studioOrClient,
          title: `પ્રોજેક્ટ વિગતો અપડેટ થઈ (${updatedBooking.code})`,
          detail: `${updatedBooking.coupleNames} · ડિલિવરી: ${updatedBooking.deliveryDate}`,
        });
      }
    },
    [bookings, logActivity]
  );

  // Delete Booking (Admin)
  const deleteBooking = useCallback(
    (id: string) => {
      const prevMatch = bookings.find((b) => b.id === id);
      setBookings((prev) => {
        const updated = prev.filter((b) => b.id !== id);
        setClients((prevClients) => reconcileClientsFromBookings(updated, prevClients));
        if (typeof window !== "undefined") {
          fetch(`/api/bookings?id=${encodeURIComponent(id)}`, {
            method: "DELETE",
          }).catch(() => {});
        }
        return updated;
      });
      if (prevMatch) {
        logActivity({
          type: "booking_deleted",
          bookingId: id,
          bookingCode: prevMatch.code,
          clientName: prevMatch.coupleNames,
          studioName: prevMatch.studioOrClient,
          title: `બુકિંગ ડિલીટ કરાયું (${prevMatch.code})`,
          detail: prevMatch.coupleNames,
        });
      }
    },
    [bookings, logActivity]
  );

  // Update Booking Status
  const updateBookingStatus = useCallback(
    (id: string, status: BookingStatus) => {
      const prevMatch = bookings.find((b) => b.id === id);
      setBookings((prev) => {
        const updated = prev.map((b) => (b.id === id ? { ...b, status } : b));
        const currentTarget = updated.find((b) => b.id === id);
        if (currentTarget && typeof window !== "undefined") {
          fetch("/api/bookings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(currentTarget),
          }).catch(() => {});
        }
        return updated;
      });
      if (prevMatch) {
        logActivity({
          type: "status_changed",
          bookingId: prevMatch.id,
          bookingCode: prevMatch.code,
          clientName: prevMatch.coupleNames,
          studioName: prevMatch.studioOrClient,
          targetStaffId: prevMatch.assignedTo,
          title: `સ્ટેજ બદલાયો (${prevMatch.code})`,
          detail: `${prevMatch.coupleNames}: ${prevMatch.status} → ${status}`,
        });
      }
    },
    [bookings, logActivity]
  );

  // Assign Booking to Editor (also triggers automatic Zoho assignment email)
  const assignBooking = useCallback(
    (id: string, staffId: string) => {
      const prevMatch = bookings.find((b) => b.id === id);
      const assignee = staff.find((s) => s.id === staffId);
      setBookings((prev) => {
        const updated = prev.map((b) => (b.id === id ? { ...b, assignedTo: staffId } : b));
        const currentTarget = updated.find((b) => b.id === id);
        if (currentTarget && typeof window !== "undefined") {
          fetch("/api/bookings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(currentTarget),
          }).catch(() => {});

          if (assignee?.email) {
            fetch("/api/send-confirmation", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                type: "task_assigned",
                clientEmail: assignee.email,
                editorEmail: assignee.email,
                editorName: assignee.name,
                bookingCode: currentTarget.code,
                clientName: currentTarget.coupleNames,
                studioName: currentTarget.studioOrClient,
                packageName: currentTarget.packageType,
                slotDate: currentTarget.slotDate,
                deliveryDate: currentTarget.deliveryDate,
                rawLink: currentTarget.rawLink,
                notes: currentTarget.notes,
              }),
            }).catch(() => {});
          }
        }
        return updated;
      });

      if (prevMatch) {
        logActivity({
          type: "task_assigned",
          bookingId: prevMatch.id,
          bookingCode: prevMatch.code,
          clientName: prevMatch.coupleNames,
          studioName: prevMatch.studioOrClient,
          targetStaffId: staffId,
          targetStaffName: assignee?.name || "Unassigned",
          title: assignee
            ? `${assignee.name} ને ટાસ્ક સોંપાયું (${prevMatch.code})`
            : `ટાસ્ક અન-અસાઇન થયું (${prevMatch.code})`,
          detail: `${prevMatch.coupleNames} · ડિલિવરી: ${prevMatch.deliveryDate}`,
        });
      }
    },
    [bookings, logActivity, staff]
  );

  // Record Payment inside Client Account Ledger & sync booking + client balances (Structured payments[])
  const recordBookingPayment = useCallback(
    (
      bookingId: string,
      amountPaidNow: number,
      paymentType: "advance" | "final" | "partial",
      mode: string = "UPI",
      note?: string
    ) => {
      if (!amountPaidNow || amountPaidNow <= 0) return;
      setBookings((prev) => {
        const updatedBookings = prev.map((b) => {
          if (b.id !== bookingId) return b;
          const total = Number(b.pricing?.totalAmount || 0);
          const currency = b.pricing?.currency || (b.region === "foreign" ? "USD" : "INR");
          const sym = currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : "₹";

          // Seed historical payments if missing so adding partial payment never loses earlier advance
          const existingPayments = Array.isArray(b.pricing?.payments)
            ? [...b.pricing.payments]
            : [
                ...(b.pricing?.advancePaid && Number(b.pricing?.advanceAmount || 0) > 0
                  ? [
                      {
                        id: `pay_init_adv_${b.id}`,
                        date: b.createdAt?.slice(0, 10) || getIstTodayString(),
                        amount: Number(b.pricing.advanceAmount),
                        mode: "Recorded",
                        type: "advance" as const,
                        note: "Initial Advance",
                      },
                    ]
                  : []),
                ...(b.pricing?.finalPaid && Number(b.pricing?.finalAmount || 0) > 0
                  ? [
                      {
                        id: `pay_init_fin_${b.id}`,
                        date: getIstTodayString(),
                        amount: Number(b.pricing.finalAmount),
                        mode: "Recorded",
                        type: "final" as const,
                        note: "Initial Final",
                      },
                    ]
                  : []),
              ];

          const prevSum = existingPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
          const newEntry = {
            id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            date: getIstTodayString(),
            amount: Number(amountPaidNow),
            mode,
            type: paymentType,
            note,
          };
          const nextPayments = [...existingPayments, newEntry];
          const rawTotalPaid = prevSum + Number(amountPaidNow);
          const effectiveTotal = total > 0 ? total : rawTotalPaid;
          const newTotalPaid = Math.min(effectiveTotal, rawTotalPaid);
          const expectedAdvance = Number(b.pricing?.advanceAmount || Math.round(effectiveTotal / 2));
          const isAdvPaid =
            Boolean(b.pricing?.advancePaid) ||
            paymentType === "advance" ||
            newTotalPaid >= expectedAdvance;
          const remainingAfter = Math.max(0, effectiveTotal - newTotalPaid);
          const nextFinalPaid = remainingAfter === 0 && effectiveTotal > 0;
          const nextStatus: BookingStatus =
            isAdvPaid && b.status === "new_deposit_pending" ? "awaiting_footage" : b.status;

          const stamp = new Date().toLocaleDateString("en-IN");
          const logLine = `[જમા ${stamp} • ${mode} • ${sym}${amountPaidNow.toLocaleString("en-IN")}${
            note ? ` (${note})` : ""
          }]`;

          const updatedB: Booking = {
            ...b,
            status: nextStatus,
            notes: b.notes ? `${b.notes}\n${logLine}` : logLine,
            pricing: {
              ...(b.pricing || { currency }),
              currency,
              totalAmount: effectiveTotal,
              advanceAmount: expectedAdvance,
              finalAmount: Math.max(0, effectiveTotal - expectedAdvance),
              advancePaid: isAdvPaid,
              finalPaid: nextFinalPaid,
              payments: nextPayments,
            },
          };

          if (typeof window !== "undefined") {
            fetch("/api/bookings", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(updatedB),
            }).catch(() => {});
          }
          return updatedB;
        });

        setClients((prevClients) => reconcileClientsFromBookings(updatedBookings, prevClients));
        return updatedBookings;
      });

      const paidMatch = bookings.find((b) => b.id === bookingId);
      if (paidMatch) {
        const sym = paidMatch.pricing?.currency === "USD" ? "$" : "₹";
        logActivity({
          type: "payment_recorded",
          bookingId: paidMatch.id,
          bookingCode: paidMatch.code,
          clientName: paidMatch.coupleNames,
          studioName: paidMatch.studioOrClient,
          title: `પેમેન્ટ જમા થયું: ${sym}${amountPaidNow.toLocaleString("en-IN")} (${paidMatch.code})`,
          detail: `${mode}${note ? ` · ${note}` : ""}`,
        });
      }
    },
    [bookings, logActivity]
  );

  // Update Frame.io link (also starts 7-day correction window deadline)
  const updateFrameIo = useCallback(
    (id: string, frameIoLink: string) => {
      const prevMatch = bookings.find((b) => b.id === id);
      const now = new Date();
      const due = new Date(now);
      due.setDate(due.getDate() + STUDIO_CONFIG.FRAME_IO_EXPIRY_DAYS);

      setBookings((prev) => {
        const updated = prev.map((b) =>
          b.id === id
            ? {
                ...b,
                frameIoLink,
                status: "preview_sent" as BookingStatus,
                previewSentAt: now.toISOString(),
                correctionDueAt: due.toISOString(),
              }
            : b
        );
        const currentTarget = updated.find((b) => b.id === id);
        if (currentTarget && typeof window !== "undefined") {
          fetch("/api/bookings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(currentTarget),
          }).catch(() => {});
        }
        return updated;
      });

      if (prevMatch) {
        logActivity({
          type: "work_link_added",
          bookingId: prevMatch.id,
          bookingCode: prevMatch.code,
          clientName: prevMatch.coupleNames,
          studioName: prevMatch.studioOrClient,
          targetStaffId: prevMatch.assignedTo,
          title: `કામની / પ્રિવ્યૂ લિંક અપલોડ થઈ (${prevMatch.code})`,
          detail: `${prevMatch.coupleNames} · ${frameIoLink}`,
        });
      }
    },
    [bookings, logActivity]
  );

  // Reschedule Booking
  const rescheduleBooking = useCallback(
    (id: string, newSlotDate: string, reason: string): Booking => {
      let rescheduledItem: Booking | null = null;
      setBookings((prev) => {
        const updated = prev.map((b) => {
          if (b.id !== id) return b;
          const newDeliveryDate = calculateDeliveryDate(
            b.serviceId,
            newSlotDate,
            b.deliveryMethod
          );
          const oldSlotTime = new Date(`${b.slotDate}T00:00:00`).getTime();
          const newSlotTime = new Date(`${newSlotDate}T00:00:00`).getTime();
          const diffDays = Math.max(
            0,
            Math.round((newSlotTime - oldSlotTime) / (1000 * 60 * 60 * 24))
          );

          rescheduledItem = {
            ...b,
            originalSlotDate: b.originalSlotDate || b.slotDate,
            slotDate: newSlotDate,
            deliveryDate: newDeliveryDate,
            delayDays: diffDays,
            rescheduledReason: reason,
          };
          return rescheduledItem;
        });

        if (rescheduledItem && typeof window !== "undefined") {
          fetch("/api/bookings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(rescheduledItem),
          }).catch(() => {});
        }
        return updated;
      });
      return rescheduledItem!;
    },
    [calculateDeliveryDate]
  );

  // Send Footage / Status Update Reminder (Language-aware & persisted to server)
  const sendFootageReminder = useCallback(
    (id: string, channel: "whatsapp" | "email"): string => {
      const b = bookings.find((item) => item.id === id);
      if (!b) return "";

      const matchedClient = clients.find(
        (c) =>
          c.id === b.clientId ||
          (b.phone && c.phone.replace(/\D/g, "").slice(-10) === b.phone.replace(/\D/g, "").slice(-10))
      );
      const msg = buildClientStatusWhatsAppMessage(b, { client: matchedClient });
      const entry = {
        timestamp: new Date().toISOString(),
        channel,
        message: msg,
      };

      setBookings((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const updatedItem: Booking = {
            ...item,
            reminderHistory: [...(item.reminderHistory || []), entry],
          };
          if (typeof window !== "undefined") {
            fetch("/api/bookings", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(updatedItem),
            }).catch(() => {});
          }
          return updatedItem;
        })
      );
      return msg;
    },
    [bookings, clients]
  );

  // Manual / On-Demand Sync with live book.rsegnr.in + Clients reconciliation
  const syncLiveBookings = useCallback(async () => {
    setIsSyncing(true);
    try {
      const [bRes, cRes] = await Promise.all([
        fetch("/api/bookings", { cache: "no-store" }),
        fetch("/api/clients", { cache: "no-store" }),
      ]);
      if (cRes.ok) {
        const cData = await cRes.json();
        if (Array.isArray(cData?.clients)) {
          setClients(cData.clients);
        }
      }
      if (bRes.ok) {
        const data = await bRes.json();
        if (data?.bookings && Array.isArray(data.bookings)) {
          setBookings(data.bookings);
          setLastSyncedAt(new Date());
          setIsSyncing(false);
          return { success: true, count: data.bookings.length };
        }
      }
      setIsSyncing(false);
      return { success: false, count: 0, error: "સિન્ક નિષ્ફળ રહ્યું" };
    } catch (err: any) {
      setIsSyncing(false);
      return { success: false, count: 0, error: err?.message || "સિન્ક ભૂલ" };
    }
  }, []);

  // Update Client WhatsApp Group Link (Persisted to MongoDB via /api/clients)
  const updateClientWhatsAppGroup = useCallback(
    (clientId: string, groupUrl: string) => {
      setClients((prev) =>
        prev.map((c) => {
          if (c.id !== clientId) return c;
          const updated = { ...c, whatsappGroupUrl: groupUrl };
          if (typeof window !== "undefined") {
            fetch("/api/clients", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(updated),
            }).catch(() => {});
          }
          return updated;
        })
      );
    },
    []
  );

  const persistServicesCatalog = useCallback((next: ServiceDefinition[]) => {
    const priceMap: Record<string, number> = {};
    for (const s of next) {
      if (typeof s.basePriceINR === "number") priceMap[s.id] = s.basePriceINR;
    }
    if (typeof window !== "undefined") {
      fetch("/api/studio-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ servicePrices: priceMap, servicesCatalog: next }),
      }).catch(() => {});
    }
  }, []);

  // Update Service Price (Persisted to MongoDB via /api/studio-settings)
  const updateServicePrice = useCallback(
    (serviceId: string, newPriceINR: number) => {
      setServices((prev) => {
        const next = prev.map((s) =>
          s.id === serviceId ? { ...s, basePriceINR: newPriceINR } : s
        );
        persistServicesCatalog(next);
        return next;
      });
    },
    [persistServicesCatalog]
  );

  const addServiceItem = useCallback(
    (item: ServiceDefinition) => {
      setServices((prev) => {
        const next = [...prev, item];
        persistServicesCatalog(next);
        return next;
      });
    },
    [persistServicesCatalog]
  );

  const updateServiceItem = useCallback(
    (serviceId: string, patch: Partial<ServiceDefinition>) => {
      setServices((prev) => {
        const next = prev.map((s) => (s.id === serviceId ? { ...s, ...patch } : s));
        persistServicesCatalog(next);
        return next;
      });
    },
    [persistServicesCatalog]
  );

  const deleteServiceItem = useCallback(
    (serviceId: string) => {
      setServices((prev) => {
        const next = prev.filter((s) => s.id !== serviceId);
        persistServicesCatalog(next);
        return next;
      });
    },
    [persistServicesCatalog]
  );

  // Add / Remove Holidays (Persisted to MongoDB via /api/studio-settings)
  const addHoliday = useCallback((holiday: StudioHoliday) => {
    setHolidays((prev) => {
      const next = [...prev.filter((h) => h.date !== holiday.date), holiday];
      if (typeof window !== "undefined") {
        fetch("/api/studio-settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ holidays: next }),
        }).catch(() => {});
      }
      return next;
    });
  }, []);

  const removeHoliday = useCallback((date: string) => {
    setHolidays((prev) => {
      const next = prev.filter((h) => h.date !== date);
      if (typeof window !== "undefined") {
        fetch("/api/studio-settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ holidays: next }),
        }).catch(() => {});
      }
      return next;
    });
  }, []);

  // Permanent Invoices Archive Handlers (MongoDB Atlas synced)
  const addInvoice = useCallback(
    async (invData: Omit<Invoice, "id" | "createdAt">): Promise<Invoice> => {
      const newInv: Invoice = {
        ...invData,
        id: `inv_${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      setInvoices((prev) => [newInv, ...prev]);
      if (typeof window !== "undefined") {
        fetch("/api/invoices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(newInv),
        }).catch(() => {});
      }
      return newInv;
    },
    []
  );

  const updateInvoice = useCallback(async (inv: Invoice): Promise<void> => {
    setInvoices((prev) => prev.map((item) => (item.id === inv.id ? inv : item)));
    if (typeof window !== "undefined") {
      fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(inv),
      }).catch(() => {});
    }
  }, []);

  const deleteInvoice = useCallback(async (id: string): Promise<void> => {
    setInvoices((prev) => prev.filter((item) => item.id !== id));
    if (typeof window !== "undefined") {
      fetch(`/api/invoices?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      }).catch(() => {});
    }
  }, []);

  const contextValue = useMemo<AppState>(
    () => ({
      hydrated,
      currentUser,
      login,
      logout,
      staff,
      addStaff,
      updateStaff,
      deleteStaff,
      attendance,
      punchIn,
      punchOut,
      todayRecord,
      leaveRequests,
      submitLeaveRequest,
      updateLeaveStatus,
      bookings,
      publicActiveEditsCount,
      availabilityLoaded,
      syncLiveBookings,
      isSyncing,
      lastSyncedAt,
      addBooking,
      addBookingSynced,
      updateBooking,
      deleteBooking,
      updateBookingStatus,
      assignBooking,
      recordBookingPayment,
      updateFrameIo,
      rescheduleBooking,
      sendFootageReminder,
      clients,
      findClientByPhone,
      updateClientWhatsAppGroup,
      invoices,
      addInvoice,
      updateInvoice,
      deleteInvoice,
      activities,
      logActivity,
      services,
      updateServicePrice,
      addServiceItem,
      updateServiceItem,
      deleteServiceItem,
      holidays,
      addHoliday,
      removeHoliday,
      calculateDeliveryDate,
      getSlotAvailability,
      findNextAvailableSlot,
    }),
    [
      hydrated,
      currentUser,
      login,
      logout,
      staff,
      addStaff,
      updateStaff,
      deleteStaff,
      attendance,
      punchIn,
      punchOut,
      todayRecord,
      leaveRequests,
      submitLeaveRequest,
      updateLeaveStatus,
      bookings,
      publicActiveEditsCount,
      availabilityLoaded,
      syncLiveBookings,
      isSyncing,
      lastSyncedAt,
      addBooking,
      addBookingSynced,
      updateBooking,
      deleteBooking,
      updateBookingStatus,
      assignBooking,
      recordBookingPayment,
      updateFrameIo,
      rescheduleBooking,
      sendFootageReminder,
      clients,
      findClientByPhone,
      updateClientWhatsAppGroup,
      invoices,
      addInvoice,
      updateInvoice,
      deleteInvoice,
      activities,
      logActivity,
      services,
      updateServicePrice,
      addServiceItem,
      updateServiceItem,
      deleteServiceItem,
      holidays,
      addHoliday,
      removeHoliday,
      calculateDeliveryDate,
      getSlotAvailability,
      findNextAvailableSlot,
    ]
  );

  return <Ctx.Provider value={contextValue}>{children}</Ctx.Provider>;
}

export function useApp() {
  const context = useContext(Ctx);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
}
