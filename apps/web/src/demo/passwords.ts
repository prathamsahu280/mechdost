/**
 * DEMO PASSWORDS (decision 2026-11-01 "Sign-in: phone OTP once, then password"). Everything stays in this
 * browser, but passwords are still never stored in plain text: PBKDF2-SHA-256 with a random salt via WebCrypto.
 * Production: Firebase Auth stores the password (scrypt) and the API does the checks below server-side
 * (spec 01 "Password sign-in"). Policy follows NIST SP 800-63B-4 / OWASP: length over composition rules, a
 * blocklist of common and context-specific values, no forced rotation.
 */
import { SIGNIN_MISS_MEMORY_SECONDS, signInWaitSeconds } from '@mechdost/shared/auth';
import { demoStorage } from './store';

export {
  PASSWORD_MAX,
  PASSWORD_MIN,
  passwordProblem,
  type PasswordProblem,
} from '@mechdost/shared/password-policy';
export const RESET_LINK_MINUTES = 30;

/** Demo-only reduced cost so tests stay fast; production uses Firebase's scrypt parameters. */
const ITERATIONS = 100_000;

export interface PasswordHash {
  salt: string;
  hash: string;
}

const toHex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(hex.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS },
    key,
    256,
  );
  return toHex(bits);
}

export async function hashPassword(password: string): Promise<PasswordHash> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: toHex(salt.buffer), hash: await derive(password, salt) };
}

/** Constant-time comparison of two hex digests. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function checkPassword(password: string, stored: PasswordHash): Promise<boolean> {
  return same(await derive(password, fromHex(stored.salt)), stored.hash);
}

// ── Failed attempts: growing waits (the API's schedule, Q-SEC-3; demo keys by identifier, the API by account) ──

interface Failures {
  key: string;
  count: number;
  first: string;
  lockedUntil: string | null;
}
const FAILURES = 'mechdost-demo-login-failures';
const isFailures = (v: unknown): v is Failures =>
  typeof v === 'object' && v !== null && 'key' in v && typeof (v as Failures).key === 'string';

export function lockedUntil(key: string, now = Date.now()): number | null {
  const entry = demoStorage.read(FAILURES, isFailures).find((f) => f.key === key);
  const until = entry?.lockedUntil ? new Date(entry.lockedUntil).getTime() : 0;
  return until > now ? until : null;
}

/** One more miss in a row: the next try waits `signInWaitSeconds(count)`; the count is forgotten after a quiet day. */
export function recordFailure(key: string, now = Date.now()) {
  const list = demoStorage.read(FAILURES, isFailures).filter((f) => f.key !== key);
  const old = demoStorage.read(FAILURES, isFailures).find((f) => f.key === key);
  const last = old ? new Date(old.lockedUntil ?? old.first).getTime() : 0;
  const remembered = old && now - last < SIGNIN_MISS_MEMORY_SECONDS * 1000;
  const count = remembered ? old.count + 1 : 1;
  const wait = signInWaitSeconds(count) * 1000;
  const at = new Date(now).toISOString();
  const locked = wait > 0 ? new Date(now + wait).toISOString() : null;
  demoStorage.write(FAILURES, [...list, { key, count, first: at, lockedUntil: locked }].slice(-50));
}

export function clearFailures(key: string) {
  demoStorage.write(
    FAILURES,
    demoStorage.read(FAILURES, isFailures).filter((f) => f.key !== key),
  );
}

// ── Email reset links (single use, expiring) ─────────────────────────────────────────────────────────────────

interface ResetLink {
  token: string;
  accountId: string;
  expiresAt: string;
}
const RESETS = 'mechdost-demo-reset-links';
const isReset = (v: unknown): v is ResetLink =>
  typeof v === 'object' && v !== null && 'token' in v && typeof (v as ResetLink).token === 'string';

export function createResetLink(accountId: string, now = Date.now()): string {
  const token = toHex(crypto.getRandomValues(new Uint8Array(24)).buffer);
  const live = demoStorage
    .read(RESETS, isReset)
    .filter((r) => r.accountId !== accountId && new Date(r.expiresAt).getTime() > now);
  demoStorage.write(RESETS, [
    ...live,
    { token, accountId, expiresAt: new Date(now + RESET_LINK_MINUTES * 60_000).toISOString() },
  ]);
  return token;
}

/** Returns the account id and consumes the link; null if unknown, used or expired. */
export function consumeResetLink(token: string, now = Date.now()): string | null {
  const links = demoStorage.read(RESETS, isReset);
  const link = links.find((r) => r.token === token);
  demoStorage.write(
    RESETS,
    links.filter((r) => r.token !== token),
  );
  if (!link || new Date(link.expiresAt).getTime() <= now) return null;
  return link.accountId;
}

export function peekResetLink(token: string, now = Date.now()): boolean {
  const link = demoStorage.read(RESETS, isReset).find((r) => r.token === token);
  return Boolean(link && new Date(link.expiresAt).getTime() > now);
}
