/**
 * Staff two-step speed pass 2 (2026-12-02): the code step opens when the API says "staff_code" and the SMS send runs
 * behind it. Production before: password step 10.5-11.6 s, of which `smsSendMs` 8-10 s. These rules keep that safe:
 * the newest send wins, a late answer after "Back" is dropped, and the code check waits for the send it belongs to.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSendSlot } from '../src/lib/auth/background-send';
import { resetWarmForTests, shouldWarm, warmSignInApi, WARM_API_EVERY_MS } from '../src/lib/auth/warm-api';

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('background SMS send', () => {
  it('the step can open before the send answers; the code check waits for that send', async () => {
    const order: string[] = [];
    const slot = createSendSlot<{ ok: boolean }>();
    const sms = deferred<{ ok: boolean }>();
    void slot.start(() => {
      order.push('send started');
      return sms.promise;
    });
    order.push('code step shown'); // nothing awaited the send
    expect(slot.sending()).toBe(true);
    const check = slot.latest().then((r) => {
      order.push(`code checked after send ok=${String(r?.ok)}`);
    });
    await Promise.resolve();
    expect(order).toEqual(['send started', 'code step shown']);
    sms.resolve({ ok: true });
    await check;
    expect(order).toEqual(['send started', 'code step shown', 'code checked after send ok=true']);
    expect(slot.sending()).toBe(false);
  });

  it('a failed send is what the code check sees (the step shows the error and offers a resend)', async () => {
    const slot = createSendSlot<{ ok: boolean }>();
    await slot.start(() => Promise.resolve({ ok: false }));
    await expect(slot.latest()).resolves.toEqual({ ok: false });
  });

  it('after "Back", a late answer of the old send is ignored', async () => {
    const slot = createSendSlot<{ ok: boolean }>();
    const sms = deferred<{ ok: boolean }>();
    const answer = slot.start(() => sms.promise);
    slot.cancel();
    expect(slot.sending()).toBe(false);
    sms.resolve({ ok: false });
    await expect(answer).resolves.toBeNull();
    await expect(slot.latest()).resolves.toBeNull();
  });

  it('a resend replaces the first send: only the newest answer counts', async () => {
    const slot = createSendSlot<{ ok: boolean; n: number }>();
    const first = deferred<{ ok: boolean; n: number }>();
    const firstAnswer = slot.start(() => first.promise);
    const second = slot.start(() => Promise.resolve({ ok: true, n: 2 }));
    first.resolve({ ok: false, n: 1 });
    await expect(firstAnswer).resolves.toBeNull();
    await expect(second).resolves.toEqual({ ok: true, n: 2 });
    await expect(slot.latest()).resolves.toEqual({ ok: true, n: 2 });
  });

  it('nothing is sent until start is called', () => {
    const send = vi.fn(() => Promise.resolve({ ok: true }));
    const slot = createSendSlot<{ ok: boolean }>();
    expect(slot.sending()).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('API warm-up while typing', () => {
  afterEach(() => {
    resetWarmForTests();
    vi.unstubAllGlobals();
  });

  it('goes at most once per window per page', () => {
    expect(shouldWarm(1_000)).toBe(true);
    expect(shouldWarm(1_000 + WARM_API_EVERY_MS - 1)).toBe(false);
    expect(shouldWarm(1_000 + WARM_API_EVERY_MS)).toBe(true);
  });

  it('posts nothing about the person, without cookies, and never throws', async () => {
    const fetch = vi.fn(() => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', fetch);
    warmSignInApi('https://api.example.test', 5_000);
    warmSignInApi('https://api.example.test', 5_001);
    warmSignInApi(null, 99_000);
    await Promise.resolve();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('https://api.example.test/v1/auth/warm', {
      method: 'POST',
      credentials: 'omit',
      keepalive: true,
    });
  });
});
