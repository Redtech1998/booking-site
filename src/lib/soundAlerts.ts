// Client-side Web Audio API chime generator + Desktop Notification helper

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export type SoundAlertKind = "booking" | "assign" | "link" | "default";

/**
 * Plays a crisp, pleasant multi-tone chime without relying on external audio files.
 */
export function playStudioNotificationSound(kind: SoundAlertKind = "default"): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes =
      kind === "booking"
        ? [523.25, 659.25, 783.99] // C5 - E5 - G5 (New booking / major event)
        : kind === "assign"
        ? [587.33, 880.0] // D5 - A5 (Task assigned)
        : kind === "link"
        ? [659.25, 987.77] // E5 - B5 (Work link / revision)
        : [523.25, 659.25]; // C5 - E5

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startTime = now + idx * 0.095;
      const duration = 0.24;

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(0.14, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.02);
    });
  } catch {
    // Ignore autoplay errors prior to user gesture
  }
}

export function showBrowserNotification(title: string, body: string): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  try {
    if (Notification.permission === "granted") {
      new Notification(title, { body, icon: "/rse-logo.png" });
    } else if (Notification.permission === "default") {
      Notification.requestPermission().then((perm) => {
        if (perm === "granted") {
          new Notification(title, { body, icon: "/rse-logo.png" });
        }
      });
    }
  } catch {
    // Ignore unsupported Notification contexts
  }
}
