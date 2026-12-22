import { createServer, type RequestListener, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { neverOpened } from '../src/ai-usage/anthropic-send';
import { createAnthropicAssistant } from '../src/assistant/provider';
import { createStructuredCall } from '../src/garage-ai/provider';
import { createSarvamStt } from '../src/garage-ai/stt';

/**
 * What a failed Anthropic call may have cost, and when it is sent again (review 2026-12-22). A real local server and
 * the real SDK, because the point is what the network and the SDK do: SDK 1.17+ reports a reply that breaks off as the
 * same `APIConnectionError` as a connection that never opened, and resends it by itself.
 */
const MESSAGE = JSON.stringify({
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: 'claude-haiku-5-5',
  content: [{ type: 'text', text: '{"ok":true}' }],
  stop_reason: 'end_turn',
  stop_sequence: null,
  usage: { input_tokens: 800, output_tokens: 5 },
});
const JSON_TYPE = { 'content-type': 'application/json' };

const answer: RequestListener = (_req, res) => {
  res.writeHead(200, JSON_TYPE).end(MESSAGE);
};
/** Status and headers arrive, then the connection dies half-way through the reply. */
const dropMidReply: RequestListener = (_req, res) => {
  res.writeHead(200, { ...JSON_TYPE, 'content-length': String(MESSAGE.length) });
  res.write(MESSAGE.slice(0, 40), () => setTimeout(() => res.destroy(), 20));
};
/** The request arrived in full; the connection dies before any answer. */
const dropBeforeReply: RequestListener = (req, res) => {
  req.resume().on('end', () => res.destroy());
};
const fail =
  (status: number, headers: Record<string, string> = {}, type = 'api_error'): RequestListener =>
  (_req, res: ServerResponse) => {
    res
      .writeHead(status, { ...JSON_TYPE, ...headers })
      .end(JSON.stringify({ type: 'error', error: { type, message: 'x' } }));
  };

const servers: Server[] = [];
/** A server that plays one listener per request, in order (the last one repeats), and counts the requests. */
async function serve(...script: [RequestListener, ...RequestListener[]]) {
  let requests = 0;
  const server = createServer((req, res) => {
    const listener = script[Math.min(requests, script.length - 1)] ?? script[0];
    requests += 1;
    listener(req, res);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  vi.stubEnv('ANTHROPIC_BASE_URL', url);
  return { url, requests: () => requests };
}
const close = (server: Server) =>
  new Promise<void>((resolve) => {
    server.closeAllConnections();
    server.close(() => {
      resolve();
    });
  });

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await Promise.all(servers.splice(0).map(close));
});

const structured = (meter = vi.fn(), maxInputTokens?: number) =>
  createStructuredCall(
    'sk-test-key-0000000000',
    meter,
  )({
    model: 'claude-haiku-5-5',
    system: 'sys',
    maxTokens: 50,
    content: 'hello',
    schema: z.object({ ok: z.boolean() }).strict(),
    ...(maxInputTokens === undefined ? {} : { maxInputTokens }),
  }).catch((e: unknown) => e);

const assistant = () =>
  createAnthropicAssistant({ apiKey: 'sk-test-key-0000000000', model: 'claude-haiku-5-5' })
    .create({
      system: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      tools: [],
      toolChoice: 'auto',
      maxTokens: 50,
    })
    .catch((e: unknown) => e);

describe('My Garage AI: billing of a failed call', () => {
  it('a reply that breaks off may be billed: the reservation is kept and the call is not sent again', async () => {
    const s = await serve(dropMidReply, answer);
    const meter = vi.fn();
    expect(await structured(meter)).toMatchObject({ reason: 'provider_error', billing: 'unknown' });
    expect(s.requests()).toBe(1);
    expect(meter).not.toHaveBeenCalled();
  });

  it('so may a call whose connection died after it was sent', async () => {
    const s = await serve(dropBeforeReply, answer);
    expect(await structured()).toMatchObject({ reason: 'provider_error', billing: 'unknown' });
    expect(s.requests()).toBe(1);
  });

  it('a connection that never opened costs nothing', async () => {
    await serve(answer);
    await Promise.all(servers.splice(0).map(close));
    expect(await structured()).toMatchObject({ reason: 'provider_error', billing: 'none' });
  });

  it('an overloaded answer is sent once more, and metered once', async () => {
    const s = await serve(fail(529), answer);
    const meter = vi.fn();
    expect(await structured(meter)).toMatchObject({ data: { ok: true } });
    expect(s.requests()).toBe(2);
    expect(meter).toHaveBeenCalledTimes(1);
  });

  it('two overloaded answers: at most two requests, the reservation kept', async () => {
    const s = await serve(fail(529));
    expect(await structured()).toMatchObject({ upstreamStatus: 529, billing: 'unknown' });
    expect(s.requests()).toBe(2);
  });

  it.each([
    ['a 504', fail(504)],
    ['a timeout_error under another status', fail(500, {}, 'timeout_error')],
  ])('%s is a timeout: kept, and not sent again', async (_name, reply) => {
    const s = await serve(reply, answer);
    expect(await structured()).toMatchObject({ reason: 'provider_error', billing: 'unknown' });
    expect(s.requests()).toBe(1);
  });

  it.each([
    ['drops mid-reply', dropMidReply],
    ['answers 500 twice', fail(500)],
    ['answers 504', fail(504)],
    ['answers 400', fail(400)],
  ])('counting tokens is free: when it %s, everything is refunded', async (_name, reply) => {
    await serve(reply);
    expect(await structured(vi.fn(), 9_000)).toMatchObject({ reason: 'provider_error', billing: 'none' });
  });

  it('a refusal after a call that may have run never refunds it', async () => {
    await serve(fail(500), fail(429));
    expect(await structured()).toMatchObject({ reason: 'rate_limited', billing: 'unknown' });
  });

  it('a 429 is sent once more and refunded; a wait longer than a visitor would accept is not', async () => {
    const soon = await serve(fail(429, { 'retry-after-ms': '10' }));
    expect(await structured()).toMatchObject({ reason: 'rate_limited', billing: 'none' });
    expect(soon.requests()).toBe(2);
    const later = await serve(fail(429, { 'retry-after': '60' }));
    expect(await structured()).toMatchObject({ reason: 'rate_limited', billing: 'none' });
    expect(later.requests()).toBe(1);
  });

  it('a bad request is not sent again', async () => {
    const s = await serve(fail(400));
    expect(await structured()).toMatchObject({ upstreamStatus: 400, billing: 'none' });
    expect(s.requests()).toBe(1);
  });

  it('a 200 that is not a message is a provider error, kept', async () => {
    await serve((_req, res) => res.writeHead(200, JSON_TYPE).end('{}'));
    expect(await structured()).toMatchObject({ reason: 'provider_error', billing: 'unknown' });
  });
});

describe('the assistant', () => {
  it('a reply that breaks off hands off after one request, never a second paid one', async () => {
    const s = await serve(dropMidReply, answer);
    expect(await assistant()).toMatchObject({ name: 'AssistantUnavailableError', reason: 'provider_error' });
    expect(s.requests()).toBe(1);
  });

  it('an overloaded answer is sent once more', async () => {
    const s = await serve(fail(529), answer);
    expect(await assistant()).toMatchObject({ stopReason: 'end_turn' });
    expect(s.requests()).toBe(2);
  });
});

describe('speech to text', () => {
  const stt = (url: string) => {
    const real = fetch;
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => real(url, init));
    return createSarvamStt({ apiKey: 'k'.repeat(12), model: 'saaras:v4' })
      .transcribe({ audio: Buffer.from('audio'), mime: 'audio/webm', seconds: 5 })
      .catch((e: unknown) => e);
  };

  it('audio that was sent before the connection died may be billed', async () => {
    const s = await serve(dropBeforeReply);
    expect(await stt(s.url)).toMatchObject({ reason: 'provider_error', billing: 'unknown' });
  });

  it('a connection that never opened costs nothing', async () => {
    const s = await serve(answer);
    await Promise.all(servers.splice(0).map(close));
    expect(await stt(s.url)).toMatchObject({ reason: 'provider_error', billing: 'none' });
  });
});

describe('neverOpened', () => {
  const failed = (cause: unknown) => new TypeError('fetch failed', { cause });
  const system = (syscall: string, code: string) => Object.assign(new Error(code), { syscall, code });

  it('knows DNS and connect failures, one address or both', () => {
    expect(neverOpened(failed(system('getaddrinfo', 'ENOTFOUND')))).toBe(true);
    expect(neverOpened(failed(system('connect', 'ECONNREFUSED')))).toBe(true);
    const both = [system('connect', 'ENETUNREACH'), system('connect', 'ECONNREFUSED')];
    expect(neverOpened(failed(new AggregateError(both)))).toBe(true);
  });

  it('anything else may have reached the provider', () => {
    expect(neverOpened(failed(system('read', 'ECONNRESET')))).toBe(false);
    expect(neverOpened(failed(new Error('other side closed')))).toBe(false);
    expect(neverOpened(failed(new AggregateError([])))).toBe(false);
    expect(neverOpened('text')).toBe(false);
  });
});
