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

function reloadNow(): void {
  try {
    if (Date.now() - Number(sessionStorage.getItem('md-switch-reload')) < RELOAD_GAP_MS) return;
    sessionStorage.setItem('md-switch-reload', String(Date.now()));
  } catch {
    // Storage blocked: the page load below still starts with no remembered account.
  }
  location.reload();
}

function accountSwitched(): void {
  switched = true;
  // Never inside the caller (React may be rendering): scheduled.
  setTimeout(() => {
    if (SIGN_IN_ROUTE.test(location.pathname)) return;
    // Another tab signed in while this one was hidden: reload when it comes back, so typing is not thrown away.
    if (document.hidden) document.addEventListener('visibilitychange', reloadNow, { once: true });
    else reloadNow();
  }, 0);
}

export function bindSocialOwner(accountId: string | null): void {
  if (accountId === owner) return;
  owner = accountId;
  for (const l of listeners) l();
  if (accountId === null || typeof window === 'undefined') return;
  if (lastAccount !== null && lastAccount !== accountId) accountSwitched();
  lastAccount = accountId;
}

export const socialOwner = (): string | null => owner;

export function onSocialOwnerChange(listener: () => void): void {
  listeners.add(listener);
}
