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
} from '../src/lib/choose-draft';
import type { ChooseDraft } from '@mechdost/shared/choose-draft';
import { claimCheckoutDraft } from '../src/lib/checkout-draft';
import { adoptRealAccount, SESSION, sessionSnapshot } from '../src/demo/session';
import { forgetAccountOnDevice, signOutEverywhere } from '../src/lib/auth/sign-out';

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
    documentElement: {
      lang: 'en',
      getAttribute: () => null,
      setAttribute: () => undefined,
      removeAttribute: () => undefined,
    },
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
  it('every field is checked again when it is read: what does not fit is as if it was never typed', () => {
    const empty = {
      pincode: '',
      vehicleType: null,
      pick: null,
      concern: '',
      date: '',
      slot: 'morning',
      pickup: false,
    };
    const put = (values: unknown) => {
      data.set(CHOOSE_DRAFT_KEY, JSON.stringify({ owner: 'u1', at: Date.now(), values }));
      return readChooseDraft('u1');
    };
    expect(
      put({
        pincode: 492001,
        vehicleType: 4,
        pick: 'x',
        concern: {},
        date: '2026-13-40',
        slot: 1,
        pickup: 'yes',
      }),
    ).toEqual(empty);
    for (const wrong of [
      { ...DRAFT.pick, year: '2023' },
      { ...DRAFT.pick, fuel: 'steam' },
      { ...DRAFT.pick, type: 'tank' },
      { ...DRAFT.pick, custom: 1 },
      { ...DRAFT.pick, make: '' },
      { make: 'Tata', model: 'Punch' },
    ])
      expect(put({ ...DRAFT, pick: wrong }), JSON.stringify(wrong)).toEqual({ ...DRAFT, pick: null });
    expect(put({ ...DRAFT, concern: 'a'.repeat(900) })?.concern).toHaveLength(500);
  });
});

const me = (phone: string, name: string) => ({
  authUid: `uid-${name}`,
  name,
  phone,
  email: `${name}@example.com`,
  emailVerified: true,
  language: 'en',
  roles: [{ role: 'customer', shopId: null, workshopId: null }],
});

/** Security review 2026-12-25: a shared phone, one person after the other. */
describe('whose it is, through a real sign-in', () => {
  const signIn = (name: 'a' | 'b') =>
    adoptRealAccount(me(name === 'a' ? '+919812345678' : '+919800000000', name)).id;

  it('nobody signed in never writes over what an account left, also not a form that was still open', () => {
    const a = signIn('a');
    saveChooseDraft(a, DRAFT);
    saveChooseDraft(null, { ...DRAFT, concern: 'someone else is typing now' });
    expect(readChooseDraft(a)?.concern).toBe(DRAFT.concern);
  });
  it('the session ends elsewhere, the same person signs in again: it is there', () => {
    saveChooseDraft(signIn('a'), DRAFT);
    forgetAccountOnDevice(); // what `session-ended.ts` runs
    expect(sessionSnapshot()).toBeNull();
    expect(readChooseDraft(null)).toBeNull();
    expect(readChooseDraft(signIn('a'))).toEqual(DRAFT);
  });
  it('the session ends elsewhere and another person signs in: it is deleted, without the pop-up being opened', () => {
    saveChooseDraft(signIn('a'), DRAFT);
    forgetAccountOnDevice();
    signIn('b');
    expect(data.has(CHOOSE_DRAFT_KEY)).toBe(false);
  });
  it('another person signs in over the first: it is deleted', () => {
    saveChooseDraft(signIn('a'), DRAFT);
    signIn('b');
    expect(data.has(CHOOSE_DRAFT_KEY)).toBe(false);
  });
  it('typed signed out: the start of the session gives it to that person', () => {
    saveChooseDraft(null, DRAFT);
    claimCheckoutDraft('a');
    expect(readChooseDraft(null)).toBeNull();
    expect(readChooseDraft('a')).toEqual(DRAFT);
  });
  it('signed out in another tab: this tab deletes it, also when the pop-up was never loaded here', async () => {
    let heard: (e: Partial<StorageEvent>) => void = () => undefined;
    vi.resetModules();
    vi.stubGlobal('window', {
      sessionStorage: storage,
      addEventListener: (type: string, listener: typeof heard) => {
        if (type === 'storage') heard = listener;
      },
    });
    saveChooseDraft('a', DRAFT);
    await import('../src/lib/checkout-draft'); // on every page, with the session
    heard({ key: SESSION, newValue: '[]' });
    expect(data.has(CHOOSE_DRAFT_KEY)).toBe(true);
    heard({ key: 'mechdost-signed-out', newValue: '1' });
    expect(data.has(CHOOSE_DRAFT_KEY)).toBe(false);
  });
});

describe('the keys written inline on every page', () => {
  it('are this one', async () => {
    const { readFileSync } = await import('node:fs');
    for (const file of ['auth/account-switch.ts', 'auth/sign-out.ts', 'checkout-draft.ts'])
      expect(readFileSync(new URL(`../src/lib/${file}`, import.meta.url), 'utf8')).toContain(
        `'${CHOOSE_DRAFT_KEY}'`,
      );
  });
});
