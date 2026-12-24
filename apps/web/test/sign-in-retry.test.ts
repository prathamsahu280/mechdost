import { describe, expect, it, vi } from 'vitest';
import {
  retryOnce,
  shouldPrefetch,
  startsEarlyCheck,
  tokenUsable,
  TOKEN_MAX_AGE_MS,
} from '../src/lib/auth/sign-in-retry';

describe('early Turnstile check across steps (2026-11-25, slow staff code)', () => {
  const container = { isConnected: true };

  it('starts a check when the previous one was consumed (the record is cleared), even in the same container', () => {
    const consumedAt = 10_000;
    // before the fix: the password step used the token and the staff step re-used the container within 60 s
    expect(shouldPrefetch({ el: container, at: consumedAt }, container, consumedAt + 2_000)).toBe(false);
    // after the fix: consuming a token clears the record, so the next step starts its own check
    expect(shouldPrefetch(null, container, consumedAt + 2_000)).toBe(true);
  });

  it('names the step that signs in again with a fresh token, so it starts the check as it opens', () => {
    expect(startsEarlyCheck('staff')).toBe(true);
    // The SMS code vouches for the person on these two (founder 2026-12-24, `phone-proof-client.test.ts`).
    expect(startsEarlyCheck('signup-profile')).toBe(false);
    expect(startsEarlyCheck('forgot-password')).toBe(false);
    expect(startsEarlyCheck('signin')).toBe(false);
    expect(startsEarlyCheck('signup-otp')).toBe(false);
  });
});

describe('sign-in retry helpers (2026-11-23)', () => {
  it('uses a held Turnstile token only while it is young', () => {
    expect(tokenUsable(1_000, 1_000 + TOKEN_MAX_AGE_MS - 1)).toBe(true);
    expect(tokenUsable(1_000, 1_000 + TOKEN_MAX_AGE_MS)).toBe(false);
    expect(tokenUsable(5_000, 1_000)).toBe(false);
  });

  it('retries once when the result was transient, and returns the second result', async () => {
    const attempt = vi.fn().mockResolvedValueOnce('turnstile').mockResolvedValueOnce('signed_in');
    await expect(retryOnce(attempt, (r) => r === 'turnstile')).resolves.toBe('signed_in');
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it('never retries twice', async () => {
    const attempt = vi.fn().mockResolvedValue('turnstile');
    await expect(retryOnce(attempt, (r) => r === 'turnstile')).resolves.toBe('turnstile');
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it('does not retry a final answer such as a wrong password', async () => {
    const attempt = vi.fn().mockResolvedValue('invalid');
    await expect(retryOnce(attempt, (r) => r === 'turnstile')).resolves.toBe('invalid');
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});
