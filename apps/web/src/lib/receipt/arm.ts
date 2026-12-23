/**
 * The receipt "arm" (decision 2026-12-04, receipt A). The print and its sound follow only the customer's own
 * Place-order tap: `armReceipt()` runs synchronously inside that tap (browsers allow audio only from a gesture) and
 * the success screen `claimReceipt(code)`s it. A reload, the back button or a pasted `?new=1` link finds no arm, so
 * the receipt simply appears, silently. Tiny and dependency-free: it ships with the checkout's submit path; the sound voices and
 * the motion live in the lazy `receipt-engine`.
 */

const SOUND_KEY = 'md-sound';
const MAX_AGE_MS = 15 * 60_000; // a slow online payment still counts as the same tap

interface Arm {
  at: number;
  ctx: AudioContext | null;
  code: string | null;
}

let arm: Arm | null = null;

type AudioCtor = new () => AudioContext;

function win(): (Window & { webkitAudioContext?: AudioCtor }) | null {
  return typeof window === 'undefined' ? null : window;
}

export function reducedMotion(): boolean {
  try {
    return win()?.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

/** Save-Data or a 2 GB phone: the receipt simply appears (design system "Who gets heavy motion"). */
export function slowDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  return nav.connection?.saveData === true || (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2);
}

function stored(): string | null {
  try {
    return win()?.localStorage.getItem(SOUND_KEY) ?? null;
  } catch {
    return null;
  }
}

/** The Sound switch, remembered on this device; unset = on, except with reduced motion. */
export function soundOn(): boolean {
  const pref = stored();
  return pref === 'on' || (pref === null && !reducedMotion());
}

export function setSoundOn(on: boolean): void {
  try {
    win()?.localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    /* private mode: the choice lasts for this page only */
  }
}

function closeCtx(ctx: AudioContext | null) {
  if (ctx) void ctx.close().catch(() => undefined);
}

/** Call synchronously in the Place-order / Pay tap handler, before any await. */
export function armReceipt(now = Date.now()): void {
  closeCtx(arm?.ctx ?? null);
  const w = win();
  const still = reducedMotion() || slowDevice();
  let ctx: AudioContext | null = null;
  if (w && !still && soundOn()) {
    const Ctor = (w as { AudioContext?: AudioCtor }).AudioContext ?? w.webkitAudioContext;
    if (Ctor) {
      try {
        // Mix with the customer's music instead of stopping it (Safari 16.4+).
        const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
        if (session) session.type = 'ambient';
        ctx = new Ctor();
        if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
      } catch {
        ctx = null;
      }
    }
  }
  arm = still ? null : { at: now, ctx, code: null };
}

/**
 * The success screen asks once per order. The same code may ask again (React strict mode, a re-render); any other
 * code, an old tap or no tap at all gets the still receipt.
 */
export function claimReceipt(code: string, now = Date.now()): { animate: boolean; ctx: AudioContext | null } {
  if (!arm) return { animate: false, ctx: null };
  if (now - arm.at > MAX_AGE_MS) {
    closeCtx(arm.ctx);
    arm = null;
    return { animate: false, ctx: null };
  }
  if (arm.code !== null && arm.code !== code) return { animate: false, ctx: null };
  arm.code = code;
  return { animate: true, ctx: arm.ctx };
}

/** The print has ended (or was skipped): free the audio and never print this order again on this page. */
export function releaseReceipt(code: string): void {
  if (arm?.code !== code) return;
  closeCtx(arm.ctx);
  arm = null;
}
