/**
 * Staff sign-in speed (2026-11-25): the invisible reCAPTCHA verifier for the phone code is made and rendered while
 * the person types the password, so the send after the password step reuses it. Timing note: with the warm verifier
 * `sendPhoneCode` makes no verifier of its own (0 constructions, 0 renders) before asking Firebase to send; and no
 * SMS is requested by warming.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({
  made: 0,
  rendered: 0,
  cleared: 0,
  sends: 0,
  renderFails: false,
  enterprise: 0,
  enterpriseFails: false,
  /** When set, each send waits for it (overlapping-send test); `log` records when sends start and end. */
  gate: null as Promise<void> | null,
  log: [] as string[],
}));

vi.mock('@firebase/app', () => ({ getApps: () => [{}], initializeApp: () => ({}) }));
vi.mock('@firebase/auth', () => {
  class RecaptchaVerifier {
    constructor() {
      calls.made += 1;
    }
    render() {
      calls.rendered += 1;
      return calls.renderFails ? Promise.reject(new Error('offline')) : Promise.resolve(1);
    }
    clear() {
      calls.cleared += 1;
    }
  }
  return {
    RecaptchaVerifier,
    initializeAuth: () => ({ languageCode: null }),
    // reCAPTCHA Enterprise warm-up (2026-12-02): fetches the project's config and starts Google's script; sends nothing.
    initializeRecaptchaConfig: () => {
      calls.enterprise += 1;
      return calls.enterpriseFails ? Promise.reject(new Error('offline')) : Promise.resolve();
    },
    browserLocalPersistence: {},
    browserSessionPersistence: {},
    indexedDBLocalPersistence: class {},
    connectAuthEmulator: () => undefined,
    signInWithPhoneNumber: async () => {
      calls.sends += 1;
      const n = calls.sends;
      calls.log.push(`start ${String(n)}`);
      if (calls.gate) await calls.gate;
      calls.log.push(`end ${String(n)}`);
      return { confirm: () => Promise.resolve({ user: { providerData: [] } }) };
    },
    // The rest of the module's imports are unused here.
    applyActionCode: 0,
    checkActionCode: 0,
    confirmPasswordReset: 0,
    EmailAuthProvider: {},
    linkWithCredential: 0,
    onAuthStateChanged: 0,
    reauthenticateWithCredential: 0,
    signInWithCustomToken: 0,
    signOut: 0,
    updatePassword: 0,
    verifyPasswordResetCode: 0,
  };
});

interface FakeNode {
  isConnected: boolean;
  children: FakeNode[];
  replaceChildren: () => void;
  appendChild: (n: FakeNode) => void;
}
const node = (): FakeNode => {
  const n: FakeNode = {
    isConnected: true,
    children: [],
    replaceChildren: () => {
      for (const c of n.children) c.isConnected = false;
      n.children = [];
    },
    appendChild: (c) => n.children.push(c),
  };
  return n;
};

let container: FakeNode;

beforeEach(() => {
  vi.resetModules();
  calls.made = calls.rendered = calls.cleared = calls.sends = calls.enterprise = 0;
  calls.renderFails = false;
  calls.enterpriseFails = false;
  calls.gate = null;
  calls.log = [];
  container = node();
  vi.stubGlobal('document', { getElementById: () => container, createElement: () => node() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('warm reCAPTCHA verifier', () => {
  it('is made and rendered before the send, and the send reuses it without sending anything early', async () => {
    const c = await import('../src/lib/auth/firebase-client');
    c.warmRecaptcha('en', 'login-recaptcha');
    expect(calls).toMatchObject({ made: 1, rendered: 1, sends: 0 }); // warming sends no SMS
    c.warmRecaptcha('en', 'login-recaptcha'); // typing more does not make another
    expect(calls.made).toBe(1);

    const sent = await c.sendPhoneCode('+919000000005', 'en', 'login-recaptcha');
    expect(sent.ok).toBe(true);
    expect(calls).toMatchObject({ made: 1, rendered: 1, sends: 1 }); // reused, not rebuilt

    c.warmRecaptcha('en', 'login-recaptcha'); // a verifier is in use for the send: nothing replaces it
    expect(calls.made).toBe(1);
  });

  it('without warming, the send makes its own (the previous behaviour)', async () => {
    const c = await import('../src/lib/auth/firebase-client');
    await c.sendPhoneCode('+919000000005', 'en', 'login-recaptcha');
    expect(calls).toMatchObject({ made: 1, sends: 1 });
  });

  it('a warm verifier whose host left the page is replaced, and a failed render is dropped silently', async () => {
    const c = await import('../src/lib/auth/firebase-client');
    c.warmRecaptcha('en', 'login-recaptcha');
    container.replaceChildren(); // the host is gone
    await c.sendPhoneCode('+919000000005', 'en', 'login-recaptcha');
    expect(calls.made).toBe(2);

    vi.resetModules();
    calls.made = 0;
    calls.renderFails = true;
    const d = await import('../src/lib/auth/firebase-client');
    d.warmRecaptcha('en', 'login-recaptcha');
    await Promise.resolve();
    await Promise.resolve();
    await d.sendPhoneCode('+919000000005', 'en', 'login-recaptcha');
    expect(calls.made).toBe(2); // the failed warm one was dropped; the send built its own
  });

  it('starts reCAPTCHA Enterprise once per page while they type (Firebase uses it, not v2, when enforced)', async () => {
    const c = await import('../src/lib/auth/firebase-client');
    expect(c.captchaWarmState()).toBe('cold');
    c.warmRecaptcha('en', 'login-recaptcha');
    expect(c.captchaWarmState()).toBe('pending');
    c.warmRecaptcha('en', 'login-recaptcha');
    await Promise.resolve();
    expect(calls.enterprise).toBe(1); // once per page, however often the form is touched
    expect(c.captchaWarmState()).toBe('ready');
    expect(calls.sends).toBe(0); // warming sends no SMS
    await c.sendPhoneCode('+919000000005', 'en', 'login-recaptcha');
    expect(calls.enterprise).toBe(1); // the send reuses it
  });

  it('a failed Enterprise warm-up is dropped: the send still goes (Firebase then loads it itself)', async () => {
    calls.enterpriseFails = true;
    const c = await import('../src/lib/auth/firebase-client');
    c.warmRecaptcha('en', 'login-recaptcha');
    await Promise.resolve();
    await Promise.resolve();
    expect(c.captchaWarmState()).toBe('failed');
    const sent = await c.sendPhoneCode('+919000000005', 'en', 'login-recaptcha');
    expect(sent.ok).toBe(true);
  });

  it('a second send waits for the one still running (they share the verifier and the confirmation)', async () => {
    let open!: () => void;
    calls.gate = new Promise<void>((r) => {
      open = r;
    });
    const c = await import('../src/lib/auth/firebase-client');
    const first = c.sendPhoneCode('+919000000005', 'en', 'login-recaptcha');
    const second = c.sendPhoneCode('+919000000005', 'en', 'login-recaptcha');
    await new Promise((r) => setTimeout(r, 10));
    expect(calls.log).toEqual(['start 1']); // the second has not started
    open();
    await expect(first).resolves.toEqual({ ok: true });
    await expect(second).resolves.toEqual({ ok: true });
    expect(calls.log).toEqual(['start 1', 'end 1', 'start 2', 'end 2']);
  });
});
