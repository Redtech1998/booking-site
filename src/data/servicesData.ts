// ─── RSE Post Production House: Services & Rules Master Data ─────────

export type PricingType = "per_minute" | "per_hour" | "fixed" | "custom";

export interface ServiceDefinition {
  id: string;
  name: string;
  region: "foreign" | "indian";
  editorDays: number;       // Production capacity days blocked (per editor)
  clientDays: number;       // Standard promised delivery turnaround to client
  description: string;
  category: "wedding" | "corporate" | "reel" | "demo" | "other";
  basePriceINR?: number;    // Customizable in Admin panel
  isFreeDemo?: boolean;
  pricingType?: PricingType;
  ratePerMinute?: number;
  ratePerHour?: number;
  minDurationMinutes?: number;
  pricingNote?: string;
  isCustomQuote?: boolean;
  unitName?: "MIN" | "HRS" | "REEL" | "UNT";
  sacCode?: string;
  gstPercent?: number;
}

// 🌍 1. Foreign Client Services
export const FOREIGN_SERVICES: ServiceDefinition[] = [
  {
    id: "f_demo_5m",
    name: "Free 5-Minute Demo (Trial)",
    region: "foreign",
    editorDays: 2,
    clientDays: 12, // 10 to 15 days window
    description: "Complimentary 5-min sample highlight edit to experience RSE's world-class cinematic quality.",
    category: "demo",
    basePriceINR: 0,
    isFreeDemo: true,
  },
  {
    id: "f_event_highlight",
    name: "Event - Highlight (Corporate)",
    region: "foreign",
    editorDays: 2,
    clientDays: 4,
    description: "Corporate event highlight reel with clean color grade, sound design, and narrative flow.",
    category: "corporate",
    basePriceINR: 25000,
  },
  {
    id: "f_event_reel",
    name: "Event Reel (Corporate)",
    region: "foreign",
    editorDays: 1,
    clientDays: 2,
    description: "Fast-paced vertical 9:16 social reel optimized for high engagement.",
    category: "reel",
    basePriceINR: 12000,
  },
  {
    id: "f_wedding_highlight",
    name: "Wedding Highlight (3 to 5 min)",
    region: "foreign",
    editorDays: 3,
    clientDays: 5,
    description: "Cinematic wedding highlight film cut to premium music with vows integration and warm LUT tone.",
    category: "wedding",
    basePriceINR: 45000,
  },
  {
    id: "f_wedding_doc_highlight",
    name: "Wedding Documentary Style Highlight (5 to 7 min)",
    region: "foreign",
    editorDays: 4,
    clientDays: 6,
    description: "Story-driven documentary highlight combining speeches, rituals, and emotional pacing.",
    category: "wedding",
    basePriceINR: 60000,
  },
  {
    id: "f_wedding_doc_film",
    name: "Wedding Documentary Film (30 to 40 min)",
    region: "foreign",
    editorDays: 8, // 7 to 10 days
    clientDays: 11, // 10 to 12 days
    description: "Extended documentary featuring complete speeches, multicam ceremony, and party montage.",
    category: "wedding",
    basePriceINR: 110000,
  },
  {
    id: "f_wedding_full_film",
    name: "Wedding Full Film (1 hr to 3 hr)",
    region: "foreign",
    editorDays: 11, // 10 to 12 days
    clientDays: 14, // 12 to 15 days
    description: "Full cinematic feature film with complete Multicam sync, audio mastering, and chapters.",
    category: "wedding",
    basePriceINR: 175000,
  },
];

// 🇮🇳 2. Indian Client Services (Official RSE Master Pricing)
export const INDIAN_SERVICES: ServiceDefinition[] = [
  {
    id: "in_sde_local",
    name: "Same Day Edit (SDE) — Gandhinagar / Ahmedabad",
    region: "indian",
    editorDays: 1,
    clientDays: 0,
    description:
      "On-location / live-day Same Day Edit delivered the same night (Gandhinagar & Ahmedabad — full studio exclusivity for that day).",
    category: "wedding",
    pricingType: "fixed",
    basePriceINR: 12000,
    unitName: "UNT",
    sacCode: "998386",
    gstPercent: 0,
    pricingNote: "₹12,000 (Gandhinagar / Ahmedabad · Exclusive Full Day)",
  },
  {
    id: "in_sde_outstation",
    name: "Same Day Edit (SDE) — Outstation (બહારગામ)",
    region: "indian",
    editorDays: 1,
    clientDays: 0,
    description:
      "Outside Gandhinagar & Ahmedabad Same Day Edit (exclusive full day locked — no other studio work accepted on that date).",
    category: "wedding",
    pricingType: "fixed",
    basePriceINR: 15000,
    unitName: "UNT",
    sacCode: "998386",
    gstPercent: 0,
    pricingNote: "₹15,000 (Outside Gandhinagar/Ahmedabad · Exclusive Full Day)",
  },
  {
    id: "in_wedding_highlight",
    name: "Wedding Highlight (3 to 5 min)",
    region: "indian",
    editorDays: 2,
    clientDays: 4,
    description: "Cinematic wedding highlight film with 4K color grading and pro-rata billing (₹1,251/min).",
    category: "wedding",
    pricingType: "per_minute",
    ratePerMinute: 1251,
    basePriceINR: 5004, // 4 min standard reference
    pricingNote: "₹1,251 / min (Pro-Rata)",
  },
  {
    id: "in_wedding_short_film",
    name: "Wedding Short Film (30 to 40 min)",
    region: "indian",
    editorDays: 4,
    clientDays: 6,
    description: "Story-driven 30–40 min wedding short film with vows, rituals, and mastered audio.",
    category: "wedding",
    pricingType: "fixed",
    basePriceINR: 16500,
    pricingNote: "Fixed: ₹16,500",
  },
  {
    id: "in_trad_single_cam",
    name: "Traditional Wedding Film (Single-Cam)",
    region: "indian",
    editorDays: 3,
    clientDays: 4,
    description: "Single-camera traditional edit — ₹1,550/hr (minimum 1-hour slab).",
    category: "wedding",
    pricingType: "per_hour",
    ratePerHour: 1550,
    minDurationMinutes: 60,
    basePriceINR: 1550,
    pricingNote: "₹1,550 / hr (Min 1 hr)",
  },
  {
    id: "in_trad_multi_cam",
    name: "Traditional Wedding Film (Multi-Cam)",
    region: "indian",
    editorDays: 3,
    clientDays: 5,
    description: "Multi-camera sync traditional edit — ₹1,850/hr (minimum 1-hour slab).",
    category: "wedding",
    pricingType: "per_hour",
    ratePerHour: 1850,
    minDurationMinutes: 60,
    basePriceINR: 1850,
    pricingNote: "₹1,850 / hr (Min 1 hr)",
  },
  {
    id: "in_wedding_reel",
    name: "Wedding Vertical Reel (9:16)",
    region: "indian",
    editorDays: 0.5,
    clientDays: 1,
    description: "High-retention 9:16 vertical social reel cut to trending audio.",
    category: "reel",
    pricingType: "fixed",
    basePriceINR: 951,
    pricingNote: "₹951 / Reel",
  },
  {
    id: "in_wedding_insta_cut",
    name: "Wedding Insta Cut (9:16)",
    region: "indian",
    editorDays: 0.5,
    clientDays: 1,
    description: "Instagram-ready cinematic highlight cut with custom beat sync.",
    category: "reel",
    pricingType: "fixed",
    basePriceINR: 1851,
    pricingNote: "₹1,851 / Cut",
  },
  {
    id: "in_wedding_teaser",
    name: "Wedding Teaser / Trailer (60 to 90 sec)",
    region: "indian",
    editorDays: 1,
    clientDays: 2,
    description: "Punchy 60–90 sec cinematic teaser & trailer with sound design.",
    category: "wedding",
    pricingType: "fixed",
    basePriceINR: 3500,
    pricingNote: "₹3,500 – ₹5,000",
  },
  {
    id: "in_education_reel_other",
    name: "Education - Video / Reel / Other",
    region: "indian",
    editorDays: 2,
    clientDays: 3,
    description: "Educational videos, courses, and custom post-production tailored to scope.",
    category: "other",
    pricingType: "custom",
    isCustomQuote: true,
    basePriceINR: 0,
    pricingNote: "Custom Quote",
  },
  {
    id: "in_corp_event_highlight",
    name: "Corporate Event - Highlight",
    region: "indian",
    editorDays: 1.5,
    clientDays: 2,
    description: "Corporate event highlight film with clean color grade and branded pacing.",
    category: "corporate",
    pricingType: "custom",
    isCustomQuote: true,
    basePriceINR: 0,
    pricingNote: "Custom Quote",
  },
  {
    id: "in_corp_reel",
    name: "Corporate - Reel / Promo",
    region: "indian",
    editorDays: 1,
    clientDays: 1,
    description: "Fast-turnaround corporate social reel and promotional cut.",
    category: "reel",
    pricingType: "custom",
    isCustomQuote: true,
    basePriceINR: 0,
    pricingNote: "Custom Quote",
  },
];

export const ALL_SERVICES = [...FOREIGN_SERVICES, ...INDIAN_SERVICES];

export function isSameDayEditServiceId(serviceId?: string): boolean {
  return serviceId === "in_sde_local" || serviceId === "in_sde_outstation";
}

export function isSameDayEditBooking(booking: {
  serviceId?: string;
  serviceIds?: string[];
  packageType?: string;
}): boolean {
  if (isSameDayEditServiceId(booking.serviceId)) return true;
  if (Array.isArray(booking.serviceIds) && booking.serviceIds.some(isSameDayEditServiceId)) {
    return true;
  }
  const pkg = (booking.packageType || "").toLowerCase();
  return pkg.includes("same day edit") || pkg.includes("(sde)");
}

// ─── Studio Capacity & Operational Constants ────────────────────────
export const STUDIO_CONFIG = {
  DAILY_MAX_SLOTS: 3,           // 3 active concurrent edits per day
  MIN_LEAD_DAYS: 3,             // Clients cannot book today or next 3 days
  ONLINE_INGEST_BUFFER_DAYS: 1.5,// 1.5 days added to delivery if online transfer
  COURIER_BUFFER_DAYS: 2,       // 2 days courier buffer
  DELIVERY_BUFFER_DAYS: 1,      // 1 day delivery QA buffer
  FRAME_IO_EXPIRY_DAYS: 7,      // 7-day Frame.io review timer
  REVISION_DEADLINE_DAYS: 7,    // Client has 7 days to review on Frame.io
  SATURDAY_IS_CORRECTION_DAY: true,
  PAYMENT_ADVANCE_PERCENT: 50,  // 50% on booking
  PAYMENT_FINAL_PERCENT: 50,    // 50% on final delivery
};

// ─── Studio Public Holidays (2026/2027) ─────────────────────────────
export interface StudioHoliday {
  date: string; // YYYY-MM-DD
  name: string;
}

export const DEFAULT_HOLIDAYS: StudioHoliday[] = [
  { date: "2026-01-14", name: "Makar Sankranti / Uttarayan" },
  { date: "2026-01-15", name: "Vasi Uttarayan" },
  { date: "2026-01-26", name: "Republic Day" },
  { date: "2026-03-04", name: "Holi / Dhuleti" },
  { date: "2026-08-15", name: "Independence Day" },
  { date: "2026-08-28", name: "Raksha Bandhan" },
  { date: "2026-09-04", name: "Janmashtami" },
  { date: "2026-10-02", name: "Gandhi Jayanti" },
  { date: "2026-10-20", name: "Dussehra" },
  { date: "2026-11-08", name: "Diwali" },
  { date: "2026-11-09", name: "New Year (Bestu Varas)" },
  { date: "2026-11-10", name: "Bhai Dooj" },
  { date: "2026-12-25", name: "Christmas" },
  { date: "2027-01-14", name: "Makar Sankranti / Uttarayan 2027" },
  { date: "2027-01-15", name: "Vasi Uttarayan 2027" },
  { date: "2027-01-26", name: "Republic Day 2027" },
  { date: "2027-08-15", name: "Independence Day 2027" },
  { date: "2027-10-02", name: "Gandhi Jayanti 2027" },
  { date: "2027-12-25", name: "Christmas 2027" },
];
