/**
 * The "just created" mark behind the home page's welcome + verify-email reminder (founder 2026-12-02, Q-LAND-1): set at
 * sign-up on this device, shown only to that account, gone after dismissal, verification or 30 days, and never a crash
 * when storage is blocked.
 */
import { describe, expect, it } from 'vitest';
import {
  WELCOME_KEY,
  WELCOME_MAX_AGE_MS,
  clearWelcome,
  hasWelcomeMark,
  readWelcome,
  writeWelcome,
} from '../src/lib/auth/welcome-flag';

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    raw: m,
  };
}
const blocked = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
  removeItem: () => {
    throw new Error('blocked');
  },
};

describe('welcome mark', () => {
  it('is shown to the account that was created on this device, until it is cleared', () => {
    const s = memory();
    writeWelcome(s, { uid: 'u1', now: 1000 });
    expect(hasWelcomeMark(s)).toBe(true);
    expect(readWelcome(s, { uid: 'u1', now: 2000 })).toBe(true);
    clearWelcome(s);
    expect(hasWelcomeMark(s)).toBe(false);
    expect(readWelcome(s, { uid: 'u1', now: 2000 })).toBe(false);
  });

  it('is not shown to another account signed in on the same device', () => {
    const s = memory();
    writeWelcome(s, { uid: 'u1', now: 1000 });
    expect(readWelcome(s, { uid: 'u2', now: 2000 })).toBe(false);
  });

  it('expires after 30 days and removes itself', () => {
    const s = memory();
    writeWelcome(s, { uid: 'u1', now: 0 });
    expect(readWelcome(s, { uid: 'u1', now: WELCOME_MAX_AGE_MS + 1 })).toBe(false);
    expect(s.raw.has(WELCOME_KEY)).toBe(false);
  });

  it('a damaged value counts as no mark and is removed', () => {
    const s = memory();
    s.setItem(WELCOME_KEY, '{not json');
    expect(readWelcome(s, { uid: 'u1', now: 1 })).toBe(false);
    expect(s.raw.has(WELCOME_KEY)).toBe(false);
  });

  it('blocked or missing storage never throws', () => {
    expect(() => {
      writeWelcome(blocked, { uid: 'u1', now: 1 });
      clearWelcome(blocked);
    }).not.toThrow();
    expect(hasWelcomeMark(blocked)).toBe(false);
    expect(readWelcome(blocked, { uid: 'u1', now: 1 })).toBe(false);
    expect(hasWelcomeMark(null)).toBe(false);
  });
});
