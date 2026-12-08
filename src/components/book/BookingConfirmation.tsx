"use client";

import React from "react";
import Image from "next/image";
import { Booking } from "@/types";
import { MapPin, Check, Copy, ExternalLink, MessageSquare, PlusCircle, AlertCircle } from "lucide-react";

interface BookingConfirmationProps {
  confirmedBooking: Booking;
  emailWarning: string | null;
  copiedAddress: boolean;
  onCopyAddress: () => void;
  onBookAnotherSlot: () => void;
  googleMapsUrl: string;
  formatDisplayDate: (ymd: string) => string;
}

export default function BookingConfirmation({
  confirmedBooking,
  emailWarning,
  copiedAddress,
  onCopyAddress,
  onBookAnotherSlot,
  googleMapsUrl,
  formatDisplayDate,
}: BookingConfirmationProps) {
  return (
    <div className="bg-white border border-[#e5e5e5] rounded-[1.5rem] shadow-[0_4px_24px_rgba(0,0,0,0.08)] p-6 sm:p-10 max-w-2xl mx-auto text-center space-y-6 animate-step-fade">
      <div className="relative h-20 w-20 mx-auto">
        <Image
          src="/rse-logo.png"
          alt="RSE Post Production House"
          width={80}
          height={80}
          className="h-20 w-20 rounded-full object-contain shadow-md border-2 border-[#6b2e4c]/20"
        />
      </div>

      <div className="space-y-1">
        <span className="text-xs uppercase font-bold tracking-wider px-3 py-1 rounded-full bg-[#22c55e1a] text-[#166534] border border-[#22c55e4d]">
          Slot Reserved Successfully
        </span>
        <h2 className="font-['Montserrat',sans-serif] text-2xl sm:text-3xl font-bold text-[#0f0f10] pt-2">
          Booking Code:{" "}
          <span className="text-[#6b2e4c] font-mono">{confirmedBooking.code}</span>
        </h2>
        <p className="text-xs text-[#4a4a4a]">
          Your production slot has been locked and synced with our Gandhinagar Studio Board.
        </p>
      </div>

      {emailWarning && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-300 text-amber-950 p-3 rounded-xl text-xs flex items-start space-x-2 text-left"
        >
          <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <span>{emailWarning}</span>
        </div>
      )}

      <div className="bg-[#f8f8f8] border border-[#e5e5e5] rounded-xl p-5 text-left text-xs space-y-3">
        <div className="grid grid-cols-2 gap-4 pb-3 border-b border-[#e5e5e5]">
          <div>
            <span className="text-[10px] uppercase font-bold text-[#525252] block">Studio</span>
            <span className="font-bold text-[#0f0f10] text-sm">
              {confirmedBooking.studioOrClient}
            </span>
            <span className="text-[11px] text-[#525252] block">
              {confirmedBooking.city ? `${confirmedBooking.city}, ` : ""}
              {confirmedBooking.country || ""}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-[#525252] block">Project</span>
            <span className="font-bold text-[#0f0f10] text-sm">
              {confirmedBooking.coupleNames}
            </span>
            <span className="text-[11px] text-[#525252] font-mono block">
              {confirmedBooking.phone}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <span className="text-[10px] uppercase font-bold text-[#525252] block">
              Deliverables ({confirmedBooking.packagesList?.length || 1})
            </span>
            <span className="font-semibold text-[#0f0f10] block">
              {confirmedBooking.packageType}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-[#525252] block">Slot Date</span>
            <span className="font-mono font-bold text-[#6b2e4c]">
              {formatDisplayDate(confirmedBooking.slotDate)}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-[#525252] block">
              Delivery Due
            </span>
            <span className="font-mono font-bold text-[#166534]">
              {formatDisplayDate(confirmedBooking.deliveryDate)}
            </span>
          </div>
        </div>
      </div>

      {/* Payment Terms & Universal NDA Acknowledgment */}
      <div className="bg-[#f5e6cc]/30 border border-[#f5e6cc] rounded-xl p-4 text-left text-xs space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-bold text-[#6b2e4c]">Production & Payment Terms</span>
          <span className="badge bg-[#22c55e1a] text-[#166534] border border-[#22c55e4d] font-bold text-[11px] px-2.5 py-0.5 rounded-full">
            🔒 100% NDA Protected
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-[#4a4a4a]">
          <div className="bg-white p-2.5 rounded-lg border border-[#e5e5e5]">
            <span className="text-[#525252] block">Stage 1: Advance Deposit</span>
            <strong className="text-[#6b2e4c] font-bold">
              50% due upon WhatsApp invoice confirmation to start ingest
            </strong>
          </div>
          <div className="bg-white p-2.5 rounded-lg border border-[#e5e5e5]">
            <span className="text-[#525252] block">Stage 2: Final Balance</span>
            <strong className="text-[#0f0f10] font-bold">
              50% upon Frame.io sign-off & master delivery
            </strong>
          </div>
        </div>
        {!emailWarning && (
          <p className="text-[11px] text-[#525252]">
            Confirmation with project specs has been sent to{" "}
            <span className="font-mono font-bold text-[#0f0f10]">{confirmedBooking.email}</span>.
          </p>
        )}
      </div>

      {/* Courier / Porter Ingest Address Card */}
      {confirmedBooking.deliveryMethod === "courier" && (
        <div className="bg-[#f5e6cc]/40 border border-[#f5e6cc] rounded-xl p-4 text-left text-xs space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center space-x-1.5 font-bold text-[#6b2e4c]">
              <MapPin className="h-4 w-4 text-[#a83d5b]" />
              <span>Courier / Porter Dispatch Address:</span>
            </div>
            <button
              type="button"
              onClick={onCopyAddress}
              className="inline-flex items-center space-x-1 text-[11px] font-semibold px-3 py-1.5 rounded-lg bg-white border border-[#e5e5e5] text-[#4a4a4a] hover:border-[#6b2e4c] hover:text-[#6b2e4c] transition-all self-start sm:self-auto"
            >
              {copiedAddress ? (
                <>
                  <Check className="h-3 w-3 text-[#166534]" />
                  <span className="text-[#166534]">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copy Address for Porter / Courier</span>
                </>
              )}
            </button>
          </div>
          <div className="text-[11px] text-[#2a2a2a] leading-relaxed">
            <strong className="text-xs text-[#6b2e4c] block">RSE | Post Production House</strong>
            7th Floor, Radhe Infinity, 726, Raksha Shakti Cir, nr. Swaminarayan Dham, Urjanagar,
            Randesan, Gandhinagar, Gujarat – 382421
            <br />
            <span className="text-[#525252]">
              Media Ingest Contact: <strong>+91 93135 53726</strong> /{" "}
              <strong>+91 88663 23567</strong>
            </span>
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3 pt-2">
        <a
          href={
            confirmedBooking.whatsappGroupUrl ||
            `https://wa.me/919313553726?text=${encodeURIComponent(
              `Hello RSE Team, I have booked an editing slot! Booking Code: ${confirmedBooking.code} (${confirmedBooking.studioOrClient} - ${confirmedBooking.coupleNames}). Deliverables: ${confirmedBooking.packageType}.`
            )}`
          }
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center space-x-2 px-6 py-3 rounded-xl bg-[#166534] hover:bg-[#14532d] text-white font-semibold text-xs shadow-md transition-all"
        >
          <MessageSquare className="h-4 w-4" />
          <span>
            {confirmedBooking.whatsappGroupUrl
              ? "Open Studio WhatsApp Group"
              : "Connect on WhatsApp"}
          </span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>

        {confirmedBooking.deliveryMethod === "courier" && (
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center space-x-2 px-6 py-3 rounded-xl border-2 border-[#e5e5e5] bg-white hover:border-[#6b2e4c] text-[#0f0f10] font-semibold text-xs shadow-sm transition-all"
          >
            <MapPin className="h-4 w-4 text-[#6b2e4c]" />
            <span>Google Maps Location (For Driver / Porter)</span>
          </a>
        )}

        <button
          type="button"
          onClick={onBookAnotherSlot}
          className="inline-flex items-center justify-center space-x-2 px-6 py-3 rounded-xl border-2 border-[#6b2e4c] text-[#6b2e4c] hover:bg-[#6b2e4c] hover:text-[#f5e6cc] font-semibold text-xs transition-all"
        >
          <PlusCircle className="h-4 w-4" />
          <span>Book Another Slot</span>
        </button>
      </div>
    </div>
  );
}
