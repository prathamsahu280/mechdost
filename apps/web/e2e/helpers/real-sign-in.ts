/**
 * Real sign-in driven in the browser with nothing real behind it: SMS, Firebase, the bot check, Google's reCAPTCHA and the
 * MechDost API are all answered by `page.route`. For the `.next-api` build made with the made-up Turnstile key
 * (`scripts/state-audit-api-build.mjs`). Used by `sign-in-dead-ends.api.ts` and `checkout-sign-in.api.ts`.
 */
import type { Page, Route } from '@playwright/test';
import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';
import { AUDIT_API_ORIGIN, fakeIdToken } from '../state-audit/api-mode/session.ts';

export const PASSWORD = 'Raipur@2026';

/** Cloudflare's widget: a token as soon as it is asked for one. */
const TURNSTILE = `(() => {
  let done = () => undefined;
  window.turnstile = {
    render: (_, o) => ((done = o.callback), 'w1'),
    execute: () => setTimeout(() => done('audit-token'), 0),
    reset: () => undefined,
    remove: () => undefined,
  };
})();`;

/** Google's invisible reCAPTCHA (phone sign-in): solved as soon as Firebase asks. */
const RECAPTCHA = `(() => {
  let solve = () => undefined;
  let answer = '';
  window.grecaptcha = {
    render: (_, o) => ((solve = o.callback), 0),
    execute: () => setTimeout(() => { answer = 'audit-captcha'; solve(answer); }, 0),
    getResponse: () => answer,
    reset: () => { answer = ''; },
  };
  const onload = new URL(document.currentScript.src).searchParams.get('onload');
  setTimeout(() => window[onload](), 0);
})();`;

/**
 * Razorpay Checkout whose window the customer closes without paying. With `window.holdPayment` set it stays open, and
 * `window.payNow()` pays.
 */
const RAZORPAY = `window.Razorpay = class {
  constructor(options) { this.options = options; }
  on() {}
  open() {
    if (!window.holdPayment) return void setTimeout(() => this.options.modal.ondismiss(), 0);
    window.payNow = () => this.options.handler({
      razorpay_payment_id: 'pay_x', razorpay_order_id: this.options.order_id, razorpay_signature: 'x',
    });
  }
};`;

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

export interface Person {
  uid: string;
  /** Ten digits. */
  phone: string;
  name: string | null;
  email: string | null;
  /** False: this phone has no account with a password yet (a sign-up). Linking email + password makes it true. */
  hasPassword: boolean;
  /** They pressed "Allow analytics" (default: "Essential only"). */
  analytics?: boolean;
}

export const profile = (p: Person, role = 'customer', over: Record<string, unknown> = {}) => ({
  name: p.name,
  phone: `+91${p.phone}`,
  email: p.email,
  emailVerified: true,
  language: 'en',
  version: 1,
  roles: [{ role, shopId: null, workshopId: null }],
  ...over,
});

export interface Answer {
  status?: number;
  json: unknown;
  /** The API did its work, the answer never reaches the browser. */
  lost?: boolean;
}
export const refused = (code: string, status = 400): Answer => ({
  status,
  json: { error: { code, message: code } },
});
export const signedIn = (me: ReturnType<typeof profile>): Answer => ({
  json: { status: 'signed_in', customToken: 'audit-custom-token', me },
});

export interface World {
  /** Who Firebase and the API answer for; change it to let someone else sign in. */
  person: Person;
  sms: number;
  passwordCalls: number;
  /** What the browser told our server about its codes (`lib/auth/code-report.ts`), in order. */
  reports: { step: string; kind: string; phone: string; code?: string; proven: boolean }[];
  /** What vouched for the person in each password call: Cloudflare's token, the SMS code's session, the staff challenge. */
  proofs: ('cloudflare' | 'code' | 'challenge' | 'none')[];
}

/** The API's rule (`phoneProof` in `apps/api/src/routes/auth.ts`): only the session an SMS code made vouches, not the one after it. */
function proofOf(authorization: string | undefined, body: unknown): World['proofs'][number] {
  const { turnstileToken, staffChallenge } = body as { turnstileToken?: string; staffChallenge?: string };
  if (turnstileToken) return 'cloudflare';
  if (staffChallenge) return 'challenge';
  const claims = authorization?.split('.')[1];
  if (!claims) return 'none';
  const { firebase } = JSON.parse(Buffer.from(claims, 'base64url').toString()) as {
    firebase?: { sign_in_provider: string };
  };
  return firebase?.sign_in_provider === 'phone' ? 'code' : 'none';
}

/** `api` answers a `/v1` call (path without `/v1`); undefined = the defaults here, else a 404. */
export async function realSignInWorld(
  page: Page,
  person: Person,
  api: (method: string, path: string, body: unknown, world: World) => Answer | undefined,
): Promise<World> {
  const world: World = { person, sms: 0, passwordCalls: 0, reports: [], proofs: [] };
  const now = Date.now();
  /** As Google's: how the present session was made. Setting a password replaces the code's session. */
  let provider: 'phone' | 'password' | 'custom' = 'custom';
  const tokens = () => ({
    idToken: fakeIdToken(world.person.uid, now, provider),
    refreshToken: 'audit-refresh',
    expiresIn: '3600',
    localId: world.person.uid,
  });
  await page.addInitScript(
    (consent: string) => {
      window.localStorage.setItem('mechdost-consent', consent);
    },
    JSON.stringify({
      analytics: person.analytics ?? false,
      version: CONSENT_NOTICE_VERSION,
      at: '2026-11-01T00:00:00.000Z',
    }),
  );
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
  await page.route(/challenges\.cloudflare\.com/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: TURNSTILE }),
  );
  await page.route(/google\.com\/recaptcha\/api\.js/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: RECAPTCHA }),
  );
  await page.route(/checkout\.razorpay\.com/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: RAZORPAY }),
  );
  await page.route(/securetoken\.googleapis\.com/, (route) => {
    const { idToken } = tokens();
    return route.fulfill({
      json: { access_token: idToken, id_token: idToken, refresh_token: 'r', expires_in: '3600' },
    });
  });
  await page.route(/identitytoolkit\.googleapis\.com/, (route) => {
    const url = route.request().url();
    const p = world.person;
    if (url.includes('recaptchaParams')) return route.fulfill({ json: { recaptchaSiteKey: 'audit-v2-key' } });
    if (url.includes('accounts:sendVerificationCode')) {
      world.sms += 1;
      return route.fulfill({ json: { sessionInfo: 'audit-sms' } });
    }
    if (url.includes('accounts:signInWithPhoneNumber')) provider = 'phone';
    else if (/accounts:(signUp|update)/.test(url)) provider = 'password';
    else if (url.includes('accounts:signInWithCustomToken')) provider = 'custom';
    if (url.includes('accounts:signInWithPhoneNumber'))
      return route.fulfill({
        json: { ...tokens(), phoneNumber: `+91${p.phone}`, isNewUser: !p.hasPassword },
      });
    if (url.includes('accounts:lookup')) {
      const provider = (providerId: string, id: string) => ({ providerId, rawId: id });
      const now = String(Date.now());
      return route.fulfill({
        json: {
          users: [
            {
              localId: p.uid,
              phoneNumber: `+91${p.phone}`,
              ...(p.email ? { email: p.email } : {}),
              providerUserInfo: [
                ...(p.hasPassword && p.email ? [{ ...provider('password', p.email), email: p.email }] : []),
                { ...provider('phone', `+91${p.phone}`), phoneNumber: `+91${p.phone}` },
              ],
              createdAt: now,
              lastLoginAt: now,
            },
          ],
        },
      });
    }
    // Email + password linked to the phone account (sign-up, last step).
    if (url.includes('accounts:signUp')) {
      const body = route.request().postDataJSON() as { email?: string };
      world.person = { ...p, email: body.email ?? p.email, hasPassword: true };
    }
    return route.fulfill({ json: tokens() });
  });
  await page.route(`${AUDIT_API_ORIGIN}/**`, (route: Route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new URL(req.url()).pathname.replace(/^\/v1/, '');
    const body: unknown = req.postData() ? (JSON.parse(req.postData() ?? 'null') as unknown) : null;
    if (path === '/auth/code-attempts') {
      const proven = proofOf(req.headers().authorization, {}) === 'code';
      world.reports.push({ ...(body as World['reports'][number]), proven });
      return route.fulfill({ status: 204, headers: cors });
    }
    let refusedAsRobot = false;
    if (path === '/auth/password') {
      world.passwordCalls += 1;
      world.proofs.push(proofOf(req.headers().authorization, body));
      refusedAsRobot = world.proofs.at(-1) === 'none';
    }
    const answer = refusedAsRobot
      ? refused('TURNSTILE_FAILED')
      : (api(req.method(), path, body, world) ?? defaultAnswer(req.method(), path, body, world));
    if (answer.lost) return route.abort();
    return route.fulfill({ status: answer.status ?? 200, headers: cors, json: answer.json });
  });
  return world;
}

function defaultAnswer(method: string, path: string, body: unknown, world: World): Answer {
  if (path === '/auth/password') return signedIn(profile(world.person));
  if (path === '/auth/verification-email') return { status: 202, json: {} };
  if (path === '/events') return { status: 202, json: { accepted: 0 } };
  if (path === '/me') {
    if (method === 'PATCH') world.person = { ...world.person, name: (body as { name: string }).name };
    return { json: profile(world.person) };
  }
  return refused('NOT_MOCKED', 404);
}

/** Google answers the next SMS send with `message` (its own words) instead of sending; returns how many it refused. */
export async function failNextSend(page: Page, status: number, message: string): Promise<() => number> {
  let refusedSends = 0;
  await page.route(
    /accounts:sendVerificationCode/,
    (route) => {
      refusedSends += 1;
      return route.fulfill({ status, json: { error: { code: status, message } } });
    },
    { times: 1 },
  );
  return () => refusedSends;
}

/** Notes every error text the sign-in screen shows, however briefly. Call before the page opens. */
export async function watchSignInErrors(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const shown: string[] = [];
    Object.assign(window, { shownErrors: shown });
    new MutationObserver(() => {
      for (const el of document.querySelectorAll('#login-form-error, #login-otp-error')) {
        const text = el.textContent;
        if (text && shown.at(-1) !== text) shown.push(text);
      }
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  return () => page.evaluate(() => (window as unknown as { shownErrors: string[] }).shownErrors);
}
