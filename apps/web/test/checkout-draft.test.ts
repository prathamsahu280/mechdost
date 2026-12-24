/**
 * What a customer typed into the checkout survives the sign-in round trip (spec 03 "Sign in before the form", founder
 * 2026-12-23), and only for them: another account never sees it, nothing about consent or payment is kept, and it is
 * gone once the order is placed or the person signs out.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHECKOUT_DRAFT_KEY,
  CHECKOUT_DRAFT_MS,
  checkoutDraftWaits,
  claimCheckoutDraft,
  clearCheckoutDraft,
  readCheckoutDraft,
  saveCheckoutDraft,
} from '../src/lib/checkout-draft';
import { adoptRealAccount, SESSION, sessionSnapshot } from '../src/demo/session';
import { forgetAccountOnDevice, signOutEverywhere } from '../src/lib/auth/sign-out';
import { noteAccount } from '../src/lib/auth/account-switch';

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
const form = (over: Record<string, string> = {}) => {
  const f = new FormData();
  const values = {
    name: 'Asha Verma',
    phone: '9812345678',
    house: 'C-605',
    street: 'Sarona',
    landmark: 'Near the temple',
    pincode: '493221',
    gstin: '',
    businessName: '',
    payment: 'online',
    consent: 'on',
    ...over,
  };
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
const me = (phone: string, name: string) => ({
  authUid: `uid-${name}`,
  name,
  phone,
  email: `${name}@example.com`,
  emailVerified: true,
  language: 'en',
  roles: [{ role: 'customer', shopId: null, workshopId: null }],
});

beforeEach(() => {
  data.clear();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('location', { pathname: '/checkout', reload: () => undefined });
  vi.stubGlobal('window', {
    localStorage: storage,
    sessionStorage: storage,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    location: { replace: () => undefined },
  });
});
afterEach(async () => {
  vi.useRealTimers();
  // The reload an account switch schedules runs while the browser stubs still stand.
  for (let i = 0; i < 6; i += 1) await new Promise((done) => setTimeout(done, 0));
  vi.unstubAllGlobals();
});

describe('what is kept', () => {
  it('the contact, the address and the business details, for the same account', () => {
    saveCheckoutDraft('a', form({ gstin: '22ABVCS4888H1ZL', businessName: 'Verma Motors' }));
    expect(readCheckoutDraft('a')).toEqual({
      name: 'Asha Verma',
      phone: '9812345678',
      house: 'C-605',
      street: 'Sarona',
      landmark: 'Near the temple',
      pincode: '493221',
      gstin: '22ABVCS4888H1ZL',
      businessName: 'Verma Motors',
    });
  });

  it('never the way to pay or the consent', () => {
    saveCheckoutDraft('a', form());
    expect(data.get(CHECKOUT_DRAFT_KEY)).not.toMatch(/payment|online|consent/);
  });

  it('half a PIN code is not brought back: the cart could not be priced with it', () => {
    saveCheckoutDraft('a', form({ pincode: '4932' }));
    expect(readCheckoutDraft('a')?.pincode).toBe('');
  });

  it('nothing for an untouched form, for a broken entry, or after half an hour', () => {
    const empty = { name: '', phone: '', house: '', street: '', landmark: '', pincode: '492001' };
    saveCheckoutDraft('a', form(empty));
    expect(readCheckoutDraft('a')).toBeNull();
    const now = String(Date.now());
    for (const broken of [
      '',
      'null',
      '[]',
      'x',
      '{"owner":"a"}',
      `{"owner":"a","at":${now},"values":7}`,
      `{"owner":"a","at":${now},"values":null}`,
      `{"owner":"a","at":${now},"values":{"name":{}}}`,
    ]) {
      data.set(CHECKOUT_DRAFT_KEY, broken);
      expect(readCheckoutDraft('a'), broken).toBeNull();
    }
    vi.useFakeTimers();
    saveCheckoutDraft('a', form());
    vi.advanceTimersByTime(CHECKOUT_DRAFT_MS + 1);
    expect(readCheckoutDraft('a')).toBeNull();
  });

  it('half an hour later it is deleted by whoever looks: the form, the sign-in step or a new session', () => {
    vi.useFakeTimers();
    for (const look of [
      () => readCheckoutDraft('a'),
      () => readCheckoutDraft('b'),
      () => checkoutDraftWaits(),
      () => {
        claimCheckoutDraft('a');
      },
    ]) {
      saveCheckoutDraft('a', form());
      vi.advanceTimersByTime(CHECKOUT_DRAFT_MS + 1);
      look();
      expect(data.has(CHECKOUT_DRAFT_KEY)).toBe(false);
    }
  });

  it('a browser that blocks storage only loses the draft', () => {
    vi.stubGlobal('window', {
      get sessionStorage(): Storage {
        throw new Error('blocked');
      },
    });
    expect(() => {
      saveCheckoutDraft('a', form());
      claimCheckoutDraft('a');
      clearCheckoutDraft();
    }).not.toThrow();
    expect(readCheckoutDraft('a')).toBeNull();
  });
});

describe('whose it is', () => {
  it('typed by A: B and a signed-out visitor get nothing', () => {
    saveCheckoutDraft('a', form());
    expect(readCheckoutDraft('b')).toBeNull();
    expect(readCheckoutDraft(null)).toBeNull();
    expect(readCheckoutDraft('a')).not.toBeNull();
  });

  it('typed before signing in: it belongs to whoever signs in next, and from then on only to them', () => {
    saveCheckoutDraft(null, form());
    claimCheckoutDraft('a');
    expect(readCheckoutDraft('a')?.name).toBe('Asha Verma');
    expect(readCheckoutDraft(null)).toBeNull();
    claimCheckoutDraft('b');
    expect(data.has(CHECKOUT_DRAFT_KEY)).toBe(false);
  });
});

describe('through a real sign-in', () => {
  const signInA = () => adoptRealAccount(me('+919812345678', 'a')).id;

  it('the session ends elsewhere while A types, A signs in again: it is there', () => {
    const a = signInA();
    saveCheckoutDraft(a, form());
    forgetAccountOnDevice(); // what `session-ended.ts` runs
    expect(sessionSnapshot()).toBeNull();
    expect(readCheckoutDraft(signInA())?.street).toBe('Sarona');
  });

  it('the session ends elsewhere while A types, B signs in: it is deleted, not only hidden', () => {
    saveCheckoutDraft(signInA(), form());
    forgetAccountOnDevice();
    adoptRealAccount(me('+919800000000', 'b'));
    expect(data.has(CHECKOUT_DRAFT_KEY)).toBe(false);
  });

  it('B signs in over A: it is deleted', () => {
    saveCheckoutDraft(signInA(), form());
    adoptRealAccount(me('+919800000000', 'b'));
    expect(data.has(CHECKOUT_DRAFT_KEY)).toBe(false);
  });

  it('A signs out: it is deleted', async () => {
    const html = { lang: 'en', setAttribute: () => undefined, removeAttribute: () => undefined };
    vi.stubGlobal('document', { documentElement: html });
    saveCheckoutDraft(signInA(), form());
    await signOutEverywhere();
    expect(data.has(CHECKOUT_DRAFT_KEY)).toBe(false);
  });

  it('B signs in from another tab: this tab deletes it as soon as it hears of B', () => {
    vi.stubGlobal('document', {
      documentElement: { lang: 'en', setAttribute: () => undefined, removeAttribute: () => undefined },
      addEventListener: () => undefined,
      activeElement: null,
      hidden: false,
    });
    vi.stubGlobal('sessionStorage', storage);
    noteAccount('account-a', false);
    saveCheckoutDraft('account-a', form());
    noteAccount(null, false); // an ended session alone keeps it for A
    expect(data.has(CHECKOUT_DRAFT_KEY)).toBe(true);
    noteAccount('account-b', false);
    expect(data.has(CHECKOUT_DRAFT_KEY)).toBe(false);
  });
});

/** Both tabs share `localStorage`; the word for "a person signed out" is written by the sign-out only (2026-12-24, F4). */
describe('A signs out in another tab', () => {
  const SIGNED_OUT = 'mechdost-signed-out';

  it('this tab deletes it; an ended session the other tab only noticed first does not', async () => {
    let heard: (e: Partial<StorageEvent>) => void = () => undefined;
    vi.resetModules();
    vi.stubGlobal('window', {
      sessionStorage: storage,
      addEventListener: (type: string, listener: typeof heard) => {
        if (type === 'storage') heard = listener;
      },
    });
    const draft = await import('../src/lib/checkout-draft');
    draft.saveCheckoutDraft('a', form());
    heard({ key: 'mechdost-cart', newValue: '[]' });
    heard({ key: SESSION, newValue: '[]' }); // what an ended session and a sign-out both write
    heard({ key: SIGNED_OUT, newValue: null });
    expect(data.has(CHECKOUT_DRAFT_KEY)).toBe(true);
    heard({ key: SIGNED_OUT, newValue: '1' });
    expect(data.has(CHECKOUT_DRAFT_KEY)).toBe(false);
  });

  it('only the person’s own sign-out says so, and nothing of it stays in the browser', async () => {
    const written: string[] = [];
    vi.stubGlobal('window', {
      sessionStorage: storage,
      addEventListener: () => undefined,
      location: { replace: () => undefined },
      localStorage: {
        ...storage,
        setItem: (k: string, v: string) => {
          written.push(k);
          storage.setItem(k, v);
        },
      },
    });
    const html = { lang: 'en', setAttribute: () => undefined, removeAttribute: () => undefined };
    vi.stubGlobal('document', { documentElement: html });
    forgetAccountOnDevice(); // what `session-ended.ts` runs
    expect(written).not.toContain(SIGNED_OUT);
    await signOutEverywhere();
    // Before the session is emptied: another tab never promises what it is about to delete.
    const said = written.indexOf(SIGNED_OUT);
    expect(said).toBeGreaterThanOrEqual(0);
    expect(written.lastIndexOf(SESSION)).toBeGreaterThan(said);
    expect(data.has(SIGNED_OUT)).toBe(false);
  });
});
