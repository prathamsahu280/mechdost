/**
 * Sign-in steps that could leave a person with nothing to press (2026-12-22), driven for real in the real-sign-in build:
 * a staff SMS code the API refuses must leave "Resend code" open, and a password reset whose sign-in cannot finish must
 * go back to "Sign in" with the number filled in. SMS, Firebase, the bot check and the API are mocked in the browser.
 * Run: see `playwright.sign-in.config.ts`.
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';
import { AUDIT_API_ORIGIN, fakeIdToken } from './state-audit/api-mode/session.ts';

const PHONE = '9876500000';
const UID = 'audit-person';
const PASSWORD = 'Raipur@2026';
const NEW_PASSWORD = 'Naya-Raipur-7421';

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

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

const me = (role: string, over: Record<string, unknown> = {}) => ({
  name: 'Audit Person',
  phone: `+91${PHONE}`,
  email: 'audit@example.com',
  emailVerified: true,
  language: 'en',
  version: 1,
  roles: [{ role, shopId: null, workshopId: null }],
  ...over,
});

interface Answer {
  status?: number;
  json: unknown;
}
const signedIn = (profile: ReturnType<typeof me>): Answer => ({
  json: { status: 'signed_in', customToken: 'audit-custom-token', me: profile },
});
const refused = (code: string, status = 400): Answer => ({
  status,
  json: { error: { code, message: code } },
});

/** The whole outside world. `password` answers `POST /v1/auth/password` in order; `sent` counts the SMS sends. */
async function world(page: Page, password: Answer[]) {
  const seen = { sms: 0, passwordCalls: 0 };
  const now = Date.now();
  const tokens = () => ({
    idToken: fakeIdToken(UID, now),
    refreshToken: 'audit-refresh',
    expiresIn: '3600',
    localId: UID,
  });
  await page.addInitScript(
    (consent: string) => {
      window.localStorage.setItem('mechdost-consent', consent);
    },
    JSON.stringify({ analytics: false, version: CONSENT_NOTICE_VERSION, at: '2026-11-01T00:00:00.000Z' }),
  );
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
  await page.route(/challenges\.cloudflare\.com/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: TURNSTILE }),
  );
  await page.route(/google\.com\/recaptcha\/api\.js/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: RECAPTCHA }),
  );
  await page.route(/securetoken\.googleapis\.com/, (route) =>
    route.fulfill({
      json: {
        access_token: tokens().idToken,
        id_token: tokens().idToken,
        refresh_token: 'r',
        expires_in: '3600',
      },
    }),
  );
  await page.route(/identitytoolkit\.googleapis\.com/, (route) => {
    const url = route.request().url();
    if (url.includes('recaptchaParams')) return route.fulfill({ json: { recaptchaSiteKey: 'audit-v2-key' } });
    if (url.includes('accounts:sendVerificationCode')) {
      seen.sms += 1;
      return route.fulfill({ json: { sessionInfo: 'audit-sms' } });
    }
    if (url.includes('accounts:signInWithPhoneNumber'))
      return route.fulfill({ json: { ...tokens(), phoneNumber: `+91${PHONE}`, isNewUser: false } });
    if (url.includes('accounts:lookup'))
      return route.fulfill({
        json: {
          users: [
            {
              localId: UID,
              phoneNumber: `+91${PHONE}`,
              email: 'audit@example.com',
              providerUserInfo: [
                { providerId: 'password', email: 'audit@example.com', rawId: 'audit@example.com' },
                { providerId: 'phone', phoneNumber: `+91${PHONE}`, rawId: `+91${PHONE}` },
              ],
              createdAt: String(now),
              lastLoginAt: String(now),
            },
          ],
        },
      });
    return route.fulfill({ json: tokens() });
  });
  await page.route(`${AUDIT_API_ORIGIN}/**`, (route: Route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new URL(route.request().url()).pathname;
    if (path === '/v1/auth/password') {
      const answer = password[seen.passwordCalls] ?? refused('UNAVAILABLE', 503);
      seen.passwordCalls += 1;
      return route.fulfill({ status: answer.status ?? 200, headers: cors, json: answer.json });
    }
    if (path === '/v1/me') return route.fulfill({ headers: cors, json: me('customer') });
    return route.fulfill({ status: 404, headers: cors, json: { error: { code: 'NOT_MOCKED' } } });
  });
  return seen;
}

async function passwordStep(page: Page, locale: 'en' | 'hi') {
  await page.goto(locale === 'hi' ? '/hi/login' : '/login');
  await page.locator('#login-identifier').fill(PHONE);
  await page.locator('#login-password').fill(PASSWORD);
  await page.locator('#login-password').press('Enter');
}

const staffCode: Answer = {
  json: { status: 'staff_code', phone: `+91${PHONE}`, staffChallenge: 'audit-challenge' },
};

for (const c of [
  {
    name: 'a code for another account',
    locale: 'en' as const,
    refusals: [refused('STAFF_CODE_MISMATCH')],
    says: 'This code was for a different account. Use the latest code sent to your phone.',
    resend: 'Resend code',
  },
  {
    // The signed challenge is refused, then the bot check is too.
    name: 'a refused bot check, in Hindi',
    locale: 'hi' as const,
    refusals: [refused('TURNSTILE_FAILED'), refused('TURNSTILE_FAILED')],
    says: 'हम पुष्टि नहीं कर सके कि आप रोबोट नहीं हैं। नया कोड पाने के लिए “कोड फिर से भेजें” दबाएं।',
    resend: 'कोड फिर से भेजें',
  },
])
  test(`staff code accepted but refused (${c.name}): "Resend code" is open at once and works`, async ({
    page,
  }) => {
    const seen = await world(page, [staffCode, ...c.refusals, signedIn(me('super_admin'))]);
    await passwordStep(page, c.locale);
    await expect.poll(() => seen.sms).toBe(1);
    await page.locator('#login-otp').fill('123456'); // six digits send themselves
    await expect(page.getByText(c.says)).toBeVisible();
    const resend = page.getByRole('button', { name: c.resend });
    await expect(resend).toBeEnabled();
    await resend.click();
    await expect.poll(() => seen.sms).toBe(2);
    await page.locator('#login-otp').fill('654321');
    await expect(page).not.toHaveURL(/\/login/);
  });

test('a password reset whose sign-in cannot finish goes back to "Sign in", number filled in, and that works', async ({
  page,
}) => {
  // The first answer's profile has no mobile number, so this browser cannot adopt the sign-in.
  const seen = await world(page, [signedIn(me('customer', { phone: null })), signedIn(me('customer'))]);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByRole('button', { name: /Send a code to my phone/ }).click();
  await page.locator('#login-phone').fill(PHONE);
  await page.locator('#login-phone').press('Enter');
  await expect.poll(() => seen.sms).toBe(1);
  await page.locator('#login-otp').fill('123456');
  await page.locator('#login-new-password').fill(NEW_PASSWORD);
  await page.locator('#login-confirm-password').fill(NEW_PASSWORD);
  await page.locator('#login-confirm-password').press('Enter');
  await expect(page.locator('#login-identifier')).toHaveValue(PHONE);
  await expect(page.getByText("Sign-in isn't working right now.", { exact: false })).toBeVisible();
  await page.locator('#login-password').fill(NEW_PASSWORD);
  await page.locator('#login-password').press('Enter');
  await expect(page).not.toHaveURL(/\/login/);
});
