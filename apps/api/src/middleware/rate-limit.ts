import { isIPv6 } from 'node:net';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { isStaffGrant } from '@mechdost/shared/auth';
import { ApiError } from '../errors';
import type { RateLimiter, RateResult, RateRule } from '../rate-limit/limiter';
import type { AppEnv } from '../types';

/** Limits from docs/specs/13 "Abuse protection". Values tuned later via settings/overrides. */
export const RATE_RULES = {
  /** Razorpay webhook endpoint per IP (outside /v1, so not part of the global limits below). */
  apiPerIp: { name: 'api_ip', limit: 600, windowSeconds: 60 },
  /** Per-route cap on one signed-in account. The global /v1 limits are admin settings (`api_user`, `api_guest`, `api_ip_flood`; middleware/api-rate-limit.ts). */
  apiPerUser: { name: 'api_route_user', limit: 120, windowSeconds: 60 },
  /**
   * What a signed-in staff member reads in the admin (`accountRateLimit`; founder 2026-12-25: thirty screens in four minutes ended in
   * "Too many tries at once"). The rule above is ONE budget for every route that has it, the bell and the profile included, and one
   * screen asks several of them. Reading only, a proven staff session only, the same number as the global limit of an account
   * (`api_user`) and as the network's console; writes and everybody else keep 120.
   */
  staffRead: { name: 'api_staff_read', limit: 300, windowSeconds: 60 },
  /**
   * On top of `staffRead`, for the admin answers that show whole personal data: a customer's own page, the numbers of unfinished
   * sign-ups, where a refund is paid to, a document of a delivery agent. Nobody reads thirty of them in a minute; a stolen session
   * would. Its own bucket, so searching for a customer does not use up opening one.
   */
  adminPersonal: { name: 'admin_personal', limit: 30, windowSeconds: 60 },
  /** CSV catalogue imports (checks and real runs) per staff user: up to 500 rows each (plan 2026-11-14 B). */
  catalogueImport: { name: 'catalogue_import', limit: 30, windowSeconds: 3600 },
  /** Staff test sends of an email template to their own address (spec 10): a typo must not become a mail loop. */
  emailTest: { name: 'email_test', limit: 20, windowSeconds: 3600 },
  /** A campaign's message to the staff member's own WhatsApp number (spec 10 "Campaigns"): each one is paid for. */
  campaignTest: { name: 'campaign_test', limit: 10, windowSeconds: 3600 },
  /** Staff searches and audit queries (customer search, audit viewer, the people of the WhatsApp report): scans over indexes, so a typing burst is fine, a script is not. */
  adminSearch: { name: 'admin_search', limit: 30, windowSeconds: 60 },
  /** The records of the admin's search box (usability stage 3): the same number as the searches above, in a bucket of its own. */
  adminRecordSearch: { name: 'admin_record_search', limit: 30, windowSeconds: 60 },
  /** CSV exports (request and download each count): a few per hour per staff member is plenty, a script is not. */
  adminExport: { name: 'admin_export', limit: 40, windowSeconds: 3600 },
  /** Usage "Check now" (founder 2026-11-26): each one lists the R2 buckets (Class A operations), so few per hour. */
  usageCheck: { name: 'usage_check', limit: 6, windowSeconds: 3600 },
  /** The same check for everyone together: several staff pressing it cannot multiply the listing cost. */
  usageCheckGlobal: { name: 'usage_check_all', limit: 12, windowSeconds: 3600 },
} as const satisfies Record<string, RateRule>;

/**
 * The caller's line as a limit key. An IPv6 line has a whole /64, so counting single addresses would give one caller as many budgets as
 * it likes; an IPv4 address (also written as IPv6) counts whole.
 */
export function networkKey(ip: string): string {
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip)?.[1];
  if (v4) return v4;
  if (!isIPv6(ip)) return ip;
  const [head = '', tail] = ip.toLowerCase().split('::');
  const groups = head === '' ? [] : head.split(':');
  // What stands behind `::` can reach into the first half only when hardly anything is left out.
  const rest = tail ? tail.split(':') : [];
  const all = [...groups, ...Array<string>(Math.max(0, 8 - groups.length - rest.length)).fill('0'), ...rest];
  return `${all
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/**
 * Apply `rule` keyed by `key(c)` (`allowSsr`: see below); on excess respond 429 with Retry-After and IETF RateLimit headers.
 * Headers are set on success too so well-behaved clients can back off early.
 */
export function rateLimit(
  limiter: RateLimiter,
  rule: RateRule,
  key: (c: Context<AppEnv>) => string,
  opts: { allowSsr?: boolean } = {},
) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const k = key(c);
    // Only routes that opt in (public reads the website server itself calls) let a trusted server call through: it is
    // already counted in `api_ssr` by the global limit. Every other route keeps its limit even with the header.
    const viaSsr = opts.allowSsr === true && c.get('ssrTrusted') === true && k === c.get('clientIp');
    if (!viaSsr) await enforceRate(c, limiter, rule, k);
    await next();
  });
}

/**
 * The limit of one signed-in account on a route file that serves the admin: `staffRead` for a GET of `/v1/admin/…` in a staff session
 * (both steps done: `authenticate` leaves the staff grants out otherwise), `apiPerUser` for every write, every other path and
 * everybody else. Stands behind `authenticate`.
 */
export function accountRateLimit(limiter: RateLimiter) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const auth = c.get('auth');
    const reads = c.req.method === 'GET' || c.req.method === 'HEAD';
    const staff = reads && c.req.path.startsWith('/v1/admin/') && auth.grants.some(isStaffGrant);
    await enforceRate(c, limiter, staff ? RATE_RULES.staffRead : RATE_RULES.apiPerUser, auth.user.id);
    await next();
  });
}

/**
 * Like `rateLimit`, but a failed attempt (any 4xx or 5xx answer, 429 from another limit included) gives its unit
 * back: a rejected form or a server error must not lock the person out (audit 2026-12-09, H3: Ustaad join, posts,
 * stories, comments, reports, media). Use it only where failures cannot be abused (never sign-in or OTP attempts);
 * the global per-user and per-IP limits still bound a flood of failures. `rule` may be a function, for a limit that is an
 * admin setting.
 */
export function rateLimitRefunding(
  limiter: RateLimiter,
  ruleOrRead: RateRule | (() => Promise<RateRule>),
  key: (c: Context<AppEnv>) => string,
  weight = 1,
) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const k = key(c);
    const rule = typeof ruleOrRead === 'function' ? await ruleOrRead() : ruleOrRead;
    await enforceRate(c, limiter, rule, k);
    await next();
    if (c.res.status >= 400 && !(await failedHumanCheck(c))) await limiter.credit?.(rule, k, weight);
  });
}

/** A failed Turnstile still counts against the IP: only validation and server errors are given back. */
async function failedHumanCheck(c: Context<AppEnv>): Promise<boolean> {
  if (c.res.status !== 400) return false;
  const body: unknown = await c.res
    .clone()
    .json()
    .catch(() => null);
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  return code === 'TURNSTILE_FAILED';
}

/**
 * Count `weight` against `rule`, run `work`, and give the unit back if `work` throws (the pattern of the mechanic
 * application route). A 429 from the count itself throws before `work`, so nothing is credited then.
 */
export async function enforceRateRefundable<T>(
  c: Context<AppEnv>,
  limiter: RateLimiter,
  rule: RateRule,
  key: string,
  work: () => Promise<T>,
  weight = 1,
): Promise<T> {
  await enforceRate(c, limiter, rule, key, weight);
  try {
    return await work();
  } catch (err) {
    await limiter.credit?.(rule, key, weight);
    throw err;
  }
}

/**
 * Count `weight` units against `rule` inside a handler (weighted limits, e.g. events per batch). RateLimit-*
 * headers describe the request rule set by the middleware, so a weighted rule only adds Retry-After when it refuses.
 */
export async function enforceRate(
  c: Context<AppEnv>,
  limiter: RateLimiter,
  rule: RateRule,
  key: string,
  weight?: number,
) {
  applyRate(c, await limiter.hit(rule, key, weight), weight);
}

/** The headers and the 429 of one counted limit (`enforceRate` without the count, for counts made side by side). */
export function applyRate(c: Context<AppEnv>, r: RateResult, weight?: number) {
  const resetSeconds = Math.max(0, Math.ceil((r.resetAt - Date.now()) / 1000));
  if (weight === undefined) {
    c.header('RateLimit-Limit', String(r.limit));
    c.header('RateLimit-Remaining', String(r.remaining));
    c.header('RateLimit-Reset', String(resetSeconds));
  }
  if (!r.allowed) {
    c.header('Retry-After', String(Math.max(1, resetSeconds)));
    throw new ApiError(429, 'RATE_LIMITED', 'Too many requests — please wait a moment and try again');
  }
}
