import { createHash } from 'node:crypto';
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  activeBlockLevels,
  discardUnissuedSession,
  ensureUser,
  findPasswordAccount,
  findUserRecord,
  finishCodeAttempts,
  getTradeProfile,
  linkApplicantOwner,
  loadGrants,
  recordServerEvent,
  recordSignInAudit,
  recordStaffSignIn,
  startUserSession,
} from '@mechdost/db/repo';
import { blindIndex, type Keyring } from '@mechdost/db/crypto';
import {
  parseSignInIdentifier,
  PHONE_PROOF_MAX_AGE_SECONDS,
  SIGNIN_DISABLE_AFTER_MISSES,
  SIGNIN_SUGGEST_RESET_MISSES,
  STAFF_2FA_CLAIM,
  STAFF_CODE_MAX_AGE_SECONDS,
} from '@mechdost/shared/auth';
import { blockEffects } from '@mechdost/shared/customers';
import { parseUserAgent, SESSION_CLAIM } from '@mechdost/shared/devices';
import { PASSWORD_CHANGE_WINDOW_MS } from '../auth/email-actions';
import { announcePasswordChange } from '../auth/password-notice';
import { StageTimer } from '../auth/server-timing';
import { readStaffChallenge, signStaffChallenge, STAFF_CHALLENGE_TTL_SECONDS } from '../auth/staff-challenge';
import { TokenError, type VerifiedToken } from '../auth/token-verifier';
import { ApiError } from '../errors';
import { log, safeError } from '../logger';
import { BEARER } from '../middleware/auth';
import { enforceRate } from '../middleware/rate-limit';
import { RateLimitUnavailable, type RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { Me, meView } from './me-view';
import { errorResponses } from './schemas';

/**
 * Password sign-in (spec 01 "Password sign-in", decision 2026-11-01). Phone number or email + password →
 * Firebase custom token; the browser then calls `signInWithCustomToken`. Accounts are only made by phone
 * sign-up, so this route never creates one.
 *
 * - Per-IP limit first, then Turnstile, then the growing waits (Q-SEC-3, decision 2026-12-03), all **failing
 *   closed** (Q18). Every checked attempt is counted atomically **before** Firebase is asked (security review
 *   2026-11-09: a read-then-count let parallel guesses through). Two counts (`auth/signin-throttle.ts`): the typed
 *   identifier's (keyed hash; visible: past three free misses each further try waits longer, 2 s … 5 min; a try inside
 *   the wait is 429 + Retry-After, not counted, never sent to Firebase) and the account's (hidden: a try inside it is
 *   answered exactly like a wrong password and the password is not checked against the account), so the phone and the
 *   email of one account share one guess budget without anything on the wire linking them. An unknown identifier gets
 *   a stand-in account count, so the work is the same. A right password clears both. No lock a stranger can hold: a
 *   fresh Firebase session of the account (a phone-code reset, the staff code) skips both waits, 3 times a day per
 *   account, and the try is still counted. A sent token is always verified, so every path does the same work.
 * - A confirmed SMS code stands in for Turnstile (founder 2026-12-24; `phoneProof`): the ID token of a phone-code session of this
 *   very account and number, at most ten minutes old, a few times, never for staff. Sign-up and a reset by phone end this way.
 * - One answer for an unknown account and a wrong password, after the same Firebase call (constant work).
 * - Staff (any platform/city grant): the password alone returns `staff_code` and the account's phone; the client
 *   signs in with a phone code and repeats this call with that fresh phone ID token as Bearer → a custom token
 *   with the `staff_2fa` claim, which staff routes require (middleware/auth.ts).
 */
const SIGN_IN_PER_IP: RateRule = { name: 'auth_pw_ip', limit: 60, windowSeconds: 3600, failClosed: true };
/** Asked when no account matches, so unknown and known identifiers cost the same (RFC 2606 domain). */
const NO_ACCOUNT_EMAIL = 'no-account@invalid.mechdost.example';

const Body = z
  .object({
    identifier: z.string().min(1).max(254),
    password: z.string().min(1).max(256),
    /** Required unless the Bearer token is this account's fresh phone-code session (never staff), or a valid `staffChallenge` comes with it. */
    turnstileToken: z.string().min(1).max(2048).optional(),
    /** Returned by the first staff call; lets the second call skip the Cloudflare check (decision 2026-11-25). */
    staffChallenge: z.string().min(1).max(700).optional(),
  })
  .strict()
  .openapi('PasswordSignIn');

const Result = z
  .union([
    z.object({
      status: z.literal('signed_in'),
      customToken: z.string(),
      /** The device's resume secret (response body only, never a token claim; security review 2026-11-29). */
      resumeKey: z.string().optional(),
      /** The same view as `GET /v1/me`, so the browser can navigate without that call first (2026-12-02). */
      me: Me,
    }),
    z.object({ status: z.literal('staff_code'), phone: z.string(), staffChallenge: z.string().optional() }),
  ])
  .openapi('PasswordSignInResult');

const route = createRoute({
  method: 'post',
  path: '/auth/password',
  tags: ['auth'],
  summary: 'Sign in with phone number or email + password (staff: then repeat with a fresh phone token)',
  request: { body: { required: true, content: { 'application/json': { schema: Body } } } },
  responses: {
    200: {
      description: 'Signed in, or the staff phone step',
      content: { 'application/json': { schema: Result } },
    },
    ...errorResponses,
  },
});

/**
 * Sign-in page warm-up (sign-in speed pass 2, 2026-12-02): opens the API's connections to Cloudflare and Identity Toolkit
 * while the person types, so the sign-in that follows skips the TLS handshakes (~0.5 s). Takes nothing, says nothing,
 * changes no state; the outside calls happen at most once per 20 s for the whole process (`keepalive-http.ts`), so
 * calling it often costs nothing. Under the global per-IP API limit like every `/v1` route.
 */
const warmRoute = createRoute({
  method: 'post',
  path: '/auth/warm',
  tags: ['auth'],
  summary: 'Warm the sign-in path (no body, no effect on any account)',
  responses: { 204: { description: 'Accepted' }, ...errorResponses },
});

/** A staff challenge works once (its nonce is counted in the fail-closed store); the window outlives the token. */
const STAFF_CHALLENGE_ONCE: RateRule = {
  name: 'staff_challenge_once',
  limit: 1,
  windowSeconds: STAFF_CHALLENGE_TTL_SECONDS + 60,
  failClosed: true,
};

/**
 * How often one phone-code session may stand in for Cloudflare: enough for a lost answer and a second press, too few to guess with
 * (the account's waits are unchanged behind it). Keyed by uid and sign-in time, so a refreshed token is the same session.
 */
export const PHONE_PROOF_PER_SESSION: RateRule = {
  name: 'phone_proof',
  limit: 5,
  windowSeconds: PHONE_PROOF_MAX_AGE_SECONDS,
  failClosed: true,
};

export const unavailable = () =>
  new ApiError(503, 'AUTH_UNAVAILABLE', 'Sign-in is unavailable right now — please try again shortly');

/** Rate-limit store errors on sign-in rules mean "refuse", never "allow" (Q18). */
/** A staff phone session may finish one staff sign-in (keyed by uid and sign-in time). */
const STAFF_CODE_ONCE: RateRule = {
  name: 'staff_code_once',
  limit: 1,
  windowSeconds: STAFF_CODE_MAX_AGE_SECONDS,
  failClosed: true,
};

export async function closed<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (err) {
    if (err instanceof RateLimitUnavailable) throw unavailable();
    throw err;
  }
}

/** Keys and audit rows never hold the typed phone/email: a hash for keys, a truncated IP for the audit. */
export const keyOf = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * The rate-limit key of a phone number or an email: made with the data keyring's index key (HMAC). A plain hash of a phone number is
 * found by trying all numbers within minutes; it stays only for development without a keyring (production always has one).
 */
export const contactKey = (contact: string, keyring: Keyring | null | undefined, purpose: string): string =>
  keyring ? blindIndex(contact, keyring, purpose) : keyOf(contact);

/** Escapes from the waits per account per day (review 2026-12-03, M1); staff included. Fails closed. */
export const SIGNIN_ESCAPE_PER_ACCOUNT: RateRule = {
  name: 'signin_escape',
  limit: 3,
  windowSeconds: 86_400,
  failClosed: true,
};

/** The account's hidden count (Q-SEC-3); also the only count of a signed-in password change. */
export const accountThrottleKey = (userId: string) => `u:${userId}`;

/**
 * The two wait keys of a sign-in (Q-SEC-3): the typed identifier's (a keyed hash of the normalised identifier: the
 * data keyring's index key, which production always has; development without a keyring falls back to a plain hash)
 * and the account's (its id; for an unknown identifier a stand-in derived from the same hash, so the work is the same).
 * Never the typed text.
 */
export function throttleKeys(
  account: { userId: string; phone: string | null; email: string | null } | null,
  identifier: string,
  keyring: Keyring | null | undefined,
): { key: string; account: string; cleared: string[] } {
  const hashOf = (typed: string) => {
    const ident = parseSignInIdentifier(typed);
    const normal = ident ? `${ident.kind}:${ident.value}` : `raw:${typed.trim().toLowerCase()}`;
    return contactKey(normal, keyring, 'signin_throttle');
  };
  const hash = hashOf(identifier);
  const key = `i:${hash}`;
  const accountKey = account ? accountThrottleKey(account.userId) : `a:${hash}`;
  // A right password clears the account and every way of naming it (its phone and its email), not only what was typed.
  const own = [account?.phone, account?.email].flatMap((v) => (v ? [`i:${hashOf(v)}`] : []));
  return { key, account: accountKey, cleared: [...new Set([key, accountKey, ...own])] };
}

/** 429 for a try inside the wait: same answer for every account and every unknown identifier. */
export function waitError(c: Context, retryAfterSeconds: number): ApiError {
  const s = Math.max(1, retryAfterSeconds);
  c.header('Retry-After', String(s));
  return new ApiError(429, 'ACCOUNT_LOCKED', `Too many tries — try again in ${String(s)} seconds`, {
    retryAfterSeconds: s,
  });
}

/**
 * A fresh Firebase session of this very account (signed in within the staff-code window, revocation checked) proves
 * the person controls it (a phone-code reset, or the staff code step), so it may skip a wait set by someone else.
 * Whoever has one could reset the password anyway; nothing is weakened.
 */
export function freshSessionOf(t: VerifiedToken, firebaseUid: string | undefined): boolean {
  return (
    firebaseUid !== undefined &&
    t.firebaseUid === firebaseUid &&
    Date.now() / 1000 - t.authTime <= STAFF_CODE_MAX_AGE_SECONDS
  );
}
function truncateIp(ip: string): string | null {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return ip.replace(/\.\d{1,3}$/, '.0');
  if (ip.includes(':')) return `${ip.split(':').slice(0, 3).join(':')}::`;
  return null;
}

/**
 * The phone-code session a request carries, when it can stand in for Cloudflare for `phone`, else null. The global limit has
 * verified the token's signature, project and expiry; Firebase is **not** asked whether it is revoked, on purpose: setting the
 * password ends every session of the account, the code's own too, so at the end of every sign-up the answer would be "revoked".
 * Nothing is opened with it. It says "a person with this phone, minutes ago"; the waits, the password check and the account's
 * status decide as always, and the staff code and the wait escape do ask Firebase.
 */
function phoneProof(c: Context<AppEnv>, token: string, phone: string): VerifiedToken | null {
  const seen = c.get('verifiedToken');
  if (seen?.token !== token) return null;
  const t = seen.identity;
  const fresh = Date.now() / 1000 - t.authTime <= PHONE_PROOF_MAX_AGE_SECONDS;
  return fresh && t.signInProvider === 'phone' && t.phone === phone ? t : null;
}

export function authRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });

  app.openapi(warmRoute, (c) => {
    deps.authHttp?.warm();
    c.header('Cache-Control', 'no-store');
    return c.body(null, 204);
  });

  return app.openapi(route, async (c) => {
    const { passwordAuth, turnstile } = deps;
    if (!passwordAuth || !turnstile) throw unavailable();
    const body = c.req.valid('json');
    const ip = c.get('clientIp');
    // Sign-in speed (founder 2026-12-02): independent steps run side by side; every check still decides in the same
    // order as before (per-IP limit, Cloudflare, failure count, password, staff code), and nothing is answered or
    // counted on the strength of a step that has not passed. Stage times go to Server-Timing on success only.
    const timer = new StageTimer();
    const ipLimit = timer.time(
      'rl',
      closed(() => enforceRate(c, deps.rateLimiter, SIGN_IN_PER_IP, ip)),
    );
    // The per-IP limit decides BEFORE any outbound or database work (security review 2026-12-03, M1): an IP over its
    // limit must not still cost a Cloudflare call and two queries. It costs one Redis round trip.
    await ipLimit;

    const ident = parseSignInIdentifier(body.identifier);
    // The account lookup does not depend on the Cloudflare answer: both run at once (nothing is revealed or
    // counted before the check passes), which takes one database round trip off every sign-in.
    const lookup = timer.time('db', ident ? findPasswordAccount(deps.db, ident) : Promise.resolve(null));
    lookup.catch(() => undefined);
    const phoneToken = BEARER.exec(c.req.header('authorization') ?? '')?.[1];
    // Second staff call: a challenge from the first call (Cloudflare and password passed) replaces a second
    // Cloudflare check when it is ours, unexpired, bound to this very account and phone, and unused. It counts only
    // with the phone ID token, which is verified below; used or not, the password and the limits still apply.
    let human = false;
    const challenge =
      deps.keyring && phoneToken && body.staffChallenge
        ? readStaffChallenge(deps.keyring, body.staffChallenge)
        : null;
    if (challenge) {
      const bound = await lookup;
      if (
        bound?.staff &&
        bound.userId === challenge.u &&
        bound.firebaseUid === challenge.f &&
        bound.phone === challenge.p
      ) {
        human = (await closed(() => deps.rateLimiter.hit(STAFF_CHALLENGE_ONCE, challenge.nonce))).allowed;
      }
    }
    // The end of a sign-up or of a reset by phone (founder 2026-12-24): the session this person's SMS code made a moment ago
    // vouches for them, so nobody proves twice in a minute that they are no robot. Never for staff; a sent Cloudflare token decides.
    if (!human && !body.turnstileToken && phoneToken && ident?.kind === 'phone') {
      const proof = phoneProof(c, phoneToken, ident.value);
      const bound = proof && (await lookup);
      if (bound && !bound.staff && bound.firebaseUid === proof.firebaseUid) {
        const codeSession = `${proof.firebaseUid}:${String(proof.authTime)}`;
        human = (await closed(() => deps.rateLimiter.hit(PHONE_PROOF_PER_SESSION, codeSession))).allowed;
      }
    }
    let check: Promise<boolean> = Promise.resolve(human);
    if (!human) {
      // The subject is the normalised typed identifier (server-side), never a client flag.
      check = timer.time(
        'bot',
        turnstile.verifyFor({
          token: body.turnstileToken,
          ip,
          route: 'auth.password',
          subject: ident ? { kind: 'identifier', ident } : undefined,
          requestId: c.get('requestId'),
        }),
      );
      check.catch(() => undefined);
    }
    try {
      human = await check;
    } catch (err) {
      log('error', 'turnstile_unavailable', safeError(err));
      throw unavailable();
    }
    if (!human) throw new ApiError(400, 'TURNSTILE_FAILED', 'Complete the check and try again');

    // Both paths wait for the lookup (already running beside Cloudflare), so a known and an unknown identifier reach
    // the counts at the same point, and both take two counts in one step.
    const account = await lookup;
    const keys = throttleKeys(account, body.identifier, deps.keyring);
    // A sent token is ALWAYS verified, beside the count, and awaited on every path (security review 2026-12-03, H1:
    // verifying it only when a wait applied made the hidden path one Firebase round trip slower, which re-linked a
    // phone and an email by timing). Used by the owner's escape below and by the staff code step.
    const tokenCheck = phoneToken
      ? timer.time('stf', deps.verifier.verify(phoneToken, { checkRevoked: true }))
      : null;
    tokenCheck?.catch(() => undefined);
    let turn = await timer.time(
      'rl',
      closed(() => deps.signInThrottle.take(keys.key, keys.account)),
    );
    let escaped = false;
    const fresh = tokenCheck
      ? await tokenCheck.then(
          (t) => freshSessionOf(t, account?.firebaseUid),
          () => false,
        )
      : false;
    if (turn.result !== 'allowed' && fresh && account) {
      // The owner's escape (a fresh session of THIS account: a phone-code reset, the staff code): skips the waits but
      // still counts the try, and only a few times a day per account (review M1: a phone-code holder must not get
      // unlimited silent guesses). Only a right password clears the counts.
      const budget = await closed(() => deps.rateLimiter.hit(SIGNIN_ESCAPE_PER_ACCOUNT, account.userId));
      if (budget.allowed) {
        turn = await closed(() => deps.signInThrottle.take(keys.key, keys.account, { force: true }));
        escaped = true;
      }
    }
    if (turn.result === 'wait') throw waitError(c, turn.retryAfterSeconds);
    // Inside the account's hidden wait the try goes on exactly like a wrong password: same Firebase call, but against
    // the stand-in address, so the guess is never checked against the account (and the answer is the usual 401).
    const checked = turn.result === 'allowed' ? account : null;
    // Read beside the Firebase password check and used only after it passed: the profile for the answer, and (second
    // staff call) Firebase's verdict on the phone token. Neither is answered or acted on before the password is right.
    const profile = account
      ? timer.time(
          'db',
          Promise.all([
            findUserRecord(deps.db, account.userId),
            activeBlockLevels(deps.db, account.userId),
            getTradeProfile(deps.db, account.userId),
          ]),
        )
      : null;
    profile?.catch(() => undefined);
    const phoneCheck = account?.staff && tokenCheck ? tokenCheck : null;

    let uid: string | null;
    /** The email Firebase holds for an account whose row has none yet. */
    let missingEmail: string | null;
    try {
      // Right after sign-up the profile row has no email yet (it syncs on the next API call), but Firebase knows
      // which email the password was linked to. Only such fresh accounts make this extra call.
      ({ uid, missingEmail } = await timer.time('pw', async () => {
        const found = checked?.email === null ? await passwordAuth.emailOf(checked.firebaseUid) : null;
        const email = checked?.email ?? found ?? NO_ACCOUNT_EMAIL;
        return { uid: await passwordAuth.check(email, body.password), missingEmail: found };
      }));
    } catch (err) {
      log('error', 'password_check_unavailable', safeError(err));
      throw unavailable();
    }

    if (!account || !checked || !profile || uid !== account.firebaseUid) {
      const audit = { userId: account?.userId ?? null, ipTruncated: truncateIp(ip) };
      await recordSignInAudit(deps.db, { action: 'auth.password_failed', ...audit });
      // One audit row when the typed identifier's wait reaches its 5-minute cap (soft ceiling) or either count reaches
      // the 100-miss ceiling (password stopped for a day; the escapes stay open). Same condition for unknown identifiers
      // (their stand-in count), so the write says nothing about the account.
      if (
        turn.misses === SIGNIN_SUGGEST_RESET_MISSES ||
        turn.misses === SIGNIN_DISABLE_AFTER_MISSES ||
        turn.accountMisses === SIGNIN_DISABLE_AFTER_MISSES
      )
        await recordSignInAudit(deps.db, { action: 'auth.locked', ...audit });
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'That phone number or email and password do not match');
    }

    // Stored now and not only on the next API call (incident 2026-12-24): when the browser cannot finish the sign-in there
    // is no next call, and the person's email would be unknown here for good. Never in the answer's way.
    if (missingEmail !== null)
      void ensureUser(deps.db, {
        firebaseUid: account.firebaseUid,
        phone: null,
        email: missingEmail,
        emailVerified: false,
      }).catch((err: unknown) => {
        log('error', 'signin_email_save_failed', safeError(err));
      });
    // An escape with the right password is given back (review 2026-12-03): only failed escapes use the daily budget, so
    // a stranger who keeps rebuilding the wait cannot spend the owner's escapes.
    if (escaped) await deps.rateLimiter.credit?.(SIGNIN_ESCAPE_PER_ACCOUNT, account.userId, 1);
    // The password is right: its failures are cleared beside the rest (still fail closed).
    const cleared = timer.time(
      'rl',
      closed(() => deps.signInThrottle.clear(...keys.cleared)),
    );
    cleared.catch(() => undefined);
    const [user, blocks, trade] = await profile;
    // A deactivated or fully blocked account gets no token (it used to get one, then /v1/me refused it).
    if (user?.status !== 'active') {
      await cleared;
      throw new ApiError(403, 'ACCOUNT_DEACTIVATED', 'This account is not active');
    }
    if (!blockEffects(blocks).signIn) {
      await cleared;
      throw new ApiError(403, 'ACCOUNT_BLOCKED', 'This account is blocked');
    }

    let claims: Record<string, boolean | string> | undefined;
    let staffAudit: Promise<void> = Promise.resolve();
    if (account.staff) {
      if (!phoneCheck || !account.phone) {
        await cleared;
        const staffChallenge =
          deps.keyring && account.phone
            ? signStaffChallenge(deps.keyring, {
                u: account.userId,
                f: account.firebaseUid,
                p: account.phone,
              })
            : undefined;
        c.header('Server-Timing', timer.header());
        return c.json(
          {
            status: 'staff_code' as const,
            phone: account.phone ?? '',
            ...(staffChallenge ? { staffChallenge } : {}),
          },
          200,
        );
      }
      let t;
      try {
        t = await phoneCheck;
      } catch (err) {
        if (err instanceof TokenError)
          throw new ApiError(401, 'STAFF_CODE_INVALID', 'The phone code did not work — request a new one');
        throw err;
      }
      if (t.firebaseUid !== account.firebaseUid || t.signInProvider !== 'phone')
        throw new ApiError(403, 'STAFF_CODE_MISMATCH', 'That code was for a different account');
      if (Date.now() / 1000 - t.authTime > STAFF_CODE_MAX_AGE_SECONDS)
        throw new ApiError(401, 'STAFF_CODE_EXPIRED', 'The code is too old — request a new one');
      // One phone code finishes one staff sign-in: a replay of the same phone session within its lifetime is
      // refused (security review 2026-11-14). Fails closed when the store cannot answer.
      const phoneSession = `${t.firebaseUid}:${String(t.authTime)}`;
      const [once] = await Promise.all([
        timer.time(
          'rl',
          closed(() => deps.rateLimiter.hit(STAFF_CODE_ONCE, phoneSession)),
        ),
        cleared,
      ]);
      if (!once.allowed)
        throw new ApiError(401, 'STAFF_CODE_USED', 'That code was already used — request a new one');
      claims = { [STAFF_2FA_CLAIM]: true };
      // The Staff screen's "last sign-in" (design 2026-11-15): one audit row per completed staff sign-in.
      staffAudit = recordStaffSignIn(deps.db, account.userId);
    }

    // Device list (decision 2026-11-28): this sign-in becomes a row; its public session id travels in the token claim `mds` and its separate resume secret only in the response body (security review 2026-11-29)
    // (the staff phone-code step comes through here too). The place is looked up from the proxy-derived client address
    // in memory and only its names are kept; the address and User-Agent are not stored. Best effort for customers: if the
    // row cannot be written the person still signs in, as an "earlier sign-in" without a row; staff do not (below).
    const device = parseUserAgent(c.req.header('user-agent'));
    const started = timer
      .time(
        'sess',
        startUserSession(deps.db, {
          userId: account.userId,
          device,
          place: deps.geoip?.lookup(ip) ?? null,
        }),
      )
      .catch((err: unknown) => {
        log('error', 'session_row_failed', safeError(err));
        return null;
      });
    // An approved seller applicant becomes the owner of their shop at sign-in (the phone was proved by OTP at sign-up),
    // as `authenticate` does, so the profile in this answer already carries the shop role (L317: no stale role).
    const linked = account.phone
      ? timer.time('db', linkApplicantOwner(deps.db, { userId: account.userId, phone: account.phone }))
      : Promise.resolve(0);
    const [session, rest] = await Promise.all([
      started,
      Promise.all([cleared, staffAudit, linked]).then(
        ([, , n]) => ({ ok: true as const, linked: n }),
        (err: unknown) => ({ ok: false as const, err }),
      ),
    ]);
    if (!rest.ok) {
      // No token goes out, so the device row written beside it must not show as a phantom device.
      if (session) await discardUnissuedSession(deps.db, session.publicId).catch(() => undefined);
      throw rest.err;
    }
    // A staff session must be one that "Where you're signed in" can end (security review 2026-12-08): without its
    // row no staff token goes out; the person tries again (503). Customers still sign in without a row (best effort).
    if (account.staff && !session) throw unavailable();
    if (session) claims = { ...claims, [SESSION_CLAIM]: session.publicId };
    const grants =
      rest.linked > 0 ? await timer.time('db', loadGrants(deps.db, account.userId)) : account.grants;

    let customToken: string;
    try {
      customToken = await timer.time('tok', passwordAuth.customToken(account.firebaseUid, claims));
    } catch (err) {
      log('error', 'custom_token_failed', safeError(err));
      if (session) await discardUnissuedSession(deps.db, session.publicId).catch(() => undefined);
      throw unavailable();
    }
    // Catch-up for the "password changed" notice (decision 2026-11-24): the page call can be blocked or never made,
    // so the first sign-in after a change sends it too (same dedupe key, so still one mail). After the answer is
    // ready and never in its way: a failure here is only logged.
    const { emailActions } = deps;
    if (emailActions) {
      void emailActions
        .passwordChangeFor({ uid: account.firebaseUid })
        .then((change) =>
          announcePasswordChange(deps.db, change, {
            locale: account.language === 'hi' ? 'hi' : 'en',
            now: Date.now(),
            newAccountMs: PASSWORD_CHANGE_WINDOW_MS,
            recordSkip: false,
          }),
        )
        .catch((err: unknown) => {
          log('error', 'password_changed_catchup_failed', safeError(err));
        });
    }
    // Who asked for a code (founder 2026-12-24, spec 01): this number got in, so no attempt of it is unfinished and none keeps
    // the number. The number is the account's own. Never in the answer's way.
    if (account.phone)
      void finishCodeAttempts(deps.db, { userId: account.userId, phone: account.phone }).catch(
        (err: unknown) => {
          log('error', 'code_attempt_finish_failed', safeError(err));
        },
      );
    // Growth analytics (2026-12-01): one row per completed sign-in, after the answer is ready and never in its way
    // (no await on the response path; a failure is only logged).
    void recordServerEvent(deps.db, 'auth_signin_completed', {
      userId: account.userId,
      props: { method: account.staff ? 'staff_code' : 'password', deviceKind: device.deviceKind },
    }).catch((err: unknown) => {
      log('error', 'signin_event_failed', safeError(err));
    });
    // The profile rides with the token, so the browser navigates without a /v1/me round trip. A staff account only
    // gets here through both steps, so its grants are all usable; any other account holds no staff grant.
    const me = meView(user, grants, trade.status);
    log('info', 'auth_signin_timing', { staff: account.staff, ...timer.props() });
    c.header('Cache-Control', 'private, no-store');
    c.header('Server-Timing', timer.header());
    return c.json(
      { status: 'signed_in' as const, customToken, me, ...(session ? { resumeKey: session.resumeKey } : {}) },
      200,
    );
  });
}
