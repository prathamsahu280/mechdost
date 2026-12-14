/**
 * WhatsApp photo download (founder 2026-12-14; spec 18 "Photo lookup"): size and type limits, Meta hosts only, one retry on an
 * expired address, nothing in the error that could carry the address or the token. A FAKE fetch: no test calls Meta.
 */
import { describe, expect, it } from 'vitest';
import { PhotoDownloadError, createWhatsAppPhotoDownloader } from '../src/notify/whatsapp-media';

const CFG = { accessToken: 'EAAG-secret-token-123456', apiVersion: 'v23.0' };
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50)]);
const GIF = Buffer.from('GIF89a-not-allowed-0000000000');
const FILE_URL = 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1&ext=2&hash=3';

interface Call {
  url: string;
  auth: string | null;
  redirect: string | undefined;
}
function fakeFetch(
  script: { meta?: () => Response; file?: () => Response }[],
  calls: Call[] = [],
): typeof fetch {
  let round = 0;
  const impl = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({
      url,
      auth: new Headers(init?.headers).get('authorization'),
      redirect: init?.redirect,
    });
    const step = script[Math.min(round, script.length - 1)] ?? {};
    if (url.startsWith('https://graph.facebook.com/')) return Promise.resolve(step.meta?.() ?? meta());
    const res = step.file?.() ?? new Response(JPEG);
    round += 1;
    return Promise.resolve(res);
  };
  return impl;
}
const meta = (over: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ url: FILE_URL, mime_type: 'image/jpeg', file_size: 204, ...over }), {
    status: 200,
  });

const failReason = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (err) {
    expect(err).toBeInstanceOf(PhotoDownloadError);
    // A code only: never the address, the media id or the token.
    expect((err as Error).message).not.toMatch(/fbsbx|EAAG|http/u);
    return (err as PhotoDownloadError).reason;
  }
  return 'no error';
};

describe('WhatsApp photo downloader', () => {
  it('downloads a JPEG with the bearer token on both calls, redirects refused, type decided by the bytes', async () => {
    const calls: Call[] = [];
    const get = createWhatsAppPhotoDownloader(CFG, { fetchImpl: fakeFetch([{}], calls) });
    const r = await get('1234567890123456');
    expect(r.mime).toBe('image/jpeg');
    expect(r.bytes.equals(JPEG)).toBe(true);
    expect(calls.map((c) => c.auth)).toEqual([`Bearer ${CFG.accessToken}`, `Bearer ${CFG.accessToken}`]);
    expect(calls.every((c) => c.redirect === 'error')).toBe(true);
    expect(calls[0]?.url).toBe('https://graph.facebook.com/v23.0/1234567890123456');
  });

  it('accepts PNG; refuses GIF and other bytes even when Meta says image/jpeg', async () => {
    const png = createWhatsAppPhotoDownloader(CFG, {
      fetchImpl: fakeFetch([{ file: () => new Response(PNG) }]),
    });
    expect((await png('1111')).mime).toBe('image/png');
    const gif = createWhatsAppPhotoDownloader(CFG, {
      fetchImpl: fakeFetch([{ file: () => new Response(GIF) }]),
    });
    expect(await failReason(gif('1111'))).toBe('bad_type');
  });

  it('refuses a file over 5 MB by the declared size, by Content-Length, and by counting the stream', async () => {
    const declared = createWhatsAppPhotoDownloader(CFG, {
      fetchImpl: fakeFetch([{ meta: () => meta({ file_size: 5 * 1024 * 1024 + 1 }) }]),
    });
    expect(await failReason(declared('1111'))).toBe('too_large');
    const header = createWhatsAppPhotoDownloader(CFG, {
      fetchImpl: fakeFetch([
        { file: () => new Response(JPEG, { headers: { 'content-length': String(6 * 1024 * 1024) } }) },
      ]),
    });
    expect(await failReason(header('1111'))).toBe('too_large');
    // A lying server: no Content-Length, more bytes than the limit.
    const stream = createWhatsAppPhotoDownloader(CFG, {
      maxBytes: 100,
      fetchImpl: fakeFetch([{ meta: () => meta({ file_size: 50 }), file: () => new Response(JPEG) }]),
    });
    expect(await failReason(stream('1111'))).toBe('too_large');
  });

  it('asks for a fresh address once when the file address expired, then gives up', async () => {
    const calls: Call[] = [];
    const retry = createWhatsAppPhotoDownloader(CFG, {
      fetchImpl: fakeFetch([{ file: () => new Response('gone', { status: 404 }) }, {}], calls),
    });
    expect((await retry('1111')).mime).toBe('image/jpeg');
    expect(calls.filter((c) => c.url.startsWith('https://graph.facebook.com/'))).toHaveLength(2);
    const dead = createWhatsAppPhotoDownloader(CFG, {
      fetchImpl: fakeFetch([{ file: () => new Response('gone', { status: 404 }) }]),
    });
    expect(await failReason(dead('1111'))).toBe('not_found');
  });

  it('never sends the token to a host that is not Meta, and refuses plain http and odd media ids', async () => {
    const calls: Call[] = [];
    for (const url of ['https://evil.example.com/x', 'http://lookaside.fbsbx.com/x', 'file:///etc/passwd']) {
      const get = createWhatsAppPhotoDownloader(CFG, {
        fetchImpl: fakeFetch([{ meta: () => meta({ url }) }], calls),
      });
      expect(await failReason(get('1111'))).toBe('bad_host');
    }
    expect(calls.every((c) => c.url.startsWith('https://graph.facebook.com/'))).toBe(true);
    const get = createWhatsAppPhotoDownloader(CFG, { fetchImpl: fakeFetch([{}]) });
    for (const id of ['', '../etc', 'a b', 'x'.repeat(200), '1?token=1'])
      expect(await failReason(get(id))).toBe('bad_id');
  });

  it('network failure and Meta errors come back as codes', async () => {
    const boom = createWhatsAppPhotoDownloader(CFG, {
      fetchImpl: () => Promise.reject(new Error('socket EAAG-secret')),
    });
    expect(await failReason(boom('1111'))).toBe('network');
    const down = createWhatsAppPhotoDownloader(CFG, {
      fetchImpl: fakeFetch([{ meta: () => new Response('{}', { status: 500 }) }]),
    });
    expect(await failReason(down('1111'))).toBe('provider_error');
  });
});
