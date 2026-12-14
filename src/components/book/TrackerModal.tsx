"use client";

import React, { useEffect, useState } from "react";
import { Search, Phone, ExternalLink, RefreshCw, X } from "lucide-react";

export interface TrackedBookingResult {
  code: string;
  status: string;
  coupleNames: string;
  studioOrClient: string;
  slotDate: string;
  deliveryDate: string;
  packageType?: string;
  whatsappGroupUrl?: string;
  frameIoLink?: string;
}

interface TrackerModalProps {
  isOpen: boolean;
  onClose: () => void;
  formatDisplayDate: (ymd: string) => string;
}

export default function TrackerModal({
  isOpen,
  onClose,
  formatDisplayDate,
}: TrackerModalProps) {
  const [trackerQuery, setTrackerQuery] = useState("");
  const [trackedBooking, setTrackedBooking] = useState<TrackedBookingResult | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleTrackOrder = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = trackerQuery.trim();
    if (!q) return;

    setIsSearching(true);
    setSearchError(null);
    setHasSearched(false);

    try {
      const res = await fetch("/api/bookings/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSearchError(data?.error || "Unable to search right now.");
        setTrackedBooking(null);
      } else {
        setTrackedBooking(data?.booking || null);
      }
      setHasSearched(true);
    } catch (_) {
      setSearchError("Network error while tracking. Please try again.");
      setTrackedBooking(null);
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tracker-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#e5e5e5] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#e5e5e5] pb-3">
          <h2
            id="tracker-modal-title"
            className="font-['Montserrat',sans-serif] text-sm font-bold text-[#6b2e4c] flex items-center space-x-1.5"
          >
            <Search className="h-4 w-4 text-[#a83d5b]" />
            <span>Track Project Status</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close project tracker"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-[#525252] hover:text-[#0f0f10] rounded-lg hover:bg-[#f5f5f5] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleTrackOrder} className="space-y-2">
          <label htmlFor="tracker-query-input" className="text-xs text-[#4a4a4a] block">
            Enter your exact Booking Code (e.g. RSE/NOV/029) or registered WhatsApp number:
          </label>
          <div className="flex space-x-2">
            <input
              id="tracker-query-input"
              type="text"
              placeholder="RSE/NOV/029 or +91 98250..."
              value={trackerQuery}
              onChange={(e) => {
                setTrackerQuery(e.target.value);
                setHasSearched(false);
                setSearchError(null);
              }}
              className="border-2 border-[#e5e5e5] focus:border-[#6b2e4c] focus-visible:ring-2 focus-visible:ring-[#6b2e4c]/30 rounded-lg px-3 py-2 text-base sm:text-xs font-mono flex-1 outline-none"
            />
            <button
              type="submit"
              disabled={isSearching || trackerQuery.trim().length < 3}
              className="px-4 py-2 rounded-lg bg-[#6b2e4c] hover:bg-[#a83d5b] text-[#f5e6cc] font-semibold text-xs disabled:opacity-50 inline-flex items-center space-x-1"
            >
              {isSearching ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <span>Track</span>}
            </button>
          </div>
        </form>

        <div aria-live="polite">
          {searchError && (
            <p className="text-xs text-[#991b1b] bg-red-50 border border-red-200 rounded-lg p-2.5">
              {searchError}
            </p>
          )}

          {trackedBooking ? (
            <div className="bg-[#f8f8f8] border border-[#e5e5e5] rounded-xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-[#6b2e4c] text-sm">
                  {trackedBooking.code}
                </span>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-white border border-[#e5e5e5] text-[#2a2a2a]">
                  {trackedBooking.status.replace(/_/g, " ")}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] text-[#4a4a4a]">
                <div>
                  <span className="text-[#525252] block">Project:</span>
                  <strong className="text-[#0f0f10]">{trackedBooking.coupleNames}</strong>
                </div>
                <div>
                  <span className="text-[#525252] block">Studio:</span>
                  <strong className="text-[#0f0f10]">{trackedBooking.studioOrClient}</strong>
                </div>
                <div>
                  <span className="text-[#525252] block">Slot Date:</span>
                  <strong className="font-mono text-[#0f0f10]">
                    {formatDisplayDate(trackedBooking.slotDate)}
                  </strong>
                </div>
                <div>
                  <span className="text-[#525252] block">Guaranteed Delivery:</span>
                  <strong className="font-mono text-[#166534]">
                    {formatDisplayDate(trackedBooking.deliveryDate)}
                  </strong>
                </div>
              </div>

              {trackedBooking.whatsappGroupUrl && /^https?:\/\//i.test(trackedBooking.whatsappGroupUrl) && (
                <div className="pt-2 border-t border-[#e5e5e5]">
                  <a
                    href={trackedBooking.whatsappGroupUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-[#166534] font-bold hover:underline inline-flex items-center space-x-1"
                  >
                    <Phone size={13} />
                    <span>Open Studio WhatsApp Group</span>
                  </a>
                </div>
              )}

              {trackedBooking.frameIoLink && /^https?:\/\//i.test(trackedBooking.frameIoLink) && (
                <div className="pt-2 border-t border-[#e5e5e5]">
                  <a
                    href={trackedBooking.frameIoLink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-[#6b2e4c] font-bold hover:underline inline-flex items-center space-x-1"
                  >
                    <span>Open Frame.io Preview Link (7-Day Revision)</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
            </div>
          ) : hasSearched && !searchError ? (
            <p className="text-xs text-[#525252] text-center py-2">
              No active project found with this code or registered phone number.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
