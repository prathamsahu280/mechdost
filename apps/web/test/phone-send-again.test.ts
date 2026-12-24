/**
 * A failed SMS send is tried once more by the site itself (founder 2026-12-25: "when i pressed resend then it worked"). The
 * real client runs; only Firebase's SDK, the page and the network are stand-ins.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({
  /** What each send does, in order: a failure's code, `never` for no answer; past the end it works. */
  answers: [] as (string | null)[],
  /** The verifier each send used, and whether its host was still empty when it was made. */
  sends: [] as number[],
  numbers: [] as string[],
  made: 0,
  hosts: [] as unknown[],
  rendering: Promise.resolve(0),
}));
vi.mock('@firebase/app', () => ({ getApps: () => [{}], initializeApp: () => ({}) }));
vi.mock('@firebase/auth', () => ({
  initializeAuth: () => ({ currentUser: null, authStateReady: () => Promise.resolve() }),
  initializeRecaptchaConfig: () => Promise.resolve(),
  indexedDBLocalPersistence: Object,
  browserLocalPersistence: {},
  browserSessionPersistence: {},
  // As the SDK's own class (1.13.13): once cleared, every method throws `auth/internal-error`, `clear` itself too.
  RecaptchaVerifier: class {
    readonly n: number;
    #destroyed = false;
    constructor(_auth: unknown, host: unknown) {
      sdk.made += 1;
      this.n = sdk.made;
      sdk.hosts.push(host);
    }
    #alive() {
      if (this.#destroyed) throw Object.assign(new Error('destroyed'), { code: 'auth/internal-error' });
    }
    render() {
      return sdk.rendering;
    }
    clear() {
      this.#alive();
      this.#destroyed = true;
    }
    _reset() {
      this.#alive();
    }
  },
  signInWithPhoneNumber: async (_auth: unknown, phone: string, verifier: { n: number; _reset(): void }) => {
    sdk.sends.push(verifier.n);
    sdk.numbers.push(phone);
    const answer = sdk.answers.shift() ?? null;
    const confirm = () =>
      Promise.resolve({ user: { providerData: [], getIdToken: () => Promise.resolve('t') } });
    try {
      if (answer === 'never') await new Promise(() => undefined);
      if (answer !== null) throw Object.assign(new Error(answer), { code: answer });
      return await Promise.resolve({ confirm });
    } finally {
      verifier._reset();
    }
  },
}));
const authFailed = vi.fn();
vi.mock('../src/lib/auth/auth-failure', async (original) => ({ ...(await original<object>()), authFailed }));
const track = vi.fn();
vi.mock('../src/lib/analytics', () => ({ track }));

const PHONE = '+919876500000';
const PAUSE_MS = 700;
let reports: string[] = [];
let container: object | null = null;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  Object.assign(sdk, {
    answers: [],
    sends: [],
    numbers: [],
    made: 0,
    hosts: [],
    rendering: Promise.resolve(0),
  });
  authFailed.mockReset();
  track.mockReset();
  reports = [];
  container = { replaceChildren: () => undefined, appendChild: () => undefined };
  vi.stubGlobal('document', {
    getElementById: () => container,
    createElement: () => ({ isConnected: true }),
  });
  vi.stubGlobal('window', { location: { pathname: '/login' }, addEventListener: () => undefined });
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
    const { step, code } = JSON.parse(init.body as string) as { step: string; code?: string };
    reports.push(code ? `${step} ${code}` : step);
    return Promise.resolve(new Response(null, { status: 204 }));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const client = () => import('../src/lib/auth/firebase-client');
/** True once the send has answered. */
function watch(send: Promise<unknown>) {
  const state = { answered: false };
  void send.then(() => {
    state.answered = true;
  });
  return state;
}

describe('a send that fails for no fault of the person', () => {
  it('goes out again after a short pause, with a new check on a fresh host; the screen hears one answer', async () => {
    sdk.answers = ['auth/internal-error'];
    const c = await client();
    c.warmRecaptcha('en', 'login-recaptcha');
    const send = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    const heard = watch(send);
    await vi.advanceTimersByTimeAsync(PAUSE_MS - 50);
    expect(sdk.sends).toEqual([1]); // the check warmed while they typed
    expect(heard.answered).toBe(false); // nothing to show between the two tries
    await vi.advanceTimersByTimeAsync(100);
    expect(await send).toEqual({ ok: true });
    expect(sdk.sends).toEqual([1, 2]);
    expect(sdk.hosts[1]).not.toBe(sdk.hosts[0]);
  });

  it('counts as one request of the person, and as no failure when the second try worked', async () => {
    sdk.answers = ['auth/network-request-failed'];
    const c = await client();
    const send = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'staff');
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    await send;
    expect(reports).toEqual(['requested', 'sent']);
    expect(authFailed).not.toHaveBeenCalled();
    expect(track).toHaveBeenCalledExactlyOnceWith('auth_code_retry', {
      code: 'auth/network-request-failed',
      path: '/login',
    });
  });

  it('fails once, with the second reason, when both tries fail', async () => {
    sdk.answers = ['auth/internal-error', 'auth/too-many-requests'];
    const c = await client();
    const send = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'reset');
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    expect(await send).toEqual({ ok: false, reason: 'rate' });
    expect(reports).toEqual(['requested', 'send_failed auth/too-many-requests']);
    expect(authFailed).toHaveBeenCalledExactlyOnceWith('send', 'auth/too-many-requests');
  });

  it('"Send again" pressed during the pause waits for the second try', async () => {
    sdk.answers = ['auth/internal-error'];
    const c = await client();
    const first = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    await vi.advanceTimersByTimeAsync(PAUSE_MS / 2);
    const second = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    await vi.advanceTimersByTimeAsync(PAUSE_MS / 4);
    expect(sdk.sends).toHaveLength(1);
    expect(reports).toEqual(['requested']);
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    expect(await first).toEqual({ ok: true });
    expect(await second).toEqual({ ok: true });
    expect(reports).toEqual(['requested', 'sent', 'requested', 'sent']);
  });

  it('sends nothing more when the person has left the page meanwhile, and the next send works', async () => {
    sdk.answers = ['auth/internal-error'];
    const c = await client();
    const send = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    await vi.advanceTimersByTimeAsync(PAUSE_MS / 2);
    const page = container;
    container = null;
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    expect((await send).ok).toBe(false); // an answer, never a rejection
    expect(sdk.sends).toHaveLength(1);
    expect(reports).toEqual(['requested', 'send_failed auth/internal-error']);
    container = page; // back on the page, in the same tab
    expect(await c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup')).toEqual({ ok: true });
  });
});

describe('a check the SDK has already destroyed', () => {
  it('a warmed check that fails to appear while its send runs does not break the sends after it', async () => {
    let fail: (e: Error) => void = () => undefined;
    sdk.rendering = new Promise<number>((_, reject) => {
      fail = reject;
    });
    sdk.answers = ['never'];
    const c = await client();
    c.warmRecaptcha('en', 'login-recaptcha');
    const first = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    await vi.advanceTimersByTimeAsync(0);
    fail(new Error('offline'));
    await vi.advanceTimersByTimeAsync(60_000); // the limit of a send
    expect((await first).ok).toBe(false);
    expect(await c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup')).toEqual({ ok: true });
  });
});

describe('a limit or a refusal', () => {
  it.each([
    ['auth/too-many-requests', 'rate', 'auth/too-many-requests'],
    ['auth/error-code:-39', 'unavailable', 'auth/error-code-39'],
  ])('%s is answered at once, and nothing is sent again', async (code, reason, kept) => {
    sdk.answers = [code];
    const c = await client();
    expect(await c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup')).toEqual({ ok: false, reason });
    await vi.advanceTimersByTimeAsync(PAUSE_MS * 2);
    expect(sdk.sends).toHaveLength(1);
    expect(reports).toEqual(['requested', `send_failed ${kept}`]);
    expect(track).not.toHaveBeenCalled();
  });
});
