import { NextRequest, NextResponse } from "next/server";
import { Booking, SopStepStatus } from "@/types";
import { unauthorizedStudioResponse } from "@/lib/studioAuth";
import { resolveStudioActor } from "@/lib/studioServerAuth";
import { getBookingSopSteps, suggestBookingStatusFromSop } from "@/lib/sopWorkflow";
import {
  ParsedSopOperation,
  parseEditorWorkMessageDeterministic,
} from "@/lib/sopAiParser";

export async function POST(req: NextRequest) {
  const actor = await resolveStudioActor(req);
  if (!actor) {
    return unauthorizedStudioResponse();
  }

  try {
    const body = await req.json();
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    const explicitBookingId =
      typeof body?.bookingId === "string" && body.bookingId.trim()
        ? body.bookingId.trim()
        : undefined;
    const bookings: Booking[] = Array.isArray(body?.bookings) ? body.bookings : [];

    if (!message) {
      return NextResponse.json(
        { success: false, error: "કૃપા કરીને તમારા કામની અપડેટ લખો." },
        { status: 400 }
      );
    }

    // Always start with reliable deterministic Gujarati/English NLP parse
    const proposal = parseEditorWorkMessageDeterministic(message, bookings, explicitBookingId);

    // Optional live Gemini enrichment if GEMINI_API_KEY is configured AND deterministic confidence isn't high
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey && (!proposal.matched || proposal.confidence !== "high")) {
      try {
        const candidatePool = bookings
          .filter((b) => b.status !== "delivered_done")
          .slice(0, 20)
          .map((b) => ({
            id: b.id,
            code: b.code,
            coupleNames: b.coupleNames,
            studioOrClient: b.studioOrClient,
            steps: getBookingSopSteps(b).map((s) => ({ id: s.id, title: s.title, status: s.status })),
          }));

        const sysPrompt = `You parse Gujarati/Hinglish/English video-editor status updates for RSE Post Production into JSON ONLY.
Message: ${JSON.stringify(message)}
Available Projects: ${JSON.stringify(candidatePool)}
Return valid JSON: {"bookingId": string|null, "operations": [{"stepId": string, "nextStatus": "done"|"in_progress"|"stuck", "note"?: string}], "isStuckAlert": boolean}.`;

        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: sysPrompt }] }],
              generationConfig: { responseMimeType: "application/json" },
            }),
          }
        );
        if (gRes.ok) {
          const gJson = await gRes.json();
          const rawText = gJson?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (rawText) {
            const parsed = JSON.parse(rawText);
            const targetB = bookings.find((b) => b.id === (explicitBookingId || parsed?.bookingId));
            if (targetB && Array.isArray(parsed?.operations) && parsed.operations.length > 0) {
              const steps = getBookingSopSteps(targetB);
              const validOps: ParsedSopOperation[] = [];
              for (const op of parsed.operations) {
                const st = steps.find((s) => s.id === op.stepId);
                const nextStatus: SopStepStatus =
                  op.nextStatus === "done" || op.nextStatus === "in_progress" || op.nextStatus === "stuck"
                    ? op.nextStatus
                    : "done";
                if (st) {
                  validOps.push({
                    stepId: st.id,
                    stepTitle: st.title,
                    nextStatus,
                    note: typeof op.note === "string" ? op.note : nextStatus === "stuck" ? message : undefined,
                  });
                }
              }
              if (validOps.length > 0) {
                const simSteps = steps.map((s) => {
                  const m = validOps.find((v) => v.stepId === s.id);
                  return m ? { ...s, status: m.nextStatus } : s;
                });
                const isStuck = validOps.some((v) => v.nextStatus === "stuck");
                return NextResponse.json({
                  success: true,
                  proposal: {
                    matched: true,
                    confidence: "high",
                    bookingId: targetB.id,
                    bookingCode: targetB.code,
                    bookingLabel: `${targetB.code} · ${targetB.coupleNames} (${targetB.studioOrClient})`,
                    operations: validOps,
                    suggestedStatus: suggestBookingStatusFromSop(simSteps, targetB.status),
                    isStuckAlert: isStuck,
                    replyGujarati: validOps
                      .map((o) => `${o.nextStatus === "done" ? "✅" : o.nextStatus === "stuck" ? "⚠️" : "🔄"} ${o.stepTitle}`)
                      .join(" | "),
                    aiMode: "gemini_live",
                  },
                });
              }
            }
          }
        }
      } catch {
        // Silently fall back to deterministic parse
      }
    }

    return NextResponse.json({ success: true, proposal });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to parse editor message" },
      { status: 500 }
    );
  }
}
