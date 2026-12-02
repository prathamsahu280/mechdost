import { getAuth } from 'firebase-admin/auth';
import { firebaseAdminApp } from './firebase-app';
import type { AuthHttp } from './keepalive-http';

/**
 * Where passwords are checked and sessions minted (decision 2026-11-01): Firebase Auth holds the password
 * (scrypt); we never see or store a hash. Injected so tests never call Firebase.
 */
export interface PasswordAuthority {
  /** The Firebase uid when `password` is right for `email`'s password credential, else null. Throws when
   *  Firebase cannot answer (network, quota) — the caller answers 503 and does not count a failure. */
  check(email: string, password: string): Promise<string | null>;
  /** The email of the Firebase account `uid` (its password credential), or null. */
  emailOf(uid: string): Promise<string | null>;
  /** A Firebase custom token for `uid` (the client calls `signInWithCustomToken`). */
  customToken(uid: string, claims?: Record<string, boolean | string>): Promise<string>;
  /**
   * End every session of `uid` (Firebase `revokeRefreshTokens`): used when a staff role is removed, so the person
   * signs in again and no old session lingers. Optional so a deployment without it still works (the session cache
   * expires within a minute either way).
   */
  revokeSessions?(uid: string): Promise<void>;
  /**
   * Sets a new password on `uid` (Admin SDK `updateUser`) and returns Firebase's `tokensValidAfterTime` after the change.
   * Firebase ends every session of the account on a password change (verified on the Auth Emulator, decision
   * 2026-11-29), so the caller hands this device a new session and stamps the device rows with the returned time.
   */
  changePassword(uid: string, newPassword: string): Promise<Date>;
  /** Firebase's current `tokensValidAfterTime` of `uid`, or null when the account is gone or disabled. */
  validAfterOf(uid: string): Promise<Date | null>;
}

/** Firebase answers these for a wrong password or an account without one: all mean "no". */
const NO = new Set([
  'INVALID_LOGIN_CREDENTIALS',
  'EMAIL_NOT_FOUND',
  'INVALID_PASSWORD',
  'INVALID_EMAIL',
  'MISSING_PASSWORD',
  'USER_DISABLED',
]);

/**
 * Identity Toolkit `accounts:signInWithPassword` with the project's web API key, server side only (the browser
 * never signs in with a password directly: the API accepts only phone and custom tokens). Custom tokens are
 * signed in-process by the Admin SDK from the key file (`firebase-app.ts`). `emulatorHost` points both
 * at the Auth Emulator.
 */
export function createFirebasePasswordAuthority(opts: {
  projectId: string;
  apiKey: string;
  keyFile?: string | null;
  emulatorHost?: string;
  /** Kept-alive connection to Identity Toolkit (sign-in speed 2026-12-02); not used for the emulator (plain HTTP). */
  http?: AuthHttp;
}): PasswordAuthority {
  const app = firebaseAdminApp({ projectId: opts.projectId, keyFile: opts.keyFile ?? null });
  const auth = getAuth(app);
  const base = opts.emulatorHost
    ? `http://${opts.emulatorHost}/identitytoolkit.googleapis.com`
    : 'https://identitytoolkit.googleapis.com';
  return {
    async check(email, password) {
      const url = `${base}/v1/accounts:signInWithPassword?key=${encodeURIComponent(opts.apiKey)}`;
      const init = {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: false }),
        timeoutMs: 5000,
      };
      let status: number;
      let text: string;
      if (opts.http && !opts.emulatorHost) {
        ({ status, body: text } = await opts.http.post(url, init));
      } else {
        const res = await fetch(url, {
          method: 'POST',
          headers: init.headers,
          body: init.body,
          signal: AbortSignal.timeout(init.timeoutMs),
        });
        status = res.status;
        text = await res.text();
      }
      let body: { localId?: string; error?: { message?: string } } = {};
      try {
        body = JSON.parse(text) as typeof body;
      } catch {
        // Not JSON (a proxy error page): falls through to "cannot answer".
      }
      if (status >= 200 && status < 300 && typeof body.localId === 'string') return body.localId;
      const reason = (body.error?.message ?? '').split(' ')[0] ?? '';
      if (status === 400 && NO.has(reason)) return null;
      throw new Error(`password check failed: ${String(status)} ${reason}`);
    },
    async emailOf(uid) {
      try {
        return (await auth.getUser(uid)).email ?? null;
      } catch (err) {
        // A profile whose Firebase account is gone: the generic "no match", not "unavailable".
        if (typeof err === 'object' && err !== null && 'code' in err && err.code === 'auth/user-not-found')
          return null;
        throw err;
      }
    },
    customToken(uid, claims) {
      return auth.createCustomToken(uid, claims);
    },
    revokeSessions(uid) {
      return auth.revokeRefreshTokens(uid);
    },
    async changePassword(uid, newPassword) {
      const user = await auth.updateUser(uid, { password: newPassword });
      const at = user.tokensValidAfterTime ? new Date(user.tokensValidAfterTime) : null;
      if (!at || Number.isNaN(at.getTime())) throw new Error('password changed but no tokensValidAfterTime');
      return at;
    },
    async validAfterOf(uid) {
      try {
        const user = await auth.getUser(uid);
        if (user.disabled || !user.tokensValidAfterTime) return null;
        const at = new Date(user.tokensValidAfterTime);
        return Number.isNaN(at.getTime()) ? null : at;
      } catch (err) {
        if (typeof err === 'object' && err !== null && 'code' in err && err.code === 'auth/user-not-found')
          return null;
        throw err;
      }
    },
  };
}
