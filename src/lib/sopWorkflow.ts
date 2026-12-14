import { Booking, BookingStatus, SopStep, SopTemplateKey } from "@/types";
import { isSameDayEditBooking } from "@/data/servicesData";

export interface SopTemplateDefinition {
  key: SopTemplateKey;
  label: string;
  steps: Array<{
    id: string;
    order: number;
    title: string;
    group: "prep" | "edit" | "delivery";
  }>;
}

export const SOP_TEMPLATES: Record<Exclude<SopTemplateKey, "custom">, SopTemplateDefinition> = {
  // A) રેગ્યુલર વેડિંગ / ટ્રેડિશનલ / ફૂલ ફિલ્મ
  regular_traditional: {
    key: "regular_traditional",
    label: "Regular / Traditional Film (Parts 1–4)",
    steps: [
      { id: "prep_data_req", order: 1, title: "ડેટા મંગાવવો (Data Requested)", group: "prep" },
      { id: "prep_server_copy", order: 2, title: "સર્વર પર ડેટા કોપી (Copied to Server)", group: "prep" },
      { id: "prep_songs", order: 3, title: "સોંગ & ટેસ્ટ કન્ફર્મ (Songs & Taste Asked)", group: "prep" },
      { id: "prep_project", order: 4, title: "પ્રોજેક્ટ બનાવવો & ઇમ્પોર્ટ (Project Setup)", group: "prep" },
      { id: "prep_cutting", order: 5, title: "કટિંગ & ઇવેન્ટ સોર્ટિંગ (Event-Wise Cut)", group: "prep" },
      { id: "part_1", order: 6, title: "પાર્ટ ૧ એડિટ (Part 1 Edit)", group: "edit" },
      { id: "part_2", order: 7, title: "પાર્ટ ૨ એડિટ (Part 2 Edit)", group: "edit" },
      { id: "part_3", order: 8, title: "પાર્ટ ૩ એડિટ (Part 3 Edit)", group: "edit" },
      { id: "part_4", order: 9, title: "પાર્ટ ૪ એડિટ (Part 4 Edit / If Needed)", group: "edit" },
      { id: "delivery_preview", order: 10, title: "પ્રિવ્યૂ લિંક મોકલવી (Preview Sent)", group: "delivery" },
      { id: "delivery_feedback", order: 11, title: "ક્લાયન્ટ કરેક્શન / અપ્રૂવલ (Client Feedback & Final)", group: "delivery" },
    ],
  },

  // B) ક્રિએટિવ વર્ક: હાઈલાઈટ, ટીઝર, શોર્ટ ફિલ્મ & રીલ્સ (Intro / Mid / Outro)
  creative_highlight: {
    key: "creative_highlight",
    label: "Creative (Highlight / Teaser / Reel · Intro-Mid-Outro)",
    steps: [
      { id: "prep_server_copy", order: 1, title: "ડેટા સેવ (Saved on Studio Server)", group: "prep" },
      { id: "prep_project", order: 2, title: "પ્રોજેક્ટ બનાવવો & ડેટા ઇમ્પોર્ટ", group: "prep" },
      { id: "creative_culling", order: 3, title: "સિલેક્શન, સ્પીચ શોધવી & કટિંગ", group: "prep" },
      { id: "creative_song", order: 4, title: "સોંગ & મ્યુઝિક ટ્રેક સિલેક્શન", group: "prep" },
      { id: "creative_intro", order: 5, title: "પાર્ટ ૧ — ઇન્ટ્રો (Intro · Creative Focus)", group: "edit" },
      { id: "creative_mid", order: 6, title: "પાર્ટ ૨ — મિડ પાર્ટ (Mid Part · Fast Flow)", group: "edit" },
      { id: "creative_outro", order: 7, title: "પાર્ટ ૩ — આઉટરો (Outro · Precision Finish)", group: "edit" },
      { id: "creative_polish", order: 8, title: "કલર ગ્રેડિંગ & સાઉન્ડ મિક્સ", group: "edit" },
      { id: "delivery_preview", order: 9, title: "પ્રિવ્યૂ લિંક મોકલવી (Preview Sent)", group: "delivery" },
      { id: "delivery_feedback", order: 10, title: "ક્લાયન્ટ કરેક્શન / અપ્રૂવલ (Client Feedback & Final)", group: "delivery" },
    ],
  },

  // C) સેમ ડે એડિટ (ઓન-સ્પોટ પરિસ્થિતિ મુજબ ફૂલ-ડે એક્સક્લુઝિવ)
  same_day_edit: {
    key: "same_day_edit",
    label: "Same Day Edit (On-Spot Dynamic Workflow)",
    steps: [
      { id: "sde_ingest", order: 1, title: "સ્પોટ પર ડેટા / કાર્ડ કોપી (On-Spot Ingest)", group: "prep" },
      { id: "sde_select", order: 2, title: "લાઇવ શોટ સિલેક્શન & સોંગ સિંક", group: "edit" },
      { id: "sde_edit", order: 3, title: "મેઈન SDE એડિટ, કલર & ઓડિયો", group: "edit" },
      { id: "sde_deliver", order: 4, title: "ફાઇનલ એક્સપોર્ટ & ઇવેન્ટ ડિલિવરી", group: "delivery" },
    ],
  },
};

export function detectSopTemplate(
  booking: Pick<Booking, "serviceId" | "serviceIds" | "packageType" | "sopTemplateKey">
): Exclude<SopTemplateKey, "custom"> {
  if (booking.sopTemplateKey && booking.sopTemplateKey !== "custom") {
    return booking.sopTemplateKey;
  }

  if (isSameDayEditBooking(booking)) {
    return "same_day_edit";
  }

  const sid = (booking.serviceId || "").toLowerCase();
  const pkg = (booking.packageType || "").toLowerCase();

  // Regular / Traditional / Full Film
  if (
    sid.includes("trad") ||
    sid.includes("full_film") ||
    sid.includes("doc_film") ||
    pkg.includes("traditional") ||
    pkg.includes("full film") ||
    pkg.includes("regular") ||
    pkg.includes("documentary film")
  ) {
    return "regular_traditional";
  }

  // Creative (Highlights, Teasers, Short Films, Reels, Insta Cuts, Corporate Promo)
  return "creative_highlight";
}

/**
 * Generates initial SOP checklist from the booking's workflow template.
 * Keeps steps clean while smartly reflecting already-progressed existing bookings.
 */
export function buildInitialSopSteps(
  booking: Pick<Booking, "serviceId" | "serviceIds" | "packageType" | "sopTemplateKey" | "status">
): { templateKey: Exclude<SopTemplateKey, "custom">; steps: SopStep[] } {
  const templateKey = detectSopTemplate(booking);
  const template = SOP_TEMPLATES[templateKey];

  const steps: SopStep[] = template.steps.map((s) => {
    let initialStatus: SopStep["status"] = "pending";

    if (booking.status === "delivered_done") {
      initialStatus = "done";
    } else if (
      booking.status === "preview_sent" ||
      booking.status === "in_client_review" ||
      booking.status === "ready_for_final"
    ) {
      initialStatus = s.id === "delivery_feedback" || s.id === "sde_deliver" ? "in_progress" : "done";
    } else if (booking.status === "in_revision") {
      initialStatus = s.id === "delivery_feedback" || s.id === "sde_deliver" ? "in_progress" : "done";
    } else if (booking.status === "in_edit_polish" && s.group === "prep") {
      initialStatus = "done";
    } else if (booking.status === "in_selection_cut" && s.order <= 2) {
      initialStatus = "done";
    }

    return {
      ...s,
      status: initialStatus,
    };
  });

  return { templateKey, steps };
}

export function getBookingSopSteps(booking: Booking): SopStep[] {
  if (Array.isArray(booking.sopSteps) && booking.sopSteps.length > 0) {
    return booking.sopSteps;
  }
  return buildInitialSopSteps(booking).steps;
}

export function summarizeSopProgress(booking: Booking): {
  templateKey: Exclude<SopTemplateKey, "custom">;
  templateLabel: string;
  doneCount: number;
  totalCount: number;
  percent: number;
  activeStep: SopStep | null;
  stuckSteps: SopStep[];
} {
  const templateKey = detectSopTemplate(booking);
  const steps = getBookingSopSteps(booking);
  const effectiveSteps = steps.filter((s) => s.status !== "na");
  const doneCount = effectiveSteps.filter((s) => s.status === "done").length;
  const totalCount = effectiveSteps.length || 1;
  const percent = Math.round((doneCount / totalCount) * 100);
  const stuckSteps = effectiveSteps.filter((s) => s.status === "stuck");
  const activeStep =
    stuckSteps[0] ||
    effectiveSteps.find((s) => s.status === "in_progress") ||
    effectiveSteps.find((s) => s.status === "pending") ||
    null;

  return {
    templateKey,
    templateLabel: SOP_TEMPLATES[templateKey].label,
    doneCount,
    totalCount,
    percent,
    activeStep,
    stuckSteps,
  };
}

/**
 * Recommends a Kanban BookingStatus transition based on updated SOP steps.
 */
export function suggestBookingStatusFromSop(
  steps: SopStep[],
  currentStatus: BookingStatus
): BookingStatus | null {
  if (currentStatus === "delivered_done") return null;

  const isDone = (id: string) => steps.some((s) => s.id === id && s.status === "done");
  const isFeedbackInProgress = steps.some(
    (s) => s.id === "delivery_feedback" && s.status === "in_progress"
  );

  if (isDone("delivery_feedback") || isDone("sde_deliver")) {
    return currentStatus === "ready_for_final" ? null : "ready_for_final";
  }
  if (isFeedbackInProgress) {
    return currentStatus === "in_revision" ? null : "in_revision";
  }
  if (
    isDone("delivery_preview") &&
    currentStatus !== "preview_sent" &&
    currentStatus !== "in_client_review" &&
    currentStatus !== "in_revision" &&
    currentStatus !== "ready_for_final"
  ) {
    return "preview_sent";
  }

  const editStartedOrDone = steps.some(
    (s) => s.group === "edit" && (s.status === "done" || s.status === "in_progress")
  );
  if (
    editStartedOrDone &&
    (currentStatus === "new_deposit_pending" ||
      currentStatus === "awaiting_footage" ||
      currentStatus === "in_selection_cut")
  ) {
    return "in_edit_polish";
  }

  const prepCuttingDone = steps.some(
    (s) =>
      (s.id === "prep_cutting" ||
        s.id === "creative_culling" ||
        s.id === "prep_project" ||
        s.id === "prep_server_copy" ||
        s.id === "sde_ingest") &&
      (s.status === "done" || s.status === "in_progress")
  );
  if (
    prepCuttingDone &&
    (currentStatus === "new_deposit_pending" || currentStatus === "awaiting_footage")
  ) {
    return "in_selection_cut";
  }

  return null;
}
