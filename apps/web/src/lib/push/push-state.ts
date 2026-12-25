/**
 * What this browser can do about push, and the little the website remembers about it (spec 10, design 2026-11-15).
 * Pure and light: it never imports the Firebase library (that is `enable-push.ts`, loaded only after "Turn on", spec 16).
 */

/** Public Firebase web push settings (Q103). Until both are set the "Turn on" card stays hidden and the bell still works. */
export const PUSH_VAPID_KEY = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ?? '';
export const PUSH_SENDER_ID = process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '';
export const PUSH_CONFIGURED =
  process.env.NEXT_PUBLIC_AUTH_MODE === 'firebase' && PUSH_VAPID_KEY !== '' && PUSH_SENDER_ID !== '';

export type PushEnvironment =
  /** No notifications, service workers or push in this browser. */
  | 'unsupported'
  /** iPhone/iPad Safari: push works only once the site is on the Home Screen. */
  | 'ios-needs-home-screen'
  /** The person said no in the browser; only the browser's site settings can undo it. */
  | 'denied'
  | 'granted'
  /** Not asked yet. */
  | 'default';

export interface PushProbe {
  userAgent: string;
  maxTouchPoints: number;
  /** Running as an installed app (Home Screen). */
  standalone: boolean;
  hasNotification: boolean;
  hasPushManager: boolean;
  hasServiceWorker: boolean;
  permission: 'default' | 'denied' | 'granted' | null;
}

const isIos = (p: PushProbe) =>
  /iPad|iPhone|iPod/.test(p.userAgent) || (p.userAgent.includes('Macintosh') && p.maxTouchPoints > 1);

export function pushEnvironment(p: PushProbe): PushEnvironment {
  if (isIos(p) && !p.standalone) return 'ios-needs-home-screen';
  if (!p.hasNotification || !p.hasPushManager || !p.hasServiceWorker || p.permission === null)
    return 'unsupported';
  return p.permission;
}

/** Reads the real browser (client only). */
export function probeBrowser(): PushProbe {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: nav.userAgent,
    maxTouchPoints: nav.maxTouchPoints,
    standalone: nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches,
    hasNotification: 'Notification' in window,
    hasPushManager: 'PushManager' in window,
    hasServiceWorker: 'serviceWorker' in navigator,
    permission: 'Notification' in window ? Notification.permission : null,
  };
}

const SNOOZE_KEY = 'md.push.snoozeUntil';
const DEVICE_KEY = 'md.push.deviceId';
/** Both set by `leftover.ts` and `in-doubt.ts`: the subscription here must go; and whose it is, when that is in doubt. */
const STOP_KEY = 'md.push.stop';
const OWNER_KEY = 'md.push.of';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the card simply shows again next visit.
  }
};

/** "Not now" hides the card until this moment (days from the admin setting). */
export const snoozeUntilFrom = (now: number, days: number): number => now + days * 86_400_000;
export const isSnoozed = (raw: string | null, now: number): boolean => {
  const until = Number(raw);
  return raw !== null && Number.isFinite(until) && until > now;
};

export const pushSnoozed = (now = Date.now()): boolean => isSnoozed(read(SNOOZE_KEY), now);
export const snoozePush = (days: number, now = Date.now()) => {
  write(SNOOZE_KEY, String(snoozeUntilFrom(now, days)));
};
export const clearPushSnooze = () => {
  write(SNOOZE_KEY, null);
};
export const savedPushDeviceId = (): string | null => read(DEVICE_KEY);
export const savePushDeviceId = (id: string | null) => {
  write(DEVICE_KEY, id);
  // Turned on (or off) by whoever is here now: what was in doubt before is settled, and a stop still waiting must not hit it.
  write(OWNER_KEY, null);
  if (id !== null) write(STOP_KEY, null);
};
export const pushStopWanted = (): boolean => read(STOP_KEY) === '1';
/**
 * While push is being turned on a noted stop waits, so that it cannot hit the new subscription. The note stays: only a finished
 * turn-on takes it away ({@link savePushDeviceId}); a failed one, or the next page after this one closed, takes the stop up.
 */
export const pausePushStop = () => {
  if (read(STOP_KEY) !== null) write(STOP_KEY, 'paused');
};
export const pushStopped = () => {
  write(STOP_KEY, null);
};

/*
 * The soft-ask sheet's memory (founder 2026-12-21, spec 10 "Notification soft-ask"). Only on this device, like the snooze
 * above: how many times "Not now" was tapped, and whether the sheet was ever shown (the account-page moment is only for
 * a person who has not met it after an order or a booking).
 */
const SOFTASK_DISMISSED_KEY = 'md.push.softaskDismissed';
const SOFTASK_SHOWN_KEY = 'md.push.softaskShown';

/** After this many "Not now" answers the sheet stops asking for this long. */
export const SOFTASK_REST_DAYS = 90;
/** Wait after the page settles before the sheet opens (ms). */
export const SOFTASK_DELAY_MS = 1500;

export type SoftAskMoment = 'order' | 'booking' | 'account' | 'general';

/** What one more "Not now" does: the new count and how many days the sheet stays away. Pure. */
export function nextDismissal(
  count: number,
  maxDismiss: number,
  snoozeDays: number,
): { count: number; restDays: number } {
  const next = Math.max(0, Math.floor(count)) + 1;
  // The second (admin-set) "Not now" ends the asking for 90 days; the count then starts over for the next season.
  return next >= maxDismiss
    ? { count: 0, restDays: SOFTASK_REST_DAYS }
    : { count: next, restDays: snoozeDays };
}

/**
 * Whether this device could be shown the sheet at this moment (the cheap, synchronous half; the admin switch and the
 * signed-in check come from the API afterwards). Never for guests is the API half. Pure.
 */
export function softAskEligible(args: {
  configured: boolean;
  env: PushEnvironment;
  enabled: boolean;
  snoozed: boolean;
  moment: SoftAskMoment;
  shownBefore: boolean;
}): boolean {
  if (!args.configured || args.snoozed || args.enabled) return false;
  if (args.env !== 'default' && args.env !== 'ios-needs-home-screen') return false;
  // The account page is the fallback: only for a person who has not met the sheet after an order or a booking.
  return args.moment !== 'account' || !args.shownBefore;
}

export const softAskDismissedCount = (): number => {
  const n = Number(read(SOFTASK_DISMISSED_KEY));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
export const setSoftAskDismissedCount = (n: number) => {
  write(SOFTASK_DISMISSED_KEY, n > 0 ? String(n) : null);
};
export const softAskShownBefore = (): boolean => read(SOFTASK_SHOWN_KEY) === '1';
export const markSoftAskShown = () => {
  write(SOFTASK_SHOWN_KEY, '1');
};

/**
 * The general (engagement) moment: has this visit shown enough interest? Both the page views and the visible seconds must be
 * reached, or a second visit within 7 days with at least two page views. Pure; the numbers are admin settings.
 */
export function engagementReached(args: {
  pages: number;
  seconds: number;
  returning: boolean;
  minPages: number;
  minSeconds: number;
}): boolean {
  if (args.returning && args.pages >= 2) return true;
  return args.pages >= args.minPages && args.seconds >= args.minSeconds;
}
/** A visit counts as a second visit when the last one began less than this long ago (and the session is new). */
export const SOFTASK_RETURN_WINDOW_MS = 7 * 86_400_000;

/** A click on a modal `<dialog>` is a backdrop click only when the point lies outside the dialog's box (its own padding is inside). Pure. */
export function clickOutsideBox(
  x: number,
  y: number,
  box: { left: number; right: number; top: number; bottom: number },
): boolean {
  return x < box.left || x > box.right || y < box.top || y > box.bottom;
}

/**
 * What a close does to the memory. "Got it" on the Add-to-Home-Screen help is not a refusal: it keeps the count and uses the
 * normal snooze only (no 90-day rest). Every "Not now", Esc and backdrop close counts. Pure.
 */
export function dismissalFor(
  how: 'not_now' | 'esc' | 'backdrop' | 'ios_done',
  count: number,
  maxDismiss: number,
  snoozeDays: number,
): { count: number; restDays: number } {
  if (how === 'ios_done') return { count: Math.max(0, Math.floor(count)), restDays: snoozeDays };
  return nextDismissal(count, maxDismiss, snoozeDays);
}
