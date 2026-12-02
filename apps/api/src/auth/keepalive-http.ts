import { Agent, request as httpsRequest } from 'node:https';
import { log, safeError } from '../logger';

/**
 * Warm connections for the two outside calls on the sign-in path (sign-in speed pass 2, 2026-12-02): Cloudflare
 * siteverify and Identity Toolkit `signInWithPassword`.
 *
 * Why: Node's global `fetch` drops an idle connection after 4 s, and sign-ins are minutes apart, so every check paid
 * DNS + TCP + TLS again. Measured from Raipur (scratch script, 2026-12-02): siteverify cold 487-663 ms, warm 34-39 ms;
 * Identity Toolkit cold 396-459 ms, warm 307-317 ms. Production `srvBotMs` median was 487 ms: the cold handshake.
 *
 * What: one HTTPS agent that keeps idle sockets for {@link IDLE_MS}, plus {@link AuthHttp.warm}, which the sign-in page
 * triggers (`POST /v1/auth/warm`) while the person types, so the request that follows finds an open connection. Warming
 * sends nothing about any person: a bare GET to each host's root, at most once per {@link WARM_EVERY_MS} for the whole
 * process, whoever asks. No new dependency (`node:https`).
 */
export const IDLE_MS = 60_000;
export const WARM_EVERY_MS = 20_000;
const WARM_HOSTS = ['https://challenges.cloudflare.com/', 'https://identitytoolkit.googleapis.com/'];

export interface HttpAnswer {
  status: number;
  body: string;
}

export interface AuthHttp {
  /** POST over a kept-alive connection. Rejects on network errors and after `timeoutMs`. */
  post(
    url: string,
    init: { headers: Record<string, string>; body: string; timeoutMs: number },
  ): Promise<HttpAnswer>;
  /** Open (or keep) a connection to each sign-in host; a no-op when done within the last {@link WARM_EVERY_MS}. */
  warm(): void;
}

/** True for the error a kept-alive socket gives when the server had already closed it: the request never arrived. */
function staleSocket(err: unknown, reused: boolean): boolean {
  return (
    reused &&
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err.code === 'ECONNRESET' || err.code === 'EPIPE')
  );
}

export function createAuthHttp(
  opts: {
    now?: () => number;
    /** Tests replace the transport; production uses `node:https` with the kept-alive agent. */
    request?: typeof httpsRequest;
  } = {},
): AuthHttp {
  const now = opts.now ?? (() => Date.now());
  const send = opts.request ?? httpsRequest;
  const agent = new Agent({ keepAlive: true, maxSockets: 64, maxFreeSockets: 8, timeout: IDLE_MS });
  let warmedAt = -Infinity;

  const once = (
    url: string,
    method: 'GET' | 'POST',
    init: { headers?: Record<string, string>; body?: string; timeoutMs: number },
  ) =>
    new Promise<HttpAnswer>((resolve, reject) => {
      const req = send(
        url,
        { method, agent, headers: init.headers, signal: AbortSignal.timeout(init.timeoutMs) },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') });
          });
          res.on('error', reject);
        },
      );
      req.on('error', (err) => {
        reject(Object.assign(err, { reused: req.reusedSocket }));
      });
      req.end(init.body);
    });

  return {
    async post(url, init) {
      try {
        return await once(url, 'POST', init);
      } catch (err) {
        // A socket the server closed while it sat idle: the request was never received, so sending it again on a
        // new connection is safe even for a single-use token. Any other error is the caller's (fail closed).
        if (
          !staleSocket(err, typeof err === 'object' && err !== null && 'reused' in err && err.reused === true)
        )
          throw err;
        return once(url, 'POST', init);
      }
    },
    warm() {
      const at = now();
      if (at - warmedAt < WARM_EVERY_MS) return;
      warmedAt = at;
      for (const url of WARM_HOSTS)
        once(url, 'GET', { timeoutMs: 5000 }).catch((err: unknown) => {
          log('info', 'auth_warm_failed', safeError(err));
        });
    },
  };
}
