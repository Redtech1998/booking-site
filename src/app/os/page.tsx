"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useApp } from "@/context/AppContext";
import { convertIndicDigitsToAscii } from "@/lib/phone";
import { calculateRsePrice, parseDuration } from "@/lib/pricingCalculator";
import {
  INDIAN_SERVICES,
  ServiceDefinition,
  isSameDayEditBooking,
  isSameDayEditServiceId,
} from "@/data/servicesData";
import {
  getIstTodayString,
  addDaysYmd,
  isSlotSkippedForMissingData,
  validateBookingSlotRange,
} from "@/lib/slotCapacity";
import { mergeAnnualFestivals } from "@/lib/annualFestivals";
import {
  buildClientStatusWhatsAppMessage,
  buildSafeWhatsAppUrl,
  getBookingPaymentSummary,
  resolveClientLanguage,
} from "@/lib/clientMessages";
import { computeMonthlyPayrollSummary } from "@/lib/payroll";
import SixPmClientUpdateBanner from "@/components/os/SixPmClientUpdateBanner";
import SopChecklistCard from "@/components/os/SopChecklistCard";
import EditorAiUpdateBar from "@/components/os/EditorAiUpdateBar";
import { summarizeSopProgress } from "@/lib/sopWorkflow";
import { playStudioNotificationSound, showBrowserNotification } from "@/lib/soundAlerts";
import {
  getEffectivePermissions,
  getRoleDefaultPermissions,
  isSuperAdminUser,
  PERMISSION_LABELS,
} from "@/lib/permissions";
import {
  Booking,
  BookingStatus,
  ClientLanguage,
  StaffMember,
  StaffPermissions,
  Client,
  LeaveRequest,
  Role,
  LeaveType,
  Invoice,
  InvoiceItem,
  SopStep,
  SopTemplateKey,
} from "@/types";

const MonthlyCalendarView = dynamic(() => import("@/components/os/MonthlyCalendarView"), { ssr: false });
const ClientLedgerModal = dynamic(() => import("@/components/os/ClientLedgerModal"), { ssr: false });
const AiAdvisorPanel = dynamic(() => import("@/components/os/AiAdvisorPanel"), { ssr: false });
const ServicesMasterCard = dynamic(() => import("@/components/os/ServicesMasterCard"), { ssr: false });
const CreateInvoiceModal = dynamic(() => import("@/components/os/CreateInvoiceModal"), { ssr: false });
const TaxInvoiceModal = dynamic(() => import("@/components/os/TaxInvoiceModal"), { ssr: false });
const ActivitySheetView = dynamic(() => import("@/components/os/ActivitySheetView"), { ssr: false });
const StageMoveWhatsAppModal = dynamic(() => import("@/components/os/StageMoveWhatsAppModal"), { ssr: false });
import {
  Kanban,
  Calendar,
  Users,
  Plus,
  ExternalLink,
  Phone,
  LogOut,
  CheckCircle2,
  Clock,
  Sparkles,
  ArrowRight,
  HardDrive,
  ShieldCheck,
  Search,
  Filter,
  Lock,
  Mail,
  Eye,
  EyeOff,
  AlertCircle,
  AlertTriangle,
  FileText,
  DollarSign,
  Printer,
  Check,
  Send,
  Cloud,
  Truck,
  RefreshCw,
  FolderSync,
  Edit2,
  Trash2,
  Settings,
  Download,
  CalendarDays,
  Smartphone,
  Laptop,
  CheckCheck,
  XCircle,
  HelpCircle,
  UserCheck,
  Briefcase,
  ChevronRight,
  ChevronLeft,
  Bell,
  Volume2,
  VolumeX,
  History,
  MoreHorizontal,
  Globe,
  SkipForward,
  X,
} from "lucide-react";

// ─── RSE 8-Stage Production Kanban ──────────────────────────────────
const STAGES: {
  id: BookingStatus;
  label: string;
  stepNum: string;
  countColor: string;
  badgeBg: string;
  description: string;
}[] = [
  {
    id: "new_deposit_pending",
    stepNum: "૧",
    label: "નવું / ૫૦% એડવાન્સ",
    countColor: "bg-amber-100 text-amber-900 border-amber-300",
    badgeBg: "bg-amber-50 text-amber-800 border-amber-200",
    description: "સ્લોટ બુકિંગ - ડિપોઝીટ બાકી",
  },
  {
    id: "awaiting_footage",
    stepNum: "૨",
    label: "ડેટાની રાહમાં",
    countColor: "bg-blue-100 text-blue-900 border-blue-300",
    badgeBg: "bg-blue-50 text-blue-800 border-blue-200",
    description: "HDD કુરિયર કે ડ્રાઇવ લિંક",
  },
  {
    id: "in_selection_cut",
    stepNum: "૩",
    label: "સિલેક્શન અને કટ",
    countColor: "bg-indigo-100 text-indigo-900 border-indigo-300",
    badgeBg: "bg-indigo-50 text-indigo-800 border-indigo-200",
    description: "Premiere / FCPX Culling",
  },
  {
    id: "in_edit_polish",
    stepNum: "૪",
    label: "ફાઇનલ એડિટિંગ",
    countColor: "bg-purple-100 text-purple-900 border-purple-300",
    badgeBg: "bg-purple-50 text-purple-800 border-purple-200",
    description: "Color Grading & Sound",
  },
  {
    id: "preview_sent",
    stepNum: "૫",
    label: "પ્રિવ્યૂ Frame.io",
    countColor: "bg-pink-100 text-pink-900 border-pink-300",
    badgeBg: "bg-pink-50 text-pink-800 border-pink-200",
    description: "૭ દિવસનું કરેક્શન ટાઈમર",
  },
  {
    id: "in_revision",
    stepNum: "૬",
    label: "શનિવાર કરેક્શન",
    countColor: "bg-orange-100 text-orange-900 border-orange-300",
    badgeBg: "bg-orange-50 text-orange-800 border-orange-200",
    description: "ક્લાયન્ટ ફીડબેક કામ",
  },
  {
    id: "ready_for_final",
    stepNum: "૭",
    label: "આખરી ૫૦% બાકી",
    countColor: "bg-cyan-100 text-cyan-900 border-cyan-300",
    badgeBg: "bg-cyan-50 text-cyan-800 border-cyan-200",
    description: "બિલિંગ ક્લીયરન્સ",
  },
  {
    id: "delivered_done",
    stepNum: "૮",
    label: "ડિલિવર થયેલ ✅",
    countColor: "bg-emerald-100 text-emerald-900 border-emerald-300",
    badgeBg: "bg-emerald-50 text-emerald-800 border-emerald-200",
    description: "સંપૂર્ણ પૂર્ણ થયેલ",
  },
];

export default function RseOsPage() {
  const {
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
    lastSyncedAt,
  } = useApp();

  // Auth gate is enforced by server-verified login + HttpOnly signed session cookie + zero pre-login PII loading.
  // No query passkey backdoor is accepted.

  // Cloud Sync notification toast
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const handleManualSync = async () => {
    const res = await syncLiveBookings();
    if (res.success) {
      setSyncNotice(`✅ વેબસાઇટ પરથી ${res.count} સ્લોટ્સ લાઇવ સિન્ક થયા!`);
    } else {
      setSyncNotice(`⚠️ સિન્ક ચેતવણી: ${res.error || "કનેક્શન ચકાસો"}`);
    }
    setTimeout(() => setSyncNotice(null), 4000);
  };

  // Editor Workload Filter State
  const [selectedEditorFilter, setSelectedEditorFilter] = useState<string | null>(null);

  // Helper to generate 1-Click language-aware WhatsApp stage messages (Gujarati for Gujarat, English outside Gujarat / Foreign)
  const getWhatsAppStageMessage = (
    booking: Booking,
    stageId?: string,
    includePricing = true
  ): string => {
    const matchedClient = findClientByPhone(booking.phone);
    const effectiveBooking = stageId ? { ...booking, status: stageId as BookingStatus } : booking;
    return buildClientStatusWhatsAppMessage(effectiveBooking, {
      includeFinancials: includePricing,
      client: matchedClient,
    });
  };

  const getWhatsAppWorkLinkMessage = (booking: Booking, customLink?: string): string => {
    const matchedClient = findClientByPhone(booking.phone);
    const lang = resolveClientLanguage(booking, matchedClient);
    const studio = booking.studioOrClient || booking.coupleNames || "Client";
    const couple = booking.coupleNames || "Project";
    const code = booking.code || "RSE";
    const link = customLink || booking.frameIoLink || booking.onlineDriveLink || booking.rawLink || "";
    if (link) {
      if (lang === "en") {
        return `Namaste ${studio},\n\nYour project *${code}* (${couple}) preview/work link is ready!\n\n🔗 Work Link:\n${link}\n\nPlease review and share your feedback.\n- RSE | Post Production House`;
      }
      return `નમસ્તે ${studio} 🙏\n\nઆપના પ્રોજેક્ટ *${code}* (${couple}) નું કામ / પ્રિવ્યૂ તૈયાર છે!\n\n🔗 કામની લિંક:\n${link}\n\nકૃપા કરીને ચેક કરી આપનો પ્રતિભાવ જણાવશો.\n- RSE Post Production House`;
    }
    return getWhatsAppStageMessage(booking, undefined, false);
  };

  // Resolve WhatsApp Group Link either directly on booking OR from synced client profile
  const getClientWhatsAppGroupUrl = (booking: Booking): string | undefined => {
    if (booking.whatsappGroupUrl && booking.whatsappGroupUrl.trim()) {
      return booking.whatsappGroupUrl.trim();
    }
    const matchedClient = findClientByPhone(booking.phone);
    return matchedClient?.whatsappGroupUrl?.trim() || undefined;
  };

  // Auto-copy message & open WhatsApp Group (since chat.whatsapp.com URLs don't support ?text= param)
  const sendToWhatsAppGroup = (groupUrl: string, message: string) => {
    try {
      navigator.clipboard?.writeText(message).catch(() => {});
    } catch {}
    setSyncNotice("✓ મેસેજ કોપી થઈ ગયો છે! WhatsApp ગ્રુપમાં પેસ્ટ (Cmd+V) કરી Send દબાવો.");
    setTimeout(() => setSyncNotice(null), 5000);
    window.open(groupUrl, "_blank", "noopener,noreferrer");
  };

  // Direct Email for Foreign / Email Clients (Zoho SMTP)
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);
  const sendClientWorkLinkEmail = async (booking: Booking, workLinkOverride?: string) => {
    if (!booking.email) {
      setSyncNotice("⚠️ આ ક્લાયન્ટનું ઈમેઇલ એડ્રેસ ઉમેરેલ નથી.");
      setTimeout(() => setSyncNotice(null), 3500);
      return;
    }
    setSendingEmailId(booking.id);
    try {
      const workLink = workLinkOverride || booking.frameIoLink || booking.onlineDriveLink || booking.rawLink || "";
      const res = await fetch("/api/send-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "work_link_email",
          clientEmail: booking.email,
          bookingCode: booking.code,
          clientName: booking.coupleNames,
          studioName: booking.studioOrClient,
          deliveryDate: booking.deliveryDate,
          workLink,
        }),
      });
      if (res.ok) {
        logActivity({
          type: "email_sent",
          bookingId: booking.id,
          bookingCode: booking.code,
          clientName: booking.coupleNames,
          studioName: booking.studioOrClient,
          title: `ક્લાયન્ટને કામની લિંક Email મોકલાયો (${booking.code})`,
          detail: `${booking.email}${workLink ? ` · ${workLink}` : ""}`,
        });
        setSyncNotice(`✓ ${booking.email} પર કામની લિંક Email મોકલાયો!`);
      } else {
        setSyncNotice("⚠️ Email મોકલવામાં એરર આવ્યો.");
      }
    } catch {
      setSyncNotice("⚠️ નેટવર્ક એરર: Email મોકલાયો નહીં.");
    } finally {
      setSendingEmailId(null);
      setTimeout(() => setSyncNotice(null), 4000);
    }
  };

  // Notification Bell + Sound Alert State
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [showNotifPopover, setShowNotifPopover] = useState<boolean>(false);
  const [lastSeenNotifIso, setLastSeenNotifIso] = useState<string>(() => new Date().toISOString());
  const sessionBootIsoRef = useRef<string>(new Date().toISOString());
  const seenAlertIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    try {
      const savedSound = localStorage.getItem("rse_sound_alerts");
      if (savedSound === "false") setSoundEnabled(false);
      const savedSeen = localStorage.getItem("rse_last_seen_notif");
      if (savedSeen) setLastSeenNotifIso(savedSeen);
    } catch {}
  }, []);

  const getWhatsAppUrl = (
    phoneStr: string,
    message: string,
    region: "indian" | "foreign" = "indian"
  ): string => {
    return buildSafeWhatsAppUrl(phoneStr, message, region);
  };

  const logWhatsAppProgress = (
    booking: Booking,
    message: string,
    langOverride?: ClientLanguage
  ) => {
    if (langOverride && booking.clientLanguage !== langOverride) {
      updateBooking({ ...booking, clientLanguage: langOverride });
    }
    sendFootageReminder(booking.id, "whatsapp");
    logActivity({
      type: "whatsapp_sent",
      bookingId: booking.id,
      bookingCode: booking.code,
      clientName: booking.coupleNames,
      studioName: booking.studioOrClient,
      title: `WhatsApp અપડેટ મોકલાયો (${booking.code})`,
      detail: message.slice(0, 120),
    });
    setSyncNotice(`✓ ${booking.coupleNames} માટે WhatsApp સ્ટેટસ અપડેટ લૉગ થઈ ગયો!`);
    setTimeout(() => setSyncNotice(null), 3500);
  };

  const handleSkipSlotToDataWaiting = (booking: Booking) => {
    const todayIst = getIstTodayString();
    const msg = buildClientStatusWhatsAppMessage(
      { ...booking, status: "awaiting_footage", footageSkippedAt: new Date().toISOString() },
      { includeFinancials: false, client: findClientByPhone(booking.phone), todayIst }
    );
    const updated: Booking = {
      ...booking,
      status: "awaiting_footage",
      footageSkippedAt: new Date().toISOString(),
      footageSkippedCount: (booking.footageSkippedCount || 0) + 1,
      reminderHistory: [
        ...(booking.reminderHistory || []),
        {
          timestamp: `${todayIst}T18:00:00+05:30`,
          channel: "whatsapp",
          message: `Slot skipped to Data Waiting · ${msg.slice(0, 80)}`,
        },
      ],
    };
    updateBooking(updated);
    if (selectedBookingForDetails?.id === booking.id) {
      setSelectedBookingForDetails(updated);
    }
    logActivity({
      type: "status_changed",
      bookingId: booking.id,
      bookingCode: booking.code,
      clientName: booking.coupleNames,
      studioName: booking.studioOrClient,
      title: `સ્લોટ સ્કીપ → ડેટા વેઇટિંગ (${booking.code})`,
      detail: `${booking.slotDate} ના ફૂટેજ ન આવતા સીટ ખાલી કરી અને ક્લાયન્ટને જાણ કરી.`,
    });
    const url = buildSafeWhatsAppUrl(booking.phone, msg, booking.region);
    if (booking.phone && typeof window !== "undefined") {
      window.open(url, "_blank", "noopener,noreferrer");
    }
    setSyncNotice(`⚠️ ${booking.code} ને ડેટા વેઇટિંગમાં ખસેડી આજનો સ્લોટ ફ્રી કર્યો!`);
    setTimeout(() => setSyncNotice(null), 4000);
  };

  // Login form state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Inline Leave Review edit state (replaces browser prompt())
  const [reviewingLeave, setReviewingLeave] = useState<{
    id: string;
    action: "approved" | "rejected";
    note: string;
  } | null>(null);

  // Apple device view mode: "mac" (Desktop Workstation) vs "iphone" (iOS Mobile)
  const [devicePreviewMode, setDevicePreviewMode] = useState<"mac" | "iphone">("mac");

  // Admin Navigation Tabs:
  // "kanban" (Work Pipeline) | "calendar" (All Bookings & Slots) | "invoices" (Billing Archive) | "staff" (Editors) | "settings" (Backup & Pricing)
  const [adminTab, setAdminTab] = useState<
    "kanban" | "calendar" | "invoices" | "staff" | "settings" | "leaves" | "clients" | "my_desk" | "ai_advisor" | "activity"
  >("kanban");
  const [calendarSubView, setCalendarSubView] = useState<"month" | "list">("month");
  const [selectedClientForLedger, setSelectedClientForLedger] = useState<Client | null>(null);
  const kanbanScrollRef = useRef<HTMLDivElement | null>(null);

  // Quick Add Service inline inside New Booking Modal + Client Correction note input
  const [showQuickServiceInModal, setShowQuickServiceInModal] = useState(false);
  const [quickSrvName, setQuickSrvName] = useState("");
  const [quickSrvUnit, setQuickSrvUnit] = useState<"UNT" | "MIN" | "HRS" | "REEL">("UNT");
  const [quickSrvRate, setQuickSrvRate] = useState("5000");
  const [quickSrvDays, setQuickSrvDays] = useState("4");
  const [quickCorrectionNote, setQuickCorrectionNote] = useState("");
  const [digestStatusMsg, setDigestStatusMsg] = useState<string | null>(null);
  const [isSendingDigest, setIsSendingDigest] = useState(false);

  // Invoices & Billing Archive State
  const [selectedInvoiceForView, setSelectedInvoiceForView] = useState<Invoice | null>(null);
  const [invoiceModalBooking, setInvoiceModalBooking] = useState<Booking | null>(null);
  const [showNewInvoiceModal, setShowNewInvoiceModal] = useState(false);
  const [invoiceSearchQuery, setInvoiceSearchQuery] = useState("");
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<"all" | "unpaid" | "partially_paid" | "paid">("all");

  // Booking Register Filter in Calendar tab:
  const [bookingStatusFilter, setBookingStatusFilter] = useState<
    "all" | "urgent" | "active" | "awaiting" | "done"
  >("all");

  // Employee Navigation Tabs:
  // "tasks" | "punch" | "leave" | "salary"
  const [employeeTab, setEmployeeTab] = useState<"tasks" | "punch" | "leave" | "salary">("tasks");

  // Drag and Drop & Live Stage-Move WhatsApp Prompt State
  const [draggedBookingId, setDraggedBookingId] = useState<string | null>(null);
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);
  const [autoWaPromptOnMove, setAutoWaPromptOnMove] = useState<boolean>(true);
  const [pendingStageWhatsApp, setPendingStageWhatsApp] = useState<{
    booking: Booking;
    previousStatus?: BookingStatus;
  } | null>(null);

  useEffect(() => {
    try {
      const savedPref = localStorage.getItem("rse_auto_wa_on_move");
      if (savedPref === "false") setAutoWaPromptOnMove(false);
    } catch {}
  }, []);

  // Date badge helper function (Strictly IST)
  const getDateStatus = (slotDateStr: string, _deliveryDateStr: string) => {
    const today = getIstTodayString();
    const tomorrow = addDaysYmd(today, 1);

    if (slotDateStr === today) {
      return { label: "🔴 આજે સ્લોટ (Today)", badge: "bg-red-100 text-red-900 border-red-300 font-bold" };
    }
    if (slotDateStr === tomorrow) {
      return { label: "🟠 આવતીકાલે (Tomorrow)", badge: "bg-amber-100 text-amber-900 border-amber-300 font-bold" };
    }
    if (slotDateStr < today) {
      return { label: `⚠️ પાછલી તારીખ: ${slotDateStr}`, badge: "bg-red-50 text-red-800 border-red-200 font-bold" };
    }
    return { label: `🗓️ સ્લોટ: ${slotDateStr}`, badge: "bg-[#F8F7F4] text-[#1C1C1E] border-[#E5E5EA]" };
  };

  // Modals & Quick Slot validation states
  const [showNewBookingModal, setShowNewBookingModal] = useState(false);
  const [formClientLanguage, setFormClientLanguage] = useState<"auto" | ClientLanguage>("auto");
  const [bookingModalError, setBookingModalError] = useState<string | null>(null);
  const [bookingConflictList, setBookingConflictList] = useState<
    { code: string; coupleNames: string }[]
  >([]);
  const [forceSdeOverride, setForceSdeOverride] = useState(false);
  const [showMobileMoreSheet, setShowMobileMoreSheet] = useState(false);
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [showLeaveApplyModal, setShowLeaveApplyModal] = useState(false);
  const [selectedBookingForDetails, setSelectedBookingForDetails] = useState<Booking | null>(null);
  const [selectedStaffForSlip, setSelectedStaffForSlip] = useState<StaffMember | null>(null);
  const [rescheduleModalBooking, setRescheduleModalBooking] = useState<Booking | null>(null);
  const [frameIoInputModalBooking, setFrameIoInputModalBooking] = useState<Booking | null>(null);
  const [tempFrameIoLink, setTempFrameIoLink] = useState("");
  const [editingClientWhatsApp, setEditingClientWhatsApp] = useState<{
    id: string;
    studioName: string;
    url: string;
  } | null>(null);
  const [clientSearchQuery, setClientSearchQuery] = useState("");
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);

  // Booking Edit Mode State (Admin Editable Cards)
  const [isEditingBooking, setIsEditingBooking] = useState(false);
  const [editFormData, setEditFormData] = useState<Booking | null>(null);
  const [editSuccessMsg, setEditSuccessMsg] = useState<string | null>(null);

  // Smart Pricing & Duration Calculator State
  const [calcDurationInput, setCalcDurationInput] = useState("");
  const [calcQuantity, setCalcQuantity] = useState(1);
  const [calcSelectedService, setCalcSelectedService] = useState("in_wedding_highlight");
  const [calcFeedback, setCalcFeedback] = useState<string | null>(null);

  const handleApplyCalculatedPriceToEdit = (serviceId: string, durationStr: string, qty: number = 1) => {
    if (!editFormData) return;
    const liveSrv = services.find((s) => s.id === serviceId);
    const liveRate = liveSrv?.ratePerMinute || liveSrv?.ratePerHour || liveSrv?.basePriceINR;
    const res = calculateRsePrice(serviceId, durationStr, qty, liveRate);
    if (res.totalAmount > 0) {
      setEditFormData({
        ...editFormData,
        pricing: {
          ...(editFormData.pricing || {
            currency: "INR",
            advancePaid: true,
            finalPaid: false,
          }),
          totalAmount: res.totalAmount,
          advanceAmount: res.advanceAmount,
          finalAmount: res.finalAmount,
        },
      });
      setCalcFeedback(`✓ ${res.breakdownText}`);
    }
  };

  const startEditingBooking = (booking: Booking) => {
    setEditFormData({ ...booking });
    setIsEditingBooking(true);
    setEditSuccessMsg(null);
    setCalcFeedback(null);
    setCalcDurationInput("");
  };

  const handleSaveBookingEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFormData) return;
    const cleanPhone = convertIndicDigitsToAscii(editFormData.phone || "");
    const updated: Booking = {
      ...editFormData,
      phone: cleanPhone,
    };
    updateBooking(updated);
    setSelectedBookingForDetails(updated);
    setIsEditingBooking(false);
    setEditSuccessMsg("✓ બુકિંગ વિગતો સફળતાપૂર્વક સાચવવામાં આવી!");
    setTimeout(() => setEditSuccessMsg(null), 3500);
  };

  const handleDeleteBooking = (id: string, code: string, couple: string) => {
    setConfirmDialog({
      title: "બુકિંગ સ્લોટ ડિલીટ કરો?",
      message: `શું તમે ખરેખર ${code} (${couple}) સ્લોટ કાયમ માટે હટાવવા માંગો છો?`,
      confirmLabel: "હા, ડિલીટ કરો",
      onConfirm: () => {
        deleteBooking(id);
        setSelectedBookingForDetails(null);
        setIsEditingBooking(false);
      },
    });
  };

  // Search and Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [regionFilter, setRegionFilter] = useState<"all" | "indian" | "foreign">("all");

  // New Booking form state
  const [formCouple, setFormCouple] = useState("");
  const [formStudio, setFormStudio] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formRegion, setFormRegion] = useState<"indian" | "foreign">("indian");
  const [formSlotDate, setFormSlotDate] = useState("2026-11-19");
  const [formDeliveryDate, setFormDeliveryDate] = useState("2026-11-24");
  const [formPackage, setFormPackage] = useState("Birthday Highlight (બર્થડે હાઇલાઇટ)");
  const [formAssignedTo, setFormAssignedTo] = useState("");
  const [formDeliveryMethod, setFormDeliveryMethod] = useState<"courier" | "online">("online");
  const [formRawLink, setFormRawLink] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formPrice, setFormPrice] = useState(4500);
  const [formAdvanceAmount, setFormAdvanceAmount] = useState<number>(1000);
  const [formAdvancePaid, setFormAdvancePaid] = useState<boolean>(false);
  const [formClientDays, setFormClientDays] = useState<number>(4);
  const [formUnits, setFormUnits] = useState<number>(1);
  const [formUnitRate, setFormUnitRate] = useState<number>(4500);
  const [formUnitLabel, setFormUnitLabel] = useState<string>("યુનિટ");

  // Extra quick Indian event templates not in master booking packages
  const INDIAN_QUICK_PACKAGES: { name: string; price: number; editorDays: number; clientDays: number }[] = [
    { name: "Birthday Highlight (બર્થડે હાઇલાઇટ)", price: 4500, editorDays: 2, clientDays: 5 },
    { name: "Event Highlight (કોઈપણ ઇવેન્ટ હાઇલાઇટ)", price: 5000, editorDays: 2, clientDays: 5 },
    { name: "Pre-Wedding Film (પ્રી-વેડિંગ ફિલ્મ)", price: 7500, editorDays: 3, clientDays: 5 },
    { name: "Engagement / Ring Ceremony (સગાઈ સેરેમની)", price: 5000, editorDays: 2, clientDays: 5 },
    { name: "Baby Shower / Shrimant (શ્રીમંત / બેબી શાવર)", price: 4500, editorDays: 2, clientDays: 5 },
  ];

  // Helper: Calculate forward delivery date using working days (skips Sundays, Holidays + online buffer)
  const calculateDefaultDeliveryDate = (
    dateStr: string,
    days = 5,
    method: "courier" | "online" = formDeliveryMethod,
    serviceId = "manual_custom"
  ) => calculateDeliveryDate(serviceId, dateStr, method, Math.max(0, Math.round(days)));

  // Services filtered automatically for the currently selected Region (Indian vs Foreign)
  const activeRegionServices = services.filter((s) => s.region === formRegion);

  // Apply package defaults (price, 50% advance, turnaround days & auto delivery date)
  const applyPackageSelection = (
    pkgName: string,
    targetRegion: "indian" | "foreign",
    slotDateStr: string,
    deliveryMethodOverride?: "courier" | "online"
  ) => {
    const activeMethod = deliveryMethodOverride || formDeliveryMethod;
    setFormPackage(pkgName);
    const matchedMaster = services.find((s) => s.region === targetRegion && s.name === pkgName);
    if (matchedMaster) {
      const rateRaw =
        matchedMaster.pricingType === "per_minute" && matchedMaster.ratePerMinute
          ? matchedMaster.ratePerMinute
          : matchedMaster.pricingType === "per_hour" && matchedMaster.ratePerHour
          ? matchedMaster.ratePerHour
          : matchedMaster.basePriceINR || 0;
      const defaultUnits = matchedMaster.pricingType === "per_minute" ? 4 : 1;
      const unitRate =
        targetRegion === "indian" ? rateRaw : Math.round((rateRaw || 0) / 85);
      const price = Math.round(defaultUnits * unitRate);
      const unitLbl =
        matchedMaster.pricingType === "per_minute"
          ? "મિનિટ"
          : matchedMaster.pricingType === "per_hour"
          ? "કલાક"
          : matchedMaster.category === "reel"
          ? "રીલ"
          : "યુનિટ";
      const days = matchedMaster.clientDays ?? 5;
      setFormUnits(defaultUnits);
      setFormUnitRate(unitRate);
      setFormUnitLabel(unitLbl);
      setFormPrice(price);
      setFormAdvanceAmount(Math.round(price / 2));
      setFormClientDays(days);
      setFormDeliveryDate(
        calculateDefaultDeliveryDate(slotDateStr, days, activeMethod, matchedMaster.id)
      );
      return;
    }
    const quickEv =
      targetRegion === "indian"
        ? INDIAN_QUICK_PACKAGES.find((q) => q.name === pkgName)
        : undefined;
    if (quickEv) {
      setFormUnits(1);
      setFormUnitRate(quickEv.price);
      setFormUnitLabel("પ્રોજેક્ટ");
      setFormPrice(quickEv.price);
      setFormAdvanceAmount(Math.round(quickEv.price / 2));
      setFormClientDays(quickEv.clientDays);
      setFormDeliveryDate(calculateDefaultDeliveryDate(slotDateStr, quickEv.clientDays, activeMethod));
      return;
    }
    const fallbackPrice = targetRegion === "foreign" ? 300 : 5000;
    setFormUnits(1);
    setFormUnitRate(fallbackPrice);
    setFormUnitLabel("યુનિટ");
    setFormPrice(fallbackPrice);
    setFormAdvanceAmount(Math.round(fallbackPrice / 2));
    setFormClientDays(5);
    setFormDeliveryDate(calculateDefaultDeliveryDate(slotDateStr, 5, activeMethod));
  };

  // Switch Region (Indian <-> Foreign) and immediately load that region's services
  const handleRegionChange = (nextRegion: "indian" | "foreign") => {
    setFormRegion(nextRegion);
    const nextList = services.filter((s) => s.region === nextRegion);
    // Prefer first paid service for Foreign (skip Free Trial as default unless needed), else first item
    const preferred =
      nextRegion === "foreign"
        ? nextList.find((s) => !s.isFreeDemo) || nextList[0]
        : nextList[0];
    if (preferred) {
      applyPackageSelection(preferred.name, nextRegion, formSlotDate);
    } else {
      applyPackageSelection("Other / Custom Project (અન્ય પ્રોજેક્ટ)", nextRegion, formSlotDate);
    }
  };

  // Helper: Open Quick Booking modal with current IST date & auto-calculated delivery
  const openNewBookingModal = () => {
    const todayStr = getIstTodayString();
    const indianFirst = services.find((s) => s.region === "indian");

    setFormCouple("");
    setFormStudio("");
    setFormPhone("");
    setFormEmail("");
    setFormRegion("indian");
    setFormClientLanguage("auto");
    setBookingModalError(null);
    setBookingConflictList([]);
    setForceSdeOverride(false);
    setFormSlotDate(todayStr);
    if (indianFirst) {
      applyPackageSelection(indianFirst.name, "indian", todayStr, formDeliveryMethod);
    } else {
      setFormClientDays(5);
      setFormDeliveryDate(calculateDefaultDeliveryDate(todayStr, 5, formDeliveryMethod));
      setFormPackage("Birthday Highlight (બર્થડે હાઇલાઇટ)");
      setFormPrice(4500);
      setFormAdvanceAmount(2250);
    }
    setFormAdvancePaid(false);
    setFormAssignedTo("");
    setFormRawLink("");
    setFormNotes("");
    setShowNewBookingModal(true);
  };

  // Helper: Open New Booking Modal pre-filled with a specific clicked Calendar Date
  const openNewBookingForDate = (dateStr: string) => {
    const indianFirst = services.find((s) => s.region === "indian");
    setFormCouple("");
    setFormStudio("");
    setFormPhone("");
    setFormEmail("");
    setFormRegion("indian");
    setFormClientLanguage("auto");
    setBookingModalError(null);
    setBookingConflictList([]);
    setForceSdeOverride(false);
    setFormSlotDate(dateStr);
    if (indianFirst) {
      applyPackageSelection(indianFirst.name, "indian", dateStr, formDeliveryMethod);
    } else {
      setFormClientDays(5);
      setFormDeliveryDate(calculateDefaultDeliveryDate(dateStr, 5, formDeliveryMethod));
    }
    setFormAdvancePaid(false);
    setFormAssignedTo("");
    setFormRawLink("");
    setFormNotes("");
    setShowNewBookingModal(true);
  };

  // Helper: Repeat Slot for existing Client (pre-fills Studio, Phone, Email, Region while keeping independent dated slot)
  const openNewBookingForClient = (client: Client) => {
    const todayStr = getIstTodayString();
    const targetRegion: "indian" | "foreign" = client.region === "foreign" ? "foreign" : "indian";
    const firstPkg = services.find((s) => s.region === targetRegion && !s.isFreeDemo) || services.find((s) => s.region === targetRegion);

    setFormCouple("");
    setFormStudio(client.studioName === "ડાયરેક્ટ ક્લાયન્ટ" ? "" : client.studioName);
    setFormPhone(client.phone || "");
    setFormEmail(client.email || "");
    setFormRegion(targetRegion);
    setFormClientLanguage(targetRegion === "foreign" ? "en" : "auto");
    setBookingModalError(null);
    setBookingConflictList([]);
    setForceSdeOverride(false);
    setFormSlotDate(todayStr);
    if (firstPkg) {
      applyPackageSelection(firstPkg.name, targetRegion, todayStr, formDeliveryMethod);
    } else {
      setFormClientDays(5);
      setFormDeliveryDate(calculateDefaultDeliveryDate(todayStr, 5, formDeliveryMethod));
    }
    setFormAdvancePaid(false);
    setFormAssignedTo("");
    setFormRawLink("");
    setFormNotes("");
    setShowNewBookingModal(true);
  };

  // Helper: Auto-advance delivery date when slot date or delivery method changes
  const handleFormSlotDateChange = (newDate: string) => {
    setFormSlotDate(newDate);
    if (newDate) {
      const matched = services.find((s) => s.region === formRegion && s.name === formPackage);
      const quickEv = INDIAN_QUICK_PACKAGES.find((q) => q.name === formPackage);
      const days = formClientDays || matched?.clientDays || quickEv?.clientDays || 5;
      setFormDeliveryDate(
        calculateDefaultDeliveryDate(newDate, days, formDeliveryMethod, matched?.id || "manual_custom")
      );
    }
  };

  const handleFormDeliveryMethodChange = (nextMethod: "courier" | "online") => {
    setFormDeliveryMethod(nextMethod);
    if (formSlotDate) {
      const matched = services.find((s) => s.region === formRegion && s.name === formPackage);
      const quickEv = INDIAN_QUICK_PACKAGES.find((q) => q.name === formPackage);
      const days = formClientDays || matched?.clientDays || quickEv?.clientDays || 5;
      setFormDeliveryDate(
        calculateDefaultDeliveryDate(formSlotDate, days, nextMethod, matched?.id || "manual_custom")
      );
    }
  };

  // New Staff & Permission Editor state
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffEmail, setNewStaffEmail] = useState("");
  const [newStaffPassword, setNewStaffPassword] = useState("");
  const [newStaffRole, setNewStaffRole] = useState<Role>("editor");
  const [newStaffSalary, setNewStaffSalary] = useState(45000);
  const [newStaffPhone, setNewStaffPhone] = useState("");
  const [newStaffPermissions, setNewStaffPermissions] = useState<StaffPermissions>(() =>
    getRoleDefaultPermissions("editor")
  );
  const [editingStaffMember, setEditingStaffMember] = useState<StaffMember | null>(null);

  // New Leave form state
  const [leaveStartDate, setLeaveStartDate] = useState("2026-11-16");
  const [leaveEndDate, setLeaveEndDate] = useState("2026-11-17");
  const [leaveDays, setLeaveDays] = useState(2);
  const [leaveType, setLeaveType] = useState<LeaveType>("casual");
  const [leaveReason, setLeaveReason] = useState("");

  // Settings: New holiday
  const [newHolidayDate, setNewHolidayDate] = useState("");
  const [newHolidayName, setNewHolidayName] = useState("");

  // Settings: Cloud Database (MongoDB)
  const [mongoUriInput, setMongoUriInput] = useState("");
  const [dbStatus, setDbStatus] = useState<{
    configured: boolean;
    connected: boolean;
    type: string;
    message: string;
    totalBookingsInCloud?: number;
  } | null>(null);
  const [isSavingDb, setIsSavingDb] = useState(false);
  const [dbMessage, setDbMessage] = useState<string | null>(null);
  const [showIosInstallPrompt, setShowIosInstallPrompt] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Register Service Worker, iOS Install Banner & Desktop Keyboard Shortcuts (Cmd+N, Cmd+K)
  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const ua = window.navigator.userAgent || "";
    const isIos = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    if (isIos && !isStandalone && !localStorage.getItem("rse_ios_banner_dismissed")) {
      setShowIosInstallPrompt(true);
    }

    const handleOsAction = (evt: Event) => {
      const action = (evt as CustomEvent).detail;
      const curPerms = getEffectivePermissions(currentUser);
      if (action === "new-booking" && curPerms.canCreateBooking) {
        openNewBookingModal();
      } else if (action === "focus-search") {
        setAdminTab("kanban");
        setTimeout(() => searchInputRef.current?.focus(), 50);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAdminTab("kanban");
        setTimeout(() => searchInputRef.current?.focus(), 50);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "n") {
        if (getEffectivePermissions(currentUser).canCreateBooking) {
          e.preventDefault();
          openNewBookingModal();
        }
      }
    };

    window.addEventListener("rse-os-action", handleOsAction);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("rse-os-action", handleOsAction);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [currentUser]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setLoginError(null);
    const cleanEmail = loginEmail.trim();
    if (!cleanEmail || !loginPassword) {
      setLoginError("⚠️ કૃપા કરીને ઈમેઈલ અને પાસવર્ડ બંને દાખલ કરો.");
      return;
    }
    setIsLoggingIn(true);
    try {
      const res = await login(cleanEmail, loginPassword);
      if (!res.success) {
        setLoginError(res.error || "ખોટો ઈમેઈલ અથવા પાસવર્ડ.");
      } else {
        setLoginPassword("");
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Add Staff Submit
  const handleCreateStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffName.trim() || !newStaffEmail.trim() || !newStaffPassword.trim()) return;

    addStaff({
      name: newStaffName.trim(),
      email: newStaffEmail.trim(),
      password: newStaffPassword.trim(),
      role: newStaffRole,
      baseSalary: Number(newStaffSalary) || 30000,
      phone: newStaffPhone.trim() || undefined,
      isActive: true,
      permissions: { ...newStaffPermissions },
    });

    setNewStaffName("");
    setNewStaffEmail("");
    setNewStaffPassword("");
    setNewStaffPhone("");
    setNewStaffRole("editor");
    setNewStaffPermissions(getRoleDefaultPermissions("editor"));
    setShowAddStaffModal(false);
  };

  // Save Staff Permissions & Details Submit
  const handleSaveStaffEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaffMember) return;
    updateStaff(editingStaffMember.id, {
      name: editingStaffMember.name.trim(),
      email: editingStaffMember.email.trim(),
      password: editingStaffMember.password,
      role: editingStaffMember.role,
      baseSalary: Number(editingStaffMember.baseSalary) || 0,
      phone: editingStaffMember.phone,
      isActive: editingStaffMember.isActive,
      permissions: editingStaffMember.permissions,
    });
    setSyncNotice(`✅ ${editingStaffMember.name} ની પરમિશન અને વિગતો સેવ થઈ ગઈ!`);
    setTimeout(() => setSyncNotice(null), 3500);
    setEditingStaffMember(null);
  };

  // Submit Leave Request
  const handleLeaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !leaveReason.trim()) return;

    submitLeaveRequest({
      staffId: currentUser.id,
      startDate: leaveStartDate,
      endDate: leaveEndDate,
      totalDays: Number(leaveDays) || 1,
      reason: leaveReason.trim(),
      type: leaveType,
    });

    setLeaveReason("");
    setShowLeaveApplyModal(false);
  };

  // Add Booking Submit (with unified multi-day range & Same Day Edit validation + server code sync)
  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingBooking || !formCouple.trim()) return;

    setBookingModalError(null);
    setBookingConflictList([]);

    const matchedService = services.find(
      (s) => s.region === formRegion && s.name === formPackage
    );
    const isSdeRequest =
      isSameDayEditServiceId(matchedService?.id) ||
      formPackage.toLowerCase().includes("same day edit");
    const durationDays = isSdeRequest ? 1 : matchedService?.editorDays || 3;

    const rangeCheck = validateBookingSlotRange({
      slotDate: formSlotDate,
      editorDays: durationDays,
      isSdeRequest,
      bookings,
      holidays,
    });

    if (!rangeCheck.available && !forceSdeOverride) {
      setBookingModalError(rangeCheck.reason);
      setBookingConflictList(
        rangeCheck.conflictingBookings.map((c) => ({
          code: c.code,
          coupleNames: c.coupleNames,
        }))
      );
      return;
    }

    setIsSubmittingBooking(true);

    const totalAmt = Number(formPrice) || 0;
    const rawAdv = Number(formAdvanceAmount);
    const advance =
      Number.isFinite(rawAdv) && String(formAdvanceAmount).trim() !== ""
        ? Math.max(0, rawAdv)
        : Math.round(totalAmt / 2);
    const finalAmt = Math.max(0, totalAmt - advance);

    const initialPayments =
      formAdvancePaid && advance > 0
        ? [
            {
              id: `pay_init_${Date.now()}`,
              date: getIstTodayString(),
              amount: advance,
              mode: "Advance",
              type: "advance" as const,
              note: "Booking Advance",
            },
          ]
        : [];

    const bookingPayload: Omit<Booking, "id" | "code" | "createdAt"> & {
      forceSdeOverride?: boolean;
    } = {
      source: "manual",
      region: formRegion,
      customerType: "existing",
      clientLanguage: formClientLanguage === "auto" ? undefined : formClientLanguage,
      coupleNames: formCouple.trim(),
      studioOrClient: formStudio.trim() || "ડાયરેક્ટ ક્લાયન્ટ",
      phone: formPhone.trim(),
      email: formEmail.trim(),
      eventDate: formSlotDate,
      slotDate: formSlotDate,
      deliveryDate: formDeliveryDate,
      serviceId: matchedService?.id || "manual_custom",
      packageType: formPackage,
      editorDays: durationDays,
      clientDays: formClientDays ?? matchedService?.clientDays ?? 5,
      deliveryMethod: formDeliveryMethod,
      rawLink: formRawLink.trim() || "https://drive.google.com/sample",
      notes: formNotes.trim(),
      assignedTo: formAssignedTo || undefined,
      pricing: {
        totalAmount: totalAmt,
        advanceAmount: advance,
        finalAmount: finalAmt,
        advancePaid: formAdvancePaid,
        finalPaid: false,
        currency: formRegion === "foreign" ? "USD" : "INR",
        payments: initialPayments,
      },
      status: formAdvancePaid ? "awaiting_footage" : "new_deposit_pending",
      ...(forceSdeOverride && isSuperAdmin ? { forceSdeOverride: true } : {}),
    };

    try {
      const created = await addBookingSynced(bookingPayload);
      syncLiveBookings().catch(() => {});

      // Dispatch Zoho confirmation email if client email provided
      if (formEmail.trim()) {
        fetch("/api/send-confirmation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "confirmation",
            bookingCode: created.code,
            clientEmail: formEmail.trim(),
            clientName: created.coupleNames,
            studioName: created.studioOrClient,
            phone: created.phone,
            slotDate: created.slotDate,
            deliveryDate: created.deliveryDate,
            clientDays: created.clientDays,
            packageName: created.packageType,
            region: created.region,
            pricing: created.pricing,
            deliveryMethod: created.deliveryMethod,
            rawLink: created.rawLink,
            notes: created.notes,
          }),
        }).catch(() => {});
      }

      // Dispatch Zoho assignment email if editor assigned at creation
      const assignedStaffObj = formAssignedTo
        ? staff.find((s) => s.id === formAssignedTo)
        : undefined;
      if (assignedStaffObj?.email) {
        fetch("/api/send-confirmation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "task_assigned",
            clientEmail: assignedStaffObj.email,
            editorEmail: assignedStaffObj.email,
            editorName: assignedStaffObj.name,
            bookingCode: created.code,
            clientName: created.coupleNames,
            studioName: created.studioOrClient,
            packageName: created.packageType,
            slotDate: created.slotDate,
            deliveryDate: created.deliveryDate,
            rawLink: created.rawLink,
            notes: created.notes,
          }),
        }).catch(() => {});
      }

      setFormCouple("");
      setFormStudio("");
      setFormPhone("");
      setFormEmail("");
      setFormRawLink("");
      setFormNotes("");
      setFormAssignedTo("");
      setForceSdeOverride(false);
      setBookingModalError(null);
      setBookingConflictList([]);
      setShowNewBookingModal(false);
      setSyncNotice(
        assignedStaffObj?.email
          ? `✓ ${created.code} સેવ થયો અને ${assignedStaffObj.name.split(" ")[0]} ને ઈમેઈલ મોકલાયો!`
          : `✓ સ્લોટ ${created.code} ઉમેરાયો અને ક્લાયન્ટ ડિરેક્ટરી સિંક થઈ!`
      );
      setTimeout(() => setSyncNotice(null), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "સ્લોટ સેવ કરવામાં એરર આવ્યો.";
      setBookingModalError(msg);
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  // Active User Effective Permissions (Computed safely)
  const currentPerms = useMemo(() => getEffectivePermissions(currentUser), [currentUser]);
  const isSuperAdmin = isSuperAdminUser(currentUser);

  useEffect(() => {
    if (!currentUser || !activities.length) return;
    const fresh = activities.filter(
      (a) => a.createdAt > sessionBootIsoRef.current && !seenAlertIdsRef.current.has(a.id)
    );
    if (fresh.length === 0) return;

    fresh.forEach((a) => seenAlertIdsRef.current.add(a.id));
    const latest = fresh[0];
    const isRelevant =
      currentPerms.canViewAllBookings ||
      latest.targetStaffId === currentUser.id ||
      latest.actorId === currentUser.id;
    if (!isRelevant) return;

    const kind =
      latest.type === "booking_created"
        ? "booking"
        : latest.type === "task_assigned"
        ? "assign"
        : latest.type === "work_link_added" || latest.type === "revision_logged"
        ? "link"
        : "default";

    if (soundEnabled) {
      playStudioNotificationSound(kind);
    }
    if (latest.actorId !== currentUser.id) {
      showBrowserNotification(latest.title, latest.detail || latest.clientName || "");
      setSyncNotice(`🔔 ${latest.title}`);
      setTimeout(() => setSyncNotice(null), 4500);
    }
  }, [activities, currentUser, currentPerms.canViewAllBookings, soundEnabled]);

  const unreadNotifCount = useMemo(() => {
    if (!currentUser) return 0;
    return activities.filter((a) => {
      const visible =
        currentPerms.canViewAllBookings ||
        a.targetStaffId === currentUser.id ||
        a.actorId === currentUser.id;
      return visible && a.createdAt > lastSeenNotifIso;
    }).length;
  }, [activities, currentUser, currentPerms.canViewAllBookings, lastSeenNotifIso]);

  // Current IST Date & Year-Month ("YYYY-MM") for isolating editor workload strictly to current month + 3-day prep lookahead
  const todayIstStr = getIstTodayString();
  const currentMonthYm = todayIstStr.slice(0, 7);

  const isCurrentOrPastMonthTask = (b: Booking): boolean => {
    const slotYmd = b.slotDate || b.eventDate || "";
    const ym = slotYmd.slice(0, 7);
    if (!ym) return true;
    const lookaheadLimit = addDaysYmd(todayIstStr, 3);
    return ym <= currentMonthYm || slotYmd <= lookaheadLimit;
  };

  // Filtered Bookings for Workspace (Respects canViewAllBookings + current-month editor isolation!)
  const filteredBookings = useMemo(() => {
    return bookings
      .filter((b) => {
        if (!currentPerms.canViewAllBookings && currentUser) {
          if (b.assignedTo !== currentUser.id) return false;
          if (!isCurrentOrPastMonthTask(b)) return false;
        }
        const couple = (b.coupleNames || "").toLowerCase();
        const studio = (b.studioOrClient || "").toLowerCase();
        const code = (b.code || "").toLowerCase();
        const phone = currentPerms.canViewClientContacts ? (b.phone || "") : "";
        const query = searchQuery.toLowerCase();

        const matchQuery =
          couple.includes(query) ||
          studio.includes(query) ||
          code.includes(query) ||
          phone.includes(searchQuery);
        const matchRegion = regionFilter === "all" || b.region === regionFilter;
        const matchEditor = !selectedEditorFilter || b.assignedTo === selectedEditorFilter;
        return matchQuery && matchRegion && matchEditor;
      })
      .sort((a, b) => new Date(a.slotDate || 0).getTime() - new Date(b.slotDate || 0).getTime());
  }, [bookings, searchQuery, regionFilter, selectedEditorFilter, currentPerms.canViewAllBookings, currentPerms.canViewClientContacts, currentUser, currentMonthYm]);

  // Filtered Bookings for Complete Register View (Respects canViewAllBookings + current-month editor isolation!)
  const filteredCalendarBookings = useMemo(() => {
    const today = getIstTodayString();
    const tomorrow = addDaysYmd(today, 1);

    return bookings
      .filter((b) => {
        if (!currentPerms.canViewAllBookings && currentUser) {
          if (b.assignedTo !== currentUser.id) return false;
          if (!isCurrentOrPastMonthTask(b)) return false;
        }
        const couple = (b.coupleNames || "").toLowerCase();
        const studio = (b.studioOrClient || "").toLowerCase();
        const code = (b.code || "").toLowerCase();
        const phone = currentPerms.canViewClientContacts ? (b.phone || "") : "";
        const query = searchQuery.toLowerCase();

        const matchQuery =
          couple.includes(query) ||
          studio.includes(query) ||
          code.includes(query) ||
          phone.includes(searchQuery);

        if (!matchQuery) return false;

        if (bookingStatusFilter === "urgent") {
          return b.slotDate === today || b.slotDate === tomorrow;
        }
        if (bookingStatusFilter === "active") {
          return (
            b.status === "in_selection_cut" ||
            b.status === "in_edit_polish" ||
            b.status === "in_revision" ||
            b.status === "preview_sent"
          );
        }
        if (bookingStatusFilter === "awaiting") {
          return b.status === "awaiting_footage";
        }
        if (bookingStatusFilter === "done") {
          return b.status === "delivered_done";
        }
        return true;
      })
      .sort((a, b) => new Date(a.slotDate || 0).getTime() - new Date(b.slotDate || 0).getTime());
  }, [bookings, searchQuery, bookingStatusFilter, currentPerms.canViewAllBookings, currentPerms.canViewClientContacts, currentUser, currentMonthYm]);

  // Employee tasks hook: active current-month/carry-overs + current month delivered history; hides archived prior-month completed jobs
  const myTasks = useMemo(() => {
    if (!currentUser) return [];
    return bookings
      .filter(
        (b) =>
          b.assignedTo === currentUser.id &&
          isCurrentOrPastMonthTask(b) &&
          (b.status !== "delivered_done" || (b.slotDate || "").slice(0, 7) === currentMonthYm)
      )
      .sort((a, b) => new Date(a.deliveryDate || 0).getTime() - new Date(b.deliveryDate || 0).getTime());
  }, [bookings, currentUser?.id, currentMonthYm, todayIstStr]);

  const myAdvanceFutureTasksCount = useMemo(() => {
    if (!currentUser) return 0;
    return bookings.filter(
      (b) => b.assignedTo === currentUser.id && !isCurrentOrPastMonthTask(b)
    ).length;
  }, [bookings, currentUser?.id, currentMonthYm]);

  // Download System Backup (JSON — includes full invoices & activity history)
  const handleDownloadBackup = () => {
    const backupData = {
      exportedAt: new Date().toISOString(),
      studio: "RSE Post Production House, Gandhinagar",
      version: "Apple Edition 2.1",
      staff,
      attendance,
      leaveRequests,
      bookings,
      clients,
      invoices,
      activities,
      services,
      holidays,
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `RSE_OS_Backup_${getIstTodayString()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Cloud Database (MongoDB) Status & Connect
  const checkDbStatus = React.useCallback(async () => {
    try {
      const res = await fetch("/api/database-config", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setDbStatus(data);
      }
    } catch (_) {}
  }, []);

  React.useEffect(() => {
    checkDbStatus();
  }, [checkDbStatus]);

  const handleConnectMongo = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUri = mongoUriInput.trim();
    if (!cleanUri.startsWith("mongodb")) {
      setDbMessage("⚠️ કૃપા કરીને સાચો MongoDB URI દાખલ કરો (mongodb:// અથવા mongodb+srv://)");
      return;
    }
    setIsSavingDb(true);
    setDbMessage(null);
    try {
      const res = await fetch("/api/database-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uri: cleanUri }),
      });
      const data = await res.json();
      if (data.success) {
        setDbMessage(data.message);
        setMongoUriInput("");
        checkDbStatus();
        syncLiveBookings();
      } else {
        setDbMessage(`❌ ${data.error}`);
      }
    } catch (err: any) {
      setDbMessage(`❌ કનેક્શન ક્ષતિ: ${err?.message || "ચકાસો"}`);
    } finally {
      setIsSavingDb(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────
  // SCREEN 0: INITIAL SESSION CHECK (Prevents login flicker)
  // ─────────────────────────────────────────────────────────────────
  if (!hydrated) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex flex-col items-center justify-center p-6 font-sans">
        <div className="h-12 w-12 rounded-2xl bg-[#6B2E4C] text-white flex items-center justify-center font-black text-xl shadow-md animate-pulse">
          R
        </div>
        <p className="mt-3 text-xs font-semibold text-[#8E8E93]">RSE | OS લોડ થઈ રહ્યું છે...</p>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────
  // SCREEN 1: APPLE-STYLED LOGIN (Strict Email & Password Auth)
  // ─────────────────────────────────────────────────────────────────
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] text-[#1C1C1E] flex flex-col justify-between p-4 sm:p-8 pt-8 sm:pt-10 font-sans select-none">
        {/* Header / Brand */}
        <header
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          className="max-w-4xl mx-auto w-full flex items-center justify-between py-2 pl-16 sm:pl-0"
        >
          <div className="flex items-center space-x-3">
            <div className="h-10 w-10 rounded-2xl bg-[#6B2E4C] text-white flex items-center justify-center font-black text-lg shadow-md">
              R
            </div>
            <div>
              <span className="font-extrabold text-base tracking-tight text-[#1C1C1E]">
                RSE | OS
              </span>
              <span className="block text-2xs text-[#8E8E93] font-medium">
                Apple Workstation Edition • Mac & iPhone
              </span>
            </div>
          </div>

          <Link
            href="/book"
            className="text-xs text-[#6B2E4C] font-semibold hover:underline flex items-center space-x-1"
          >
            <span>Booking Portal</span>
            <ExternalLink className="h-3 w-3" />
          </Link>
        </header>

        {/* Login Center Box */}
        <main
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          className="max-w-md w-full mx-auto my-auto select-text"
        >
          <div className="apple-glass-card rounded-3xl p-7 sm:p-8 space-y-5 shadow-xl border border-black/[0.06] bg-white/95">
            <div className="text-center space-y-1.5">
              <div className="inline-flex items-center justify-center h-12 w-12 rounded-2xl bg-[#6B2E4C]/10 text-[#6B2E4C] mb-1">
                <Laptop className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-bold tracking-tight text-[#1C1C1E]">
                RSE Studio Login
              </h1>
              <p className="text-xs text-[#8E8E93]">
                તમારો ઈમેઈલ અને પાસવર્ડ નાખીને તમારા ડિવાઇસમાં લોગિન કરો
              </p>
            </div>

            {/* Fixed minimum height feedback container prevents card resize jitter on error */}
            <div className="min-h-[46px] flex items-center">
              {loginError ? (
                <div
                  role="alert"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center space-x-2"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span className="leading-snug">{loginError}</span>
                </div>
              ) : (
                <div className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F8F7F4] border border-[#E5E5EA]/70 text-[#636366] text-[11px] flex items-center justify-center space-x-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#6B2E4C] shrink-0" />
                  <span>MongoDB Live Authentication • સુરક્ષિત સ્ટુડિયો લોગિન</span>
                </div>
              )}
            </div>

            <form onSubmit={handleLoginSubmit} noValidate className="space-y-4 text-xs">
              <div>
                <label
                  htmlFor="os-login-email"
                  className="block text-[#3A3A3C] font-semibold mb-1.5 text-2xs uppercase tracking-wider"
                >
                  ઈમેઈલ એડ્રેસ (Email)
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8E8E93] pointer-events-none" />
                  <input
                    id="os-login-email"
                    type="email"
                    autoFocus
                    autoComplete="email"
                    value={loginEmail}
                    onChange={(e) => {
                      setLoginEmail(e.target.value);
                      if (loginError) setLoginError(null);
                    }}
                    placeholder="Keyur@rse-edit.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#D1D1D6] bg-white text-sm text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#6B2E4C]/20 focus:border-[#6B2E4C] transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="os-login-password"
                  className="block text-[#3A3A3C] font-semibold mb-1.5 text-2xs uppercase tracking-wider"
                >
                  પાસવર્ડ (Password)
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8E8E93] pointer-events-none" />
                  <input
                    id="os-login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                      if (loginError) setLoginError(null);
                    }}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-12 py-2.5 rounded-xl border border-[#D1D1D6] bg-white text-sm text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#6B2E4C]/20 focus:border-[#6B2E4C] transition-colors"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "પાસવર્ડ છુપાવો" : "પાસવર્ડ જુઓ"}
                    aria-pressed={showPassword}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-0 top-0 bottom-0 w-11 flex items-center justify-center rounded-r-xl text-[#636366] hover:text-[#1C1C1E] hover:bg-black/[0.04] z-20 cursor-pointer focus:outline-none focus:text-[#6B2E4C]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4 pointer-events-none" />
                    ) : (
                      <Eye className="h-4 w-4 pointer-events-none" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full py-3 rounded-2xl bg-[#6B2E4C] text-white font-bold text-xs hover:bg-[#58243E] disabled:opacity-70 transition-colors shadow-md flex items-center justify-center space-x-2 cursor-pointer"
              >
                {isLoggingIn ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>લોગિન થઈ રહ્યું છે...</span>
                  </>
                ) : (
                  <>
                    <span>લોગિન કરો (Sign In)</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            {/* Security Notice (Zero Demo/Passwordless Quick-Logins) */}
            <div className="pt-3 border-t border-[#E5E5EA] text-center">
              <p className="text-2xs text-[#8E8E93] leading-relaxed">
                એડમિન દ્વારા આપવામાં આવેલ ઈમેઈલ અને પાસવર્ડથી લોગિન કરો. લોગિન થયા પછી તમારી પરમિશન મુજબ જ ડેશબોર્ડ ખૂલશે.
              </p>
            </div>
          </div>
        </main>

        {/* Footer */}
        <footer className="text-center text-2xs text-[#8E8E93] py-2">
          RSE Post Production House • Gandhinagar, Gujarat • Connected to Apple Ecosystem
        </footer>
      </div>
    );
  }

  const hasExtendedWorkspace =
    isSuperAdmin ||
    currentPerms.canViewAllBookings ||
    currentPerms.canCreateBooking ||
    currentPerms.canViewPricingAndInvoices ||
    currentPerms.canViewClientsDirectory ||
    currentPerms.canManageStaffAndSalary ||
    currentPerms.canManageSettings;

  const isAdmin = hasExtendedWorkspace;
  const workspaceProjects = currentPerms.canViewAllBookings ? bookings : myTasks;

  const handleSaveSopUpdate = ({
    booking,
    nextSteps,
    templateKey,
    suggestedStatus,
    summaryTitle,
    isStuckAlert,
    stuckNote,
  }: {
    booking: Booking;
    nextSteps: SopStep[];
    templateKey?: SopTemplateKey;
    suggestedStatus: BookingStatus | null;
    summaryTitle: string;
    isStuckAlert: boolean;
    stuckNote?: string;
  }) => {
    const updated: Booking = {
      ...booking,
      sopTemplateKey: templateKey || booking.sopTemplateKey,
      sopSteps: nextSteps,
      status: suggestedStatus || booking.status,
    };
    updateBooking(updated);
    if (selectedBookingForDetails?.id === booking.id) {
      setSelectedBookingForDetails(updated);
    }
    if (suggestedStatus && suggestedStatus !== booking.status) {
      const pay = getBookingPaymentSummary(updated);
      if (autoWaPromptOnMove && currentPerms.canViewClientContacts) {
        setPendingStageWhatsApp({ booking: updated, previousStatus: booking.status });
        if (soundEnabled) playStudioNotificationSound("link");
      } else if (!currentPerms.canViewClientContacts && pay.hasUnpaidAdvance) {
        setSyncNotice("⚠️ નોંધ: આ પ્રોજેક્ટનું 50% એડવાન્સ પેમેન્ટ બાકી છે — સ્ટુડિયો મેનેજરને જાણ કરો.");
        setTimeout(() => setSyncNotice(null), 5000);
      }
    }
    logActivity({
      type: isStuckAlert
        ? "revision_logged"
        : suggestedStatus
        ? "status_changed"
        : "booking_updated",
      bookingId: booking.id,
      bookingCode: booking.code,
      clientName: booking.coupleNames,
      studioName: booking.studioOrClient,
      targetStaffId: booking.assignedTo,
      title: isStuckAlert
        ? `⚠️ અટકાવ નોંધાયો (${booking.code}): ${summaryTitle}`
        : `SOP અપડેટ (${booking.code}): ${summaryTitle}`,
      detail:
        stuckNote ||
        `${booking.coupleNames}${suggestedStatus ? ` · સ્ટેજ → ${suggestedStatus}` : ""}`,
    });
    setSyncNotice(
      isStuckAlert
        ? `⚠️ અટકાવ નોંધાયો: ${booking.code} (${summaryTitle})`
        : `✓ SOP અપડેટ સેવ થયું (${booking.code})`
    );
    setTimeout(() => setSyncNotice(null), 4000);
  };

  const handleMoveProjectStage = (bookingId: string, nextStatus: BookingStatus) => {
    const prevBooking = bookings.find((b) => b.id === bookingId);
    updateBookingStatus(bookingId, nextStatus);
    if (!prevBooking || prevBooking.status === nextStatus) return;

    const movedBooking: Booking = { ...prevBooking, status: nextStatus };
    if (selectedBookingForDetails?.id === bookingId) {
      setSelectedBookingForDetails(movedBooking);
    }

    const pay = getBookingPaymentSummary(movedBooking);
    const isStartingWork =
      nextStatus === "in_selection_cut" ||
      nextStatus === "in_edit_polish" ||
      nextStatus === "in_revision";

    if (autoWaPromptOnMove && currentPerms.canViewClientContacts) {
      setPendingStageWhatsApp({
        booking: movedBooking,
        previousStatus: prevBooking.status,
      });
      if (soundEnabled) {
        playStudioNotificationSound("link");
      }
    } else if (isStartingWork && pay.hasUnpaidAdvance) {
      setSyncNotice(
        `⚠️ ${movedBooking.code}: કામ શરૂ થયું પરંતુ એડવાન્સ પેમેન્ટ બાકી છે!`
      );
      setTimeout(() => setSyncNotice(null), 5000);
    }
  };

  // Ensure active tab is permitted for current user
  const effectiveAdminTab: typeof adminTab = (() => {
    if (adminTab === "kanban") return "kanban";
    if (adminTab === "calendar" && currentPerms.canViewAllBookings) return "calendar";
    if (adminTab === "ai_advisor" && currentPerms.canViewAllBookings) return "ai_advisor";
    if (adminTab === "activity" && currentPerms.canViewAllBookings) return "activity";
    if (adminTab === "invoices" && currentPerms.canViewPricingAndInvoices) return "invoices";
    if (adminTab === "clients" && currentPerms.canViewClientsDirectory) return "clients";
    if (adminTab === "staff" && currentPerms.canManageStaffAndSalary) return "staff";
    if (adminTab === "leaves" && currentPerms.canManageStaffAndSalary) return "leaves";
    if (adminTab === "settings" && currentPerms.canManageSettings) return "settings";
    if (adminTab === "my_desk" && !isSuperAdmin) return "my_desk";
    return "kanban";
  })();

  // ─────────────────────────────────────────────────────────────────
  // SCREEN 2: LOGGED-IN VIEW (MAC WORKSTATION SIDEBAR + IPHONE)
  // ─────────────────────────────────────────────────────────────────
  const tabMeta: Record<typeof effectiveAdminTab, { title: string; subtitle: string }> = {
    kanban: {
      title: "પ્રોડક્શન બોર્ડ",
      subtitle: "8-સ્ટેજ લાઇવ એડિટિંગ પાઇપલાઇન",
    },
    calendar: {
      title: "કેલેન્ડર અને તમામ સ્લોટ્સ",
      subtitle: "તારીખ મુજબ કામનું આયોજન અને ખાલી સ્લોટ ક્ષમતા",
    },
    ai_advisor: {
      title: "AI સ્ટુડિયો સલાહકાર & વર્કલોડ",
      subtitle: "કયો એડિટર ક્યારે ફ્રી થશે, કોને કામ આપવું અને બિઝનેસ ગ્રોથ",
    },
    activity: {
      title: "એક્ટિવિટી શીટ",
      subtitle: "ક્લાયન્ટ કામ, લિંક્સ, અસાઇન અને કરેક્શનનો પૂરો સમય-હિસાબ",
    },
    invoices: {
      title: "ઇન્વોઇસ અને બિલિંગ",
      subtitle: "ક્લાયન્ટ બિલ, એડવાન્સ અને બાકી હિસાબ",
    },
    clients: {
      title: "ક્લાયન્ટ્સ ડિરેક્ટરી અને ખાતાવહી",
      subtitle: "સ્ટુડિયો પ્રોફાઇલ, કુલ સ્લોટ અને લેજર હિસાબ",
    },
    staff: {
      title: "એડિટર્સ અને ટીમ",
      subtitle: "પરમિશન, પગાર અને લાઇવ હાજરી",
    },
    leaves: {
      title: "રજા અરજીઓ",
      subtitle: "ટીમ લીવ રિવ્યૂ અને મંજૂરી",
    },
    settings: {
      title: "સેટિંગ્સ અને ક્લાઉડ સિંક",
      subtitle: "MongoDB, પેકેજ યુનિટ રેટ અને રજા કેલેન્ડર",
    },
    my_desk: {
      title: "મારી રજા અને પગાર",
      subtitle: "વ્યક્તિગત પંચ, રજા અને પે-સ્લિપ",
    },
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1C1E] flex flex-col font-sans">

      {/* Toast Notice for Live Cloud Sync */}
      {syncNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 right-5 z-50 px-4 py-2.5 rounded-2xl bg-[#1C1C1E] text-white text-xs font-semibold shadow-2xl flex items-center space-x-2 border border-white/10"
        >
          <span>{syncNotice}</span>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          ADMIN MASTER SUITE (Clean Mac Sidebar + Spacious Studio Canvas)
      ───────────────────────────────────────────────────────────── */}
      {isAdmin ? (
        <div className="flex-1 flex flex-col md:flex-row min-h-screen">
          {/* ── Desktop Left Sidebar Rail ── */}
          <aside className="hidden md:flex w-60 shrink-0 flex-col justify-between bg-[#F3F1EC] border-r border-[#E4E1DA] px-3 pb-4 pt-9 select-none sticky top-0 h-screen">
            <div className="space-y-5 overflow-y-auto pr-0.5">
              {/* Brand Lockup */}
              <div className="flex items-center space-x-2.5 px-2.5">
                <div className="h-9 w-9 rounded-xl bg-[#6B2E4C] text-white flex items-center justify-center font-black text-base shadow-sm shrink-0">
                  R
                </div>
                <div className="min-w-0">
                  <div className="flex items-center space-x-1.5">
                    <span className="font-extrabold text-sm tracking-tight text-[#1C1C1E]">
                      RSE | OS
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-[#6B2E4C]/10 text-[#6B2E4C] text-[10px] font-bold">
                      {isSuperAdmin ? "Admin" : currentUser.role}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#6E6E73] truncate">Gandhinagar Studio</p>
                </div>
              </div>

              {/* Navigation Groups */}
              <nav className="space-y-4 text-xs" aria-label="Primary Studio Navigation">
                {/* Group 1: Workspace */}
                <div className="space-y-1">
                  <p className="px-2.5 text-[10px] font-bold tracking-wider uppercase text-[#8E8E93]">
                    વર્કસ્પેસ
                  </p>
                  <button
                    type="button"
                    onClick={() => setAdminTab("kanban")}
                    className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                      effectiveAdminTab === "kanban"
                        ? "bg-[#6B2E4C] text-white font-bold shadow-xs"
                        : "text-[#3A3A3C] hover:bg-black/[0.04] font-medium"
                    }`}
                  >
                    <span className="flex items-center space-x-2.5">
                      <Kanban className="h-4 w-4 shrink-0" />
                      <span>પ્રોડક્શન બોર્ડ</span>
                    </span>
                    <span
                      className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                        effectiveAdminTab === "kanban"
                          ? "bg-white/20 text-white"
                          : "bg-black/[0.06] text-[#3A3A3C]"
                      }`}
                    >
                      {workspaceProjects.length}
                    </span>
                  </button>

                  {currentPerms.canViewAllBookings && (
                    <>
                      <button
                        type="button"
                        onClick={() => setAdminTab("calendar")}
                        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                          effectiveAdminTab === "calendar"
                            ? "bg-[#6B2E4C] text-white font-bold shadow-xs"
                            : "text-[#3A3A3C] hover:bg-black/[0.04] font-medium"
                        }`}
                      >
                        <span className="flex items-center space-x-2.5">
                          <Calendar className="h-4 w-4 shrink-0" />
                          <span>કેલેન્ડર & સ્લોટ્સ</span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAdminTab("ai_advisor")}
                        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                          effectiveAdminTab === "ai_advisor"
                            ? "bg-[#6B2E4C] text-white font-bold shadow-xs"
                            : "text-[#3A3A3C] hover:bg-black/[0.04] font-medium"
                        }`}
                      >
                        <span className="flex items-center space-x-2.5">
                          <Sparkles className="h-4 w-4 shrink-0" />
                          <span>AI સલાહકાર</span>
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                            effectiveAdminTab === "ai_advisor"
                              ? "bg-white/20 text-white"
                              : "bg-[#6B2E4C]/10 text-[#6B2E4C]"
                          }`}
                        >
                          LIVE
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAdminTab("activity")}
                        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                          effectiveAdminTab === "activity"
                            ? "bg-[#6B2E4C] text-white font-bold shadow-xs"
                            : "text-[#3A3A3C] hover:bg-black/[0.04] font-medium"
                        }`}
                      >
                        <span className="flex items-center space-x-2.5">
                          <History className="h-4 w-4 shrink-0" />
                          <span>એક્ટિવિટી શીટ</span>
                        </span>
                        <span
                          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md ${
                            effectiveAdminTab === "activity"
                              ? "bg-white/20 text-white"
                              : "bg-black/[0.06] text-[#3A3A3C]"
                          }`}
                        >
                          {activities.length}
                        </span>
                      </button>
                    </>
                  )}
                </div>

                {/* Group 2: CRM & Finance */}
                {(currentPerms.canViewClientsDirectory || currentPerms.canViewPricingAndInvoices) && (
                  <div className="space-y-1">
                    <p className="px-2.5 text-[10px] font-bold tracking-wider uppercase text-[#8E8E93]">
                      ક્લાયન્ટ અને બિલિંગ
                    </p>
                    {currentPerms.canViewClientsDirectory && (
                      <button
                        type="button"
                        onClick={() => setAdminTab("clients")}
                        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                          effectiveAdminTab === "clients"
                            ? "bg-[#6B2E4C] text-white font-bold shadow-xs"
                            : "text-[#3A3A3C] hover:bg-black/[0.04] font-medium"
                        }`}
                      >
                        <span className="flex items-center space-x-2.5">
                          <UserCheck className="h-4 w-4 shrink-0" />
                          <span>ક્લાયન્ટ્સ</span>
                        </span>
                        <span
                          className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                            effectiveAdminTab === "clients"
                              ? "bg-white/20 text-white"
                              : "bg-black/[0.06] text-[#3A3A3C]"
                          }`}
                        >
                          {clients.length}
                        </span>
                      </button>
                    )}

                    {currentPerms.canViewPricingAndInvoices && (
                      <button
                        type="button"
                        onClick={() => setAdminTab("invoices")}
                        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                          effectiveAdminTab === "invoices"
                            ? "bg-[#6B2E4C] text-white font-bold shadow-xs"
                            : "text-[#3A3A3C] hover:bg-black/[0.04] font-medium"
                        }`}
                      >
                        <span className="flex items-center space-x-2.5">
                          <FileText className="h-4 w-4 shrink-0" />
                          <span>ઇન્વોઇસ અને બિલ</span>
                        </span>
                        {invoices.length > 0 && (
                          <span
                            className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                              effectiveAdminTab === "invoices"
                                ? "bg-white/20 text-white"
                                : "bg-black/[0.06] text-[#3A3A3C]"
                            }`}
                          >
                            {invoices.length}
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                )}

                {/* Group 3: Team & HR */}
                {(currentPerms.canManageStaffAndSalary || !isSuperAdmin) && (
                  <div className="space-y-1">
                    <p className="px-2.5 text-[10px] font-bold tracking-wider uppercase text-[#8E8E93]">
                      સ્ટુડિયો ટીમ
                    </p>
                    {currentPerms.canManageStaffAndSalary && (
                      <>
                        <button
                          type="button"
                          onClick={() => setAdminTab("staff")}
                          className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                            effectiveAdminTab === "staff"
                              ? "bg-[#6B2E4C] text-white font-bold shadow-xs"
                              : "text-[#3A3A3C] hover:bg-black/[0.04] font-medium"
                          }`}
                        >
                          <span className="flex items-center space-x-2.5">
                            <Users className="h-4 w-4 shrink-0" />
                            <span>એડિટર્સ અને પગાર</span>
                          </span>
                          <span
                            className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                              effectiveAdminTab === "staff"
                                ? "bg-white/20 text-white"
                                : "bg-black/[0.06] text-[#3A3A3C]"
                            }`}
                          >
                            {staff.length}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setAdminTab("leaves")}
                          className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                            effectiveAdminTab === "leaves"
                              ? "bg-[#6B2E4C] text-white font-bold shadow-xs"
                              : "text-[#3A3A3C] hover:bg-black/[0.04] font-medium"
                          }`}
                        >
                          <span className="flex items-center space-x-2.5">
                            <CalendarDays className="h-4 w-4 shrink-0" />
                            <span>રજા અરજીઓ</span>
                          </span>
                          {leaveRequests.filter((l) => l.status === "pending").length > 0 && (
                            <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-amber-400 text-[#1C1C1E]">
                              {leaveRequests.filter((l) => l.status === "pending").length}
                            </span>
                          )}
                        </button>
                      </>
                    )}

                    {!isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => setAdminTab("my_desk")}
                        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                          effectiveAdminTab === "my_desk"
                            ? "bg-[#6B2E4C] text-white font-bold shadow-xs"
                            : "text-[#3A3A3C] hover:bg-black/[0.04] font-medium"
                        }`}
                      >
                        <span className="flex items-center space-x-2.5">
                          <Briefcase className="h-4 w-4 shrink-0" />
                          <span>મારી રજા અને પગાર</span>
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {/* Group 4: System */}
                {currentPerms.canManageSettings && (
                  <div className="space-y-1">
                    <p className="px-2.5 text-[10px] font-bold tracking-wider uppercase text-[#8E8E93]">
                      સિસ્ટમ
                    </p>
                    <button
                      type="button"
                      onClick={() => setAdminTab("settings")}
                      className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                        effectiveAdminTab === "settings"
                          ? "bg-[#6B2E4C] text-white font-bold shadow-xs"
                          : "text-[#3A3A3C] hover:bg-black/[0.04] font-medium"
                      }`}
                    >
                      <span className="flex items-center space-x-2.5">
                        <Settings className="h-4 w-4 shrink-0" />
                        <span>સેટિંગ્સ અને બેકઅપ</span>
                      </span>
                    </button>
                  </div>
                )}
              </nav>
            </div>

            {/* Bottom Sidebar: Live Sync + Punch + User Profile */}
            <div className="space-y-2.5 pt-3 border-t border-[#E4E1DA]">
              <button
                type="button"
                onClick={handleManualSync}
                disabled={isSyncing}
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#E4E1DA] hover:border-[#6B2E4C]/30 text-xs font-semibold text-[#1C1C1E] flex items-center justify-between transition-colors cursor-pointer"
                title={lastSyncedAt ? `છેલ્લું સિન્ક: ${lastSyncedAt.toLocaleTimeString()}` : "MongoDB સિન્ક"}
              >
                <span className="flex items-center space-x-2">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isSyncing ? "bg-amber-500 animate-ping" : "bg-emerald-500"
                    }`}
                  />
                  <span>{isSyncing ? "સિન્ક થાય છે…" : "MongoDB લાઇવ"}</span>
                </span>
                <RefreshCw className={`h-3.5 w-3.5 text-[#6B2E4C] ${isSyncing ? "animate-spin" : ""}`} />
              </button>

              {!isSuperAdmin && (
                todayRecord?.punchOut ? (
                  <div className="w-full px-3 py-1.5 rounded-xl bg-[#E5E5EA]/70 text-[#636366] text-[11px] font-semibold text-center">
                    આજની શિફ્ટ પૂર્ણ
                  </div>
                ) : todayRecord ? (
                  <button
                    type="button"
                    onClick={punchOut}
                    className="w-full px-3 py-1.5 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs font-semibold hover:bg-red-100 transition-colors cursor-pointer"
                  >
                    Punch Out
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => punchIn("mac")}
                    className="w-full px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold hover:bg-emerald-100 transition-colors cursor-pointer"
                  >
                    ● Punch In
                  </button>
                )
              )}

              <div className="flex items-center justify-between px-2 py-1.5 rounded-xl bg-white/70 border border-[#E4E1DA]">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#1C1C1E] truncate">{currentUser.name}</p>
                  <p className="text-[11px] text-[#6E6E73] truncate capitalize">
                    {isSuperAdmin ? "Super Admin" : currentUser.role}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={logout}
                  aria-label="Logout"
                  title="લોગઆઉટ કરો"
                  className="p-1.5 rounded-lg text-[#6E6E73] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </aside>

          {/* ── Right Fluid Workspace Canvas ── */}
          <div className="flex-1 min-w-0 flex flex-col bg-[#FAF9F6]">
            {/* Slim Sticky Workspace Topbar */}
            <header
              style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
              className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-[#E4E1DA] px-4 sm:px-6 py-2.5"
            >
              <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-3">
                {/* Mobile Brand + Active Page Title */}
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="md:hidden h-8 w-8 rounded-xl bg-[#6B2E4C] text-white flex items-center justify-center font-black text-sm shrink-0">
                    R
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-sm sm:text-base font-bold text-[#1C1C1E] tracking-tight truncate">
                      {tabMeta[effectiveAdminTab]?.title}
                    </h1>
                    <p className="text-[11px] text-[#6E6E73] hidden sm:block truncate">
                      {tabMeta[effectiveAdminTab]?.subtitle}
                    </p>
                  </div>
                </div>

                {/* Right: Search + Primary CTA + Mobile Controls */}
                <div className="flex items-center space-x-2 shrink-0">
                  {(effectiveAdminTab === "kanban" || effectiveAdminTab === "calendar") && (
                    <div className="relative hidden sm:block w-56 lg:w-64">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8E8E93] pointer-events-none" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        placeholder="કપલ, સ્ટુડિયો, કોડ શોધો… (⌘K)"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#D1D1D6] bg-[#FAF9F6] focus:bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#6B2E4C]/15 focus:border-[#6B2E4C] transition-colors"
                      />
                    </div>
                  )}

                  {/* Sound Alert Toggle + Notification Bell */}
                  <button
                    type="button"
                    onClick={() => {
                      const next = !soundEnabled;
                      setSoundEnabled(next);
                      try {
                        localStorage.setItem("rse_sound_alerts", String(next));
                      } catch {}
                      if (next) playStudioNotificationSound("default");
                    }}
                    title={soundEnabled ? "નોટિફિકેશન સાઉન્ડ ચાલુ છે (બંધ કરવા ક્લિક કરો)" : "નોટિફિકેશન સાઉન્ડ બંધ છે (ચાલુ કરવા ક્લિક કરો)"}
                    className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                      soundEnabled
                        ? "border-[#E4E1DA] bg-white text-[#6B2E4C] hover:bg-[#FAF9F6]"
                        : "border-[#E4E1DA] bg-[#f5f5f7] text-[#8E8E93]"
                    }`}
                  >
                    {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        const opening = !showNotifPopover;
                        setShowNotifPopover(opening);
                        if (opening) {
                          const nowIso = new Date().toISOString();
                          setLastSeenNotifIso(nowIso);
                          try {
                            localStorage.setItem("rse_last_seen_notif", nowIso);
                          } catch {}
                        }
                      }}
                      title="લાઇવ નોટિફિકેશન જુઓ"
                      className="relative p-2 rounded-xl border border-[#E4E1DA] bg-white text-[#1C1C1E] hover:bg-[#FAF9F6] transition-colors cursor-pointer"
                    >
                      <Bell className="h-4 w-4 text-[#6B2E4C]" />
                      {unreadNotifCount > 0 && (
                        <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center">
                          {unreadNotifCount > 9 ? "9+" : unreadNotifCount}
                        </span>
                      )}
                    </button>

                    {showNotifPopover && (
                      <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-black/10 rounded-2xl shadow-2xl z-50 overflow-hidden">
                        <div className="px-4 py-2.5 bg-[#FAF9F6] border-b border-black/[0.06] flex items-center justify-between">
                          <span className="text-xs font-bold text-[#1C1C1E]">
                            🔔 લાઇવ સ્ટુડિયો નોટિફિકેશન
                          </span>
                          <div className="flex items-center space-x-2">
                            {currentPerms.canViewAllBookings && (
                              <button
                                type="button"
                                onClick={() => {
                                  setShowNotifPopover(false);
                                  setAdminTab("activity");
                                }}
                                className="text-[11px] font-bold text-[#6B2E4C] hover:underline cursor-pointer"
                              >
                                એક્ટિવિટી શીટ ↗
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setShowNotifPopover(false)}
                              className="text-xs text-[#8E8E93] hover:text-[#1C1C1E]"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                        <div className="max-h-72 overflow-y-auto divide-y divide-black/[0.05]">
                          {activities.filter(
                            (a) =>
                              currentPerms.canViewAllBookings ||
                              a.targetStaffId === currentUser.id ||
                              a.actorId === currentUser.id
                          ).length === 0 ? (
                            <div className="p-6 text-center text-xs text-[#8E8E93]">
                              હજી સુધી કોઈ નોટિફિકેશન નથી.
                            </div>
                          ) : (
                            activities
                              .filter(
                                (a) =>
                                  currentPerms.canViewAllBookings ||
                                  a.targetStaffId === currentUser.id ||
                                  a.actorId === currentUser.id
                              )
                              .slice(0, 12)
                              .map((act) => (
                                <div key={act.id} className="px-4 py-2.5 hover:bg-[#FAF9F6] text-xs space-y-0.5">
                                  <div className="font-bold text-[#1C1C1E]">{act.title}</div>
                                  {act.detail && (
                                    <div className="text-[11px] text-[#6E6E73] truncate">{act.detail}</div>
                                  )}
                                  <div className="text-[10px] text-[#8E8E93] flex justify-between">
                                    <span>{act.actorName}</span>
                                    <span className="font-mono">
                                      {new Date(act.createdAt).toLocaleTimeString("en-IN", {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                        hour12: true,
                                      })}
                                    </span>
                                  </div>
                                </div>
                              ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Mobile Sync & Logout */}
                  <button
                    type="button"
                    onClick={handleManualSync}
                    disabled={isSyncing}
                    aria-label="Sync Data"
                    className="md:hidden p-2 rounded-xl border border-[#D1D1D6] bg-white text-[#1C1C1E]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 text-[#6B2E4C] ${isSyncing ? "animate-spin" : ""}`} />
                  </button>

                  {currentPerms.canCreateBooking && (
                    <button
                      type="button"
                      onClick={openNewBookingModal}
                      className="px-3.5 py-2 rounded-xl bg-[#6B2E4C] text-white text-xs font-bold hover:bg-[#58243E] transition-colors shadow-xs flex items-center space-x-1.5 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">નવું સ્લોટ ઉમેરો</span>
                      <span className="sm:hidden">નવું સ્લોટ</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={logout}
                    aria-label="Logout"
                    className="md:hidden p-2 rounded-xl text-[#8E8E93] hover:text-red-600"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </header>

            <div className="flex-1 flex flex-col max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-4 pb-24 md:pb-6 space-y-4">
              {/* Mobile Safari Standalone App Install Banner */}
              {showIosInstallPrompt && (
                <div className="md:hidden bg-[#6B2E4C] text-white p-3 rounded-2xl shadow-md flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center space-x-2.5">
                    <Smartphone className="h-5 w-5 shrink-0 text-amber-200" />
                    <div>
                      <p className="font-bold">અસલી iPhone એપ તરીકે ઇન્સ્ટોલ કરો</p>
                      <p className="text-2xs text-white/85">
                        નીચે <strong>Share (⎋)</strong> દબાવી <strong>&quot;Add to Home Screen&quot;</strong> પસંદ કરો
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowIosInstallPrompt(false);
                      localStorage.setItem("rse_ios_banner_dismissed", "1");
                    }}
                    className="px-2 py-1 rounded-lg bg-white/15 text-2xs font-bold shrink-0"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* ── TAB 2: 8-STAGE KANBAN ── */}
              {effectiveAdminTab === "kanban" && (
                <div className="space-y-3">
                  {/* Daily 6:00 PM IST Client Progress WhatsApp Reminder */}
                  <SixPmClientUpdateBanner
                    bookings={bookings}
                    clients={clients}
                    currentUserId={currentUser.id}
                    currentUserName={currentUser.name}
                    canViewClientContacts={currentPerms.canViewClientContacts}
                    canViewPricingAndInvoices={currentPerms.canViewPricingAndInvoices}
                    onLogWhatsAppUpdate={logWhatsAppProgress}
                    onToggleLanguage={(b, nextLang) => updateBooking({ ...b, clientLanguage: nextLang })}
                  />

                  {/* Sleek Studio Pulse Strip (Replaces cluttered 4 hero boxes + extra rows) */}
                  <div className="bg-white rounded-2xl border border-[#E4E1DA] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                      <div>
                        <span className="text-[11px] text-[#6E6E73] font-medium block">કુલ પ્રોજેક્ટ્સ</span>
                        <span className="text-lg font-extrabold text-[#1C1C1E] tabular-nums">
                          {workspaceProjects.length}
                        </span>
                      </div>
                      <div className="h-7 w-px bg-[#E4E1DA]" />
                      <div>
                        <span className="text-[11px] text-[#6E6E73] font-medium block">ચાલુ એડિટિંગ</span>
                        <span className="text-lg font-extrabold text-[#6B2E4C] tabular-nums">
                          {
                            workspaceProjects.filter(
                              (b) =>
                                b.status === "in_selection_cut" ||
                                b.status === "in_edit_polish" ||
                                b.status === "in_revision"
                            ).length
                          }
                        </span>
                      </div>
                      <div className="h-7 w-px bg-[#E4E1DA]" />
                      <div>
                        <span className="text-[11px] text-[#6E6E73] font-medium block">ડેટા / ફૂટેજ બાકી</span>
                        <span className="text-lg font-extrabold text-amber-700 tabular-nums">
                          {workspaceProjects.filter((b) => b.status === "awaiting_footage").length}
                        </span>
                      </div>
                      <div className="h-7 w-px bg-[#E4E1DA]" />
                      <div>
                        <span className="text-[11px] text-[#6E6E73] font-medium block">ડિલિવર થયેલ</span>
                        <span className="text-lg font-extrabold text-emerald-700 tabular-nums">
                          {workspaceProjects.filter((b) => b.status === "delivered_done").length}
                        </span>
                      </div>
                      {!currentPerms.canViewAllBookings && myAdvanceFutureTasksCount > 0 && (
                        <>
                          <div className="h-7 w-px bg-[#E4E1DA]" />
                          <div className="px-3 py-1 rounded-xl bg-[#FAF9F6] border border-[#E4E1DA] text-[11px] text-[#6E6E73]">
                            📅 આવતા મહિનાઓનું શેડ્યૂલ વર્ક:{" "}
                            <strong className="text-[#6B2E4C]">{myAdvanceFutureTasksCount}</strong> (તે મહિને આપોઆપ ખુલશે)
                          </div>
                        </>
                      )}
                    </div>

                    {/* Mobile Search Fallback */}
                    <div className="relative sm:hidden w-full">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8E8E93] pointer-events-none" />
                      <input
                        type="text"
                        placeholder="કપલ, સ્ટુડિયો, કોડ શોધો…"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#D1D1D6] bg-[#FAF9F6] text-xs focus:outline-none focus:border-[#6B2E4C]"
                      />
                    </div>
                  </div>

                  {/* AI Editor Work-Update Bot (1-Click Confirm) */}
                  <EditorAiUpdateBar
                    bookings={workspaceProjects}
                    currentUserName={currentUser.name}
                    onApplyProposal={(res) =>
                      handleSaveSopUpdate({
                        booking: res.booking,
                        nextSteps: res.nextSteps,
                        suggestedStatus: res.suggestedStatus,
                        summaryTitle: res.summaryText,
                        isStuckAlert: res.isStuckAlert,
                        stuckNote:
                          res.firstStepStatus === "stuck" ? res.summaryText : undefined,
                      })
                    }
                  />

                  {/* Single-Line Filter Toolbar: Region Segmented Pill + Editor Capacity Filter */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white/80 px-3 py-2 rounded-2xl border border-[#E4E1DA]">
                    <div className="bg-[#EFECE6] p-0.5 rounded-xl flex items-center text-xs shrink-0">
                      <button
                        type="button"
                        onClick={() => setRegionFilter("all")}
                        className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                          regionFilter === "all"
                            ? "bg-white font-bold text-[#1C1C1E] shadow-2xs"
                            : "text-[#6E6E73] hover:text-[#1C1C1E]"
                        }`}
                      >
                        બધા ({workspaceProjects.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRegionFilter("indian")}
                        className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                          regionFilter === "indian"
                            ? "bg-white font-bold text-[#1C1C1E] shadow-2xs"
                            : "text-[#6E6E73] hover:text-[#1C1C1E]"
                        }`}
                      >
                        ઇન્ડિયન ({workspaceProjects.filter((b) => b.region === "indian").length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRegionFilter("foreign")}
                        className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                          regionFilter === "foreign"
                            ? "bg-white font-bold text-[#1C1C1E] shadow-2xs"
                            : "text-[#6E6E73] hover:text-[#1C1C1E]"
                        }`}
                      >
                        ફોરેન ({workspaceProjects.filter((b) => b.region === "foreign").length})
                      </button>
                    </div>

                    {currentPerms.canViewClientContacts && (
                      <button
                        type="button"
                        onClick={() => {
                          setAutoWaPromptOnMove((prev) => {
                            const next = !prev;
                            try {
                              localStorage.setItem("rse_auto_wa_on_move", String(next));
                            } catch {}
                            return next;
                          });
                        }}
                        title="કાર્ડ સ્ટેજ મૂવ કરતા જ WhatsApp અપડેટ પૉપઅપ ચાલુ/બંધ કરો"
                        className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                          autoWaPromptOnMove
                            ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                            : "bg-white border-[#E4E1DA] text-[#6E6E73]"
                        }`}
                      >
                        {autoWaPromptOnMove ? "📲 મૂવ→WA: ON" : "📲 મૂવ→WA: OFF"}
                      </button>
                    )}

                    {currentPerms.canViewAllBookings && (
                      <div className="flex items-center space-x-1.5 overflow-x-auto scrollbar-none">
                        <span className="text-[11px] font-semibold text-[#6E6E73] mr-1 hidden lg:inline">
                          ટીમ લોડ:
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedEditorFilter(null)}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            selectedEditorFilter === null
                              ? "bg-[#6B2E4C] text-white border-[#6B2E4C]"
                              : "bg-white text-[#3A3A3C] border-[#E4E1DA] hover:border-[#6B2E4C]/40"
                          }`}
                        >
                          બધા ({bookings.filter((b) => b.status !== "delivered_done").length})
                        </button>
                        {staff
                          .filter((s) => s.role === "editor" || s.role === "admin")
                          .map((member) => {
                            const activeCount = bookings.filter(
                              (b) => b.assignedTo === member.id && b.status !== "delivered_done"
                            ).length;
                            const isSelected = selectedEditorFilter === member.id;
                            const dotColor =
                              activeCount >= 5
                                ? "bg-red-500"
                                : activeCount >= 3
                                ? "bg-amber-500"
                                : "bg-emerald-500";
                            return (
                              <button
                                type="button"
                                key={member.id}
                                onClick={() => setSelectedEditorFilter(isSelected ? null : member.id)}
                                className={`px-2.5 py-1 rounded-lg border text-xs transition-colors whitespace-nowrap flex items-center space-x-1.5 cursor-pointer ${
                                  isSelected
                                    ? "bg-[#6B2E4C]/10 border-[#6B2E4C] text-[#6B2E4C] font-bold"
                                    : "bg-white text-[#1C1C1E] border-[#E4E1DA] hover:border-[#6B2E4C]/40 font-medium"
                                }`}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                                <span className="truncate max-w-[90px]">{member.name.split(" ")[0]}</span>
                                <span className="font-mono tabular-nums text-[11px] text-[#6E6E73]">
                                  {activeCount}
                                </span>
                              </button>
                            );
                          })}

                        {/* Horizontal Kanban Scroll Stepper Controls */}
                        <div className="hidden md:flex items-center space-x-1 pl-2 ml-1 border-l border-[#E4E1DA]">
                          <button
                            type="button"
                            aria-label="ડાબી બાજુ સ્ક્રોલ"
                            onClick={() => kanbanScrollRef.current?.scrollBy({ left: -320, behavior: "smooth" })}
                            className="p-1 rounded-lg border border-[#E4E1DA] bg-white hover:bg-[#FAF9F6] text-[#3A3A3C] cursor-pointer"
                            title="પાછળ સ્ટેજ જુઓ"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="જમણી બાજુ સ્ક્રોલ"
                            onClick={() => kanbanScrollRef.current?.scrollBy({ left: 320, behavior: "smooth" })}
                            className="p-1 rounded-lg border border-[#E4E1DA] bg-white hover:bg-[#FAF9F6] text-[#3A3A3C] cursor-pointer"
                            title="આગળના સ્ટેજ જુઓ"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

              {/* 8-Stage Horizontal + Independent Vertical Scrollable Kanban Columns */}
              <div
                ref={kanbanScrollRef}
                className="flex space-x-3.5 overflow-x-auto pb-4 scroll-smooth select-text"
              >
                {STAGES.map((stage) => {
                  // Strictly sort cards in each column chronologically by slotDate ascending
                  const stageItems = filteredBookings
                    .filter((b) => b.status === stage.id)
                    .sort((a, b) => new Date(a.slotDate).getTime() - new Date(b.slotDate).getTime());

                  const isColumnActiveTarget = dragOverStageId === stage.id;

                  return (
                    <div
                      key={stage.id}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverStageId !== stage.id) {
                          setDragOverStageId(stage.id);
                        }
                      }}
                      onDragLeave={(e) => {
                        if (e.currentTarget === e.target) {
                          setDragOverStageId(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const droppedId = e.dataTransfer.getData("text/plain") || draggedBookingId;
                        if (droppedId) {
                          handleMoveProjectStage(droppedId, stage.id);
                        }
                        setDragOverStageId(null);
                        setDraggedBookingId(null);
                      }}
                      className={`rounded-2xl border transition-all duration-150 p-3 space-y-2.5 min-w-[290px] max-w-[290px] h-[440px] lg:h-[calc(100vh-330px)] min-h-[380px] flex flex-col shrink-0 ${
                        isColumnActiveTarget
                          ? "bg-[#6B2E4C]/10 border-2 border-dashed border-[#6B2E4C] shadow-lg scale-[1.01]"
                          : "bg-[#EFEFEA]/80 border-[#E5E5EA]"
                      }`}
                    >
                      {/* Column Header */}
                      <div className="flex items-center justify-between px-1 pb-1.5 border-b border-[#E5E5EA] shrink-0">
                        <div>
                          <span className="text-xs font-bold text-[#1C1C1E] block leading-tight">
                            {stage.stepNum}. {stage.label}
                          </span>
                          <span className="text-2xs text-[#8E8E93]">{stage.description}</span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-mono font-bold border ${stage.countColor}`}>
                          {stageItems.length}
                        </span>
                      </div>

                      {/* Drop Target Indicator when dragging */}
                      {isColumnActiveTarget && (
                        <div className="p-3 rounded-xl border-2 border-dashed border-[#6B2E4C] bg-white text-center text-xs font-bold text-[#6B2E4C] animate-pulse shrink-0">
                          📥 અહીં મૂકો (Drop to move)
                        </div>
                      )}

                      {/* Independently Scrollable Cards Container */}
                      <div className="space-y-2.5 flex-1 overflow-y-auto pr-1">
                        {stageItems.length === 0 ? (
                          <div className="h-28 rounded-xl border border-dashed border-[#D1D1D6] flex items-center justify-center text-2xs text-[#8E8E93]">
                            કોઈ પ્રોજેક્ટ નથી (ડ્રેગ કરીને અહીં મૂકી શકો છો)
                          </div>
                        ) : (
                          stageItems.map((item) => {
                            const assignedMember = staff.find((s) => s.id === item.assignedTo);
                            const isFootageDelayed =
                              item.status === "awaiting_footage" &&
                              new Date(item.slotDate) <= new Date();
                            const isLabhPancham = item.offerType === "labh_pancham_2026";
                            const isCurrentlyDragged = draggedBookingId === item.id;
                            const dateInfo = getDateStatus(item.slotDate, item.deliveryDate);
                            const sopSum = summarizeSopProgress(item);

                            return (
                              <div
                                key={item.id}
                                draggable={true}
                                onDragStart={(e) => {
                                  e.dataTransfer.setData("text/plain", item.id);
                                  e.dataTransfer.effectAllowed = "move";
                                  setDraggedBookingId(item.id);
                                }}
                                onDragEnd={() => {
                                  setDraggedBookingId(null);
                                  setDragOverStageId(null);
                                }}
                                onClick={() => setSelectedBookingForDetails(item)}
                                className={`apple-glass-card p-3 rounded-2xl space-y-2 cursor-pointer active:cursor-grabbing transition shadow-xs ${
                                  isLabhPancham
                                    ? "border-2 border-amber-400 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/40 shadow-[0_4px_16px_rgba(245,158,11,0.22)] hover:border-amber-500 hover:shadow-md"
                                    : isFootageDelayed
                                    ? "border-red-400 bg-red-50/40 hover:border-[#6B2E4C]/60 hover:shadow-md"
                                    : "bg-white hover:border-[#6B2E4C]/60 hover:shadow-md"
                                } ${
                                  isCurrentlyDragged
                                    ? "opacity-30 scale-95 border-2 border-dashed border-[#6B2E4C]"
                                    : ""
                                }`}
                              >
                                {/* Header: Code + Revision Pill + SSD Badge + Quick Edit */}
                                <div className="flex items-center justify-between text-2xs">
                                  <div className="flex items-center space-x-1.5">
                                    <span className="font-mono font-bold text-[#6B2E4C] text-xs">
                                      {item.code}
                                    </span>
                                    {/* Revision Pill */}
                                    {item.revisionRound && item.revisionRound > 0 ? (
                                      <span
                                        className={`px-1.5 py-0.5 rounded-md text-2xs font-bold border ${
                                          item.revisionRound === 1
                                            ? "bg-amber-50 text-amber-800 border-amber-200"
                                            : item.revisionRound === 2
                                            ? "bg-purple-50 text-purple-800 border-purple-200"
                                            : "bg-red-50 text-red-800 border-red-200"
                                        }`}
                                        title={`રિવિઝન રાઉન્ડ #${item.revisionRound}`}
                                      >
                                        🔄 Rev {item.revisionRound}
                                      </span>
                                    ) : (
                                      <span className="px-1.5 py-0.5 rounded-md bg-[#F2F2F7] text-[#8E8E93] text-2xs font-mono font-semibold">
                                        v1
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center space-x-1">
                                    {/* SSD Physical Status Badge (if courier) */}
                                    {item.deliveryMethod === "courier" && (
                                      <span
                                        className={`px-1.5 py-0.5 rounded-md text-2xs font-bold flex items-center border ${
                                          item.ssdStatus === "received"
                                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                            : item.ssdStatus === "in_transit"
                                            ? "bg-amber-50 text-amber-800 border-amber-200"
                                            : item.ssdStatus === "dispatched_back"
                                            ? "bg-blue-50 text-blue-800 border-blue-200"
                                            : "bg-gray-100 text-gray-700 border-gray-200"
                                        }`}
                                        title={`SSD કુરિયર સ્ટેટસ: ${item.ssdStatus || "બાકી"}`}
                                      >
                                        {item.ssdStatus === "received" ? (
                                          "💾 આવી ગઈ"
                                        ) : item.ssdStatus === "in_transit" ? (
                                          "🚚 રસ્તામાં"
                                        ) : item.ssdStatus === "dispatched_back" ? (
                                          "📦 રવાના"
                                        ) : (
                                          "⏳ બાકી"
                                        )}
                                      </span>
                                    )}

                                    {/* Quick Edit Pen */}
                                    {currentPerms.canEditBooking && (
                                      <button
                                        type="button"
                                        title="કાર્ડ વિગતો એડિટ કરો"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedBookingForDetails(item);
                                          startEditingBooking(item);
                                        }}
                                        className="p-1 rounded-md bg-[#6B2E4C]/10 hover:bg-[#6B2E4C] text-[#6B2E4C] hover:text-white transition flex items-center"
                                      >
                                        <Edit2 className="h-2.5 w-2.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {/* Labh Pancham Festive Badge */}
                                {isLabhPancham && (
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between px-2 py-1 rounded-xl bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-amber-500/20 border border-amber-400/60 text-2xs font-bold text-amber-950 shadow-xs">
                                      <span className="flex items-center space-x-1">
                                        <span className="text-xs animate-pulse">🪔</span>
                                        <span>લાભ પાંચમ (15% OFF)</span>
                                      </span>
                                      {item.pricing?.advancePaid ? (
                                        <span className="font-mono text-2xs font-extrabold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded-md border border-emerald-300">
                                          ✓ કન્ફર્મ
                                        </span>
                                      ) : (
                                        <span className="font-mono text-2xs font-extrabold text-red-800 bg-red-100 px-1.5 py-0.5 rounded-md border border-red-300">
                                          ⚠️ પેમેન્ટ બાકી
                                        </span>
                                      )}
                                    </div>

                                    {/* 1-Click Admin Verify Advance (Only when Pricing & Billing permitted) */}
                                    {currentPerms.canViewPricingAndInvoices && !item.pricing?.advancePaid && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          updateBooking({
                                            ...item,
                                            status:
                                              item.status === "new_deposit_pending"
                                                ? "awaiting_footage"
                                                : item.status,
                                            pricing: {
                                              ...item.pricing,
                                              advancePaid: true,
                                            },
                                            notes: `${item.notes || ""} | [✓ ₹1,000 પેમેન્ટ વેરિફાય & સ્લોટ કન્ફર્મ]`,
                                          });
                                        }}
                                        className="w-full py-1 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-2xs shadow-xs transition flex items-center justify-center space-x-1"
                                        title="WhatsApp સ્ક્રીનશૉટ જોઈને ₹1,000 પેમેન્ટ મંજૂર કરો"
                                      >
                                        <span>✓ ₹1,000 મળ્યા (કન્ફર્મ)</span>
                                      </button>
                                    )}
                                  </div>
                                )}

                                {/* Body: Couple Names & Studio */}
                                <div>
                                  <h4 className="text-xs font-bold text-[#1C1C1E] leading-snug line-clamp-1">
                                    {item.coupleNames}
                                  </h4>
                                  <p className="text-2xs text-[#8E8E93] truncate">{item.studioOrClient}</p>
                                </div>

                                {/* Delivery Target Date with Status Badge + Data-Waiting Auto Skip */}
                                <div className="flex items-center justify-between text-2xs pt-0.5 gap-1">
                                  <div className="flex items-center space-x-1 text-[#8E8E93]">
                                    <span>📅</span>
                                    <span className="font-mono font-bold text-[#1C1C1E]">{item.deliveryDate}</span>
                                  </div>
                                  {isSlotSkippedForMissingData(item, todayIstStr) ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleSkipSlotToDataWaiting(item);
                                      }}
                                      title="ફૂટેજ ન આવતા સ્લોટ સ્કીપ → ડેટા વેઇટિંગમાં નાખી ક્લાયન્ટને WA રિમાઇન્ડર મોકલો"
                                      className="px-2 py-0.5 rounded-md border border-amber-400 bg-amber-100 hover:bg-amber-200 text-amber-950 text-2xs font-bold flex items-center space-x-1 cursor-pointer"
                                    >
                                      <SkipForward className="h-2.5 w-2.5 shrink-0" />
                                      <span>⚠️ સ્લોટ સ્કીપ · ડેટા વેઇટિંગ</span>
                                    </button>
                                  ) : (
                                    <span className={`px-2 py-0.5 rounded-md border text-2xs font-semibold ${dateInfo.badge}`}>
                                      {dateInfo.label}
                                    </span>
                                  )}
                                </div>

                                {/* Unpaid Advance Payment Alert on Active Cards */}
                                {!isLabhPancham &&
                                  currentPerms.canViewPricingAndInvoices &&
                                  !item.pricing?.advancePaid &&
                                  item.status !== "delivered_done" && (
                                    <div className="px-2 py-1 rounded-lg bg-red-50 border border-red-200 text-red-900 text-[10px] font-bold flex items-center justify-between">
                                      <span>💳 એડવાન્સ પેમેન્ટ બાકી</span>
                                      <span className="font-mono">
                                        {item.region === "foreign" || item.pricing?.currency === "USD" ? "$" : "₹"}
                                        {(item.pricing?.advanceAmount || 0).toLocaleString("en-IN")}
                                      </span>
                                    </div>
                                  )}

                                {/* Compact SOP Part Progress Bar */}
                                {sopSum.totalCount > 0 && (
                                  <div
                                    className={`px-2 py-1.5 rounded-xl border text-[10px] space-y-1 ${
                                      sopSum.stuckSteps.length > 0
                                        ? "bg-red-50/70 border-red-200 text-red-900"
                                        : "bg-[#FAF9F6] border-[#E5E5EA] text-[#3A3A3C]"
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1.5">
                                      <span className="truncate font-semibold">
                                        {sopSum.stuckSteps.length > 0
                                          ? `⚠️ અટકેલ: ${sopSum.stuckSteps[0].title}`
                                          : sopSum.activeStep
                                          ? `▶ ${sopSum.activeStep.title}`
                                          : sopSum.percent === 100
                                          ? "✓ બધા પાર્ટ પૂર્ણ"
                                          : `SOP: ${sopSum.templateLabel.split(" / ")[0]}`}
                                      </span>
                                      <span className="font-mono font-bold shrink-0 text-[#6B2E4C]">
                                        {sopSum.doneCount}/{sopSum.totalCount}
                                      </span>
                                    </div>
                                    <div className="w-full h-1 bg-[#E5E5EA] rounded-full overflow-hidden">
                                      <div
                                        className={`h-full rounded-full transition-all duration-300 ${
                                          sopSum.stuckSteps.length > 0
                                            ? "bg-red-500"
                                            : sopSum.percent === 100
                                            ? "bg-emerald-500"
                                            : "bg-[#6B2E4C]"
                                        }`}
                                        style={{ width: `${sopSum.percent}%` }}
                                      />
                                    </div>
                                  </div>
                                )}

                                {/* Footer: Editor + 1-Click WhatsApp + Advance Stage */}
                                <div className="flex items-center justify-between pt-1.5 border-t border-[#F2F2F7] text-2xs">
                                  <span className="text-[#3A3A3C] font-semibold truncate max-w-[90px] text-2xs flex items-center space-x-1">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#6B2E4C]" />
                                    <span>{assignedMember ? assignedMember.name.split(" ")[0] : "અનસાઇન્ડ"}</span>
                                  </span>

                                  <div className="flex items-center space-x-1">
                                    {/* 1-Click Invoice / Bill Generator (Permission gated) */}
                                    {currentPerms.canViewPricingAndInvoices && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setInvoiceModalBooking(item);
                                        }}
                                        className="px-1.5 py-0.5 rounded-md bg-purple-50 hover:bg-purple-600 text-purple-800 hover:text-white transition text-2xs font-bold flex items-center space-x-0.5 border border-purple-200"
                                        title="આ પ્રોજેક્ટનું સત્તાવાર બિલ / ઇન્વોઇસ બનાવો"
                                      >
                                        <FileText className="h-2.5 w-2.5" />
                                        <span>બિલ</span>
                                      </button>
                                    )}

                                    {/* 1-Click WhatsApp Quick Action (Group-First + Direct Phone Fallback) */}
                                    {currentPerms.canViewClientContacts && item.phone && (() => {
                                      const groupUrl = getClientWhatsAppGroupUrl(item);
                                      const msgText = item.frameIoLink
                                        ? getWhatsAppWorkLinkMessage(item)
                                        : getWhatsAppStageMessage(
                                            item,
                                            undefined,
                                            currentPerms.canViewPricingAndInvoices
                                          );
                                      return (
                                        <>
                                          {groupUrl ? (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                sendToWhatsAppGroup(groupUrl, msgText);
                                              }}
                                              className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white transition text-2xs font-bold flex items-center space-x-0.5 shadow-2xs"
                                              title="મેસેજ કોપી કરી સીધા ક્લાયન્ટ WhatsApp ગ્રુપમાં મોકલો"
                                            >
                                              <Send className="h-2.5 w-2.5" />
                                              <span>WA ગ્રુપ</span>
                                            </button>
                                          ) : (
                                            <a
                                              href={getWhatsAppUrl(item.phone, msgText, item.region)}
                                              target="_blank"
                                              rel="noreferrer"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                logWhatsAppProgress(item, msgText);
                                              }}
                                              className="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white transition text-2xs font-bold flex items-center space-x-0.5 border border-emerald-200"
                                              title={`વોટ્સએપ દ્વારા કામની લિંક / અપડેટ મોકલો (${stage.label})`}
                                            >
                                              <Phone className="h-2.5 w-2.5" />
                                              <span>WA</span>
                                            </a>
                                          )}
                                          {item.region === "foreign" && item.email && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                sendClientWorkLinkEmail(item);
                                              }}
                                              className="p-1 rounded-md bg-indigo-50 hover:bg-indigo-600 text-indigo-800 hover:text-white border border-indigo-200 transition"
                                              title={`ફોરેન ક્લાયન્ટને ઈમેઇલ મોકલો (${item.email})`}
                                            >
                                              <Mail className="h-2.5 w-2.5" />
                                            </button>
                                          )}
                                        </>
                                      );
                                    })()}

                                    {/* Stage Advance Arrow */}
                                    {stage.id !== "delivered_done" ? (
                                      <button
                                        type="button"
                                        title="આગલા સ્ટેજમાં ખસેડો"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const idx = STAGES.findIndex((s) => s.id === stage.id);
                                          if (idx < STAGES.length - 1) {
                                            handleMoveProjectStage(item.id, STAGES[idx + 1].id);
                                          }
                                        }}
                                        className="p-1 rounded-md bg-[#6B2E4C]/10 hover:bg-[#6B2E4C] text-[#6B2E4C] hover:text-white font-bold transition flex items-center"
                                      >
                                        <ChevronRight className="h-3 w-3" />
                                      </button>
                                    ) : (
                                      <span className="text-emerald-700 font-bold text-2xs">✓ પૂર્ણ</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── TAB 2: VISUAL CALENDAR VIEW & COMPLETE SLOTS REGISTER ── */}
          {effectiveAdminTab === "calendar" && currentPerms.canViewAllBookings && (
            <div className="space-y-4">
              {/* Sub-View Switcher: Monthly Calendar vs Register List */}
              <div className="bg-white rounded-2xl border border-[#E4E1DA] p-3 sm:px-4 flex flex-wrap items-center justify-between gap-3">
                <div className="bg-[#EFECE6] p-0.5 rounded-xl flex items-center text-xs">
                  <button
                    type="button"
                    onClick={() => setCalendarSubView("month")}
                    className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                      calendarSubView === "month"
                        ? "bg-white font-bold text-[#1C1C1E] shadow-2xs"
                        : "text-[#6E6E73] hover:text-[#1C1C1E]"
                    }`}
                  >
                    📅 માસિક કેલેન્ડર વ્યૂ
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarSubView("list")}
                    className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                      calendarSubView === "list"
                        ? "bg-white font-bold text-[#1C1C1E] shadow-2xs"
                        : "text-[#6E6E73] hover:text-[#1C1C1E]"
                    }`}
                  >
                    📋 સ્લોટ્સ રજિસ્ટર ({bookings.length})
                  </button>
                </div>

                {currentPerms.canCreateBooking && (
                  <button
                    type="button"
                    onClick={openNewBookingModal}
                    className="px-3.5 py-1.5 rounded-xl bg-[#6B2E4C] text-white text-xs font-bold hover:bg-[#58243E] transition-colors flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>+ નવું બુકિંગ ઉમેરો</span>
                  </button>
                )}
              </div>

              {calendarSubView === "month" ? (
                <MonthlyCalendarView
                  bookings={bookings}
                  staff={staff}
                  holidays={holidays}
                  onSelectBooking={(b) => setSelectedBookingForDetails(b)}
                  onAddBookingForDate={
                    currentPerms.canCreateBooking ? openNewBookingForDate : undefined
                  }
                />
              ) : (
                <div className="apple-glass-card rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-[#E5E5EA] pb-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-[#1C1C1E] flex items-center space-x-2">
                        <Calendar className="h-4 w-4 text-[#6B2E4C]" />
                        <span>તમામ બુકિંગ્સ અને સ્લોટ્સ રજિસ્ટર</span>
                      </h3>
                      <p className="text-xs text-[#8E8E93]">
                        લાઈવ વેબસાઇટ અને સ્ટુડિયોમાંથી બુક થયેલા તમામ કામનું લિસ્ટ • સ્લોટ તારીખ મુજબ
                      </p>
                    </div>
                  </div>

                {/* Filters & Search Row */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  {/* Status Filter Chips */}
                  <div className="bg-[#E5E5EA] p-0.5 rounded-xl flex items-center text-xs overflow-x-auto scrollbar-none">
                    <button
                      onClick={() => setBookingStatusFilter("all")}
                      className={`px-3 py-1 rounded-lg transition whitespace-nowrap ${
                        bookingStatusFilter === "all"
                          ? "bg-white font-bold text-[#1C1C1E] shadow-sm"
                          : "text-[#8E8E93]"
                      }`}
                    >
                      બધા ({bookings.length})
                    </button>
                    <button
                      onClick={() => setBookingStatusFilter("urgent")}
                      className={`px-3 py-1 rounded-lg transition whitespace-nowrap ${
                        bookingStatusFilter === "urgent"
                          ? "bg-white font-bold text-red-700 shadow-sm"
                          : "text-[#8E8E93]"
                      }`}
                    >
                      🔴 આજે/આવતીકાલે
                    </button>
                    <button
                      onClick={() => setBookingStatusFilter("active")}
                      className={`px-3 py-1 rounded-lg transition whitespace-nowrap ${
                        bookingStatusFilter === "active"
                          ? "bg-white font-bold text-[#6B2E4C] shadow-sm"
                          : "text-[#8E8E93]"
                      }`}
                    >
                      🎬 ચાલુ કામ
                    </button>
                    <button
                      onClick={() => setBookingStatusFilter("awaiting")}
                      className={`px-3 py-1 rounded-lg transition whitespace-nowrap ${
                        bookingStatusFilter === "awaiting"
                          ? "bg-white font-bold text-amber-800 shadow-sm"
                          : "text-[#8E8E93]"
                      }`}
                    >
                      ⏳ ડેટા બાકી
                    </button>
                    <button
                      onClick={() => setBookingStatusFilter("done")}
                      className={`px-3 py-1 rounded-lg transition whitespace-nowrap ${
                        bookingStatusFilter === "done"
                          ? "bg-white font-bold text-emerald-800 shadow-sm"
                          : "text-[#8E8E93]"
                      }`}
                    >
                      ✅ પૂર્ણ
                    </button>
                  </div>

                  {/* Search Bar */}
                  <div className="relative w-full sm:w-72">
                    <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8E8E93]" />
                    <input
                      type="text"
                      placeholder="કપલ, સ્ટુડિયો, કોડ કે ફોન શોધો..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#D1D1D6] bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                    />
                  </div>
                </div>

                {/* Table for Desktop / Tablet */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8F7F4] text-[#8E8E93] border-b border-[#E5E5EA] text-2xs uppercase tracking-wider font-semibold">
                      <tr>
                        <th className="px-3 py-2.5">સ્લોટ તારીખ</th>
                        <th className="px-3 py-2.5">કોડ & કપલ</th>
                        {currentPerms.canViewClientContacts && (
                          <th className="px-3 py-2.5">સંપર્ક / WhatsApp</th>
                        )}
                        <th className="px-3 py-2.5">પેકેજ & ફૂટેજ</th>
                        <th className="px-3 py-2.5">સોંપાયેલ એડિટર</th>
                        <th className="px-3 py-2.5">પાઇપલાઇન સ્ટેજ</th>
                        <th className="px-3 py-2.5">ડિલિવરી ટાર્ગેટ</th>
                        {currentPerms.canViewPricingAndInvoices && (
                          <th className="px-3 py-2.5">પેમેન્ટ</th>
                        )}
                        <th className="px-3 py-2.5 text-right">વિગતો</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5EA]">
                      {filteredCalendarBookings.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-[#8E8E93]">
                            કોઈ બુકિંગ મળ્યું નથી.
                          </td>
                        </tr>
                      ) : (
                        filteredCalendarBookings.map((b) => {
                          const dateInfo = getDateStatus(b.slotDate, b.deliveryDate);
                          const isLabhPancham = b.offerType === "labh_pancham_2026";
                          return (
                            <tr
                              key={b.id}
                              className={`transition ${
                                isLabhPancham
                                  ? "bg-amber-50/60 hover:bg-amber-100/60 border-l-4 border-amber-400"
                                  : "hover:bg-[#F8F7F4]/60"
                              }`}
                            >
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <span className={`px-2 py-0.5 rounded-lg border text-2xs font-semibold ${dateInfo.badge}`}>
                                  {dateInfo.label}
                                </span>
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="flex items-center space-x-1.5">
                                  <span className="font-mono font-bold text-[#6B2E4C] text-2xs">{b.code}</span>
                                  {isLabhPancham && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-bold text-2xs">
                                      🪔 મુહૂર્ત 15% OFF
                                    </span>
                                  )}
                                </div>
                                <p className="font-bold text-[#1C1C1E]">{b.coupleNames}</p>
                                <p className="text-2xs text-[#8E8E93] truncate max-w-[140px]">{b.studioOrClient}</p>
                              </td>
                              {currentPerms.canViewClientContacts && (
                                <td className="px-3 py-2.5 whitespace-nowrap">
                                  <p className="text-2xs font-mono text-[#3A3A3C]">{b.phone || "-"}</p>
                                  <a
                                    href={buildSafeWhatsAppUrl(
                                      b.phone,
                                      getWhatsAppStageMessage(b, undefined, currentPerms.canViewPricingAndInvoices),
                                      b.region
                                    )}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center space-x-1 text-2xs font-bold text-emerald-700 hover:underline pt-0.5"
                                  >
                                    <Phone className="h-2.5 w-2.5" />
                                    <span>WhatsApp</span>
                                  </a>
                                </td>
                              )}
                              <td className="px-3 py-2.5">
                                <p className="text-2xs font-medium text-[#1C1C1E] truncate max-w-[150px]">{b.packageType || "સ્ટાન્ડર્ડ"}</p>
                                {b.rawLink ? (
                                  <a
                                    href={b.rawLink}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center space-x-1 text-2xs text-[#6B2E4C] font-bold hover:underline"
                                  >
                                    <HardDrive className="h-2.5 w-2.5" />
                                    <span>ગૂગલ ડ્રાઇવ ↗</span>
                                  </a>
                                ) : (
                                  <span className="text-2xs text-amber-700 font-semibold">ડેટા પેન્ડિંગ</span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <select
                                  value={b.assignedTo || ""}
                                  onChange={(e) => assignBooking(b.id, e.target.value)}
                                  className="px-2 py-1 rounded-lg border border-[#D1D1D6] bg-white text-xs font-semibold text-[#1C1C1E] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                                >
                                  <option value="">⚠️ બિનસોંપાયેલ</option>
                                  {staff
                                    .filter((s) => s.role === "editor" || s.role === "admin")
                                    .map((ed) => (
                                      <option key={ed.id} value={ed.id}>
                                        👤 {ed.name}
                                      </option>
                                    ))}
                                </select>
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <select
                                  value={b.status}
                                  onChange={(e) => handleMoveProjectStage(b.id, e.target.value as any)}
                                  className="px-2 py-1 rounded-lg border border-[#D1D1D6] bg-white text-xs font-bold text-[#6B2E4C] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                                >
                                  {STAGES.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.stepNum}. {s.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap font-mono text-2xs font-bold text-[#6B2E4C]">
                                {b.deliveryDate || "-"}
                              </td>
                              {currentPerms.canViewPricingAndInvoices && (
                                <td className="px-3 py-2.5 whitespace-nowrap text-2xs">
                                  <span className="block font-mono font-bold text-[#1C1C1E]">
                                    ₹{(b.pricing?.totalAmount || 0).toLocaleString("en-IN")}
                                  </span>
                                  {isLabhPancham ? (
                                    b.pricing?.advancePaid ? (
                                      <span className="inline-block px-1.5 py-0.5 rounded text-2xs bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold">
                                        ✓ ₹1,000 કન્ફર્મ
                                      </span>
                                    ) : (
                                      <span className="inline-block px-1.5 py-0.5 rounded text-2xs bg-red-100 text-red-900 border border-red-300 font-bold">
                                        ⚠️ ₹1,000 પેમેન્ટ બાકી
                                      </span>
                                    )
                                  ) : b.pricing?.advancePaid ? (
                                    <span className="inline-block px-1.5 py-0.5 rounded text-2xs bg-emerald-100 text-emerald-800 font-semibold">
                                      ૫૦% એડવાન્સ ✓
                                    </span>
                                  ) : (
                                    <span className="inline-block px-1.5 py-0.5 rounded text-2xs bg-amber-100 text-amber-900 border border-amber-300 font-bold">
                                      ⏳ એડવાન્સ બાકી
                                    </span>
                                  )}
                                </td>
                              )}
                              <td className="px-3 py-2.5 whitespace-nowrap text-right space-x-1.5">
                                <button
                                  onClick={() => setSelectedBookingForDetails(b)}
                                  className="px-2 py-1 rounded-lg bg-[#E5E5EA] hover:bg-[#D1D1D6] text-[#1C1C1E] text-2xs font-bold"
                                >
                                  વિગતો
                                </button>
                                {(currentPerms.canViewPricingAndInvoices || currentPerms.canEditBooking) && (
                                  <div className="inline-flex items-center space-x-1">
                                    {currentPerms.canViewPricingAndInvoices && (
                                      <button
                                        onClick={() => setInvoiceModalBooking(b)}
                                        className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-2xs font-bold inline-flex items-center space-x-1"
                                        title="આ પ્રોજેક્ટનું સત્તાવાર બિલ / ઇન્વોઇસ બનાવો"
                                      >
                                        <FileText className="h-2.5 w-2.5" />
                                        <span>બિલ</span>
                                      </button>
                                    )}
                                    {currentPerms.canEditBooking && (
                                      <button
                                        onClick={() => {
                                          setSelectedBookingForDetails(b);
                                          startEditingBooking(b);
                                        }}
                                        className="px-2 py-1 rounded-lg bg-[#6B2E4C] hover:bg-[#58243E] text-white text-2xs font-bold inline-flex items-center space-x-1"
                                      >
                                        <Edit2 className="h-2.5 w-2.5" />
                                        <span>એડિટ</span>
                                      </button>
                                    )}
                                  </div>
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
              )}
            </div>
          )}

          {/* ── TAB: AI STUDIO ADVISOR & SMART WORKLOAD ── */}
          {effectiveAdminTab === "ai_advisor" && currentPerms.canViewAllBookings && (
            <AiAdvisorPanel
              bookings={bookings}
              staff={staff}
              clients={clients}
              holidays={holidays}
              leaves={leaveRequests}
              onAssignBooking={(bookingId, staffId) => {
                assignBooking(bookingId, staffId);
                const ed = staff.find((s) => s.id === staffId);
                setSyncNotice(
                  `✨ સ્લોટ ${ed ? ed.name.split(" ")[0] : "એડિટર"} ને સોંપાયો & ઈમેઈલ મોકલાયો!`
                );
                setTimeout(() => setSyncNotice(null), 3500);
              }}
              onOpenBooking={(b) => setSelectedBookingForDetails(b)}
            />
          )}

          {/* ── TAB: ACTIVITY SHEET (કામ, લિંક્સ અને ક્લાયન્ટ કરેક્શન શીટ) ── */}
          {effectiveAdminTab === "activity" && currentPerms.canViewAllBookings && (
            <ActivitySheetView
              activities={activities}
              bookings={bookings}
              onOpenBooking={(b) => setSelectedBookingForDetails(b)}
            />
          )}

          {/* ── TAB: INVOICES & BILLING ARCHIVE (વર્ષો સુધી સુરક્ષિત ક્લાઉડ આર્કાઇવ) ── */}
          {effectiveAdminTab === "invoices" && currentPerms.canViewPricingAndInvoices && (
            <div className="apple-glass-card rounded-2xl p-5 space-y-4 animate-fadeIn">
              {/* Header */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-[#E5E5EA] pb-3 gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#1C1C1E] flex items-center space-x-2">
                    <FileText className="h-4 w-4 text-[#6B2E4C]" />
                    <span>સત્તાવાર ઇન્વોઇસ & બિલિંગ આર્કાઇવ (10+ Years Cloud Invoices)</span>
                  </h3>
                  <p className="text-xs text-[#8E8E93]">
                    MongoDB Atlas ક્લાઉડમાં કાયમ માટે સચવાયેલા તમામ બિલ, ૫૦% એડવાન્સ, બાકી રકમ અને PDF ડાઉનલોડ
                  </p>
                </div>
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => {
                      setInvoiceModalBooking(null);
                      setShowNewInvoiceModal(true);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-[#6B2E4C] hover:bg-[#58243E] text-white text-xs font-bold transition flex items-center space-x-1 shadow-sm"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>+ નવું ઇન્વોઇસ બનાવો</span>
                  </button>
                </div>
              </div>

              {/* Financial KPI Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-purple-50/60 border border-purple-100 flex items-center justify-between">
                  <div>
                    <span className="text-2xs font-bold text-purple-700 uppercase">કુલ બિલિંગ (Total Invoiced)</span>
                    <div className="text-lg font-mono font-extrabold text-purple-900">
                      ₹{invoices.reduce((acc, i) => acc + (i.totalAmount || 0), 0).toLocaleString("en-IN")}
                    </div>
                  </div>
                  <span className="text-xl">🧾</span>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-100 flex items-center justify-between">
                  <div>
                    <span className="text-2xs font-bold text-emerald-700 uppercase">મળેલ ૫૦% એડવાન્સ (Collected)</span>
                    <div className="text-lg font-mono font-extrabold text-emerald-900">
                      ₹{invoices.reduce((acc, i) => acc + (i.advancePaid || 0), 0).toLocaleString("en-IN")}
                    </div>
                  </div>
                  <span className="text-xl">💰</span>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-100 flex items-center justify-between">
                  <div>
                    <span className="text-2xs font-bold text-amber-700 uppercase">બાકી રકમ (Balance Due)</span>
                    <div className="text-lg font-mono font-extrabold text-amber-900">
                      ₹{invoices.reduce((acc, i) => acc + (i.balanceDue || 0), 0).toLocaleString("en-IN")}
                    </div>
                  </div>
                  <span className="text-xl">⏳</span>
                </div>
              </div>

              {/* Search & Filter Bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
                <div className="relative flex-1 max-w-sm">
                  <Search className="h-3.5 w-3.5 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={invoiceSearchQuery}
                    onChange={(e) => setInvoiceSearchQuery(e.target.value)}
                    placeholder="ક્લાયન્ટ નામ, સ્ટુડિયો, કે બિલ નં. થી શોધો..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-[#D1D1D6] bg-white text-xs text-[#1C1C1E] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  />
                </div>
                <div className="flex items-center space-x-1 overflow-x-auto text-2xs font-bold">
                  {(["all", "paid", "partially_paid", "unpaid"] as const).map((st) => (
                    <button
                      key={st}
                      onClick={() => setInvoiceStatusFilter(st)}
                      className={`px-2.5 py-1 rounded-lg transition ${
                        invoiceStatusFilter === st
                          ? "bg-[#6B2E4C] text-white"
                          : "bg-white border border-[#E5E5EA] text-[#8E8E93] hover:text-[#1C1C1E]"
                      }`}
                    >
                      {st === "all" && "બધા"}
                      {st === "paid" && "ચુકવેલ (Paid)"}
                      {st === "partially_paid" && "૫૦% એડવાન્સ (Partial)"}
                      {st === "unpaid" && "બાકી (Unpaid)"}
                    </button>
                  ))}
                </div>
              </div>

              {/* Invoices List Table */}
              <div className="overflow-x-auto border border-[#E5E5EA] rounded-xl bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F7F4] text-[#8E8E93] text-2xs uppercase border-b border-[#E5E5EA]">
                    <tr>
                      <th className="px-3 py-2 font-bold">ઇન્વોઇસ નં. & તારીખ</th>
                      <th className="px-3 py-2 font-bold">ક્લાયન્ટ / સ્ટુડિયો</th>
                      <th className="px-3 py-2 font-bold">સર્વિસ / વિગત</th>
                      <th className="px-3 py-2 font-bold text-right">કુલ રકમ</th>
                      <th className="px-3 py-2 font-bold text-right">એડવાન્સ</th>
                      <th className="px-3 py-2 font-bold text-right">બાકી રકમ</th>
                      <th className="px-3 py-2 font-bold text-center">સ્ટેટસ</th>
                      <th className="px-3 py-2 font-bold text-center">એક્શન્સ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5EA]">
                    {invoices
                      .filter((inv) => {
                        if (invoiceStatusFilter !== "all" && inv.status !== invoiceStatusFilter) return false;
                        if (!invoiceSearchQuery.trim()) return true;
                        const q = invoiceSearchQuery.toLowerCase();
                        return (
                          inv.invoiceNumber.toLowerCase().includes(q) ||
                          inv.clientName.toLowerCase().includes(q) ||
                          (inv.studioName && inv.studioName.toLowerCase().includes(q)) ||
                          (inv.bookingCode && inv.bookingCode.toLowerCase().includes(q))
                        );
                      })
                      .map((inv) => (
                        <tr key={inv.id} className="hover:bg-[#F8F7F4]/80 transition">
                          <td className="px-3 py-2 font-mono font-bold text-[#6B2E4C]">
                            <div>{inv.invoiceNumber}</div>
                            <div className="text-2xs text-[#8E8E93] font-normal">{inv.issueDate}</div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-bold text-[#1C1C1E]">{inv.clientName}</div>
                            {inv.studioName && (
                              <div className="text-2xs text-[#8E8E93]">{inv.studioName}</div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-[#3A3A3C]">
                            {inv.items && inv.items.length > 0 ? (
                              <div>
                                <span className="font-medium">{inv.items[0].description}</span>
                                {inv.items[0].duration && (
                                  <span className="ml-1 text-2xs text-[#6B2E4C] font-mono font-bold">
                                    ({inv.items[0].duration})
                                  </span>
                                )}
                                {inv.items.length > 1 && (
                                  <span className="text-2xs text-[#8E8E93] ml-1">
                                    +{inv.items.length - 1} વધુ
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-[#8E8E93]">વિડિયો એડિટિંગ સર્વિસ</span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono font-bold text-[#1C1C1E] text-right">
                            ₹{inv.totalAmount?.toLocaleString("en-IN") || 0}
                          </td>
                          <td className="px-3 py-2 font-mono text-emerald-700 text-right">
                            ₹{inv.advancePaid?.toLocaleString("en-IN") || 0}
                          </td>
                          <td className="px-3 py-2 font-mono font-bold text-amber-700 text-right">
                            ₹{inv.balanceDue?.toLocaleString("en-IN") || 0}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-2xs font-bold uppercase inline-block ${
                                inv.status === "paid"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : inv.status === "partially_paid"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {inv.status === "paid"
                                ? "ચુકવેલ (Paid)"
                                : inv.status === "partially_paid"
                                ? "૫૦% એડવાન્સ"
                                : "બાકી (Unpaid)"}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <div className="flex items-center justify-center space-x-1">
                              <button
                                onClick={() => setSelectedInvoiceForView(inv)}
                                className="px-2 py-1 rounded-lg bg-[#6B2E4C] hover:bg-[#58243E] text-white text-2xs font-bold inline-flex items-center space-x-1"
                                title="સંપૂર્ણ સત્તાવાર બિલ જુઓ અને PDF સેવ કરો"
                              >
                                <Printer className="h-2.5 w-2.5" />
                                <span>PDF</span>
                              </button>
                              {inv.phone && (() => {
                                const invSym = inv.currency === "USD" ? "$" : inv.currency === "EUR" ? "€" : inv.currency === "GBP" ? "£" : "₹";
                                const invRegion: "indian" | "foreign" = inv.currency === "INR" ? "indian" : "foreign";
                                const invMsg =
                                  invRegion === "foreign"
                                    ? `Namaste ${inv.clientName},\nInvoice #${inv.invoiceNumber} from RSE Post Production:\nTotal: ${invSym}${inv.totalAmount.toLocaleString()}\nAdvance Paid: ${invSym}${inv.advancePaid.toLocaleString()}\nBalance Due: ${invSym}${inv.balanceDue.toLocaleString()}\nThank you! - RSE Studio`
                                    : `નમસ્તે ${inv.clientName},\nRSE પોસ્ટ પ્રોડક્શન તરફથી ઇન્વોઇસ #${inv.invoiceNumber}:\nકુલ રકમ: ${invSym}${inv.totalAmount.toLocaleString("en-IN")}\nમળેલ એડવાન્સ: ${invSym}${inv.advancePaid.toLocaleString("en-IN")}\nબાકી રકમ: ${invSym}${inv.balanceDue.toLocaleString("en-IN")}\nથેન્ક યુ! - RSE Studio`;
                                return (
                                  <a
                                    href={buildSafeWhatsAppUrl(inv.phone, invMsg, invRegion)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-2xs font-bold"
                                    title="WhatsApp પર મોકલો"
                                  >
                                    WA
                                  </a>
                                );
                              })()}
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDialog({
                                    title: "ઇન્વોઇસ ડિલીટ કરો?",
                                    message: `શું તમે ઇન્વોઇસ ${inv.invoiceNumber} કાયમ માટે ડિલીટ કરવા માંગો છો?`,
                                    confirmLabel: "હા, ડિલીટ કરો",
                                    onConfirm: () => deleteInvoice(inv.id),
                                  });
                                }}
                                className="px-1.5 py-1 text-red-500 hover:text-red-700 text-xs cursor-pointer"
                                title="ડીલીટ"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    {invoices.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-[#8E8E93]">
                          <FileText className="h-8 w-8 text-[#D1D1D6] mx-auto mb-2" />
                          <p className="font-bold text-xs">હજુ સુધી કોઈ ઇન્વોઇસ બનાવવામાં આવ્યું નથી</p>
                          <p className="text-2xs text-[#8E8E93] mt-1">
                            તમે "+ નવું ઇન્વોઇસ બનાવો" અથવા કાનબાન બોર્ડ પરથી સીધું જ બિલ જનરેટ કરી શકો છો.
                          </p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {effectiveAdminTab === "staff" && currentPerms.canManageStaffAndSalary && (
            <div className="apple-glass-card rounded-2xl p-5 space-y-4 animate-fadeIn">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-[#E5E5EA] pb-3 gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#1C1C1E]">
                    સ્ટુડિયો સ્ટાફ, પરમિશન અને પેરોલ રજિસ્ટર (Master Payroll & Access Control)
                  </h3>
                  <p className="text-xs text-[#8E8E93]">
                    નવા એમ્પ્લોયી ઉમેરો, કોને કઈ સ્ક્રીન દેખાવી જોઈએ તેની પરમિશન સેટ કરો, હાજરી અને પે-સ્લિપ
                  </p>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-mono font-bold text-[#6B2E4C] bg-[#6B2E4C]/10 px-3 py-1 rounded-xl border border-[#6B2E4C]/20">
                    Monthly Payroll: ₹
                    {staff.reduce((acc, s) => acc + s.baseSalary, 0).toLocaleString("en-IN")}
                  </span>
                  <button
                    onClick={() => {
                      setNewStaffRole("editor");
                      setNewStaffPermissions(getRoleDefaultPermissions("editor"));
                      setShowAddStaffModal(true);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#6B2E4C] text-white text-xs font-bold hover:bg-[#58243E] transition flex items-center space-x-1"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>+ નવો એમ્પ્લોયી</span>
                  </button>
                </div>
              </div>

              {/* Staff Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F7F4] text-[#8E8E93] border-b border-[#E5E5EA] text-2xs uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="px-4 py-3">કર્મચારી (Staff)</th>
                      <th className="px-4 py-3">રોલ & પરમિશન (Access)</th>
                      <th className="px-4 py-3">આજની હાજરી</th>
                      <th className="px-4 py-3">બેઝિક પગાર</th>
                      <th className="px-4 py-3">સોંપાયેલ / પૂર્ણ ફિલ્મો</th>
                      <th className="px-4 py-3 text-right">ક્રિયા</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5EA]">
                    {staff.map((member) => {
                      const todayStr = new Date().toISOString().split("T")[0];
                      const record = attendance.find(
                        (a) => a.staffId === member.id && a.date === todayStr
                      );
                      const isOnline = record && !record.punchOut;
                      const assignedCount = bookings.filter((b) => b.assignedTo === member.id).length;
                      const deliveredCount = bookings.filter(
                        (b) => b.assignedTo === member.id && b.status === "delivered_done"
                      ).length;
                      const memberPerms = getEffectivePermissions(member);
                      const isMemberSuper = isSuperAdminUser(member);
                      const activePermCount = Object.values(memberPerms).filter(Boolean).length;

                      return (
                        <tr key={member.id} className="hover:bg-white/60 transition">
                          <td className="px-4 py-3">
                            <div className="flex items-center space-x-1.5">
                              <p className="font-bold text-[#1C1C1E]">{member.name}</p>
                              {!member.isActive && (
                                <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[9px] font-bold">
                                  બંધ
                                </span>
                              )}
                            </div>
                            <p className="text-2xs text-[#8E8E93] font-mono">{member.email}</p>
                          </td>
                          <td className="px-4 py-3 space-y-1">
                            <span className="inline-block px-2 py-0.5 rounded-md bg-[#E5E5EA] text-[#3A3A3C] font-semibold text-2xs capitalize">
                              {isMemberSuper ? "👑 Super Admin" : member.role}
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {isMemberSuper ? (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-50 text-[#6B2E4C] border border-[#6B2E4C]/20 font-bold">
                                  સંપૂર્ણ કંટ્રોલ (All Access)
                                </span>
                              ) : activePermCount === 0 ? (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 border border-gray-200">
                                  ફક્ત પોતાના એડિટ્સ
                                </span>
                              ) : (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                                  {activePermCount}/9 પરમિશન ચાલુ
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {isOnline ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-2xs border border-emerald-200">
                                ● In Duty ({record?.device || "mac"})
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-[#E5E5EA] text-[#8E8E93] text-2xs">
                                Offline
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono font-bold text-[#1C1C1E]">
                            ₹{member.baseSalary.toLocaleString("en-IN")}
                          </td>
                          <td className="px-4 py-3 text-2xs font-medium text-[#3A3A3C]">
                            {assignedCount} Assigned • {deliveredCount} Done
                          </td>
                          <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                            <button
                              onClick={() =>
                                setEditingStaffMember({
                                  ...member,
                                  permissions: getEffectivePermissions(member),
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-[#6B2E4C]/10 hover:bg-[#6B2E4C] text-[#6B2E4C] hover:text-white text-2xs font-bold transition"
                              title="પરમિશન, પાસવર્ડ અને પગાર મેનેજ કરો"
                            >
                              🔐 પરમિશન / એડિટ
                            </button>
                            <button
                              onClick={() => setSelectedStaffForSlip(member)}
                              className="px-2.5 py-1 rounded-lg border border-[#D1D1D6] hover:bg-white text-2xs font-semibold"
                            >
                              Pay Slip
                            </button>
                            {!isMemberSuper && (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDialog({
                                    title: "સ્ટાફ ખાતું હટાવો?",
                                    message: `શું તમે ખરેખર ${member.name} નું ખાતું સિસ્ટમમાંથી હટાવવા માંગો છો?`,
                                    confirmLabel: "હા, હટાવો",
                                    onConfirm: () => deleteStaff(member.id),
                                  });
                                }}
                                className="p-1 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── TAB 5: LEAVE MANAGEMENT (રજા અરજી) ── */}
          {effectiveAdminTab === "leaves" && currentPerms.canManageStaffAndSalary && (
            <div className="apple-glass-card rounded-2xl p-5 space-y-4 animate-fadeIn">
              <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#1C1C1E]">
                    સ્ટાફ રજા અરજીઓ (Leave Applications)
                  </h3>
                  <p className="text-xs text-[#8E8E93]">
                    કર્મચારીઓ દ્વારા મોકલાયેલી રજાઓની સમીક્ષા કરો અને મંજૂર કે અસ્વીકાર કરો
                  </p>
                </div>
                <span className="text-xs font-semibold px-3 py-1 rounded-xl bg-amber-50 text-amber-900 border border-amber-200">
                  {leaveRequests.filter((l) => l.status === "pending").length} બાકી અરજીઓ
                </span>
              </div>

              <div className="space-y-3">
                {leaveRequests.length === 0 ? (
                  <p className="text-xs text-[#8E8E93] text-center py-6">કોઈ રજા અરજી આવેલી નથી.</p>
                ) : (
                  leaveRequests.map((lv) => (
                    <div
                      key={lv.id}
                      className="p-4 rounded-xl border border-[#E5E5EA] bg-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-[#1C1C1E]">{lv.staffName}</span>
                          <span className="px-2 py-0.5 rounded-full bg-[#E5E5EA] text-[#3A3A3C] text-2xs capitalize">
                            {lv.type} Leave
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-2xs font-bold ${
                              lv.status === "approved"
                                ? "bg-emerald-100 text-emerald-800"
                                : lv.status === "rejected"
                                ? "bg-red-100 text-red-800"
                                : "bg-amber-100 text-amber-900"
                            }`}
                          >
                            {lv.status === "approved"
                              ? "✓ મંજૂર (Approved)"
                              : lv.status === "rejected"
                              ? "✕ અસ્વીકાર (Rejected)"
                              : "● સમીક્ષા બાકી (Pending)"}
                          </span>
                        </div>
                        <p className="text-2xs text-[#8E8E93]">
                          તારીખ: <strong>{lv.startDate}</strong> થી <strong>{lv.endDate}</strong> ({lv.totalDays} દિવસ)
                        </p>
                        <p className="text-xs text-[#3A3A3C] bg-[#F8F7F4] p-2 rounded-lg border border-[#E5E5EA]">
                          કારણ: "{lv.reason}"
                        </p>
                        {lv.adminComment && (
                          <p className="text-2xs text-[#6B2E4C] italic">
                            એડમિન નોટ: {lv.adminComment}
                          </p>
                        )}
                      </div>

                      {/* Action buttons if pending (Inline note bar — zero browser prompt()) */}
                      {lv.status === "pending" && (
                        <div className="flex flex-col items-end space-y-2 shrink-0">
                          {reviewingLeave?.id === lv.id ? (
                            <div className="flex flex-wrap items-center gap-1.5 bg-[#F8F7F4] p-2 rounded-xl border border-[#E5E5EA]">
                              <input
                                type="text"
                                autoFocus
                                value={reviewingLeave.note}
                                onChange={(e) =>
                                  setReviewingLeave({
                                    ...reviewingLeave,
                                    note: e.target.value,
                                  })
                                }
                                placeholder={
                                  reviewingLeave.action === "approved"
                                    ? "મંજૂરી નોંધ (વૈકલ્પિક)..."
                                    : "અસ્વીકારનું કારણ લખો..."
                                }
                                className="px-2.5 py-1 rounded-lg border border-[#D1D1D6] bg-white text-xs w-44 focus:outline-none focus:border-[#6B2E4C]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  updateLeaveStatus(
                                    lv.id,
                                    reviewingLeave.action,
                                    reviewingLeave.note.trim() || undefined
                                  );
                                  setReviewingLeave(null);
                                }}
                                className={`px-2.5 py-1 rounded-lg text-white font-bold text-xs cursor-pointer ${
                                  reviewingLeave.action === "approved"
                                    ? "bg-emerald-600 hover:bg-emerald-700"
                                    : "bg-red-600 hover:bg-red-700"
                                }`}
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setReviewingLeave(null)}
                                className="px-2 py-1 rounded-lg bg-white border border-[#D1D1D6] text-xs text-[#636366] hover:text-[#1C1C1E] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center space-x-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setReviewingLeave({ id: lv.id, action: "approved", note: "" })
                                }
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700 transition-colors cursor-pointer"
                              >
                                ✓ Approve
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setReviewingLeave({ id: lv.id, action: "rejected", note: "" })
                                }
                                className="px-3 py-1.5 rounded-xl bg-red-600 text-white font-bold text-xs hover:bg-red-700 transition-colors cursor-pointer"
                              >
                                ✕ Reject
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ── TAB 6: CLIENTS DIRECTORY & LEDGER ── */}
          {effectiveAdminTab === "clients" && currentPerms.canViewClientsDirectory && (() => {
            const q = clientSearchQuery.trim().toLowerCase();
            const filteredClients = clients.filter((c) => {
              if (!q) return true;
              return (
                (c.studioName || "").toLowerCase().includes(q) ||
                (c.contactPerson || "").toLowerCase().includes(q) ||
                (c.phone || "").toLowerCase().includes(q) ||
                (c.email || "").toLowerCase().includes(q)
              );
            });
            const totalPendingINR = clients
              .filter((c) => c.region !== "foreign")
              .reduce((sum, c) => sum + (c.totalPending || 0), 0);
            const totalPendingUSD = clients
              .filter((c) => c.region === "foreign")
              .reduce((sum, c) => sum + (c.totalPending || 0), 0);

            return (
              <div className="space-y-4">
                {/* Clients Summary & Search Bar */}
                <div className="bg-white rounded-2xl border border-[#E4E1DA] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <div>
                      <span className="text-[11px] text-[#6E6E73] font-medium block">કુલ ક્લાયન્ટ્સ / સ્ટુડિયો</span>
                      <span className="text-lg font-extrabold text-[#1C1C1E] tabular-nums">
                        {clients.length}
                      </span>
                    </div>
                    <div className="h-7 w-px bg-[#E4E1DA]" />
                    <div>
                      <span className="text-[11px] text-[#6E6E73] font-medium block">કુલ બાકી ઉઘરાણી (INR)</span>
                      <span className="text-lg font-extrabold text-[#6B2E4C] tabular-nums">
                        ₹{totalPendingINR.toLocaleString("en-IN")}
                      </span>
                    </div>
                    {totalPendingUSD > 0 && (
                      <>
                        <div className="h-7 w-px bg-[#E4E1DA]" />
                        <div>
                          <span className="text-[11px] text-[#6E6E73] font-medium block">ફોરેન બાકી (USD)</span>
                          <span className="text-lg font-extrabold text-indigo-700 tabular-nums">
                            ${totalPendingUSD.toLocaleString("en-US")}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="relative w-full sm:w-72">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8E8E93] pointer-events-none" />
                    <input
                      type="text"
                      value={clientSearchQuery}
                      onChange={(e) => setClientSearchQuery(e.target.value)}
                      placeholder="સ્ટુડિયો, કપલ કે ફોન નંબરથી શોધો…"
                      className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#D1D1D6] bg-[#FAF9F6] focus:bg-white text-xs focus:outline-none focus:border-[#6B2E4C]"
                    />
                  </div>
                </div>

                {filteredClients.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#E4E1DA] p-10 text-center space-y-2">
                    <UserCheck className="h-8 w-8 text-[#D1D1D6] mx-auto" />
                    <p className="text-sm font-bold text-[#1C1C1E]">
                      {clients.length === 0 ? "હજુ કોઈ ક્લાયન્ટ્સ નથી" : "કોઈ ક્લાયન્ટ મળ્યો નથી"}
                    </p>
                    <p className="text-xs text-[#6E6E73]">
                      જ્યારે પણ નવો સ્લોટ બુક થશે ત્યારે સ્ટુડિયો પ્રોફાઇલ આપમેળે અહીં ઉમેરાશે.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {filteredClients.map((c) => {
                      const currencySymbol = c.region === "foreign" ? "$" : "₹";
                      return (
                        <div
                          key={c.id}
                          className="p-4 rounded-2xl border border-[#E4E1DA] bg-white space-y-3 shadow-2xs hover:border-[#6B2E4C]/30 transition-colors flex flex-col justify-between"
                        >
                          <div className="space-y-2.5">
                            <div className="flex justify-between items-start gap-2">
                              <div className="min-w-0">
                                <h4 className="font-bold text-sm text-[#1C1C1E] truncate">
                                  {c.studioName}
                                </h4>
                                <p className="text-xs text-[#6E6E73] truncate">{c.contactPerson}</p>
                              </div>
                              <span className="px-2 py-0.5 rounded-full bg-[#F3F1EC] text-[#3A3A3C] text-[11px] font-semibold capitalize shrink-0">
                                {c.region === "foreign" ? "Foreign" : "India"}
                              </span>
                            </div>

                            <div className="text-xs text-[#6E6E73] space-y-0.5 font-mono">
                              <p>{c.phone || "ફોન નંબર નથી"}</p>
                              {c.email && <p className="truncate font-sans">{c.email}</p>}
                            </div>

                            {/* Client Mini Ledger */}
                            <div className="grid grid-cols-3 gap-1.5 bg-[#FAF9F6] p-2.5 rounded-xl border border-[#E4E1DA] text-center">
                              <div>
                                <span className="text-[10px] text-[#6E6E73] block">સ્લોટ્સ</span>
                                <span className="text-xs font-extrabold text-[#1C1C1E] tabular-nums">
                                  {c.totalBookings}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-[#6E6E73] block">કુલ બિલ</span>
                                <span className="text-xs font-bold text-[#1C1C1E] tabular-nums">
                                  {currencySymbol}{(c.totalBilled || 0).toLocaleString("en-IN")}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-[#6E6E73] block">બાકી</span>
                                <span
                                  className={`text-xs font-extrabold tabular-nums ${
                                    (c.totalPending || 0) > 0 ? "text-[#6B2E4C]" : "text-emerald-700"
                                  }`}
                                >
                                  {currencySymbol}{(c.totalPending || 0).toLocaleString("en-IN")}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2 pt-2 border-t border-[#E4E1DA]">
                            <div className="grid grid-cols-3 gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedClientForLedger(c)}
                                className="px-2 py-1.5 rounded-xl bg-[#F3F1EC] text-[#1C1C1E] text-[11px] font-bold hover:bg-[#6B2E4C]/10 hover:text-[#6B2E4C] transition-colors flex items-center justify-center space-x-1 cursor-pointer"
                              >
                                <FileText className="h-3 w-3" />
                                <span>ખાતાવહી</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openNewBookingForClient(c)}
                                className="px-2 py-1.5 rounded-xl bg-[#6B2E4C] text-white text-[11px] font-bold hover:bg-[#58243E] transition-colors flex items-center justify-center space-x-1 cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                                <span>નવો સ્લોટ</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchQuery(
                                    c.studioName && c.studioName !== "ડાયરેક્ટ ક્લાયન્ટ"
                                      ? c.studioName
                                      : c.phone || c.contactPerson
                                  );
                                  setCalendarSubView("list");
                                  setAdminTab("calendar");
                                }}
                                className="px-2 py-1.5 rounded-xl border border-[#D1D1D6] bg-white text-[#1C1C1E] text-[11px] font-semibold hover:bg-[#FAF9F6] transition-colors cursor-pointer"
                              >
                                સ્લોટ ({c.totalBookings})
                              </button>
                            </div>

                            <div className="flex items-center justify-between text-[11px] pt-0.5">
                              <a
                                href={buildSafeWhatsAppUrl(c.phone, "", c.region)}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold hover:bg-emerald-100 flex items-center space-x-1"
                              >
                                <Phone className="h-3 w-3" />
                                <span>WhatsApp</span>
                              </a>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingClientWhatsApp({
                                    id: c.id,
                                    studioName: c.studioName,
                                    url: c.whatsappGroupUrl || "",
                                  })
                                }
                                className="text-[#6B2E4C] font-semibold hover:underline cursor-pointer"
                              >
                                {c.whatsappGroupUrl ? "Group Link સુધારો" : "+ Group Link"}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ── TAB 7: SETTINGS & BACKUP ── */}
          {effectiveAdminTab === "settings" && currentPerms.canManageSettings && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fadeIn">
              {/* Cloud Database (MongoDB Atlas) Card */}
              <div className="apple-glass-card rounded-2xl p-5 space-y-4 lg:col-span-2 border border-[#E5E5EA]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E5EA] pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#1C1C1E] flex items-center space-x-2">
                      <Cloud className="h-4 w-4 text-[#6B2E4C]" />
                      <span>ક્લાઉડ ડેટાબેઝ (MongoDB Atlas Live Sync)</span>
                    </h3>
                    <p className="text-xs text-[#8E8E93]">
                      બુકિંગ સાઇટ (book.rsegnr.in) અને Mac/iPhone એપ વચ્ચે લાઈવ રિયલ-ટાઇમ ક્લાઉડ સ્ટોરેજ
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span
                      className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-2xs font-bold ${
                        dbStatus?.connected
                          ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                          : "bg-amber-100 text-amber-900 border border-amber-300"
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${dbStatus?.connected ? "bg-emerald-500 animate-pulse" : "bg-amber-500"}`} />
                      <span>{dbStatus?.connected ? "🟢 ક્લાઉડ સક્રિય (MongoDB Live)" : "🟡 લોકલ ફાઈલ & સર્વર બ્રિજ સક્રિય"}</span>
                    </span>
                    <button
                      type="button"
                      onClick={checkDbStatus}
                      className="p-1.5 rounded-lg text-[#8E8E93] hover:text-[#1C1C1E] hover:bg-[#E5E5EA]"
                      title="સ્ટેટસ ચકાસો"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {dbMessage && (
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs">
                    {dbMessage}
                  </div>
                )}

                <form onSubmit={handleConnectMongo} className="space-y-3">
                  <div>
                    <label className="block text-2xs font-bold text-[#3A3A3C] uppercase mb-1">
                      MongoDB Connection URI (Atlas કનેક્શન સ્ટ્રિંગ):
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="password"
                        value={mongoUriInput}
                        onChange={(e) => setMongoUriInput(e.target.value)}
                        placeholder="mongodb+srv://username:password@cluster0.mongodb.net/?retryWrites=true&w=majority"
                        className="flex-1 px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#6B2E4C]"
                      />
                      <button
                        type="submit"
                        disabled={isSavingDb}
                        className="px-4 py-2 rounded-xl bg-[#6B2E4C] text-white font-bold text-xs hover:bg-[#58243E] transition shrink-0 flex items-center justify-center space-x-1.5 shadow-sm disabled:opacity-50"
                      >
                        {isSavingDb ? (
                          <>
                            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            <span>કનેક્ટ થાય છે...</span>
                          </>
                        ) : (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>કનેક્ટ & ક્લાઉડમાં સિન્ક કરો</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <p className="text-2xs text-[#8E8E93] leading-relaxed">
                    💡 <strong>સરળ માર્ગદર્શિકા:</strong> <a href="https://cloud.mongodb.com" target="_blank" rel="noreferrer" className="text-[#6B2E4C] underline font-bold">cloud.mongodb.com</a> પર ૧ મિનિટમાં ૧૦૦% ફ્રી M0 ક્લસ્ટર બનાવી, તેનું કનેક્શન URL અહીં પેસ્ટ કરી શકો છો. જો URL ન હોય તો પણ ચિંતા કરવાની જરૂર નથી—આપણો <strong>Live Server Bridge</strong> બેકગ્રાઉન્ડમાં આપમેળે તમામ સ્લોટ્સ સિન્ક કરતો રહે છે!
                  </p>
                </form>
              </div>
              {/* Backup & System */}
              <div className="apple-glass-card rounded-2xl p-5 space-y-4">
                <div className="border-b border-[#E5E5EA] pb-2">
                  <h3 className="text-sm font-bold text-[#1C1C1E]">
                    સુરક્ષિત બેકઅપ અને ડેટા સિંક (Backup System)
                  </h3>
                  <p className="text-xs text-[#8E8E93]">
                    તમારા સ્ટુડિયોના તમામ ડેટાની ૧-ક્લિક સ્થાનિક ફાઇલ ડાઉનલોડ કરો
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-3">
                  <div className="flex items-center space-x-2 text-emerald-900 font-bold">
                    <ShieldCheck className="h-5 w-5 text-emerald-700" />
                    <span>ડેટા બેકઅપ સુરક્ષા: સક્રિય</span>
                  </div>
                  <p className="text-2xs text-emerald-800 leading-relaxed">
                    તમામ બુકિંગ્સ, સ્ટાફ માહિતી, પાસવર્ડ્સ, દૈનિક હાજરી, રજા અરજીઓ અને પેરોલ હિસાબ
                    એક જ ફાઇલમાં સાચવવામાં આવે છે.
                  </p>
                  <button
                    onClick={handleDownloadBackup}
                    className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-xs hover:bg-emerald-800 transition flex items-center justify-center space-x-2 shadow-sm"
                  >
                    <Download className="h-4 w-4" />
                    <span>સંપૂર્ણ ડેટા બેકઅપ ડાઉનલોડ કરો (JSON)</span>
                  </button>
                </div>

                {/* Holiday manager */}
                <div className="space-y-3 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-[#1C1C1E]">
                      જાહેર રજાઓ અને બંધ દિવસો ({holidays.length})
                    </h4>
                    <button
                      type="button"
                      onClick={async () => {
                        const merged = mergeAnnualFestivals(holidays);
                        const addedCount = merged.length - holidays.length;
                        try {
                          const res = await fetch("/api/studio-settings", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ holidays: merged }),
                          });
                          if (res.ok) {
                            await syncLiveBookings();
                            setSyncNotice(
                              addedCount > 0
                                ? `✨ ${addedCount} વાર્ષિક તહેવારો (2026–2028) ઑટોમેટિક ઉમેરાયા!`
                                : "✓ બધા વાર્ષિક તહેવારો પહેલેથી અપડેટેડ છે!"
                            );
                          } else {
                            setSyncNotice("⚠️ તહેવારો સેવ કરવામાં એરર આવ્યો.");
                          }
                        } catch {
                          setSyncNotice("⚠️ નેટવર્ક એરર.");
                        }
                        setTimeout(() => setSyncNotice(null), 4000);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#6B2E4C]/10 hover:bg-[#6B2E4C] text-[#6B2E4C] hover:text-white text-[11px] font-bold transition cursor-pointer"
                    >
                      🔄 વાર્ષિક તહેવારો ઑટો-સિંક (2026–2028)
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={newHolidayDate}
                      onChange={(e) => setNewHolidayDate(e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-[#D1D1D6] text-xs bg-white"
                    />
                    <input
                      type="text"
                      placeholder="તહેવારનું નામ..."
                      value={newHolidayName}
                      onChange={(e) => setNewHolidayName(e.target.value)}
                      className="flex-1 px-3 py-1.5 rounded-xl border border-[#D1D1D6] text-xs bg-white"
                    />
                    <button
                      onClick={() => {
                        if (newHolidayDate && newHolidayName.trim()) {
                          addHoliday({ date: newHolidayDate, name: newHolidayName.trim() });
                          setNewHolidayDate("");
                          setNewHolidayName("");
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#6B2E4C] text-white text-xs font-bold"
                    >
                      ઉમેરો
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {holidays.map((h) => (
                      <div
                        key={h.date}
                        className="p-2 rounded-lg border border-[#E5E5EA] bg-white flex justify-between items-center text-xs"
                      >
                        <span>
                          <strong>{h.date}</strong> — {h.name}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDialog({
                              title: "રજા ડિલીટ કરો?",
                              message: `શું તમે "${h.date} — ${h.name}" રજા કેલેન્ડરમાંથી કાઢવા માંગો છો?`,
                              confirmLabel: "હા, ડિલીટ કરો",
                              onConfirm: () => removeHoliday(h.date),
                            })
                          }
                          className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                          aria-label={`${h.name} ડિલીટ કરો`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Service Pricing & MyBillBook Items Master + Daily Digest Controls */}
              <div className="space-y-4">
                <ServicesMasterCard
                  services={services}
                  onAddService={addServiceItem}
                  onUpdateService={updateServiceItem}
                  onDeleteService={deleteServiceItem}
                />

                {/* Daily Morning (9:30 AM) & Evening (8:30 PM) Work Email Digest */}
                <div className="bg-white border border-black/[0.06] rounded-[18px] p-5 shadow-sm space-y-3">
                  <div>
                    <h4 className="text-[14px] font-bold text-[#1d1d1f] flex items-center space-x-2">
                      <Mail className="h-4 w-4 text-[#6B2E4C]" />
                      <span>રોજિંદો કામનો મેલ (Daily 9:30 AM &amp; 8:30 PM Digest)</span>
                    </h4>
                    <p className="text-[11px] text-[#86868b] mt-0.5">
                      રોજ સવારે 9:30 વાગ્યે આજનું કામ અને સાંજે 8:30 વાગ્યે પૂર્ણ થયેલા કામનો રિપોર્ટ તમને અને ટીમને Zoho Email થી આપોઆપ જાય છે.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isSendingDigest}
                      onClick={async () => {
                        setIsSendingDigest(true);
                        setDigestStatusMsg(null);
                        try {
                          const r = await fetch("/api/digest/daily", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ mode: "morning", force: true }),
                          });
                          const d = await r.json();
                          setDigestStatusMsg(
                            d?.success
                              ? `✓ સવારનો પ્લાન મેલ ${d.sentCount} લોકોને મોકલાયો!`
                              : `⚠️ ${d?.error || "મેલ મોકલી શકાયો નહીં"}`
                          );
                        } catch {
                          setDigestStatusMsg("⚠️ નેટવર્ક એરર.");
                        } finally {
                          setIsSendingDigest(false);
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#6B2E4C] hover:bg-[#58243E] text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
                    >
                      ☀️ હમણાં સવારનો મેલ મોકલો (9:30 AM)
                    </button>
                    <button
                      type="button"
                      disabled={isSendingDigest}
                      onClick={async () => {
                        setIsSendingDigest(true);
                        setDigestStatusMsg(null);
                        try {
                          const r = await fetch("/api/digest/daily", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ mode: "evening", force: true }),
                          });
                          const d = await r.json();
                          setDigestStatusMsg(
                            d?.success
                              ? `✓ સાંજનો રિપોર્ટ મેલ ${d.sentCount} લોકોને મોકલાયો!`
                              : `⚠️ ${d?.error || "મેલ મોકલી શકાયો નહીં"}`
                          );
                        } catch {
                          setDigestStatusMsg("⚠️ નેટવર્ક એરર.");
                        } finally {
                          setIsSendingDigest(false);
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#1F2937] hover:bg-[#111827] text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
                    >
                      🌙 હમણાં સાંજનો રિપોર્ટ મોકલો (8:30 PM)
                    </button>
                  </div>
                  {digestStatusMsg && (
                    <p className="text-xs font-semibold text-emerald-700">{digestStatusMsg}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── TAB 8: PERSONAL LEAVE & PAY SLIP FOR NON-SUPER-ADMIN STAFF ── */}
          {effectiveAdminTab === "my_desk" && !isSuperAdmin && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-fadeIn">
              <div className="apple-glass-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#1C1C1E]">મારી રજા અરજીઓ</h3>
                    <p className="text-xs text-[#8E8E93]">રજા માટે અરજી કરો અને સ્ટેટસ જુઓ</p>
                  </div>
                  <button
                    onClick={() => setShowLeaveApplyModal(true)}
                    className="px-3 py-1.5 rounded-xl bg-[#6B2E4C] text-white text-xs font-bold hover:bg-[#58243E] transition"
                  >
                    + રજા અરજી
                  </button>
                </div>
                <div className="space-y-2.5">
                  {leaveRequests.filter((l) => l.staffId === currentUser.id).length === 0 ? (
                    <p className="text-xs text-[#8E8E93] text-center py-6">કોઈ રજા અરજી નથી.</p>
                  ) : (
                    leaveRequests
                      .filter((l) => l.staffId === currentUser.id)
                      .map((lv) => (
                        <div key={lv.id} className="p-3 rounded-xl border border-[#E5E5EA] bg-white text-xs space-y-1">
                          <div className="flex justify-between items-center">
                            <span className="font-bold">{lv.startDate} થી {lv.endDate} ({lv.totalDays} દિવસ)</span>
                            <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] text-2xs font-bold capitalize">{lv.status}</span>
                          </div>
                          <p className="text-[#3A3A3C]">{lv.reason}</p>
                        </div>
                      ))
                  )}
                </div>
              </div>
              <div className="apple-glass-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#1C1C1E]">મારો માસિક પગાર & હાજરી</h3>
                    <p className="text-xs text-[#8E8E93]">તમારા બેઝિક પગાર અને હાજરીની વિગત</p>
                  </div>
                  <button
                    onClick={() => setSelectedStaffForSlip(currentUser)}
                    className="px-3 py-1.5 rounded-xl border border-[#D1D1D6] hover:bg-white text-xs font-bold"
                  >
                    Pay Slip જુઓ
                  </button>
                </div>
                <div className="p-4 rounded-xl bg-white border border-[#E5E5EA] space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#8E8E93]">બેઝિક માસિક પગાર:</span>
                    <span className="font-mono font-bold text-[#1C1C1E]">₹{currentUser.baseSalary.toLocaleString("en-IN")}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8E8E93]">કુલ હાજરી દિવસ:</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {attendance.filter((a) => a.staffId === currentUser.id).length} દિવસ
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── iPhone / Mobile Native Bottom Navigation Bar (Permission Gated + More Drawer) ── */}
          {showMobileMoreSheet && (
            <div
              className="md:hidden fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end"
              onClick={() => setShowMobileMoreSheet(false)}
            >
              <div
                className="w-full bg-white rounded-t-3xl p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3 shadow-2xl border-t border-[#E5E5EA]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-2">
                  <span className="text-xs font-extrabold text-[#1C1C1E]">સ્ટુડિયો મેનૂ (More Tabs)</span>
                  <button
                    type="button"
                    onClick={() => setShowMobileMoreSheet(false)}
                    className="p-1 rounded-lg text-[#6E6E73]"
                    aria-label="Close menu"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {currentPerms.canViewAllBookings && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdminTab("ai_advisor");
                        setShowMobileMoreSheet(false);
                      }}
                      className={`p-3 rounded-2xl border text-center font-bold space-y-1 ${
                        effectiveAdminTab === "ai_advisor"
                          ? "bg-[#6B2E4C] text-white border-[#6B2E4C]"
                          : "bg-[#FAF9F6] text-[#1C1C1E] border-[#E4E1DA]"
                      }`}
                    >
                      <Sparkles className="h-4 w-4 mx-auto" />
                      <span className="block text-[11px]">AI સલાહકાર</span>
                    </button>
                  )}
                  {currentPerms.canViewAllBookings && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdminTab("activity");
                        setShowMobileMoreSheet(false);
                      }}
                      className={`p-3 rounded-2xl border text-center font-bold space-y-1 ${
                        effectiveAdminTab === "activity"
                          ? "bg-[#6B2E4C] text-white border-[#6B2E4C]"
                          : "bg-[#FAF9F6] text-[#1C1C1E] border-[#E4E1DA]"
                      }`}
                    >
                      <History className="h-4 w-4 mx-auto" />
                      <span className="block text-[11px]">એક્ટિવિટી</span>
                    </button>
                  )}
                  {currentPerms.canViewClientsDirectory && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdminTab("clients");
                        setShowMobileMoreSheet(false);
                      }}
                      className={`p-3 rounded-2xl border text-center font-bold space-y-1 ${
                        effectiveAdminTab === "clients"
                          ? "bg-[#6B2E4C] text-white border-[#6B2E4C]"
                          : "bg-[#FAF9F6] text-[#1C1C1E] border-[#E4E1DA]"
                      }`}
                    >
                      <Briefcase className="h-4 w-4 mx-auto" />
                      <span className="block text-[11px]">ક્લાયન્ટ્સ</span>
                    </button>
                  )}
                  {currentPerms.canManageStaffAndSalary && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdminTab("leaves");
                        setShowMobileMoreSheet(false);
                      }}
                      className={`p-3 rounded-2xl border text-center font-bold space-y-1 ${
                        effectiveAdminTab === "leaves"
                          ? "bg-[#6B2E4C] text-white border-[#6B2E4C]"
                          : "bg-[#FAF9F6] text-[#1C1C1E] border-[#E4E1DA]"
                      }`}
                    >
                      <CalendarDays className="h-4 w-4 mx-auto" />
                      <span className="block text-[11px]">રજા અરજી</span>
                    </button>
                  )}
                  {currentPerms.canManageStaffAndSalary && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdminTab("staff");
                        setShowMobileMoreSheet(false);
                      }}
                      className={`p-3 rounded-2xl border text-center font-bold space-y-1 ${
                        effectiveAdminTab === "staff"
                          ? "bg-[#6B2E4C] text-white border-[#6B2E4C]"
                          : "bg-[#FAF9F6] text-[#1C1C1E] border-[#E4E1DA]"
                      }`}
                    >
                      <Users className="h-4 w-4 mx-auto" />
                      <span className="block text-[11px]">ટીમ & પગાર</span>
                    </button>
                  )}
                  {currentPerms.canManageSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdminTab("settings");
                        setShowMobileMoreSheet(false);
                      }}
                      className={`p-3 rounded-2xl border text-center font-bold space-y-1 ${
                        effectiveAdminTab === "settings"
                          ? "bg-[#6B2E4C] text-white border-[#6B2E4C]"
                          : "bg-[#FAF9F6] text-[#1C1C1E] border-[#E4E1DA]"
                      }`}
                    >
                      <Settings className="h-4 w-4 mx-auto" />
                      <span className="block text-[11px]">સેટિંગ્સ</span>
                    </button>
                  )}
                  {!isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdminTab("my_desk");
                        setShowMobileMoreSheet(false);
                      }}
                      className={`p-3 rounded-2xl border text-center font-bold space-y-1 ${
                        effectiveAdminTab === "my_desk"
                          ? "bg-[#6B2E4C] text-white border-[#6B2E4C]"
                          : "bg-[#FAF9F6] text-[#1C1C1E] border-[#E4E1DA]"
                      }`}
                    >
                      <UserCheck className="h-4 w-4 mx-auto" />
                      <span className="block text-[11px]">મારું ડેસ્ક</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-lg border-t border-[#E5E5EA] px-2 py-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-center justify-around shadow-2xl">
            <button
              type="button"
              onClick={() => setAdminTab("kanban")}
              className={`flex flex-col items-center justify-center px-2 py-1 rounded-xl text-[9px] font-bold transition ${
                effectiveAdminTab === "kanban" ? "text-[#6B2E4C]" : "text-[#8E8E93]"
              }`}
            >
              <Kanban className="h-5 w-5 mb-0.5" />
              <span>કાનબાન</span>
            </button>
            {currentPerms.canViewAllBookings && (
              <button
                type="button"
                onClick={() => setAdminTab("calendar")}
                className={`flex flex-col items-center justify-center px-2 py-1 rounded-xl text-[9px] font-bold transition ${
                  effectiveAdminTab === "calendar" ? "text-[#6B2E4C]" : "text-[#8E8E93]"
                }`}
              >
                <Calendar className="h-5 w-5 mb-0.5" />
                <span>બુકિંગ્સ</span>
              </button>
            )}
            {currentPerms.canCreateBooking && (
              <button
                type="button"
                onClick={openNewBookingModal}
                className="flex items-center justify-center h-11 w-11 -mt-5 rounded-full bg-[#6B2E4C] text-white shadow-lg border-2 border-white active:scale-95 transition"
                title="+ નવું બુકિંગ ઉમેરો"
              >
                <Plus className="h-6 w-6" />
              </button>
            )}
            {currentPerms.canViewPricingAndInvoices && (
              <button
                type="button"
                onClick={() => setAdminTab("invoices")}
                className={`flex flex-col items-center justify-center px-2 py-1 rounded-xl text-[9px] font-bold transition ${
                  effectiveAdminTab === "invoices" ? "text-[#6B2E4C]" : "text-[#8E8E93]"
                }`}
              >
                <FileText className="h-5 w-5 mb-0.5" />
                <span>ઇન્વોઇસ</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowMobileMoreSheet(true)}
              className={`flex flex-col items-center justify-center px-2 py-1 rounded-xl text-[9px] font-bold transition ${
                ["ai_advisor", "activity", "clients", "leaves", "settings", "staff", "my_desk"].includes(
                  effectiveAdminTab
                )
                  ? "text-[#6B2E4C]"
                  : "text-[#8E8E93]"
              }`}
            >
              <MoreHorizontal className="h-5 w-5 mb-0.5" />
              <span>વધુ</span>
            </button>
          </nav>
            </div>
          </div>
        </div>
      ) : (
        /* ─────────────────────────────────────────────────────────────
            EMPLOYEE PERSONAL DESK (Strict Role Isolation)
        ───────────────────────────────────────────────────────────── */
        <div className="flex-1 flex flex-col">
          <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-[#E5E5EA] px-4 sm:px-6 py-2.5">
            <div className="max-w-4xl mx-auto flex items-center justify-between">
              <div className="flex items-center space-x-3 pl-2 sm:pl-14">
                <div className="h-8 w-8 rounded-xl bg-[#6B2E4C] text-white flex items-center justify-center font-black text-sm">
                  R
                </div>
                <div>
                  <span className="font-extrabold text-sm text-[#1C1C1E]">RSE | OS</span>
                  <span className="block text-[11px] text-[#6E6E73]">{currentUser.name}</span>
                </div>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={isSyncing}
                  className="p-2 rounded-xl border border-[#D1D1D6] bg-white"
                  aria-label="Sync"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-[#6B2E4C] ${isSyncing ? "animate-spin" : ""}`} />
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="p-2 rounded-xl text-[#8E8E93] hover:text-red-600"
                  aria-label="Logout"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </header>
        <div className="flex-1 flex flex-col max-w-4xl w-full mx-auto p-4 sm:p-6 space-y-4">
          {/* Employee Welcome & Status Banner */}
          <div className="apple-glass-card p-5 rounded-3xl bg-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#1C1C1E]">
                નમસ્તે, {currentUser.name} 👋
              </h2>
              <p className="text-xs text-[#8E8E93]">
                {currentUser.role.toUpperCase()} DESK • ગાંધીનગર સ્ટુડિયો
              </p>
            </div>

            <div className="flex items-center space-x-2">
              {todayRecord?.punchOut ? (
                <span className="px-3 py-1 rounded-xl bg-[#E5E5EA] text-[#8E8E93] text-xs font-semibold">
                  Shift Completed
                </span>
              ) : todayRecord ? (
                <button
                  onClick={punchOut}
                  className="px-3 py-1.5 rounded-xl bg-red-600 text-white font-bold text-xs hover:bg-red-700 transition"
                >
                  Shift Punch Out
                </button>
              ) : (
                <button
                  onClick={() => punchIn("mac")}
                  className="px-4 py-1.5 rounded-xl bg-[#6B2E4C] text-white font-bold text-xs hover:bg-[#58243E] transition flex items-center space-x-1.5"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Daily Punch In</span>
                </button>
              )}
            </div>
          </div>

          {/* Employee Navigation Tabs */}
          <nav className="flex items-center space-x-2 border-b border-[#E5E5EA] pb-1 text-xs font-semibold">
            <button
              onClick={() => setEmployeeTab("tasks")}
              className={`px-3 py-1.5 rounded-xl transition flex items-center space-x-1.5 ${
                employeeTab === "tasks"
                  ? "bg-[#6B2E4C] text-white font-bold shadow-sm"
                  : "text-[#3A3A3C] hover:bg-[#E5E5EA]"
              }`}
            >
              <Briefcase className="h-3.5 w-3.5" />
              <span>મારા એડિટ્સ ({myTasks.length})</span>
            </button>
            <button
              onClick={() => setEmployeeTab("leave")}
              className={`px-3 py-1.5 rounded-xl transition flex items-center space-x-1.5 ${
                employeeTab === "leave"
                  ? "bg-[#6B2E4C] text-white font-bold shadow-sm"
                  : "text-[#3A3A3C] hover:bg-[#E5E5EA]"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              <span>રજા અરજી (Leave)</span>
            </button>
            <button
              onClick={() => setEmployeeTab("salary")}
              className={`px-3 py-1.5 rounded-xl transition flex items-center space-x-1.5 ${
                employeeTab === "salary"
                  ? "bg-[#6B2E4C] text-white font-bold shadow-sm"
                  : "text-[#3A3A3C] hover:bg-[#E5E5EA]"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>મારો પગાર અને સ્લિપ</span>
            </button>
          </nav>

          {/* ── EMPLOYEE TAB 1: MY TASKS ONLY ── */}
          {employeeTab === "tasks" && (
            <div className="space-y-4 animate-fadeIn">
              {myTasks.length > 0 && (
                <EditorAiUpdateBar
                  bookings={myTasks}
                  currentUserName={currentUser.name}
                    onApplyProposal={(res) =>
                    handleSaveSopUpdate({
                      booking: res.booking,
                      nextSteps: res.nextSteps,
                      suggestedStatus: res.suggestedStatus,
                      summaryTitle: res.summaryText,
                      isStuckAlert: res.isStuckAlert,
                      stuckNote:
                        res.firstStepStatus === "stuck" ? res.summaryText : undefined,
                    })
                  }
                />
              )}
              <SixPmClientUpdateBanner
                bookings={bookings}
                clients={clients}
                currentUserId={currentUser.id}
                currentUserName={currentUser.name}
                canViewClientContacts={currentPerms.canViewClientContacts}
                canViewPricingAndInvoices={currentPerms.canViewPricingAndInvoices}
                onLogWhatsAppUpdate={logWhatsAppProgress}
                onToggleLanguage={(b, nextLang) => updateBooking({ ...b, clientLanguage: nextLang })}
              />
              {myTasks.length === 0 ? (
                <div className="apple-glass-card rounded-2xl p-10 text-center space-y-2">
                  <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto" />
                  <h3 className="font-bold text-sm text-[#1C1C1E]">તમારું કામ બધું પૂર્ણ છે!</h3>
                  <p className="text-xs text-[#8E8E93]">
                    હાલમાં તમારા ખાતામાં કોઈ પેન્ડિંગ એડિટિંગ સોંપાયેલું નથી.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {myTasks.map((task) => {
                    const dateInfo = getDateStatus(task.slotDate, task.deliveryDate);
                    return (
                      <div
                        key={task.id}
                        className={`apple-glass-card rounded-2xl p-4 space-y-3 shadow-md border ${
                          task.offerType === "labh_pancham_2026"
                            ? "border-2 border-amber-400 bg-gradient-to-br from-amber-50/70 via-white to-orange-50/30 shadow-[0_4px_16px_rgba(245,158,11,0.2)]"
                            : "bg-white border-[#E5E5EA]"
                        }`}
                      >
                        <div className="flex items-center justify-between text-2xs">
                          <span className={`px-2 py-0.5 rounded-lg border text-2xs font-semibold ${dateInfo.badge}`}>
                            {dateInfo.label}
                          </span>
                          <span className="font-mono font-bold text-[#6B2E4C]">{task.code}</span>
                        </div>

                        {task.offerType === "labh_pancham_2026" && (
                          <div className="flex items-center justify-between px-2 py-1 rounded-xl bg-amber-100 text-amber-950 border border-amber-300 text-2xs font-bold">
                            <span className="flex items-center space-x-1">
                              <span>🪔</span>
                              <span>લાભ પાંચમ મુહૂર્ત (15% OFF)</span>
                            </span>
                            <span className="font-mono text-2xs font-extrabold text-emerald-800 bg-white/90 px-1.5 py-0.5 rounded border border-emerald-300">
                              મુહૂર્ત સ્લોટ
                            </span>
                          </div>
                        )}

                      <div>
                        <h4 className="font-bold text-sm text-[#1C1C1E]">{task.coupleNames}</h4>
                        <p className="text-xs text-[#8E8E93]">{task.studioOrClient}</p>
                      </div>

                      <div className="bg-[#F8F7F4] p-2.5 rounded-xl text-2xs space-y-1 border border-[#E5E5EA]">
                        <div className="flex justify-between">
                          <span className="text-[#8E8E93]">ડિલિવરી ટાર્ગેટ:</span>
                          <span className="font-mono font-bold text-[#6B2E4C]">
                            {task.deliveryDate}
                          </span>
                        </div>
                        {task.cameraProfile && (
                          <div className="flex justify-between">
                            <span className="text-[#8E8E93]">કેમેરા / પ્રોફાઇલ:</span>
                            <span className="font-semibold text-[#1C1C1E]">
                              {task.cameraProfile}
                            </span>
                          </div>
                        )}
                        {task.songPreference && (
                          <div className="flex justify-between">
                            <span className="text-[#8E8E93]">સોંગ પસંદગી:</span>
                            <span className="font-semibold text-[#1C1C1E] truncate max-w-[150px]">
                              {task.songPreference}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Service SOP Checklist */}
                      <SopChecklistCard
                        booking={task}
                        currentUserName={currentUser.name}
                        canEditStructure={false}
                        onSaveSop={(payload) =>
                          handleSaveSopUpdate({
                            booking: task,
                            nextSteps: payload.steps,
                            templateKey: payload.templateKey,
                            suggestedStatus: payload.suggestedStatus,
                            summaryTitle: payload.changedStepTitle || "SOP પાર્ટ અપડેટ",
                            isStuckAlert: payload.nextStatus === "stuck",
                            stuckNote: payload.stuckNote,
                          })
                        }
                      />

                      {/* Assets Button */}
                      <a
                        href={task.rawLink}
                        target="_blank"
                        rel="noreferrer"
                        className="w-full py-2 rounded-xl bg-[#6B2E4C]/10 text-[#6B2E4C] font-bold text-xs hover:bg-[#6B2E4C]/20 transition flex items-center justify-center space-x-1.5"
                      >
                        <HardDrive className="h-3.5 w-3.5" />
                        <span>📂 રૉ ફૂટેજ લિંક ઓપન કરો</span>
                      </a>

                      {/* Stage Dropdown */}
                      <div className="space-y-1 pt-1 border-t border-[#E5E5EA]">
                        <label className="text-2xs text-[#8E8E93] font-semibold">
                          સ્થિતિ અપડેટ કરો (Update Status):
                        </label>
                        <select
                          value={task.status}
                          onChange={(e) => handleMoveProjectStage(task.id, e.target.value as any)}
                          className="w-full py-1.5 px-2.5 rounded-xl border border-[#D1D1D6] text-xs font-bold bg-white focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                        >
                          {STAGES.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.stepNum}. {s.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Frame.io link updater + Direct WhatsApp Work Link Send */}
                      <div className="pt-1 space-y-2">
                        <button
                          type="button"
                          onClick={() => {
                            setFrameIoInputModalBooking(task);
                            setTempFrameIoLink(task.frameIoLink || "");
                          }}
                          className="text-2xs text-[#6B2E4C] font-semibold hover:underline flex items-center space-x-1"
                        >
                          <span>{task.frameIoLink ? "✓ Frame.io લિંક સેટ થયેલ છે" : "+ Frame.io પ્રિવ્યૂ લિંક જોડો"}</span>
                        </button>

                        {currentPerms.canViewClientContacts && task.phone && (
                          <div className="flex flex-wrap gap-2">
                            <a
                              href={getWhatsAppUrl(
                                task.phone,
                                getWhatsAppWorkLinkMessage(task),
                                task.region
                              )}
                              target="_blank"
                              rel="noreferrer"
                              onClick={() => logWhatsAppProgress(task, getWhatsAppWorkLinkMessage(task))}
                              className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition flex items-center justify-center space-x-1.5 shadow-sm"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>WhatsApp પર કામની લિંક મોકલો</span>
                            </a>
                            {task.whatsappGroupUrl && (
                              <a
                                href={task.whatsappGroupUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs transition flex items-center justify-center"
                                title="ક્લાયન્ટ WhatsApp ગ્રુપ ખોલો"
                              >
                                ગ્રુપ ↗
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                </div>
              )}
            </div>
          )}

          {/* ── EMPLOYEE TAB 2: LEAVE APPLICATION ── */}
          {employeeTab === "leave" && (
            <div className="apple-glass-card rounded-2xl p-5 space-y-4 animate-fadeIn">
              <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#1C1C1E]">મારી રજા અરજીઓ (My Leaves)</h3>
                  <p className="text-xs text-[#8E8E93]">
                    નવી રજાની અરજી કરો અથવા અગાઉની અરજીઓની સ્થિતિ જુઓ
                  </p>
                </div>
                <button
                  onClick={() => setShowLeaveApplyModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-[#6B2E4C] text-white text-xs font-bold hover:bg-[#58243E] transition flex items-center space-x-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>+ નવી રજા અરજી</span>
                </button>
              </div>

              <div className="space-y-3">
                {leaveRequests.filter((l) => l.staffId === currentUser.id).length === 0 ? (
                  <p className="text-xs text-[#8E8E93] text-center py-6">
                    તમે કોઈ રજા માટે અરજી કરી નથી.
                  </p>
                ) : (
                  leaveRequests
                    .filter((l) => l.staffId === currentUser.id)
                    .map((lv) => (
                      <div
                        key={lv.id}
                        className="p-4 rounded-xl border border-[#E5E5EA] bg-white space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#1C1C1E]">
                            {lv.startDate} થી {lv.endDate} ({lv.totalDays} દિવસ)
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-2xs font-bold ${
                              lv.status === "approved"
                                ? "bg-emerald-100 text-emerald-800"
                                : lv.status === "rejected"
                                ? "bg-red-100 text-red-800"
                                : "bg-amber-100 text-amber-900"
                            }`}
                          >
                            {lv.status === "approved"
                              ? "✓ મંજૂર"
                              : lv.status === "rejected"
                              ? "✕ અસ્વીકાર"
                              : "● બાકી"}
                          </span>
                        </div>
                        <p className="text-[#3A3A3C] bg-[#F8F7F4] p-2 rounded-lg">
                          કારણ: "{lv.reason}"
                        </p>
                        {lv.adminComment && (
                          <p className="text-2xs text-[#6B2E4C] italic">
                            એડમિન પ્રતિક્રિયા: {lv.adminComment}
                          </p>
                        )}
                      </div>
                    ))
                )}
              </div>
            </div>
          )}

          {/* ── EMPLOYEE TAB 3: SALARY & PAY SLIP ── */}
          {employeeTab === "salary" && (
            <div className="apple-glass-card rounded-2xl p-5 space-y-4 animate-fadeIn">
              <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#1C1C1E]">
                    માસિક પગાર અને પે-સ્લિપ (My Pay Slip)
                  </h3>
                  <p className="text-xs text-[#8E8E93]">
                    તમારો બેઝિક પગાર, હાજરીના દિવસો અને ડાઉનલોડ સ્લિપ
                  </p>
                </div>
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl border border-[#D1D1D6] hover:bg-white text-xs font-semibold flex items-center space-x-1"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>પ્રિન્ટ સ્લિપ</span>
                </button>
              </div>

              {/* Printable Pay Slip Card */}
              <div className="p-6 rounded-2xl bg-white border border-[#E5E5EA] space-y-4 shadow-sm text-xs">
                <div className="flex justify-between items-center border-b border-[#E5E5EA] pb-3">
                  <div>
                    <h4 className="font-extrabold text-sm text-[#6B2E4C]">
                      RSE POST PRODUCTION HOUSE
                    </h4>
                    <p className="text-2xs text-[#8E8E93]">Gandhinagar, Gujarat • Monthly Pay Slip</p>
                  </div>
                  <span className="font-mono text-2xs text-[#8E8E93]">
                    {new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 bg-[#F8F7F4] p-3 rounded-xl">
                  <div>
                    <span className="text-2xs text-[#8E8E93] block">કર્મચારીનું નામ:</span>
                    <strong className="text-xs text-[#1C1C1E]">{currentUser.name}</strong>
                  </div>
                  <div>
                    <span className="text-2xs text-[#8E8E93] block">રોલ / હોદ્દો:</span>
                    <strong className="text-xs text-[#1C1C1E] capitalize">{currentUser.role}</strong>
                  </div>
                </div>

                {(() => {
                  const slip = computeMonthlyPayrollSummary(
                    currentUser,
                    attendance,
                    leaveRequests,
                    holidays,
                    todayIstStr
                  );
                  return (
                    <div className="divide-y divide-[#E5E5EA] font-mono text-xs">
                      <div className="py-2 flex justify-between">
                        <span className="text-[#8E8E93]">બેઝિક માસિક પગાર ({slip.monthLabel}):</span>
                        <span className="font-bold text-[#1C1C1E]">
                          ₹{slip.baseSalary.toLocaleString("en-IN")}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-[#8E8E93]">
                          હાજરી ભરેલ દિવસો ({slip.workingDaysInMonth} માંથી):
                        </span>
                        <span className="font-bold text-emerald-800">{slip.presentDays} દિવસ</span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-[#8E8E93]">મંજૂર રજા (1 Paid/માસ):</span>
                        <span className="font-semibold text-[#1C1C1E]">
                          {slip.approvedLeaveDays} દિવસ ({slip.unpaidLeaveDays} અવેતન)
                        </span>
                      </div>
                      {slip.deductionAmount > 0 && (
                        <div className="py-2 flex justify-between text-red-700">
                          <span>ગેરહાજરી / કપાત:</span>
                          <span className="font-bold">
                            -₹{slip.deductionAmount.toLocaleString("en-IN")}
                          </span>
                        </div>
                      )}
                      <div className="py-2.5 flex justify-between text-sm font-bold bg-[#F8F7F4] px-2 rounded-lg">
                        <span className="text-[#1C1C1E]">કુલ ચુકવવાપાત્ર રકમ (Net Payable):</span>
                        <span className="text-[#6B2E4C]">
                          ₹{slip.netPayable.toLocaleString("en-IN")}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODALS & ACTION SHEETS
      ───────────────────────────────────────────────────────────── */}

      {/* MODAL 1: ADD NEW BOOKING */}
      {showNewBookingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="apple-glass-card w-full max-w-lg p-6 rounded-3xl space-y-4 shadow-2xl bg-white max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
              <h3 className="font-bold text-sm text-[#1C1C1E] flex items-center space-x-1.5">
                <Plus className="h-4 w-4 text-[#6B2E4C]" />
                <span>+ નવું સ્લોટ બુકિંગ ઉમેરો (Quick Slot Entry / Call)</span>
              </h3>
              <button
                onClick={() => setShowNewBookingModal(false)}
                className="text-[#8E8E93] hover:text-[#1C1C1E] font-bold p-1 rounded-lg hover:bg-[#F2F2F7] transition"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateBooking} className="space-y-3">
              {/* Row 1: Client/Project Name & Studio */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    ક્લાયન્ટ / પ્રોજેક્ટ / કપલનું નામ *
                  </label>
                  <input
                    type="text"
                    required
                    value={formCouple}
                    onChange={(e) => setFormCouple(e.target.value)}
                    placeholder="દા.ત. Birthday Highlight / પ્રિયા & રાહુલ / Event Video"
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-semibold text-[#1C1C1E] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    સ્ટુડિયો / ફોટોગ્રાફર નામ
                  </label>
                  <input
                    type="text"
                    value={formStudio}
                    onChange={(e) => setFormStudio(e.target.value)}
                    placeholder="દા.ત. વિષ્ણુ ફોટોગ્રાફી (ડાયરેક્ટ માટે ખાલી રાખો)"
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  />
                </div>
              </div>

              {/* Row 2: Phone & Region */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    મોબાઈલ નંબર / WhatsApp *
                  </label>
                  <input
                    type="tel"
                    required
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="+91 98250 11999"
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono font-bold text-[#1C1C1E] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    પ્રદેશ (Region)
                  </label>
                  <select
                    value={formRegion}
                    onChange={(e) => handleRegionChange(e.target.value as "indian" | "foreign")}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  >
                    <option value="indian">🇮🇳 Indian Client (INR ₹)</option>
                    <option value="foreign">🌍 Foreign Client (USD $)</option>
                  </select>
                </div>
              </div>

              {/* Row 3: Deliverable / Work Type & Assign Editor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase">
                      કામનો પ્રકાર / પેકેજ ({formRegion === "foreign" ? "Foreign Services" : "Indian Services"}) *
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowQuickServiceInModal((v) => !v)}
                      className="text-[10px] font-bold text-[#6B2E4C] hover:underline cursor-pointer"
                    >
                      {showQuickServiceInModal ? "✕ બંધ કરો" : "+ નવી સર્વિસ ઉમેરો"}
                    </button>
                  </div>

                  {showQuickServiceInModal && (
                    <div className="mb-2 p-2.5 rounded-xl bg-[#fcf9fb] border border-[#6B2E4C]/25 space-y-2 text-xs">
                      <input
                        type="text"
                        placeholder="નવી સર્વિસનું નામ..."
                        value={quickSrvName}
                        onChange={(e) => setQuickSrvName(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white text-xs font-semibold"
                      />
                      <div className="grid grid-cols-3 gap-1.5">
                        <select
                          value={quickSrvUnit}
                          onChange={(e) => setQuickSrvUnit(e.target.value as "UNT" | "MIN" | "HRS" | "REEL")}
                          className="px-2 py-1 rounded-lg border border-[#D1D1D6] bg-white text-[11px]"
                        >
                          <option value="UNT">UNT</option>
                          <option value="MIN">MIN</option>
                          <option value="HRS">HRS</option>
                          <option value="REEL">REEL</option>
                        </select>
                        <input
                          type="number"
                          min={0}
                          placeholder="રેટ ₹"
                          value={quickSrvRate}
                          onChange={(e) => setQuickSrvRate(e.target.value)}
                          className="px-2 py-1 rounded-lg border border-[#D1D1D6] bg-white text-[11px] font-mono"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="દિવસ"
                          value={quickSrvDays}
                          onChange={(e) => setQuickSrvDays(e.target.value)}
                          className="px-2 py-1 rounded-lg border border-[#D1D1D6] bg-white text-[11px]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!quickSrvName.trim()) return;
                          const rate = Math.max(0, Number(quickSrvRate) || 0);
                          const days = Math.max(0, Number(quickSrvDays) || 4);
                          const newSrv: ServiceDefinition = {
                            id: `srv_${Date.now()}`,
                            name: quickSrvName.trim(),
                            region: formRegion,
                            editorDays: Math.max(1, Math.min(days || 1, 5)),
                            clientDays: days,
                            description: `${quickSrvName.trim()} (${quickSrvUnit})`,
                            category: quickSrvUnit === "REEL" ? "reel" : "other",
                            basePriceINR: rate,
                            pricingType:
                              quickSrvUnit === "MIN"
                                ? "per_minute"
                                : quickSrvUnit === "HRS"
                                ? "per_hour"
                                : "fixed",
                            ratePerMinute: quickSrvUnit === "MIN" ? rate : undefined,
                            ratePerHour: quickSrvUnit === "HRS" ? rate : undefined,
                            unitName: quickSrvUnit,
                            sacCode: "998386",
                            gstPercent: 0,
                          };
                          addServiceItem(newSrv);
                          setFormPackage(newSrv.name);
                          const effectiveRate =
                            formRegion === "indian" ? rate : Math.round(rate / 85);
                          const defUnits = quickSrvUnit === "MIN" ? 4 : 1;
                          setFormUnits(defUnits);
                          setFormUnitRate(effectiveRate);
                          setFormPrice(Math.round(defUnits * effectiveRate));
                          setFormAdvanceAmount(Math.round((defUnits * effectiveRate) / 2));
                          setFormClientDays(days);
                          setFormDeliveryDate(
                            calculateDefaultDeliveryDate(formSlotDate, days, formDeliveryMethod, newSrv.id)
                          );
                          setQuickSrvName("");
                          setShowQuickServiceInModal(false);
                        }}
                        className="w-full py-1.5 rounded-lg bg-[#6B2E4C] text-white text-[11px] font-bold cursor-pointer"
                      >
                        ✓ સર્વિસ ઉમેરો અને સિલેક્ટ કરો
                      </button>
                    </div>
                  )}

                  <select
                    value={formPackage}
                    onChange={(e) => applyPackageSelection(e.target.value, formRegion, formSlotDate)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-semibold text-[#1C1C1E] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  >
                    {formRegion === "foreign" ? (
                      <>
                        <optgroup label="🌍 Foreign Client Services (International)">
                          {activeRegionServices.map((srv) => (
                            <option key={srv.id} value={srv.name}>
                              {srv.isFreeDemo ? "🎁" : srv.category === "corporate" ? "🏢" : srv.category === "reel" ? "📱" : "🎬"}{" "}
                              {srv.name} ({srv.clientDays}d)
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="💡 કસ્ટમ / અન્ય">
                          <option value="Other / Custom Project (અન્ય પ્રોજેક્ટ)">
                            💡 Custom / Other Foreign Project
                          </option>
                        </optgroup>
                      </>
                    ) : (
                      <>
                        <optgroup label="🇮🇳 Indian Studio Master Packages">
                          {activeRegionServices.map((srv) => (
                            <option key={srv.id} value={srv.name}>
                              {srv.category === "reel" ? "📱" : srv.category === "corporate" ? "🏢" : srv.category === "other" ? "📚" : "🎬"}{" "}
                              {srv.name} {srv.basePriceINR ? `(₹${srv.basePriceINR.toLocaleString("en-IN")})` : ""}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="🎉 સ્પેશિયલ અને ઇવેન્ટ વિડીયો (Quick Events)">
                          {INDIAN_QUICK_PACKAGES.map((q) => (
                            <option key={q.name} value={q.name}>
                              🎊 {q.name} (₹{q.price.toLocaleString("en-IN")})
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="💡 કસ્ટમ / અન્ય">
                          <option value="Other / Custom Project (અન્ય પ્રોજેક્ટ)">
                            💡 Custom / Other Project (કસ્ટમ પ્રોજેક્ટ)
                          </option>
                        </optgroup>
                      </>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    એડિટરને સોંપો (Assign Editor)
                  </label>
                  <select
                    value={formAssignedTo}
                    onChange={(e) => setFormAssignedTo(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  >
                    <option value="">-- પછીથી સોંપો (Unassigned) --</option>
                    {staff
                      .filter((s) => s.role === "editor" || s.role === "admin")
                      .map((ed) => (
                        <option key={ed.id} value={ed.id}>
                          👤 {ed.name} ({ed.role})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Row 3B: Per-Minute / Per-Unit Rate Calculator */}
              <div className="grid grid-cols-2 gap-2.5 bg-[#FAF9F6] p-2.5 rounded-2xl border border-[#E4E1DA]">
                <div>
                  <label className="block text-[10px] font-bold text-[#6E6E73] uppercase mb-1">
                    જથ્થો / સમય ({formUnitLabel})
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    value={formUnits}
                    onChange={(e) => {
                      const nextUnits = Math.max(0, Number(e.target.value) || 0);
                      setFormUnits(nextUnits);
                      const nextTotal = Math.round(nextUnits * (formUnitRate || 0));
                      setFormPrice(nextTotal);
                      setFormAdvanceAmount(Math.round(nextTotal / 2));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono font-bold text-[#1C1C1E] focus:outline-none focus:border-[#6B2E4C]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#6E6E73] uppercase mb-1">
                    ૧ {formUnitLabel} નો રેટ ({formRegion === "foreign" ? "$" : "₹"})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formUnitRate}
                    onChange={(e) => {
                      const nextRate = Math.max(0, Number(e.target.value) || 0);
                      setFormUnitRate(nextRate);
                      const nextTotal = Math.round((formUnits || 1) * nextRate);
                      setFormPrice(nextTotal);
                      setFormAdvanceAmount(Math.round(nextTotal / 2));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono font-bold text-[#6B2E4C] focus:outline-none focus:border-[#6B2E4C]"
                  />
                </div>
              </div>

              {/* Row 4A: Dates (2 cols so Delivery badge never overlaps Total INR) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    સ્લોટ તારીખ *
                  </label>
                  <input
                    type="date"
                    required
                    value={formSlotDate}
                    onChange={(e) => {
                      setBookingModalError(null);
                      setBookingConflictList([]);
                      handleFormSlotDateChange(e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono font-bold text-[#1C1C1E] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="text-2xs font-bold text-[#8E8E93] uppercase whitespace-nowrap">
                      ડિલિવરી તારીખ *
                    </label>
                    <span className="text-[10px] text-[#6B2E4C] font-bold whitespace-nowrap bg-[#6B2E4C]/10 px-1.5 py-0.5 rounded">
                      {formClientDays === 0
                        ? "Same Day ઑટો"
                        : `+${formClientDays}${formDeliveryMethod === "online" ? "+1" : ""}d ઑટો`}
                    </span>
                  </div>
                  <input
                    type="date"
                    required
                    min={formSlotDate}
                    value={formDeliveryDate}
                    onChange={(e) => setFormDeliveryDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#6B2E4C]/30 bg-[#6B2E4C]/5 text-xs font-mono font-bold text-[#6B2E4C] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  />
                </div>
              </div>

              {/* Row 4B: Pricing (2 cols) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    કુલ રકમ ({formRegion === "foreign" ? "Total USD $" : "Total INR ₹"}) *
                  </label>
                  <input
                    type="number"
                    required
                    value={formPrice}
                    onChange={(e) => setFormPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono font-bold text-[#1C1C1E] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    {formAdvancePaid ? "જમા એડવાન્સ" : "બાકી 50% એડવાન્સ"} ({formRegion === "foreign" ? "USD $" : "INR ₹"})
                  </label>
                  <input
                    type="number"
                    value={formAdvanceAmount}
                    onChange={(e) => setFormAdvanceAmount(Number(e.target.value))}
                    className={`w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono font-bold focus:outline-none focus:ring-1 focus:ring-[#6B2E4C] ${
                      formAdvancePaid ? "text-emerald-700" : "text-amber-700"
                    }`}
                  />
                </div>
              </div>

              {/* Unified Multi-Day Range + SDE Live Validation + Inline Error */}
              {(() => {
                const matchedSrv = services.find(
                  (s) => s.region === formRegion && s.name === formPackage
                );
                const isSdeSelected =
                  isSameDayEditServiceId(matchedSrv?.id) ||
                  formPackage.toLowerCase().includes("same day edit");
                const liveCheck = formSlotDate
                  ? validateBookingSlotRange({
                      slotDate: formSlotDate,
                      editorDays: isSdeSelected ? 1 : matchedSrv?.editorDays || 3,
                      isSdeRequest: isSdeSelected,
                      bookings,
                      holidays,
                    })
                  : null;
                const displayErr = bookingModalError || (liveCheck && !liveCheck.available ? liveCheck.reason : null);
                const displayConflicts =
                  bookingConflictList.length > 0
                    ? bookingConflictList
                    : liveCheck?.conflictingBookings || [];

                return (
                  <div className="space-y-2">
                    {displayErr && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-900 text-2xs space-y-1.5">
                        <div className="font-bold flex items-start space-x-2">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-700 mt-0.5" />
                          <span>{displayErr}</span>
                        </div>
                        {displayConflicts.length > 0 && (
                          <div className="pl-5 text-[11px] text-red-800 space-y-0.5">
                            {displayConflicts.map((c, idx) => (
                              <div key={`${c.code}-${idx}`}>
                                • <span className="font-mono font-bold">{c.code}</span> — {c.coupleNames}
                              </div>
                            ))}
                          </div>
                        )}
                        {isSuperAdmin && (
                          <label className="pl-5 flex items-center space-x-2 pt-1 cursor-pointer font-bold text-red-950">
                            <input
                              type="checkbox"
                              checked={forceSdeOverride}
                              onChange={(e) => setForceSdeOverride(e.target.checked)}
                              className="rounded text-red-700 h-3.5 w-3.5"
                            />
                            <span>Admin Override: આ તારીખ પર જબરદસ્તી સ્લોટ સેવ કરો</span>
                          </label>
                        )}
                      </div>
                    )}
                    {isSdeSelected && !displayErr && (
                      <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-900 text-2xs font-bold flex items-center space-x-2">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#6B2E4C]" />
                        <span>
                          Same Day Edit નિયમ: {formSlotDate} તારીખે અન્ય કોઈ સ્લોટ બુક થશે નહીં (Full Day Exclusive).
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Row 5: Advance Paid Checkbox, Footage Method & Client WA Language */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center bg-[#F9F9FB] p-2.5 rounded-2xl border border-[#E5E5EA]">
                <label className="flex items-start space-x-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={formAdvancePaid}
                    onChange={(e) => setFormAdvancePaid(e.target.checked)}
                    className="rounded text-[#6B2E4C] focus:ring-[#6B2E4C] h-4 w-4 mt-0.5"
                  />
                  <span className="text-xs leading-tight">
                    <span className="font-bold text-[#1C1C1E] block">
                      50% એડવાન્સ પેમેન્ટ આવ્યું છે
                    </span>
                    <span
                      className={`text-[10px] font-semibold ${
                        formAdvancePaid ? "text-emerald-700" : "text-amber-700"
                      }`}
                    >
                      {formAdvancePaid
                        ? "✓ જમા → સીધું ડેટા વેઇટિંગમાં જશે"
                        : "ટિક ન હોય → પેમેન્ટ બાકી રહેશે"}
                    </span>
                  </span>
                </label>
                <div className="flex items-center space-x-1.5">
                  <label className="text-2xs font-bold text-[#8E8E93] uppercase whitespace-nowrap">
                    ફૂટેજ:
                  </label>
                  <select
                    value={formDeliveryMethod}
                    onChange={(e) =>
                      handleFormDeliveryMethodChange(e.target.value as "courier" | "online")
                    }
                    className="w-full px-2 py-1.5 rounded-xl border border-[#D1D1D6] bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  >
                    <option value="online">☁️ Drive / Online</option>
                    <option value="courier">🚚 HDD Courier</option>
                  </select>
                </div>
                <div className="flex items-center space-x-1.5">
                  <label className="text-2xs font-bold text-[#8E8E93] uppercase whitespace-nowrap">
                    WA ભાષા:
                  </label>
                  <select
                    value={formClientLanguage}
                    onChange={(e) =>
                      setFormClientLanguage(e.target.value as "auto" | ClientLanguage)
                    }
                    className="w-full px-2 py-1.5 rounded-xl border border-[#D1D1D6] bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  >
                    <option value="auto">Auto (ગુજરાત=GU / બહાર=EN)</option>
                    <option value="gu">🇮🇳 ગુજરાતી (GU)</option>
                    <option value="en">🌍 English (EN)</option>
                  </select>
                </div>
              </div>

              {/* Row 6: Raw Link & Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    રૉ ફૂટેજ લિંક (Drive URL - વૈકલ્પિક)
                  </label>
                  <input
                    type="url"
                    value={formRawLink}
                    onChange={(e) => setFormRawLink(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    વિશેષ નોંધ / ગીત પસંદગી (Notes - વૈકલ્પિક)
                  </label>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="દા.ત. કેમેરા Sony FX3, ઇવેન્ટ સમય, વગેરે..."
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-[#E5E5EA]">
                <button
                  type="button"
                  onClick={() => setShowNewBookingModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#D1D1D6] text-xs font-medium text-[#1C1C1E] hover:bg-[#F2F2F7] transition"
                >
                  રદ કરો
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingBooking}
                  className="px-5 py-2 rounded-xl bg-[#6B2E4C] text-white font-bold text-xs hover:bg-[#58243E] disabled:opacity-70 transition-colors shadow-md flex items-center space-x-1.5 cursor-pointer"
                >
                  <span>{isSubmittingBooking ? "સેવ થઈ રહ્યું છે…" : "✓ સ્લોટ બુકિંગ સેવ કરો"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD NEW EMPLOYEE WITH CUSTOM PERMISSIONS */}
      {showAddStaffModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="apple-glass-card w-full max-w-lg p-6 rounded-3xl space-y-4 shadow-2xl bg-white max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
              <h3 className="font-bold text-sm text-[#1C1C1E] flex items-center space-x-1.5">
                <Users className="h-4 w-4 text-[#6B2E4C]" />
                <span>+ નવો એમ્પ્લોયી ઉમેરો (Add Staff & Access)</span>
              </h3>
              <button
                onClick={() => setShowAddStaffModal(false)}
                className="text-[#8E8E93] hover:text-[#1C1C1E] font-bold p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateStaff} className="space-y-3">
              <div>
                <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                  કર્મચારીનું નામ *
                </label>
                <input
                  type="text"
                  required
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  placeholder="દા.ત. મનોજ પ્રજાપતિ"
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    ઈમેઈલ (Login ID) *
                  </label>
                  <input
                    type="email"
                    required
                    value={newStaffEmail}
                    onChange={(e) => setNewStaffEmail(e.target.value)}
                    placeholder="manoj@rse-edit.com"
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    પાસવર્ડ *
                  </label>
                  <input
                    type="text"
                    required
                    value={newStaffPassword}
                    onChange={(e) => setNewStaffPassword(e.target.value)}
                    placeholder="manoj@123"
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    હોદ્દો (Role Preset)
                  </label>
                  <select
                    value={newStaffRole}
                    onChange={(e) => {
                      const roleVal = e.target.value as Role;
                      setNewStaffRole(roleVal);
                      setNewStaffPermissions(getRoleDefaultPermissions(roleVal));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-semibold"
                  >
                    <option value="editor">🎬 Editor (માત્ર પોતાના એડિટ્સ)</option>
                    <option value="outreach">📢 Outreach / Manager (બુકિંગ & ક્લાયન્ટ)</option>
                    <option value="accountant">💼 Accountant (બિલિંગ & હિસાબ)</option>
                    <option value="social">📱 Social Media</option>
                    {isSuperAdmin && <option value="admin">👑 Admin (મેનેજમેન્ટ)</option>}
                  </select>
                </div>
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    બેઝિક માસિક પગાર (₹)
                  </label>
                  <input
                    type="number"
                    required
                    value={newStaffSalary}
                    onChange={(e) => setNewStaffSalary(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono font-bold"
                  />
                </div>
              </div>

              {/* Granular Permissions Control */}
              <div className="bg-[#F8F7F4] p-3 rounded-2xl border border-[#E5E5EA] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-2xs font-bold text-[#6B2E4C] uppercase flex items-center space-x-1">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>આ એમ્પ્લોયીને શું-શું દેખાવું જોઈએ? (Permissions)</span>
                  </span>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {PERMISSION_LABELS.map((p) => (
                    <label
                      key={p.key}
                      className="flex items-start space-x-2 p-1.5 rounded-xl bg-white border border-[#E5E5EA] cursor-pointer hover:border-[#6B2E4C]/40 transition"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(newStaffPermissions[p.key])}
                        onChange={(e) =>
                          setNewStaffPermissions({
                            ...newStaffPermissions,
                            [p.key]: e.target.checked,
                          })
                        }
                        className="mt-0.5 rounded text-[#6B2E4C] focus:ring-[#6B2E4C] h-3.5 w-3.5"
                      />
                      <div className="leading-tight">
                        <span className="block font-bold text-2xs text-[#1C1C1E]">{p.label}</span>
                        <span className="block text-[9px] text-[#8E8E93]">{p.hint}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-[#E5E5EA]">
                <button
                  type="button"
                  onClick={() => setShowAddStaffModal(false)}
                  className="px-3 py-1.5 rounded-xl border border-[#D1D1D6] text-xs"
                >
                  રદ કરો
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-[#6B2E4C] text-white font-bold text-xs hover:bg-[#58243E]"
                >
                  એમ્પ્લોયી સેવ કરો
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 11: EDIT STAFF DETAILS & PERMISSIONS */}
      {editingStaffMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="apple-glass-card w-full max-w-lg p-6 rounded-3xl space-y-4 shadow-2xl bg-white max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
              <h3 className="font-bold text-sm text-[#1C1C1E] flex items-center space-x-1.5">
                <ShieldCheck className="h-4 w-4 text-[#6B2E4C]" />
                <span>🔐 પરમિશન & ખાતા વિગત ({editingStaffMember.name})</span>
              </h3>
              <button
                onClick={() => setEditingStaffMember(null)}
                className="text-[#8E8E93] hover:text-[#1C1C1E] font-bold p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveStaffEdit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    કર્મચારીનું નામ *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingStaffMember.name}
                    onChange={(e) =>
                      setEditingStaffMember({ ...editingStaffMember, name: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    નવો પાસવર્ડ (બદલવો હોય તો જ લખો)
                  </label>
                  <input
                    type="text"
                    value={editingStaffMember.password}
                    placeholder="વર્તમાન પાસવર્ડ સુરક્ષિત…"
                    onChange={(e) =>
                      setEditingStaffMember({ ...editingStaffMember, password: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    ઈમેઈલ (Login ID) *
                  </label>
                  <input
                    type="email"
                    required
                    value={editingStaffMember.email}
                    onChange={(e) =>
                      setEditingStaffMember({ ...editingStaffMember, email: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    બેઝિક માસિક પગાર (₹)
                  </label>
                  <input
                    type="number"
                    value={editingStaffMember.baseSalary}
                    onChange={(e) =>
                      setEditingStaffMember({
                        ...editingStaffMember,
                        baseSalary: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono font-bold"
                  />
                </div>
              </div>

              {!isSuperAdminUser(editingStaffMember) && (
                <>
                  <div className="grid grid-cols-2 gap-2 items-center">
                    <div>
                      <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                        હોદ્દો (Role Preset)
                      </label>
                      <select
                        value={editingStaffMember.role}
                        onChange={(e) => {
                          const roleVal = e.target.value as Role;
                          setEditingStaffMember({
                            ...editingStaffMember,
                            role: roleVal,
                            permissions: getRoleDefaultPermissions(roleVal),
                          });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-semibold"
                      >
                        <option value="editor">🎬 Editor</option>
                        <option value="outreach">📢 Outreach / Manager</option>
                        <option value="accountant">💼 Accountant</option>
                        <option value="social">📱 Social Media</option>
                        {isSuperAdmin && <option value="admin">👑 Admin</option>}
                      </select>
                    </div>
                    <div className="pt-4">
                      <label className="flex items-center space-x-2 p-2 rounded-xl bg-[#F8F7F4] border border-[#E5E5EA] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editingStaffMember.isActive}
                          onChange={(e) =>
                            setEditingStaffMember({
                              ...editingStaffMember,
                              isActive: e.target.checked,
                            })
                          }
                          className="rounded text-emerald-600 h-4 w-4"
                        />
                        <span className="font-bold text-xs text-[#1C1C1E]">
                          {editingStaffMember.isActive ? "✓ ખાતું ચાલુ છે (Active)" : "⛔ ખાતું બંધ (Blocked)"}
                        </span>
                      </label>
                    </div>
                  </div>

                  {/* Granular Permissions Control */}
                  <div className="bg-[#F8F7F4] p-3 rounded-2xl border border-[#E5E5EA] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-2xs font-bold text-[#6B2E4C] uppercase">
                        તમે ઈચ્છો એ જ સ્ક્રીન & સુવિધા ચાલુ રાખો:
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingStaffMember({
                            ...editingStaffMember,
                            permissions: getRoleDefaultPermissions(editingStaffMember.role),
                          })
                        }
                        className="text-[9px] font-bold text-[#6B2E4C] hover:underline"
                      >
                        Reset Role Default
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {PERMISSION_LABELS.map((p) => {
                        const curPermsObj =
                          editingStaffMember.permissions || getEffectivePermissions(editingStaffMember);
                        return (
                          <label
                            key={p.key}
                            className="flex items-start space-x-2 p-2 rounded-xl bg-white border border-[#E5E5EA] cursor-pointer hover:border-[#6B2E4C]/40 transition"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(curPermsObj[p.key])}
                              onChange={(e) =>
                                setEditingStaffMember({
                                  ...editingStaffMember,
                                  permissions: {
                                    ...curPermsObj,
                                    [p.key]: e.target.checked,
                                  },
                                })
                              }
                              className="mt-0.5 rounded text-[#6B2E4C] focus:ring-[#6B2E4C] h-4 w-4"
                            />
                            <div className="leading-tight">
                              <span className="block font-bold text-xs text-[#1C1C1E]">{p.label}</span>
                              <span className="block text-2xs text-[#8E8E93]">{p.hint}</span>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {isSuperAdminUser(editingStaffMember) && (
                <div className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-2xs text-[#6B2E4C] font-semibold">
                  👑 Super Admin પાસે હંમેશા સમગ્ર ઓફિસ OS નો ૧૦૦% કંટ્રોલ સુરક્ષિત રહે છે.
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-2 border-t border-[#E5E5EA]">
                <button
                  type="button"
                  onClick={() => setEditingStaffMember(null)}
                  className="px-4 py-1.5 rounded-xl border border-[#D1D1D6] text-xs"
                >
                  રદ કરો
                </button>
                <button
                  type="submit"
                  className="px-5 py-1.5 rounded-xl bg-[#6B2E4C] text-white font-bold text-xs hover:bg-[#58243E] shadow-sm"
                >
                  ✓ પરમિશન સેવ કરો
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: LEAVE APPLICATION */}
      {showLeaveApplyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="apple-glass-card w-full max-w-md p-6 rounded-3xl space-y-4 shadow-2xl bg-white text-xs">
            <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
              <h3 className="font-bold text-sm text-[#1C1C1E] flex items-center space-x-1.5">
                <CalendarDays className="h-4 w-4 text-[#6B2E4C]" />
                <span>રજા માટે અરજી કરો (Apply Leave)</span>
              </h3>
              <button
                onClick={() => setShowLeaveApplyModal(false)}
                className="text-[#8E8E93] hover:text-[#1C1C1E] font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleLeaveSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    શરૂઆતની તારીખ *
                  </label>
                  <input
                    type="date"
                    required
                    value={leaveStartDate}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setLeaveStartDate(nextStart);
                      if (nextStart && leaveEndDate && nextStart <= leaveEndDate) {
                        const diff =
                          Math.round(
                            (new Date(`${leaveEndDate}T00:00:00`).getTime() -
                              new Date(`${nextStart}T00:00:00`).getTime()) /
                              86400000
                          ) + 1;
                        setLeaveDays(Math.max(1, diff));
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    આખરી તારીખ *
                  </label>
                  <input
                    type="date"
                    required
                    min={leaveStartDate}
                    value={leaveEndDate}
                    onChange={(e) => {
                      const nextEnd = e.target.value;
                      setLeaveEndDate(nextEnd);
                      if (leaveStartDate && nextEnd && nextEnd >= leaveStartDate) {
                        const diff =
                          Math.round(
                            (new Date(`${nextEnd}T00:00:00`).getTime() -
                              new Date(`${leaveStartDate}T00:00:00`).getTime()) /
                              86400000
                          ) + 1;
                        setLeaveDays(Math.max(1, diff));
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    કુલ દિવસો (0.5 = હાફ ડે)
                  </label>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={leaveDays}
                    onChange={(e) => setLeaveDays(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    રજાનો પ્રકાર
                  </label>
                  <select
                    value={leaveType}
                    onChange={(e) => setLeaveType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs"
                  >
                    <option value="casual">Casual (સામાન્ય)</option>
                    <option value="sick">Sick / Medical (બીમારી)</option>
                    <option value="emergency">Emergency (તાકીદનું)</option>
                    <option value="planned">Planned (પરિવારિક)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                  રજાનું કારણ *
                </label>
                <textarea
                  required
                  rows={3}
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="રજા લેવાનું ચોક્કસ કારણ જણાવો..."
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-[#E5E5EA]">
                <button
                  type="button"
                  onClick={() => setShowLeaveApplyModal(false)}
                  className="px-3 py-1.5 rounded-xl border border-[#D1D1D6] text-xs"
                >
                  રદ કરો
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-[#6B2E4C] text-white font-bold text-xs hover:bg-[#58243E]"
                >
                  અરજી મોકલો
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: BOOKING DETAILS & FULL ADMIN EDIT */}
      {selectedBookingForDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="apple-glass-card w-full max-w-xl p-6 rounded-3xl space-y-4 shadow-2xl bg-white max-h-[92vh] overflow-y-auto text-xs">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
              <div className="flex items-center space-x-2">
                <span className="font-mono font-bold text-sm text-[#6B2E4C] bg-[#6B2E4C]/10 px-2 py-0.5 rounded-lg">
                  {selectedBookingForDetails.code}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#E5E5EA] text-[#3A3A3C] text-2xs capitalize font-semibold">
                  {isEditingBooking ? "✏️ એડિટ મોડ (Editing)" : selectedBookingForDetails.packageType}
                </span>
              </div>
              <div className="flex items-center space-x-2">
                {currentPerms.canEditBooking && !isEditingBooking && (
                  <button
                    type="button"
                    onClick={() => startEditingBooking(selectedBookingForDetails)}
                    className="px-3 py-1 rounded-xl bg-[#6B2E4C] hover:bg-[#58243E] text-white text-xs font-bold transition flex items-center space-x-1.5 shadow-sm"
                  >
                    <Edit2 className="h-3 w-3" />
                    <span>એડિટ કરો</span>
                  </button>
                )}
                {currentPerms.canDeleteBooking && !isEditingBooking && (
                  <button
                    type="button"
                    title="બુકિંગ ડિલીટ કરો"
                    onClick={() =>
                      handleDeleteBooking(
                        selectedBookingForDetails.id,
                        selectedBookingForDetails.code,
                        selectedBookingForDetails.coupleNames
                      )
                    }
                    className="p-1.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  onClick={() => {
                    setSelectedBookingForDetails(null);
                    setIsEditingBooking(false);
                    setEditFormData(null);
                  }}
                  className="text-[#8E8E93] hover:text-[#1C1C1E] font-bold p-1 text-sm"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Success Feedback Toast */}
            {editSuccessMsg && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center space-x-1.5 animate-fadeIn">
                <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{editSuccessMsg}</span>
              </div>
            )}

            {/* MODE 1: FULL ADMIN EDIT FORM */}
            {isEditingBooking && editFormData ? (
              <form onSubmit={handleSaveBookingEdit} className="space-y-3.5">
                {/* Couple & Studio */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      કપલ / પ્રોજેક્ટ નામ *
                    </label>
                    <input
                      type="text"
                      required
                      value={editFormData.coupleNames}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, coupleNames: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-bold text-[#1C1C1E] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                    />
                  </div>
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      સ્ટુડિયો / ક્લાયન્ટનું નામ *
                    </label>
                    <input
                      type="text"
                      required
                      value={editFormData.studioOrClient}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, studioOrClient: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-bold text-[#1C1C1E] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                    />
                  </div>
                </div>

                {/* Phone & Email */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      મોબાઈલ નંબર / WhatsApp *
                    </label>
                    <input
                      type="text"
                      required
                      value={editFormData.phone || ""}
                      onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                      placeholder="+91 98250 11999"
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                    />
                  </div>
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      ઈમેઈલ (Email)
                    </label>
                    <input
                      type="email"
                      value={editFormData.email || ""}
                      onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
                      placeholder="client@studio.com"
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                    />
                  </div>
                </div>

                {/* Dates: Slot Date & Auto-Calculated Delivery Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      સ્લોટ તારીખ *
                    </label>
                    <input
                      type="date"
                      required
                      value={editFormData.slotDate}
                      onChange={(e) => {
                        const newSlot = e.target.value;
                        const autoDelivery = newSlot
                          ? calculateDeliveryDate(
                              editFormData.serviceId || "manual_custom",
                              newSlot,
                              editFormData.deliveryMethod || "online",
                              editFormData.clientDays || 5
                            )
                          : editFormData.deliveryDate;
                        setEditFormData({
                          ...editFormData,
                          slotDate: newSlot,
                          deliveryDate: autoDelivery,
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-bold text-[#1C1C1E] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-2xs font-bold text-[#8E8E93] uppercase">
                        ડિલિવરી ટાર્ગેટ તારીખ *
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (!editFormData.slotDate) return;
                          const autoDelivery = calculateDeliveryDate(
                            editFormData.serviceId || "manual_custom",
                            editFormData.slotDate,
                            editFormData.deliveryMethod || "online",
                            editFormData.clientDays || 5
                          );
                          setEditFormData({ ...editFormData, deliveryDate: autoDelivery });
                        }}
                        className="text-[10px] font-bold text-[#6B2E4C] hover:underline bg-[#6B2E4C]/10 px-1.5 py-0.5 rounded cursor-pointer"
                      >
                        ✨ ઑટો ગણતરી ({editFormData.clientDays || 5}d)
                      </button>
                    </div>
                    <input
                      type="date"
                      required
                      value={editFormData.deliveryDate}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, deliveryDate: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-bold text-[#6B2E4C] focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                    />
                  </div>
                </div>

                {/* Package & Region */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      પેકેજ / કામનો પ્રકાર
                    </label>
                    <input
                      type="text"
                      value={editFormData.packageType || ""}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, packageType: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#6B2E4C]"
                    />
                  </div>
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      રીજન (Region)
                    </label>
                    <select
                      value={editFormData.region}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, region: e.target.value as any })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-bold"
                    >
                      <option value="indian">🇮🇳 Indian</option>
                      <option value="foreign">🌍 Foreign</option>
                    </select>
                  </div>
                </div>

                {/* Pipeline Stage & Assigned Editor */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      પાઇપલાઇન સ્ટેજ (Current Stage)
                    </label>
                    <select
                      value={editFormData.status}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, status: e.target.value as any })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-bold text-[#6B2E4C]"
                    >
                      {STAGES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.stepNum}. {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      એડિટરને સોંપો (Assign Editor)
                    </label>
                    <select
                      value={editFormData.assignedTo || ""}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, assignedTo: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-bold"
                    >
                      <option value="">-- એડિટર પસંદ કરો --</option>
                      {staff
                        .filter((s) => s.role === "editor" || s.role === "admin")
                        .map((ed) => (
                          <option key={ed.id} value={ed.id}>
                            👤 {ed.name} ({ed.role})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                {/* Raw Link & Frame.io Link */}
                <div className="space-y-2">
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      ગૂગલ ડ્રાઇવ / WeTransfer રૉ ફૂટેજ લિંક
                    </label>
                    <input
                      type="text"
                      value={editFormData.rawLink || ""}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, rawLink: e.target.value })
                      }
                      placeholder="https://drive.google.com/..."
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      Frame.io પ્રિવ્યૂ લિંક
                    </label>
                    <input
                      type="text"
                      value={editFormData.frameIoLink || ""}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, frameIoLink: e.target.value })
                      }
                      placeholder="https://frame.io/rse/..."
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono"
                    />
                  </div>
                </div>

                {/* Camera & Songs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      કેમેરા / પ્રોફાઇલ
                    </label>
                    <input
                      type="text"
                      value={editFormData.cameraProfile || ""}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, cameraProfile: e.target.value })
                      }
                      placeholder="Sony FX3 S-Log3 / Canon RAW"
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                      સોંગ / મ્યુઝિક પસંદગી
                    </label>
                    <input
                      type="text"
                      value={editFormData.songPreference || ""}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, songPreference: e.target.value })
                      }
                      placeholder="ટ્રેક લિંક અથવા સૂચના"
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs"
                    />
                  </div>
                </div>

                {/* ── Feature 4: Revision Round Tracker in Admin Edit ── */}
                <div className="bg-[#F8F7F4] p-3 rounded-2xl border border-[#E5E5EA] space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-2xs font-bold text-[#6B2E4C] uppercase flex items-center space-x-1">
                      <span>🔄</span>
                      <span>રિવિઝન રાઉન્ડ ટ્રેકર (Revision Round)</span>
                    </label>
                    <div className="flex space-x-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setEditFormData({
                            ...editFormData,
                            revisionRound: Math.max(0, (editFormData.revisionRound || 0) - 1),
                          })
                        }
                        className="px-2 py-0.5 rounded-lg bg-[#E5E5EA] text-[#1C1C1E] text-2xs font-bold hover:bg-[#D1D1D6]"
                      >
                        - ૧
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditFormData({
                            ...editFormData,
                            revisionRound: (editFormData.revisionRound || 0) + 1,
                          })
                        }
                        className="px-2 py-0.5 rounded-lg bg-[#6B2E4C] text-white text-2xs font-bold hover:bg-[#58243E]"
                      >
                        + ૧ રિવિઝન ઉમેરો
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-center text-2xs">
                    {[0, 1, 2, 3].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setEditFormData({ ...editFormData, revisionRound: r })}
                        className={`py-1 rounded-lg border font-bold transition ${
                          (editFormData.revisionRound || 0) === r
                            ? "bg-[#6B2E4C] text-white border-[#6B2E4C]"
                            : "bg-white text-[#3A3A3C] border-[#D1D1D6] hover:bg-[#F2F2F7]"
                        }`}
                      >
                        {r === 0 ? "v1 Initial" : r === 1 ? "Round 1" : r === 2 ? "Round 2" : `Round ${r}`}
                      </button>
                    ))}
                  </div>
                  <div>
                    <label className="block text-2xs text-[#8E8E93] mb-0.5">સુધારાની વિગત / Revision Notes:</label>
                    <input
                      type="text"
                      value={editFormData.revisionNotes || ""}
                      onChange={(e) => setEditFormData({ ...editFormData, revisionNotes: e.target.value })}
                      placeholder="દા.ત. ટીઝરમાં સોંગ ચેન્જ, હાઇલાઇટમાં સ્લો-મોશન એડજસ્ટ"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white text-xs"
                    />
                  </div>
                </div>

                {/* ── Feature 5: Courier / SSD Tracking in Admin Edit ── */}
                <div className="bg-[#F8F7F4] p-3 rounded-2xl border border-[#E5E5EA] space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-2xs font-bold text-[#6B2E4C] uppercase flex items-center space-x-1">
                      <Truck className="h-3 w-3" />
                      <span>કુરિયર / હાર્ડડ્રાઇવ (SSD) ટ્રેકિંગ</span>
                    </label>
                    <select
                      value={editFormData.deliveryMethod}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, deliveryMethod: e.target.value as any })
                      }
                      className="px-2 py-0.5 rounded-lg border border-[#D1D1D6] bg-white text-2xs font-bold"
                    >
                      <option value="online">🌐 ઓનલાઇન ડ્રાઇવ</option>
                      <option value="courier">🚚 કુરિયર SSD</option>
                    </select>
                  </div>

                  {editFormData.deliveryMethod === "courier" && (
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-2xs text-[#8E8E93] mb-0.5">કુરિયર કંપની:</label>
                          <input
                            type="text"
                            value={editFormData.ssdCourierCompany || ""}
                            onChange={(e) =>
                              setEditFormData({ ...editFormData, ssdCourierCompany: e.target.value })
                            }
                            placeholder="Tirupati / DTDC / Maruti / By Hand"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white text-xs font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block text-2xs text-[#8E8E93] mb-0.5">ટ્રેકિંગ / ડૉકેટ નંબર:</label>
                          <input
                            type="text"
                            value={editFormData.ssdTrackingNumber || ""}
                            onChange={(e) =>
                              setEditFormData({ ...editFormData, ssdTrackingNumber: e.target.value })
                            }
                            placeholder="AWB / Docket No."
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white text-xs font-mono"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-2xs text-[#8E8E93] mb-1">SSD ફિઝિકલ સ્ટેટસ:</label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center text-2xs">
                          {[
                            { id: "not_sent", label: "⏳ નથી મોકલી" },
                            { id: "in_transit", label: "🚚 રસ્તામાં છે" },
                            { id: "received", label: "💾 સ્ટુડિયો આવી ગઈ" },
                            { id: "dispatched_back", label: "📦 પરત મોકલી" },
                          ].map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setEditFormData({ ...editFormData, ssdStatus: st.id as any })}
                              className={`py-1 rounded-lg border font-bold transition ${
                                (editFormData.ssdStatus || "not_sent") === st.id
                                  ? "bg-[#6B2E4C] text-white border-[#6B2E4C]"
                                  : "bg-white text-[#3A3A3C] border-[#D1D1D6] hover:bg-[#F2F2F7]"
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {editFormData.ssdStatus === "dispatched_back" && (
                        <div>
                          <label className="block text-2xs text-[#8E8E93] mb-0.5">
                            ક્લાયન્ટને પરત મોકલવાનો ડૉકેટ નંબર:
                          </label>
                          <input
                            type="text"
                            value={editFormData.ssdDispatchedDocket || ""}
                            onChange={(e) =>
                              setEditFormData({ ...editFormData, ssdDispatchedDocket: e.target.value })
                            }
                            placeholder="Return courier docket no."
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white text-xs font-mono"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Pricing & Payments */}
                <div className="bg-[#F8F7F4] p-3.5 rounded-2xl border border-[#E5E5EA] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-2xs font-bold text-[#6B2E4C] uppercase block">
                      પેમેન્ટ હિસાબ (Pricing & Payments)
                    </span>
                    <span className="text-2xs text-[#8E8E93]">૫૦% એડવાન્સ + ૫૦% આખરી</span>
                  </div>

                  {/* ── Smart Duration & Pricing Calculator Widget ── */}
                  <div className="bg-white p-3 rounded-xl border border-[#6B2E4C]/25 shadow-2xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-2xs font-bold text-[#6B2E4C] uppercase flex items-center space-x-1">
                        <Sparkles className="h-3 w-3" />
                        <span>⏱️ સ્માર્ટ લંબાઈ કેલ્ક્યુલેટર (Auto Rate by Duration)</span>
                      </span>
                      <span className="text-2xs text-[#8E8E93]">નવા નિયમ મુજબ ઓટો-ગણતરી</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-2xs text-[#8E8E93] mb-0.5">સર્વિસ પ્રકાર:</label>
                        <select
                          value={calcSelectedService}
                          onChange={(e) => {
                            const srv = e.target.value;
                            setCalcSelectedService(srv);
                            handleApplyCalculatedPriceToEdit(srv, calcDurationInput, calcQuantity);
                          }}
                          className="w-full px-2 py-1.5 rounded-lg border border-[#D1D1D6] bg-white text-xs font-bold"
                        >
                          <option value="in_wedding_highlight">Wedding Highlight (₹૧,૨૫૧/મિનિટ)</option>
                          <option value="in_trad_single_cam">Traditional Single-Cam (₹૧,૫૫૦/કલાક, Min 1h)</option>
                          <option value="in_trad_multi_cam">Traditional Multi-Cam (₹૧,૮૫૦/કલાક, Min 1h)</option>
                          <option value="in_wedding_short_film">Wedding Short Film (₹૧૬,૫૦૦ ફિક્સ)</option>
                          <option value="in_wedding_reel">Wedding Reel (₹૯૫૧/રીલ)</option>
                          <option value="in_wedding_insta_cut">Wedding Insta Cut (₹૧,૮૫૧/કટ)</option>
                          <option value="in_wedding_teaser">Wedding Teaser (₹૩,૫૦૦)</option>
                        </select>
                      </div>

                      {calcSelectedService === "in_wedding_highlight" ||
                      calcSelectedService === "in_trad_single_cam" ||
                      calcSelectedService === "in_trad_multi_cam" ? (
                        <div>
                          <label className="block text-2xs text-[#8E8E93] mb-0.5">
                            {calcSelectedService === "in_wedding_highlight"
                              ? "લંબાઈ (MM:SS, દા.ત. 05:40):"
                              : "લંબાઈ (HH:MM, દા.ત. 01:25 કે 0:35):"}
                          </label>
                          <input
                            type="text"
                            value={calcDurationInput}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCalcDurationInput(val);
                              handleApplyCalculatedPriceToEdit(calcSelectedService, val, calcQuantity);
                            }}
                            placeholder={calcSelectedService === "in_wedding_highlight" ? "05:40" : "01:25"}
                            className="w-full px-2 py-1.5 rounded-lg border border-[#D1D1D6] bg-white text-xs font-mono font-bold text-[#6B2E4C]"
                          />
                        </div>
                      ) : calcSelectedService === "in_wedding_reel" || calcSelectedService === "in_wedding_insta_cut" ? (
                        <div>
                          <label className="block text-2xs text-[#8E8E93] mb-0.5">નંગ / સંખ્યા (Quantity):</label>
                          <input
                            type="number"
                            min="1"
                            value={calcQuantity}
                            onChange={(e) => {
                              const q = Number(e.target.value) || 1;
                              setCalcQuantity(q);
                              handleApplyCalculatedPriceToEdit(calcSelectedService, calcDurationInput, q);
                            }}
                            className="w-full px-2 py-1.5 rounded-lg border border-[#D1D1D6] bg-white text-xs font-bold text-[#6B2E4C]"
                          />
                        </div>
                      ) : (
                        <div className="text-2xs text-[#8E8E93] flex items-center pt-4">
                          <span>ફિક્સ પેકેજ રેટ લાગુ પડશે</span>
                        </div>
                      )}

                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() =>
                            handleApplyCalculatedPriceToEdit(calcSelectedService, calcDurationInput, calcQuantity)
                          }
                          className="w-full py-1.5 rounded-lg bg-[#6B2E4C] hover:bg-[#58243E] text-white text-xs font-bold transition shadow-xs flex items-center justify-center space-x-1 active:scale-95"
                        >
                          <Sparkles className="h-3 w-3" />
                          <span>ગણો & લાગુ કરો</span>
                        </button>
                      </div>
                    </div>

                    {calcFeedback && (
                      <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-2xs text-emerald-800 font-semibold flex items-center space-x-1 animate-fadeIn">
                        <span>{calcFeedback}</span>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-2xs text-[#8E8E93] mb-0.5">કુલ રકમ ₹</label>
                      <input
                        type="number"
                        value={editFormData.pricing?.totalAmount || 0}
                        onChange={(e) => {
                          const tot = Number(e.target.value) || 0;
                          const adv = Math.round(tot / 2);
                          setEditFormData({
                            ...editFormData,
                            pricing: {
                              ...(editFormData.pricing || {
                                currency: "INR",
                                advancePaid: true,
                                finalPaid: false,
                              }),
                              totalAmount: tot,
                              advanceAmount: adv,
                              finalAmount: tot - adv,
                            },
                          });
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-2xs text-[#8E8E93] mb-0.5">૫૦% એડવાન્સ ₹</label>
                      <input
                        type="number"
                        value={editFormData.pricing?.advanceAmount || 0}
                        onChange={(e) =>
                          setEditFormData({
                            ...editFormData,
                            pricing: {
                              ...(editFormData.pricing || {
                                currency: "INR",
                                totalAmount: 0,
                                finalAmount: 0,
                                advancePaid: true,
                                finalPaid: false,
                              }),
                              advanceAmount: Number(e.target.value) || 0,
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-2xs text-[#8E8E93] mb-0.5">આખરી ૫૦% ₹</label>
                      <input
                        type="number"
                        value={editFormData.pricing?.finalAmount || 0}
                        onChange={(e) =>
                          setEditFormData({
                            ...editFormData,
                            pricing: {
                              ...(editFormData.pricing || {
                                currency: "INR",
                                totalAmount: 0,
                                advanceAmount: 0,
                                advancePaid: true,
                                finalPaid: false,
                              }),
                              finalAmount: Number(e.target.value) || 0,
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#D1D1D6] bg-white text-xs font-bold"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#E5E5EA] text-2xs">
                    <label className="flex items-center space-x-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editFormData.pricing?.advancePaid || false}
                        onChange={(e) =>
                          setEditFormData({
                            ...editFormData,
                            pricing: {
                              ...(editFormData.pricing || {
                                totalAmount: 0,
                                advanceAmount: 0,
                                finalAmount: 0,
                                currency: "INR",
                                finalPaid: false,
                              }),
                              advancePaid: e.target.checked,
                            },
                          })
                        }
                        className="rounded text-[#6B2E4C] h-3.5 w-3.5"
                      />
                      <span className="font-bold text-[#1C1C1E]">૫૦% એડવાન્સ જમા છે ✓</span>
                    </label>

                    <label className="flex items-center space-x-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editFormData.pricing?.finalPaid || false}
                        onChange={(e) =>
                          setEditFormData({
                            ...editFormData,
                            pricing: {
                              ...(editFormData.pricing || {
                                totalAmount: 0,
                                advanceAmount: 0,
                                finalAmount: 0,
                                currency: "INR",
                                advancePaid: true,
                              }),
                              finalPaid: e.target.checked,
                            },
                          })
                        }
                        className="rounded text-[#6B2E4C] h-3.5 w-3.5"
                      />
                      <span className="font-bold text-[#1C1C1E]">આખરી ૫૦% જમા છે ✓</span>
                    </label>
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                    વિશેષ સૂચનાઓ / Notes
                  </label>
                  <textarea
                    rows={2}
                    value={editFormData.notes || ""}
                    onChange={(e) =>
                      setEditFormData({ ...editFormData, notes: e.target.value })
                    }
                    placeholder="પ્રોજેક્ટ અંગે કોઈ વિશેષ નોંધ કે સૂચના..."
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs"
                  />
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-between pt-3 border-t border-[#E5E5EA]">
                  <button
                    type="button"
                    onClick={() =>
                      handleDeleteBooking(
                        editFormData.id,
                        editFormData.code,
                        editFormData.coupleNames
                      )
                    }
                    className="px-3 py-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold transition flex items-center space-x-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>ડિલીટ કરો</span>
                  </button>

                  <div className="flex space-x-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingBooking(false);
                        setEditFormData(null);
                      }}
                      className="px-4 py-2 rounded-xl border border-[#D1D1D6] text-xs font-bold hover:bg-[#F8F7F4] transition"
                    >
                      રદ કરો (Cancel)
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl bg-[#6B2E4C] hover:bg-[#58243E] text-white font-bold text-xs shadow-md transition flex items-center space-x-1.5 active:scale-95"
                    >
                      <Check className="h-4 w-4" />
                      <span>ફેરફારો સાચવો (Save Changes)</span>
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              /* MODE 2: VIEW DETAILS (With quick edit triggers) */
              <div className="space-y-3">
                {/* Special Labh Pancham 2026 Notice in Details Modal */}
                {selectedBookingForDetails.offerType === "labh_pancham_2026" && (
                  <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-100/90 via-orange-100/70 to-amber-100/90 border-2 border-amber-400 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-sm">
                    <div className="flex items-center space-x-2.5">
                      <span className="text-2xl shrink-0">🪔</span>
                      <div>
                        <div className="font-extrabold text-xs text-[#6B2E4C] flex items-center space-x-1.5">
                          <span>RSE લાભ પાંચમ મુહૂર્ત બુકિંગ ઑફર '26</span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[#6B2E4C] font-black text-2xs">
                            15% OFF
                          </span>
                        </div>
                        <div className="text-2xs text-amber-900 font-medium">
                          {selectedBookingForDetails.pricing?.advancePaid
                            ? "✓ ટોકન પેમેન્ટ વેરિફાય થઈ ગયું છે. સ્લોટ સત્તાવાર કન્ફર્મ છે."
                            : "⚠️ ટોકન પેમેન્ટ હજી વેરિફાય થયું નથી. પેમેન્ટ વગર સ્લોટ બુક થયેલો ગણાશે નહીં."}
                        </div>
                      </div>
                    </div>
                    {currentPerms.canViewPricingAndInvoices && (
                    <div className="sm:text-right shrink-0">
                      {selectedBookingForDetails.pricing?.advancePaid ? (
                        <div className="font-mono text-xs font-black text-emerald-800 bg-white/90 px-2 py-1 rounded-lg border border-emerald-300">
                          ✓ સ્લોટ કન્ફર્મ
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const updated: Booking = {
                              ...selectedBookingForDetails,
                              status:
                                selectedBookingForDetails.status === "new_deposit_pending"
                                  ? "awaiting_footage"
                                  : selectedBookingForDetails.status,
                              pricing: {
                                ...selectedBookingForDetails.pricing,
                                advancePaid: true,
                              },
                              notes: `${selectedBookingForDetails.notes || ""} | [✓ ₹1,000 પેમેન્ટ વેરિફાય & કન્ફર્મ]`,
                            };
                            updateBooking(updated);
                            setSelectedBookingForDetails(updated);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition"
                        >
                          ✓ ₹1,000 પેમેન્ટ મંજૂર કરો
                        </button>
                      )}
                    </div>
                    )}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-[#E5E5EA] pb-2">
                  <div>
                    <h4 className="font-extrabold text-base text-[#1C1C1E]">
                      {selectedBookingForDetails.coupleNames}
                    </h4>
                    <p className="text-xs text-[#8E8E93]">{selectedBookingForDetails.studioOrClient}</p>
                    {currentPerms.canViewClientContacts && (
                      <p className="text-2xs font-mono text-[#8E8E93]">
                        ફોન: {selectedBookingForDetails.phone}
                      </p>
                    )}
                  </div>
                  {currentPerms.canViewClientContacts && (
                    <div className="flex flex-wrap items-center gap-2">
                      {isSlotSkippedForMissingData(selectedBookingForDetails, todayIstStr) && (
                        <button
                          type="button"
                          onClick={() => handleSkipSlotToDataWaiting(selectedBookingForDetails)}
                          className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-400 text-amber-950 text-xs font-bold transition flex items-center space-x-1 cursor-pointer"
                        >
                          <SkipForward className="h-3.5 w-3.5" />
                          <span>સ્લોટ સ્કીપ → ડેટા વેઇટિંગ</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const cur = resolveClientLanguage(
                            selectedBookingForDetails,
                            findClientByPhone(selectedBookingForDetails.phone)
                          );
                          const nextLang: ClientLanguage = cur === "gu" ? "en" : "gu";
                          const updated = { ...selectedBookingForDetails, clientLanguage: nextLang };
                          updateBooking(updated);
                          setSelectedBookingForDetails(updated);
                        }}
                        className="px-2.5 py-1.5 rounded-xl border border-[#D1D1D6] bg-white hover:bg-[#FAF9F6] text-xs font-bold text-[#1C1C1E] flex items-center space-x-1 cursor-pointer"
                        title="ક્લાયન્ટ WhatsApp મેસેજની ભાષા બદલો"
                      >
                        <Globe className="h-3.5 w-3.5 text-[#6B2E4C]" />
                        <span>
                          {resolveClientLanguage(
                            selectedBookingForDetails,
                            findClientByPhone(selectedBookingForDetails.phone)
                          ) === "gu"
                            ? "ભાષા: ગુજરાતી"
                            : "Lang: English"}
                        </span>
                      </button>
                      <a
                        href={getWhatsAppUrl(
                          selectedBookingForDetails.phone,
                          getWhatsAppStageMessage(selectedBookingForDetails),
                          selectedBookingForDetails.region
                        )}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() =>
                          logWhatsAppProgress(
                            selectedBookingForDetails,
                            getWhatsAppStageMessage(selectedBookingForDetails)
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center space-x-1.5 shadow-sm"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span>WhatsApp ચેટ</span>
                      </a>
                    </div>
                  )}
                </div>

                {/* ── Feature 3: 1-Click WhatsApp Status Updates Box (Only when Client Contacts permitted) ── */}
                {currentPerms.canViewClientContacts && (
                  <div className="bg-emerald-50/70 p-3 rounded-2xl border border-emerald-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-2xs font-bold text-emerald-900 uppercase flex items-center space-x-1">
                        <Phone className="h-3 w-3 text-emerald-700" />
                        <span>૧-ક્લિક વોટ્સએપ સ્ટેટસ અપડેટ (Client WhatsApp)</span>
                      </span>
                      <a
                        href={getWhatsAppUrl(
                          selectedBookingForDetails.phone,
                          getWhatsAppStageMessage(
                            selectedBookingForDetails,
                            undefined,
                            currentPerms.canViewPricingAndInvoices
                          ),
                          selectedBookingForDetails.region
                        )}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() =>
                          logWhatsAppProgress(
                            selectedBookingForDetails,
                            getWhatsAppStageMessage(
                              selectedBookingForDetails,
                              undefined,
                              currentPerms.canViewPricingAndInvoices
                            )
                          )
                        }
                        className="px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition flex items-center space-x-1 shadow-sm active:scale-95"
                      >
                        <Send className="h-3 w-3" />
                        <span>મેસેજ મોકલો (Send)</span>
                      </a>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-emerald-200 text-2xs text-gray-800 font-sans whitespace-pre-line leading-relaxed shadow-2xs">
                      {getWhatsAppStageMessage(
                        selectedBookingForDetails,
                        undefined,
                        currentPerms.canViewPricingAndInvoices
                      )}
                    </div>
                  </div>
                )}

                {/* ── Feature 4: Revision Round Tracker in View Mode ── */}
                <div className="flex items-center justify-between p-2.5 rounded-2xl bg-[#F8F7F4] border border-[#E5E5EA]">
                  <div className="flex items-center space-x-2">
                    <span className="text-2xs font-bold text-[#8E8E93] uppercase">રિવિઝન રાઉન્ડ:</span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold text-xs border ${
                        (selectedBookingForDetails.revisionRound || 0) === 0
                          ? "bg-gray-100 text-gray-700 border-gray-300"
                          : selectedBookingForDetails.revisionRound === 1
                          ? "bg-amber-100 text-amber-900 border-amber-300"
                          : selectedBookingForDetails.revisionRound === 2
                          ? "bg-purple-100 text-purple-900 border-purple-300"
                          : "bg-red-100 text-red-900 border-red-300"
                      }`}
                    >
                      {(selectedBookingForDetails.revisionRound || 0) === 0
                        ? "v1 (ઓરિજિનલ કટ)"
                        : `🔄 Round #${selectedBookingForDetails.revisionRound}`}
                    </span>
                    {selectedBookingForDetails.revisionNotes && (
                      <span className="text-2xs text-[#3A3A3C] italic truncate max-w-[180px]">
                        ({selectedBookingForDetails.revisionNotes})
                      </span>
                    )}
                  </div>
                  {currentPerms.canEditBooking && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        value={quickCorrectionNote}
                        onChange={(e) => setQuickCorrectionNote(e.target.value)}
                        placeholder="ક્લાયન્ટ કરેક્શન / સુધારાની નોંધ..."
                        className="px-2 py-1 rounded-lg border border-[#D1D1D6] bg-white text-2xs w-44"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const nextRound = (selectedBookingForDetails.revisionRound || 0) + 1;
                          const noteText =
                            quickCorrectionNote.trim() || `Client Revision Round #${nextRound}`;
                          const prevLogs = selectedBookingForDetails.correctionsLog || [];
                          const updated: Booking = {
                            ...selectedBookingForDetails,
                            revisionRound: nextRound,
                            revisionNotes: noteText,
                            correctionsLog: [
                              ...prevLogs,
                              {
                                id: `cor_${Date.now()}`,
                                date: new Date().toISOString(),
                                round: nextRound,
                                note: noteText,
                                loggedBy: currentUser.name,
                              },
                            ],
                            status: "in_revision" as BookingStatus,
                          };
                          updateBooking(updated);
                          setSelectedBookingForDetails(updated);
                          setQuickCorrectionNote("");
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#6B2E4C]/10 hover:bg-[#6B2E4C] text-[#6B2E4C] hover:text-white font-bold text-2xs transition active:scale-95"
                      >
                        + કરેક્શન નોંધો
                      </button>
                    </div>
                  )}
                </div>

                {selectedBookingForDetails.correctionsLog &&
                  selectedBookingForDetails.correctionsLog.length > 0 && (
                    <div className="bg-amber-50/70 p-2.5 rounded-xl border border-amber-200 space-y-1 text-2xs">
                      <div className="font-bold text-amber-900">
                        📝 ક્લાયન્ટ કરેક્શન ઇતિહાસ:
                      </div>
                      {selectedBookingForDetails.correctionsLog.map((c) => (
                        <div key={c.id} className="flex justify-between text-[#3A3A3C] gap-2">
                          <span>
                            <strong>R{c.round}:</strong> {c.note}
                          </span>
                          <span className="font-mono text-[#8E8E93] shrink-0">
                            {new Date(c.date).toLocaleDateString("en-IN")}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                {/* ── Feature 5: Courier SSD Physical Tracking in View Mode ── */}
                {selectedBookingForDetails.deliveryMethod === "courier" && (
                  <div className="p-2.5 rounded-2xl bg-amber-50/70 border border-amber-200 text-2xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-amber-900 flex items-center space-x-1">
                        <Truck className="h-3 w-3" />
                        <span>કુરિયર SSD વિગત:</span>
                      </span>
                      <span className="font-bold text-amber-900 px-2 py-0.5 rounded-md bg-white border border-amber-300">
                        {selectedBookingForDetails.ssdStatus === "received"
                          ? "💾 SSD સ્ટુડિયો આવી ગઈ ✓"
                          : selectedBookingForDetails.ssdStatus === "in_transit"
                          ? "🚚 SSD રસ્તામાં છે"
                          : selectedBookingForDetails.ssdStatus === "dispatched_back"
                          ? "📦 ક્લાયન્ટને પરત મોકલી દીધી"
                          : "⏳ ક્લાયન્ટે હજી નથી મોકલી"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-2xs text-[#3A3A3C]">
                      <span>
                        કુરિયર:{" "}
                        <strong>
                          {selectedBookingForDetails.ssdCourierCompany ||
                            selectedBookingForDetails.courierName ||
                            "ઉલ્લેખ નથી"}
                        </strong>
                      </span>
                      <span>
                        ટ્રેકિંગ / ડૉકેટ:{" "}
                        <strong className="font-mono">
                          {selectedBookingForDetails.ssdTrackingNumber ||
                            selectedBookingForDetails.docketNumber ||
                            "ઉલ્લેખ નથી"}
                        </strong>
                      </span>
                    </div>
                    {selectedBookingForDetails.ssdDispatchedDocket && (
                      <div className="text-2xs text-blue-800 pt-0.5">
                        પરત મોકલવાનો ડૉકેટ નંબર:{" "}
                        <strong className="font-mono">
                          {selectedBookingForDetails.ssdDispatchedDocket}
                        </strong>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 bg-[#F8F7F4] p-3 rounded-2xl border border-[#E5E5EA] text-2xs">
                  <div>
                    <span className="text-[#8E8E93] block">સ્લોટ તારીખ:</span>
                    <strong className="text-xs text-[#1C1C1E]">
                      {selectedBookingForDetails.slotDate}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#8E8E93] block">ડિલિવરી ટાર્ગેટ:</span>
                    <strong className="text-xs text-[#6B2E4C]">
                      {selectedBookingForDetails.deliveryDate}
                    </strong>
                  </div>
                </div>

                {/* Assignment to Editor (Only when All Bookings + Edit allowed) */}
                {currentPerms.canViewAllBookings && currentPerms.canEditBooking && (
                  <div className="space-y-1">
                    <label className="text-2xs font-bold text-[#8E8E93] uppercase">
                      એડિટરને સોંપો (Assign Staff Member):
                    </label>
                    <select
                      value={selectedBookingForDetails.assignedTo || ""}
                      onChange={(e) => {
                        assignBooking(selectedBookingForDetails.id, e.target.value);
                        setSelectedBookingForDetails({
                          ...selectedBookingForDetails,
                          assignedTo: e.target.value,
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-bold"
                    >
                      <option value="">-- એડિટર પસંદ કરો --</option>
                      {staff
                        .filter((s) => s.role === "editor" || s.role === "admin")
                        .map((ed) => (
                          <option key={ed.id} value={ed.id}>
                            👤 {ed.name} ({ed.role})
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {/* Stage Progress */}
                <div className="space-y-1">
                  <label className="text-2xs font-bold text-[#8E8E93] uppercase">
                    પાઇપલાઇન સ્ટેજ (Current Stage):
                  </label>
                  <select
                    value={selectedBookingForDetails.status}
                    onChange={(e) => {
                      handleMoveProjectStage(selectedBookingForDetails.id, e.target.value as any);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-bold text-[#6B2E4C]"
                  >
                    {STAGES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.stepNum}. {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Payment Summary & Toggle (Strictly hidden when Pricing permission is OFF) */}
                {currentPerms.canViewPricingAndInvoices && (() => {
                  const curSym =
                    selectedBookingForDetails.region === "foreign" ||
                    selectedBookingForDetails.pricing?.currency === "USD"
                      ? "$"
                      : "₹";
                  const curPricing = selectedBookingForDetails.pricing || {
                    advanceAmount: 0,
                    finalAmount: 0,
                    totalAmount: 0,
                    advancePaid: false,
                    finalPaid: false,
                  };
                  return (
                    <div className="bg-[#F8F7F4] p-3 rounded-2xl border border-[#E5E5EA] space-y-2 text-xs">
                      <div className="flex justify-between items-center text-2xs">
                        <span className="font-semibold text-[#8E8E93]">૫૦% એડવાન્સ રકમ:</span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextAdv = !curPricing.advancePaid;
                            const nextStatus: BookingStatus =
                              nextAdv && selectedBookingForDetails.status === "new_deposit_pending"
                                ? "awaiting_footage"
                                : selectedBookingForDetails.status;
                            const updated: Booking = {
                              ...selectedBookingForDetails,
                              status: nextStatus,
                              pricing: {
                                ...curPricing,
                                advancePaid: nextAdv,
                              },
                            };
                            updateBooking(updated);
                            setSelectedBookingForDetails(updated);
                          }}
                          className={`px-2.5 py-1 rounded-lg font-bold text-2xs border transition cursor-pointer ${
                            curPricing.advancePaid
                              ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                              : "bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200"
                          }`}
                        >
                          {curSym}
                          {(curPricing.advanceAmount || 0).toLocaleString("en-IN")} -{" "}
                          {curPricing.advancePaid ? "જમા થયેલ ✓" : "બાકી (ક્લિક કરી જમા કરો)"}
                        </button>
                      </div>
                      <div className="flex justify-between items-center text-2xs">
                        <span className="font-semibold text-[#8E8E93]">આખરી ૫૦% રકમ:</span>
                        <button
                          type="button"
                          onClick={() => {
                            const updated: Booking = {
                              ...selectedBookingForDetails,
                              pricing: {
                                ...curPricing,
                                finalPaid: !curPricing.finalPaid,
                              },
                            };
                            updateBooking(updated);
                            setSelectedBookingForDetails(updated);
                          }}
                          className={`px-2.5 py-1 rounded-lg font-bold text-2xs border transition cursor-pointer ${
                            curPricing.finalPaid
                              ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                              : "bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200"
                          }`}
                        >
                          {curSym}
                          {(curPricing.finalAmount || 0).toLocaleString("en-IN")} -{" "}
                          {curPricing.finalPaid
                            ? "ચુકવાઈ ગયેલ ✓"
                            : "બાકી (ક્લિક કરી જમા કરો)"}
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Raw Footage Link */}
                <div>
                  <a
                    href={selectedBookingForDetails.rawLink}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2.5 rounded-xl bg-[#6B2E4C] text-white font-bold text-xs hover:bg-[#58243E] transition flex items-center justify-center space-x-1.5 shadow-sm"
                  >
                    <HardDrive className="h-4 w-4" />
                    <span>ગૂગલ ડ્રાઇવ / WeTransfer રૉ ફૂટેજ ખોલો</span>
                  </a>
                </div>

                {/* Frame.io Link updater + Direct WhatsApp Work Link Send */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFrameIoInputModalBooking(selectedBookingForDetails);
                      setTempFrameIoLink(selectedBookingForDetails.frameIoLink || "");
                    }}
                    className="w-full py-2 rounded-xl bg-pink-50 border border-pink-200 text-pink-900 font-bold text-xs hover:bg-pink-100 transition flex items-center justify-center space-x-1.5"
                  >
                    <span>
                      {selectedBookingForDetails.frameIoLink
                        ? "✓ Frame.io પ્રિવ્યૂ લિંક અપડેટ કરો"
                        : "+ Frame.io પ્રિવ્યૂ લિંક ઉમેરો"}
                    </span>
                  </button>

                  {currentPerms.canViewClientContacts && selectedBookingForDetails.phone && (() => {
                    const groupUrl = getClientWhatsAppGroupUrl(selectedBookingForDetails);
                    const workMsg = getWhatsAppWorkLinkMessage(selectedBookingForDetails);
                    return (
                      <div className="flex flex-wrap gap-2">
                        {groupUrl && (
                          <button
                            type="button"
                            onClick={() => sendToWhatsAppGroup(groupUrl, workMsg)}
                            className="flex-1 py-2 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition flex items-center justify-center space-x-1.5 shadow-sm cursor-pointer"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>WhatsApp ગ્રુપમાં મોકલો (કોપી + Open)</span>
                          </button>
                        )}
                        <a
                          href={getWhatsAppUrl(
                            selectedBookingForDetails.phone,
                            workMsg,
                            selectedBookingForDetails.region
                          )}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => logWhatsAppProgress(selectedBookingForDetails, workMsg)}
                          className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition flex items-center justify-center space-x-1.5 shadow-sm"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>WhatsApp પર કામની લિંક મોકલો</span>
                        </a>
                        {selectedBookingForDetails.email && (
                          <button
                            type="button"
                            disabled={sendingEmailId === selectedBookingForDetails.id}
                            onClick={() => sendClientWorkLinkEmail(selectedBookingForDetails)}
                            className="py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition flex items-center justify-center space-x-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            <span>
                              {sendingEmailId === selectedBookingForDetails.id
                                ? "મોકલાઈ રહ્યો છે..."
                                : "Email મોકલો"}
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Service SOP Parts Checklist */}
                <SopChecklistCard
                  booking={selectedBookingForDetails}
                  currentUserName={currentUser.name}
                  canEditStructure={currentPerms.canEditBooking || isSuperAdmin}
                  onSaveSop={(payload) =>
                    handleSaveSopUpdate({
                      booking: selectedBookingForDetails,
                      nextSteps: payload.steps,
                      templateKey: payload.templateKey,
                      suggestedStatus: payload.suggestedStatus,
                      summaryTitle: payload.changedStepTitle || "SOP પાર્ટ અપડેટ",
                      isStuckAlert: payload.nextStatus === "stuck",
                      stuckNote: payload.stuckNote,
                    })
                  }
                />

                {/* Notes */}
                {selectedBookingForDetails.notes && (
                  <div className="bg-[#F8F7F4] p-3 rounded-2xl border border-[#E5E5EA] space-y-1">
                    <span className="text-2xs font-bold text-[#8E8E93] uppercase">
                      વિશેષ સૂચનાઓ / Notes:
                    </span>
                    <p className="text-xs text-[#3A3A3C]">{selectedBookingForDetails.notes}</p>
                  </div>
                )}

                <div className="flex justify-end pt-2 border-t border-[#E5E5EA]">
                  <button
                    onClick={() => setSelectedBookingForDetails(null)}
                    className="px-4 py-1.5 rounded-xl bg-[#E5E5EA] text-[#1C1C1E] font-bold text-xs hover:bg-[#D1D1D6] transition"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 5: FRAME.IO PREVIEW LINK UPDATER */}
      {frameIoInputModalBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="apple-glass-card w-full max-w-md p-6 rounded-3xl space-y-4 shadow-2xl bg-white text-xs">
            <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
              <h3 className="font-bold text-sm text-[#1C1C1E]">
                Frame.io પ્રિવ્યૂ લિંક સેટ કરો
              </h3>
              <button
                onClick={() => setFrameIoInputModalBooking(null)}
                className="text-[#8E8E93] hover:text-[#1C1C1E] font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-2xs text-[#8E8E93]">
                પ્રોજેક્ટ: <strong>{frameIoInputModalBooking.coupleNames}</strong> (
                {frameIoInputModalBooking.code})
              </p>
              <div>
                <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                  Frame.io Review URL *
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://frame.io/rse/..."
                  value={tempFrameIoLink}
                  onChange={(e) => setTempFrameIoLink(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono"
                />
              </div>

              <div className="p-3 bg-pink-50 border border-pink-200 text-pink-900 rounded-xl text-2xs space-y-1">
                <p className="font-bold">✓ ૭ દિવસનું કરેક્શન ટાઈમર શરૂ થશે:</p>
                <p>આ લિંક ક્લાયન્ટને મળ્યા પછી ૭ દિવસ સુધી રિવિઝન માન્ય રહેશે.</p>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#E5E5EA]">
                <button
                  type="button"
                  onClick={() => setFrameIoInputModalBooking(null)}
                  className="px-3 py-1.5 rounded-xl border border-[#D1D1D6] text-xs"
                >
                  રદ કરો
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (tempFrameIoLink.trim()) {
                      updateFrameIo(frameIoInputModalBooking.id, tempFrameIoLink.trim());
                      setFrameIoInputModalBooking(null);
                    }
                  }}
                  className="px-4 py-1.5 rounded-xl bg-[#6B2E4C] text-white font-bold text-xs"
                >
                  પ્રિવ્યૂ લિંક સેવ કરો
                </button>
                {currentPerms.canViewClientContacts && frameIoInputModalBooking.phone && (() => {
                  const groupUrl = getClientWhatsAppGroupUrl(frameIoInputModalBooking);
                  return (
                    <>
                      {groupUrl ? (
                        <button
                          type="button"
                          onClick={() => {
                            const trimmed = tempFrameIoLink.trim();
                            if (trimmed) {
                              updateFrameIo(frameIoInputModalBooking.id, trimmed);
                            }
                            sendToWhatsAppGroup(
                              groupUrl,
                              getWhatsAppWorkLinkMessage(
                                frameIoInputModalBooking,
                                trimmed || frameIoInputModalBooking.frameIoLink
                              )
                            );
                            setFrameIoInputModalBooking(null);
                          }}
                          className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>સેવ &amp; ગ્રુપમાં મોકલો</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const trimmed = tempFrameIoLink.trim();
                            if (trimmed) {
                              updateFrameIo(frameIoInputModalBooking.id, trimmed);
                            }
                            const url = getWhatsAppUrl(
                              frameIoInputModalBooking.phone,
                              getWhatsAppWorkLinkMessage(
                                frameIoInputModalBooking,
                                trimmed || frameIoInputModalBooking.frameIoLink
                              )
                            );
                            window.open(url, "_blank", "noopener,noreferrer");
                            setFrameIoInputModalBooking(null);
                          }}
                          className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>સેવ &amp; WhatsApp મોકલો</span>
                        </button>
                      )}
                      {frameIoInputModalBooking.email && (
                        <button
                          type="button"
                          onClick={() => {
                            const trimmed = tempFrameIoLink.trim();
                            if (trimmed) {
                              updateFrameIo(frameIoInputModalBooking.id, trimmed);
                            }
                            sendClientWorkLinkEmail(
                              frameIoInputModalBooking,
                              trimmed || frameIoInputModalBooking.frameIoLink
                            );
                            setFrameIoInputModalBooking(null);
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center space-x-1 cursor-pointer"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          <span>Email મોકલો</span>
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 6: STAFF PAY SLIP POPUP */}
      {selectedStaffForSlip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="apple-glass-card w-full max-w-md p-6 rounded-3xl space-y-4 shadow-2xl bg-white text-xs">
            <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
              <h3 className="font-bold text-sm text-[#1C1C1E]">
                RSE STUDIO • EMPLOYEE PAY SLIP
              </h3>
              <button
                onClick={() => setSelectedStaffForSlip(null)}
                className="text-[#8E8E93] hover:text-[#1C1C1E] font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div className="bg-[#F8F7F4] p-3 rounded-2xl border border-[#E5E5EA]">
                <p className="font-bold text-sm text-[#1C1C1E]">{selectedStaffForSlip.name}</p>
                <p className="text-2xs text-[#8E8E93] capitalize">
                  {selectedStaffForSlip.role} • {selectedStaffForSlip.email}
                </p>
              </div>

              {(() => {
                const slip = computeMonthlyPayrollSummary(
                  selectedStaffForSlip,
                  attendance,
                  leaveRequests,
                  holidays,
                  todayIstStr
                );
                return (
                  <div className="divide-y divide-[#E5E5EA] font-mono text-xs">
                    <div className="py-2 flex justify-between">
                      <span className="text-[#8E8E93]">બેઝિક માસિક પગાર ({slip.monthLabel}):</span>
                      <span className="font-bold text-[#1C1C1E]">
                        ₹{slip.baseSalary.toLocaleString("en-IN")}
                      </span>
                    </div>
                    <div className="py-2 flex justify-between">
                      <span className="text-[#8E8E93]">
                        હાજરી ભરેલ દિવસો ({slip.workingDaysInMonth} માંથી):
                      </span>
                      <span className="font-bold text-emerald-800">{slip.presentDays} દિવસ</span>
                    </div>
                    <div className="py-2 flex justify-between">
                      <span className="text-[#8E8E93]">મંજૂર રજા (1 Paid/માસ):</span>
                      <span className="font-semibold text-[#1C1C1E]">
                        {slip.approvedLeaveDays} દિવસ ({slip.unpaidLeaveDays} અવેતન)
                      </span>
                    </div>
                    {slip.deductionAmount > 0 && (
                      <div className="py-2 flex justify-between text-red-700">
                        <span>ગેરહાજરી / કપાત:</span>
                        <span className="font-bold">
                          -₹{slip.deductionAmount.toLocaleString("en-IN")}
                        </span>
                      </div>
                    )}
                    <div className="py-2.5 flex justify-between font-bold text-sm bg-[#F8F7F4] px-2 rounded-xl">
                      <span className="text-[#1C1C1E]">ચુકવવાપાત્ર રકમ (Net):</span>
                      <span className="text-[#6B2E4C]">
                        ₹{slip.netPayable.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div className="flex justify-end space-x-2 pt-2 border-t border-[#E5E5EA]">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl border border-[#D1D1D6] text-xs font-semibold flex items-center space-x-1"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>પ્રિન્ટ</span>
                </button>
                <button
                  onClick={() => setSelectedStaffForSlip(null)}
                  className="px-4 py-1.5 rounded-xl bg-[#6B2E4C] text-white font-bold text-xs"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: WHATSAPP GROUP LINK */}
      {editingClientWhatsApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="apple-glass-card w-full max-w-md p-6 rounded-3xl space-y-4 shadow-2xl bg-white text-xs">
            <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
              <h3 className="font-bold text-sm text-[#1C1C1E]">
                WhatsApp Group Link: {editingClientWhatsApp.studioName}
              </h3>
              <button
                onClick={() => setEditingClientWhatsApp(null)}
                className="text-[#8E8E93] hover:text-[#1C1C1E] font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                  WhatsApp Group Invite Link
                </label>
                <input
                  type="url"
                  placeholder="https://chat.whatsapp.com/..."
                  value={editingClientWhatsApp.url}
                  onChange={(e) =>
                    setEditingClientWhatsApp({
                      ...editingClientWhatsApp,
                      url: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-[#E5E5EA]">
                <button
                  type="button"
                  onClick={() => setEditingClientWhatsApp(null)}
                  className="px-3 py-1.5 rounded-xl border border-[#D1D1D6] text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateClientWhatsAppGroup(
                      editingClientWhatsApp.id,
                      editingClientWhatsApp.url.trim()
                    );
                    setEditingClientWhatsApp(null);
                  }}
                  className="px-4 py-1.5 rounded-xl bg-[#6B2E4C] text-white font-bold text-xs"
                >
                  Save Link
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 8: RESCHEDULE DELAYED PROJECT */}
      {rescheduleModalBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="apple-glass-card w-full max-w-md p-6 rounded-3xl space-y-4 shadow-2xl bg-white text-xs">
            <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3">
              <h3 className="font-bold text-sm text-[#1C1C1E] flex items-center space-x-1.5">
                <RefreshCw className="h-4 w-4 text-[#6B2E4C]" />
                <span>સ્લોટ આગળ ખસેડો (Reschedule Delayed Footage)</span>
              </h3>
              <button
                onClick={() => setRescheduleModalBooking(null)}
                className="text-[#8E8E93] hover:text-[#1C1C1E] font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-2xs text-[#8E8E93]">
                પ્રોજેક્ટ:{" "}
                <strong>
                  {rescheduleModalBooking.coupleNames} ({rescheduleModalBooking.code})
                </strong>
              </p>

              <div>
                <label className="block text-2xs font-bold text-[#8E8E93] uppercase mb-1">
                  આગામી ખાલી સ્લોટ પસંદ કરો *
                </label>
                <input
                  type="date"
                  defaultValue={findNextAvailableSlot(
                    rescheduleModalBooking.slotDate,
                    rescheduleModalBooking.editorDays
                  )}
                  id="newSlotInput"
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D1D6] bg-white text-xs font-mono font-bold text-[#6B2E4C]"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-[#E5E5EA]">
                <button
                  type="button"
                  onClick={() => setRescheduleModalBooking(null)}
                  className="px-3 py-1.5 rounded-xl border border-[#D1D1D6] text-xs"
                >
                  રદ કરો
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const elem = document.getElementById("newSlotInput") as HTMLInputElement;
                    if (elem && elem.value) {
                      rescheduleBooking(
                        rescheduleModalBooking.id,
                        elem.value,
                        "Footage delayed by client"
                      );
                      setRescheduleModalBooking(null);
                    }
                  }}
                  className="px-4 py-1.5 rounded-xl bg-[#6B2E4C] text-white font-bold text-xs"
                >
                  સ્લોટ શિફ્ટ કરો
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 9: CREATE / GENERATE OFFICIAL TAX INVOICE (MyBillBook Format) */}
      {(invoiceModalBooking || showNewInvoiceModal) && (
        <CreateInvoiceModal
          bookings={bookings}
          clients={clients}
          invoices={invoices}
          services={services}
          initialBookingId={invoiceModalBooking?.id}
          onClose={() => {
            setInvoiceModalBooking(null);
            setShowNewInvoiceModal(false);
          }}
          onCreateInvoice={addInvoice}
          onCreated={(saved) => {
            setInvoiceModalBooking(null);
            setShowNewInvoiceModal(false);
            setSelectedInvoiceForView(saved);
          }}
        />
      )}

      {/* MODAL 10: OFFICIAL RED SMILE ENTERTAINMENTS PRINTABLE TAX INVOICE */}
      {selectedInvoiceForView && (
        <TaxInvoiceModal
          invoice={selectedInvoiceForView}
          onClose={() => setSelectedInvoiceForView(null)}
          onMarkPaid={(updated) => {
            updateInvoice(updated);
            setSelectedInvoiceForView(updated);
            if (updated.bookingId && updated.status === "paid") {
              const linked = bookings.find((b) => b.id === updated.bookingId);
              if (linked) {
                const nextStatus: BookingStatus =
                  linked.status === "new_deposit_pending" ? "awaiting_footage" : linked.status;
                updateBooking({
                  ...linked,
                  status: nextStatus,
                  pricing: {
                    ...linked.pricing,
                    advancePaid: true,
                    finalPaid: true,
                  },
                });
              }
            }
          }}
        />
      )}

      {/* MODAL: CLIENT ACCOUNT LEDGER (ખાતાવહી) */}
      {selectedClientForLedger && (
        <ClientLedgerModal
          client={selectedClientForLedger}
          bookings={bookings}
          onClose={() => setSelectedClientForLedger(null)}
          onRecordPayment={(bookingId, amt, payType, mode, note) => {
            recordBookingPayment(bookingId, amt, payType, mode, note);
            setSyncNotice(`✓ ₹${amt.toLocaleString("en-IN")} પેમેન્ટ ખાતાવહીમાં જમા થયું!`);
            setTimeout(() => setSyncNotice(null), 3500);
          }}
          onAddRepeatSlot={openNewBookingForClient}
        />
      )}

      {/* MODAL: NATIVE APPLE CONFIRMATION DIALOG */}
      {confirmDialog && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border border-[#E4E1DA] space-y-4">
            <div className="flex items-start space-x-3">
              <div className="h-10 w-10 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#1C1C1E]">{confirmDialog.title}</h3>
                <p className="text-xs text-[#6E6E73] leading-relaxed">{confirmDialog.message}</p>
              </div>
            </div>
            <div className="flex justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 rounded-xl border border-[#D1D1D6] text-xs font-semibold text-[#1C1C1E] hover:bg-[#FAF9F6] cursor-pointer"
              >
                રદ કરો
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmDialog.onConfirm();
                  setConfirmDialog(null);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer"
              >
                {confirmDialog.confirmLabel || "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STAGE-MOVE INSTANT WHATSAPP + PAYMENT REMINDER SHEET */}
      {pendingStageWhatsApp && currentPerms.canViewClientContacts && (
        <StageMoveWhatsAppModal
          booking={pendingStageWhatsApp.booking}
          previousStatus={pendingStageWhatsApp.previousStatus}
          client={findClientByPhone(pendingStageWhatsApp.booking.phone)}
          canViewPricingAndInvoices={currentPerms.canViewPricingAndInvoices}
          isSendingEmail={sendingEmailId === pendingStageWhatsApp.booking.id}
          onSendWhatsAppDirect={(b, msg, langUsed) => {
            logWhatsAppProgress(b, msg, langUsed);
            setPendingStageWhatsApp(null);
          }}
          onSendWhatsAppGroup={(groupUrl, b, msg, langUsed) => {
            sendToWhatsAppGroup(groupUrl, msg);
            logWhatsAppProgress(b, msg, langUsed);
            setPendingStageWhatsApp(null);
          }}
          onSendEmail={(b) => sendClientWorkLinkEmail(b)}
          onToggleLanguage={(b, nextLang) => {
            const updatedLangBooking = { ...b, clientLanguage: nextLang };
            updateBooking(updatedLangBooking);
            setPendingStageWhatsApp((cur) =>
              cur ? { ...cur, booking: updatedLangBooking } : cur
            );
          }}
          onDismiss={() => setPendingStageWhatsApp(null)}
        />
      )}

      <div className="h-6 safe-bottom" />
    </div>
  );
}
