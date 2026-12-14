import net from 'node:net';
import tls from 'node:tls';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Minimal fake Postgres server for the hung-connection tests (incident 2026-12-13/14). Speaks just enough of the wire
 * protocol for postgres.js: SSL negotiation, trust auth, empty answers to every query. `hang(n)` makes the connection
 * that receives the n-th query swallow it, silently: the socket stays open and nothing comes back, exactly what a
 * connection that a middlebox dropped looks like to the client.
 */

/** A throw-away self-signed certificate for 127.0.0.1 (nothing secret is committed); null when openssl is missing. */
export function makeTestCert(): { key: string; cert: string } | null {
  try {
    const dir = mkdtempSync(join(tmpdir(), 'fakepg-'));
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '2',
        '-keyout',
        join(dir, 'k.pem'),
        '-out',
        join(dir, 'c.pem'),
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=DNS:localhost,IP:127.0.0.1',
      ],
      { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } },
    );
    return { key: readFileSync(join(dir, 'k.pem'), 'utf8'), cert: readFileSync(join(dir, 'c.pem'), 'utf8') };
  } catch {
    return null;
  }
}

const i32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(n);
  return b;
};
const msg = (type: string, body: Buffer = Buffer.alloc(0)) =>
  Buffer.concat([Buffer.from(type), i32(body.length + 4), body]);

export interface FakePg {
  port: number;
  queries: () => number;
  /** Swallow every query from now on (all connections). */
  hangAll: () => void;
  /** Swallow only the next `n` queries, then behave again. */
  hangNext: (n: number) => void;
  connections: () => number;
  /** Most queries ever waiting for their answer on ONE connection (2+ means postgres.js pipelined; 2026-12-14). */
  maxInFlight: () => number;
  close: () => Promise<void>;
}

export async function startFakePg(
  opts: { tls?: { key: string; cert: string }; answerDelayMs?: number } = {},
): Promise<FakePg> {
  let queries = 0;
  let maxInFlight = 0;
  let connections = 0;
  let hangRemaining = 0;
  let hangForever = false;
  const sockets = new Set<net.Socket>();
  const server = net.createServer((raw) => {
    sockets.add(raw);
    raw.on('close', () => sockets.delete(raw));
    raw.on('error', () => undefined);
    connections += 1;
    let buf = Buffer.alloc(0);
    let phase: 'start' | 'ready' = 'start';
    let inFlight = 0;
    // The statement of the latest Parse and the transaction state, so BEGIN / COMMIT / ROLLBACK answer like Postgres
    // (command tag and ReadyForQuery status): postgres.js checks both (UNSAFE_TRANSACTION, reserved release).
    let statement = '';
    let inTx = false;
    let stream: net.Socket = raw;
    const onData = (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      for (;;) {
        if (phase === 'start') {
          if (buf.length < 8) return;
          const len = buf.readInt32BE(0);
          const code = buf.readInt32BE(4);
          if (buf.length < len) return;
          buf = buf.subarray(len);
          if (code === 80877103) {
            if (opts.tls) {
              raw.write('S');
              raw.removeListener('data', onData);
              stream = new tls.TLSSocket(raw, {
                isServer: true,
                key: opts.tls.key,
                cert: opts.tls.cert,
              });
              stream.on('error', () => undefined);
              stream.on('data', onData);
            } else {
              raw.write('N');
            }
            continue;
          }
          phase = 'ready';
          stream.write(
            Buffer.concat([
              msg('R', i32(0)),
              msg('K', Buffer.concat([i32(1), i32(2)])),
              msg('Z', Buffer.from('I')),
            ]),
          );
          continue;
        }
        if (buf.length < 5) return;
        const type = String.fromCharCode(buf[0] ?? 0);
        const len = buf.readInt32BE(1);
        if (buf.length < len + 1) return;
        const chunkBody = buf.subarray(5, len + 1);
        buf = buf.subarray(len + 1);
        if (type === 'X') {
          stream.end();
          return;
        }
        if (type === 'Q') {
          // Simple query (postgres.js sends `begin` this way): CommandComplete + ReadyForQuery, no parse/bind steps.
          const text = chunkBody
            .toString('utf8', 0, Math.max(0, chunkBody.indexOf(0)))
            .trim()
            .toLowerCase();
          const first = text.split(/\s+/)[0] ?? '';
          if (first === 'begin') inTx = true;
          if (first === 'commit' || first === 'rollback') inTx = false;
          const simpleTag =
            first === 'begin'
              ? 'BEGIN'
              : first === 'commit'
                ? 'COMMIT'
                : first === 'rollback'
                  ? 'ROLLBACK'
                  : 'SELECT 0';
          queries += 1;
          stream.write(
            Buffer.concat([msg('C', Buffer.from(`${simpleTag}\0`)), msg('Z', Buffer.from(inTx ? 'T' : 'I'))]),
          );
          continue;
        }
        if (type === 'P') {
          const body = chunkBody;
          const nameEnd = body.indexOf(0);
          const sqlEnd = body.indexOf(0, nameEnd + 1);
          statement = body
            .toString('utf8', nameEnd + 1, sqlEnd)
            .trim()
            .toLowerCase();
        }
        if (type !== 'S') continue; // act on Sync: the end of one query
        queries += 1;
        if (hangForever || hangRemaining > 0) {
          if (hangRemaining > 0) hangRemaining -= 1;
          continue; // swallow: no answer, socket stays open
        }
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        const word = statement.split(/\s+/)[0] ?? '';
        const tag =
          word === 'begin'
            ? 'BEGIN'
            : word === 'commit'
              ? 'COMMIT'
              : word === 'rollback'
                ? 'ROLLBACK'
                : 'SELECT 0';
        if (word === 'begin') inTx = true;
        if (word === 'commit' || word === 'rollback') inTx = false;
        const status = inTx ? 'T' : 'I';
        const answer = () => {
          inFlight -= 1;
          stream.write(
            Buffer.concat([
              msg('1'),
              msg('2'),
              msg('n'),
              msg('C', Buffer.from(`${tag}\0`)),
              msg('Z', Buffer.from(status)),
            ]),
          );
        };
        // A slow server (answerDelayMs) leaves time for a client to pipeline a second query; answers stay in order.
        if (opts.answerDelayMs) setTimeout(answer, opts.answerDelayMs * inFlight);
        else answer();
      }
    };
    raw.on('data', onData);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as net.AddressInfo).port;
  return {
    port,
    queries: () => queries,
    connections: () => connections,
    maxInFlight: () => maxInFlight,
    hangAll: () => {
      hangForever = true;
    },
    hangNext: (n) => {
      hangRemaining = n;
    },
    close: () =>
      new Promise<void>((r) => {
        for (const s of sockets) s.destroy();
        server.close(() => {
          r();
        });
      }),
  };
}
