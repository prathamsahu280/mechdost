import { describe, expect, it, vi } from 'vitest';
import { chatLinkReader } from '../src/notify/wa-chat-link';

/** The link to our own chat comes from the number the sender really uses (review 2026-12-25), never from a number in the code. */
const CFG = { phoneNumberId: '123456789012345', accessToken: 'EAAG-secret-token', apiVersion: 'v24.0' };
const answer = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('chatLinkReader', () => {
  it('asks Meta for the number behind the phone number id we send with, once a day', async () => {
    let time = 0;
    const get = vi.fn((_url: string, _init: RequestInit) =>
      answer({ display_phone_number: '+91 98000 00000' }),
    );
    const link = chatLinkReader(CFG, get as unknown as typeof fetch, () => time);
    expect(await link()).toBe('https://wa.me/919800000000');
    expect(await link()).toBe('https://wa.me/919800000000');
    expect(get).toHaveBeenCalledTimes(1);
    const [url, init] = get.mock.calls[0]!;
    expect(url).toBe('https://graph.facebook.com/v24.0/123456789012345?fields=display_phone_number');
    expect(init.headers).toEqual({ authorization: 'Bearer EAAG-secret-token' });
    time = 86_400_001;
    await link();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('gives none while WhatsApp is off, and asks again ten minutes after a failure', async () => {
    expect(await chatLinkReader(null)()).toBeNull();
    let time = 0;
    const get = vi
      .fn()
      .mockImplementationOnce(() => Promise.reject(new Error('offline')))
      .mockImplementationOnce(() => answer({ error: {} }, 500))
      .mockImplementationOnce(() => answer({ display_phone_number: 'not a number' }))
      .mockImplementation(() => answer({ display_phone_number: '919800000000' }));
    const link = chatLinkReader(CFG, get as unknown as typeof fetch, () => time);
    for (let i = 0; i < 3; i += 1) {
      expect(await link()).toBeNull();
      expect(await link()).toBeNull();
      time += 600_001;
    }
    expect(await link()).toBe('https://wa.me/919800000000');
    expect(get).toHaveBeenCalledTimes(4);
  });

  it('keeps the number it knew while Meta does not answer', async () => {
    let time = 0;
    const get = vi
      .fn()
      .mockImplementationOnce(() => answer({ display_phone_number: '919800000000' }))
      .mockImplementation(() => Promise.reject(new Error('offline')));
    const link = chatLinkReader(CFG, get as unknown as typeof fetch, () => time);
    await link();
    time = 90_000_000;
    expect(await link()).toBe('https://wa.me/919800000000');
  });
});
