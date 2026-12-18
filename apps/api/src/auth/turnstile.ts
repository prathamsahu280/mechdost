/**
 * Cloudflare Turnstile (spec 13 "Abuse protection"): the browser solves a mostly invisible challenge, the API
 * checks the token once with Cloudflare. Injected so tests never call Cloudflare. Development uses Cloudflare's
 * published test secret (always passes); production needs the real secret (config).
 */
import type { SignInIdentifier } from '@mechdost/shared/auth';
import type { AuthHttp } from './keepalive-http';

/** Who a check is for, always worked out by the server (verified session or the normalised typed identifier). */
export type TurnstileSubject =
  { kind: 'user'; userId: string } | { kind: 'identifier'; ident: SignInIdentifier };

export interface VerifyForInput {
  token?: string | undefined;
  ip: string;
  /** Route name for the audit trail (e.g. `auth.password`, `ustaad.join`). */
  route: string;
  subject?: TurnstileSubject | undefined;
  requestId?: string | undefined;
}

export interface TurnstileVerifier {
  /** True when Cloudflare accepts `token`; throws when Cloudflare cannot answer (the caller fails closed). */
  verify(token: string, ip: string): Promise<boolean>;
  /**
   * The same check with the subject named (no token = false). Plain verifiers ignore the subject; only the temporary
   * QA wrapper (`qa-turnstile-bypass.ts`) reads it.
   */
  verifyFor(input: VerifyForInput): Promise<boolean>;
}

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * `http`: the kept-alive connection (`keepalive-http.ts`, sign-in speed 2026-12-02: a cold siteverify cost ~0.5 s, a
 * warm one ~40 ms). Without it, plain `fetch` (a new connection after 4 s idle).
 */
export function createTurnstileVerifier(secret: string, http?: AuthHttp): TurnstileVerifier {
  const verify = async (token: string, ip: string): Promise<boolean> => {
    const form = new URLSearchParams({ secret, response: token });
    if (ip !== 'unknown') form.set('remoteip', ip);
    let status: number;
    let text: string;
    if (http) {
      ({ status, body: text } = await http.post(SITEVERIFY, {
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        timeoutMs: 5000,
      }));
    } else {
      const res = await fetch(SITEVERIFY, { method: 'POST', body: form, signal: AbortSignal.timeout(5000) });
      status = res.status;
      text = await res.text();
    }
    if (status < 200 || status >= 300) throw new Error(`turnstile siteverify ${String(status)}`);
    const body = JSON.parse(text) as { success?: boolean };
    return body.success === true;
  };
  return {
    verify,
    verifyFor: (input) => (input.token ? verify(input.token, input.ip) : Promise.resolve(false)),
  };
}
