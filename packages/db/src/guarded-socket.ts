import net from 'node:net';
import tls from 'node:tls';
import type { Duplex } from 'node:stream';

/**
 * Client-side reply deadline for a database connection (incident 2026-12-13/14, docs/runbooks/incidents/2026-12-14-db-hang-root-cause.md).
 *
 * postgres.js has no query timeout and Postgres' own `statement_timeout` cannot be set behind the Supabase transaction
 * pooler (startup parameters are dropped), so when a connection silently stops answering (no FIN, no RST: a path or
 * pooler that lost the flow) a query sent on it waits for the kernel's retransmission limit (tcp_retries2 = 15, about
 * 15 minutes) or forever, and the connection stays "busy" for the pool the whole time. Neither the keep-alive probes
 * (they only run on an idle socket) nor `idle_timeout` / `max_lifetime` (both wait for the connection to be free) see it.
 *
 * Here every write to the socket arms a timer that any byte coming back disarms. If nothing comes back within
 * `deadlineMs` the socket is destroyed: postgres.js then rejects the waiting query (`CONNECTION_CLOSED`), drops the
 * connection from the pool and opens a new one on the next query. An idle connection is never touched.
 *
 * The socket is destroyed WITHOUT an error on purpose: with an error, postgres.js rejects the query on the 'error' event
 * but only forgets the connection on the later 'close' event, and a query issued in between is written to the dead socket
 * and never answered (reproduced in test/hung-connection.test.ts). Without an error both happen in 'close'.
 *
 * The factory also does the TLS upgrade itself (SSLRequest, then `tls.connect` over the socket) because postgres.js
 * would otherwise wrap the socket in a TLS socket that the guard cannot watch.
 */
export type GuardTls = false | 'require' | { ca: string; rejectUnauthorized: true };

export interface GuardedSocketOptions {
  tls: GuardTls;
  /** Destroy the socket when a write has had no byte back for this long. */
  deadlineMs: number;
  connectTimeoutMs?: number;
  /** TCP keep-alive start, seconds (postgres.js default: 60). */
  keepAliveSeconds?: number;
  /** Called when the deadline destroys a socket (log it as `db_reply_timeout`). */
  onTimeout?: (deadlineMs: number) => void;
}

function connectRaw(
  host: string,
  port: number,
  timeoutMs: number,
  keepAliveSeconds: number,
): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const raw = net.connect({ host, port });
    const timer = setTimeout(() => {
      raw.destroy();
      reject(Object.assign(new Error('CONNECT_TIMEOUT'), { code: 'CONNECT_TIMEOUT' }));
    }, timeoutMs);
    raw.once('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    raw.once('connect', () => {
      clearTimeout(timer);
      raw.removeAllListeners('error');
      raw.setKeepAlive(true, keepAliveSeconds * 1000);
      resolve(raw);
    });
  });
}

/** PostgreSQL's SSLRequest: length 8, code 80877103; the server answers one byte, `S` (go ahead) or `N`. */
function upgradeToTls(
  raw: net.Socket,
  host: string,
  mode: Exclude<GuardTls, false>,
  timeoutMs: number,
): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const fail = (e: Error) => {
      clearTimeout(timer);
      raw.destroy();
      reject(e);
    };
    const timer = setTimeout(() => {
      fail(Object.assign(new Error('CONNECT_TIMEOUT'), { code: 'CONNECT_TIMEOUT' }));
    }, timeoutMs);
    raw.once('error', fail);
    raw.once('data', (answer: Buffer) => {
      if (answer[0] !== 0x53) {
        fail(new Error('The database does not accept TLS'));
        return;
      }
      raw.removeListener('error', fail);
      const secure = tls.connect({
        socket: raw,
        servername: net.isIP(host) ? undefined : host,
        ...(mode === 'require' ? { rejectUnauthorized: false } : mode),
      });
      secure.once('error', fail);
      secure.once('secureConnect', () => {
        clearTimeout(timer);
        secure.removeListener('error', fail);
        resolve(secure);
      });
    });
    raw.write(Buffer.from([0, 0, 0, 8, 4, 210, 22, 47]));
  });
}

/** Arms the reply deadline on `socket` (see the file comment). Returns the same socket. */
export function armReplyDeadline<S extends Duplex>(
  socket: S,
  deadlineMs: number,
  onTimeout?: (ms: number) => void,
): S {
  let timer: NodeJS.Timeout | undefined;
  const disarm = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
  };
  const write = socket.write.bind(socket) as (...a: unknown[]) => boolean;
  (socket as unknown as { write: (...a: unknown[]) => boolean }).write = (...args: unknown[]) => {
    if (!timer && !socket.destroyed) {
      timer = setTimeout(() => {
        timer = undefined;
        onTimeout?.(deadlineMs);
        socket.destroy();
      }, deadlineMs);
      timer.unref();
    }
    return write(...args);
  };
  socket.on('data', disarm);
  socket.once('close', disarm);
  return socket;
}

/**
 * The postgres.js `socket` option: connects (TLS included), then arms the deadline. Pass `ssl: false` to postgres.js
 * with it, the TLS is done here.
 */
export function guardedSocketFactory(opts: GuardedSocketOptions) {
  const connectTimeoutMs = opts.connectTimeoutMs ?? 10_000;
  return async (o: { host: string[]; port: number[] }): Promise<Duplex> => {
    const host = o.host[0] ?? 'localhost';
    const port = o.port[0] ?? 5432;
    const raw = await connectRaw(host, port, connectTimeoutMs, opts.keepAliveSeconds ?? 60);
    const socket = opts.tls === false ? raw : await upgradeToTls(raw, host, opts.tls, connectTimeoutMs);
    return armReplyDeadline(socket, opts.deadlineMs, opts.onTimeout);
  };
}
