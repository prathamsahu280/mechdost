/**
 * Sign-in steps that could leave a person with nothing to press (2026-12-22), driven for real in the real-sign-in build:
 * a staff SMS code the API refuses must leave "Resend code" open, and a password reset whose sign-in cannot finish must
 * go back to "Sign in" with the number filled in. SMS, Firebase, the bot check and the API are mocked in the browser.
 * Run: see `playwright.sign-in.config.ts`.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  failNextSend,
  PASSWORD,
  profile,
  realSignInWorld,
  refused,
  signedIn,
  watchSignInErrors,
  type Answer,
  type Person,
} from './helpers/real-sign-in.ts';

const PHONE = '9876500000';
const NEW_PASSWORD = 'Naya-Raipur-7421';
const PERSON: Person = {
  uid: 'audit-person',
  phone: PHONE,
  name: 'Audit Person',
  email: 'audit@example.com',
  hasPassword: true,
};
const me = (role: string, over: Record<string, unknown> = {}) => profile(PERSON, role, over);

/** `password` answers `POST /v1/auth/password` in order; `sms` counts the sends. */
const world = (page: Page, password: Answer[]) =>
  realSignInWorld(page, PERSON, (_method, path, _body, w) =>
    path === '/auth/password' ? (password[w.passwordCalls - 1] ?? refused('UNAVAILABLE', 503)) : undefined,
  );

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

test('staff: the first SMS send fails, the site sends it again behind the open code step, no error is ever shown', async ({
  page,
}) => {
  const errors = await watchSignInErrors(page);
  const seen = await world(page, [staffCode, signedIn(me('super_admin'))]);
  const failed = await failNextSend(page, 500, 'Internal error encountered.');
  await passwordStep(page, 'en');
  await expect.poll(() => seen.sms).toBe(1);
  expect(failed()).toBe(1);
  expect(await errors()).toEqual([]);
  await page.locator('#login-otp').fill('123456');
  await expect(page).not.toHaveURL(/\/login/);
});

test('staff who reset by phone: the SMS code does not vouch for them, the robot check and the staff code follow', async ({
  page,
}) => {
  const seen = await world(page, [refused('TURNSTILE_FAILED'), staffCode, signedIn(me('super_admin'))]);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByRole('button', { name: /Send a code to my phone/ }).click();
  await page.locator('#login-phone').fill(PHONE);
  await page.locator('#login-phone').press('Enter');
  await expect.poll(() => seen.sms).toBe(1);
  await page.locator('#login-otp').fill('123456');
  await page.locator('#login-new-password').fill(NEW_PASSWORD);
  await page.locator('#login-new-password').press('Enter');
  await expect.poll(() => seen.sms).toBe(2); // the staff code
  await page.locator('#login-otp').fill('654321');
  await expect(page).not.toHaveURL(/\/login/);
  expect(seen.proofs).toEqual(['code', 'cloudflare', 'challenge']);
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
  await page.locator('#login-new-password').press('Enter');
  await expect(page.locator('#login-identifier')).toHaveValue(PHONE);
  await expect(page.getByText('We could not finish signing you in.', { exact: false })).toBeVisible();
  await page.locator('#login-password').fill(NEW_PASSWORD);
  await page.locator('#login-password').press('Enter');
  await expect(page).not.toHaveURL(/\/login/);
});

// 26 December 2026: two mechanics who came from our invite had no account, met the password field and asked for a new password.
test('a new person at "Forgot password" gets to sign-up, number filled in, without a code being sent', async ({
  page,
}) => {
  const w = await world(page, []);
  await page.goto('/hi/login?next=%2Fhi%2Fpartners%2Fapply%2Fmechanic');
  await page.locator('#login-identifier').fill(PHONE);
  await page.getByRole('button', { name: 'पासवर्ड भूल गए?' }).click();
  await page.getByRole('button', { name: 'अकाउंट बनाएँ' }).click();
  await expect(page.locator('#login-phone')).toHaveValue(PHONE);
  expect(w.sms).toBe(0);
});
