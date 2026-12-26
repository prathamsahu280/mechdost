'use client';

import { Mail, ShieldCheck, Smartphone, Store, UserRound, Wrench } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import { useLocale, useTranslations } from 'next-intl';
import { preconnect } from 'react-dom';
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { PASSWORD_MAX, PASSWORD_MIN, passwordProblem } from '@/demo/passwords';
import {
  DEMO_OTP,
  DEMO_PASSWORD,
  SEEDED_ACCOUNTS,
  adoptRealAccount,
  completeStaffSignIn,
  homeFor,
  normalisePhone,
  requestEmailReset,
  resetLinkValid,
  resetPasswordWithLink,
  resetPasswordWithOtp,
  safeNext,
  sessionSnapshot,
  signInWithPassword,
  signUp,
  useSession,
  verifyPhoneOtp,
  type DemoAccount,
  type DemoRole,
} from '@/demo/session';
import { track } from '@/lib/analytics';
import { reportClientError } from '@/lib/error-reporting';
import type * as RealClientModule from '@/lib/auth/firebase-client';
import type { PasswordResult, ProfileChoice } from '@/lib/auth/firebase-client';
import { createAnnouncer } from '@/lib/auth/announcer';
import { createSendSlot } from '@/lib/auth/background-send';
import { leaveCodeStep } from '@/lib/auth/code-step';
import { warmSignInApi } from '@/lib/auth/warm-api';
import { seedSignInMe } from '@/lib/auth/signin-me';
import {
  clearEarlierAccount,
  endHalfSignIn,
  mergeCart,
  profileOrEnd,
  restartFrom,
  staffRefusal,
} from '@/lib/auth/sign-in-over';
import { forgetAccountKeys } from '@/lib/auth/sign-out';
import {
  afterSignInPath,
  hardLandingTarget,
  landingKind,
  isConsolePath,
  missingPage,
  staffForward,
} from '@/lib/auth/landing';
import { noteStaffSignIn, useStaffSessionState } from '@/lib/auth/staff-session';
import { writeStaffHint } from '@/lib/signed-in-hint';
import { accountSwitchPending } from '@/lib/auth/account-switch';
import { landingSetting, mechanicModeOn } from '@/lib/mechanic-mode';
import { writeWelcome } from '@/lib/auth/welcome-flag';
import { startTiming, type AuthFlow, type AuthOutcome, type AuthTiming } from '@/lib/auth/auth-timing';
import {
  attemptWithProof,
  createChallengeSlot,
  retryOnce,
  shouldPrefetch,
  startsEarlyCheck,
  vouchedByCode,
} from '@/lib/auth/sign-in-retry';
import type { CodeFail, PhoneFail } from '@/lib/auth/auth-errors';
import { AUTH_MODE } from '@/lib/auth/mode';
import { useContact, useWhatsappLink } from '@/components/site/contact-provider';
import { PhonePrefix } from '@/components/ui/phone-prefix';
import { RECAPTCHA_HOST_CLASS, RecaptchaNotice } from './recaptcha-notice';
import { useAutoSubmitCode } from '@/lib/auth/use-auto-submit-code';
import { waitMessage, waitRemaining } from '@/lib/auth/signin-wait';
import { shake } from '@/lib/shake';
import { PasswordField, authInput, authInputBase } from './password-field';
import { SessionEndedNotice } from './session-ended-notice';
import { firstTouchProps } from '@/lib/first-touch';
import { IconTile, type IconGlyph } from '../ui/icon-tile';
import type { IconTone } from '@/lib/icon-tones';

type Step =
  | 'signin'
  | 'staff'
  | 'signup-phone'
  | 'signup-otp'
  | 'signup-profile'
  | 'signup-done'
  | 'forgot'
  | 'forgot-phone'
  | 'forgot-otp'
  | 'forgot-password'
  | 'forgot-email'
  | 'forgot-email-sent'
  | 'reset-link';

/** Real accounts (Firebase + the API) or the browser-only demo (Q69). */
const REAL = AUTH_MODE === 'firebase';
/** Firebase is heavy: loaded only when a real-mode step needs it (JS budget, L63). */
type RealClient = typeof RealClientModule;

/** Browser storage, or null where it is blocked (private mode). */
const browserStore = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
let realClient: Promise<RealClient> | null = null;
/** A download that failed is not remembered: the next press tries it again (a remembered one failed every later press). */
const real = () =>
  (realClient ??= import('@/lib/auth/firebase-client').catch((err: unknown) => {
    realClient = null;
    throw err;
  }));
const turnstile = () => import('@/lib/auth/turnstile');

const RESEND_SECONDS = 30;
const CODE_LENGTH = 6;
/** Busy work this slow is announced; faster work stays quiet (a11y review 2026-11-09). */
const ANNOUNCE_BUSY_AFTER_MS = 700;
/** Work this slow gets a line saying it is still going (slow mobile connections are normal here). */
const STILL_WORKING_AFTER_MS = 8000;
/** Resends after which the code step shows the support number and the chat. */
const HELP_AFTER_RESENDS = 2;
/** Firebase reset links work once and expire after an hour; the demo link after 30 minutes. */
const RESET_LINK_MINUTES = REAL ? 60 : 30;
/** Demo role chips (decisions 2026-12-02 "No emoji as icons"). */
const ROLE_ICON: Record<DemoRole, { glyph: IconGlyph; tone: IconTone }> = {
  customer: { glyph: UserRound, tone: 'blue' },
  shop: { glyph: Store, tone: 'plum' },
  workshop: { glyph: 'workshop', tone: 'accent' },
  admin: { glyph: ShieldCheck, tone: 'slate' },
  delivery_agent: { glyph: 'vehicle2w', tone: 'teal' },
};
/** The demo mechanic login (mechanic mode demo, founder 2026-12-08): a customer account that is a network member. */
const MECHANIC_CHIP = { glyph: Wrench, tone: 'accent' } as const satisfies {
  glyph: IconGlyph;
  tone: IconTone;
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** The API's origin for a connection hint; a relative or missing base has none. */
function apiOrigin(): string | null {
  try {
    return process.env.NEXT_PUBLIC_API_URL ? new URL(process.env.NEXT_PUBLIC_API_URL).origin : null;
  } catch {
    return null;
  }
}
/** Hosts the real sign-in fetches from (CORS requests): connections opened while the form is being filled in. */
const WARM_FETCH_ORIGINS = [
  'https://identitytoolkit.googleapis.com',
  'https://securetoken.googleapis.com',
  apiOrigin(),
].filter((o): o is string => o !== null);
/** The API base the sign-in calls (`firebase-client.ts` uses the same), for the warm-up while typing. */
const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '') || null;
const RECAPTCHA_ID = 'login-recaptcha';
const TURNSTILE_ID = 'login-turnstile';

const primary =
  'press inline-flex min-h-12 w-full items-center justify-center rounded-button bg-accent-button px-6 text-sm font-bold text-white hover:bg-accent-button-hover aria-disabled:cursor-wait aria-disabled:opacity-70';
const linkButton =
  'inline-flex min-h-11 items-center font-bold text-accent-soft-text underline-offset-4 hover:underline aria-disabled:cursor-default aria-disabled:no-underline aria-disabled:text-muted';

const text = (data: FormData, key: string) => {
  const v = data.get(key);
  return typeof v === 'string' ? v : '';
};
const ids = (...list: (string | null | undefined | false)[]) => list.filter(Boolean).join(' ') || undefined;

/** `''` = an error about the whole form (network, limits, bot check), not one field. */
interface FormError {
  message: string;
  field: string;
  seq: number;
  /** The account's sign-in wait (Q-SEC-3): shown as a countdown, cleared when the wait ends. */
  wait?: boolean;
}
/** What a busy action ended with: `leaving` keeps the button busy through the navigation. */
type Outcome = 'leaving' | undefined;

/**
 * Two always-mounted screen-reader regions (polite status, assertive alert). Text is cleared and set again after
 * a tick so a repeated message is read again. Used only when focus does not move — when it moves, the newly
 * focused field's description carries the message (one channel per event, a11y review 2026-11-09).
 */
function useAnnouncer() {
  const [polite, setPolite] = useState('');
  const [assertive, setAssertive] = useState('');
  const [{ announce, clear }] = useState(() =>
    createAnnouncer({ polite: setPolite, assertive: setAssertive }),
  );
  const regions = (
    <>
      <div role="status" aria-atomic="true" className="sr-only">
        {polite}
      </div>
      <div role="alert" aria-atomic="true" className="sr-only">
        {assertive}
      </div>
    </>
  );
  return { announce, clear, regions };
}

/**
 * Sign-in (spec 01, decision 2026-11-01), in demo or real (Firebase) mode — same screens:
 * - returning users: phone number or email + password (staff also enter a code sent to their phone);
 * - new users: phone → one-time code → name, email, password (real: then "verify your email");
 * - forgot password: a code to the phone, or a reset link by email — whichever the person prefers.
 * Accessibility (review 2026-11-09, `.a11y-history/2026-11-09-login-firebase`): one primary action per step;
 * errors next to their field (form-level ones above the button); focus moves after render; busy buttons stay
 * focusable (`aria-disabled`); field-less steps focus their heading; nothing ticks in a live region.
 */
export function LoginFlow() {
  const t = useTranslations('auth');
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  // `from=missing`: the "Sign in" link of the not-found page. The page they wanted is the (same-site) referrer.
  const next = safeNext(params.get('from') === 'missing' ? missingPage() : params.get('next'));
  // Already signed in: say so, with the way back; the form stays for switching accounts (QA 2026-11-14, F4).
  const current = useSession();
  const [arrivedAsStaff, setArrivedAsStaff] = useState(
    () => typeof window !== 'undefined' && sessionSnapshot()?.role === 'admin',
  );
  // Asked again after the API's answer: a revoked role is no longer staff by then.
  const liveStaff = useStaffSessionState() === 'ok' && current?.role === 'admin';
  const forward = staffForward(next, arrivedAsStaff, liveStaff);
  useEffect(() => {
    if (forward) router.replace(forward);
  }, [forward, router]);
  const prefix = locale === 'hi' ? '/hi' : '';
  const { announce, clear, regions } = useAnnouncer();
  // `mode=signup`: the link was "Create account" (the checkout's first step), so a new person starts there and not at a
  // password they do not have. Read once: the steps after it are the flow's own.
  const [startsAtSignUp] = useState(() => params.get('mode') === 'signup');
  const [view, setView] = useState<{ step: Step; n: number }>({
    step: startsAtSignUp ? 'signup-phone' : 'signin',
    n: 0,
  });
  const step = view.step;
  const [identifier, setIdentifier] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<FormError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const busyTimer = useRef<number | undefined>(undefined);
  const slowTimer = useRef<number | undefined>(undefined);
  const [stillWorking, setStillWorking] = useState(false);
  /** The offers box as it went with the first name: the API takes it only then (spec 01 "Sign-up offers checkbox"). */
  const firstOffers = useRef<boolean | null>(null);
  /** Name, language and offers of a sign-up the API has not taken yet: saved with the next sign-in to that number. */
  const unsaved = useRef<{ phone: string; choice: ProfileChoice } | null>(null);
  const { phone: supportPhone } = useContact();
  const [staff, setStaff] = useState<DemoAccount | null>(null);
  /** Real mode, staff: the phone the API named, and the password for the second call (memory only). */
  const [staffPhone, setStaffPhone] = useState('');
  const pendingPassword = useRef('');
  /** Real mode, staff: the SMS send runs behind the open code step (2026-12-02, pass 2); only the newest one counts. */
  const staffSend = useRef(createSendSlot<Awaited<ReturnType<RealClient['sendPhoneCode']>>>());
  const [staffSendState, setStaffSendState] = useState<'sending' | 'sent' | 'failed'>('sent');
  /** Demo only: the code the reset's first step accepted, replayed to the demo store with the new password. */
  const resetOtp = useRef('');
  const [created, setCreated] = useState<{ account: DemoAccount; email: string } | null>(null);
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [codeExpired, setCodeExpired] = useState(false);
  const [challenge, setChallenge] = useState(false);
  /** The Cloudflare check is slow but still working (a calm status line, not an error). */
  const [slowCheck, setSlowCheck] = useState(false);
  /** The attempt being timed (`auth_timing`), so the bot-check callbacks can mark a shown challenge. */
  const timing = useRef<AuthTiming | null>(null);
  /** Real mode, staff: the signed challenge from the password step; it replaces the second Cloudflare check. */
  const [staffChallenge] = useState(createChallengeSlot);
  const root = useRef<HTMLDivElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  /**
   * Growing wait after failed password tries (Q-SEC-3, decision 2026-12-03): when the next try may be sent (epoch ms).
   * The message is said once when the wait starts and once when it ends; the countdown on screen is not announced.
   */
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  /**
   * Wrong-password answers in a row for what is typed (review 2026-12-03, M2b): from 5 the form offers the phone-code
   * reset inline, the way out for an owner held by a stranger's guesses (that hold answers like a wrong password).
   */
  const [missStreak, setMissStreak] = useState(0);
  const [clock, setClock] = useState(0);
  const waitLeft = waitRemaining(waitUntil, clock);
  /** The step on screen, for the end-of-wait line (read inside the timer). */
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  // Every step change — including to the same step — moves focus into the new content (counter, not step).
  useEffect(() => {
    const el =
      root.current?.querySelector<HTMLElement>('[data-autofocus]') ??
      root.current?.querySelector<HTMLElement>('input, button');
    el?.focus();
  }, [view.n]);

  // Errors: focus the field after its aria-invalid/description are rendered; if it already has focus (Enter in
  // the field) or the error is about the whole form, say it through the alert region instead.
  useEffect(() => {
    // No error (step changed, a new submit started, the code was resent): the alert region must not keep the old one.
    if (!error) {
      clear('assertive');
      return;
    }
    const el = error.field ? document.getElementById(error.field) : null;
    if (el && el !== document.activeElement) el.focus();
    else announce(error.message, 'assertive');
  }, [error, announce, clear]);

  // The wait's countdown: one tick a second while it runs; at the end the button works again and that is said once.
  useEffect(() => {
    if (waitUntil === null) return;
    const tick = window.setInterval(() => {
      const now = Date.now();
      setClock(now);
      if (now >= waitUntil) {
        window.clearInterval(tick);
        setWaitUntil(null);
        setError((e) => (e?.wait ? null : e));
        if (stepRef.current === 'signin' || stepRef.current === 'staff') announce(t('waitOver'));
      }
    }, 1000);
    return () => {
      window.clearInterval(tick);
    };
  }, [waitUntil, announce, t]);

  // Real mode: while the person types, fetch what the button needs next — Firebase's code, Cloudflare's script
  // and connections to the hosts the sign-in talks to — so pressing it does not wait for downloads (2026-11-23).
  useEffect(() => {
    if (!REAL) return;
    preconnect('https://challenges.cloudflare.com');
    for (const origin of WARM_FETCH_ORIGINS) preconnect(origin, { crossOrigin: 'anonymous' });
    void real().then((r) => {
      r.warmFirebase(locale);
    });
    void turnstile().then((m) => {
      m.warmTurnstile();
    });
  }, [locale]);

  // Off this page: a code still being sent is given up (between the steps: `goTo`).
  useEffect(() => leaveCodeStep, []);

  /** First touch of a form that carries the Cloudflare check: start the check now, while they fill it in. */
  const prefetched = useRef<{ el: HTMLElement; at: number } | null>(null);
  function onFirstTouch() {
    if (!REAL) return;
    // The API opens its connections to Cloudflare and Firebase now, not when the button is pressed (at most every 15 s).
    warmSignInApi(API_BASE);
    // The phone code's reCAPTCHA is made while they type the password (it sends nothing; the staff step sends the
    // code only after the API verified the password), so that send does not wait for Google's script.
    if (step === 'signin' || step === 'signup-phone' || step === 'forgot-phone')
      void real().then((r) => {
        r.warmRecaptcha(locale, RECAPTCHA_ID);
      });
    // A staff step that holds a signed challenge needs no Cloudflare check of its own.
    if (step === 'staff' && staffChallenge.has()) return;
    // The SMS code the person has just typed vouches for them: no check here.
    if (vouchedByCode(step)) return;
    const container = document.getElementById(TURNSTILE_ID);
    // Keyed by the container: a form swapped in (Forgot password) has a new one and starts its own early check.
    if (!container || !shouldPrefetch(prefetched.current, container, Date.now())) return;
    prefetched.current = { el: container, at: Date.now() };
    void turnstile().then((m) => {
      m.prefetchTurnstileToken(TURNSTILE_ID, locale, showChallenge);
    });
  }

  useEffect(
    () => () => {
      window.clearTimeout(busyTimer.current);
      window.clearTimeout(slowTimer.current);
    },
    [],
  );

  function goTo(s: Step, keepNotice = false) {
    // A step that signs in again needs its own single-use token: forget the check the last step used, so the step's
    // first focus (its field takes focus as it opens) starts a new one at once (staff code: 30 s report 2026-11-25).
    if (startsEarlyCheck(s)) prefetched.current = null;
    if (s === 'signin') staffChallenge.clear();
    // A code still being sent belongs to the step that is left: it is given up.
    leaveCodeStep();
    // Leaving the code step: a send still running behind it is forgotten (its late answer changes nothing).
    if (s !== 'staff') {
      staffSend.current.cancel();
      setStaffSendState('sent');
    }
    setError(null);
    setCodeExpired(false);
    if (!keepNotice) setNotice(null);
    setView((v) => ({ step: s, n: v.n + 1 }));
  }

  function fail(message: string, field: string) {
    seq.current += 1;
    setError({ message, field, seq: seq.current });
  }
  const failForm = (message: string) => {
    fail(message, '');
  };
  /**
   * A wrong code (sign-in, sign-up, reset, staff): the same error as before, and only the code field shakes (pick 5B,
   * admin switch `motion.wrong_code_shake`; nothing moves under reduced motion). Not for an expired code or a wait.
   */
  function failOtp() {
    fail(t('errOtp'), 'login-otp');
    shake(document.getElementById('login-otp'));
  }

  /** The words for a wait of `seconds` (`auth.wait*`, en + hi). */
  function waitText(seconds: number): string {
    const m = waitMessage(seconds);
    switch (m.key) {
      case 'waitSeconds':
        return t('waitSeconds', m.values);
      case 'waitMinutes':
        return t('waitMinutes', m.values);
      case 'locked':
        return t('locked', m.values);
      case 'waitReset':
        return t('waitReset');
    }
  }

  /** The API refused a password try inside the account's wait: show it, block the button, say it once. */
  function startWait(seconds: number, flow: 'password' | 'staff_code' | 'reset') {
    const s = Math.min(86_400, Math.max(1, Math.ceil(seconds)));
    const now = Date.now();
    setClock(now);
    setWaitUntil(now + s * 1000);
    track('auth_signin_throttled', { waitSeconds: s, flow, path: window.location.pathname });
    failWait(s);
  }

  /** A form-level error that belongs to the wait: it counts down on screen and goes when the wait ends. */
  function failWait(seconds: number) {
    seq.current += 1;
    setError({ message: waitText(seconds), field: '', seq: seq.current, wait: true });
  }

  /** Runs one busy action: ignores repeats (Enter twice), announces slow work, never leaves the form stuck. */
  async function guarded(busyLabel: string, task: () => Promise<Outcome>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    setBusy(true);
    busyTimer.current = window.setTimeout(() => {
      announce(busyLabel);
    }, ANNOUNCE_BUSY_AFTER_MS);
    slowTimer.current = window.setTimeout(() => {
      setStillWorking(true);
      announce(t('stillWorking'));
    }, STILL_WORKING_AFTER_MS);
    let outcome: Outcome;
    try {
      outcome = await task();
    } catch (err) {
      // Every step answers for its own failures, so what lands here is a part of the page that did not download.
      reportClientError(err);
      failForm(t('errNetwork'));
    }
    window.clearTimeout(busyTimer.current);
    window.clearTimeout(slowTimer.current);
    setStillWorking(false);
    if (outcome !== 'leaving') {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function done(account: DemoAccount, event: string): Outcome {
    // Demo only: B over A without a sign-out, the same keys a sign-out clears. A real sign-in clears them before the
    // new session is stored (`sign-in-over.ts`); clearing again here could drop the person's own.
    if (!REAL && accountSwitchPending()) forgetAccountKeys();
    // The move below is the only one: staff who arrived with an ended session have a live one now (`forward`).
    setArrivedAsStaff(false);
    track('click', { id: event, path: window.location.pathname });
    // Growth analytics (2026-12-01): sign-in and sign-up success, by method and kind of account; never who.
    const path = window.location.pathname;
    if (event === 'sign_up') track('auth_signup_completed', { path, ...firstTouchProps() });
    else if (event.startsWith('login_') || event === 'password_reset_phone') {
      track('auth_signin_completed', {
        method:
          event === 'password_reset_phone' ? 'phone_reset' : step === 'staff' ? 'staff_code' : 'password',
        actor: actorOf(account.role),
        path,
      });
    }
    // Landing (founder 2026-12-02): a same-site return path wins; otherwise customers go home, partners and staff to
    // their own area (`afterSignInPath`, which also refuses open redirects and the sign-in page itself).
    const go = (mechanic: boolean) => {
      const to = afterSignInPath({
        next,
        role: account.role,
        locale,
        mechanic: mechanic ? landingSetting() : null,
      });
      track('signin_landing', { dest: landingKind(to, next), mechanic, path });
      // Another account in this page load (account-switch.ts): a full load, so nothing of the other one is left.
      const hard = hardLandingTarget(to, accountSwitchPending());
      if (hard) window.location.assign(hard);
      else router.push(to);
    };
    // Mechanic mode (founder 2026-12-08, PROPOSED): a member, or an approved mechanic (one existing read, at most
    // 1.5 s), lands per the admin setting; everyone else exactly as before.
    if (!mechanicModeOn()) go(false);
    else
      void Promise.race([
        import('@/lib/mechanic-approval').then((m) => m.checkMechanicApproval(locale, account, true, true)),
        new Promise<boolean>((resolve) => {
          window.setTimeout(() => {
            resolve(false);
          }, 1500);
        }),
      ]).then(go, () => {
        go(false);
      });
    return 'leaving';
  }

  /**
   * Real mode: mirror the profile for the browser-data screens and go. The password sign-in answer carries the profile
   * (2026-12-02), so navigation waits for no other call; without one (an older API) it is loaded from `/v1/me`.
   */
  async function finishReal(
    event: (role: DemoRole) => string,
    known?: Awaited<ReturnType<RealClient['fetchMe']>>,
  ): Promise<Outcome> {
    const r = await real();
    // A profile row made moments ago may not have synced its email yet: then `/v1/me` (which syncs it) is asked.
    const typed = unsaved.current;
    const me = known && known !== 'blocked' && known.email && !typed ? known : await profileOrEnd(r);
    // Firebase is signed out again: a code or new-password step could not be pressed again (`restartFrom`).
    const startAgain = (message: string) => {
      const from = restartFrom(step);
      if (from.fillNumber) setIdentifier(phone);
      if (from.restart) goTo('signin');
      failForm(message);
    };
    if (me === 'blocked') {
      startAgain(t('blocked'));
      return undefined;
    }
    if (!me) {
      startAgain(t('errUnfinished'));
      return undefined;
    }
    if (typed && !me.name && me.phone === `+91${typed.phone}`) {
      const saved = await r.saveProfile(me, typed.choice);
      if (saved) unsaved.current = null;
      me.name = typed.choice.name;
    }
    let account: DemoAccount;
    try {
      // Real mode: fold the guest cart into the saved one. Started before the session flips so the header's sync waits for it.
      mergeCart(locale === 'hi' ? 'hi' : 'en', clearEarlierAccount(me.phone));
      noteStaffSignIn(me);
      account = adoptRealAccount(me);
    } catch {
      await endHalfSignIn(r);
      startAgain(t('errUnfinished'));
      return undefined;
    }
    // The landing page starts from this answer instead of asking `/v1/me` again first (admin frame, 2026-12-03).
    seedSignInMe(me);
    return done(account, event(account.role));
  }

  function showSlow(slow: boolean) {
    setSlowCheck(slow);
    if (slow) announce(t('stillChecking'));
  }

  /** One `auth_timing` event per attempt (spec 12): where the time went, never who. */
  function reportTiming(
    attempt: AuthTiming,
    outcome: AuthOutcome,
    extra: { captchaWarm?: 'cold' | 'pending' | 'ready' | 'failed'; failCode?: string } = {},
  ) {
    track('auth_timing', { ...attempt.done(outcome), ...extra, path: window.location.pathname });
  }
  const outcomeOf = (reason: string): AuthOutcome =>
    reason === 'invalid' ||
    reason === 'locked' ||
    reason === 'staff_mismatch' ||
    reason === 'staff_expired' ||
    reason === 'blocked'
      ? 'invalid'
      : reason === 'turnstile'
        ? 'bot_check_failed'
        : 'error';

  function showChallenge(shown: boolean) {
    setChallenge(shown);
    if (shown) {
      timing.current?.challengeShown();
      announce(t('securityCheckLead'));
      track('click', { id: 'login_bot_check_shown', path: window.location.pathname });
    }
  }

  /** A fresh Turnstile token for the API; a visible challenge is labelled and announced. */
  async function botCheck(): Promise<string | null> {
    try {
      const { turnstileToken } = await turnstile();
      // The token is single use: the early check of this container is spent, so a later step may start another.
      prefetched.current = null;
      return await turnstileToken(TURNSTILE_ID, locale, showChallenge, showSlow);
    } catch {
      failForm(t('errBotCheck'));
      return null;
    } finally {
      setSlowCheck(false);
    }
  }

  /**
   * Password sign-in with its Cloudflare check. A token the API calls expired or used is replaced once, silently,
   * instead of showing an error.
   * Null: the check itself failed (its message is already shown).
   */
  async function signInChecked(
    r: RealClient,
    input: { identifier: string; password: string; phoneToken?: boolean },
    opts: {
      /** A check already running (started beside another request); only the first attempt uses it. */
      started?: Promise<string | null>;
      /** The attempt's stage timer. */
      attempt?: AuthTiming;
      /** Staff second call: the signed challenge from the first call stands in for the Cloudflare check. */
      staffChallenge?: string;
      /** After an SMS code: the code's own session stands in for it. */
      phoneProof?: string | null;
    } = {},
  ): Promise<PasswordResult | null> {
    let firstAttempt = opts.started;
    const stage = <T,>(name: 'botCheckMs' | 'apiMs', work: () => Promise<T>) =>
      opts.attempt ? opts.attempt.stage(name, work) : work();
    // A proof is used once; if the API refuses it (or there is none) the check runs as before, and a token the API calls
    // expired or used is replaced once.
    return attemptWithProof({
      proof: opts.staffChallenge ?? opts.phoneProof ?? undefined,
      withProof: (proof) => {
        opts.attempt?.botCheckSkipped();
        const kind = opts.staffChallenge ? 'staffChallenge' : 'phoneProof';
        return stage('apiMs', () => r.passwordSignIn({ ...input, [kind]: proof, locale }));
      },
      withCheck: async () => {
        const token = await stage('botCheckMs', () => firstAttempt ?? botCheck());
        firstAttempt = undefined;
        return token
          ? stage('apiMs', () => r.passwordSignIn({ ...input, turnstileToken: token, locale }))
          : null;
      },
      refused: (result) => !result.ok && result.reason === 'turnstile',
    });
  }

  function phoneFail(reason: PhoneFail) {
    if (reason === 'phone') fail(t('errPhone'), 'login-phone');
    else if (reason === 'rate') failForm(t('errTooManyCodes'));
    else if (reason === 'network') failForm(t('errNetwork'));
    else if (reason === 'captcha') {
      track('click', { id: 'login_captcha_failed', path: window.location.pathname });
      failForm(t('errBotCheck'));
    } else failForm(t('errSend', { phone: supportPhone }));
  }

  function codeFail(reason: CodeFail) {
    if (reason === 'otp') failOtp();
    else if (reason === 'expired') {
      track('click', { id: 'login_code_expired', path: window.location.pathname });
      setCodeExpired(true);
      fail(t('errOtpExpired'), 'login-otp');
    } else if (reason === 'rate') failForm(t('errTooManyCodes'));
    else {
      // Google may have used the code up already, so the way on is a new one, at once.
      setCodeExpired(true);
      fail(t('errOtpUnchecked'), 'login-otp');
    }
  }

  /** The number has to be confirmed again (its session ran out): back to the phone step, number filled in, and why. */
  function confirmAgain(target: 'signup-phone' | 'forgot-phone') {
    goTo(target);
    failForm(t('errConfirmAgain'));
  }

  /** New-password rules shared by sign-up and both reset routes. Returns false (and shows why) when invalid. */
  function checkNewPassword(
    password: string,
    context: { phone?: string; email?: string; name?: string },
  ): boolean {
    const problem = passwordProblem(password, context);
    if (problem) {
      fail(t(`errPassword_${problem}`, { min: PASSWORD_MIN, max: PASSWORD_MAX }), 'login-new-password');
      return false;
    }
    return true;
  }

  const errorFor = (field: string) => (error?.field === field ? error.message : null);
  const errorId = (field: string) => (error?.field === field ? `${field}-error` : undefined);
  const fieldError = (field: string) =>
    error?.field === field ? (
      <p id={`${field}-error`} className="mt-1 text-sm font-bold text-error">
        {error.message}
      </p>
    ) : null;
  /** The account's wait is shown (and holds the button) on the password steps for as long as it runs (Q-SEC-3). */
  const waitShown = waitLeft > 0 && (step === 'signin' || step === 'staff');
  const formErrorShown = waitShown || error?.field === '';
  const formError = formErrorShown ? (
    <p id="login-form-error" className="mt-4 text-sm font-bold text-error tabular-nums">
      {waitShown ? waitText(waitLeft) : error?.message}
    </p>
  ) : null;

  /** `waiting`: only the password steps (sign in, staff code) are held by the account's wait; reset and sign-up stay open. */
  const submit = (label: string, busyLabel: string, waiting = false) => (
    <>
      <button
        type="submit"
        aria-disabled={busy || waiting || undefined}
        aria-describedby={formErrorShown ? 'login-form-error' : undefined}
        className={`${primary} mt-5`}
      >
        {busy ? busyLabel : label}
      </button>
      {/* Announced already; the same calm line for everyone else (the bot check has its own). */}
      {stillWorking && !slowCheck && !challenge ? (
        <p className="mt-2 text-center text-sm text-muted">{t('stillWorking')}</p>
      ) : null}
    </>
  );

  /** Where Cloudflare shows a challenge when it must ask: right before the button, labelled while shown. */
  const securityCheck = REAL ? (
    <div role="group" aria-labelledby={challenge ? 'login-turnstile-label' : undefined} className="mt-4">
      <p id="login-turnstile-label" hidden={!challenge} className="text-sm font-bold text-ink">
        {t('securityCheck')}
      </p>
      {/* The live region already announced it; this is the same calm line for everyone else. */}
      {slowCheck && !challenge ? <p className="text-sm text-muted">{t('stillChecking')}</p> : null}
      <div id={TURNSTILE_ID} />
    </div>
  ) : null;

  /** Lets password managers save the new password under the right account (hidden from people and AT). */
  const usernameFor = (value: string) => (
    <input type="text" name="username" autoComplete="username" value={value} readOnly hidden />
  );

  const back = (
    <p className="mt-5 text-center text-sm">
      <button
        type="button"
        onClick={() => {
          goTo('signin');
        }}
        className={linkButton}
      >
        {t('backToSignIn')}
      </button>
    </p>
  );
  /** For someone who came straight to "Create account": they were never at the sign-in step, so nothing to go back to. */
  const toSignIn = (
    <p className="mt-5 text-center text-sm text-muted">
      {t('haveAccount')}{' '}
      <button
        type="button"
        onClick={() => {
          goTo('signin');
        }}
        className={linkButton}
      >
        {t('signInButton')}
      </button>
    </p>
  );

  /** Asked for once, with the eye to look at it (founder 2026-12-24): sign-up and both resets. */
  const newPasswordField = (
    <PasswordField
      id="login-new-password"
      name="password"
      autofocus={step === 'forgot-password'}
      label={t('newPassword')}
      autoComplete="new-password"
      hint={t('passwordHint', { min: PASSWORD_MIN })}
      error={errorFor('login-new-password')}
    />
  );

  // ── Returning users ───────────────────────────────────────────────────────────────────────────────────────

  async function onSignIn(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busyRef.current) return;
    // Inside the wait nothing is sent (the API would refuse it anyway); the message is said again.
    if (waitLeft > 0) {
      failWait(waitLeft);
      return;
    }
    const data = new FormData(e.currentTarget);
    const password = text(data, 'password');
    if (!identifier.trim()) {
      fail(t('errIdentifier'), 'login-identifier');
      return;
    }
    if (!password) {
      fail(t('errPasswordEmpty'), 'login-password');
      return;
    }
    await guarded(t('verifying'), async () => (REAL ? signInReal(password) : signInDemo(password)));
  }

  async function signInDemo(password: string): Promise<Outcome> {
    const result = await signInWithPassword(identifier, password);
    if (!result.ok) {
      track('click', { id: 'login_password_failed', path: window.location.pathname });
      if (result.reason === 'locked') {
        startWait((result.until - Date.now()) / 1000, 'password');
      } else if (result.reason === 'blocked') {
        failForm(t('blocked'));
      } else {
        fail(t('errSignIn'), 'login-password');
      }
      return undefined;
    }
    if (result.needsOtp) {
      setStaff(result.account);
      goTo('staff');
      return undefined;
    }
    return done(result.account, `login_${result.account.role}`);
  }

  /**
   * Password sign-in through the API (custom token). Also used right after a password is set (sign-up, phone
   * reset): Firebase then marks the session as a `password` sign-in, which the API refuses by design (no way
   * around its limits), so the browser signs in again the API's way.
   */
  async function signInReal(
    password: string,
    who: string = identifier,
    event: (role: DemoRole) => string = (role) => `login_${role}`,
    flow: AuthFlow = 'password',
  ): Promise<Outcome> {
    const r = await real();
    const attempt = startTiming(flow);
    timing.current = attempt;
    // While the API answers, fetch the likely next page (a customer's landing), so the move after the answer does not
    // wait for its download (a prefetch only; nothing is shown before the sign-in succeeds).
    // Not for a console page: without the staff hint its answer is the 404, which the browser would keep for the landing.
    const likely = afterSignInPath({ next, role: 'customer', locale });
    if (!isConsolePath(likely)) router.prefetch(likely);
    let res = await signInChecked(
      r,
      { identifier: who, password },
      { attempt, phoneProof: flow === 'reset' ? r.phoneProof() : null },
    );
    // Right after a phone-code reset, someone else's guesses may have left the account waiting (visible: `locked`; the
    // account's hidden wait answers like a wrong password: `invalid`, impossible for a password set a moment ago): the
    // fresh session of this reset proves it is the owner, and the API lets it skip both waits (Q-SEC-3). One more try.
    // An ordinary sign-in from a browser holding a fresh Firebase session retries only on a visible wait (`locked`):
    // a wrong-password answer may be a plain typo, and retrying it would count it twice (review 2026-12-03); the server
    // cannot say "held" without linking identifiers.
    if (
      res &&
      !res.ok &&
      ((flow === 'reset' && (res.reason === 'locked' || res.reason === 'invalid')) ||
        (flow !== 'reset' && res.reason === 'locked' && r.hasFreshFirebaseSession(locale)))
    )
      res = await signInChecked(r, { identifier: who, password, phoneToken: true }, { attempt });
    if (!res) {
      reportTiming(attempt, 'bot_check_failed');
      return undefined;
    }
    if (!res.ok) {
      reportTiming(attempt, outcomeOf(res.reason), { failCode: res.code });
      track('click', { id: 'login_password_failed', path: window.location.pathname });
      // The new password is set (forgot password): only the sign-in is left, so that is the step to be on.
      if (flow === 'reset' && ['network', 'unavailable', 'unfinished'].includes(res.reason)) {
        await endHalfSignIn(r);
        setIdentifier(phone);
        setNotice(t('resetDone'));
        goTo('signin', true);
        return undefined;
      }
      if (res.reason === 'invalid') {
        setMissStreak((n) => n + 1);
        fail(t('errSignIn'), 'login-password');
      } else if (res.reason === 'locked')
        startWait(res.retryAfterSeconds ?? 60, flow === 'reset' ? 'reset' : 'password');
      else if (res.reason === 'turnstile') failForm(t('errBotCheck'));
      else if (res.reason === 'blocked') failForm(t('blocked'));
      else if (res.reason === 'network') failForm(t('errNetwork'));
      else if (res.reason === 'unfinished') failForm(t('errUnfinished'));
      else failForm(t('errUnavailable'));
      return undefined;
    }
    if (res.status === 'staff_code') {
      // Speed pass 2 (2026-12-02): the code step opens now and the SMS send (8-10 s measured) runs behind it; the
      // password was verified by the API before it named the phone, so nothing is sent earlier than before.
      staffChallenge.set(res.staffChallenge);
      pendingPassword.current = password;
      setIdentifier(who);
      setStaffPhone(res.phone);
      attempt.note({ codeStepMs: attempt.elapsed() });
      // While the SMS travels and the code is typed (staff confirm speed, 2026-12-03): fetch the staff landing and the
      // admin data client, and keep the API connection warm. Prefetches only; nothing is shown before the sign-in ends.
      // The API has just confirmed a staff account: with the hint the server renders the console for this prefetch (else
      // 404), and `full` because the page renders per request. Left halfway, the next page load clears the hint.
      writeStaffHint(true);
      router.prefetch(afterSignInPath({ next, role: 'admin', locale }), { kind: PrefetchKind.FULL });
      void import('@/lib/admin-api').catch(() => undefined);
      warmSignInApi(API_BASE);
      goTo('staff');
      setStaffSendState('sending');
      void startStaffSend(r, res.phone, attempt); // never rejects: its own handlers show the outcome
      return undefined;
    }
    attempt.note({ exchangeMs: res.timing.exchangeMs, ...res.timing.server });
    const finished = await attempt.stage('finishMs', () => finishReal(event, res.me));
    reportTiming(attempt, finished === 'leaving' ? 'ok' : 'error');
    return finished;
  }

  /**
   * Staff: send the code behind the open step. The answer is shown on the step (status line, or the error with the
   * resend open at once); a newer send or leaving the step drops a late answer. `attempt` (first send only) is reported.
   */
  function startStaffSend(r: RealClient, phoneE164: string, attempt?: AuthTiming): Promise<boolean> {
    const captchaWarm = r.captchaWarmState();
    const send = () => r.sendPhoneCode(phoneE164, locale, RECAPTCHA_ID, 'staff');
    return staffSend.current.start(attempt ? () => attempt.stage('smsSendMs', send) : send).then(
      (sent) => {
        // Replaced or left: nothing to show.
        if (sent === null || (!sent.ok && sent.reason === 'left')) return false;
        if (attempt) reportTiming(attempt, sent.ok ? 'ok' : 'error', { captchaWarm });
        if (!sent.ok) {
          setStaffSendState('failed');
          phoneFail(sent.reason === 'phone' ? 'unavailable' : sent.reason);
          return false;
        }
        setStaffSendState('sent');
        track('auth_code_sent', { kind: 'staff', resend: !attempt, path: window.location.pathname });
        if (attempt) announce(t('staffCodeSent'));
        return true;
      },
      () => {
        setStaffSendState('failed');
        failForm(t('errSend', { phone: supportPhone }));
        return false;
      },
    );
  }

  /** The Submit button of a code form: the same call as the automatic one, with the field's value. */
  function onCodeForm(run: (otp: string, auto: boolean) => Promise<void>) {
    return (e: SyntheticEvent<HTMLFormElement>) => {
      e.preventDefault();
      void run(text(new FormData(e.currentTarget), 'otp'), false);
    };
  }

  /** A code is about to be checked: count it (never the code) and, when it left by itself, say so in the live region. */
  function codeSent(kind: 'signup' | 'reset' | 'staff', auto: boolean) {
    track('code_submitted', { kind, auto, path: window.location.pathname });
    if (auto) announce(t('checkingCode'));
  }

  async function submitStaffCode(otp: string, auto: boolean) {
    if (busyRef.current) return;
    if (waitLeft > 0) {
      failWait(waitLeft);
      return;
    }
    if (!/^\d{6}$/.test(otp)) {
      failOtp();
      return;
    }
    codeSent('staff', auto);
    if (!REAL) {
      if (!staff || !completeStaffSignIn(staff.id, otp)) {
        failOtp();
        return;
      }
      await guarded(t('verifying'), () => Promise.resolve(done(staff, `login_${staff.role}`)));
      return;
    }
    await guarded(t('verifying'), async () => {
      const r = await real();
      const attempt = startTiming('staff_code');
      const since = performance.now();
      // The code belongs to the send running behind the step: wait for it (Firebase checks a code against that send).
      const sent = await attempt.stage('sendWaitMs', () => staffSend.current.latest());
      if (sent && !sent.ok) {
        if (sent.reason !== 'left') phoneFail(sent.reason === 'phone' ? 'unavailable' : sent.reason);
        return undefined;
      }
      timing.current = attempt;
      // A signed challenge from the password step replaces the second bot check (single use; the API falls back to
      // a Cloudflare check when it is refused). Without one, the check runs beside the code check (the token is
      // single use, so one that is not needed - wrong code - is simply dropped). `botCheck` never rejects.
      const token = staffChallenge.has() ? undefined : botCheck();
      const confirmed = await attempt.stage('codeConfirmMs', () => r.confirmPhoneCode(otp));
      if (!confirmed.ok) {
        // A mistyped code keeps the challenge for the next try.
        reportTiming(attempt, confirmed.reason === 'unchecked' ? 'error' : 'invalid', {
          failCode: confirmed.code,
        });
        codeFail(confirmed.reason);
        return undefined;
      }
      track('auth_code_verified', { kind: 'staff', path: window.location.pathname });
      const res = await signInChecked(
        r,
        { identifier, password: pendingPassword.current, phoneToken: true },
        { started: token, attempt, staffChallenge: staffChallenge.take() || undefined },
      );
      // The SMS code is spent: a refusal here is retried with a new code, so the phone session is not kept.
      if (!res) {
        await endHalfSignIn(r);
        reportTiming(attempt, 'bot_check_failed');
        setCodeExpired(true);
        failForm(t(staffRefusal(null)));
        return undefined;
      }
      if (!res.ok || res.status !== 'signed_in') {
        await endHalfSignIn(r);
        reportTiming(attempt, res.ok ? 'error' : outcomeOf(res.reason), res.ok ? {} : { failCode: res.code });
        const reason = res.ok ? res.status : res.reason;
        setCodeExpired(true);
        if (reason === 'staff_expired') codeFail('expired');
        else if (!res.ok && res.reason === 'locked') startWait(res.retryAfterSeconds ?? 60, 'staff_code');
        else failForm(t(staffRefusal(reason)));
        return undefined;
      }
      pendingPassword.current = '';
      // The Google calls inside the confirm and the exchange, from Resource Timing (2026-12-03).
      attempt.note({ exchangeMs: res.timing.exchangeMs, ...res.timing.server, ...r.googleSplitSince(since) });
      const finished = await attempt.stage('finishMs', () => finishReal((role) => `login_${role}`, res.me));
      reportTiming(attempt, finished === 'leaving' ? 'ok' : 'error');
      return finished;
    });
  }

  /** Resend the code of the current step (demo: nothing to send). Never rejects: the button must open again. */
  async function resendCode(): Promise<boolean> {
    if (!REAL) return true;
    const r = await real().catch(() => null);
    if (!r) {
      failForm(t('errNetwork'));
      return false;
    }
    if (step === 'staff') {
      setStaffSendState('sending');
      const ok = await startStaffSend(r, staffPhone);
      if (ok) {
        setCodeExpired(false);
        setError(null);
      }
      return ok;
    }
    const target = `+91${phone}`;
    const kind = step === 'signup-otp' ? 'signup' : 'reset';
    const sent = await r.sendPhoneCode(target, locale, RECAPTCHA_ID, kind).catch(() => null);
    if (!sent) {
      failForm(t('errSend', { phone: supportPhone }));
      return false;
    }
    if (!sent.ok) {
      if (sent.reason !== 'left') phoneFail(sent.reason === 'phone' ? 'unavailable' : sent.reason);
      return false;
    }
    track('auth_code_sent', {
      kind,
      resend: true,
      path: window.location.pathname,
    });
    setCodeExpired(false);
    setError(null);
    return true;
  }

  // ── New users ─────────────────────────────────────────────────────────────────────────────────────────────

  function onPhone(target: Step) {
    return async (e: SyntheticEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (busyRef.current) return;
      const normalised = normalisePhone(phone);
      if (!normalised) {
        fail(t('errPhone'), 'login-phone');
        return;
      }
      setPhone(normalised);
      const kind = target === 'signup-otp' ? 'signup' : 'reset';
      await guarded(t('sendingCode'), async () => {
        if (REAL) {
          const r = await real();
          const sent = await r.sendPhoneCode(`+91${normalised}`, locale, RECAPTCHA_ID, kind);
          if (!sent.ok) {
            if (sent.reason !== 'left') phoneFail(sent.reason);
            return undefined;
          }
        }
        track('click', {
          id: target === 'signup-otp' ? 'signup_otp_sent' : 'reset_otp_sent',
          path: window.location.pathname,
        });
        track('auth_code_sent', {
          kind,
          resend: false,
          path: window.location.pathname,
        });
        goTo(target);
        return undefined;
      });
    };
  }

  /** The code proved the number is theirs, so it is safe to say an account exists. */
  function phoneHasAccount() {
    setIdentifier(phone);
    setNotice(t('phoneInUse'));
    goTo('signin', true);
  }

  async function submitSignUpCode(otp: string, auto: boolean) {
    if (busyRef.current) return;
    if (!REAL) {
      codeSent('signup', auto);
      const result = verifyPhoneOtp(phone, otp);
      if (result.ok) track('auth_code_verified', { kind: 'signup', path: window.location.pathname });
      if (!result.ok) failOtp();
      else if (result.exists) phoneHasAccount();
      else goTo('signup-profile');
      return;
    }
    if (!/^\d{6}$/.test(otp)) {
      failOtp();
      return;
    }
    codeSent('signup', auto);
    await guarded(t('verifying'), async () => {
      const r = await real();
      const confirmed = await r.confirmPhoneCode(otp);
      if (!confirmed.ok) {
        codeFail(confirmed.reason);
        return undefined;
      }
      track('auth_code_verified', { kind: 'signup', path: window.location.pathname });
      if (confirmed.hasPassword) {
        await r.signOutReal();
        phoneHasAccount();
      } else goTo('signup-profile');
      return undefined;
    });
  }

  async function onProfile(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busyRef.current) return;
    const data = new FormData(e.currentTarget);
    const name = text(data, 'name').trim();
    const email = text(data, 'email').trim();
    if (name.length < 2) {
      fail(t('errName'), 'login-name');
      return;
    }
    if (!EMAIL.test(email)) {
      fail(t('errEmail'), 'login-email');
      return;
    }
    const password = text(data, 'password');
    if (!checkNewPassword(password, { phone, email, name })) return;
    const language = locale === 'hi' ? 'hi' : 'en';
    await guarded(t('verifying'), async () => {
      if (!REAL) {
        const result = await signUp({ phone, name, email, password, language });
        if (!result.ok) {
          if (result.reason === 'email_in_use') fail(t('emailInUse'), 'login-email');
          else phoneHasAccount();
          return undefined;
        }
        return done(result.account, 'sign_up');
      }
      const r = await real();
      // The offers box is never pre-ticked: an absent box in the form data is an explicit "no" (recorded as the choice only).
      const offersOptIn = data.get('offersOptIn') === 'on';
      const typed: ProfileChoice = { name, language, offersOptIn };
      unsaved.current = { phone, choice: typed };
      const end = await r.endSignUp(
        {
          hasSession: r.hasSession,
          sessionHasPassword: r.sessionHasPassword,
          loadMe: r.loadMe,
          saveProfile: async (me, choice) => {
            const saved = await r.saveProfile(me, choice);
            if (saved) unsaved.current = null;
            if (saved && !me.name) firstOffers.current = offersOptIn;
            return saved;
          },
          linkEmailPassword: () => r.linkEmailPassword(email, password),
        },
        typed,
        async () => {
          // Linking turned the session into a `password` sign-in, which the API refuses: sign in the API's way.
          const attempt = startTiming('signup');
          timing.current = attempt;
          const session = await signInChecked(
            r,
            { identifier: `+91${phone}`, password },
            { attempt, phoneProof: r.phoneProof() },
          );
          if (!session) reportTiming(attempt, 'bot_check_failed');
          else if (!session.ok) reportTiming(attempt, outcomeOf(session.reason), { failCode: session.code });
          else {
            if (session.status === 'signed_in')
              attempt.note({ exchangeMs: session.timing.exchangeMs, ...session.timing.server });
            reportTiming(attempt, session.status === 'signed_in' ? 'ok' : 'error');
          }
          return session;
        },
      );
      /** The account exists and this browser is not signed in: "Sign in" with the number filled in, and why. */
      const signInStep = async () => {
        await endHalfSignIn(r);
        setIdentifier(phone);
        setNotice(end.kind === 'blocked' ? null : t('accountReadySignIn'));
        goTo('signin', true);
      };
      switch (end.kind) {
        case 'stay':
          if (end.message) failForm(t(end.message));
          return undefined;
        case 'email_in_use':
          fail(t('emailInUse'), 'login-email');
          return undefined;
        case 'bad_email':
          fail(t('errEmail'), 'login-email');
          return undefined;
        case 'weak_password':
          fail(t('errPassword_common'), 'login-new-password');
          return undefined;
        case 'confirm_again':
          await endHalfSignIn(r);
          confirmAgain('signup-phone');
          return undefined;
        case 'blocked':
          await signInStep();
          failForm(t('blocked'));
          return undefined;
        case 'account_ready':
          await signInStep();
          return undefined;
        case 'signed_in':
      }
      const { me } = end;
      // The one-time verification email (from the API, linking to /auth/action). A failed send is not fatal: the account
      // area offers "send again".
      await r.resendVerification(locale).catch(() => undefined);
      // The box was changed between two presses: the first one is on record, so the change goes the way the account switch does.
      if (firstOffers.current !== null && firstOffers.current !== offersOptIn)
        void import('@/lib/notices-api').then((m) =>
          m.saveNoticePreferences(locale, { promotions: offersOptIn }),
        );
      try {
        mergeCart(locale === 'hi' ? 'hi' : 'en', clearEarlierAccount(me.phone));
        // New accounts land on the home page (founder 2026-12-02): mark this device so it greets the account and reminds
        // it to verify its email (`components/home/welcome-reminder.tsx`).
        writeWelcome(browserStore(), { uid: me.authUid, now: Date.now() });
        setCreated({ account: adoptRealAccount({ ...me, name }), email });
      } catch {
        await signInStep();
        return undefined;
      }
      track('click', { id: 'sign_up', path: window.location.pathname });
      track('auth_signup_completed', { path: window.location.pathname, ...firstTouchProps() });
      goTo('signup-done');
      return undefined;
    });
  }

  // ── Forgot password ───────────────────────────────────────────────────────────────────────────────────────

  /**
   * Forgot password, step 1: the code alone (the new password is asked next), so it can be checked the moment all
   * six digits are in. A right code proves the phone; the next step sets the password under that session.
   */
  async function submitResetCode(otp: string, auto: boolean) {
    if (busyRef.current) return;
    if (!/^\d{6}$/.test(otp)) {
      failOtp();
      return;
    }
    codeSent('reset', auto);
    await guarded(t('verifying'), async () => {
      if (!REAL) {
        const result = verifyPhoneOtp(phone, otp);
        if (!result.ok) failOtp();
        else if (!result.exists) failForm(t('noAccount'));
        else {
          resetOtp.current = otp;
          goTo('forgot-password');
        }
        return undefined;
      }
      const r = await real();
      const confirmed = await r.confirmPhoneCode(otp);
      if (!confirmed.ok) {
        codeFail(confirmed.reason);
        return undefined;
      }
      if (!confirmed.hasPassword) {
        await r.signOutReal();
        failForm(t('noAccount'));
        return undefined;
      }
      goTo('forgot-password');
      return undefined;
    });
  }

  /** Forgot password, step 2: the new password, set under the phone session the code opened. */
  async function onResetPassword(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busyRef.current) return;
    const data = new FormData(e.currentTarget);
    const password = text(data, 'password');
    if (!checkNewPassword(password, { phone })) return;
    await guarded(t('verifying'), async () => {
      if (!REAL) {
        const result = await resetPasswordWithOtp(phone, resetOtp.current, password);
        if (!result.ok) {
          if (result.reason === 'otp') goTo('forgot-otp');
          else failForm(t('noAccount'));
          return undefined;
        }
        resetOtp.current = '';
        return done(result.account, 'password_reset_phone');
      }
      const r = await real();
      const set = await r.setNewPassword(password, locale);
      if (!set.ok) {
        if (set.reason === 'confirm_again') confirmAgain('forgot-phone');
        else if (set.reason === 'weak_password') fail(t('errPassword_common'), 'login-new-password');
        else failForm(t(set.reason === 'network' ? 'errNetwork' : 'errUnavailable'));
        return undefined;
      }
      // The new password made this a `password` session, which the API refuses: sign in the API's way.
      return signInReal(password, `+91${phone}`, () => 'password_reset_phone', 'reset');
    });
  }

  async function onResetEmail(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busyRef.current) return;
    const email = text(new FormData(e.currentTarget), 'email').trim();
    if (!EMAIL.test(email)) {
      fail(t('errEmail'), 'login-reset-email');
      return;
    }
    await guarded(t('sendingLink'), async () => {
      setResetEmail(email);
      if (REAL) {
        const r = await real();
        // A token the API calls expired or used is replaced once, silently (as in password sign-in).
        const sent = await retryOnce(
          async () => {
            const token = await botCheck();
            return token ? r.sendResetEmail(email, locale, token) : null;
          },
          (result) => result !== null && !result.ok && result.reason === 'turnstile',
        );
        if (!sent) return undefined;
        if (!sent.ok) {
          if (sent.reason === 'turnstile') failForm(t('errBotCheck'));
          else if (sent.reason === 'rate') failForm(t('errTooManyResets'));
          else if (sent.reason === 'network') failForm(t('errNetwork'));
          else failForm(t('errUnavailable'));
          return undefined;
        }
      } else setResetToken(requestEmailReset(email));
      track('click', { id: 'password_reset_email', path: window.location.pathname });
      goTo('forgot-email-sent');
      return undefined;
    });
  }

  async function onResetWithLink(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busyRef.current || !linkToken) return;
    const data = new FormData(e.currentTarget);
    const password = text(data, 'password');
    if (!checkNewPassword(password, { email: resetEmail })) return;
    await guarded(t('verifying'), async () => {
      const result = await resetPasswordWithLink(linkToken, password);
      if (!result.ok) {
        setLinkToken(null);
        goTo('reset-link');
        return undefined;
      }
      track('click', { id: 'password_reset_link', path: window.location.pathname });
      setIdentifier(result.account.email);
      setNotice(t('resetDone'));
      goTo('signin', true);
      return undefined;
    });
  }

  // ── Steps ─────────────────────────────────────────────────────────────────────────────────────────────────

  const phoneForm = (target: Step, title: string, lead: string) => (
    <form noValidate aria-labelledby="login-step-title" onSubmit={(e) => void onPhone(target)(e)}>
      <StepTitle title={title} lead={lead} />
      <label htmlFor="login-phone" className="mt-5 block text-sm font-bold text-ink">
        {t('phone')}
      </label>
      <div className="mt-1 flex items-stretch gap-2">
        <PhonePrefix className="h-12" />
        <input
          data-autofocus
          id="login-phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          maxLength={14}
          required
          value={phone}
          aria-invalid={errorFor('login-phone') ? true : undefined}
          aria-describedby={ids(
            errorId('login-phone'),
            'login-phone-hint',
            target === 'signup-otp' ? 'login-phone-whatsapp' : undefined,
          )}
          onChange={(e) => {
            setPhone(e.target.value);
          }}
          className={`${authInputBase} box-border h-12 min-h-0`}
        />
      </div>
      {fieldError('login-phone')}
      <p id="login-phone-hint" className="mt-1 text-xs text-muted">
        {t('phoneHint')}
      </p>
      {target === 'signup-otp' ? (
        <p id="login-phone-whatsapp" className="mt-1 text-xs text-muted">
          {t('whatsappNote')}
        </p>
      ) : null}
      {formError}
      {submit(t('sendOtp'), t('sendingCode'))}
      {startsAtSignUp && target === 'signup-otp' ? toSignIn : back}
    </form>
  );

  const codeField = (describedBy: string, onCode: (otp: string, auto: boolean) => Promise<void>) => (
    <CodeField
      error={errorFor('login-otp')}
      describedBy={describedBy}
      busy={busy}
      onCode={onCode}
      // A staff send that failed behind the step may be asked again at once (no 30 s wait for a code that never left).
      cooldownOver={codeExpired || (step === 'staff' && staffSendState === 'failed')}
      onResend={resendCode}
      announce={announce}
    />
  );

  const codeSentTo = (title: string) => (
    <>
      <h2 id="login-step-title" className="font-heading text-xl font-extrabold text-ink">
        {title}
      </h2>
      <p className="mt-1 text-sm text-muted">
        <span id="login-otp-sent">{t('otpSent', { phone })}</span>{' '}
        <button
          type="button"
          onClick={() => {
            goTo(step === 'forgot-otp' ? 'forgot-phone' : 'signup-phone');
          }}
          className="inline-flex min-h-6 font-bold text-accent-soft-text underline-offset-4 hover:underline"
        >
          {t('changeNumber')}
        </button>
      </p>
    </>
  );

  let body: ReactNode = null;
  switch (step) {
    case 'signin':
      body = (
        <form noValidate onSubmit={(e) => void onSignIn(e)}>
          <SessionEndedNotice />
          {current && !notice ? (
            <p className="mb-4 rounded-lg bg-pill p-3 text-sm text-ink">
              {current.name ? t('alreadySignedIn', { name: current.name }) : t('alreadySignedInNoName')}{' '}
              <Link
                href={`${prefix}${homeFor(current.role)}`}
                data-track="login_go_account"
                className="font-bold text-accent-soft-text underline underline-offset-2"
              >
                {t('goToAccount')}
              </Link>
            </p>
          ) : null}
          {notice ? (
            <p id="login-notice" className="mb-4 rounded-lg bg-success-bg p-3 text-sm font-bold text-success">
              {notice}
            </p>
          ) : null}
          <label htmlFor="login-identifier" className="block text-sm font-bold text-ink">
            {t('identifier')}
          </label>
          <input
            data-autofocus
            id="login-identifier"
            name="identifier"
            autoComplete="username"
            inputMode="text"
            maxLength={200}
            required
            value={identifier}
            aria-invalid={errorFor('login-identifier') ? true : undefined}
            aria-describedby={ids(
              notice && 'login-notice',
              errorId('login-identifier'),
              'login-identifier-hint',
            )}
            onChange={(e) => {
              setIdentifier(e.target.value);
              setMissStreak(0);
              // The visible wait belongs to what was typed (Q-SEC-3): a corrected phone or email is not held here (the
              // API still decides).
              if (waitUntil !== null) {
                setWaitUntil(null);
                setError((err) => (err?.wait ? null : err));
              }
            }}
            className={authInput}
          />
          {fieldError('login-identifier')}
          <p id="login-identifier-hint" className="mt-1 text-xs text-muted">
            {t('identifierHint')}
          </p>
          <PasswordField
            id="login-password"
            name="password"
            label={t('password')}
            autoComplete="current-password"
            error={errorFor('login-password')}
            inputRef={passwordRef}
          />
          <p className="mt-1 text-right text-sm">
            <button
              type="button"
              onClick={() => {
                goTo('forgot');
              }}
              className={linkButton}
            >
              {t('forgot')}
            </button>
          </p>
          {securityCheck}
          {formError}
          {missStreak >= 5 ? (
            <p className="mt-3 text-sm">
              <button
                type="button"
                onClick={() => {
                  track('click', { id: 'login_stuck_reset', path: window.location.pathname });
                  goTo('forgot');
                }}
                className={linkButton}
              >
                {t('stuckReset')}
              </button>
            </p>
          ) : null}
          {submit(t('signInButton'), t('verifying'), waitShown)}
          <p className="mt-5 text-center text-sm text-muted">
            {t('newHere')}{' '}
            <button
              type="button"
              data-step-signup
              onClick={() => {
                goTo('signup-phone');
              }}
              className={linkButton}
            >
              {t('createAccount')}
            </button>
          </p>
          <p className="mt-2 text-center text-xs text-muted">{t('terms')}</p>

          {REAL ? null : (
            <section
              aria-labelledby="demo-logins"
              className="mt-8 rounded-tile border border-dashed border-line p-4"
            >
              <h2 id="demo-logins" className="text-sm font-extrabold text-ink">
                {t('demoAccounts')}
              </h2>
              <p className="mt-1 text-xs text-muted">
                {t('demoAccountsLead', { password: DEMO_PASSWORD, otp: DEMO_OTP })}
              </p>
              <ul
                data-consistency-exempt="demo-account cards size to their content (name and role wrap)"
                className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {SEEDED_ACCOUNTS.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setIdentifier(a.phone);
                        if (passwordRef.current) passwordRef.current.value = DEMO_PASSWORD;
                        setError(null);
                        passwordRef.current?.focus();
                      }}
                      className="group press flex min-h-14 w-full items-center gap-2 rounded-button border border-line-card bg-surface px-3 py-2 text-left hover:bg-pill"
                    >
                      <IconTile
                        glyph={
                          (a.partnerKinds?.includes('mechanic') ? MECHANIC_CHIP : ROLE_ICON[a.role]).glyph
                        }
                        tone={(a.partnerKinds?.includes('mechanic') ? MECHANIC_CHIP : ROLE_ICON[a.role]).tone}
                        size="sm"
                      />
                      <span className="min-w-0 break-words">
                        <span className="block text-sm font-bold text-ink">
                          {a.partnerKinds?.includes('mechanic') ? t('role_mechanic') : t(`role_${a.role}`)}
                        </span>
                        <span data-user-content className="block break-words text-xs text-muted">
                          {a.name}
                        </span>
                        <span className="block text-xs text-muted tabular-nums">{a.phone}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </form>
      );
      break;

    case 'staff': {
      const shown = REAL ? staffPhone.replace(/^\+91/, '') : (staff?.phone ?? '');
      body = (
        <form noValidate aria-labelledby="login-step-title" onSubmit={onCodeForm(submitStaffCode)}>
          <StepTitle
            title={t('staffTitle')}
            lead={
              REAL && staffSendState === 'sending'
                ? t('staffLeadSending', { phone: shown })
                : t('staffLead', { phone: shown })
            }
          />
          {codeField('login-step-lead', submitStaffCode)}
          {securityCheck}
          {formError}
          {submit(t('verify'), t('verifying'), waitShown)}
          {back}
        </form>
      );
      break;
    }

    case 'signup-phone':
      body = phoneForm('signup-otp', t('signupTitle'), t('signupLead'));
      break;

    case 'signup-otp':
      body = (
        <form noValidate aria-labelledby="login-step-title" onSubmit={onCodeForm(submitSignUpCode)}>
          {codeSentTo(t('otpTitle'))}
          {codeField('login-otp-sent', submitSignUpCode)}
          {formError}
          {submit(t('verify'), t('verifying'))}
        </form>
      );
      break;

    case 'signup-profile':
      body = (
        <form noValidate aria-labelledby="login-step-title" onSubmit={(e) => void onProfile(e)}>
          <StepTitle title={t('profileTitle')} lead={t('profileLead')} />
          {usernameFor(phone)}
          <label htmlFor="login-name" className="mt-5 block text-sm font-bold text-ink">
            {t('name')}
          </label>
          <input
            data-autofocus
            id="login-name"
            name="name"
            autoComplete="name"
            maxLength={100}
            required
            aria-invalid={errorFor('login-name') ? true : undefined}
            aria-describedby={errorId('login-name')}
            className={authInput}
          />
          {fieldError('login-name')}
          <label htmlFor="login-email" className="mt-4 block text-sm font-bold text-ink">
            {t('email')}
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={200}
            required
            aria-invalid={errorFor('login-email') ? true : undefined}
            aria-describedby={errorId('login-email')}
            className={authInput}
          />
          {fieldError('login-email')}
          {newPasswordField}
          {/* Offers on WhatsApp (founder 2026-12-20): a real checkbox, never pre-ticked; ticking records the marketing consent. */}
          <div className="mt-5">
            <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm font-bold text-ink">
              <input
                type="checkbox"
                name="offersOptIn"
                defaultChecked={false}
                aria-describedby="login-offers-help"
                className="mt-0.5 size-5 shrink-0 accent-accent-button"
              />
              <span>{t('offersOptIn')}</span>
            </label>
            <p id="login-offers-help" className="ml-8 max-w-prose text-sm font-normal text-muted">
              {t('offersOptInHelp')}
            </p>
          </div>
          {securityCheck}
          {formError}
          {submit(t('create'), t('verifying'))}
        </form>
      );
      break;

    case 'signup-done':
      body = (
        <div>
          <StepTitle
            focusHeading
            title={t('accountCreated')}
            lead={t('verifyEmailSent', { email: created?.email ?? '' })}
          />
          <button
            type="button"
            onClick={() => {
              if (created)
                void guarded(t('verifying'), () => Promise.resolve(done(created.account, 'sign_up_done')));
            }}
            aria-disabled={busy || undefined}
            className={`${primary} mt-5`}
          >
            {t('continue')}
          </button>
        </div>
      );
      break;

    case 'forgot':
      body = (
        <div>
          <StepTitle title={t('forgotTitle')} lead={t('forgotLead')} />
          <ul className="mt-5 space-y-3">
            {(
              [
                ['forgot-phone', Smartphone, t('forgotByPhone'), t('forgotByPhoneHint')],
                [
                  'forgot-email',
                  Mail,
                  t('forgotByEmail'),
                  t('forgotByEmailHint', { minutes: RESET_LINK_MINUTES }),
                ],
              ] as const
            ).map(([target, icon, label, hint], i) => (
              <li key={target}>
                <button
                  type="button"
                  data-autofocus={i === 0 ? true : undefined}
                  onClick={() => {
                    // Carry over what was already typed as the sign-in identifier (WCAG 3.3.7).
                    if (target === 'forgot-phone' && !phone) setPhone(normalisePhone(identifier) ?? '');
                    goTo(target);
                  }}
                  className="group press flex min-h-16 w-full items-center gap-3 rounded-tile border border-line-card bg-surface px-4 py-3 text-left hover:bg-pill"
                >
                  <IconTile glyph={icon} tone={target === 'forgot-phone' ? 'blue' : 'teal'} size="md" />
                  <span>
                    <span className="block text-sm font-bold text-ink">{label}</span>
                    <span className="block text-xs text-muted">{hint}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {/* New people end up here too: a password they never had is not a forgotten one. */}
          <p className="mt-5 text-center text-sm text-muted">
            {t('newHere')}{' '}
            <button
              type="button"
              onClick={() => {
                if (!phone) setPhone(normalisePhone(identifier) ?? '');
                track('click', { id: 'forgot_create_account', path: window.location.pathname });
                goTo('signup-phone');
              }}
              className={linkButton}
            >
              {t('createAccount')}
            </button>
          </p>
          {back}
        </div>
      );
      break;

    case 'forgot-phone':
      body = phoneForm('forgot-otp', t('resetPhoneTitle'), t('resetPhoneLead'));
      break;

    case 'forgot-otp':
      body = (
        <form noValidate aria-labelledby="login-step-title" onSubmit={onCodeForm(submitResetCode)}>
          {codeSentTo(t('resetOtpTitle'))}
          {codeField('login-otp-sent', submitResetCode)}
          {formError}
          {submit(t('verify'), t('verifying'))}
          {back}
        </form>
      );
      break;

    case 'forgot-password':
      body = (
        <form noValidate aria-labelledby="login-step-title" onSubmit={(e) => void onResetPassword(e)}>
          <StepTitle title={t('resetPasswordTitle')} lead={t('resetPasswordLead')} />
          {usernameFor(phone)}
          {newPasswordField}
          {securityCheck}
          {formError}
          {submit(t('savePassword'), t('verifying'))}
          {back}
        </form>
      );
      break;

    case 'forgot-email':
      body = (
        <form noValidate aria-labelledby="login-step-title" onSubmit={(e) => void onResetEmail(e)}>
          <StepTitle title={t('resetEmailTitle')} lead={t('resetEmailLead')} />
          <label htmlFor="login-reset-email" className="mt-5 block text-sm font-bold text-ink">
            {t('email')}
          </label>
          <input
            data-autofocus
            id="login-reset-email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={200}
            required
            defaultValue={resetEmail || (EMAIL.test(identifier.trim()) ? identifier.trim() : '')}
            aria-invalid={errorFor('login-reset-email') ? true : undefined}
            aria-describedby={errorId('login-reset-email')}
            className={authInput}
          />
          {fieldError('login-reset-email')}
          {formError}
          {securityCheck}
          {submit(t('sendLink'), t('sendingLink'))}
          {back}
        </form>
      );
      break;

    case 'forgot-email-sent':
      body = (
        <div>
          <StepTitle
            focusHeading
            title={t('emailSentTitle')}
            lead={t('emailSent', { email: resetEmail, minutes: RESET_LINK_MINUTES })}
          />
          {REAL ? null : (
            <div className="mt-5 rounded-tile border border-dashed border-line p-4 text-sm">
              {resetToken ? (
                <>
                  <p className="text-xs text-muted">{t('demoInboxNote')}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setLinkToken(resetToken);
                      goTo('reset-link');
                    }}
                    className={`${linkButton} mt-1`}
                  >
                    {t('demoInbox')}
                  </button>
                </>
              ) : (
                <p className="text-xs text-muted">{t('demoNoEmail')}</p>
              )}
            </div>
          )}
          {back}
        </div>
      );
      break;

    case 'reset-link':
      body =
        linkToken && resetLinkValid(linkToken) ? (
          <form noValidate aria-labelledby="login-step-title" onSubmit={(e) => void onResetWithLink(e)}>
            <StepTitle title={t('resetLinkTitle')} lead={t('resetLinkLead', { email: resetEmail })} />
            {usernameFor(resetEmail)}
            {newPasswordField}
            {formError}
            {submit(t('savePassword'), t('verifying'))}
          </form>
        ) : (
          <div>
            <StepTitle focusHeading title={t('resetLinkTitle')} lead={t('resetLinkExpired')} />
            <button
              type="button"
              onClick={() => {
                goTo('forgot-email');
              }}
              className={`${primary} mt-5`}
            >
              {t('newLink')}
            </button>
            {back}
          </div>
        );
      break;
  }

  return (
    <div
      ref={root}
      onFocusCapture={onFirstTouch}
      data-auth-flow={step.startsWith('signup') ? 'signup' : 'signin'}
    >
      {body}
      {/* Stable across steps, so a step change never unmounts the reCAPTCHA badge (inline, not fixed). */}
      {REAL ? (
        <>
          <div id={RECAPTCHA_ID} className={RECAPTCHA_HOST_CLASS} />
          <RecaptchaNotice className="mt-6" />
        </>
      ) : null}
      {regions}
    </div>
  );
}

/**
 * Step heading and lead. `focusHeading`: the step has no field, so its heading takes focus and the lead is read
 * with it (a11y review 2026-11-09: otherwise "Back to sign in" took focus and the message was never heard).
 */
function StepTitle({ title, lead, focusHeading }: { title: string; lead: string; focusHeading?: boolean }) {
  return (
    <>
      <h2
        id="login-step-title"
        tabIndex={focusHeading ? -1 : undefined}
        data-autofocus={focusHeading ? true : undefined}
        aria-describedby={focusHeading ? 'login-step-lead' : undefined}
        className="font-heading text-xl font-extrabold text-ink"
      >
        {title}
      </h2>
      <p id="login-step-lead" className="mt-1 text-sm text-muted">
        {lead}
      </p>
    </>
  );
}

/**
 * 6-digit code with a 30-second resend timer (modern-web-guidance sms-otp-form pattern). The resend button is
 * always there (disabled by `aria-disabled` while counting down) so focus never drops; the countdown is plain
 * text, not a live region; a pasted SMS or "123 456" is reduced to its 6 digits (WCAG 3.3.8). `cooldownOver`:
 * the code expired, so a new one may be asked for at once.
 */
function CodeField({
  error,
  describedBy,
  busy,
  onCode,
  cooldownOver,
  onResend,
  announce,
}: {
  error: string | null;
  describedBy?: string;
  /** A step action is running (Submit or the automatic check). */
  busy: boolean;
  /** Checks the code; called by itself at full length (`auto`) and by the form's Submit button. */
  onCode: (code: string, auto: boolean) => Promise<void>;
  cooldownOver: boolean;
  onResend: () => Promise<boolean>;
  announce: (message: string) => void;
}) {
  const t = useTranslations('auth');
  // The code goes to the server by itself once all six digits are in (user, 2026-11-25); Submit stays as the fallback.
  // The bot check, where a step has one, is awaited inside the step's action, so the code is always `ready`.
  const { inputProps, setValue } = useAutoSubmitCode({ length: CODE_LENGTH, submit: onCode, busy });
  const { phone: supportPhone, phoneE164 } = useContact();
  const chat = useWhatsappLink();
  const [resends, setResends] = useState(0);
  const [resendAt, setResendAt] = useState(() => Date.now() + RESEND_SECONDS * 1000);
  const [now, setNow] = useState(() => Date.now());
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (now >= resendAt) return;
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [now, resendAt]);

  const waitSeconds = cooldownOver ? 0 : Math.max(0, Math.ceil((resendAt - now) / 1000));
  const waiting = waitSeconds > 0 || sending;
  /** Two new codes asked for and still none: a person can help (founder 2026-12-24: some SMS never arrive). */
  const helpShown = REAL && resends >= HELP_AFTER_RESENDS;
  const helpLink =
    'inline-flex min-h-6 items-center font-bold text-accent-soft-text underline underline-offset-4';
  return (
    <>
      <label htmlFor="login-otp" className="mt-5 block text-sm font-bold text-ink">
        {t('otpLabel')}
      </label>
      <input
        data-autofocus
        id="login-otp"
        name="otp"
        type="text"
        required
        {...inputProps}
        aria-invalid={error ? true : undefined}
        aria-describedby={ids(
          error && 'login-otp-error',
          describedBy,
          'login-otp-hint',
          helpShown && 'login-otp-help',
        )}
        className={`${authInput} text-center font-heading text-2xl font-extrabold tracking-[0.5em] tabular-nums`}
      />
      {error ? (
        <p id="login-otp-error" className="mt-1 text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
      <p id="login-otp-hint" className="mt-1 text-xs text-muted">
        {REAL ? t('otpHint') : t('demoHint', { otp: DEMO_OTP })} {t('codeAutoHint', { length: CODE_LENGTH })}
      </p>
      <p className="mt-2 text-center text-sm">
        {REAL && waitSeconds === 0 ? <span className="text-muted">{t('noCodeYet')} </span> : null}
        <button
          type="button"
          aria-disabled={waiting || undefined}
          onClick={() => {
            if (waiting) return;
            setSending(true);
            // The button opens again whatever happens (review 2026-12-25).
            const sent = onResend().catch(() => false);
            void sent.then((ok) => {
              setSending(false);
              setResends((n) => n + 1);
              if (!ok) return;
              const at = Date.now();
              setNow(at);
              setResendAt(at + RESEND_SECONDS * 1000);
              setValue('');
              announce(t('resent'));
              document.getElementById('login-otp')?.focus();
            });
          }}
          className={linkButton}
        >
          {waitSeconds > 0 ? t('resendIn', { seconds: waitSeconds }) : t('resend')}
        </button>
      </p>
      {helpShown ? (
        <p id="login-otp-help" className="mt-3 rounded-lg bg-pill p-3 text-center text-sm text-ink">
          {t.rich('noCodeHelp', {
            phone: supportPhone,
            tel: (chunks) => (
              <a href={`tel:${phoneE164}`} data-track="login_no_code_call" className={helpLink}>
                {chunks}
              </a>
            ),
            chat: (chunks) => (
              <a
                href={chat(t('noCodeDraft'))}
                target="_blank"
                rel="noopener noreferrer"
                data-track="login_no_code_chat"
                className={helpLink}
              >
                {chunks}
              </a>
            ),
          })}
        </p>
      ) : null}
    </>
  );
}

/** The kind of account for analytics (growth, 2026-12-01): staff visitors are left out of visitor metrics. */
function actorOf(role: DemoRole): 'customer' | 'partner' | 'staff' {
  if (role === 'admin') return 'staff';
  return role === 'customer' ? 'customer' : 'partner';
}
