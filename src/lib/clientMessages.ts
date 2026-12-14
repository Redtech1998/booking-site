import { Booking, Client, ClientLanguage } from "@/types";
import { normalizeWhatsAppDigits } from "@/lib/phone";
import { summarizeSopProgress } from "@/lib/sopWorkflow";
import { getIstTodayString, isSlotSkippedForMissingData } from "@/lib/slotCapacity";

const GUJARAT_KEYWORDS = [
  "gujarat",
  "ગુજરાત",
  "gandhinagar",
  "ગાંધીનગર",
  "ahmedabad",
  "અમદાવાદ",
  "surat",
  "સુરત",
  "vadodara",
  "baroda",
  "વડોદરા",
  "rajkot",
  "રાજકોટ",
  "bhavnagar",
  "jamnagar",
  "junagadh",
  "anand",
  "nadiad",
  "mehsana",
  "mahesana",
  "kalol",
  "bhuj",
  "kutch",
  "navsari",
  "valsad",
  "vapi",
  "morbi",
  "surendranagar",
  "palanpur",
  "bharuch",
  "himatnagar",
  "patan",
  "gondal",
  "veraval",
  "amreli",
  "dahod",
  "godhra",
  "porbandar",
];

const NON_GUJARAT_INDIA_KEYWORDS = [
  "mumbai",
  "pune",
  "nashik",
  "nagpur",
  "thane",
  "maharashtra",
  "delhi",
  "new delhi",
  "noida",
  "gurgaon",
  "gurugram",
  "jaipur",
  "udaipur",
  "jodhpur",
  "kota",
  "rajasthan",
  "bangalore",
  "bengaluru",
  "hyderabad",
  "chennai",
  "kolkata",
  "indore",
  "bhopal",
  "goa",
  "chandigarh",
  "ludhiana",
  "amritsar",
  "lucknow",
  "kochi",
  "patna",
  "outside gujarat",
];

/**
 * 3-Way Studio Language Rule:
 * - Foreign clients -> English ("en")
 * - Indian Gujarat clients -> Gujarati ("gu")
 * - Indian non-Gujarat clients -> English ("en")
 * Explicit booking.clientLanguage overrides heuristics cleanly.
 */
export function resolveClientLanguage(
  booking: Pick<
    Booking,
    "clientLanguage" | "region" | "city" | "country" | "studioOrClient" | "notes"
  >,
  client?: Pick<Client, "city" | "country">
): ClientLanguage {
  if (booking.clientLanguage === "gu" || booking.clientLanguage === "en") {
    return booking.clientLanguage;
  }
  if (booking.region === "foreign") {
    return "en";
  }

  const haystack = [
    booking.city,
    client?.city,
    booking.country,
    client?.country,
    booking.studioOrClient,
    booking.notes,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (GUJARAT_KEYWORDS.some((kw) => haystack.includes(kw))) {
    return "gu";
  }
  if (NON_GUJARAT_INDIA_KEYWORDS.some((kw) => haystack.includes(kw))) {
    return "en";
  }

  // Gandhinagar studio default for Indian clients unless marked outside Gujarat
  return "gu";
}

export function buildSafeWhatsAppUrl(
  rawPhone: string | undefined,
  message: string,
  region: "indian" | "foreign" = "indian"
): string {
  const cleanDigits = normalizeWhatsAppDigits(rawPhone || "", region);
  if (!cleanDigits) return "https://wa.me/";
  return `https://wa.me/${cleanDigits}?text=${encodeURIComponent(message)}`;
}

export interface BookingPaymentSummary {
  currencySym: string;
  totalAmount: number;
  totalPaid: number;
  advanceDue: number;
  balanceDue: number;
  advancePaid: boolean;
  finalPaid: boolean;
  hasUnpaidAdvance: boolean;
  hasAnyPendingPayment: boolean;
}

/**
 * Computes live paid vs pending amounts using pricing.payments[] when available
 * with fallback to advancePaid/finalPaid flags.
 */
export function getBookingPaymentSummary(
  booking: Pick<Booking, "region" | "pricing">
): BookingPaymentSummary {
  const currency = booking.pricing?.currency || (booking.region === "foreign" ? "USD" : "INR");
  const currencySym =
    currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : "₹";
  const totalAmount = Math.max(0, Number(booking.pricing?.totalAmount || 0));
  const advanceTarget = Math.max(
    0,
    Number(booking.pricing?.advanceAmount || (totalAmount > 0 ? Math.round(totalAmount / 2) : 0))
  );
  const finalTarget = Math.max(
    0,
    Number(booking.pricing?.finalAmount || Math.max(0, totalAmount - advanceTarget))
  );

  const paymentsList = Array.isArray(booking.pricing?.payments) ? booking.pricing.payments : [];
  const listSum = paymentsList.reduce((sum, p) => sum + Math.max(0, Number(p.amount) || 0), 0);
  const flagSum =
    (booking.pricing?.advancePaid ? advanceTarget : 0) +
    (booking.pricing?.finalPaid ? finalTarget : 0);

  const rawPaid = paymentsList.length > 0 ? Math.max(listSum, flagSum) : flagSum;
  const totalPaid = totalAmount > 0 ? Math.min(totalAmount, rawPaid) : rawPaid;
  const balanceDue = totalAmount > 0 ? Math.max(0, totalAmount - totalPaid) : 0;

  const advancePaid = Boolean(booking.pricing?.advancePaid) || (advanceTarget > 0 && totalPaid >= advanceTarget);
  const finalPaid =
    Boolean(booking.pricing?.finalPaid) || (totalAmount > 0 && balanceDue === 0);

  const advanceDue = advancePaid ? 0 : Math.max(0, advanceTarget - totalPaid);
  const hasUnpaidAdvance = !advancePaid && (advanceTarget > 0 || totalAmount > 0);
  const hasAnyPendingPayment = hasUnpaidAdvance || (!finalPaid && balanceDue > 0);

  return {
    currencySym,
    totalAmount,
    totalPaid,
    advanceDue,
    balanceDue,
    advancePaid,
    finalPaid,
    hasUnpaidAdvance,
    hasAnyPendingPayment,
  };
}

/**
 * Generates an accurate Gujarati or English client WhatsApp update reflecting
 * live Kanban status, SOP part progress, missing footage / slot skip, Frame.io link,
 * and automatic payment reminder when advance/balance is pending.
 */
export function buildClientStatusWhatsAppMessage(
  booking: Booking,
  options?: {
    customNote?: string;
    includeFinancials?: boolean;
    includePaymentReminder?: boolean;
    client?: Pick<Client, "city" | "country">;
    todayIst?: string;
  }
): string {
  const lang = resolveClientLanguage(booking, options?.client);
  const todayIst = options?.todayIst || getIstTodayString();
  const includeFinancials = options?.includeFinancials ?? false;
  const payment = getBookingPaymentSummary(booking);
  const currencySym = payment.currencySym;
  const numLocale = lang === "en" ? "en-US" : "en-IN";
  const fmtMoney = (amt: number) => `${currencySym}${Math.max(0, Math.round(amt)).toLocaleString(numLocale)}`;

  const sop = summarizeSopProgress(booking);
  const doneSteps = (booking.sopSteps && booking.sopSteps.length > 0 ? booking.sopSteps : [])
    .filter((s) => s.status === "done")
    .map((s) => s.title.split(" (")[0]);

  const activeStepTitle = sop.activeStep ? sop.activeStep.title.split(" (")[0] : "";
  const isSkipped = isSlotSkippedForMissingData(booking, todayIst);

  const isWorkStartedOrActive =
    booking.status === "awaiting_footage" ||
    booking.status === "in_selection_cut" ||
    booking.status === "in_edit_polish" ||
    booking.status === "preview_sent" ||
    booking.status === "in_client_review" ||
    booking.status === "in_revision";

  // Automatically remind whenever advance is unpaid while work is starting/active,
  // or when caller explicitly enables payment reminder and balance is still due.
  const shouldAppendUnpaidAdvance =
    payment.hasUnpaidAdvance &&
    isWorkStartedOrActive &&
    options?.includePaymentReminder !== false;
  const shouldAppendBalanceNote =
    !shouldAppendUnpaidAdvance &&
    options?.includePaymentReminder === true &&
    payment.balanceDue > 0 &&
    isWorkStartedOrActive;

  const paymentSuffixEn = shouldAppendUnpaidAdvance
    ? `\n\n💳 *Payment Reminder:* Your project has moved into active workflow, and the 50% booking advance (*${fmtMoney(payment.advanceDue || payment.balanceDue)}*) is still pending${payment.balanceDue > payment.advanceDue ? ` (Total Pending: *${fmtMoney(payment.balanceDue)}*)` : ""}. Kindly clear it at your earliest and share the payment screenshot.`
    : shouldAppendBalanceNote
    ? `\n\n💳 *Payment Note:* Remaining pending balance on this project is *${fmtMoney(payment.balanceDue)}*.`
    : "";

  const paymentSuffixGu = shouldAppendUnpaidAdvance
    ? `\n\n💳 *પેમેન્ટ રિમાઇન્ડર:* તમારું કામ આગળ વધારવામાં / શરૂ કરવામાં આવ્યું છે, પરંતુ આ પ્રોજેક્ટનું 50% એડવાન્સ પેમેન્ટ (*${fmtMoney(payment.advanceDue || payment.balanceDue)}*) હજુ બાકી છે${payment.balanceDue > payment.advanceDue ? ` (કુલ બાકી: *${fmtMoney(payment.balanceDue)}*)` : ""}. કૃપા કરીને સમયસર પેમેન્ટ જમા કરી સ્ક્રીનશૉટ મોકલશો.`
    : shouldAppendBalanceNote
    ? `\n\n💳 *પેમેન્ટ વિગત:* આ પ્રોજેક્ટની કુલ બાકી રકમ *${fmtMoney(payment.balanceDue)}* છે.`
    : "";

  if (lang === "en") {
    const greeting = `Namaste *${booking.studioOrClient || booking.coupleNames}*,\nUpdate from *RSE | Post Production* (Ref: *${booking.code}* — ${booking.coupleNames}):\n`;

    if (options?.customNote) {
      return `${greeting}\n${options.customNote}${paymentSuffixEn}\n\nThank you — RSE | Post Production House`;
    }

    if (booking.status === "new_deposit_pending") {
      const advTxt =
        includeFinancials || payment.advanceDue > 0
          ? `\n• 50% Booking Advance Due: *${fmtMoney(payment.advanceDue || booking.pricing?.advanceAmount || 0)}*`
          : "";
      return `${greeting}\n🟡 *Status: 50% Deposit Confirmation Pending*\nYour slot (*${booking.slotDate}*) is temporarily reserved. As soon as the advance payment is verified, it moves straight to the Footage Queue.${advTxt}\n\nPlease share the payment screenshot here.`;
    }

    if (booking.status === "awaiting_footage") {
      if (isSkipped) {
        return `${greeting}\n⚠️ *Status: Slot Skipped / Data Waiting Queue*\nYour scheduled production date (*${booking.slotDate}*) arrived, but we have not received the raw footage yet. To avoid studio delays, your slot has been paused in the *Data Waiting Queue*.\n\nPlease send the Google Drive link or SSD courier details ASAP so we can lock the next available editing seat immediately.${paymentSuffixEn}`;
      }
      const advStatusLabel = payment.advancePaid
        ? "50% Paid · Waiting for Raw Footage"
        : "Slot Scheduled · Waiting for Raw Footage";
      return `${greeting}\n📂 *Status: ${advStatusLabel}*\nYour editing slot starts on *${booking.slotDate}* (Target Delivery: *${booking.deliveryDate}*).\nPlease share your Google Drive raw footage link or courier tracking details so our team can begin ingest on time.${paymentSuffixEn}`;
    }

    if (booking.status === "in_selection_cut" || booking.status === "in_edit_polish") {
      const stageHeading =
        booking.status === "in_selection_cut"
          ? "🎬 *Status: Cutting & Scene Selection Started*"
          : "🎨 *Status: Editing, Color Grading & Polish in Progress*";
      const partsInfo =
        sop.totalCount > 0
          ? `\n• Progress: *${sop.doneCount}/${sop.totalCount} steps (${sop.percent}%)*` +
            (doneSteps.length > 0 ? `\n• Completed: ${doneSteps.slice(-3).join(", ")}` : "") +
            (activeStepTitle ? `\n• Currently Working On: *${activeStepTitle}*` : "")
          : "";
      return `${greeting}\n${stageHeading}\nYour project (*${booking.packageType}*) is actively being crafted by our editing team.${partsInfo}\n• Expected Delivery Date: *${booking.deliveryDate}*\n\nWe will share the Frame.io preview link once ready.${paymentSuffixEn}`;
    }

    if (booking.status === "preview_sent" || booking.status === "in_client_review") {
      const linkLine = booking.frameIoLink ? `\n🔗 *Preview Link:* ${booking.frameIoLink}` : "";
      return `${greeting}\n👀 *Status: Preview Link Shared (Review Window)*${linkLine}\nPlease review the cut and share your timecoded revision notes within 7 days so we can lock the final master.${paymentSuffixEn}`;
    }

    if (booking.status === "in_revision") {
      return `${greeting}\n✂️ *Status: Client Revisions in Progress (Round #${booking.revisionRound || 1})*\nOur editor is actively implementing your requested changes. Updated cut coming soon!${paymentSuffixEn}`;
    }

    if (booking.status === "ready_for_final") {
      const balAmt = payment.balanceDue > 0 ? payment.balanceDue : booking.pricing?.finalAmount || 0;
      const balLine =
        (includeFinancials || options?.includePaymentReminder) && balAmt > 0
          ? `\n• Remaining Balance Due: *${fmtMoney(balAmt)}*`
          : "";
      return `${greeting}\n✨ *Status: Final Master Ready for Release*${balLine}\nOnce the remaining balance is cleared, we will release the uncompressed 4K final download link immediately.`;
    }

    const linkLine = booking.frameIoLink ? `\n🔗 *Final Link:* ${booking.frameIoLink}` : "";
    const finalBalNotice =
      options?.includePaymentReminder && payment.balanceDue > 0
        ? `\n• Pending Balance: *${fmtMoney(payment.balanceDue)}*`
        : "";
    return `${greeting}\n✅ *Status: Final Project Delivered*${linkLine}${finalBalNotice}\nThank you for working with *RSE | Post Production House*!`;
  }

  // Gujarati (Default for Gujarat studios)
  const greetingGu = `નમસ્તે *${booking.studioOrClient || booking.coupleNames}* 🙏\n*RSE | Post Production* તરફથી પ્રોજેક્ટ અપડેટ (*${booking.code}* — ${booking.coupleNames}):\n`;

  if (options?.customNote) {
    return `${greetingGu}\n${options.customNote}${paymentSuffixGu}\n\nઆભાર — RSE | Post Production, Gandhinagar`;
  }

  if (booking.status === "new_deposit_pending") {
    const advTxt =
      includeFinancials || payment.advanceDue > 0
        ? `\n• 50% એડવાન્સ બાકી રકમ: *${fmtMoney(payment.advanceDue || booking.pricing?.advanceAmount || 0)}*`
        : "";
    return `${greetingGu}\n🟡 *સ્થિતિ: ૫૦% એડવાન્સ કન્ફર્મેશન બાકી*\nતમારો સ્લોટ (*${booking.slotDate}*) બુક કરેલ છે. એડવાન્સ પેમેન્ટ વેરિફાય થતાં જ પ્રોજેક્ટ તરત *ડેટા વેઇટિંગ* માં આગળ વધશે.${advTxt}\n\nકૃપા કરીને પેમેન્ટ સ્ક્રીનશૉટ મોકલશો.`;
  }

  if (booking.status === "awaiting_footage") {
    if (isSkipped) {
      return `${greetingGu}\n⚠️ *સ્થિતિ: સ્લોટ સ્કીપ / ડેટા માટે વેઇટિંગ*\nતમારી નક્કી કરેલી સ્લોટ તારીખ (*${booking.slotDate}*) આવી ગઈ છે, પરંતુ હજુ સુધી રૉ ફૂટેજ (ડેટા) અમને મળ્યો નથી. સ્ટુડિયો શેડ્યૂલ ન અટકે તે માટે આ કામ હાલ *ડેટા વેઇટિંગ* માં રાખ્યું છે.\n\nકૃપા કરીને વહેલી તકે Google Drive લિંક અથવા SSD કુરિયરની વિગત મોકલો એટલે નવો સ્લોટ તરત સેટ કરી દઈએ.${paymentSuffixGu}`;
    }
    const advLabelGu = payment.advancePaid
      ? "૫૦% પેમેન્ટ જમા · રૉ ફૂટેજ (ડેટા) ની રાહમાં"
      : "સ્લોટ બુક · રૉ ફૂટેજ (ડેટા) ની રાહમાં";
    return `${greetingGu}\n📂 *સ્થિતિ: ${advLabelGu}*\nતમારો એડિટિંગ સ્લોટ *${booking.slotDate}* છે (ટાર્ગેટ ડિલિવરી: *${booking.deliveryDate}*).\nકૃપા કરીને સમયસર કામ શરૂ થાય તે માટે Google Drive લિંક અથવા કુરિયર વિગતો શેર કરશો.${paymentSuffixGu}`;
  }

  if (booking.status === "in_selection_cut" || booking.status === "in_edit_polish") {
    const stageHeadingGu =
      booking.status === "in_selection_cut"
        ? "🎬 *સ્થિતિ: કટિંગ અને સિલેક્શન કામ શરૂ થઈ ગયું છે*"
        : "🎨 *સ્થિતિ: એડિટિંગ, કલર ગ્રેડિંગ અને પોલિશિંગ ચાલુ છે*";
    const partsInfo =
      sop.totalCount > 0
        ? `\n• કામની પ્રગતિ: *${sop.doneCount}/${sop.totalCount} ભાગ પૂર્ણ (${sop.percent}%)*` +
          (doneSteps.length > 0 ? `\n• પૂર્ણ થયેલ ભાગ: ${doneSteps.slice(-3).join(", ")}` : "") +
          (activeStepTitle ? `\n• હાલ ચાલુ ભાગ: *${activeStepTitle}*` : "")
        : "";
    return `${greetingGu}\n${stageHeadingGu}\nતમારું *${booking.packageType}* નું કામ અમારા એડિટર દ્વારા પૂરજોશમાં ચાલી રહ્યું છે.${partsInfo}\n• ડિલિવરી ટાર્ગેટ તારીખ: *${booking.deliveryDate}*\n\nતૈયાર થતાં જ પ્રિવ્યૂ લિંક શેર કરીશું.${paymentSuffixGu}`;
  }

  if (booking.status === "preview_sent" || booking.status === "in_client_review") {
    const linkLine = booking.frameIoLink ? `\n🔗 *પ્રિવ્યૂ લિંક:* ${booking.frameIoLink}` : "";
    return `${greetingGu}\n👀 *સ્થિતિ: પ્રિવ્યૂ ફાઇલ મોકલાઈ ગઈ છે*${linkLine}\nકૃપા કરીને ૭ દિવસની અંદર તમારા કરેક્શન / ફેરફાર જણાવી દેશો જેથી ફાઇનલ એક્સપોર્ટ તૈયાર કરી શકાય.${paymentSuffixGu}`;
  }

  if (booking.status === "in_revision") {
    return `${greetingGu}\n✂️ *સ્થિતિ: ક્લાયન્ટ કરેક્શન ચાલુ છે (રાઉન્ડ #${booking.revisionRound || 1})*\nતમારા જણાવેલા ફેરફારો પર એડિટર કામ કરી રહ્યા છે. અપડેટેડ પ્રિવ્યૂ ટૂંક સમયમાં મોકલીશું.${paymentSuffixGu}`;
  }

  if (booking.status === "ready_for_final") {
    const balAmt = payment.balanceDue > 0 ? payment.balanceDue : booking.pricing?.finalAmount || 0;
    const balLine =
      (includeFinancials || options?.includePaymentReminder) && balAmt > 0
        ? `\n• બાકી પેમેન્ટ: *${fmtMoney(balAmt)}*`
        : "";
    return `${greetingGu}\n✨ *સ્થિતિ: ફાઇનલ 4K માસ્ટર તૈયાર છે*${balLine}\nબાકી પેમેન્ટ ક્લિયર થતાં જ હાઇ-ક્વોલિટી ફાઇનલ લિંક તરત મોકલી આપીશું.`;
  }

  const linkLine = booking.frameIoLink ? `\n🔗 *ફાઇનલ લિંક:* ${booking.frameIoLink}` : "";
  const finalBalGu =
    options?.includePaymentReminder && payment.balanceDue > 0
      ? `\n• બાકી પેમેન્ટ: *${fmtMoney(payment.balanceDue)}*`
      : "";
  return `${greetingGu}\n✅ *સ્થિતિ: ફાઇનલ કામ ડિલિવર થઈ ગયું છે*${linkLine}${finalBalGu}\n*RSE | Post Production* સાથે જોડાવા બદલ ખૂબ ખૂબ આભાર!`;
}

/**
 * Checks whether a project has already had a WhatsApp status update logged today (IST).
 */
export function hasTodayWhatsAppUpdate(
  booking: Pick<Booking, "reminderHistory">,
  todayIst: string = getIstTodayString()
): boolean {
  if (!Array.isArray(booking.reminderHistory)) return false;
  return booking.reminderHistory.some(
    (r) =>
      r.channel === "whatsapp" &&
      typeof r.timestamp === "string" &&
      r.timestamp.startsWith(todayIst)
  );
}
