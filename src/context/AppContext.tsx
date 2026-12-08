"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import {
  Booking,
  Client,
  BookingStatus,
  StaffMember,
  AttendanceRecord,
  LeaveRequest,
  Invoice,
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
} from "@/data/servicesData";
import { generateBookingCode } from "@/lib/bookingCode";
import { reconcileClientsFromBookings } from "@/lib/clientSync";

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
  addBooking: (b: Omit<Booking, "id" | "code" | "createdAt">) => Booking;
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

  // Services & Capacity
  services: ServiceDefinition[];
  updateServicePrice: (serviceId: string, newPriceINR: number) => void;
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
  // Authentication & Staff (Strict Login Required - No Auto-Login as Admin)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffMember[]>(SEED_STAFF);
  const currentUser = useMemo(
    () => staff.find((s) => s.id === currentUserId && s.isActive) || null,
    [staff, currentUserId]
  );
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(SEED_ATTENDANCE);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>(SEED_LEAVES);

  // Bookings & Clients
  const [bookings, setBookings] = useState<Booking[]>(SEED_BOOKINGS);
  const [clients, setClients] = useState<Client[]>(SEED_CLIENTS);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [services, setServices] = useState<ServiceDefinition[]>(ALL_SERVICES);
  const [holidays, setHolidays] = useState<StudioHoliday[]>(DEFAULT_HOLIDAYS);
  const [hydrated, setHydrated] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(new Date());

  // Hydrate from localStorage once on mount, then sync with server API
  useEffect(() => {
    try {
      // Session-only login persistence: survives Cmd+R reload all day,
      // auto-logs out when browser closes or Mac shuts down in the evening
      const sid = sessionStorage.getItem("rse_session_user_id");
      if (sid) {
        setCurrentUserId(sid);
      } else {
        setCurrentUserId(null);
      }
      localStorage.removeItem("rse_user_id");
      localStorage.removeItem("rse_user");

      const st = localStorage.getItem("rse_staff_v2");
      if (st) {
        const parsedStaff = JSON.parse(st);
        if (Array.isArray(parsedStaff) && parsedStaff.some((s: StaffMember) => s.email?.includes("@rse-edit.com"))) {
          setStaff(parsedStaff);
        } else {
          setStaff(SEED_STAFF);
          localStorage.setItem("rse_staff_v2", JSON.stringify(SEED_STAFF));
        }
      } else {
        setStaff(SEED_STAFF);
      }

      const att = localStorage.getItem("rse_attendance_v2");
      if (att) setAttendance(JSON.parse(att));

      const lv = localStorage.getItem("rse_leaves_v2");
      if (lv) setLeaveRequests(JSON.parse(lv));

      // Force purge ONLY legacy dummy bookings from browser cache (never purge real RSE/NOV/001 client data)
      try {
        const legacyB = localStorage.getItem("rse_bookings_v2");
        if (legacyB) {
          localStorage.removeItem("rse_bookings_v2");
        }
        const b = localStorage.getItem("rse_bookings_v3");
        if (b) {
          const parsed = JSON.parse(b);
          if (Array.isArray(parsed) && parsed.some((x: any) => x.coupleNames === "Karan & Tanya")) {
            localStorage.setItem("rse_bookings_v3", JSON.stringify([]));
            setBookings([]);
          } else {
            setBookings(parsed);
          }
        } else {
          setBookings([]);
        }
      } catch (_) {
        setBookings([]);
      }

      const c = localStorage.getItem("rse_clients_v2");
      if (c) setClients(JSON.parse(c));

      const inv = localStorage.getItem("rse_invoices_v2");
      if (inv) setInvoices(JSON.parse(inv));

      const s = localStorage.getItem("rse_services_v2");
      if (s) setServices(JSON.parse(s));

      const h = localStorage.getItem("rse_holidays_v2");
      if (h) setHolidays(JSON.parse(h));
    } catch (_) {}
    setHydrated(true);

    // Initial & continuous sync from local API & live website API (MongoDB Atlas synced)
    const fetchStudioData = async () => {
      // 1. Bookings Sync
      try {
        const res = await fetch("/api/bookings", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.bookings)) {
            setBookings(data.bookings);
            setLastSyncedAt(new Date());
          }
        }
      } catch (_) {}

      // 2. Invoices Sync (MongoDB Atlas)
      try {
        const res = await fetch("/api/invoices", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.invoices)) {
            setInvoices(data.invoices);
          }
        }
      } catch (_) {}

      // 3. Staff & Salaries Sync (MongoDB Atlas)
      try {
        const res = await fetch("/api/staff", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data?.staff && Array.isArray(data.staff) && data.staff.length > 0) {
            setStaff(data.staff);
          }
        }
      } catch (_) {}

      // 4. Clients Sync (MongoDB Atlas + automatic booking reconciliation)
      try {
        const res = await fetch("/api/clients", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.clients)) {
            setClients(data.clients);
          }
        }
      } catch (_) {}

      // 5. Attendance Sync (MongoDB Atlas)
      try {
        const res = await fetch("/api/attendance", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.attendance)) {
            setAttendance(data.attendance);
          }
        }
      } catch (_) {}

      // 6. Leave Requests Sync (MongoDB Atlas)
      try {
        const res = await fetch("/api/leaves", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.leaves)) {
            setLeaveRequests(data.leaves);
          }
        }
      } catch (_) {}

      // 7. Studio Settings Sync (Service Prices & Holidays from MongoDB Atlas)
      try {
        const res = await fetch("/api/studio-settings", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          const st = data?.settings;
          if (st?.servicePrices && typeof st.servicePrices === "object") {
            setServices(
              ALL_SERVICES.map((srv) =>
                typeof st.servicePrices[srv.id] === "number"
                  ? { ...srv, basePriceINR: st.servicePrices[srv.id] }
                  : srv
              )
            );
          }
          if (Array.isArray(st?.holidays) && st.holidays.length > 0) {
            setHolidays(st.holidays);
          }
        }
      } catch (_) {}
    };

    fetchStudioData();

    // Auto-poll server every 15 seconds for continuous real-time cross-device sync
    const interval = setInterval(fetchStudioData, 15000);
    const handleSync = () => fetchStudioData();
    window.addEventListener("focus", handleSync);
    window.addEventListener("storage", handleSync);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, []);

  // Persist locally as fallback cache (Auth stays strictly in sessionStorage for auto-logout on quit/shutdown)
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (currentUserId) sessionStorage.setItem("rse_session_user_id", currentUserId);
      else sessionStorage.removeItem("rse_session_user_id");
      localStorage.removeItem("rse_user_id");

      localStorage.setItem("rse_staff_v2", JSON.stringify(staff));
      localStorage.setItem("rse_attendance_v2", JSON.stringify(attendance));
      localStorage.setItem("rse_leaves_v2", JSON.stringify(leaveRequests));
      localStorage.setItem("rse_bookings_v3", JSON.stringify(bookings));
      localStorage.setItem("rse_clients_v2", JSON.stringify(clients));
      localStorage.setItem("rse_invoices_v2", JSON.stringify(invoices));
      localStorage.setItem("rse_services_v2", JSON.stringify(services));
      localStorage.setItem("rse_holidays_v2", JSON.stringify(holidays));
    } catch (_) {}
  }, [currentUserId, staff, attendance, leaveRequests, bookings, clients, invoices, services, holidays, hydrated]);

  // Auth Functions — verifies live against MongoDB Atlas first, with local fallback if offline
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
          return { success: true };
        }
        if (data?.error) {
          return { success: false, error: data.error };
        }
      } catch {
        // Fallback to local state when offline
      }

      const found = staff.find(
        (s) =>
          s.email.trim().toLowerCase() === cleanEmail &&
          (s.password === pass || s.password === pass.trim())
      );
      if (found) {
        if (!found.isActive) {
          return { success: false, error: "તમારું ખાતું બંધ (Deactivated) કરેલ છે. એડમિનનો સંપર્ક કરો." };
        }
        setCurrentUserId(found.id);
        return { success: true };
      }
      return { success: false, error: "ઈમેઈલ અથવા પાસવર્ડ ખોટો છે." };
    },
    [staff]
  );

  const logout = useCallback(() => {
    setCurrentUserId(null);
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

  // Attendance
  const punchIn = useCallback(
    (device: "mac" | "iphone" | "workstation" = "workstation") => {
      if (!currentUser) return;
      const today = new Date().toISOString().split("T")[0];
      const existing = attendance.find(
        (a) => a.staffId === currentUser.id && a.date === today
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
    const today = new Date().toISOString().split("T")[0];
    setAttendance((prev) =>
      prev.map((a) => {
        if (a.staffId === currentUser.id && a.date === today && !a.punchOut) {
          const updated = { ...a, punchOut: new Date().toISOString() };
          if (typeof window !== "undefined") {
            fetch("/api/attendance", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(updated),
            }).catch(() => {});
          }
          return updated;
        }
        return a;
      })
    );
  }, [currentUser]);

  const todayRecord = currentUser
    ? attendance.find(
        (a) =>
          a.staffId === currentUser.id &&
          a.date === new Date().toISOString().split("T")[0]
      )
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

      // 4. Daily Capacity check with multi-day editor blocking
      // Smart slot release: When an edit is delivered OR sent for client preview/review,
      // the editor is free! So the slot is immediately released for new bookings!
      let activeOccupied = 0;
      for (const b of bookings) {
        if (
          b.status === "delivered_done" ||
          b.status === "preview_sent" ||
          b.status === "in_client_review"
        ) {
          continue;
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
    [bookings, holidays]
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
        customDays !== undefined && customDays > 0
          ? customDays
          : svc
          ? svc.clientDays
          : 5;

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

  // Find Next Available Slot
  const findNextAvailableSlot = useCallback(
    (fromSlotDateStr: string, editorDays: number): string => {
      const cursor = new Date(`${fromSlotDateStr}T00:00:00`);
      cursor.setDate(cursor.getDate() + 1);

      for (let i = 0; i < 45; i++) {
        const ymd = formatLocalYmd(cursor);
        const avail = getSlotAvailability(ymd);
        if (avail.isAvailable) {
          return ymd;
        }
        cursor.setDate(cursor.getDate() + 1);
      }
      return formatLocalYmd(cursor);
    },
    [getSlotAvailability]
  );

  // Lookup client by phone
  const findClientByPhone = useCallback(
    (phone: string): Client | undefined => {
      const cleanPhone = phone.replace(/\D/g, "");
      if (!cleanPhone) return undefined;
      return clients.find((c) => c.phone.replace(/\D/g, "").includes(cleanPhone));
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

  // Add Booking
  const addBooking = useCallback(
    (data: Omit<Booking, "id" | "code" | "createdAt">): Booking => {
      const code = generateBookingCode(data.slotDate, bookings);
      const newBooking: Booking = {
        ...data,
        id: `b_${Date.now()}`,
        code,
        createdAt: new Date().toISOString(),
      };

      const nextBookings = [newBooking, ...bookings];
      setBookings(nextBookings);
      syncClientDirectory(newBooking, nextBookings);

      // Sync immediately to server API (also reconciles client in MongoDB)
      if (typeof window !== "undefined") {
        fetch("/api/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(newBooking),
        }).catch((e) => console.warn("Failed to sync booking to server:", e));
      }

      return newBooking;
    },
    [bookings]
  );

  // Update Booking Complete
  const updateBooking = useCallback((updatedBooking: Booking) => {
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
  }, []);

  // Delete Booking (Admin)
  const deleteBooking = useCallback((id: string) => {
    setBookings((prev) => {
      const updated = prev.filter((b) => b.id !== id);
      if (typeof window !== "undefined") {
        fetch(`/api/bookings?id=${encodeURIComponent(id)}`, {
          method: "DELETE",
        }).catch(() => {});
      }
      return updated;
    });
  }, []);

  // Update Booking Status
  const updateBookingStatus = useCallback(
    (id: string, status: BookingStatus) => {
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
    },
    []
  );

  // Assign Booking to Editor (also triggers automatic Zoho assignment email)
  const assignBooking = useCallback(
    (id: string, staffId: string) => {
      setBookings((prev) => {
        const updated = prev.map((b) => (b.id === id ? { ...b, assignedTo: staffId } : b));
        const currentTarget = updated.find((b) => b.id === id);
        if (currentTarget && typeof window !== "undefined") {
          fetch("/api/bookings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(currentTarget),
          }).catch(() => {});

          const assignee = staff.find((s) => s.id === staffId);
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
    },
    [staff]
  );

  // Record Payment inside Client Account Ledger & sync booking + client balances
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
          const curAdv = b.pricing?.advancePaid ? Number(b.pricing?.advanceAmount || 0) : 0;
          const curFin = b.pricing?.finalPaid ? Number(b.pricing?.finalAmount || 0) : 0;
          const totalPaidAlready = curAdv + curFin;
          const newTotalPaid = Math.min(total || totalPaidAlready + amountPaidNow, totalPaidAlready + amountPaidNow);

          const nextAdvance =
            paymentType === "advance"
              ? Math.max(curAdv, amountPaidNow)
              : curAdv > 0
              ? curAdv
              : Math.min(newTotalPaid, Number(b.pricing?.advanceAmount || Math.round(total / 2)));
          const nextFinalAmount = Math.max(0, (total || newTotalPaid) - nextAdvance);
          const remainingAfter = Math.max(0, (total || newTotalPaid) - newTotalPaid);
          const nextFinalPaid = remainingAfter === 0 && newTotalPaid > nextAdvance;

          const stamp = new Date().toLocaleDateString("en-IN");
          const logLine = `[જમા ${stamp} • ${mode} • ₹${amountPaidNow.toLocaleString("en-IN")}${
            note ? ` (${note})` : ""
          }]`;

          const updatedB: Booking = {
            ...b,
            notes: b.notes ? `${b.notes}\n${logLine}` : logLine,
            pricing: {
              ...(b.pricing || { currency: b.region === "foreign" ? "USD" : "INR" }),
              totalAmount: total || newTotalPaid,
              advanceAmount: nextAdvance,
              finalAmount: nextFinalAmount,
              advancePaid: nextAdvance > 0 || b.pricing?.advancePaid,
              finalPaid: nextFinalPaid || (remainingAfter === 0 && total > 0),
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
    },
    []
  );

  // Update Frame.io link
  const updateFrameIo = useCallback((id: string, frameIoLink: string) => {
    setBookings((prev) => {
      const updated = prev.map((b) =>
        b.id === id
          ? {
              ...b,
              frameIoLink,
              status: "preview_sent" as BookingStatus,
              previewSentAt: new Date().toISOString(),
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
  }, []);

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

  // Send Footage Reminder
  const sendFootageReminder = useCallback(
    (id: string, channel: "whatsapp" | "email"): string => {
      const b = bookings.find((item) => item.id === id);
      if (!b) return "";

      const msg = `નમસ્તે ${b.studioOrClient}, RSE સ્ટુડિયોમાંથી યાદી: તમારા પ્રોજેક્ટ "${b.coupleNames}" (${b.code}) નો એડિટિંગ સ્લોટ ${b.slotDate} ના રોજ રિઝર્વ છે. કૃપા કરીને રૉ ફૂટેજ જલ્દી મોકલી આપવા વિનંતી.`;

      setBookings((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const history = item.reminderHistory || [];
          return {
            ...item,
            reminderHistory: [
              ...history,
              {
                timestamp: new Date().toISOString(),
                channel,
                message: msg,
              },
            ],
          };
        })
      );
      return msg;
    },
    [bookings]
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

  // Update Service Price (Persisted to MongoDB via /api/studio-settings)
  const updateServicePrice = useCallback(
    (serviceId: string, newPriceINR: number) => {
      setServices((prev) => {
        const next = prev.map((s) =>
          s.id === serviceId ? { ...s, basePriceINR: newPriceINR } : s
        );
        const priceMap: Record<string, number> = {};
        for (const s of next) {
          if (typeof s.basePriceINR === "number") priceMap[s.id] = s.basePriceINR;
        }
        if (typeof window !== "undefined") {
          fetch("/api/studio-settings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ servicePrices: priceMap }),
          }).catch(() => {});
        }
        return next;
      });
    },
    []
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

  return (
    <Ctx.Provider
      value={{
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
        syncLiveBookings,
        isSyncing,
        lastSyncedAt,
        addBooking,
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
        services,
        updateServicePrice,
        holidays,
        addHoliday,
        removeHoliday,
        calculateDeliveryDate,
        getSlotAvailability,
        findNextAvailableSlot,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useApp() {
  const context = useContext(Ctx);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
}
