/**
 * What a customer typed into "Let MechDost choose" survives closing the pop-up, another page and the sign-in on the way
 * (founder 2026-12-25), and only for them: the checkout's rules (`checkout-draft.ts`) on the same storage.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHOOSE_DRAFT_KEY,
  clearChooseDraft,
  readChooseDraft,
  saveChooseDraft,
  type ChooseDraft,
} from '../src/lib/choose-draft';
import { signOutEverywhere } from '../src/lib/auth/sign-out';

const data = new Map<string, string>();
const storage = {
  get length() {
    return data.size;
  },
  key: (i: number) => [...data.keys()][i] ?? null,
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => {
    data.set(k, v);
  },
  removeItem: (k: string) => {
    data.delete(k);
  },
};
const DRAFT: ChooseDraft = {
  pincode: '492001',
  vehicleType: '4W',
  pick: {
    type: '4W',
    makeId: 'm1',
    modelId: 'o1',
    make: 'Tata',
    model: 'Punch',
    year: 2023,
    fuel: null,
    custom: false,
    savedVehicleId: null,
  },
  concern: 'Noise from the front brakes',
  date: '2026-12-28',
  slot: 'evening',
  pickup: true,
};

beforeEach(() => {
  data.clear();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('sessionStorage', storage);
  vi.stubGlobal('document', {
    documentElement: { setAttribute: () => undefined, removeAttribute: () => undefined },
  });
  vi.stubGlobal('window', {
    localStorage: storage,
    sessionStorage: storage,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    location: { replace: () => undefined, pathname: '/workshops' },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the draft of "Let MechDost choose"', () => {
  it('gives back everything that was typed', () => {
    saveChooseDraft('u1', DRAFT);
    expect(readChooseDraft('u1')).toEqual(DRAFT);
  });
  it('typed signed out: the person who signs in next gets it, and from then on only they', () => {
    saveChooseDraft(null, DRAFT);
    expect(readChooseDraft('u1')).toEqual(DRAFT);
    expect(readChooseDraft('u2')).toBeNull();
    expect(data.has(CHOOSE_DRAFT_KEY)).toBe(false);
  });
  it('another person never sees it, and asking deletes it', () => {
    saveChooseDraft('u1', DRAFT);
    expect(readChooseDraft('u2')).toBeNull();
    expect(data.has(CHOOSE_DRAFT_KEY)).toBe(false);
  });
  it('signed out (or the session not read yet): not shown, and kept for its owner', () => {
    saveChooseDraft('u1', DRAFT);
    expect(readChooseDraft(null)).toBeNull();
    expect(readChooseDraft('u1')).toEqual(DRAFT);
  });
  it('is gone after half an hour', () => {
    vi.useFakeTimers();
    saveChooseDraft('u1', DRAFT);
    vi.advanceTimersByTime(30 * 60_000);
    expect(readChooseDraft('u1')).toBeNull();
    expect(data.has(CHOOSE_DRAFT_KEY)).toBe(false);
  });
  it('is gone once the request is sent, and when the person signs out', async () => {
    saveChooseDraft('u1', DRAFT);
    clearChooseDraft();
    expect(readChooseDraft('u1')).toBeNull();
    saveChooseDraft('u1', DRAFT);
    await signOutEverywhere();
    expect(data.has(CHOOSE_DRAFT_KEY)).toBe(false);
  });
  it('a broken or foreign entry is no draft', () => {
    for (const raw of ['', '{', 'null', '{"owner":"u1"}', '{"owner":"u1","at":1,"draft":{}}']) {
      data.set(CHOOSE_DRAFT_KEY, raw);
      expect(readChooseDraft('u1'), raw).toBeNull();
    }
    saveChooseDraft('u1', { ...DRAFT, vehicleType: 'tank' as '4W', slot: 'night' as 'evening', date: 'x' });
    expect(readChooseDraft('u1')).toMatchObject({ vehicleType: null, slot: 'morning', date: '' });
  });
});

describe('the keys written inline on every page', () => {
  it('are this one', async () => {
    const { readFileSync } = await import('node:fs');
    for (const file of ['account-switch.ts', 'sign-out.ts'])
      expect(readFileSync(new URL(`../src/lib/auth/${file}`, import.meta.url), 'utf8')).toContain(
        `'${CHOOSE_DRAFT_KEY}'`,
      );
  });
});
