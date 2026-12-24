/**
 * The end of a sign-up is never a dead end (incident 2026-12-24: a new customer pressed "Create account" three times and got
 * "Sign-in isn't working right now", then a new SMS code failed too). Google had accepted every step; this browser could not
 * save the sign-in, because its database did not answer in the 2.5 s Firebase's SDK allows. Here a second tab holds that
 * database, with the SDK our customers get. Everything else is mocked in the browser. Run: `playwright.sign-in.config.ts`.
 */
import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, realSignInWorld, refused, type Person, type World } from './helpers/real-sign-in.ts';

const PHONE = '9876500000';
const NAME = 'Naya Grahak';
const EMAIL = 'naya@example.com';
const newPerson = (): Person => ({
  uid: 'audit-new',
  phone: PHONE,
  name: null,
  email: null,
  hasPassword: false,
});
const world = (page: Page, person = newPerson()) => realSignInWorld(page, person, () => undefined);

/** Another tab of this browser keeps Firebase's database busy; the returned function lets go. */
async function holdSavedSessions(page: Page): Promise<() => Promise<void>> {
  const other = await page.context().newPage();
  await other.goto('/robots.txt');
  await other.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('firebaseLocalStorageDb', 1);
        open.onupgradeneeded = () => {
          open.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' });
        };
        open.onerror = () => {
          reject(new Error('no database'));
        };
        open.onsuccess = () => {
          const store = open.result
            .transaction('firebaseLocalStorage', 'readwrite')
            .objectStore('firebaseLocalStorage');
          const again = () => {
            store.get('x').onsuccess = again;
          };
          again();
          resolve();
        };
      }),
  );
  return () => other.close();
}

/** Google refuses the token exchange (`'error'`), or the connection drops (`'offline'`), until the returned function runs. */
async function breakExchange(page: Page, how: 'error' | 'offline'): Promise<() => Promise<void>> {
  const url = /accounts:signInWithCustomToken/;
  await page.route(url, (route) =>
    how === 'offline'
      ? route.abort()
      : route.fulfill({ status: 503, json: { error: { code: 503, message: 'UNAVAILABLE' } } }),
  );
  return () => page.unroute(url);
}

async function toCodeStep(page: Page, seen: World) {
  await page.goto('/login?mode=signup');
  await page.locator('#login-phone').fill(PHONE);
  await page.locator('#login-phone').press('Enter');
  await expect.poll(() => seen.sms).toBe(1);
}
async function toProfileStep(page: Page, seen: World) {
  await toCodeStep(page, seen);
  await page.locator('#login-otp').fill('123456'); // six digits send themselves
  await expect(page.locator('#login-name')).toBeVisible();
}
async function createAccount(page: Page) {
  await page.locator('#login-name').fill(NAME);
  await page.locator('#login-email').fill(EMAIL);
  await page.locator('#login-new-password').fill(PASSWORD);
  await page.locator('#login-confirm-password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
}
const ready = (page: Page) => page.getByRole('heading', { name: 'Your account is ready' });

/** After a fresh page load Firebase itself, not only the site, knows who is signed in: requests carry a token. */
async function expectSignedInAfterReload(page: Page) {
  const asked = page.waitForRequest((r) => /^Bearer ./.test(r.headers().authorization ?? ''));
  await page.goto('/account/profile');
  await asked;
  await expect(page.getByRole('button', { name: 'Account menu, Naya' })).toBeVisible();
}

/** What this browser still holds of a sign-in, in Firebase's database and in our copy (`steady-store.ts`). */
const savedSignIns = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const copies = Object.entries(localStorage)
          .filter(([k, v]) => k.includes('firebase:authUser:') && v !== 'null')
          .map(([k]) => k);
        const open = indexedDB.open('firebaseLocalStorageDb');
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('firebaseLocalStorage')) {
            resolve(copies);
            return;
          }
          const keys = db
            .transaction('firebaseLocalStorage')
            .objectStore('firebaseLocalStorage')
            .getAllKeys();
          keys.onsuccess = () => {
            db.close();
            resolve([
              ...copies,
              ...keys.result.map(String).filter((k) => k.startsWith('firebase:authUser:')),
            ]);
          };
        };
      }),
  );

test('a new customer signs up: number, code, name, email and password, signed in', async ({ page }) => {
  const seen = await world(page);
  await toProfileStep(page, seen);
  await createAccount(page);
  await expect(ready(page)).toBeVisible();
  expect(seen.person.name).toBe(NAME);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await expectSignedInAfterReload(page);
});

test('the incident: this browser cannot save the sign-in, and the sign-up still ends signed in', async ({
  page,
}) => {
  const seen = await world(page);
  await toProfileStep(page, seen);
  const release = await holdSavedSessions(page);
  await createAccount(page);
  await expect(ready(page)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Sign-in isn't working", { exact: false })).toHaveCount(0);
  expect(seen.passwordCalls).toBe(1);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await release();
  await expectSignedInAfterReload(page);
});

test('the incident, code step: a code Google accepted is accepted here too', async ({ page }) => {
  const seen = await world(page);
  await toCodeStep(page, seen);
  await holdSavedSessions(page);
  await page.locator('#login-otp').fill('123456');
  await expect(page.locator('#login-name')).toBeVisible({ timeout: 15_000 });
});

for (const how of ['error', 'offline'] as const)
  test(`the exchange fails for good (${how}): "Your account is ready", number filled in, and signing in works`, async ({
    page,
  }) => {
    const seen = await world(page);
    await toProfileStep(page, seen);
    const mend = await breakExchange(page, how);
    await createAccount(page);
    await expect(page.locator('#login-identifier')).toHaveValue(PHONE, { timeout: 40_000 });
    await expect(page.getByText('Your account is ready. Sign in with your password.')).toBeVisible();
    await expect(page.getByText("Sign-in isn't working", { exact: false })).toHaveCount(0);
    expect(seen.person.name).toBe(NAME); // saved before anything could fail
    await mend();
    await page.locator('#login-password').fill(PASSWORD);
    await page.locator('#login-password').press('Enter');
    await expect(page).not.toHaveURL(/\/login/);
    await expectSignedInAfterReload(page);
  });

test('signing out while the browser cannot drop the sign-in: nobody is signed in after it', async ({
  page,
}) => {
  const seen = await world(page, { ...newPerson(), name: NAME, email: EMAIL, hasPassword: true });
  await page.goto('/login');
  await page.locator('#login-identifier').fill(PHONE);
  await page.locator('#login-password').fill(PASSWORD);
  await page.locator('#login-password').press('Enter');
  await expect(page).not.toHaveURL(/\/login/);
  await expectSignedInAfterReload(page);
  const release = await holdSavedSessions(page);
  await page.locator('main').getByRole('button', { name: 'Sign out', exact: true }).first().click();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
  await release();
  expect(seen.passwordCalls).toBe(1);
  // A page that starts Firebase, on a fresh load: nothing of the person who left may be there for it to restore.
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.headers().authorization) asked.push(r.url());
  });
  await page.goto('/login');
  await expect.poll(() => savedSignIns(page)).toEqual([]);
  expect(asked).toEqual([]);
});

test('a code that could not be checked says so and opens "Resend code"', async ({ page }) => {
  const seen = await world(page);
  await toCodeStep(page, seen);
  await page.route(/accounts:signInWithPhoneNumber/, (route) => route.abort());
  await page.locator('#login-otp').fill('123456');
  await expect(page.locator('#login-otp-error')).toContainText('We could not check the code');
  const resend = page.getByRole('button', { name: 'Resend code' });
  await expect(resend).toBeEnabled();
  await page.unroute(/accounts:signInWithPhoneNumber/);
  await resend.click();
  await expect.poll(() => seen.sms).toBe(2);
});

for (const c of [
  { locale: '', q: "Didn't get the code?", resend: /^Resend code/, help: 'Still no code?', chat: 'WhatsApp' },
  { locale: '/hi', q: 'कोड नहीं आया?', resend: /^कोड फिर से भेजें/, help: 'अब भी कोड नहीं आया?', chat: 'WhatsApp' },
])
  test(`no SMS (${c.locale || '/en'}): resend is offered, and after the second one the support number and chat`, async ({
    page,
  }) => {
    await page.clock.install();
    const seen = await world(page);
    await page.goto(`${c.locale}/login?mode=signup`);
    await page.locator('#login-phone').fill(PHONE);
    await page.locator('#login-phone').press('Enter');
    await expect.poll(() => seen.sms).toBe(1);
    await expect(page.getByText(c.help, { exact: false })).toHaveCount(0);
    for (const sent of [2, 3]) {
      await page.clock.runFor(31_000);
      await expect(page.getByText(c.q)).toBeVisible();
      await page.getByRole('button', { name: c.resend }).click();
      await expect.poll(() => seen.sms).toBe(sent);
    }
    const help = page.locator('#login-otp-help');
    await expect(help).toContainText(c.help);
    await expect(help.getByRole('link', { name: /7978776551/ })).toHaveAttribute('href', /^tel:/);
    await expect(help.getByRole('link', { name: c.chat })).toHaveAttribute('href', /^https:\/\/wa\.me\/\d+/);
  });

test('a refused profile call does not strand a new customer', async ({ page }) => {
  let calls = 0;
  const seen = await realSignInWorld(page, newPerson(), (method, path) => {
    if (path !== '/me' || method !== 'GET') return undefined;
    calls += 1;
    return calls === 1 ? refused('UNAVAILABLE', 503) : undefined; // one hiccup heals itself
  });
  await toProfileStep(page, seen);
  await createAccount(page);
  await expect(ready(page)).toBeVisible();
});
