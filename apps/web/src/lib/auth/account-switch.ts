/**
 * Site-wide account switch (not only the Mechanic Network): payments, sign-in, caches and listeners all use it. The
 * Mechanic Network's owner bits live in `lib/ustaad/social-owner.ts`, which calls `noteAccount` from here.
 */
/**
 * Another person in the same page load (A, then B; also A, signed out, then B; also through another tab's storage
 * event) gets one full page load: every in-memory cache and every component's state of A is gone at once. Guest to
 * sign-in, the same person again, token refresh and tab focus never reload. The last signed-in account lives only in
 * memory, so a page load starts with none (no loop). On the sign-in and sign-up routes nothing reloads (a multi-step
 * sign-up must keep its place): only a flag is set, and the code that leaves them uses a hard navigation.
 *
 * The reload can wait (a payment), so the page is also hidden at once (`<html data-account-switched>`, globals.css):
 * after another account appears, nothing of the earlier one is on screen, whatever cache or late answer draws it.
 */
let lastAccount: string | null = null;
let switched = false;
const SIGN_IN_ROUTE = /^(\/hi)?\/(login|auth)(\/|$)/;
/** Two reloads of one tab are at least this far apart (two tabs can never reload each other for ever). */
const RELOAD_GAP_MS = 10_000;

/** True once another account appeared in this page load: leaving the sign-in routes then uses a hard navigation. */
export const accountSwitchPending = (): boolean => switched;

let reloadScheduled = false;

let hidden = false;

/**
 * Before the next paint: nothing of the earlier account stays on screen. Not on the sign-in routes, which show nothing
 * of an account and must keep their place. The payment window stays visible (globals.css).
 */
function hidePage(): void {
  if (hidden || SIGN_IN_ROUTE.test(location.pathname)) return;
  const root = document.documentElement as HTMLElement | undefined;
  if (!root) return;
  hidden = true;
  root.setAttribute('data-account-switched', '');
}

/** One full load, never closer than RELOAD_GAP_MS to the last one of this tab: sooner is deferred, never dropped. */
function reloadSoon(): void {
  if (reloadScheduled) return;
  reloadScheduled = true;
  let wait = 0;
  try {
    // A stamp in the future (clock change) counts as expired.
    const since = Date.now() - Number(sessionStorage.getItem('md-switch-reload'));
    wait = since >= 0 && since < RELOAD_GAP_MS ? RELOAD_GAP_MS - since : 0;
    sessionStorage.setItem('md-switch-reload', String(Date.now() + wait));
  } catch {
    // Storage blocked: the page load below still starts with no remembered account.
  }
  setTimeout(() => {
    location.reload();
  }, wait);
}

/** Typing counts for this long; the reload never waits longer than TYPING_CAP_MS in total. */
const TYPING_MS = 30_000;
const TYPING_CAP_MS = 120_000;
/** A payment that never settles holds the reload for this long at most (from the later of the switch and its start). */
const PAYMENT_CAP_MS = 600_000;
let wanted = 0;
let listening = false;
let paying = 0;
let payStart = 0;
let lastInput = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * Brackets one payment (opening the window, the order request, the verification). A counter, so overlapping and
 * future callers are all covered. When it returns to 0 the pending reload is checked: at once after a dismissal or
 * failure; after a success 3 s later, so the normal move to the order page goes first. Never skipped.
 */
export async function inPayment<T>(run: () => Promise<T>, succeeded: (result: T) => boolean): Promise<T> {
  paying += 1;
  payStart = Date.now();
  let paid = false;
  try {
    const result = await run();
    paid = succeeded(result);
    return result;
  } finally {
    paying -= 1;
    if (paying === 0) {
      if (paid) setTimeout(check, 3000);
      else check();
    }
  }
}

/** The reload happens at the first of these: nothing is paid or typed, the tab hidden, 30 s without typing, a cap. */
function check(): void {
  if (!wanted) return;
  const now = Date.now();
  // The cap counts from the later of the switch and the payment's start: a payment begun later gets its full time.
  const payUntil = Math.max(wanted, payStart) + PAYMENT_CAP_MS;
  if (paying > 0 && now < payUntil) {
    clearTimeout(timer);
    timer = setTimeout(check, payUntil - now);
    return;
  }
  const typingUntil = Math.min(lastInput + TYPING_MS, wanted + TYPING_CAP_MS);
  const a = document.activeElement as { isContentEditable?: boolean; tagName?: string; type?: string } | null;
  const field =
    !!a &&
    (a.isContentEditable === true ||
      a.tagName === 'TEXTAREA' ||
      (a.tagName === 'INPUT' && !/^(button|submit|checkbox|radio|reset|image|file)$/.test(a.type ?? '')));
  // A hidden page has nothing left to type into: no reason to wait.
  if (!hidden && field && !document.hidden && now < typingUntil) {
    clearTimeout(timer);
    timer = setTimeout(check, typingUntil - now);
    return;
  }
  reloadSoon();
}

function leaveWhenReady(): void {
  wanted ||= Date.now();
  if (!listening) {
    listening = true;
    // Events only, no polling. A blur is judged after the focus has moved on (to the next field, or nowhere).
    document.addEventListener('visibilitychange', check);
    document.addEventListener('focusout', () => setTimeout(check, 0));
  }
  // Another tab signed in while this one was hidden: reload when it comes back, so typing is not thrown away.
  if (!document.hidden) check();
}

/**
 * Called by the layout on every path change: a pending switch is honoured when the route leaves the sign-in and
 * sign-up routes by any path (link, back button, router.push, the hard navigation of the sign-in page).
 */
export function noteRoute(pathname: string): void {
  if (!switched || SIGN_IN_ROUTE.test(pathname)) return;
  hidePage();
  setTimeout(leaveWhenReady, 0);
}

function accountSwitched(): void {
  switched = true;
  // At once, even inside a render: an attribute on <html>, before the new account's screens can be painted.
  hidePage();
  // Never inside the caller (React may be rendering): scheduled. On the sign-in routes only the flag stays set.
  setTimeout(() => {
    if (!SIGN_IN_ROUTE.test(location.pathname)) leaveWhenReady();
  }, 0);
}

const accountListeners = new Set<() => void>();

/** Fires on every real account change (not on the first owner read of a page load, a guest included). */
export function onAccountChange(listener: () => void): void {
  accountListeners.add(listener);
}

/** The signed-in account of this page load (null when signed out), as last bound by the session. */
let current: string | null = null;
export const currentAccount = (): string | null => current;

/**
 * One payment's guard: records the account when the payment starts; the returned function says whether another
 * account (or none) is signed in now. A payment checks it before the Razorpay window opens and before verification,
 * and stops with "cancelled" when it is true: a token fetched later would belong to someone else.
 */
export function accountGuard(): () => boolean {
  const started = current;
  return () => started !== null && current !== started;
}

/**
 * Called by `bindSocialOwner` on every real owner change. `first` is the first read of the page load (it never fires
 * the account listeners). Order: listeners of the account change, then the switch bookkeeping.
 */
/**
 * No "Leave site?" question once the page is hidden (unsent drafts, unsaved settings): cancelling it would leave a
 * blank page for good. Added when the first account of the page load is read, before any form adds its own: the browser
 * only stops the listeners registered after this one.
 */
function muteLeaveQuestion(): void {
  if (typeof window === 'undefined' || !('addEventListener' in window)) return;
  window.addEventListener(
    'beforeunload',
    (event) => {
      if (hidden) event.stopImmediatePropagation();
    },
    true,
  );
}

export function noteAccount(accountId: string | null, first: boolean): void {
  current = accountId;
  if (!first) for (const l of accountListeners) l();
  if (accountId === null || typeof document === 'undefined') return;
  if (lastAccount !== null && lastAccount !== accountId) accountSwitched();
  if (lastAccount === null) muteLeaveQuestion();
  if (lastAccount === null)
    document.addEventListener(
      'input',
      () => {
        lastInput = Date.now();
      },
      true,
    );
  lastAccount = accountId;
}
