/**
 * A failed SMS send is tried once more by the site itself (founder 2026-12-25: "when i pressed resend then it worked"). The
 * real client runs; only Firebase's SDK, the page and the network are stand-ins.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({
  /** What each send does, in order: a failure's code, `never` for no answer, `slow` = works once `gate` opens; then it works. */
  answers: [] as (string | null)[],
  /** The verifier each send used, and whether its host was still empty when it was made. */
  sends: [] as number[],
  numbers: [] as string[],
  made: 0,
  hosts: [] as unknown[],
  rendering: Promise.resolve(0),
  wrongCode: false,
  gate: Promise.resolve(),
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
      sdk.wrongCode
        ? Promise.reject(Object.assign(new Error('wrong'), { code: 'auth/invalid-verification-code' }))
        : Promise.resolve({ user: { providerData: [], getIdToken: () => Promise.resolve('t') } });
    try {
      if (answer === 'never') await new Promise(() => undefined);
      if (answer === 'slow') await sdk.gate;
      else if (answer !== null) throw Object.assign(new Error(answer), { code: answer });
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
    wrongCode: false,
    gate: Promise.resolve(),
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

  it('when both tries fail the person hears the last reason, and we keep both', async () => {
    sdk.answers = ['auth/internal-error', 'auth/too-many-requests'];
    const c = await client();
    const send = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'reset');
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    expect(await send).toEqual({ ok: false, reason: 'rate' });
    expect(reports).toEqual(['requested', 'send_failed auth/too-many-requests']); // one column, one code
    expect(authFailed).toHaveBeenCalledExactlyOnceWith(
      'send',
      'auth/too-many-requests',
      'auth/internal-error',
    );
  });

  it('a second try that runs out of the shared time tells why the first one failed', async () => {
    sdk.answers = ['auth/network-request-failed', 'never'];
    const c = await client();
    const send = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    const heard = watch(send);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(heard.answered).toBe(false);
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    expect(await send).toEqual({ ok: false, reason: 'network' }); // the connection, not "prove you are no robot"
    expect(reports).toEqual(['requested', 'send_failed auth/network-request-failed']);
  });

  it('"Resend code" pressed meanwhile is the second try: the number gets no code more than was asked for', async () => {
    sdk.answers = ['auth/internal-error'];
    const c = await client();
    const first = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'staff');
    await vi.advanceTimersByTimeAsync(PAUSE_MS / 2);
    const second = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'staff');
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    expect((await first).ok).toBe(false);
    expect(await second).toEqual({ ok: true });
    expect(sdk.sends).toHaveLength(2);
    expect(reports).toEqual(['requested', 'send_failed auth/internal-error', 'requested', 'sent']);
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

describe('which check a send uses', () => {
  it('the one warmed while they typed, but not when it is older than 90 s: its token is stale', async () => {
    const c = await client();
    c.warmRecaptcha('en', 'login-recaptcha');
    await vi.advanceTimersByTimeAsync(89_000);
    await c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    expect(sdk.sends).toEqual([1]);

    vi.resetModules();
    const d = await client();
    Object.assign(sdk, { made: 0, sends: [] });
    d.warmRecaptcha('en', 'login-recaptcha');
    await vi.advanceTimersByTimeAsync(90_000);
    await d.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    expect(sdk.sends).toEqual([2]);
  });

  it('typing on during the pause makes no check the second try could pick up', async () => {
    sdk.answers = ['auth/internal-error'];
    const c = await client();
    c.warmRecaptcha('en', 'login-recaptcha');
    const send = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    await vi.advanceTimersByTimeAsync(PAUSE_MS / 2);
    c.warmRecaptcha('en', 'login-recaptcha');
    expect(sdk.made).toBe(1);
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    await send;
    expect(sdk.sends).toEqual([1, 2]);
  });

  it('a wrong code is counted by its Firebase code', async () => {
    const c = await client();
    await c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    sdk.wrongCode = true;
    expect(await c.confirmPhoneCode('111111')).toMatchObject({ ok: false, reason: 'otp' });
    expect(authFailed).toHaveBeenCalledExactlyOnceWith('confirm', 'auth/invalid-verification-code');
  });
});

describe('the person moves on from the step the code was asked on', () => {
  const OTHER = '+919812345678';
  const leave = async () => {
    const { leaveCodeStep } = await import('../src/lib/auth/code-step');
    leaveCodeStep();
  };

  it('"Change number" while a failed resend waits: nothing more to the old number, the new one goes at once', async () => {
    sdk.answers = ['auth/internal-error'];
    const c = await client();
    const old = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    await vi.advanceTimersByTimeAsync(PAUSE_MS / 2);
    await leave();
    const next = c.sendPhoneCode(OTHER, 'en', 'login-recaptcha', 'signup');
    await vi.advanceTimersByTimeAsync(0); // no waiting
    expect(await next).toEqual({ ok: true });
    expect(await old).toEqual({ ok: false, reason: 'left' });
    await vi.advanceTimersByTimeAsync(PAUSE_MS * 2);
    expect(sdk.numbers).toEqual([PHONE, OTHER]);
    // The first try did fail, and that is told; what was given up afterwards is no failure of its own.
    expect(reports).toEqual(['requested', 'send_failed auth/internal-error', 'requested', 'sent']);
  });

  describe('a given-up send that is still under way in the SDK, whose request can go out later', () => {
    /** The first send is under way when the person leaves; `accept` lets Google take it. */
    async function givenUp() {
      let accept: () => void = () => undefined;
      sdk.gate = new Promise<void>((resolve) => {
        accept = resolve;
      });
      sdk.answers = ['slow'];
      const c = await client();
      const old = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'staff');
      await vi.advanceTimersByTimeAsync(5_000);
      await leave();
      expect(await old).toEqual({ ok: false, reason: 'left' }); // the screen is free at once
      return { c, accept };
    }

    it('the same number again waits for it: the SMS that arrives last holds the code that fits', async () => {
      const { c, accept } = await givenUp();
      const next = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'staff');
      await vi.advanceTimersByTimeAsync(2_000);
      expect(sdk.sends).toHaveLength(1);
      accept();
      await vi.advanceTimersByTimeAsync(0);
      expect(await next).toEqual({ ok: true });
      expect(sdk.sends).toHaveLength(2);
      expect(reports).toEqual(['requested', 'requested', 'sent']);
      expect(authFailed).not.toHaveBeenCalled();
      expect(await c.confirmPhoneCode('123456')).toMatchObject({ ok: true });
    });

    it('but never longer than the minute the old one had', async () => {
      const { c } = await givenUp();
      const next = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'staff');
      await vi.advanceTimersByTimeAsync(54_900);
      expect(sdk.sends).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(200);
      expect(await next).toEqual({ ok: true });
    });

    it('another number goes at once', async () => {
      const { c } = await givenUp();
      const next = c.sendPhoneCode(OTHER, 'en', 'login-recaptcha', 'staff');
      await vi.advanceTimersByTimeAsync(0);
      expect(await next).toEqual({ ok: true });
      expect(sdk.numbers).toEqual([PHONE, OTHER]);
    });

    it('also when another number was asked for in between', async () => {
      const { c, accept } = await givenUp();
      await c.sendPhoneCode(OTHER, 'en', 'login-recaptcha', 'staff');
      await leave();
      const back = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'staff');
      await vi.advanceTimersByTimeAsync(1_000);
      expect(sdk.numbers).toEqual([PHONE, OTHER]);
      accept();
      await vi.advanceTimersByTimeAsync(0);
      expect(await back).toEqual({ ok: true });
      expect(sdk.numbers).toEqual([PHONE, OTHER, PHONE]);
    });

    it('leaving again while it waits: nothing is sent', async () => {
      const { c, accept } = await givenUp();
      const next = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'staff');
      await vi.advanceTimersByTimeAsync(100);
      await leave();
      expect(await next).toEqual({ ok: false, reason: 'left' });
      accept();
      await vi.advanceTimersByTimeAsync(PAUSE_MS * 2);
      expect(sdk.sends).toHaveLength(1);
      expect(reports).toEqual(['requested']);
    });
  });

  it('a send still waiting its turn when the step is left is not made at all', async () => {
    sdk.answers = ['never'];
    const c = await client();
    void c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    const queued = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    await vi.advanceTimersByTimeAsync(0);
    await leave();
    expect(await queued).toEqual({ ok: false, reason: 'left' });
    expect(sdk.sends).toHaveLength(1);
    expect(reports).toEqual(['requested']);
  });

  it('every way off a step says so: moving between steps, and leaving either page', () => {
    const src = (file: string) =>
      readFileSync(join(__dirname, '..', 'src', 'components', ...file.split('/')), 'utf8');
    const flow = src('auth/login-flow.tsx');
    const goTo = flow.slice(flow.indexOf('function goTo('), flow.indexOf('function fail('));
    expect(goTo).toContain('leaveCodeStep();');
    for (const file of ['auth/login-flow.tsx', 'partners/partner-status.tsx'])
      expect(src(file), file).toMatch(/useEffect\(\(\) => leaveCodeStep, \[\]\)/);
  });
});

describe('a check the SDK has already destroyed', () => {
  it('a warmed check that fails to appear after a send took it over stays alive until the send is done: one SMS', async () => {
    // Google's older script is still loading while the send goes through the newer check; then it fails (review 2026-12-25).
    let fail: (e: Error) => void = () => undefined;
    sdk.rendering = new Promise<number>((_, reject) => {
      fail = reject;
    });
    let accept: () => void = () => undefined;
    sdk.gate = new Promise<void>((resolve) => {
      accept = resolve;
    });
    sdk.answers = ['slow'];
    const c = await client();
    c.warmRecaptcha('en', 'login-recaptcha');
    const send = c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    await vi.advanceTimersByTimeAsync(0);
    fail(new Error('offline'));
    await vi.advanceTimersByTimeAsync(0);
    accept();
    await vi.advanceTimersByTimeAsync(PAUSE_MS * 2);
    expect(await send).toEqual({ ok: true });
    expect(sdk.sends).toHaveLength(1);
  });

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
