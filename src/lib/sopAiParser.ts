import { Booking, BookingStatus, SopStep, SopStepStatus } from "@/types";
import { getBookingSopSteps, suggestBookingStatusFromSop } from "@/lib/sopWorkflow";

export interface ParsedSopOperation {
  stepId: string;
  stepTitle: string;
  nextStatus: SopStepStatus;
  note?: string;
}

export interface ParsedWorkUpdateProposal {
  matched: boolean;
  confidence: "high" | "medium" | "low";
  bookingId?: string;
  bookingCode?: string;
  bookingLabel?: string;
  operations: ParsedSopOperation[];
  suggestedStatus?: BookingStatus | null;
  isStuckAlert: boolean;
  replyGujarati: string;
  aiMode: "studio_nlp" | "gemini_live";
  candidateBookings?: Array<{ id: string; code: string; coupleNames: string; studioOrClient: string }>;
}

const GUJARATI_DIGITS: Record<string, string> = {
  "૦": "0",
  "૧": "1",
  "૨": "2",
  "૩": "3",
  "૪": "4",
  "૫": "5",
  "૬": "6",
  "૭": "7",
  "૮": "8",
  "૯": "9",
};

function normalizeText(input: string): string {
  let out = (input || "").toLowerCase();
  for (const [gu, en] of Object.entries(GUJARATI_DIGITS)) {
    out = out.split(gu).join(en);
  }
  return out.replace(/\s+/g, " ").trim();
}

export function findBestMatchingBooking(
  message: string,
  bookings: Booking[]
): { booking: Booking | null; score: number; candidates: Booking[] } {
  const clean = normalizeText(message);
  const active = bookings.filter((b) => b.status !== "delivered_done");
  const pool = active.length > 0 ? active : bookings;

  let best: Booking | null = null;
  let bestScore = 0;
  const scored: Array<{ b: Booking; score: number }> = [];

  for (const b of pool) {
    let score = 0;
    const code = normalizeText(b.code || "");
    const codeTail = code.split("/").pop() || "";
    const couple = normalizeText(b.coupleNames || "");
    const studio = normalizeText(b.studioOrClient || "");

    if (code && clean.includes(code)) score += 100;
    else if (codeTail && codeTail.length >= 2 && new RegExp(`\\b0*${codeTail}\\b`).test(clean)) {
      score += 45;
    }

    if (couple && clean.includes(couple)) {
      score += 80;
    } else {
      const words = couple.split(/[\s&|,.-]+/).filter((w) => w.length >= 3);
      for (const w of words) {
        if (clean.includes(w)) score += 28;
      }
    }

    if (studio && clean.includes(studio)) {
      score += 65;
    } else {
      const studioWords = studio
        .split(/[\s&|,.-]+/)
        .filter((w) => w.length >= 3 && w !== "studio" && w !== "films" && w !== "photo");
      for (const w of studioWords) {
        if (clean.includes(w)) score += 22;
      }
    }

    if (score > 0) scored.push({ b, score });
    if (score > bestScore) {
      bestScore = score;
      best = b;
    }
  }

  // If editor only has 1 active project and didn't type a specific name, auto-select it gently
  if (!best && active.length === 1) {
    best = active[0];
    bestScore = 15;
  }

  const candidates = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((x) => x.b);

  return { booking: bestScore >= 15 ? best : null, score: bestScore, candidates };
}

function detectActionFromClause(clause: string): SopStepStatus {
  const c = normalizeText(clause);
  if (
    /અટક|અટવા|રાહ|નથી મળ|ખૂટે|પ્રોબ્લેમ|stuck|wait|block|issue|problem|hold/.test(c)
  ) {
    return "stuck";
  }
  if (/બાકી છે|બાકી રાખ|pending/.test(c)) {
    return "pending";
  }
  if (
    /ચાલુ|શરૂ|કરું છું|કરી રહ્યો|working|start|in progress|editing|બનાવું છું/.test(c)
  ) {
    return "in_progress";
  }
  if (
    /પૂરો|પૂરું|પૂરી|થયું|થઈ ગય|થઇ ગય|કમ્પ્લીટ|મૂકી દીધ|મોકલી|done|complete|finish|ready|ok|કોપી થ|સેવ થ|બનાવ્યું|બની ગય/.test(
      c
    )
  ) {
    return "done";
  }
  return "done";
}

function matchStepIdsInClause(clause: string, steps: SopStep[]): string[] {
  const c = normalizeText(clause);
  const matchedIds = new Set<string>();
  const hasStep = (id: string) => steps.some((s) => s.id === id);

  // Prep steps
  if (/(ડેટા|data|footage|ફૂટેજ).*(માંગ|request|ask)|રિકવેસ્ટ/.test(c) && hasStep("prep_data_req")) {
    matchedIds.add("prep_data_req");
  }
  if (/(સર્વર|server|કોપી|copy|સેવ|save|ઇન્જેસ્ટ|ingest)/.test(c)) {
    if (hasStep("prep_server_copy")) matchedIds.add("prep_server_copy");
    if (hasStep("sde_ingest")) matchedIds.add("sde_ingest");
  }
  if (/(સોંગ|મ્યુઝિક|ટ્રેક|ટેસ્ટ|song|music|track|bgm|audio.*select)/.test(c)) {
    if (hasStep("creative_song")) matchedIds.add("creative_song");
    if (hasStep("prep_songs")) matchedIds.add("prep_songs");
    if (hasStep("sde_select")) matchedIds.add("sde_select");
  }
  if (/(પ્રોજેક્ટ\s*(બનાવ|સેટ|setup|create)|ઇમ્પોર્ટ|import|timeline\s*setup)/.test(c)) {
    if (hasStep("prep_project")) matchedIds.add("prep_project");
  }
  if (/(કટિંગ|કટીંગ|સિલેક્શન|સ્પીચ|છૂટું|ઇવેન્ટ|culling|speech|sorting|cutting)/.test(c)) {
    if (hasStep("creative_culling")) matchedIds.add("creative_culling");
    if (hasStep("prep_cutting")) matchedIds.add("prep_cutting");
    if (hasStep("sde_select")) matchedIds.add("sde_select");
  }

  // Creative parts (Intro / Mid / Outro) & Regular parts (1..4)
  if (/(ઇન્ટ્રો|ઈન્ટ્રો|intro)/.test(c)) {
    if (hasStep("creative_intro")) matchedIds.add("creative_intro");
  }
  if (/(મિડ|મીંડ|મીડ|mid)/.test(c)) {
    if (hasStep("creative_mid")) matchedIds.add("creative_mid");
  }
  if (/(આઉટરો|આઉટ્રો|outro)/.test(c)) {
    if (hasStep("creative_outro")) matchedIds.add("creative_outro");
  }

  // Numbered parts (Part 1 / પહેલો પાર્ટ / પાર્ટ 1 .. Part 4)
  if (/(part[\s_-]*1|પાર્ટ[\s_-]*1|પહેલો પાર્ટ|પ્રથમ પાર્ટ|first part)/.test(c)) {
    if (hasStep("part_1")) matchedIds.add("part_1");
    else if (hasStep("creative_intro")) matchedIds.add("creative_intro");
  }
  if (/(part[\s_-]*2|પાર્ટ[\s_-]*2|બીજો પાર્ટ|second part)/.test(c)) {
    if (hasStep("part_2")) matchedIds.add("part_2");
    else if (hasStep("creative_mid")) matchedIds.add("creative_mid");
  }
  if (/(part[\s_-]*3|પાર્ટ[\s_-]*3|ત્રીજો પાર્ટ|third part)/.test(c)) {
    if (hasStep("part_3")) matchedIds.add("part_3");
    else if (hasStep("creative_outro")) matchedIds.add("creative_outro");
  }
  if (/(part[\s_-]*4|પાર્ટ[\s_-]*4|ચોથો પાર્ટ|fourth part)/.test(c)) {
    if (hasStep("part_4")) matchedIds.add("part_4");
  }

  // Polish, Color, Audio
  if (/(કલર|ગ્રેડ|સાઉન્ડ|મિક્સ|પોલિશ|color|grade|grading|sound|polish|sfx)/.test(c)) {
    if (hasStep("creative_polish")) matchedIds.add("creative_polish");
    if (hasStep("sde_edit")) matchedIds.add("sde_edit");
  }

  // Preview / Delivery
  if (/(પ્રિવ્યૂ|પ્રિવ્યુ|preview|frame\.io|ફ્રેમ|મોકલ|રિવ્યુ)/.test(c)) {
    if (hasStep("delivery_preview")) matchedIds.add("delivery_preview");
    if (hasStep("sde_deliver")) matchedIds.add("sde_deliver");
  }
  if (/(કરેક્શન|રિવિઝન|ફાઇનલ|અપ્રૂવ|revision|feedback|final|માસ્ટર)/.test(c)) {
    if (hasStep("delivery_feedback")) matchedIds.add("delivery_feedback");
    if (hasStep("sde_deliver")) matchedIds.add("sde_deliver");
  }

  return Array.from(matchedIds);
}

/**
 * Parses an editor's natural-language progress note into deterministic SOP updates.
 */
export function parseEditorWorkMessageDeterministic(
  message: string,
  bookings: Booking[],
  explicitBookingId?: string
): ParsedWorkUpdateProposal {
  const { booking: matchedByText, score, candidates } = explicitBookingId
    ? {
        booking: bookings.find((b) => b.id === explicitBookingId) || null,
        score: 100,
        candidates: [],
      }
    : findBestMatchingBooking(message, bookings);

  if (!matchedByText) {
    return {
      matched: false,
      confidence: "low",
      operations: [],
      isStuckAlert: false,
      replyGujarati:
        "કયા પ્રોજેક્ટ માટે અપડેટ છે તે સ્પષ્ટ સમજાયું નથી. કૃપા કરીને પ્રોજેક્ટ કોડ (જેમ કે RSE/DEC/001) અથવા કપલ/સ્ટુડિયોનું નામ લખો (અથવા નીચેથી પ્રોજેક્ટ પસંદ કરો).",
      aiMode: "studio_nlp",
      candidateBookings: (candidates.length > 0 ? candidates : bookings.slice(0, 4)).map((b) => ({
        id: b.id,
        code: b.code,
        coupleNames: b.coupleNames,
        studioOrClient: b.studioOrClient,
      })),
    };
  }

  const currentSteps = getBookingSopSteps(matchedByText);
  // Split multi-clause sentences (e.g. "પાર્ટ 1 પૂરો, હવે પાર્ટ 2 શરૂ" or "પ્રિવ્યૂ મોકલી દીધો ફાઇનલ બાકી")
  const clauses = message
    .split(/[,;\n]| અને હવે | અને | હવે | પણ | but | and /i)
    .map((s) => s.trim())
    .filter(Boolean);

  const opMap = new Map<string, ParsedSopOperation>();

  for (const clause of clauses.length > 0 ? clauses : [message]) {
    const ids = matchStepIdsInClause(clause, currentSteps);
    if (ids.length === 0) continue;
    const status = detectActionFromClause(clause);
    for (const stepId of ids) {
      const def = currentSteps.find((s) => s.id === stepId);
      if (!def) continue;
      opMap.set(stepId, {
        stepId,
        stepTitle: def.title,
        nextStatus: status,
        note: status === "stuck" ? message.trim() : undefined,
      });
    }
  }

  // Fallback: if no specific step keyword matched, look for whole-message stuck/done against current active/next step
  if (opMap.size === 0) {
    const fallbackStatus = detectActionFromClause(message);
    const active =
      currentSteps.find((s) => s.status === "in_progress") ||
      currentSteps.find((s) => s.status === "pending");
    if (active) {
      opMap.set(active.id, {
        stepId: active.id,
        stepTitle: active.title,
        nextStatus: fallbackStatus,
        note: fallbackStatus === "stuck" ? message.trim() : undefined,
      });
    }
  }

  const operations = Array.from(opMap.values());
  const simulatedSteps = currentSteps.map((s) => {
    const op = opMap.get(s.id);
    return op ? { ...s, status: op.nextStatus } : s;
  });

  const suggestedStatus = suggestBookingStatusFromSop(simulatedSteps, matchedByText.status);
  const isStuckAlert = operations.some((o) => o.nextStatus === "stuck");

  if (operations.length === 0) {
    return {
      matched: false,
      confidence: "low",
      bookingId: matchedByText.id,
      bookingCode: matchedByText.code,
      bookingLabel: `${matchedByText.code} · ${matchedByText.coupleNames}`,
      operations: [],
      isStuckAlert: false,
      replyGujarati: `પ્રોજેક્ટ ${matchedByText.code} (${matchedByText.coupleNames}) મળ્યો છે, પણ કયો SOP પાર્ટ અપડેટ કરવો તે સમજાયું નથી (દા.ત. "ઇન્ટ્રો પૂરો", "પાર્ટ ૧ પૂરો", અથવા "કટિંગ ચાલુ").`,
      aiMode: "studio_nlp",
    };
  }

  const summaryParts = operations.map((op) => {
    const icon = op.nextStatus === "done" ? "✅" : op.nextStatus === "stuck" ? "⚠️" : "🔄";
    const lbl =
      op.nextStatus === "done" ? "પૂર્ણ" : op.nextStatus === "stuck" ? "અટકેલ" : "ચાલુ";
    return `${icon} ${op.stepTitle} → ${lbl}`;
  });

  return {
    matched: true,
    confidence: score >= 45 ? "high" : "medium",
    bookingId: matchedByText.id,
    bookingCode: matchedByText.code,
    bookingLabel: `${matchedByText.code} · ${matchedByText.coupleNames} (${matchedByText.studioOrClient})`,
    operations,
    suggestedStatus,
    isStuckAlert,
    replyGujarati: summaryParts.join(" | "),
    aiMode: "studio_nlp",
  };
}
