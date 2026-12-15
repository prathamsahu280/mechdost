/**
 * How the browser gets the ID token for an API call, and why it sometimes cannot (bug 2026-11-29: a person who had
 * just signed in kept seeing "sign in again"). Light on purpose (no Firebase import) so every API helper can read
 * {@link missingToken} without loading Firebase, and so the rules are unit-testable.
 *
 * "Sign in again" (`AUTH_REQUIRED`) is only true when Firebase has finished restoring the browser session, found no
 * user, and either there is no saved device key or the server refused it. A network blip, a slow phone, a resume that
 * could not reach the server, a token refresh that failed: those are `NETWORK` ("could not load, try again").
 */
export type ResumeOutcome = 'resumed' | 'refused' | 'offline';

export interface TokenUser {
  getIdToken(forceRefresh?: boolean): Promise<string>;
}

export interface TokenDeps {
  ready(): Promise<void>;
  user(): TokenUser | null;
  hasDeviceKey(): boolean;
  resume(): Promise<ResumeOutcome>;
  /** Firebase confirmed there is no user: lets the site session end if it still says "signed in". */
  noteNoUser(): void;
  wait(ms: number): Promise<void>;
}

export interface MissingToken {
  status: number;
  code: 'AUTH_REQUIRED' | 'NETWORK';
}

const AUTH: MissingToken = { status: 401, code: 'AUTH_REQUIRED' };
const NETWORK: MissingToken = { status: 0, code: 'NETWORK' };
let last: MissingToken = AUTH;

/** The answer for a helper whose token request came back empty: read it right after the awaited token call. */
export function missingToken(): MissingToken {
  return last;
}

/** Refresh-token failures that really mean the sign-in is over (revoked, account gone or disabled). */
const ENDED_CODES = new Set(['auth/user-token-expired', 'auth/user-disabled', 'auth/user-not-found']);

function errorCode(err: unknown): string | null {
  return typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string'
    ? err.code
    : null;
}

/** 401 codes where a freshly refreshed token is the fix (never a sign-in): the API's `TokenError` codes. */
export function needsFreshToken(status: number, code: string): boolean {
  return code === 'VERIFICATION_REQUIRED' || (status === 401 && code === 'TOKEN_EXPIRED');
}

/** A read that failed for a reason that usually passes on its own (offline blink, gateway timeout): worth one retry. */
export function isTransientFailure(method: string, status: number): boolean {
  return method === 'GET' && (status === 0 || status === 502 || status === 503 || status === 504);
}

export async function acquireToken(deps: TokenDeps, forceRefresh: boolean): Promise<string | null> {
  await deps.ready();
  let user = deps.user();
  let resume: ResumeOutcome | 'nokey' = 'nokey';
  if (!user && deps.hasDeviceKey()) {
    resume = await deps.resume();
    user = deps.user();
  }
  if (!user) {
    if (resume === 'offline') {
      last = NETWORK;
      return null;
    }
    deps.noteNoUser();
    last = AUTH;
    return null;
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const token = await user.getIdToken(forceRefresh);
      last = AUTH;
      return token;
    } catch (err) {
      const code = errorCode(err);
      if (code !== null && ENDED_CODES.has(code)) {
        last = AUTH;
        return null;
      }
      if (attempt === 0) await deps.wait(400);
    }
  }
  last = NETWORK;
  return null;
}

/**
 * The account an ID token names (`user_id`, else `sub`), or null for anything that is not a readable token. Only for
 * "is this token the account I meant" checks (`authed` with `expectUid`); the API verifies the signature, this never
 * trusts a token for anything else.
 */
export function tokenUid(token: string): string | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const json: unknown = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    if (typeof json !== 'object' || json === null) return null;
    const rec = json as Record<string, unknown>;
    const id = rec.user_id ?? rec.sub;
    return typeof id === 'string' && id !== '' ? id : null;
  } catch {
    return null;
  }
}
