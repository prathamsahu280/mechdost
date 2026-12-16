/**
 * The website refresh after a write (revalidate.ts) is best effort, but a blip must not leave an old price or a blocked
 * product visible for the whole cache time (10 minutes since 2026-12-15): a non-2xx answer or a failed call is retried
 * twice in the background, and none of it ever delays or fails the admin's own request.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRevalidator } from '../src/revalidate';

afterEach(() => {
  vi.useRealTimers();
});

const config = { webBaseUrl: 'https://mechdost.com', revalidateSecret: 'x'.repeat(32) };

describe('createRevalidator retries', () => {
  it('retries a failed call twice in the background and stops when one answers 2xx', async () => {
    vi.useFakeTimers();
    const answers = [
      Promise.reject(new Error('blip')),
      Promise.resolve(new Response('', { status: 502 })),
      Promise.resolve(new Response('{}')),
    ];
    const fetchImpl = vi.fn(
      () => answers.shift() ?? Promise.resolve(new Response('{}')),
    ) as unknown as typeof fetch;
    const done = createRevalidator(config, fetchImpl)(['catalogue']);
    // The caller (the admin's request) is released after the first attempt, not after the retries.
    await vi.advanceTimersByTimeAsync(0);
    await done;
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(12_500);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('gives up after two retries and never throws', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(() =>
      Promise.resolve(new Response('', { status: 500 })),
    ) as unknown as typeof fetch;
    await expect(createRevalidator(config, fetchImpl)(['catalogue'])).resolves.toBeUndefined();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('a 2xx answer is one call, no retries', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(() => Promise.resolve(new Response('{}'))) as unknown as typeof fetch;
    await createRevalidator(config, fetchImpl)(['catalogue']);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
