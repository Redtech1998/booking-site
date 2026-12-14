"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { useApp } from "@/context/AppContext";
import TrackerModal from "@/components/book/TrackerModal";
import BookingConfirmation from "@/components/book/BookingConfirmation";
import {
  FOREIGN_SERVICES,
  INDIAN_SERVICES,
  ServiceDefinition,
  isSameDayEditServiceId,
} from "@/data/servicesData";
import { RegionType, DeliveryMethod, Booking } from "@/types";
import { isLabhPanchamActive } from "@/lib/pricingCalculator";
import {
  detectDialCode,
  normalizeWhatsAppDigits,
  formatPhoneDisplay,
  COUNTRIES,
} from "@/lib/phone";
import {
  Calendar as CalendarIcon,
  Clock,
  Phone,
  Mail,
  User,
  MessageSquare,
  CheckCircle,
  AlertCircle,
  Info,
  Building2,
  Video,
  Send,
  HardDrive,
  Cloud,
  FolderSync,
  UserCheck,
  UserPlus,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Search,
  Sparkles,
  Gift,
  Truck,
  Check,
  Globe,
  MapPin,
  Tag,
  PlusCircle,
  X,
  Layers,
  ArrowRight,
  RefreshCw,
  ShieldCheck,
  Lock,
  Star,
  Copy,
  Map,
  Navigation,
} from "lucide-react";

// Official Google Maps verified place URL for RSE | Post Production House
const RSE_GOOGLE_MAPS_URL = "https://maps.google.com/?cid=17962468400633901627";

export default function BookingPortalPage() {
  const {
    addBookingSynced,
    getSlotAvailability,
    calculateDeliveryDate,
    findClientByPhone,
    findNextAvailableSlot,
    publicActiveEditsCount,
    availabilityLoaded,
    services,
  } = useApp();

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  const formatDisplayDate = (ymd: string): string => {
    if (!ymd || ymd === "-") return "-";
    const parts = ymd.split("-");
    if (parts.length !== 3) return ymd;
    const d = new Date(`${ymd}T00:00:00`);
    if (isNaN(d.getTime())) return ymd;
    return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  };

  const formatLongDateDeterministic = (ymd: string): string => {
    const d = new Date(`${ymd}T00:00:00`);
    if (isNaN(d.getTime())) return ymd;
    return `${WEEKDAYS_LONG[d.getDay()]}, ${d.getDate()} ${LONG_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  };

  // Wizard Steps:
  // Step 1: Select Date (Interactive Visual Calendar First)
  // Step 2: Select Region & Multiple Deliverables (Conditional Reveal)
  // Step 3: Your Details (Auto-detected phone, Country/City)
  // Step 4: Data Delivery & Confirm (Foreign Online options vs Indian HDD/Online)
  const [currentStep, setCurrentStep] = useState<number>(1);
  const wizardRef = useRef<HTMLDivElement>(null);

  // Month navigation for visual calendar (defaults dynamically to current live month)
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const toLocalYmd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  // Form Fields - Selected Date (defaults to dynamic local date for next week)
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const now = new Date();
    const dayOfWeek = now.getDay();
    const daysUntilNextMonday = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
    now.setDate(now.getDate() + daysUntilNextMonday);
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  });

  // Guard to ensure initial slot auto-selection runs strictly ONCE after availability loads
  const initialSlotInitialized = useRef<boolean>(false);

  // Automatically find and select the earliest available live slot once server availability is loaded
  useEffect(() => {
    if (!availabilityLoaded || initialSlotInitialized.current) return;
    try {
      const todayYmd = toLocalYmd(new Date());
      const nextAvail = findNextAvailableSlot(todayYmd, 2);
      if (nextAvail) {
        initialSlotInitialized.current = true;
        setSelectedDate(nextAvail);
        const parts = nextAvail.split("-");
        if (parts.length === 3) {
          setCalendarMonth(new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, 1));
        }
      }
    } catch (_) {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availabilityLoaded]);

  // Auto-scroll and auto-reframe smooth animation to top of wizard on step change
  useEffect(() => {
    if (typeof window !== "undefined") {
      const el = wizardRef.current;
      if (el) {
        const yOffset = -80; // Offset for sticky header
        const y = el.getBoundingClientRect().top + window.pageYOffset + yOffset;
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      }
    }
  }, [currentStep]);

  // 02) Region selection - only reveal services AFTER region is chosen (null by default)
  const [region, setRegion] = useState<RegionType | null>(null);

  // 07) Multiple Service Selection (empty by default until user chooses)
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);

  // Contact & Location Fields (Clean Separation of Studio, Owner, and Event)
  const [studioName, setStudioName] = useState<string>("");
  const [contactPerson, setContactPerson] = useState<string>("");
  const [coupleNames, setCoupleNames] = useState<string>("");
  const [whatsappNumber, setWhatsappNumber] = useState<string>("");
  const [clientEmail, setClientEmail] = useState<string>("");
  const [country, setCountry] = useState<string>("India");
  const [city, setCity] = useState<string>("");

  // Creative & Music Direction
  const [songOption, setSongOption] = useState<"whatsapp" | "rse_choice" | "link">("whatsapp");
  const [songLink, setSongLink] = useState<string>("");

  // 06) Auto-detected Client Info & WhatsApp Group Link
  const [customerType, setCustomerType] = useState<"new" | "existing">("new");
  const [savedWhatsAppGroupUrl, setSavedWhatsAppGroupUrl] = useState<string | null>(null);
  const [autoDetectNotice, setAutoDetectNotice] = useState<string | null>(null);

  // 05) Data Delivery (Foreign gets only Online options!)
  const [dataDeliveryMethod, setDataDeliveryMethod] = useState<DeliveryMethod>("online");
  const [foreignOnlineOption, setForeignOnlineOption] = useState<"client_link" | "request_rse_link">(
    "client_link"
  );
  // Physical Drive: Advance booking (ship closer to slot date) vs Dispatched today
  const [hddTiming, setHddTiming] = useState<"future" | "ready">("future");
  const [hddMethod, setHddMethod] = useState<"courier" | "porter_local">("courier");
  const [porterDriverPhone, setPorterDriverPhone] = useState<string>("");
  const [unavailablePrompt, setUnavailablePrompt] = useState<{ date: string; reason: string } | null>(
    null
  );

  const [courierName, setCourierName] = useState<string>("");
  const [docketNumber, setDocketNumber] = useState<string>("");
  const [dispatchDate, setDispatchDate] = useState<string>("");
  const [onlineDriveLink, setOnlineDriveLink] = useState<string>("");
  const [projectNotes, setProjectNotes] = useState<string>("");
  const [cameraProfile, setCameraProfile] = useState<string>("Sony S-Log3 / S-Gamut3.Cine");

  // Google Map Toggle & Address Copy State (Collapsed by default for compact Step 4)
  const [showAddressMap, setShowAddressMap] = useState<boolean>(false);
  const [copiedAddress, setCopiedAddress] = useState<boolean>(false);

  const handleCopyAddress = () => {
    try {
      navigator.clipboard.writeText(
        "RSE Post Production House, 7th Floor, Radhe Infinity, 726, Raksha Shakti Cir, nr. Swaminarayan Dham, Urjanagar, Randesan, Gandhinagar, Gujarat 382421 (Contact: +91 93135 53726 / +91 88663 23567)"
      );
      setCopiedAddress(true);
      setTimeout(() => setCopiedAddress(false), 2500);
    } catch (_) {}
  };

  // Submission Status
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);
  const [emailWarning, setEmailWarning] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Private Tracker Modal & Returning Studio Profile
  const [showTrackerModal, setShowTrackerModal] = useState<boolean>(false);
  const [honeypotWebsite, setHoneypotWebsite] = useState<string>("");
  const [savedStudioProfile, setSavedStudioProfile] = useState<{
    studioName: string;
    contactPerson: string;
    whatsappNumber: string;
    clientEmail: string;
    country: string;
    city: string;
    region: RegionType;
    cameraProfile?: string;
  } | null>(null);

  // Restore draft, studio profile, & last confirmed booking on mount
  useEffect(() => {
    try {
      const profileRaw = localStorage.getItem("rse_studio_profile_v1");
      if (profileRaw) {
        setSavedStudioProfile(JSON.parse(profileRaw));
      }

      const savedConfirmed = sessionStorage.getItem("rse_confirmed_booking");
      if (savedConfirmed) {
        setConfirmedBooking(JSON.parse(savedConfirmed));
      }

      const savedDraft = sessionStorage.getItem("rse_booking_draft");
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (parsed.studioName) setStudioName(parsed.studioName);
        if (parsed.contactPerson) setContactPerson(parsed.contactPerson);
        if (parsed.coupleNames) setCoupleNames(parsed.coupleNames);
        if (parsed.whatsappNumber) setWhatsappNumber(parsed.whatsappNumber);
        if (parsed.clientEmail) setClientEmail(parsed.clientEmail);
        if (parsed.city) setCity(parsed.city);
      }
    } catch (_) {}
  }, []);

  // Auto-save draft on input change (clear when all empty)
  useEffect(() => {
    try {
      if (studioName || contactPerson || coupleNames || whatsappNumber || clientEmail || city) {
        sessionStorage.setItem(
          "rse_booking_draft",
          JSON.stringify({
            studioName,
            contactPerson,
            coupleNames,
            whatsappNumber,
            clientEmail,
            city,
          })
        );
      } else {
        sessionStorage.removeItem("rse_booking_draft");
      }
    } catch (_) {}
  }, [studioName, contactPerson, coupleNames, whatsappNumber, clientEmail, city]);

  // Services according to selected region (dynamically synced from Studio OS catalog)
  const availableServices = region
    ? services.filter((s) => s.region === region)
    : [];

  // Selected services list
  const selectedServicesList = availableServices.filter((s) =>
    selectedServiceIds.includes(s.id)
  );
  const primaryService = selectedServicesList[0] || null;
  const hasSdeSelected = selectedServicesList.some((s) => isSameDayEditServiceId(s.id));
  const selectedSlotStatus = selectedDate ? getSlotAvailability(selectedDate) : null;
  const sdeDateConflict = Boolean(
    hasSdeSelected && selectedSlotStatus && selectedSlotStatus.occupiedCount > 0
  );

  const findNextZeroBookingDate = (fromYmd: string): string => {
    const cursor = new Date(`${fromYmd}T00:00:00`);
    for (let i = 1; i <= 45; i++) {
      cursor.setDate(cursor.getDate() + 1);
      const ymd = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`;
      const st = getSlotAvailability(ymd);
      if (st.isAvailable && st.occupiedCount === 0) return ymd;
    }
    return fromYmd;
  };

  // Combined Editor Days (capacity blocked for studio editors):
  // Sum of editor capacity days required across all selected deliverables
  const totalCombinedEditorDays =
    selectedServicesList.length > 0
      ? selectedServicesList.reduce((sum, s) => sum + (s.editorDays || 1), 0)
      : 4;

  // Combined Promised Turnaround to Client:
  // Direct sum of turnaround days for all selected deliverables
  // (e.g. Wedding Highlight (4d) + Traditional Film (5d) = 4 + 5 = 9 working days)
  const totalCombinedClientDays =
    selectedServicesList.length > 0
      ? selectedServicesList.reduce((sum, s) => sum + (s.clientDays ?? 4), 0)
      : 0;

  // Multi-day working-capacity check across all required editorDays
  const multiDayConflictDate = (() => {
    if (!selectedDate || selectedServicesList.length === 0 || hasSdeSelected) return null;
    const neededDays = Math.max(1, Math.ceil(totalCombinedEditorDays));
    const cursor = new Date(`${selectedDate}T00:00:00`);
    let checked = 0;
    let guard = 0;
    while (checked < neededDays && guard < 30) {
      guard += 1;
      if (cursor.getDay() !== 0) {
        const ymd = toLocalYmd(cursor);
        const st = getSlotAvailability(ymd);
        if (!st.isAvailable) {
          return { date: ymd, reason: st.reason || "Capacity Full" };
        }
        checked += 1;
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return null;
  })();

  const findNextMultiDayWindow = (fromYmd: string, neededDays: number): string => {
    const cursor = new Date(`${fromYmd}T00:00:00`);
    for (let i = 1; i <= 45; i++) {
      cursor.setDate(cursor.getDate() + 1);
      if (cursor.getDay() === 0) continue;
      const startYmd = toLocalYmd(cursor);
      const inner = new Date(`${startYmd}T00:00:00`);
      let ok = true;
      let checked = 0;
      let guard = 0;
      while (checked < neededDays && guard < 30) {
        guard += 1;
        if (inner.getDay() !== 0) {
          const st = getSlotAvailability(toLocalYmd(inner));
          if (!st.isAvailable) {
            ok = false;
            break;
          }
          checked += 1;
        }
        inner.setDate(inner.getDate() + 1);
      }
      if (ok) return startYmd;
    }
    return fromYmd;
  };

  // Delivery date calculation passing the accurate combined days
  const promisedDeliveryDate = primaryService
    ? calculateDeliveryDate(
        primaryService.id,
        selectedDate,
        dataDeliveryMethod,
        totalCombinedClientDays
      )
    : "-";

  // 07) Toggle service in multi-select list
  const toggleServiceSelection = (srvId: string) => {
    setSelectedServiceIds((prev) => {
      if (prev.includes(srvId)) {
        return prev.filter((id) => id !== srvId);
      } else {
        return [...prev, srvId];
      }
    });
  };

  // 06) Real-time Auto-Detection when WhatsApp Phone changes
  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value;
    setWhatsappNumber(rawVal);

    if (rawVal.replace(/\D/g, "").length >= 8) {
      const existing = findClientByPhone(rawVal);
      if (existing) {
        setCustomerType("existing");
        if (!studioName) setStudioName(existing.studioName);
        if (!contactPerson) setContactPerson(existing.contactPerson);
        if (!clientEmail) setClientEmail(existing.email);
        if (existing.country) setCountry(existing.country);
        if (existing.city) setCity(existing.city);
        if (existing.whatsappGroupUrl) setSavedWhatsAppGroupUrl(existing.whatsappGroupUrl);
        setAutoDetectNotice(
          `✓ Welcome back, ${existing.studioName}! Verified existing studio partner.`
        );
      } else {
        setCustomerType("new");
        setAutoDetectNotice(null);
        setSavedWhatsAppGroupUrl(null);
      }
    } else {
      setCustomerType("new");
      setAutoDetectNotice(null);
      setSavedWhatsAppGroupUrl(null);
    }
  };

  // Auto-detected dial code & country info for smart WhatsApp handling
  const dialInfo = detectDialCode(country, region || undefined, city);

  // 04) Country Change Handler (sets default phone codes & adjusts existing)
  const handleCountryChange = (cName: string) => {
    setCountry(cName);
    if (whatsappNumber.trim()) {
      setWhatsappNumber(formatPhoneDisplay(whatsappNumber, cName, region || undefined, city));
    }
  };

  // Format phone cleanly when user finishes typing
  const handlePhoneBlur = () => {
    if (!whatsappNumber.trim()) return;
    const formatted = formatPhoneDisplay(whatsappNumber, country, region || undefined, city);
    if (formatted) {
      setWhatsappNumber(formatted);
    }
  };

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitError(null);
    setEmailWarning(null);

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const rawDigits = whatsappNumber.replace(/\D/g, "");

    if (
      !studioName.trim() ||
      !contactPerson.trim() ||
      !coupleNames.trim() ||
      !city.trim() ||
      rawDigits.length < 7 ||
      !emailRegex.test(clientEmail.trim())
    ) {
      setSubmitError(
        "Please fill all required Studio, Contact Person, Couple/Project, City, valid WhatsApp Phone, and Email fields."
      );
      return;
    }

    if (
      region !== "foreign" &&
      dataDeliveryMethod === "courier" &&
      hddTiming === "ready" &&
      hddMethod === "courier" &&
      (!courierName.trim() || !docketNumber.trim() || !dispatchDate.trim())
    ) {
      setSubmitError("Please enter Courier Partner, Docket/AWB number, and Dispatch Date.");
      return;
    }

    setIsSubmitting(true);
    try {
      const normalizedPhone = formatPhoneDisplay(
        whatsappNumber,
        country,
        region || undefined,
        city
      );
      const cleanDigits = normalizeWhatsAppDigits(
        whatsappNumber,
        country,
        region || undefined,
        city
      );

      const packageNames = selectedServicesList.map((s) => s.name);
      const combinedPackageTitle = packageNames.join(" + ");

      const savedBooking = await addBookingSynced({
        source: "website",
        region: region || "indian",
        customerType,
        coupleNames: coupleNames.trim(),
        studioOrClient: studioName.trim(),
        contactPerson: contactPerson.trim(),
        phone: normalizedPhone || whatsappNumber.trim(),
        email: clientEmail.trim(),
        country,
        city: city.trim(),
        whatsappGroupUrl: savedWhatsAppGroupUrl || undefined,
        eventDate: selectedDate,
        slotDate: selectedDate,
        deliveryDate: promisedDeliveryDate,
        serviceId: primaryService ? primaryService.id : "custom_package",
        packageType: combinedPackageTitle || "Custom Editing Package",
        serviceIds: selectedServiceIds,
        packagesList: packageNames,
        editorDays: totalCombinedEditorDays,
        clientDays: totalCombinedClientDays,
        deliveryMethod: dataDeliveryMethod,
        ...({ website_url: honeypotWebsite } as any),
        courierName:
          dataDeliveryMethod === "courier"
            ? hddTiming === "future"
              ? hddMethod === "porter_local"
                ? "Porter / Local Hand Delivery (Advance Booking)"
                : "Courier Delivery (Advance Booking - Will ship before slot)"
              : hddMethod === "porter_local"
              ? `Porter / Local Drop: ${porterDriverPhone || "Scheduled"}`
              : courierName.trim()
            : undefined,
        docketNumber:
          dataDeliveryMethod === "courier"
            ? hddTiming === "future"
              ? "Will share on WhatsApp before cut-off"
              : docketNumber.trim()
            : undefined,
        dispatchDate:
          dataDeliveryMethod === "courier"
            ? hddTiming === "future"
              ? undefined
              : dispatchDate || toLocalYmd(new Date())
            : undefined,
        onlineDriveLink:
          foreignOnlineOption === "request_rse_link"
            ? "RSE Dedicated Cloud Upload Link Requested"
            : onlineDriveLink.trim() || undefined,
        rseDriveRequested: foreignOnlineOption === "request_rse_link",
        rawLink:
          dataDeliveryMethod === "online"
            ? foreignOnlineOption === "request_rse_link"
              ? "RSE High-Speed Upload Link Requested"
              : onlineDriveLink.trim() || "https://drive.google.com/sample"
            : hddTiming === "future"
            ? `Physical HDD (Advance Booking - ${hddMethod === "porter_local" ? "Porter Drop" : "Courier"})`
            : hddMethod === "porter_local"
            ? `Porter / Local Hand Delivery (${porterDriverPhone || "Ahmedabad"})`
            : `Courier: ${courierName.trim()} #${docketNumber.trim()}`,
        cameraProfile: cameraProfile || undefined,
        songPreference:
          songOption === "rse_choice"
            ? "RSE Director's Choice (Narrative cinematic music)"
            : songOption === "link"
            ? `Custom Song Link: ${songLink}`
            : "Share songs via WhatsApp Studio Group",
        notes: projectNotes,
        ndaAccepted: true,
        ndaAcceptedAt: new Date().toISOString(),
        pricing: {
          totalAmount: 0,
          advanceAmount: 0,
          finalAmount: 0,
          advancePaid: false,
          finalPaid: false,
          currency: region === "foreign" ? "USD" : "INR",
        },
        status: "new_deposit_pending",
      });

      setConfirmedBooking(savedBooking);
      try {
        sessionStorage.setItem("rse_confirmed_booking", JSON.stringify(savedBooking));
        sessionStorage.removeItem("rse_booking_draft");
        const profilePayload = {
          studioName: studioName.trim(),
          contactPerson: contactPerson.trim(),
          whatsappNumber: normalizedPhone || whatsappNumber.trim(),
          clientEmail: clientEmail.trim(),
          country,
          city: city.trim(),
          region: (region || "indian") as RegionType,
          cameraProfile,
        };
        localStorage.setItem("rse_studio_profile_v1", JSON.stringify(profilePayload));
        setSavedStudioProfile(profilePayload);
      } catch (_) {}

      // Call Zoho Confirmation API with authoritative server bookingCode
      try {
        const emailRes = await fetch("/api/send-confirmation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bookingCode: savedBooking.code,
            clientEmail: savedBooking.email,
            clientName: savedBooking.coupleNames,
            studioName: savedBooking.studioOrClient,
            contactPerson: savedBooking.contactPerson,
            phone: savedBooking.phone,
            city: savedBooking.city,
            country: savedBooking.country,
            slotDate: savedBooking.slotDate,
            deliveryDate: savedBooking.deliveryDate,
            clientDays: totalCombinedClientDays,
            packageName: savedBooking.packageType,
            region: savedBooking.region,
            deliveryMethod: savedBooking.deliveryMethod,
            courierName: savedBooking.courierName,
            docketNumber: savedBooking.docketNumber,
            rawLink: savedBooking.rawLink,
            cameraProfile: savedBooking.cameraProfile,
            songPreference: savedBooking.songPreference,
            notes: savedBooking.notes,
            ndaAccepted: savedBooking.ndaAccepted,
          }),
        });
        if (!emailRes.ok) {
          setEmailWarning(
            `Your slot (${savedBooking.code}) is locked, but confirmation email could not be sent automatically. Please screenshot this screen or connect on WhatsApp.`
          );
        }
      } catch (_) {
        setEmailWarning(
          `Your slot (${savedBooking.code}) is locked, but confirmation email could not be sent automatically. Please screenshot this screen or connect on WhatsApp.`
        );
      }
    } catch (err: any) {
      setSubmitError(err?.message || "Failed to submit booking. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // 08) Book Another Slot for Same Studio (Full clean reset)
  const handleBookAnotherSlot = () => {
    setConfirmedBooking(null);
    setEmailWarning(null);
    setSubmitError(null);
    setUnavailablePrompt(null);
    try {
      sessionStorage.removeItem("rse_confirmed_booking");
    } catch (_) {}
    setCurrentStep(1);
    setSelectedServiceIds([]);
    setCoupleNames("");
    setProjectNotes("");
    setOnlineDriveLink("");
    setCourierName("");
    setDocketNumber("");
    setDispatchDate("");
    setPorterDriverPhone("");
    setSongOption("whatsapp");
    setSongLink("");
    setCustomerType("existing");
    const nextAvail = findNextAvailableSlot(toLocalYmd(new Date()), 2);
    if (nextAvail) setSelectedDate(nextAvail);
  };

  // Calendar Math
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  const firstDayIndex = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const currentNow = new Date();
  const currentYear = currentNow.getFullYear();
  const currentMonth = currentNow.getMonth();
  const isPastMonth = year < currentYear || (year === currentYear && month <= currentMonth);

  const prevMonth = () => {
    if (isPastMonth) return;
    initialSlotInitialized.current = true;
    setCalendarMonth(new Date(year, month - 1, 1));
  };
  const nextMonth = () => {
    initialSlotInitialized.current = true;
    setCalendarMonth(new Date(year, month + 1, 1));
  };

  return (
    <div className="min-h-screen bg-white text-[#2a2a2a] font-['Open_Sans',sans-serif]">
      {/* ── 01) LIVE PRODUCTION QUEUE & STATUS TICKER ── */}
      <div className="bg-[#0f0f10] text-[#f5e6cc] text-[11px] py-2 px-4 border-b border-[#6b2e4c]/50">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-1.5 text-center sm:text-left">
          <div className="flex items-center space-x-2 whitespace-nowrap">
            <span className="flex h-2 w-2 relative shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
            </span>
            <span className="font-semibold tracking-wide">
              {publicActiveEditsCount > 0
                ? `Live Queue: ${publicActiveEditsCount} Project(s) in Post-Production`
                : "Live Studio Status: Open for Bookings • 3 Dedicated Edit Suites"}
            </span>
          </div>
          <div className="flex items-center space-x-3 text-[11px] text-[#f5e6cc]/80 whitespace-nowrap">
            <span className="hidden md:inline">• Premiere Pro &amp; FCP X</span>
            <span className="hidden sm:inline">• 4K Color &amp; Audio Mastering</span>
            <span>• 100% On-Time Delivery</span>
          </div>
        </div>
      </div>

      {/* ── 01.5) FESTIVE LABH PANCHAM MUHURAT OFFER BANNER (Client-mounted) ── */}
      {mounted && isLabhPanchamActive() && (
        <Link
          href="/labh-pancham"
          className="block bg-gradient-to-r from-[#6b2e4c] via-[#9e3a64] to-[#6b2e4c] text-[#f5e6cc] py-2 px-4 text-xs font-semibold hover:brightness-110 transition shadow-sm border-b border-amber-400/40 group"
        >
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-1.5 text-center sm:text-left">
            <div className="flex items-center space-x-2">
              <span className="font-bold text-amber-200">
                Shubh Labh Pancham Muhurat Offer &apos;26:
              </span>
              <span className="text-white">
                Flat 15% Off on Indian Wedding Projects • Lock your slot for ₹1,000!
              </span>
            </div>
            <div className="inline-flex items-center space-x-1 font-bold bg-amber-400 text-[#6b2e4c] px-3 py-1 rounded-full text-[11px] group-hover:scale-105 transition-transform shadow-xs">
              <span>View Muhurat Offer</span>
              <span>→</span>
            </div>
          </div>
        </Link>
      )}

      {/* ── Official Header ── */}
      <header className="border-b border-[#e5e5e5] bg-white sticky top-0 z-40 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between">
          <Link href="/" className="flex items-center space-x-2.5 text-decoration-none group">
            <Image
              src="/rse-logo.png"
              alt="RSE | Post Production House"
              width={40}
              height={40}
              className="h-10 w-10 rounded-full object-contain shadow-sm border border-[#6b2e4c]/20 group-hover:scale-105 transition-transform"
            />
            <span className="font-['Montserrat',sans-serif] text-sm sm:text-base font-bold text-[#6b2e4c] tracking-wide">
              | Post Production House
            </span>
          </Link>

          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={() => setShowTrackerModal(true)}
              className="inline-flex items-center space-x-1.5 text-xs font-semibold px-3 py-2 rounded-lg border border-[#e5e5e5] bg-[#f8f8f8] hover:bg-[#f0f0f0] text-[#2a2a2a] transition-all"
            >
              <Search className="h-3.5 w-3.5 text-[#6b2e4c]" />
              <span>Track Project Status</span>
            </button>

            <a
              href="https://rsegnr.in"
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-[#6b2e4c] hover:underline hidden md:inline-flex items-center space-x-1"
            >
              <span>Watch Our Work</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </header>

      {/* ── Dark Cinema Suite Hero Band ── */}
      <section className="relative bg-[#0f0f10] text-white overflow-hidden border-b border-[#6b2e4c]/30">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(107,46,76,0.38),transparent_65%)]"
        />
        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-10 sm:pt-10 sm:pb-12 space-y-6">
          <div className="text-center space-y-3">
            <span className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-[#6b2e4c]/30 border border-[#a83d5b]/40 text-[#f5e6cc] text-[11px] font-semibold tracking-wider uppercase">
              <span>B2B Post-Production Suite</span>
              <span aria-hidden="true">•</span>
              <span>Gandhinagar &amp; Worldwide</span>
            </span>
            <h1 className="font-['Montserrat',sans-serif] text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
              Book Your{" "}
              <span className="bg-gradient-to-r from-[#f5e6cc] via-[#e9b8c8] to-[#f5e6cc] bg-clip-text text-transparent">
                Editing Slot
              </span>
            </h1>
            <p className="text-neutral-300 text-xs sm:text-sm max-w-xl mx-auto leading-relaxed">
              Reserve dedicated edit &amp; 4K color suites for your wedding films, highlights, and multicam cuts in 4 simple steps.
            </p>
          </div>

          {/* 🔒 Trust & Quality Badges (Dark Cinema Edition) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-3xl mx-auto">
            <div className="bg-white/[0.04] backdrop-blur-sm border border-white/10 rounded-xl p-3.5 flex items-center space-x-3 hover:border-[#f5e6cc]/30 transition-all">
              <div className="h-9 w-9 rounded-lg bg-[#6b2e4c]/50 text-[#f5e6cc] flex items-center justify-center shrink-0 border border-[#a83d5b]/40">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-bold text-xs text-white">100% NDA Protected</h2>
                <p className="text-[11px] text-neutral-300">Zero client footage leakage guarantee</p>
              </div>
            </div>

            <div className="bg-white/[0.04] backdrop-blur-sm border border-white/10 rounded-xl p-3.5 flex items-center space-x-3 hover:border-emerald-400/30 transition-all">
              <div className="h-9 w-9 rounded-lg bg-emerald-500/15 text-emerald-300 flex items-center justify-center shrink-0 border border-emerald-400/30">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-bold text-xs text-white">Guaranteed Schedule</h2>
                <p className="text-[11px] text-neutral-300">Locked delivery timeline with zero delays</p>
              </div>
            </div>

            <div className="bg-white/[0.04] backdrop-blur-sm border border-white/10 rounded-xl p-3.5 flex items-center space-x-3 hover:border-[#e9b8c8]/30 transition-all">
              <div className="h-9 w-9 rounded-lg bg-[#a83d5b]/30 text-[#f5e6cc] flex items-center justify-center shrink-0 border border-[#a83d5b]/40">
                <Cloud className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-bold text-xs text-white">Direct Cloud Ingest</h2>
                <p className="text-[11px] text-neutral-300">High-speed dedicated Google Drive upload</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Main Booking Section ── */}
      <main className="bg-[#faf8f5] py-6 sm:py-8 px-3 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto space-y-6 sm:space-y-8 pb-24 sm:pb-10">

        {/* 4 Step Progress Pills */}
        <div className="w-full max-w-xl mx-auto pt-1">
          {/* Mobile Current Step Tag */}
          <div className="sm:hidden flex items-center justify-between px-2 mb-2">
            <span className="text-[11px] font-bold text-[#6b2e4c] uppercase tracking-wider">
              Step {currentStep} of 4:
            </span>
            <span className="text-xs font-bold text-[#0f0f10]">
              {currentStep === 1 && "Select Preferred Date"}
              {currentStep === 2 && "Choose Deliverables"}
              {currentStep === 3 && "Studio & Couple Details"}
              {currentStep === 4 && "Data Delivery & Confirmation"}
            </span>
          </div>

          <div className="flex items-center justify-between sm:justify-center gap-1.5 sm:gap-3 overflow-x-auto no-scrollbar py-1 px-1">
            {[
              { s: 1, label: "Select Date" },
              { s: 2, label: "Deliverables" },
              { s: 3, label: "Studio Details" },
              { s: 4, label: "Delivery & Submit" },
            ].map((item) => (
              <button
                key={item.s}
                type="button"
                disabled={item.s > currentStep}
                onClick={() => item.s < currentStep && setCurrentStep(item.s)}
                className={`flex items-center space-x-1.5 sm:space-x-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs font-medium transition-all shrink-0 ${
                  currentStep === item.s
                    ? "bg-[#6b2e4c] text-white shadow-md font-semibold ring-2 ring-[#6b2e4c]/30"
                    : currentStep > item.s
                    ? "bg-[#22c55e] text-white cursor-pointer hover:bg-[#16a34a]"
                    : "bg-[#f5f5f5] text-[#888] cursor-not-allowed opacity-75"
                }`}
              >
                <span
                  className={`flex h-4 w-4 sm:h-5 sm:w-5 items-center justify-center rounded-full text-[9px] sm:text-[10px] font-bold ${
                    currentStep === item.s
                      ? "bg-white/20 text-white"
                      : currentStep > item.s
                      ? "bg-white/20 text-white"
                      : "bg-[#e5e5e5] text-[#666]"
                  }`}
                >
                  {currentStep > item.s ? "✓" : item.s}
                </span>
                <span className="hidden xs:inline">{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* CONFIRMATION SCREEN */}
        {confirmedBooking ? (
          <div className="bg-white border border-[#e5e5e5] rounded-[1.5rem] shadow-xl p-8 sm:p-12 text-center space-y-6 max-w-3xl mx-auto">
            <div className="flex justify-center items-center">
              <img
                src="/rse-logo.png"
                alt="RSE Logo"
                className="h-16 w-16 rounded-full object-contain shadow-md border-2 border-[#6b2e4c]/20"
              />
            </div>

            <div className="space-y-1">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#166534] px-3 py-1 rounded-full bg-[#22c55e1a]">
                SLOT RESERVED SUCCESSFULLY
              </span>
              <h2 className="font-['Montserrat',sans-serif] text-2xl sm:text-3xl font-extrabold text-[#0f0f10] mt-2">
                Booking Request Confirmed!
              </h2>
              <p className="text-xs text-[#4a4a4a]">
                Booking Reference:{" "}
                <span className="font-mono font-bold text-[#6b2e4c] text-base">
                  {confirmedBooking.code}
                </span>
              </p>
            </div>

            <div className="bg-[#f8f8f8] border border-[#e5e5e5] rounded-xl p-5 text-left text-xs space-y-3">
              <div className="grid grid-cols-2 gap-4 pb-3 border-b border-[#e5e5e5]">
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#666] block">Studio</span>
                  <span className="font-bold text-[#0f0f10] text-sm">
                    {confirmedBooking.studioOrClient}
                  </span>
                  <span className="text-[11px] text-[#666]">
                    {confirmedBooking.city ? `${confirmedBooking.city}, ` : ""}
                    {confirmedBooking.country || ""}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#666] block">Contact</span>
                  <span className="font-bold text-[#0f0f10] text-sm">
                    {confirmedBooking.coupleNames}
                  </span>
                  <span className="text-[11px] text-[#666] font-mono block">
                    {confirmedBooking.phone}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#666] block">
                    Deliverables ({confirmedBooking.packagesList?.length || 1})
                  </span>
                  <span className="font-semibold text-[#0f0f10] block">
                    {confirmedBooking.packageType}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#666] block">Slot Date</span>
                  <span className="font-mono font-bold text-[#6b2e4c]">{confirmedBooking.slotDate}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#666] block">Delivery Due</span>
                  <span className="font-mono font-bold text-[#166534]">{confirmedBooking.deliveryDate}</span>
                </div>
              </div>
            </div>

            {/* Payment Terms & NDA Acknowledgment */}
            <div className="bg-[#f5e6cc]/30 border border-[#f5e6cc] rounded-xl p-4 text-left text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#6b2e4c]">Payment & Production Terms</span>
                <span className="badge bg-[#22c55e1a] text-[#166534] border border-[#22c55e4d] font-bold text-2xs">
                  {confirmedBooking.region === "foreign" ? "🔒 100% NDA Protected" : "📄 Official Quotation"}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-[#4a4a4a]">
                <div className="bg-white p-2.5 rounded-lg border border-[#e5e5e5]">
                  <span className="text-[#666] block">Stage 1: Advance Deposit</span>
                  <strong className="text-[#6b2e4c] font-bold">50% to reserve slot & start Premiere / FCP X ingest</strong>
                </div>
                <div className="bg-white p-2.5 rounded-lg border border-[#e5e5e5]">
                  <span className="text-[#666] block">Stage 2: Final Balance</span>
                  <strong className="text-[#0f0f10] font-bold">50% upon Frame.io sign-off & master delivery</strong>
                </div>
              </div>
              <p className="text-[10px] text-[#666]">
                📩 Confirmation with project specs has been dispatched via Zoho Mail to{" "}
                <span className="font-mono font-bold text-[#0f0f10]">{confirmedBooking.email}</span>.
              </p>
            </div>

            {/* Courier / Porter Ingest Address Card on Confirmation Screen */}
            {confirmedBooking.deliveryMethod === "courier" && (
              <div className="bg-[#f5e6cc]/40 border border-[#f5e6cc] rounded-xl p-4 text-left text-xs space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center space-x-1.5 font-bold text-[#6b2e4c]">
                    <MapPin className="h-4 w-4 text-[#a83d5b]" />
                    <span>Courier / Porter Dispatch Address:</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyAddress}
                    className="inline-flex items-center space-x-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-[#e5e5e5] text-[#4a4a4a] hover:border-[#6b2e4c] hover:text-[#6b2e4c] transition-all self-start sm:self-auto"
                  >
                    {copiedAddress ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        <span className="text-emerald-700">Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy Address for Porter / Courier</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="text-[11px] text-[#222] leading-relaxed">
                  <strong className="text-xs text-[#6b2e4c] block">RSE Post Production House</strong>
                  <p className="font-semibold text-[#111] m-0">7th Floor, Radhe Infinity, 726, Raksha Shakti Cir,</p>
                  <p className="text-[#333] m-0">nr. Swaminarayan Dham, Urjanagar, Randesan, Gandhinagar, Gujarat – 382421</p>
                  <p className="text-[#666] pt-1 m-0">Receiving Contact: <strong>+91 93135 53726</strong> / <strong>+91 88663 23567</strong></p>
                </div>
              </div>
            )}

            {/* 06) WhatsApp Group & 08) Book Another Slot Buttons */}
            <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
              {confirmedBooking.whatsappGroupUrl ? (
                <a
                  href={confirmedBooking.whatsappGroupUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center space-x-2 px-6 py-3 rounded-xl bg-[#22c55e] hover:bg-[#16a34a] text-white font-semibold text-xs shadow-md transition-all"
                >
                  <Phone className="h-4 w-4" />
                  <span>Open Your Studio WhatsApp Group</span>
                </a>
              ) : (
                <a
                  href={`https://wa.me/919313553726?text=${encodeURIComponent(
                    `Hello RSE Team, I have booked an editing slot! Booking Code: ${confirmedBooking.code} (${confirmedBooking.studioOrClient} - ${confirmedBooking.coupleNames}). Deliverables: ${confirmedBooking.packageType}.`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center space-x-2 px-6 py-3 rounded-xl bg-[#6b2e4c] hover:bg-[#a83d5b] text-[#f5e6cc] font-semibold text-xs shadow-md shadow-[#6b2e4c4d] transition-all"
                >
                  <Phone className="h-4 w-4" />
                  <span>Connect with Team on WhatsApp</span>
                </a>
              )}

              {confirmedBooking.deliveryMethod === "courier" && (
                <a
                  href={RSE_GOOGLE_MAPS_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center space-x-2 px-6 py-3 rounded-xl border-2 border-[#e5e5e5] bg-white hover:border-[#6b2e4c] text-[#0f0f10] font-semibold text-xs shadow-sm transition-all"
                >
                  <MapPin className="h-4 w-4 text-[#6b2e4c]" />
                  <span>Google Maps Location (For Driver / Porter)</span>
                </a>
              )}

              {/* 08) Book Another Slot Button */}
              <button
                type="button"
                onClick={handleBookAnotherSlot}
                className="inline-flex items-center justify-center space-x-2 px-6 py-3 rounded-xl border-2 border-[#6b2e4c] text-[#6b2e4c] hover:bg-[#6b2e4c] hover:text-[#f5e6cc] font-semibold text-xs transition-all"
              >
                <PlusCircle className="h-4 w-4" />
                <span>Book Another Slot</span>
              </button>
            </div>
          </div>
        ) : (
          /* FORM CONTAINER */
          <div
            ref={wizardRef}
            className="bg-white border border-[#e5e5e5] rounded-[1.5rem] shadow-[0_4px_24px_rgba(0,0,0,0.08)] p-4 sm:p-10 max-w-4xl mx-auto space-y-6"
          >
            {submitError && (
              <div className="bg-[#ef44441a] border border-[#ef44444d] text-[#991b1b] p-3 rounded-xl text-xs flex items-center space-x-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            {/* ── STEP 1: VISUAL CALENDAR FIRST ── */}
            {currentStep === 1 && (
              <div className="animate-step-fade space-y-6">
                <div>
                  <h3 className="font-['Montserrat',sans-serif] text-lg sm:text-xl font-bold text-[#6b2e4c] flex items-center space-x-2 pb-2 border-b-2 border-[#e5e5e5]">
                    <CalendarIcon className="h-5 w-5 sm:h-6 sm:w-6 text-[#a83d5b]" />
                    <span>Select Your Preferred Date</span>
                  </h3>
                  <p className="text-xs text-[#4a4a4a] mt-1">
                    Check our studio live availability and choose an active editing slot
                  </p>
                </div>

                {/* Visual Month Calendar */}
                <div className="border border-[#e5e5e5] rounded-2xl p-3 sm:p-6 bg-white space-y-4">
                  {/* Month Switcher Header with Jump to Today */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <span className="font-['Montserrat',sans-serif] text-base sm:text-lg font-bold text-[#0f0f10]">
                        {monthNames[month]} {year}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          initialSlotInitialized.current = true;
                          const now = new Date();
                          setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                        }}
                        className="px-2 py-0.5 text-[10px] font-bold uppercase rounded border border-[#6b2e4c]/20 bg-[#f5e6cc]/50 text-[#6b2e4c] hover:bg-[#f5e6cc] transition-all cursor-pointer"
                        title="Jump to current month"
                      >
                        Today
                      </button>
                    </div>

                    <div className="flex items-center space-x-1 border border-[#e5e5e5] rounded-lg p-0.5">
                      <button
                        type="button"
                        onClick={prevMonth}
                        disabled={isPastMonth}
                        aria-label={isPastMonth ? "Cannot navigate to past months" : "Previous Month"}
                        className={`p-2 rounded transition-all ${
                          isPastMonth ? "opacity-30 cursor-not-allowed text-[#525252]" : "hover:bg-[#f5f5f5] text-[#4a4a4a] cursor-pointer"
                        }`}
                        title={isPastMonth ? "Cannot navigate to past months" : "Previous Month"}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={nextMonth}
                        aria-label="Next Month"
                        className="p-2 rounded hover:bg-[#f5f5f5] text-[#4a4a4a] cursor-pointer transition-all"
                        title="Next Month"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Days Header */}
                  <div className="grid grid-cols-7 gap-1 text-center font-bold text-[10px] sm:text-[11px] uppercase text-[#666] py-1 border-b border-[#e5e5e5]">
                    <span className="text-[#ef4444]">Sun</span>
                    <span>Mon</span>
                    <span>Tue</span>
                    <span>Wed</span>
                    <span>Thu</span>
                    <span>Fri</span>
                    <span>Sat</span>
                  </div>

                  {/* Days Grid */}
                  <div className="grid grid-cols-7 gap-1 sm:gap-2">
                    {Array.from({ length: firstDayIndex }).map((_, i) => (
                      <div key={`offset-${i}`} className="h-14 sm:h-20 rounded-lg sm:rounded-xl bg-transparent" />
                    ))}

                    {Array.from({ length: daysInMonth }).map((_, i) => {
                      const dayNumber = i + 1;
                      const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(
                        dayNumber
                      ).padStart(2, "0")}`;
                      const dayOfWeek = new Date(year, month, dayNumber).getDay();
                      const isSelected = selectedDate === dateStr;

                      const now = new Date();
                      const todayYmd = mounted
                        ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
                        : "";
                      const isToday = mounted && dateStr === todayYmd;
                      const isPast = mounted && dateStr < todayYmd;

                      const avail = getSlotAvailability(dateStr);
                      const isSunday = dayOfWeek === 0;
                      const remainingSlots = Math.max(0, avail.maxSlots - avail.occupiedCount);
                      const isLastSlot = avail.isAvailable && remainingSlots === 1;
                      const unavailableLabel = isSunday
                        ? "Closed"
                        : avail.reason?.includes("Current Week")
                        ? "This Week"
                        : avail.reason?.includes("Holiday")
                        ? "Holiday"
                        : avail.reason?.includes("Same Day Edit")
                        ? "SDE Booked"
                        : "Booked";

                      return (
                        <button
                          key={dateStr}
                          type="button"
                          onClick={() => {
                            initialSlotInitialized.current = true;
                            if (isPast) {
                              setUnavailablePrompt({
                                date: dateStr,
                                reason: "Past date (cannot select historical dates)",
                              });
                              return;
                            }
                            if (avail.isAvailable) {
                              setSelectedDate(dateStr);
                              setUnavailablePrompt(null);
                            } else {
                              setUnavailablePrompt({
                                date: dateStr,
                                reason: avail.reason || (isSunday ? "Sunday (Studio Closed)" : "Capacity Full"),
                              });
                            }
                          }}
                          className={`h-14 sm:h-20 p-1 sm:p-2 rounded-lg sm:rounded-xl border text-left transition-all flex flex-col justify-between ${
                            isSelected
                              ? "border-[#6b2e4c] bg-[#6b2e4c] text-white shadow-md ring-2 ring-[#6b2e4c]"
                              : isPast
                              ? "border-[#f0f0f0] bg-[#fafafa] text-[#bbb] opacity-45 cursor-not-allowed"
                              : !avail.isAvailable
                              ? "border-[#e5e5e5] bg-[#f8f8f8] text-[#999] opacity-75 hover:opacity-100 hover:border-amber-400 cursor-pointer"
                              : "border-[#e5e5e5] bg-white hover:border-[#a83d5b] hover:bg-[#6b2e4c08] text-[#0f0f10] active:scale-[0.98]"
                          } ${isToday && !isSelected ? "ring-2 ring-amber-500/50 border-amber-500" : ""}`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="text-xs sm:text-sm font-bold">{dayNumber}</span>
                            {isToday && (
                              <span
                                className={`text-[8px] font-extrabold uppercase px-1 py-0.5 rounded ${
                                  isSelected ? "bg-white/25 text-white" : "bg-amber-100 text-amber-900 border border-amber-300"
                                }`}
                              >
                                Today
                              </span>
                            )}
                            {isSunday && !isToday && (
                              <span
                                className={`text-[8px] sm:text-[9px] font-bold px-1 rounded ${
                                  isSelected ? "bg-white/20 text-white" : "bg-[#e5e5e5] text-[#666]"
                                }`}
                              >
                                Off
                              </span>
                            )}
                          </div>

                          <div className="text-[10px] truncate w-full">
                            {isSelected ? (
                              <span className="font-bold text-white flex items-center justify-center sm:justify-start space-x-0.5 text-[9px] sm:text-[10px]">
                                <Check className="h-2.5 w-2.5 shrink-0" />
                                <span className="hidden sm:inline">Selected ({remainingSlots}/{avail.maxSlots})</span>
                                <span className="sm:hidden">{remainingSlots}/{avail.maxSlots}</span>
                              </span>
                            ) : isPast ? (
                              <span className="text-[8px] sm:text-[9px] text-[#525252] text-center sm:text-left block">
                                Past
                              </span>
                            ) : !avail.isAvailable ? (
                              <span className="text-[8px] sm:text-[9px] text-[#525252] font-medium text-center sm:text-left truncate block">
                                {unavailableLabel}
                              </span>
                            ) : (
                              <span
                                className={`text-[8px] sm:text-[9px] font-semibold flex items-center justify-center sm:justify-start space-x-1 ${
                                  isLastSlot ? "text-amber-800" : "text-[#166534]"
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                    isLastSlot ? "bg-amber-600" : "bg-[#166534]"
                                  }`}
                                ></span>
                                <span className="hidden sm:inline">
                                  {isLastSlot
                                    ? "1 Left!"
                                    : `${remainingSlots}/${avail.maxSlots} Left`}
                                </span>
                                <span className="sm:hidden">
                                  {isLastSlot ? "1 Left" : `${remainingSlots}/${avail.maxSlots}`}
                                </span>
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Calendar Legend */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#e5e5e5] text-[11px] sm:text-xs text-[#4a4a4a]">
                    <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                      <div className="flex items-center space-x-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#22c55e] inline-block"></span>
                        <span>Available</span>
                      </div>
                      <div className="flex items-center space-x-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#ef4444] inline-block"></span>
                        <span>Booked</span>
                      </div>
                      <div className="flex items-center space-x-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#94a3b8] inline-block"></span>
                        <span>Sunday</span>
                      </div>
                      <div className="flex items-center space-x-1.5">
                        <span className="h-2 w-2 rounded-full border border-amber-500 bg-amber-100 inline-block"></span>
                        <span>Today</span>
                      </div>
                    </div>
                  </div>

                  {/* When clicking an unavailable date: contextual alert */}
                  {unavailablePrompt && (
                    {...(() => {
                      const nextAvail = findNextAvailableSlot(
                        unavailablePrompt.date,
                        4
                      );
                      return (
                        <div className="bg-amber-50 border border-amber-200 text-amber-950 p-3.5 rounded-xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-fadeIn mt-2">
                          <div className="flex items-start sm:items-center space-x-2">
                            <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
                            <div>
                              <span className="font-bold text-amber-900 block sm:inline">
                                {unavailablePrompt.date} is unavailable ({unavailablePrompt.reason}).
                              </span>
                              <span className="text-[11px] text-amber-800 sm:ml-1">
                                Next available open slot is <strong>{nextAvail}</strong>.
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              initialSlotInitialized.current = true;
                              setSelectedDate(nextAvail);
                              setUnavailablePrompt(null);
                              const parts = nextAvail.split("-");
                              if (parts.length === 3) {
                                setCalendarMonth(new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, 1));
                              }
                            }}
                            className="px-3.5 py-1.5 rounded-xl bg-[#6b2e4c] hover:bg-[#a83d5b] text-[#f5e6cc] font-bold text-2xs transition-all shadow-sm shrink-0 self-start sm:self-auto"
                          >
                            Select {nextAvail} →
                          </button>
                        </div>
                      );
                    })()}
                  )}
                </div>

                {/* Selected Date Box */}
                {selectedDate && (
                  <div
                    className={`${
                      getSlotAvailability(selectedDate).isAvailable
                        ? "bg-[#22c55e1a] border-[#22c55e4d] text-[#166534]"
                        : "bg-amber-50 border-amber-300 text-amber-900"
                    } border rounded-xl p-4 flex items-center space-x-3 text-xs`}
                  >
                    {getSlotAvailability(selectedDate).isAvailable ? (
                      <CheckCircle className="h-5 w-5 shrink-0 text-[#166534]" />
                    ) : (
                      <AlertCircle className="h-5 w-5 shrink-0 text-amber-700" />
                    )}
                    <div>
                      <span className="block text-[11px] uppercase font-bold">
                        Selected Production Date:
                      </span>
                      <strong className="text-sm font-['Montserrat',sans-serif]">
                        {formatLongDateDeterministic(selectedDate)}
                      </strong>
                      {getSlotAvailability(selectedDate).isAvailable ? (
                        <p className="text-[11px] font-semibold text-[#166534] mt-0.5">
                          {(() => {
                            const st = getSlotAvailability(selectedDate);
                            const rem = Math.max(0, st.maxSlots - st.occupiedCount);
                            return rem === 1
                              ? `1 of ${st.maxSlots} Studio Slots Available — Last Slot!`
                              : `${rem} of ${st.maxSlots} Studio Slots Available`;
                          })()}
                        </p>
                      ) : (
                        <p className="text-[11px] font-medium text-amber-800 mt-0.5">
                          ⚠️ {getSlotAvailability(selectedDate).reason}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="pt-2 hidden sm:flex justify-end">
                  <button
                    type="button"
                    disabled={!selectedDate || !getSlotAvailability(selectedDate).isAvailable}
                    onClick={() => setCurrentStep(2)}
                    className="px-6 py-2.5 rounded-xl bg-[#6b2e4c] hover:bg-[#a83d5b] text-[#f5e6cc] font-semibold text-xs shadow-md shadow-[#6b2e4c4d] transition-all flex items-center space-x-2 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <span>Lock Preferred Date & Continue →</span>
                  </button>
                </div>
              </div>
            )}

            {/* ── STEP 2: REGION & MULTIPLE DELIVERABLES (02 & 07) ── */}
            {currentStep === 2 && (
              <div className="animate-step-fade space-y-6">
                <div>
                  <h3 className="font-['Montserrat',sans-serif] text-xl font-bold text-[#6b2e4c] flex items-center space-x-2 pb-2 border-b-2 border-[#e5e5e5]">
                    <Video className="h-6 w-6 text-[#a83d5b]" />
                    <span>Select Client Region & Deliverables</span>
                  </h3>
                  <p className="text-xs text-[#4a4a4a] mt-1">
                    First choose your location, then select one or multiple editing deliverables.
                  </p>
                </div>

                {/* 02) First Select Region */}
                <div className="space-y-3">
                  <label className="text-xs font-bold text-[#6b2e4c] block">
                    1. Select Studio Region:
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setRegion("indian");
                        setSelectedServiceIds([]);
                        setCountry("India");
                        setDataDeliveryMethod("online");
                      }}
                      className={`p-4 rounded-2xl border-2 text-left transition-all ${
                        region === "indian"
                          ? "border-[#6b2e4c] bg-[#6b2e4c14] font-bold ring-2 ring-[#6b2e4c] shadow-sm"
                          : "border-[#e5e5e5] bg-white hover:border-[#a83d5b] hover:bg-[#6b2e4c08] text-[#4a4a4a]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#f5e6cc] text-[#6b2e4c]">
                          India
                        </span>
                        <div
                          className={`h-5 w-5 rounded-full border flex items-center justify-center ${
                            region === "indian"
                              ? "bg-[#6b2e4c] border-[#6b2e4c] text-white"
                              : "border-[#ccc] bg-white"
                          }`}
                        >
                          {region === "indian" && <Check className="h-3 w-3" />}
                        </div>
                      </div>
                      <p className="text-sm font-bold text-[#6b2e4c] mt-2">Indian Studio Partner</p>
                      <p className="text-xs text-[#525252] font-normal mt-0.5">
                        Highlights, short films, multicam traditional, reels &amp; fast HDD/Drive sync
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRegion("foreign");
                        setSelectedServiceIds([]);
                        setCountry("United States");
                        setDataDeliveryMethod("online");
                      }}
                      className={`p-4 rounded-2xl border-2 text-left transition-all ${
                        region === "foreign"
                          ? "border-[#6b2e4c] bg-[#6b2e4c14] font-bold ring-2 ring-[#6b2e4c] shadow-sm"
                          : "border-[#e5e5e5] bg-white hover:border-[#a83d5b] hover:bg-[#6b2e4c08] text-[#4a4a4a]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#6b2e4c]/10 text-[#6b2e4c]">
                          Global
                        </span>
                        <div
                          className={`h-5 w-5 rounded-full border flex items-center justify-center ${
                            region === "foreign"
                              ? "bg-[#6b2e4c] border-[#6b2e4c] text-white"
                              : "border-[#ccc] bg-white"
                          }`}
                        >
                          {region === "foreign" && <Check className="h-3 w-3" />}
                        </div>
                      </div>
                      <p className="text-sm font-bold text-[#6b2e4c] mt-2">International Client</p>
                      <p className="text-xs text-[#525252] font-normal mt-0.5">
                        Free 5-min sample demo, documentary films, NDA protection &amp; cloud upload
                      </p>
                    </button>
                  </div>
                </div>

                {/* If No Region Selected Yet, Show Visual Guidance Placeholder */}
                {!region && (
                  <div className="bg-[#f8f8f8] border-2 border-dashed border-[#e5e5e5] rounded-2xl p-8 text-center space-y-2 animate-fadeIn">
                    <div className="h-10 w-10 rounded-full bg-[#f5e6cc] text-[#6b2e4c] flex items-center justify-center mx-auto shadow-sm">
                      <Layers className="h-5 w-5" />
                    </div>
                    <h4 className="text-sm font-bold text-[#6b2e4c]">
                      Please Select Your Studio Region Above to View Packages
                    </h4>
                    <p className="text-xs text-[#666] max-w-md mx-auto">
                      Select either <strong>Indian Studio Partner</strong> or <strong>International Client</strong> above to display our tailored editing deliverables, turnaround schedules, and pricing.
                    </p>
                  </div>
                )}

                {/* 07) Deliverables Revealed ONLY after Region is Selected */}
                {region && (
                  <div className="space-y-3 pt-2 border-t border-[#e5e5e5] animate-fadeIn">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-['Montserrat',sans-serif] text-sm font-bold text-[#6b2e4c]">
                          2. Select Editing Deliverables
                        </h4>
                        <p className="text-[11px] text-[#666]">
                          Select one or more deliverables • Combined turnaround calculates automatically
                        </p>
                      </div>
                      <span className="text-xs text-[#166534] font-semibold bg-[#22c55e1a] px-3 py-1 rounded-full border border-[#22c55e4d]">
                        {selectedServiceIds.length} Selected
                      </span>
                    </div>

                    {/* 1-Tap Popular Studio Combos */}
                    <div className="bg-[#faf8f5] border border-[#e5e5e5] rounded-xl p-3 space-y-2">
                      <span className="text-[11px] font-bold text-[#6b2e4c] uppercase tracking-wider block">
                        Popular Studio Combos (1-Tap Select):
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {(region === "indian"
                          ? [
                              {
                                label: "Highlight + Teaser",
                                ids: ["in_wedding_highlight", "in_wedding_teaser"],
                              },
                              {
                                label: "Full Indian Wedding Suite",
                                ids: ["in_wedding_highlight", "in_wedding_teaser", "in_trad_multi_cam"],
                              },
                              {
                                label: "Highlight + Reel",
                                ids: ["in_wedding_highlight", "in_wedding_reel"],
                              },
                            ]
                          : [
                              {
                                label: "Wedding Highlight + Doc Film",
                                ids: ["f_wedding_highlight", "f_wedding_doc_film"],
                              },
                              {
                                label: "Doc Highlight + Full Film",
                                ids: ["f_wedding_doc_highlight", "f_wedding_full_film"],
                              },
                            ]
                        ).map((combo) => {
                          const isComboActive =
                            combo.ids.length === selectedServiceIds.length &&
                            combo.ids.every((id) => selectedServiceIds.includes(id));
                          return (
                            <button
                              key={combo.label}
                              type="button"
                              onClick={() => setSelectedServiceIds(combo.ids)}
                              className={`text-[11px] font-semibold px-3 py-1.5 rounded-lg border transition-all cursor-pointer ${
                                isComboActive
                                  ? "bg-[#6b2e4c] text-[#f5e6cc] border-[#6b2e4c] shadow-sm"
                                  : "bg-white text-[#2a2a2a] border-[#e5e5e5] hover:border-[#a83d5b] hover:text-[#6b2e4c]"
                              }`}
                            >
                              {combo.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {availableServices.map((srv) => {
                        const isSelected = selectedServiceIds.includes(srv.id);
                        return (
                          <button
                            key={srv.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => toggleServiceSelection(srv.id)}
                            className={`border-2 rounded-2xl p-4 text-left cursor-pointer transition-all duration-200 flex flex-col justify-between relative transform active:scale-[0.99] hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-[#6b2e4c] outline-none ${
                              isSelected
                                ? "border-[#6b2e4c] bg-[#6b2e4c]/5 shadow-[0_4px_20px_-2px_rgba(107,46,76,0.12)] ring-1 ring-[#6b2e4c]"
                                : "border-[#e5e5e5] bg-white hover:border-[#a83d5b] hover:shadow-md"
                            }`}
                          >
                            <div className="space-y-1 w-full">
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-['Montserrat',sans-serif] font-bold text-xs sm:text-sm text-[#6b2e4c]">
                                  {srv.name}
                                </span>
                                <div
                                  className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                                    isSelected
                                      ? "bg-[#6b2e4c] border-[#6b2e4c] text-white"
                                      : "border-[#ccc] bg-white"
                                  }`}
                                >
                                  {isSelected && <Check size={10} />}
                                </div>
                              </div>

                              {srv.isFreeDemo && (
                                <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#f5e6cc] text-[#6b2e4c] border border-[#6b2e4c]/20">
                                  <Gift className="h-2.5 w-2.5 inline mr-1" />
                                  100% FREE SAMPLE
                                </span>
                              )}
                              <p className="text-[11px] text-[#525252] mt-1">
                                {srv.description}
                              </p>
                            </div>

                            <div className="flex items-center justify-between text-xs text-[#4a4a4a] pt-3 mt-2 border-t border-[#e5e5e5] w-full">
                              <span className="font-bold text-[#6b2e4c] text-[11px] truncate max-w-[170px]" title={srv.pricingNote}>
                                {srv.isFreeDemo
                                  ? "100% Free Sample"
                                  : srv.pricingNote || (srv.region === "indian" && srv.basePriceINR ? `₹${srv.basePriceINR.toLocaleString("en-IN")}` : "Custom Quote")}
                              </span>
                              <span className="font-bold text-[#0f0f10] bg-[#f8f8f8] px-2 py-0.5 rounded-lg border border-[#e5e5e5] text-[11px] shrink-0">
                                {srv.clientDays} Days
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Visual Production Timeline Bar & Deliverables Summary */}
                    <div className="bg-[#f8f8f8] border border-[#e5e5e5] rounded-xl p-4 space-y-3 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <span className="font-bold text-[#6b2e4c]">
                          Selected Deliverables ({selectedServicesList.length}) • {totalCombinedClientDays} Working Days
                        </span>
                        <span className="text-[#166534] font-bold font-mono">
                          Promised Delivery Due: {formatDisplayDate(promisedDeliveryDate)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                        <div className="bg-white border border-[#e5e5e5] rounded-lg px-3 py-2">
                          <span className="text-[10px] uppercase font-bold text-[#666] block">
                            1. Slot &amp; Ingest Cut-off
                          </span>
                          <span className="font-semibold text-[#0f0f10] text-[11px]">
                            {formatDisplayDate(selectedDate)} (12:00 PM)
                          </span>
                        </div>
                        <div className="bg-white border border-[#6b2e4c]/30 rounded-lg px-3 py-2">
                          <span className="text-[10px] uppercase font-bold text-[#6b2e4c] block">
                            2. Edit &amp; 4K Color
                          </span>
                          <span className="font-semibold text-[#0f0f10] text-[11px]">
                            {totalCombinedClientDays} Working Days Suite Lock
                          </span>
                        </div>
                        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                          <span className="text-[10px] uppercase font-bold text-[#166534] block">
                            3. Master Delivery
                          </span>
                          <span className="font-bold text-[#166534] text-[11px] font-mono">
                            {formatDisplayDate(promisedDeliveryDate)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {selectedServicesList.map((s) => (
                          <span
                            key={s.id}
                            className="inline-flex items-center space-x-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-[#e5e5e5] text-[#2a2a2a]"
                          >
                            <span>{s.name}</span>
                            <span className="text-[#525252] text-[10px]">({s.clientDays}d)</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                    {/* Multi-Day Production Capacity Check */}
                    {multiDayConflictDate && (
                      <div className="bg-amber-50 border border-amber-300 text-amber-950 rounded-xl p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <strong>Multi-Day Suite Capacity Notice:</strong>{" "}
                          <span>
                            Your selected deliverables require {totalCombinedEditorDays} consecutive working days, but{" "}
                            <strong>{formatDisplayDate(multiDayConflictDate.date)}</strong> ({multiDayConflictDate.reason}).
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const nextWin = findNextMultiDayWindow(selectedDate, totalCombinedEditorDays);
                            setSelectedDate(nextWin);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#6b2e4c] hover:bg-[#a83d5b] text-[#f5e6cc] font-bold text-[11px] shrink-0 cursor-pointer"
                        >
                          Jump to Next Open Window
                        </button>
                      </div>
                    )}

                    {/* Same Day Edit Exclusive Day Check */}
                    {sdeDateConflict && (
                      <div className="bg-[#ef44441a] border border-[#ef44444d] text-[#991b1b] rounded-xl p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <strong>Same Day Edit Exclusivity Conflict:</strong>{" "}
                          <span>
                            {formatDisplayDate(selectedDate)} already has another booking. Same Day Edit requires an exclusive 100% open studio day.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const nextOpen = findNextZeroBookingDate(selectedDate);
                            setSelectedDate(nextOpen);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#991b1b] text-white font-bold text-[11px] shrink-0 cursor-pointer"
                        >
                          Switch to Next Open Day
                        </button>
                      </div>
                    )}

                <div className="pt-2 hidden sm:flex justify-between">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="btn-ghost text-xs text-[#4a4a4a] hover:text-[#0f0f10]"
                  >
                    ← Back to Date
                  </button>
                  <button
                    type="button"
                    disabled={!region || selectedServiceIds.length === 0 || sdeDateConflict || Boolean(multiDayConflictDate)}
                    onClick={() => setCurrentStep(3)}
                    className="px-6 py-2.5 rounded-xl bg-[#6b2e4c] hover:bg-[#a83d5b] text-[#f5e6cc] font-semibold text-xs shadow-md shadow-[#6b2e4c4d] transition-all flex items-center space-x-2 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <span>Continue to Studio Details →</span>
                  </button>
                </div>
                {(!region || selectedServiceIds.length === 0) && (
                  <p className="text-[11px] text-[#a83d5b] text-right font-medium">
                    {!region
                      ? "* Please select your region to continue"
                      : "* Please select at least 1 editing deliverable to continue"}
                  </p>
                )}
              </div>
            )}

            {/* ── STEP 3: YOUR DETAILS (04 & 06) ── */}
            {currentStep === 3 && (
              <div className="animate-step-fade space-y-6">
                <div>
                  <h3 className="font-['Montserrat',sans-serif] text-xl font-bold text-[#6b2e4c] flex items-center space-x-2 pb-2 border-b-2 border-[#e5e5e5]">
                    <User className="h-6 w-6 text-[#a83d5b]" />
                    <span>Studio & Contact Information</span>
                  </h3>
                  <p className="text-xs text-[#4a4a4a] mt-1">
                    Enter your contact and location details for project delivery and WhatsApp updates
                  </p>
                </div>

                {/* Returning Studio 1-Click Auto-Fill (Device-Local Only) */}
                {savedStudioProfile && (
                  <div className="bg-[#f5e6cc]/40 border border-[#6b2e4c]/25 rounded-xl p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-[#0f0f10]">
                      <span className="font-bold text-[#6b2e4c]">
                        Welcome back, {savedStudioProfile.studioName}!
                      </span>{" "}
                      <span className="text-[#4a4a4a]">
                        Auto-fill your saved studio contact &amp; WhatsApp details?
                      </span>
                    </div>
                    <div className="flex items-center space-x-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setStudioName(savedStudioProfile.studioName);
                          setContactPerson(savedStudioProfile.contactPerson);
                          setCity(savedStudioProfile.city);
                          setCountry(savedStudioProfile.country || (region === "foreign" ? "United States" : "India"));
                          setWhatsappNumber(savedStudioProfile.whatsappNumber);
                          setClientEmail(savedStudioProfile.clientEmail);
                          setAutoDetectNotice(`Auto-filled saved details for ${savedStudioProfile.studioName}.`);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#6b2e4c] hover:bg-[#a83d5b] text-[#f5e6cc] font-bold text-[11px] cursor-pointer"
                      >
                        Auto-Fill Studio Details
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            localStorage.removeItem("rse_studio_profile_v1");
                          } catch {}
                          setSavedStudioProfile(null);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-[#e5e5e5] bg-white text-[#525252] hover:text-[#0f0f10] text-[11px] font-semibold cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}

                {/* 06) Auto-Detection Message if existing */}
                {autoDetectNotice && (
                  <div className="bg-[#22c55e1a] border border-[#22c55e4d] text-[#166534] rounded-xl p-3 text-xs flex items-center space-x-2">
                    <CheckCircle size={16} className="shrink-0" />
                    <span className="font-semibold">{autoDetectNotice}</span>
                  </div>
                )}

                {/* 04) Dynamic Country / City for Foreign vs Indian */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {region === "foreign" ? (
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-[#6b2e4c] flex items-center space-x-1.5">
                        <Globe size={16} />
                        <span>Country *</span>
                      </label>
                      <select
                        value={country}
                        onChange={(e) => handleCountryChange(e.target.value)}
                        className="w-full border-2 border-[#e5e5e5] focus:border-[#a83d5b] rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-[#0f0f10] bg-white outline-none"
                      >
                        <option value="United States">United States (+1)</option>
                        <option value="United Kingdom">United Kingdom (+44)</option>
                        <option value="Canada">Canada (+1)</option>
                        <option value="Australia">Australia (+61)</option>
                        <option value="United Arab Emirates">United Arab Emirates / Dubai (+971)</option>
                        <option value="Germany">Germany (+49)</option>
                        <option value="France">France (+33)</option>
                        <option value="Other">Other Country</option>
                      </select>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <label htmlFor="country-indian" className="text-xs font-bold text-[#6b2e4c] flex items-center space-x-1.5">
                        <MapPin size={16} />
                        <span>Country *</span>
                      </label>
                      <input
                        id="country-indian"
                        type="text"
                        value={country === "India" ? "India" : country}
                        disabled
                        className="w-full border-2 border-[#e5e5e5] rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-[#525252] bg-slate-50"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <label htmlFor="city-input" className="text-xs font-bold text-[#6b2e4c] flex items-center space-x-1.5">
                      <MapPin size={16} />
                      <span>City &amp; State *</span>
                    </label>
                    <input
                      id="city-input"
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder={
                        region === "foreign" ? "e.g. London / New York / Toronto" : "e.g. Ahmedabad / Mumbai / Surat"
                      }
                      className="w-full border-2 border-[#e5e5e5] focus:border-[#a83d5b] focus-visible:ring-2 focus-visible:ring-[#6b2e4c]/30 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-[#0f0f10] outline-none"
                    />
                  </div>
                </div>

                {/* Studio, Owner & Event / Couple Name (Clean 3-Field Separation) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <label htmlFor="studio-name-input" className="text-xs font-bold text-[#6b2e4c] flex items-center space-x-1.5">
                      <Building2 size={16} />
                      <span>Studio / Brand Name *</span>
                    </label>
                    <input
                      id="studio-name-input"
                      type="text"
                      required
                      value={studioName}
                      onChange={(e) => setStudioName(e.target.value)}
                      placeholder="e.g. Lumina Films"
                      className="w-full border-2 border-[#e5e5e5] focus:border-[#a83d5b] focus-visible:ring-2 focus-visible:ring-[#6b2e4c]/30 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-[#0f0f10] outline-none"
                    />
                    <span className="text-[10px] text-[#525252]">Official Studio or Production House Name</span>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="contact-person-input" className="text-xs font-bold text-[#6b2e4c] flex items-center space-x-1.5">
                      <User size={16} />
                      <span>Contact Person Name *</span>
                    </label>
                    <input
                      id="contact-person-input"
                      type="text"
                      required
                      value={contactPerson}
                      onChange={(e) => setContactPerson(e.target.value)}
                      placeholder="e.g. Amit Patel"
                      className="w-full border-2 border-[#e5e5e5] focus:border-[#a83d5b] focus-visible:ring-2 focus-visible:ring-[#6b2e4c]/30 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-[#0f0f10] outline-none"
                    />
                    <span className="text-[10px] text-[#525252]">Primary Contact Person or Director</span>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="couple-names-input" className="text-xs font-bold text-[#6b2e4c] flex items-center space-x-1.5">
                      <Sparkles size={16} />
                      <span>Project / Couple Name *</span>
                    </label>
                    <input
                      id="couple-names-input"
                      type="text"
                      required
                      value={coupleNames}
                      onChange={(e) => setCoupleNames(e.target.value)}
                      placeholder="e.g. Aarav & Diya Wedding"
                      className="w-full border-2 border-[#e5e5e5] focus:border-[#a83d5b] focus-visible:ring-2 focus-visible:ring-[#6b2e4c]/30 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-[#0f0f10] outline-none"
                    />
                    <span className="text-[10px] text-[#525252]">Wedding Couple or Event Project Title</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label htmlFor="whatsapp-number-input" className="text-xs font-bold text-[#6b2e4c] flex items-center space-x-1.5">
                        <Phone size={16} />
                        <span>WhatsApp Number *</span>
                      </label>
                      <span className="text-[11px] font-semibold text-[#6b2e4c] bg-[#f5e6cc]/80 px-2 py-0.5 rounded-md flex items-center space-x-1">
                        <span>{dialInfo.flag}</span>
                        <span>+{dialInfo.dialCode} ({dialInfo.countryName})</span>
                      </span>
                    </div>
                    <input
                      id="whatsapp-number-input"
                      type="tel"
                      required
                      value={whatsappNumber}
                      onChange={handlePhoneChange}
                      onBlur={handlePhoneBlur}
                      placeholder={
                        COUNTRIES[(country || "").toLowerCase()]?.placeholder ||
                        `+${dialInfo.dialCode} 98250 11999`
                      }
                      className="w-full border-2 border-[#e5e5e5] focus:border-[#a83d5b] focus-visible:ring-2 focus-visible:ring-[#6b2e4c]/30 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-[#0f0f10] font-mono outline-none"
                    />
                    <span className="text-[11px] text-[#525252] block">
                      {whatsappNumber.trim() && !whatsappNumber.trim().startsWith("+") ? (
                        <span className="text-[#166534] font-medium">
                          ✓ Auto country code: will connect as{" "}
                          <strong className="font-mono">
                            {formatPhoneDisplay(whatsappNumber, country, region || undefined, city)}
                          </strong>{" "}
                          on WhatsApp
                        </span>
                      ) : (
                        "We will contact you directly on WhatsApp for daily edit updates & preview links"
                      )}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="client-email-input" className="text-xs font-bold text-[#6b2e4c] flex items-center space-x-1.5">
                      <Mail size={16} />
                      <span>Email Address (Confirmation) *</span>
                    </label>
                    <input
                      id="client-email-input"
                      type="email"
                      required
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder="client@studio.com"
                      className="w-full border-2 border-[#e5e5e5] focus:border-[#a83d5b] focus-visible:ring-2 focus-visible:ring-[#6b2e4c]/30 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-[#0f0f10] outline-none"
                    />
                  </div>
                </div>

                <div className="pt-2 hidden sm:flex justify-between">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(2)}
                    className="btn-ghost text-xs text-[#4a4a4a] hover:text-[#0f0f10]"
                  >
                    ← Back to Deliverables
                  </button>
                  <button
                    type="button"
                    disabled={
                      !studioName.trim() ||
                      !contactPerson.trim() ||
                      !coupleNames.trim() ||
                      !city.trim() ||
                      whatsappNumber.replace(/\D/g, "").length < 7 ||
                      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail.trim())
                    }
                    onClick={() => setCurrentStep(4)}
                    className="px-6 py-2.5 rounded-xl bg-[#6b2e4c] hover:bg-[#a83d5b] text-[#f5e6cc] font-semibold text-xs shadow-md shadow-[#6b2e4c4d] transition-all flex items-center space-x-2 disabled:opacity-50"
                  >
                    <span>Proceed to Data Delivery →</span>
                  </button>
                </div>
              </div>
            )}

            {/* ── STEP 4: DATA DELIVERY & SUBMIT (05) ── */}
            {currentStep === 4 && (
              <form onSubmit={handleSubmit} className="animate-step-fade space-y-6">
                <div>
                  <h3 className="font-['Montserrat',sans-serif] text-xl font-bold text-[#6b2e4c] flex items-center space-x-2 pb-2 border-b-2 border-[#e5e5e5]">
                    <Send className="h-6 w-6 text-[#a83d5b]" />
                    <span>Data Delivery & Final Confirmation</span>
                  </h3>
                  <p className="text-xs text-[#4a4a4a] mt-1">
                    {region === "foreign"
                      ? "High-speed secure cloud transfer for International Clients"
                      : "How will you send the project data?"}
                  </p>
                </div>

                {/* 05) Foreign gets ONLY Online Options (Paste Link vs Request RSE Link) */}
                {region === "foreign" ? (
                  <div className="space-y-3">
                    <label className="text-xs font-bold text-[#6b2e4c] flex items-center space-x-1.5">
                      <Cloud size={16} />
                      <span>Select Cloud Transfer Method (International Data) *</span>
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        aria-pressed={foreignOnlineOption === "client_link"}
                        onClick={() => setForeignOnlineOption("client_link")}
                        className={`border-2 rounded-2xl p-4 text-left cursor-pointer transition-all focus-visible:ring-2 focus-visible:ring-[#6b2e4c] outline-none ${
                          foreignOnlineOption === "client_link"
                            ? "border-[#6b2e4c] bg-[#6b2e4c14] ring-1 ring-[#6b2e4c]"
                            : "border-[#e5e5e5] bg-white hover:border-[#a83d5b]"
                        }`}
                      >
                        <div className="flex items-center space-x-3">
                          <Cloud size={24} className="text-[#6b2e4c]" />
                          <div>
                            <div className="font-bold text-xs text-[#6b2e4c]">
                              I have a Cloud Link
                            </div>
                            <div className="text-[11px] text-[#525252]">
                              Paste your Google Drive, Dropbox, WeTransfer link
                            </div>
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        aria-pressed={foreignOnlineOption === "request_rse_link"}
                        onClick={() => setForeignOnlineOption("request_rse_link")}
                        className={`border-2 rounded-2xl p-4 text-left cursor-pointer transition-all focus-visible:ring-2 focus-visible:ring-[#6b2e4c] outline-none ${
                          foreignOnlineOption === "request_rse_link"
                            ? "border-[#6b2e4c] bg-[#6b2e4c14] ring-1 ring-[#6b2e4c]"
                            : "border-[#e5e5e5] bg-white hover:border-[#a83d5b]"
                        }`}
                      >
                        <div className="flex items-center space-x-3">
                          <FolderSync size={24} className="text-[#6b2e4c]" />
                          <div>
                            <div className="font-bold text-xs text-[#6b2e4c]">
                              Request RSE Studio Drive Link
                            </div>
                            <div className="text-[11px] text-[#525252]">
                              We will send you a dedicated high-speed upload link
                            </div>
                          </div>
                        </div>
                      </button>
                    </div>

                    {foreignOnlineOption === "client_link" ? (
                      <div className="bg-[#f8f8f8] border border-[#e5e5e5] rounded-xl p-4 space-y-2 text-xs">
                        <label className="text-[11px] font-bold text-[#6b2e4c] block">
                          Paste Your Google Drive / Dropbox / WeTransfer Folder URL *
                        </label>
                        <input
                          type="url"
                          required
                          value={onlineDriveLink}
                          onChange={(e) => setOnlineDriveLink(e.target.value)}
                          placeholder="https://drive.google.com/drive/folders/..."
                          className="w-full border border-[#e5e5e5] rounded-lg px-3 py-2 text-xs font-mono bg-white"
                        />
                      </div>
                    ) : (
                      <div className="bg-[#22c55e1a] border border-[#22c55e4d] text-[#166534] rounded-xl p-3.5 text-xs flex items-center space-x-2">
                        <CheckCircle size={16} className="shrink-0" />
                        <span>
                          Our team will generate a high-speed dedicated RSE Upload folder link and
                          send it to your WhatsApp/Email within 2 hours.
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Indian Client: Option between Online vs Physical Drive */
                  <div className="space-y-4">
                    <label className="text-xs font-bold text-[#6b2e4c] flex items-center space-x-1.5">
                      <HardDrive size={16} />
                      <span>How will you deliver the project footage? *</span>
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        aria-pressed={dataDeliveryMethod === "online"}
                        onClick={() => setDataDeliveryMethod("online")}
                        className={`border-2 rounded-2xl p-4 text-left cursor-pointer transition-all focus-visible:ring-2 focus-visible:ring-[#6b2e4c] outline-none ${
                          dataDeliveryMethod === "online"
                            ? "border-[#6b2e4c] bg-[#6b2e4c14] ring-1 ring-[#6b2e4c]"
                            : "border-[#e5e5e5] bg-white hover:border-[#a83d5b]"
                        }`}
                      >
                        <div className="flex items-center space-x-3">
                          <Cloud size={24} className="text-[#6b2e4c]" />
                          <div>
                            <div className="font-bold text-xs text-[#6b2e4c]">Online Cloud Drive</div>
                            <div className="text-[11px] text-[#525252]">
                              Google Drive, WeTransfer, Dropbox (+1d buffer)
                            </div>
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        aria-pressed={dataDeliveryMethod === "courier"}
                        onClick={() => setDataDeliveryMethod("courier")}
                        className={`border-2 rounded-2xl p-4 text-left cursor-pointer transition-all focus-visible:ring-2 focus-visible:ring-[#6b2e4c] outline-none ${
                          dataDeliveryMethod === "courier"
                            ? "border-[#6b2e4c] bg-[#6b2e4c14] ring-1 ring-[#6b2e4c]"
                            : "border-[#e5e5e5] bg-white hover:border-[#a83d5b]"
                        }`}
                      >
                        <div className="flex items-center space-x-3">
                          <Truck size={24} className="text-[#6b2e4c]" />
                          <div>
                            <div className="font-bold text-xs text-[#6b2e4c]">Physical Hard Drive / SSD</div>
                            <div className="text-[11px] text-[#525252]">
                              Courier (BlueDart/DTDC) or Porter / Local Drop
                            </div>
                          </div>
                        </div>
                      </button>
                    </div>

                    {dataDeliveryMethod === "courier" ? (
                      <div className="bg-[#f8f8f8] border border-[#e5e5e5] rounded-xl p-4 space-y-4 text-xs">
                        {/* Drive Dispatch Timing Option */}
                        <div className="space-y-2">
                          <label className="text-[11px] font-bold text-[#6b2e4c] uppercase tracking-wide block">
                            When will you send your Hard Drive / SSD? *
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              onClick={() => setHddTiming("future")}
                              className={`p-3 rounded-xl border-2 text-left transition-all ${
                                hddTiming === "future"
                                  ? "border-[#6b2e4c] bg-white ring-1 ring-[#6b2e4c] shadow-sm font-semibold"
                                  : "border-[#e5e5e5] bg-white/70 hover:border-[#a83d5b] text-[#4a4a4a]"
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-xs text-[#6b2e4c]">
                                  Advance Slot Booking
                                </span>
                                {hddTiming === "future" && <Check className="h-3.5 w-3.5 text-[#6b2e4c]" />}
                              </div>
                              <p className="text-[11px] text-[#666] font-normal mt-1 leading-relaxed">
                                No tracking number needed today. Reserve your slot now and ship your SSD closer to the slot date.
                              </p>
                            </button>

                            <button
                              type="button"
                              onClick={() => setHddTiming("ready")}
                              className={`p-3 rounded-xl border-2 text-left transition-all ${
                                hddTiming === "ready"
                                  ? "border-[#6b2e4c] bg-white ring-1 ring-[#6b2e4c] shadow-sm font-semibold"
                                  : "border-[#e5e5e5] bg-white/70 hover:border-[#a83d5b] text-[#4a4a4a]"
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-xs text-[#6b2e4c]">
                                  Already Dispatched / Sending Today
                                </span>
                                {hddTiming === "ready" && <Check className="h-3.5 w-3.5 text-[#6b2e4c]" />}
                              </div>
                              <p className="text-[11px] text-[#666] font-normal mt-1 leading-relaxed">
                                Enter your courier tracking number or local Porter / hand-delivery details below.
                              </p>
                            </button>
                          </div>
                        </div>

                        {/* If ready/dispatched: Select Courier vs Porter */}
                        {hddTiming === "ready" && (
                          <div className="space-y-3 pt-2 border-t border-[#e5e5e5] animate-fadeIn">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                              <label className="text-[11px] font-bold text-[#6b2e4c]">Dispatch Method:</label>
                              <div className="inline-flex rounded-lg border border-[#e5e5e5] bg-white p-0.5">
                                <button
                                  type="button"
                                  onClick={() => setHddMethod("courier")}
                                  className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-all ${
                                    hddMethod === "courier"
                                      ? "bg-[#6b2e4c] text-white"
                                      : "text-[#666] hover:text-[#0f0f10]"
                                  }`}
                                >
                                  Courier (BlueDart / DTDC / Tirupati)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setHddMethod("porter_local")}
                                  className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-all ${
                                    hddMethod === "porter_local"
                                      ? "bg-[#6b2e4c] text-white"
                                      : "text-[#666] hover:text-[#0f0f10]"
                                  }`}
                                >
                                  Porter / Hand Drop (Ahmedabad & Gandhinagar)
                                </button>
                              </div>
                            </div>

                            {hddMethod === "courier" ? (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                  <label htmlFor="courier-partner-input" className="text-[11px] text-[#4a4a4a] block font-semibold mb-1">
                                    Courier Partner *
                                  </label>
                                  <input
                                    id="courier-partner-input"
                                    type="text"
                                    required
                                    value={courierName}
                                    onChange={(e) => setCourierName(e.target.value)}
                                    placeholder="BlueDart / DTDC / Tirupati"
                                    className="w-full border border-[#e5e5e5] focus:border-[#6b2e4c] rounded-lg px-3 py-2 text-base sm:text-xs bg-white outline-none"
                                  />
                                </div>
                                <div>
                                  <label htmlFor="docket-number-input" className="text-[11px] text-[#4a4a4a] block font-semibold mb-1">
                                    Docket / AWB Tracking # *
                                  </label>
                                  <input
                                    id="docket-number-input"
                                    type="text"
                                    required
                                    value={docketNumber}
                                    onChange={(e) => setDocketNumber(e.target.value)}
                                    placeholder="AWB / Docket Number"
                                    className="w-full border border-[#e5e5e5] focus:border-[#6b2e4c] rounded-lg px-3 py-2 text-base sm:text-xs font-mono bg-white outline-none"
                                  />
                                </div>
                                <div>
                                  <label htmlFor="dispatch-date-input" className="text-[11px] text-[#4a4a4a] block font-semibold mb-1">
                                    Dispatch Date *
                                  </label>
                                  <input
                                    id="dispatch-date-input"
                                    type="date"
                                    required
                                    max={selectedDate || undefined}
                                    value={dispatchDate}
                                    onChange={(e) => setDispatchDate(e.target.value)}
                                    className="w-full border border-[#e5e5e5] focus:border-[#6b2e4c] rounded-lg px-3 py-2 text-base sm:text-xs font-mono bg-white outline-none"
                                  />
                                </div>
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white p-3 rounded-xl border border-[#e5e5e5]">
                                <div>
                                  <label className="text-[11px] text-[#4a4a4a] block font-semibold mb-1">
                                    Delivery Partner / Service
                                  </label>
                                  <select
                                    value={courierName || "Porter Bike / Van"}
                                    onChange={(e) => setCourierName(e.target.value)}
                                    className="w-full border border-[#e5e5e5] rounded-lg px-3 py-2 text-xs bg-white"
                                  >
                                    <option value="Porter Bike / Van">Porter (Bike / 3-Wheeler / 4-Wheeler)</option>
                                    <option value="Borzo / WeFast">Borzo / WeFast</option>
                                    <option value="Uber Package">Uber Package</option>
                                    <option value="Self / Studio Hand Delivery">Self / Studio Team Hand Drop</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="text-[11px] text-[#4a4a4a] block font-semibold mb-1">
                                    Driver Phone or Live Link (Optional)
                                  </label>
                                  <input
                                    type="text"
                                    value={porterDriverPhone}
                                    onChange={(e) => setPorterDriverPhone(e.target.value)}
                                    placeholder="Driver phone or share link in WhatsApp group"
                                    className="w-full border border-[#e5e5e5] rounded-lg px-3 py-2 text-xs bg-white"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Verified Gandhinagar Studio Ingest Address Box with Google Map & Copy */}
                        <div className="bg-[#f5e6cc]/40 border border-[#f5e6cc] rounded-xl p-3.5 space-y-2 text-xs">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center space-x-1.5 font-bold text-[#6b2e4c]">
                              <MapPin className="h-4 w-4 text-[#a83d5b]" />
                              <span>RSE Gandhinagar Studio Receiving Address:</span>
                            </div>
                            <div className="flex items-center space-x-2">
                              <button
                                type="button"
                                onClick={handleCopyAddress}
                                className="inline-flex items-center space-x-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-[#e5e5e5] text-[#4a4a4a] hover:border-[#6b2e4c] hover:text-[#6b2e4c] transition-all"
                              >
                                {copiedAddress ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-600" />
                                    <span className="text-emerald-700">Copied!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>Copy for Porter / Courier</span>
                                  </>
                                )}
                              </button>
                              <a
                                href={RSE_GOOGLE_MAPS_URL}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center space-x-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#6b2e4c] text-[#f5e6cc] hover:bg-[#a83d5b] transition-all shadow-sm"
                              >
                                <Navigation className="h-3 w-3" />
                                <span>Open Maps ↗</span>
                              </a>
                            </div>
                          </div>

                          <div className="text-[#0f0f10] text-[11px] leading-relaxed">
                            <p className="font-bold text-xs text-[#6b2e4c]">RSE Post Production House</p>
                            <p className="font-semibold text-[#111]">
                              7th Floor, Radhe Infinity, 726, Raksha Shakti Cir,
                            </p>
                            <p className="text-[#333]">
                              nr. Swaminarayan Dham, Urjanagar, Randesan, Gandhinagar, Gujarat – 382421
                            </p>
                            <p className="text-[#4a4a4a] text-[11px] pt-1">
                              Attn: Media Ingest & Reception • Phone: <strong>+91 93135 53726</strong> / <strong>+91 88663 23567</strong>
                            </p>
                            <p className="text-[#666] text-[10px] pt-0.5">
                              Receiving Hours: Mon – Sat, 10:00 AM – 7:00 PM • Direct delivery via BlueDart, DTDC, Tirupati, or Porter.
                            </p>
                          </div>

                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => setShowAddressMap(!showAddressMap)}
                              className="text-[11px] font-bold text-[#6b2e4c] hover:underline inline-flex items-center space-x-1"
                            >
                              <Map className="h-3 w-3" />
                              <span>{showAddressMap ? "Hide Studio Map Preview ▲" : "Show Studio Map Preview (Google Maps) ▼"}</span>
                            </button>
                          </div>

                          {showAddressMap && (
                            <div className="mt-2 rounded-xl overflow-hidden border border-[#e5e5e5] shadow-sm animate-fadeIn">
                              <iframe
                                title="RSE Post Production House Gandhinagar Studio Location Map"
                                src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3667.5894980127655!2d72.6373621753186!3d23.185177879060134!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x395c2bc7a6f1934b%3A0xf94781d754f6723b!2sRSE%20%7C%20Post%20Production%20House!5e0!3m2!1sen!2sin!4v1793273125237!5m2!1sen!2sin"
                                width="100%"
                                height="220"
                                style={{ border: 0 }}
                                allowFullScreen
                                loading="lazy"
                                referrerPolicy="strict-origin-when-cross-origin"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="bg-[#f8f8f8] border border-[#e5e5e5] rounded-xl p-4 space-y-2 text-xs">
                        <label className="text-[11px] font-bold text-[#6b2e4c] block">
                          Google Drive / Dropbox / WeTransfer Link *
                        </label>
                        <input
                          type="url"
                          required
                          value={onlineDriveLink}
                          onChange={(e) => setOnlineDriveLink(e.target.value)}
                          placeholder="https://drive.google.com/drive/folders/..."
                          className="w-full border border-[#e5e5e5] rounded-lg px-3 py-2 text-xs font-mono bg-white"
                        />
                      </div>
                    )}

                    {/* Footage Ingest Cut-off Deadline Banner */}
                    {selectedDate && (
                      <div className="bg-amber-50 border border-amber-200 text-amber-950 p-3.5 rounded-xl text-xs space-y-1">
                        <div className="flex items-center space-x-1.5 font-bold text-amber-900">
                          <Clock className="h-4 w-4 text-amber-700 shrink-0" />
                          <span>Footage Ingest Cut-off Deadline:</span>
                        </div>
                        <p className="text-[11px] text-amber-900/90 leading-relaxed">
                          Your production slot begins on <strong>{formatDisplayDate(selectedDate)}</strong>. To ensure guaranteed delivery, your footage{" "}
                          {dataDeliveryMethod === "courier"
                            ? "must reach our Gandhinagar studio by "
                            : "must be fully uploaded to your cloud drive link by "}
                          <strong>
                            {(() => {
                              const d = new Date(`${selectedDate}T00:00:00`);
                              d.setDate(d.getDate() - 1);
                              return formatDisplayDate(toLocalYmd(d));
                            })()}
                            {dataDeliveryMethod === "courier" ? ", 6:00 PM." : ", 11:59 PM."}
                          </strong>
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Smart Song & Music Direction Selector */}
                <div className="space-y-3 pt-3 border-t border-[#e5e5e5]">
                  <div>
                    <label className="text-xs font-bold text-[#6b2e4c] flex items-center space-x-1.5">
                      <Sparkles size={16} />
                      <span>Song / Music Preference</span>
                    </label>
                    <p className="text-[11px] text-[#666]">
                      Choose how audio tracks should be selected for your project:
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSongOption("whatsapp")}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        songOption === "whatsapp"
                          ? "border-[#6b2e4c] bg-[#6b2e4c]/5 ring-1 ring-[#6b2e4c]"
                          : "border-[#e5e5e5] bg-white hover:border-[#a83d5b]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-base">📱</span>
                        {songOption === "whatsapp" && <Check className="h-3.5 w-3.5 text-[#6b2e4c]" />}
                      </div>
                      <p className="font-bold text-xs text-[#6b2e4c] mt-1.5">Share on WhatsApp</p>
                      <p className="text-[11px] text-[#666] mt-0.5">
                        We will share audio tracks or playlists in your studio WhatsApp group
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSongOption("rse_choice")}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        songOption === "rse_choice"
                          ? "border-[#6b2e4c] bg-[#6b2e4c]/5 ring-1 ring-[#6b2e4c]"
                          : "border-[#e5e5e5] bg-white hover:border-[#a83d5b]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-base">🎧</span>
                        {songOption === "rse_choice" && <Check className="h-3.5 w-3.5 text-[#6b2e4c]" />}
                      </div>
                      <p className="font-bold text-xs text-[#6b2e4c] mt-1.5">RSE Director's Choice</p>
                      <p className="text-[11px] text-[#666] mt-0.5">
                        Our senior editors select the best cinematic licensed score
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSongOption("link")}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        songOption === "link"
                          ? "border-[#6b2e4c] bg-[#6b2e4c]/5 ring-1 ring-[#6b2e4c]"
                          : "border-[#e5e5e5] bg-white hover:border-[#a83d5b]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-base">🔗</span>
                        {songOption === "link" && <Check className="h-3.5 w-3.5 text-[#6b2e4c]" />}
                      </div>
                      <p className="font-bold text-xs text-[#6b2e4c] mt-1.5">Paste Song Link</p>
                      <p className="text-[11px] text-[#666] mt-0.5">
                        Paste Spotify, YouTube, or Drive music URL
                      </p>
                    </button>
                  </div>

                  {songOption === "link" && (
                    <input
                      type="url"
                      value={songLink}
                      onChange={(e) => setSongLink(e.target.value)}
                      placeholder="Paste Spotify / YouTube song URL here..."
                      className="w-full border-2 border-[#e5e5e5] focus:border-[#a83d5b] rounded-xl px-3.5 py-2 text-xs font-mono outline-none bg-white"
                    />
                  )}
                </div>

                {/* Camera Profile & LUT Quick-Chips */}
                <div className="space-y-2 pt-3 border-t border-[#e5e5e5]">
                  <label className="text-xs font-bold text-[#6b2e4c] block">
                    Camera Log / Color Profile
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      "Sony S-Log3 / S-Gamut3.Cine",
                      "Canon C-Log3",
                      "Apple ProRes Log",
                      "DJI D-Log M (Drone)",
                      "Rec709 Standard",
                      "Mixed Cameras",
                    ].map((profile) => (
                      <button
                        key={profile}
                        type="button"
                        onClick={() => setCameraProfile(profile)}
                        className={`px-3 py-1.5 rounded-lg border text-[11px] font-medium transition-all ${
                          cameraProfile === profile
                            ? "bg-[#6b2e4c] border-[#6b2e4c] text-white shadow-sm font-semibold"
                            : "bg-white border-[#e5e5e5] text-[#4a4a4a] hover:border-[#a83d5b]"
                        }`}
                      >
                        {profile}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Honeypot anti-spam field (off-screen, hidden from real users) */}
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="website_url">Website URL</label>
                  <input
                    id="website_url"
                    name="website_url"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypotWebsite}
                    onChange={(e) => setHoneypotWebsite(e.target.value)}
                  />
                </div>

                {/* Additional Notes */}
                <div className="space-y-1 pt-2 border-t border-[#e5e5e5]">
                  <label className="text-xs font-bold text-[#6b2e4c] flex items-center space-x-1.5">
                    <MessageSquare size={16} />
                    <span>Special Instructions / Creative Notes</span>
                  </label>
                  <textarea
                    rows={2}
                    value={projectNotes}
                    onChange={(e) => setProjectNotes(e.target.value)}
                    placeholder="LUT preferences, specific audio vows, wedding story brief, pacing preferences, or special cuts..."
                    className="w-full border-2 border-[#e5e5e5] focus:border-[#a83d5b] rounded-xl p-3 text-base sm:text-xs text-[#0f0f10] outline-none"
                  />
                </div>

                {/* Final Booking Summary Box */}
                <div className="bg-[#f8f8f8] border border-[#e5e5e5] rounded-xl p-4 space-y-2 text-xs">
                  <h4 className="font-['Montserrat',sans-serif] font-bold text-[#6b2e4c] text-xs uppercase tracking-wide">
                    Final Reservation Summary
                  </h4>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[11px] pt-1">
                    <div>
                      <span className="text-[#666] block">Slot Date:</span>
                      <strong className="text-[#0f0f10] font-mono">{selectedDate}</strong>
                    </div>
                    <div>
                      <span className="text-[#666] block">Promised Delivery:</span>
                      <strong className="text-[#16a34a] font-mono">{promisedDeliveryDate}</strong>
                    </div>
                    <div>
                      <span className="text-[#666] block">Studio:</span>
                      <strong className="text-[#0f0f10]">{studioName}</strong>
                    </div>
                    <div>
                      <span className="text-[#666] block">Couple / Event:</span>
                      <strong className="text-[#0f0f10]">{coupleNames || "Wedding Project"}</strong>
                    </div>
                    <div>
                      <span className="text-[#666] block">Contact Person:</span>
                      <strong className="text-[#0f0f10]">{contactPerson}</strong>
                    </div>
                    <div>
                      <span className="text-[#666] block">Location:</span>
                      <strong className="text-[#0f0f10]">
                        {city ? `${city}, ` : ""}
                        {country}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#666] block">WhatsApp:</span>
                      <strong className="text-[#0f0f10] font-mono">
                        {formatPhoneDisplay(whatsappNumber, country, region || undefined, city) || whatsappNumber}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#666] block">Deliverables ({selectedServicesList.length}):</span>
                      <strong className="text-[#6b2e4c] truncate block">
                        {selectedServicesList.map((s) => s.name).join(", ")}
                      </strong>
                    </div>
                  </div>
                </div>

                  <div className="bg-[#f5e6cc]/40 border border-[#f5e6cc] rounded-xl p-3.5 text-xs flex items-center justify-between gap-3">
                    <div>
                      <span className="font-bold text-[#6b2e4c] block">Reservation &amp; NDA Protection</span>
                      <span className="text-[11px] text-[#525252]">
                        No immediate online payment • 50% advance due upon WhatsApp invoice confirmation • 100% NDA Protected
                      </span>
                    </div>
                    <span className="bg-[#6b2e4c] text-[#f5e6cc] font-bold px-3 py-1 rounded-full text-[11px] uppercase tracking-wider shrink-0">
                      100% NDA
                    </span>
                  </div>

                <div className="pt-2 hidden sm:flex justify-between items-center">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(3)}
                    className="btn-ghost text-xs text-[#4a4a4a] hover:text-[#0f0f10]"
                  >
                    ← Back to Details
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-8 py-3 rounded-xl bg-gradient-to-r from-[#6b2e4c] to-[#a83d5b] hover:opacity-95 text-[#f5e6cc] font-bold text-xs shadow-lg shadow-[#6b2e4c4d] transition-all flex items-center space-x-2 disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span>Reserving Slot &amp; Syncing...</span>
                      </>
                    ) : (
                      <>
                        <span>Reserve Editing Slot</span>
                        <Send className="h-4 w-4 ml-1" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* ── Order Tracking Modal ── */}
        <TrackerModal
          isOpen={showTrackerModal}
          onClose={() => setShowTrackerModal(false)}
          formatDisplayDate={formatDisplayDate}
        />

        {/* 📱 Mobile Sticky Action Bar */}
        {!confirmedBooking && (
          <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#e5e5e5] p-3 safe-bottom shadow-[0_-4px_20px_rgba(0,0,0,0.08)] flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2 min-w-0">
              {currentStep > 1 && (
                <button
                  type="button"
                  onClick={() => setCurrentStep((prev) => Math.max(1, prev - 1))}
                  className="px-2.5 py-2 rounded-xl border border-[#e5e5e5] bg-[#f8f8f8] text-[#2a2a2a] font-bold text-xs shrink-0"
                  aria-label="Go back to previous step"
                >
                  ← Back
                </button>
              )}
              <div className="space-y-0.5 text-left min-w-0">
                <span className="text-[10px] uppercase font-bold text-[#525252] block">
                  Step {currentStep} of 4:
                </span>
                <span className="text-xs font-bold text-[#6b2e4c] truncate block max-w-[140px]">
                  {currentStep === 1
                    ? `Slot: ${formatDisplayDate(selectedDate)}`
                    : currentStep === 2
                    ? `${selectedServiceIds.length} Deliverable(s)`
                    : currentStep === 3
                    ? studioName || "Studio Details"
                    : "Final Review"}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={
                (currentStep === 1 && (!selectedDate || !getSlotAvailability(selectedDate).isAvailable)) ||
                (currentStep === 2 &&
                  (!region || selectedServiceIds.length === 0 || sdeDateConflict || Boolean(multiDayConflictDate))) ||
                (currentStep === 3 &&
                  (!studioName.trim() ||
                    !contactPerson.trim() ||
                    !coupleNames.trim() ||
                    !city.trim() ||
                    whatsappNumber.replace(/\D/g, "").length < 7 ||
                    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail.trim()))) ||
                (currentStep === 4 && isSubmitting)
              }
              onClick={() => {
                if (currentStep < 4) {
                  setCurrentStep((prev) => prev + 1);
                } else {
                  const formElem = document.querySelector("form");
                  if (formElem) formElem.requestSubmit();
                }
              }}
              className="px-4 py-2.5 rounded-xl bg-[#6b2e4c] text-[#f5e6cc] font-bold text-xs shadow-md transition-all disabled:opacity-40 shrink-0"
            >
              {currentStep === 4
                ? isSubmitting
                  ? "Reserving..."
                  : "Reserve Slot"
                : "Continue →"}
            </button>
          </div>
        )}
        </div>
      </main>

      {/* ── Official Footer ── */}
      <footer className="border-t border-[#e5e5e5] py-8 text-center text-xs text-[#525252] space-y-3 bg-[#fcfcfc] mt-12">
        <div className="flex justify-center">
          <Image
            src="/rse-logo.png"
            alt="RSE | Post Production House"
            width={36}
            height={36}
            className="h-9 w-9 rounded-full object-contain shadow-sm border border-[#6b2e4c]/20"
          />
        </div>
        <p className="font-semibold text-xs text-[#2a2a2a]">RSE | Post Production House • Gandhinagar, Gujarat</p>
        <div className="flex flex-wrap items-center justify-center gap-4 text-xs">
          <a
            href="https://rsegnr.in"
            target="_blank"
            rel="noreferrer"
            className="text-[#6b2e4c] font-semibold hover:underline"
          >
            Official Website (rsegnr.in)
          </a>
          <span className="text-[#ccc]">•</span>
          <a
            href={RSE_GOOGLE_MAPS_URL}
            target="_blank"
            rel="noreferrer"
            className="text-[#6b2e4c] font-semibold hover:underline inline-flex items-center space-x-1"
          >
            <MapPin className="h-3 w-3" />
            <span>Google Maps Location &amp; Reviews ↗</span>
          </a>
          <span className="text-[#ccc]">•</span>
          <a
            href="tel:+919313553726"
            className="text-[#4a4a4a] hover:text-[#0f0f10]"
          >
            Support: +91 93135 53726
          </a>
        </div>
        <p className="text-[11px] text-[#525252] pt-1">
          © {mounted ? new Date().getFullYear() : 2026} RSE | Post Production House. All rights reserved. 100% NDA Protected.
        </p>
      </footer>
    </div>
  );
}
