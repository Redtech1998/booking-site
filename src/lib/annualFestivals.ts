export interface StudioHoliday {
  date: string; // YYYY-MM-DD
  name: string;
}

const FIXED_ANNUAL_HOLIDAYS: { mmdd: string; name: string }[] = [
  { mmdd: "01-14", name: "Makar Sankranti / Uttarayan" },
  { mmdd: "01-15", name: "Vasi Uttarayan" },
  { mmdd: "01-26", name: "Republic Day" },
  { mmdd: "08-15", name: "Independence Day" },
  { mmdd: "10-02", name: "Gandhi Jayanti" },
  { mmdd: "12-25", name: "Christmas" },
];

/**
 * Verified Gujarat GAD & Hindu Panchang festival dates (2026–2030).
 * Keeps fixed + lunar festivals auto-populated each year without manual entry.
 */
const LUNAR_FESTIVALS_BY_YEAR: Record<number, StudioHoliday[]> = {
  2026: [
    { date: "2026-03-04", name: "Holi / Dhuleti" },
    { date: "2026-08-28", name: "Raksha Bandhan" },
    { date: "2026-09-04", name: "Janmashtami" },
    { date: "2026-10-20", name: "Dussehra" },
    { date: "2026-11-08", name: "Diwali" },
    { date: "2026-11-09", name: "New Year (Bestu Varas)" },
    { date: "2026-11-10", name: "Bhai Dooj" },
  ],
  2027: [
    { date: "2027-03-06", name: "Maha Shivratri" },
    { date: "2027-03-23", name: "Holi / Dhuleti" },
    { date: "2027-04-15", name: "Ram Navami" },
    { date: "2027-08-17", name: "Raksha Bandhan" },
    { date: "2027-08-25", name: "Janmashtami" },
    { date: "2027-09-04", name: "Ganesh Chaturthi / Samvatsari" },
    { date: "2027-10-09", name: "Dussehra" },
    { date: "2027-10-27", name: "Dhanteras" },
    { date: "2027-10-28", name: "Kali Chaudas" },
    { date: "2027-10-29", name: "Diwali" },
    { date: "2027-10-30", name: "New Year (Bestu Varas)" },
    { date: "2027-10-31", name: "Bhai Dooj" },
    { date: "2027-11-03", name: "Labh Pancham" },
  ],
  2028: [
    { date: "2028-02-23", name: "Maha Shivratri" },
    { date: "2028-03-11", name: "Holi / Dhuleti" },
    { date: "2028-08-05", name: "Raksha Bandhan" },
    { date: "2028-08-13", name: "Janmashtami" },
    { date: "2028-09-27", name: "Dussehra" },
    { date: "2028-10-17", name: "Diwali" },
    { date: "2028-10-18", name: "New Year (Bestu Varas)" },
    { date: "2028-10-22", name: "Labh Pancham" },
  ],
  2029: [
    { date: "2029-02-11", name: "Maha Shivratri" },
    { date: "2029-03-01", name: "Holi / Dhuleti" },
    { date: "2029-08-23", name: "Raksha Bandhan" },
    { date: "2029-08-31", name: "Janmashtami" },
    { date: "2029-10-16", name: "Dussehra" },
    { date: "2029-11-05", name: "Diwali" },
    { date: "2029-11-06", name: "New Year (Bestu Varas)" },
    { date: "2029-11-10", name: "Labh Pancham" },
  ],
  2030: [
    { date: "2030-03-02", name: "Maha Shivratri" },
    { date: "2030-03-20", name: "Holi / Dhuleti" },
    { date: "2030-08-13", name: "Raksha Bandhan" },
    { date: "2030-08-21", name: "Janmashtami" },
    { date: "2030-10-06", name: "Dussehra" },
    { date: "2030-10-26", name: "Diwali" },
    { date: "2030-10-27", name: "New Year (Bestu Varas)" },
    { date: "2030-10-31", name: "Labh Pancham" },
  ],
};

/**
 * Generates fixed + lunar studio holidays for the given year.
 */
export function getAnnualHolidaysForYear(year: number): StudioHoliday[] {
  const fixed = FIXED_ANNUAL_HOLIDAYS.map((f) => ({
    date: `${year}-${f.mmdd}`,
    name: f.name,
  }));
  const lunar = LUNAR_FESTIVALS_BY_YEAR[year] || [];
  return [...fixed, ...lunar].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Returns IST current year (YYYY).
 */
export function getIstCurrentYear(): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
  }).format(new Date());
  const y = Number(parts);
  return Number.isFinite(y) ? y : new Date().getFullYear();
}

/**
 * Idempotently merges recurring annual festivals for [currentYear, currentYear + 1]
 * (plus 2027 explicitly when running in late 2026) into existing holidays
 * without overwriting Keyur's custom studio/personal dates.
 */
export function mergeAnnualFestivals(
  existing: StudioHoliday[] = [],
  baseYear: number = getIstCurrentYear()
): StudioHoliday[] {
  const byDate = new Map<string, StudioHoliday>();
  for (const h of existing) {
    if (h?.date && h?.name) {
      byDate.set(h.date, { date: h.date, name: h.name });
    }
  }

  const targetYears = Array.from(new Set([baseYear, baseYear + 1, Math.max(baseYear + 2, 2027)]));
  for (const yr of targetYears) {
    if (yr > baseYear + 2 && yr > 2028) continue;
    for (const h of getAnnualHolidaysForYear(yr)) {
      if (!byDate.has(h.date)) {
        byDate.set(h.date, h);
      }
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}
