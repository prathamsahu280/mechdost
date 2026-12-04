/**
 * The Coins moment "arm" and memory (founder 2026-12-04, coins v3 variant 4; spec 20). The coin rolls once per part,
 * the first time the customer sees a delivered part that earned coins; a reload shows the settled rows. Sound plays
 * only when the moment follows the customer's own tap on this page that delivered the order: `armCoinsMoment(code)`
 * runs synchronously in that tap (browsers allow audio only from a gesture) and the card claims it. A delivery seen
 * from the 30-second refresh or on a later visit is silent. The Sound switch is the receipt's (`md-sound`).
 * Tiny: it ships with the order page; the motion and sound voices live in the lazy `coins-engine`.
 */
import { reducedMotion, slowDevice, soundOn } from '@/lib/receipt/arm';

const SHOWN_KEY = 'md-coins-shown';
const MAX_SHOWN = 100;
const MAX_AGE_MS = 60_000; // the delivery the tap caused shows up within a refresh or two

interface Arm {
  at: number;
  ctx: AudioContext | null;
  code: string;
  claimed: boolean;
}

let arm: Arm | null = null;

type AudioCtor = new () => AudioContext;

/** Reduced motion, Save-Data or a 2 GB phone: the settled card, no motion, no sound (design system). */
export const stillDevice = (): boolean => reducedMotion() || slowDevice();

function closeCtx(ctx: AudioContext | null) {
  if (ctx) void ctx.close().catch(() => undefined);
}

/** Call synchronously in a tap handler that delivers this order (before any await). */
export function armCoinsMoment(code: string, now = Date.now()): void {
  closeCtx(arm?.ctx ?? null);
  arm = null;
  if (typeof window === 'undefined' || stillDevice() || !soundOn()) return;
  const w = window as Window & { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return;
  try {
    // Mix with the customer's music instead of stopping it (Safari 16.4+).
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
    const ctx = new Ctor();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const mine: Arm = { at: now, ctx, code, claimed: false };
    arm = mine;
    // No card claimed it (nothing earned on this delivery): free the audio instead of keeping it open.
    window.setTimeout(() => {
      if (arm === mine && !mine.claimed) {
        closeCtx(mine.ctx);
        arm = null;
      }
    }, MAX_AGE_MS);
  } catch {
    arm = null;
  }
}

/** The card asks once: the audio context of a fresh tap on this very order, else null (silent). */
export function claimCoinsMoment(code: string, now = Date.now()): { ctx: AudioContext | null } {
  if (arm?.code !== code) return { ctx: null };
  if (now - arm.at > MAX_AGE_MS) {
    closeCtx(arm.ctx);
    arm = null;
    return { ctx: null };
  }
  arm.claimed = true;
  return { ctx: arm.ctx };
}

/** The roll ended or the card left: free the audio; this order never sounds again without a new tap. */
export function releaseCoinsMoment(code: string): void {
  if (arm?.code !== code) return;
  closeCtx(arm.ctx);
  arm = null;
}

function shownList(): string[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(SHOWN_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Has this part's coin already rolled on this device? */
export function coinsMomentShown(partCode: string): boolean {
  if (typeof window === 'undefined') return false;
  return shownList().includes(partCode);
}

/** Remember it at the start of the roll, so a reload mid-roll shows the settled card. */
export function markCoinsMomentShown(partCode: string): void {
  const list = shownList().filter((c) => c !== partCode);
  list.push(partCode);
  try {
    window.localStorage.setItem(SHOWN_KEY, JSON.stringify(list.slice(-MAX_SHOWN)));
  } catch {
    /* private mode: it may roll again next time */
  }
}

/** Does the coin roll? Admin switch on, coins still on the way, not rolled before, and a device that gets motion. */
export function coinsMomentPlays(input: {
  switchOn: boolean;
  pendingCoins: number;
  shown: boolean;
}): boolean {
  return input.switchOn && input.pendingCoins > 0 && !input.shown && !stillDevice();
}
