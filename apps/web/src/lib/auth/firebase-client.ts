import { getApps, initializeApp } from '@firebase/app';
import {
  applyActionCode,
  checkActionCode,
  confirmPasswordReset,
  connectAuthEmulator,
  EmailAuthProvider,
  browserLocalPersistence,
  browserSessionPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
  initializeRecaptchaConfig,
  linkWithCredential,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithCustomToken,
  signInWithPhoneNumber,
  signOut,
  updatePassword,
  verifyPasswordResetCode,
  type Auth,
  type ConfirmationResult,
} from '@firebase/auth';
import {
  analyticsAuthCode,
  codeFailFor,
  hasPasswordProvider,
  passwordLinkedFor,
  phoneSendFailFor,
  type CodeFail,
  type PhoneFail,
} from './auth-errors';
import { isTransientAuthCode, retryOnce } from './sign-in-retry';
import { captchaTimeoutError, sendWithCaptchaRetry, warmVerifierUsable } from './phone-send';
import { track } from '@/lib/analytics';
import { readDeviceKey, saveDeviceKey } from './device-key';
import { changeFailForApi, type ChangeFail } from './password-change';
import type { SignedInMe } from './real-account';
import { noteFirebaseUser } from './session-ended';
import { parseServerTiming, serverTimingProps, type ServerTimingProps } from './server-timing';
import { acquireToken, type ResumeOutcome } from './token-outcome';
import { watchGoogleCalls } from './google-split';

export { googleSplitSince } from './google-split';

// Keep the Firebase sign-in calls' timings from the moment the sign-in client loads (`auth_timing` split, 2026-12-03).
watchGoogleCalls();

/**
 * Real sign-in in the browser (spec 01 "Password sign-in", Q69 firebase mode). **Heavy**: import it only with
 * `import('@/lib/auth/firebase-client')` from the sign-in screens, never from a module the header or other
 * pages load (JS budget, learning L63).
 *
 * - Sign-up: phone code (Firebase SMS, invisible reCAPTCHA) → email + password linked to that phone account →
 *   the API signs them in again (custom token) → verification email → name and language saved through the API.
 * - Sign-in: `POST /v1/auth/password` (the API checks the password, Turnstile and limits) → custom token.
 *   Staff: the API answers `staff_code` → phone code → the same call again with the phone token.
 * - Forgot password: phone code then a new password, or an email link.
 * - Verification and reset emails are sent by the API (`/v1/auth/verification-email`, `/v1/auth/password-reset-email`,
 *   decision 2026-11-24), never by the Firebase client SDK: Firebase would link to its own page, and the project
 *   cannot be given a custom action URL. The links open `/auth/action` on our domain.
 */

const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');

let auth: Auth | null = null;
let confirmation: ConfirmationResult | null = null;
let verifier: RecaptchaVerifier | null = null;
/** A verifier made and rendered while the person types, not yet used for a send (see `warmRecaptcha`). */
let warmed: { verifier: RecaptchaVerifier; host: HTMLElement; createdAt: number } | null = null;
/** The reCAPTCHA Enterprise warm-up (`warmRecaptcha`), for the `auth_timing` event: was it done before the send? */
export type CaptchaWarm = 'cold' | 'pending' | 'ready' | 'failed';
let enterpriseWarm: CaptchaWarm = 'cold';

/** Where the reCAPTCHA Enterprise warm-up stands right now (read when a send starts). */
export function captchaWarmState(): CaptchaWarm {
  return enterpriseWarm;
}

function firebaseAuth(locale: string): Auth {
  if (!auth) {
    const app =
      getApps()[0] ??
      initializeApp({
        apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
        authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
        // Web push (Q103) reads the same app: the sender id must be on whichever code created it first.
        messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      });
    // The default persistence of Firebase's own getAuth, without its popup/redirect resolver: Firebase starts that one proactively on Safari and
    // iOS (apis.google.com script + an auth iframe) although sign-in here is by phone only (WebKit audit 2026-12-01).
    auth = initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
    });
    const emulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST;
    if (emulator) connectAuthEmulator(auth, `http://${emulator}`, { disableWarnings: true });
  }
  // SMS and emails in the visitor's language (hard rule 10).
  auth.languageCode = locale;
  return auth;
}

const codeOf = (err: unknown) =>
  typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string' ? err.code : '';

export type { CodeFail, PhoneFail };

/** Start Firebase up (app + auth object, and the stored session) while the sign-in form is still being filled in. */
export function warmFirebase(locale: string): void {
  void firebaseAuth(locale).authStateReady();
}

/**
 * Get the phone-code check ready while the form is being filled in, so the send after the password step does not
 * first download and start Google's scripts. Nothing is sent: Firebase sends the SMS only inside `sendPhoneCode`, and
 * the staff screen calls that only after the API verified the password.
 *
 * 1. **reCAPTCHA Enterprise** (sign-in speed pass 2, 2026-12-02). The project enforces Enterprise for phone sign-in
 *    (decisions 2026-12-01), and then Firebase never uses the v2 verifier below: its first send per page fetched the
 *    project's reCAPTCHA config, then downloaded `recaptcha/enterprise.js`, waited for it to start and only then ran the
 *    check, all one after another inside `signInWithPhoneNumber` (SDK `_verifyPhoneNumber` → `handleRecaptchaFlow` →
 *    `RecaptchaEnterpriseVerifier.verify`). Firebase's own `initializeRecaptchaConfig` does the first three now; the
 *    send then only asks the started script for a token. Once per page; a failure is dropped (the send does it itself).
 * 2. **The v2 invisible verifier** (2026-11-25), still used when the project is in AUDIT mode or Enterprise refuses
 *    (fallback). A no-op while a warm verifier waits or one is in use for a send; a render failure is dropped silently.
 */
export function warmRecaptcha(locale: string, containerId: string): void {
  const a = firebaseAuth(locale);
  if (enterpriseWarm === 'cold') {
    enterpriseWarm = 'pending';
    initializeRecaptchaConfig(a).then(
      () => {
        enterpriseWarm = 'ready';
      },
      () => {
        enterpriseWarm = 'failed';
      },
    );
  }
  if (warmed?.host.isConnected || verifier) return;
  const container = document.getElementById(containerId);
  if (!container) return;
  container.replaceChildren();
  const host = document.createElement('div');
  container.appendChild(host);
  const made = new RecaptchaVerifier(a, host, { size: 'invisible', badge: 'inline' });
  warmed = { verifier: made, host, createdAt: Date.now() };
  made.render().catch(() => {
    if (warmed?.verifier === made) warmed = null;
    made.clear();
  });
}

/** A closed reCAPTCHA challenge never settles the send: give up after this long (a11y review 2026-11-09). */
const SEND_TIMEOUT_MS = 60_000;

type SendResult = { ok: true } | { ok: false; reason: PhoneFail; code: string };
/** The previous send, settled or not: the next one starts after it (see `sendPhoneCode`). */
let sendQueue: Promise<void> = Promise.resolve();

/**
 * Send a sign-in code to an Indian mobile (`+91…`). `containerId` holds the reCAPTCHA badge (inline, so no fixed
 * badge covers the mobile tab bar or the focused button: WCAG 2.4.11). If the person closes Google's challenge the
 * send never settles, so it times out and a fresh verifier is made for the retry.
 *
 * One send at a time (2026-12-02, pass 2): the staff code step now opens while its send runs, so "Back" and sign in
 * again, or "Send again" during a slow send, could start a second one. Both would share the module's `verifier` and
 * `confirmation` (the second clearing the first's verifier, the later one overwriting the confirmation), so a new
 * call waits for the previous one to settle; the newest send still sets the confirmation last.
 */
export function sendPhoneCode(e164: string, locale: string, containerId: string): Promise<SendResult> {
  const run = sendQueue.then(() => sendPhoneCodeNow(e164, locale, containerId));
  sendQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function sendPhoneCodeNow(e164: string, locale: string, containerId: string): Promise<SendResult> {
  const a = firebaseAuth(locale);
  try {
    await sendWithCaptchaRetry(
      async (retry) => {
        verifier?.clear();
        const ready = warmed;
        warmed = null;
        // A retry never reuses the warmed verifier, and a warmed one older than ~90 s holds a stale token.
        if (!retry && ready?.host.isConnected && warmVerifierUsable(ready.createdAt, Date.now())) {
          verifier = ready.verifier; // already rendered while the person typed
        } else {
          ready?.verifier.clear();
          // A fresh host element per attempt: a retry on the same page that rendered into the container a cleared or
          // abandoned verifier had used failed as "Sign-in isn't working right now" (real-API pass 3, 2026-11-16).
          const container = document.getElementById(containerId);
          if (!container)
            throw Object.assign(new Error('recaptcha container missing'), { code: 'auth/internal-error' });
          container.replaceChildren();
          const host = document.createElement('div');
          container.appendChild(host);
          verifier = new RecaptchaVerifier(a, host, { size: 'invisible', badge: 'inline' });
        }
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(captchaTimeoutError());
          }, SEND_TIMEOUT_MS);
        });
        try {
          confirmation = await Promise.race([signInWithPhoneNumber(a, e164, verifier), timeout]);
        } finally {
          clearTimeout(timer);
        }
      },
      // One retry with a brand-new verifier; only the Firebase code is recorded, never the number.
      (first) => {
        track('auth_code_retry', { code: analyticsAuthCode(first), path: window.location.pathname });
      },
    );
    return { ok: true };
  } catch (err) {
    verifier?.clear();
    verifier = null;
    const code = codeOf(err);
    return { ok: false, reason: phoneSendFailFor(code), code: analyticsAuthCode(code) };
  }
}

/** Check the 6-digit code. `hasPassword`: this phone already has an account with a password (sign in instead). */
export async function confirmPhoneCode(
  code: string,
): Promise<{ ok: true; hasPassword: boolean } | { ok: false; reason: CodeFail; code: string }> {
  if (!confirmation) return { ok: false, reason: 'otp', code: 'unknown' };
  try {
    const { user } = await confirmation.confirm(code);
    return { ok: true, hasPassword: user.providerData.some((p) => p.providerId === 'password') };
  } catch (err) {
    return { ok: false, reason: codeFailFor(codeOf(err)), code: analyticsAuthCode(codeOf(err)) };
  }
}

/** True when the signed-in Firebase user already has email + password linked (a sign-up retry). */
export function sessionHasPassword(): boolean {
  return hasPasswordProvider(auth?.currentUser?.providerData ?? []);
}

/**
 * Sign-up step 3: link email + password to the phone account. The one-time verification email is sent afterwards
 * (`resendVerification`), once the API has signed the person in again: linking turns the Firebase session into a
 * `password` one, which the API refuses.
 */
export async function linkEmailPassword(
  email: string,
  password: string,
): Promise<{ ok: true } | { ok: false; reason: 'email_in_use' | 'unavailable' }> {
  const user = auth?.currentUser;
  if (!user) return { ok: false, reason: 'unavailable' };
  // A retry after an earlier link succeeded (the next step failed): already linked is fine (review B15).
  if (passwordLinkedFor(user.providerData, email)) return { ok: true };
  try {
    await linkWithCredential(user, EmailAuthProvider.credential(email, password));
  } catch (err) {
    const c = codeOf(err);
    if (c === 'auth/email-already-in-use' || c === 'auth/credential-already-in-use')
      return { ok: false, reason: 'email_in_use' };
    return { ok: false, reason: 'unavailable' };
  }
  return { ok: true };
}

/**
 * Email verification status for the account-area banner (spec 01: verified once, needed before ordering). Waits
 * for Firebase to restore the session after a page load, reloads the user (the link may have been opened in
 * another tab or on the phone), and once verified tells the API right away (a fresh token on `GET /v1/me`).
 * Null when nobody is signed in to Firebase or the account has no email.
 */
export async function emailStatus(locale: string): Promise<{ email: string; verified: boolean } | null> {
  const a = firebaseAuth(locale);
  await a.authStateReady();
  const user = a.currentUser;
  if (!user?.email) return null;
  await user.reload().catch(() => undefined);
  if (user.emailVerified) await fetchMe(true).catch(() => null);
  return { email: user.email, verified: user.emailVerified };
}

/**
 * Send the verification email (sign-up, and "send again" in the account area): the API mails the account's own
 * address a link to our `/auth/action` page. False when it could not be sent; an address that is already verified
 * counts as sent (nothing is wrong).
 */
export async function resendVerification(locale: string): Promise<boolean> {
  const token = await currentIdToken(locale);
  if (!token) return false;
  const res = await api('/auth/verification-email', {
    method: 'POST',
    token,
    body: JSON.stringify({ locale: locale === 'hi' ? 'hi' : 'en' }),
  }).catch(() => null);
  return res?.ok ?? false;
}

async function api(path: string, init: RequestInit & { token?: string } = {}) {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json');
  if (init.token) headers.set('authorization', `Bearer ${init.token}`);
  return fetch(`${API}/v1${path}`, { ...init, headers, credentials: 'omit' });
}

/**
 * Keeps this browser's resume secret (decision 2026-11-29; security review 2026-11-29): it comes from the **response
 * body** of the sign-in, the password change or the resume, never from a token (tokens only carry a public session id).
 * An answer without one (phone-code sessions) clears the old secret: a secret of an earlier sign-in must never outlive
 * the account's session.
 */
function rememberDeviceKey(resumeKey: string | undefined): void {
  saveDeviceKey(typeof resumeKey === 'string' ? resumeKey : null);
}

let resuming: Promise<ResumeOutcome> | null = null;
const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Trade the saved device key for a new Firebase session (`POST /v1/auth/resume`, decision 2026-11-29) after a password
 * change ended this browser's session but the person chose to keep it. True when this browser has a signed-in Firebase
 * user afterwards. Single-flight in the page and across tabs (Web Locks): a second caller waits for the first and then
 * sees the session it made. The key is dropped when the server refuses it; a network blink keeps it for the next try.
 */
export async function resumeDevice(locale: string): Promise<boolean> {
  return (await resumeDeviceOutcome(locale)) === 'resumed';
}

/** Like {@link resumeDevice}, but tells a refused key apart from a network blip (only a refusal is a sign-out). */
export function resumeDeviceOutcome(locale: string): Promise<ResumeOutcome> {
  resuming ??= (async () => {
    const run = async (): Promise<ResumeOutcome> => {
      const a = firebaseAuth(locale);
      const signedIn = () => a.currentUser !== null;
      await a.authStateReady();
      // Another tab may have resumed while this one waited for the lock: its session is shared through the saved state.
      if (signedIn()) return 'resumed';
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const key = readDeviceKey();
        if (!key) return 'refused';
        const res = await api('/auth/resume', { method: 'POST', body: JSON.stringify({ key }) }).catch(
          () => null,
        );
        if (!res) return 'offline'; // offline: keep the key, the next call tries again
        const body = (await res.json().catch(() => ({}))) as {
          customToken?: string;
          resumeKey?: string;
          error?: { code?: string };
        };
        if (res.ok && body.customToken) {
          try {
            // The old secret has rotated on the server; keep the new one before anything else can fail.
            rememberDeviceKey(body.resumeKey);
            await signInWithCustomToken(a, body.customToken);
            return 'resumed';
          } catch (err) {
            // A network blip keeps the new key (saved above) for the next try; any other failure means it is spent.
            if (
              typeof err === 'object' &&
              err !== null &&
              'code' in err &&
              err.code === 'auth/network-request-failed'
            )
              return 'offline';
            saveDeviceKey(null);
            return 'refused';
          }
        }
        if (res.status === 409) {
          // Another tab holds the rotation: give it a moment, then look for the session it made.
          await wait(1500);
          if (signedIn()) return 'resumed';
          continue;
        }
        if (res.status === 401 || res.status === 400) {
          saveDeviceKey(null);
          return 'refused';
        }
        return 'offline'; // 5xx, 429, a timeout: the server did not say no
      }
      return 'offline';
    };
    try {
      return await (typeof navigator !== 'undefined' && 'locks' in navigator
        ? navigator.locks.request('mechdost-device-resume', run)
        : run());
    } finally {
      resuming = null;
    }
  })();
  return resuming;
}

/** Where a successful password sign-in spent its time (the `auth_timing` event, 2026-12-02). */
export interface SignInTiming {
  /** The Firebase custom-token exchange in this browser (part of the caller's `apiMs`). */
  exchangeMs: number;
  /** The API's own split, from its Server-Timing header. */
  server: ServerTimingProps;
}

export type PasswordResult =
  | {
      ok: true;
      status: 'signed_in';
      /** The profile the API sent with the token (as `GET /v1/me`); absent from an older API, then the caller asks. */
      me?: ApiMe;
      timing: SignInTiming;
    }
  | { ok: true; status: 'staff_code'; phone: string; staffChallenge?: string }
  | {
      ok: false;
      reason:
        | 'invalid'
        | 'locked'
        | 'turnstile'
        | 'network'
        | 'unavailable'
        | 'staff_mismatch'
        | 'staff_expired'
        | 'blocked';
      retryAfterSeconds?: number;
    };

/**
 * A Firebase session of this browser made within the last 5 minutes (for example right after a phone code): the API
 * lets it skip a sign-in wait set by someone else's guesses (Q-SEC-3 escape), so the sign-in is tried once more with it.
 */
export function hasFreshFirebaseSession(locale: string, now = Date.now()): boolean {
  const at = Date.parse(firebaseAuth(locale).currentUser?.metadata.lastSignInTime ?? '');
  return Number.isFinite(at) && now - at <= 5 * 60_000;
}

/** Seconds of a sign-in wait from the answer: body first, then the header; a minute when neither is readable. */
export function waitSecondsOf(
  details: { retryAfterSeconds?: unknown } | undefined,
  res: Pick<Response, 'headers'>,
) {
  const fromBody = Number(details?.retryAfterSeconds);
  const fromHeader = Number(res.headers.get('retry-after'));
  const seconds = Number.isFinite(fromBody) && fromBody > 0 ? fromBody : fromHeader;
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60;
}

/**
 * Phone or email + password through the API. Staff: call once without `phoneToken` (→ `staff_code`), sign in with
 * the phone code, then again with `phoneToken: true` to send that fresh phone session's token.
 */
export async function passwordSignIn(input: {
  identifier: string;
  password: string;
  /** The Cloudflare token; left out on the second staff call, which sends `staffChallenge` instead. */
  turnstileToken?: string;
  /** The signed challenge the first staff call returned (spec 01): stands in for a second Cloudflare check. */
  staffChallenge?: string;
  locale: string;
  phoneToken?: boolean;
}): Promise<PasswordResult> {
  const a = firebaseAuth(input.locale);
  const token = input.phoneToken ? await a.currentUser?.getIdToken() : undefined;
  // A request that never reached the API (a network blink) is safe to send once more.
  const sent = await retryOnce(
    () =>
      api('/auth/password', {
        method: 'POST',
        body: JSON.stringify({
          identifier: input.identifier,
          password: input.password,
          ...(input.turnstileToken ? { turnstileToken: input.turnstileToken } : {}),
          ...(input.staffChallenge ? { staffChallenge: input.staffChallenge } : {}),
        }),
        ...(token ? { token } : {}),
      }).then(
        (response) => ({ response }),
        () => ({ response: null }),
      ),
    (r) => r.response === null,
  );
  const res = sent.response;
  if (!res) return { ok: false, reason: 'network' };
  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
    customToken?: string;
    resumeKey?: string;
    phone?: string;
    staffChallenge?: string;
    me?: Omit<ApiMe, 'authUid'>;
    error?: { code?: string; details?: { retryAfterSeconds?: unknown } };
  };
  if (res.ok && body.status === 'staff_code' && body.phone)
    return {
      ok: true,
      status: 'staff_code',
      phone: body.phone,
      ...(body.staffChallenge ? { staffChallenge: body.staffChallenge } : {}),
    };
  if (res.ok && body.status === 'signed_in' && body.customToken) {
    const customToken = body.customToken;
    const server = serverTimingProps(parseServerTiming(res.headers.get('server-timing')));
    const exchangeStarted = performance.now();
    // The one-hour custom token is still good after a network blink: try the exchange once more before failing.
    const exchanged = await retryOnce(
      () =>
        signInWithCustomToken(a, customToken).then(
          (signedIn) => {
            rememberDeviceKey(body.resumeKey);
            return { ok: true as const, uid: signedIn.user.uid };
          },
          (err: unknown) => ({ ok: false as const, code: codeOf(err) }),
        ),
      (r) => !r.ok && isTransientAuthCode(r.code),
    );
    if (!exchanged.ok) return { ok: false, reason: 'unavailable' };
    const timing = { exchangeMs: performance.now() - exchangeStarted, server };
    const me = body.me ? { ...body.me, authUid: exchanged.uid } : undefined;
    return { ok: true, status: 'signed_in', timing, ...(me ? { me } : {}) };
  }
  switch (body.error?.code) {
    case 'INVALID_CREDENTIALS':
      return { ok: false, reason: 'invalid' };
    case 'ACCOUNT_LOCKED':
      // A short wait (Q-SEC-3): the seconds come in the body, else the Retry-After header (exposed by CORS).
      return { ok: false, reason: 'locked', retryAfterSeconds: waitSecondsOf(body.error.details, res) };
    case 'TURNSTILE_FAILED':
      return { ok: false, reason: 'turnstile' };
    case 'ACCOUNT_BLOCKED':
    case 'ACCOUNT_DEACTIVATED':
      return { ok: false, reason: 'blocked' };
    case 'STAFF_CODE_MISMATCH':
      return { ok: false, reason: 'staff_mismatch' };
    case 'STAFF_CODE_EXPIRED':
    case 'STAFF_CODE_INVALID':
      return { ok: false, reason: 'staff_expired' };
    case undefined:
    default:
      return { ok: false, reason: 'unavailable' };
  }
}

export type ApiMe = SignedInMe & { version: number };

/** The signed-in user's ID token for API calls (waits for Firebase to restore the session), or null. */
export function currentIdToken(locale: string, forceRefresh = false): Promise<string | null> {
  const a = firebaseAuth(locale);
  // The rules (bug 2026-11-29, `token-outcome.ts`): "no user" is reported, and the site session cleared (bug
  // 2026-11-28), only once Firebase has restored the session and a saved device key was refused (decision 2026-11-29)
  // or there is none. A failed token refresh or an unreachable server is a retryable problem, never a sign-out;
  // callers read `missingToken()` from `./token-outcome` to tell the two apart.
  return acquireToken(
    {
      ready: () => a.authStateReady(),
      user: () => a.currentUser,
      hasDeviceKey: () => readDeviceKey() !== null,
      resume: () => resumeDeviceOutcome(locale),
      noteNoUser: () => {
        noteFirebaseUser(null);
      },
      wait,
    },
    forceRefresh,
  );
}

/** The signed-in Firebase user's id (waits for Firebase to restore the session), or null. */
export async function currentUid(locale: string): Promise<string | null> {
  const a = firebaseAuth(locale);
  await a.authStateReady();
  return a.currentUser?.uid ?? null;
}

/** The signed-in Firebase user's mobile number (`+91…`), once `currentUid` or `watchUid` answered. */
export const signedInPhone = (): string | null => auth?.currentUser?.phoneNumber ?? null;

/** Calls `cb` with the signed-in user's id now and whenever it changes (null = signed out). Returns the stop function. */
export function watchUid(locale: string, cb: (uid: string | null) => void): () => void {
  return onAuthStateChanged(firebaseAuth(locale), (user) => {
    cb(user?.uid ?? null);
  });
}

/**
 * `GET /v1/me` for the signed-in Firebase user (creates the profile row on first sign-up). `blocked`: the API
 * refuses this account (blocked or deactivated) — the caller signs out and shows why. `forceRefresh` costs a
 * round trip to Google: only for a caller that needs a claim changed after the last sign-in (email verified);
 * right after sign-in the token is already fresh (sign-in speed pass 2026-11-23).
 */
export async function fetchMe(forceRefresh = false): Promise<ApiMe | 'blocked' | null> {
  const user = auth?.currentUser;
  const token = await user?.getIdToken(forceRefresh);
  if (!user || !token) return null;
  const res = await api('/me', { token }).catch(() => null);
  if (!res) return null;
  // Whose answer this is: the site session keeps it, so per-account reads can be checked against Firebase.
  if (res.ok) return { ...((await res.json()) as Omit<ApiMe, 'authUid'>), authUid: user.uid };
  const body = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
  const code = body.error?.code ?? '';
  return code === 'ACCOUNT_BLOCKED' || code === 'ACCOUNT_DEACTIVATED' ? 'blocked' : null;
}

/** Save name and language after sign-up (`PATCH /v1/me`, compare-and-set on `version`). */
export async function saveProfile(
  me: ApiMe,
  patch: { name: string; language: 'en' | 'hi'; offersOptIn?: boolean },
): Promise<ApiMe | null> {
  const token = await auth?.currentUser?.getIdToken();
  if (!token) return null;
  const res = await api('/me', {
    method: 'PATCH',
    token,
    body: JSON.stringify({ ...patch, version: me.version }),
  }).catch(() => null);
  return res?.ok ? { ...((await res.json()) as Omit<ApiMe, 'authUid'>), authUid: me.authUid } : null;
}

/** Forgot password by phone: after `confirmPhoneCode`, set the new password on the account. */
export async function setNewPassword(password: string, locale: string): Promise<boolean> {
  const user = auth?.currentUser;
  if (!user) return false;
  return updatePassword(user, password).then(
    () => {
      void notifyPasswordChanged(user.email ?? '', locale);
      return true;
    },
    () => false,
  );
}

/**
 * Change password (Account → Profile → Security, decision 2026-11-29): the API proves the current password again and
 * sets the new one (`POST /v1/me/password`), because a Firebase password change ends every session of the account and
 * the person decides whether the other devices keep theirs (`signOutOthers`, unchecked by default). The answer holds a
 * custom token that signs this browser in again at once, with a rotated device key.
 */
export async function changePassword(
  locale: string,
  current: string,
  next: string,
  signOutOthers: boolean,
): Promise<{ ok: true } | { ok: false; reason: ChangeFail; code: string }> {
  const a = firebaseAuth(locale);
  await a.authStateReady();
  const email = a.currentUser?.email ?? null;
  const token = await currentIdToken(locale);
  if (!token) return { ok: false, reason: 'unavailable', code: 'unknown' };
  const res = await api('/me/password', {
    method: 'POST',
    token,
    body: JSON.stringify({ currentPassword: current, newPassword: next, signOutOthers }),
  }).catch(() => null);
  if (!res) return { ok: false, reason: 'network', code: 'NETWORK' };
  const body = (await res.json().catch(() => ({}))) as {
    customToken?: string;
    resumeKey?: string;
    error?: { code?: string };
  };
  if (!res.ok || !body.customToken) {
    const code = body.error?.code ?? `HTTP_${String(res.status)}`;
    return { ok: false, reason: changeFailForApi(res.status, body.error?.code ?? null), code };
  }
  // The rotated secret is kept first: the old one is dead on the server whatever happens to the sign-in below.
  rememberDeviceKey(body.resumeKey);
  try {
    await signInWithCustomToken(a, body.customToken);
  } catch {
    // The password is changed but this browser's new session did not start: never show the rotated-away key again.
    saveDeviceKey(null);
  }
  void notifyPasswordChanged(email ?? a.currentUser?.email ?? '', locale);
  return { ok: true };
}

/**
 * Tell the API a password was just changed so it can email the account holder a security notice (decision
 * 2026-11-24). Best effort and never throws: the change has already happened. The API does not take our word for it:
 * it asks Firebase when the password last changed and sends once per change. `keepalive` lets the request finish
 * if the page is left right away.
 */
export async function notifyPasswordChanged(email: string, locale: string): Promise<void> {
  if (!email) return;
  try {
    await api('/auth/password-changed', {
      method: 'POST',
      keepalive: true,
      body: JSON.stringify({ email, locale: locale === 'hi' ? 'hi' : 'en' }),
    });
  } catch {
    // The notice is a courtesy; the password is already changed.
  }
}

export type ResetEmailResult =
  { ok: true } | { ok: false; reason: 'turnstile' | 'rate' | 'network' | 'unavailable' };

/**
 * Forgot password by email (`POST /v1/auth/password-reset-email`, with the Cloudflare check): the API answers the
 * same for every address, so an accepted request says nothing about whether an account exists.
 */
export async function sendResetEmail(
  email: string,
  locale: string,
  turnstileToken: string,
): Promise<ResetEmailResult> {
  const res = await api('/auth/password-reset-email', {
    method: 'POST',
    body: JSON.stringify({ email, locale: locale === 'hi' ? 'hi' : 'en', turnstileToken }),
  }).catch(() => null);
  if (!res) return { ok: false, reason: 'network' };
  if (res.ok) return { ok: true };
  const body = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
  if (body.error?.code === 'TURNSTILE_FAILED') return { ok: false, reason: 'turnstile' };
  return { ok: false, reason: res.status === 429 ? 'rate' : 'unavailable' };
}

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; code: string };

/** Email link `verifyEmail` / `verifyAndChangeEmail`: apply the code (single use). */
export async function applyEmailLink(code: string, locale: string): Promise<ActionResult> {
  try {
    await applyActionCode(firebaseAuth(locale), code);
    return { ok: true };
  } catch (err) {
    return { ok: false, code: analyticsAuthCode(codeOf(err)) };
  }
}

/** Email link `recoverEmail`: read the restored address, then apply the code. */
export async function recoverEmailLink(
  code: string,
  locale: string,
): Promise<ActionResult<{ email: string }>> {
  try {
    const a = firebaseAuth(locale);
    const info = await checkActionCode(a, code);
    await applyActionCode(a, code);
    return { ok: true, email: info.data.email ?? '' };
  } catch (err) {
    return { ok: false, code: analyticsAuthCode(codeOf(err)) };
  }
}

/** Email link `resetPassword`, step 1: is the code good, and for which email. */
export async function checkResetLink(code: string, locale: string): Promise<ActionResult<{ email: string }>> {
  try {
    return { ok: true, email: await verifyPasswordResetCode(firebaseAuth(locale), code) };
  } catch (err) {
    return { ok: false, code: analyticsAuthCode(codeOf(err)) };
  }
}

/** Email link `resetPassword`, step 2: set the new password (the code is used up). */
export async function finishPasswordReset(
  code: string,
  password: string,
  locale: string,
): Promise<ActionResult> {
  try {
    await confirmPasswordReset(firebaseAuth(locale), code, password);
    return { ok: true };
  } catch (err) {
    return { ok: false, code: analyticsAuthCode(codeOf(err)) };
  }
}

export async function signOutReal(): Promise<void> {
  if (auth) await signOut(auth).catch(() => undefined);
}
