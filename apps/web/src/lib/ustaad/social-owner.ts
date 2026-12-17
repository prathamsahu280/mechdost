/**
 * Whose Mechanic Network answers are remembered in this tab (the signed-in account's id, null when signed out). A tiny
 * module on its own: the session code that runs on every page binds the account here without pulling in the cache itself
 * (`social-cache.ts`, loaded with the network screens only), which listens for a change and drops what it holds.
 */
let owner: string | null = null;
const listeners = new Set<() => void>();

/**
 * Another person in the same page load (A, then B; also A, signed out, then B; also through another tab's storage
 * event) gets one full page load: every in-memory cache and every component's state of A is gone at once. Guest to
 * sign-in, the same person again, token refresh and tab focus never reload. The last signed-in account lives only in
 * memory, so a page load starts with none (no loop). On the sign-in and sign-up routes nothing reloads (a multi-step
 * sign-up must keep its place): only a flag is set, and the code that leaves them uses a hard navigation.
 */
let lastAccount: string | null = null;
let switched = false;
const SIGN_IN_ROUTE = /^(\/hi)?\/(login|auth)(\/|$)/;
/** Two reloads of one tab are at least this far apart (two tabs can never reload each other for ever). */
const RELOAD_GAP_MS = 10_000;

/** True once another account appeared in this page load: leaving the sign-in routes then uses a hard navigation. */
export const accountSwitchPending = (): boolean => switched;

let reloadScheduled = false;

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

const PAYING = /^(\/hi)?\/checkout/;
const TEXT_FIELDS =
  'input:not([type=hidden],[type=checkbox],[type=radio],[type=button],[type=submit],[type=file]),textarea';
let wanted = false;
let listening = false;

/** A field has the focus, or any text field holds unsent text. */
function typing(): boolean {
  const a = document.activeElement as { tagName?: string; type?: string; isContentEditable?: boolean } | null;
  if (a && (a.isContentEditable || a.tagName === 'TEXTAREA')) return true;
  if (a?.tagName === 'INPUT' && !/^(button|submit|checkbox|radio|reset|image|file)$/.test(a.type ?? ''))
    return true;
  for (const f of document.querySelectorAll<HTMLInputElement>(TEXT_FIELDS)) if (f.value) return true;
  return false;
}

/** The wanted reload happens at the first of these: not paying, nothing typed or focused, the tab hidden. */
function check(): void {
  if (!wanted) return;
  if (PAYING.test(location.pathname) || document.querySelector('.razorpay-container')) return;
  if (!document.hidden && typing()) return;
  reloadSoon();
}

function leaveWhenReady(): void {
  wanted = true;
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
  if (switched && !SIGN_IN_ROUTE.test(pathname)) setTimeout(leaveWhenReady, 0);
}

function accountSwitched(): void {
  switched = true;
  // Never inside the caller (React may be rendering): scheduled. On the sign-in routes only the flag stays set.
  setTimeout(() => {
    if (!SIGN_IN_ROUTE.test(location.pathname)) leaveWhenReady();
  }, 0);
}

let known = false;
const accountListeners = new Set<() => void>();

/** Fires on every real account change (not on the first owner read of a page load, a guest included). */
export function onAccountChange(listener: () => void): void {
  accountListeners.add(listener);
}

export function bindSocialOwner(accountId: string | null): void {
  const first = !known;
  known = true;
  if (accountId === owner) return;
  owner = accountId;
  for (const l of listeners) l();
  if (!first) for (const l of accountListeners) l();
  if (accountId === null || typeof window === 'undefined') return;
  if (lastAccount !== null && lastAccount !== accountId) accountSwitched();
  lastAccount = accountId;
}

export const socialOwner = (): string | null => owner;

export function onSocialOwnerChange(listener: () => void): void {
  listeners.add(listener);
}
