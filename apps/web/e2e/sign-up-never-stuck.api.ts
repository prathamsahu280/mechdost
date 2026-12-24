/**
 * The end of a sign-up is never a dead end (incident 2026-12-24: a new customer pressed "Create account" three times and got
 * "Sign-in isn't working right now", then a new SMS code failed too). Google had accepted every step; this browser could not
 * save the sign-in, because its database did not answer in the 2.5 s Firebase's SDK allows. Here a second tab holds that
 * database, with the SDK our customers get. Everything else is mocked in the browser. Run: `playwright.sign-in.config.ts`.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  failNextSend,
  PASSWORD,
  realSignInWorld,
  refused,
  watchSignInErrors,
  type Person,
  type World,
} from './helpers/real-sign-in.ts';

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

/** Opens a sign-in page and waits until its form is live: text typed before that is cleared (seen on the iPhone engine). */
async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForFunction(() =>
    Object.keys(document.querySelector('#login-phone, #login-identifier') ?? {}).some((k) =>
      k.startsWith('__reactProps'),
    ),
  );
}

async function toCodeStep(page: Page, seen: World) {
  await open(page, '/login?mode=signup');
  await page.locator('#login-phone').fill(PHONE);
  await page.locator('#login-phone').press('Enter');
  await expect.poll(() => seen.sms).toBe(1);
}
async function toProfileStep(page: Page, seen: World) {
  await toCodeStep(page, seen);
  await page.locator('#login-otp').fill('123456'); // six digits send themselves
  await expect(page.locator('#login-name')).toBeVisible();
}
/** Forgot password, by phone, up to the new password. */
async function toResetPassword(page: Page, seen: World) {
  await open(page, '/login');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByRole('button', { name: /Send a code to my phone/ }).click();
  await page.locator('#login-phone').fill(PHONE);
  await page.locator('#login-phone').press('Enter');
  await expect.poll(() => seen.sms).toBe(1);
  await page.locator('#login-otp').fill('123456');
  await expect(page.locator('#login-new-password')).toBeVisible();
}
async function createAccount(page: Page) {
  await page.locator('#login-name').fill(NAME);
  await page.locator('#login-email').fill(EMAIL);
  await page.locator('#login-new-password').fill(PASSWORD);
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
          const all = db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll();
          all.onsuccess = () => {
            db.close();
            const held = (all.result as { fbase_key: string; value: unknown }[])
              .filter((r) => r.fbase_key.startsWith('firebase:authUser:') && r.value !== null)
              .map((r) => r.fbase_key);
            resolve([...copies, ...held]);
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

/** Cloudflare cannot be reached at all, and every try to is counted. */
async function withoutCloudflare(page: Page): Promise<() => number> {
  let asked = 0;
  await page.route(/challenges\.cloudflare\.com/, (route) => {
    asked += 1;
    return route.abort();
  });
  return () => asked;
}

test('the last step of a sign-up has no robot check: the SMS code vouches for the person', async ({
  page,
}) => {
  const seen = await world(page);
  const asked = await withoutCloudflare(page);
  await toProfileStep(page, seen);
  const before = asked(); // the page fetches the script for the sign-in form as it opens
  await createAccount(page);
  await expect(ready(page)).toBeVisible();
  expect(seen.proofs).toEqual(['code']);
  expect(asked()).toBe(before);
});

test('our server hears how far the code got; the right code with its proof, the code itself never', async ({
  page,
}) => {
  const seen = await world(page);
  await toCodeStep(page, seen);
  let wrong = true;
  await page.route(/accounts:signInWithPhoneNumber/, (route) =>
    wrong
      ? route.fulfill({ status: 400, json: { error: { code: 400, message: 'INVALID_CODE' } } })
      : route.fallback(),
  );
  await page.locator('#login-otp').fill('111111');
  await expect(page.locator('#login-otp-error')).toBeVisible();
  wrong = false;
  await page.locator('#login-otp').fill('123456');
  await expect(page.locator('#login-name')).toBeVisible();
  await expect.poll(() => seen.reports.length).toBe(4);
  const common = { phone: `+91${PHONE}`, kind: 'signup', locale: 'en' };
  expect(seen.reports).toEqual([
    { ...common, step: 'requested', proven: false },
    { ...common, step: 'sent', proven: false },
    { ...common, step: 'confirm_failed', code: 'auth/invalid-verification-code', proven: false },
    { ...common, step: 'confirmed', proven: true },
  ]);
});

for (const c of [
  { locale: '', label: 'Create password', eye: 'Show password' },
  { locale: '/hi', label: 'पासवर्ड बनाएँ', eye: 'पासवर्ड दिखाएँ' },
])
  test(`the last step asks for the password once, with the eye (${c.locale || '/en'}; 320 and 1440 px, both themes)`, async ({
    page,
  }) => {
    const seen = await world(page);
    await open(page, `${c.locale}/login?mode=signup`);
    await page.locator('#login-phone').fill(PHONE);
    await page.locator('#login-phone').press('Enter');
    await expect.poll(() => seen.sms).toBe(1);
    await page.locator('#login-otp').fill('123456');
    const password = page.locator('#login-new-password');
    await expect(password).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(1);
    await expect(page.locator('label[for="login-new-password"]')).toHaveText(c.label);
    await password.fill('ek lamba password');
    await page.getByRole('button', { name: c.eye }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await expect(password).toHaveValue('ek lamba password');
    for (const width of [320, 1440])
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width, height: 800 });
        await page.emulateMedia({ colorScheme });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        const { violations } = await new AxeBuilder({ page }).include('main').analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html ?? ''}`)).toEqual([]);
        if (process.env.SIGN_IN_SHOTS)
          await page.locator('main').screenshot({
            path: `${process.env.SIGN_IN_SHOTS}/profile${c.locale.replace('/', '-')}-${String(width)}-${colorScheme}.png`,
          });
      }
  });

test('a reset by phone has none either', async ({ page }) => {
  const seen = await world(page, { ...newPerson(), name: NAME, email: EMAIL, hasPassword: true });
  const asked = await withoutCloudflare(page);
  await toResetPassword(page, seen);
  const before = asked();
  await page.locator('#login-new-password').fill(PASSWORD);
  await page.locator('#login-new-password').press('Enter');
  await expect(page).not.toHaveURL(/\/login/);
  expect(seen.proofs).toEqual(['code']);
  expect(asked()).toBe(before);
});

test('the form stood open for more than ten minutes: the robot check does it, as before', async ({
  page,
}) => {
  await page.clock.install();
  const seen = await world(page);
  await toProfileStep(page, seen);
  await page.clock.fastForward('11:00');
  await createAccount(page);
  await expect(ready(page)).toBeVisible();
  expect(seen.proofs).toEqual(['cloudflare']);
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

test('the name could not be saved first and the exchange failed: it is saved with the next sign-in', async ({
  page,
}) => {
  let refusals = 0;
  const seen = await realSignInWorld(page, newPerson(), (method, path) => {
    if (path !== '/me' || method !== 'PATCH' || refusals > 0) return undefined;
    refusals += 1;
    return refused('UNAVAILABLE', 503);
  });
  await toProfileStep(page, seen);
  const mend = await breakExchange(page, 'error');
  await createAccount(page);
  await expect(page.locator('#login-identifier')).toHaveValue(PHONE, { timeout: 40_000 });
  expect(seen.person.name).toBeNull();
  await mend();
  await page.locator('#login-password').fill(PASSWORD);
  await page.locator('#login-password').press('Enter');
  await expect(page).not.toHaveURL(/\/login/);
  expect(seen.person.name).toBe(NAME);
  await expectSignedInAfterReload(page);
});

for (const reset of [false, true])
  test(`${reset ? 'forgot password' : 'create account'}, the sign-in fails at the end: nobody is left half signed in`, async ({
    page,
  }) => {
    const person = reset ? { ...newPerson(), name: NAME, email: EMAIL, hasPassword: true } : newPerson();
    const seen = await world(page, person);
    await breakExchange(page, 'error');
    if (reset) {
      await toResetPassword(page, seen);
      await page.locator('#login-new-password').fill(PASSWORD);
      expect(await savedSignIns(page)).toHaveLength(1); // the session the SMS code made
      await page.locator('#login-new-password').press('Enter');
    } else {
      await toProfileStep(page, seen);
      await createAccount(page);
    }
    await expect(page.locator('#login-identifier')).toHaveValue(PHONE, { timeout: 40_000 });
    await expect(page.locator('#login-notice')).toContainText(
      reset ? 'Password changed.' : 'Your account is ready.',
    );
    expect(await savedSignIns(page)).toEqual([]);
  });

test('signing out while the browser cannot drop the sign-in: nobody is signed in after it', async ({
  page,
}) => {
  const seen = await world(page, { ...newPerson(), name: NAME, email: EMAIL, hasPassword: true });
  await open(page, '/login');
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

test('the first SMS send fails at Google: the site sends it again by itself, and no error is ever shown', async ({
  page,
}) => {
  const errors = await watchSignInErrors(page);
  const seen = await world(page);
  const failed = await failNextSend(page, 500, 'Internal error encountered.');
  await toProfileStep(page, seen);
  expect(failed()).toBe(1);
  expect(seen.sms).toBe(1);
  expect(await errors()).toEqual([]);
  // One request of the person, and no failure in what our server hears.
  expect(seen.reports.map((r) => r.step)).toEqual(['requested', 'sent', 'confirmed']);
});

test('the page is left while the send fails: back in the same tab, the code is sent (no reload)', async ({
  page,
}) => {
  const seen = await world(page);
  let answer: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(
    /accounts:sendVerificationCode/,
    async (route) => {
      await held;
      await route.fulfill({
        status: 500,
        json: { error: { code: 500, message: 'Internal error encountered.' } },
      });
    },
    { times: 1 },
  );
  await open(page, '/login?mode=signup');
  await page.evaluate(() => Object.assign(window, { sameTab: true }));
  const asked = page.waitForRequest(/accounts:sendVerificationCode/);
  await page.locator('#login-phone').fill(PHONE);
  await page.locator('#login-phone').press('Enter');
  await asked;
  await page.getByRole('banner').getByRole('link').first().click();
  await expect(page).not.toHaveURL(/\/login/);
  answer();
  // Past the pause before a second try.
  await page.waitForTimeout(1500);
  expect(seen.sms).toBe(0);
  await page.goBack();
  await page.locator('#login-phone').fill(PHONE);
  await page.locator('#login-phone').press('Enter');
  await expect(page.locator('#login-otp')).toBeVisible();
  expect(seen.sms).toBe(1);
  expect(await page.evaluate(() => 'sameTab' in window)).toBe(true);
});

test('"Change number" while a send has no answer: the new number gets its code at once, the old one nothing more', async ({
  page,
}) => {
  await page.clock.install();
  const seen = await world(page);
  await toCodeStep(page, seen);
  // The resend to the first number never gets an answer.
  const numbers: string[] = [];
  await page.route(/accounts:sendVerificationCode/, async (route) => {
    const { phoneNumber } = route.request().postDataJSON() as { phoneNumber: string };
    numbers.push(phoneNumber);
    if (phoneNumber === `+91${PHONE}`) return;
    await route.fallback();
  });
  await page.clock.runFor(31_000);
  await page.getByRole('button', { name: /^Resend code/ }).click();
  await expect.poll(() => numbers.length).toBe(1);
  await page.getByRole('button', { name: 'Change number' }).click();
  await page.locator('#login-phone').fill('9876500001');
  await page.locator('#login-phone').press('Enter');
  await expect(page.locator('#login-otp-sent')).toContainText('9876500001');
  expect(numbers).toEqual([`+91${PHONE}`, '+919876500001']);
});

test('Google refuses the number for now: said at once, nothing is sent again', async ({ page }) => {
  const seen = await world(page);
  const failed = await failNextSend(page, 503, 'Error code: 39');
  await open(page, '/login?mode=signup');
  await page.locator('#login-phone').fill(PHONE);
  await page.locator('#login-phone').press('Enter');
  await expect(page.locator('#login-form-error')).toContainText('We could not send the code');
  // Longer than the pause before a second try would be.
  await page.waitForTimeout(1500);
  expect(failed()).toBe(1);
  expect(seen.sms).toBe(0);
  expect(seen.reports.map((r) => r.step)).toEqual(['requested', 'send_failed']);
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
    await open(page, `${c.locale}/login?mode=signup`);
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
    // The UI audit cannot reach this step (it has no SMS): the smallest phone, both themes, measured here.
    await page.setViewportSize({ width: 320, height: 640 });
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      const box = await help.boundingBox();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(320);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      for (const link of await help.getByRole('link').all())
        expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(24);
      const { violations } = await new AxeBuilder({ page }).include('main').analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html ?? ''}`)).toEqual([]);
      if (process.env.SIGN_IN_SHOTS)
        await page.locator('main').screenshot({
          path: `${process.env.SIGN_IN_SHOTS}/help${c.locale.replace('/', '-')}-${colorScheme}.png`,
        });
    }
  });

/** Cloudflare's hidden check never answers; the visible one answers when the person presses it. */
const SILENT_CHECK = `(() => {
  const all = {};
  window.turnstile = {
    render: (el, o) => {
      const id = 'w' + (Object.keys(all).length + 1);
      all[id] = o;
      if (o.appearance === 'always') {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = 'I am human';
        b.style.cssText = 'height:65px;border:1px solid;width:' + (o.size === 'compact' ? '150px' : '100%');
        b.onclick = () => o.callback('audit-token');
        el.appendChild(b);
      }
      return id;
    },
    execute: () => undefined, reset: () => undefined, remove: () => undefined,
  };
})();`;

test('the bot check stays silent: after 5 s there is something to press, and it signs in (320 px)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await world(page, { ...newPerson(), name: NAME, email: EMAIL, hasPassword: true });
  await page.route(/challenges\.cloudflare\.com/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: SILENT_CHECK }),
  );
  await open(page, '/login');
  await page.locator('#login-identifier').fill(PHONE);
  await page.locator('#login-password').fill(PASSWORD);
  await page.locator('#login-password').press('Enter');
  const box = page.getByRole('group', { name: 'Security check' }).getByRole('button', { name: 'I am human' });
  await expect(box).toBeVisible({ timeout: 7_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await box.click();
  await expect(page).not.toHaveURL(/\/login/);
});

test('the eye of a password field stays inside the field, also hovered and focused', async ({ page }) => {
  await world(page);
  await open(page, '/login');
  const eye = page.getByRole('button', { name: 'Show password' });
  /** How far the painted box (with the focus ring) stays inside the field, on its closest side. */
  const inside = () =>
    eye.evaluate((el) => {
      const field = document.getElementById(el.getAttribute('aria-controls') ?? '');
      if (!field) throw new Error('no field');
      const [r, f, s] = [el.getBoundingClientRect(), field.getBoundingClientRect(), getComputedStyle(el)];
      const ring =
        s.outlineStyle === 'none' ? 0 : Math.max(0, parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset));
      return Math.min(r.left - f.left, f.right - r.right, r.top - f.top, f.bottom - r.bottom) - ring;
    });
  expect(await inside()).toBeGreaterThanOrEqual(1);
  await eye.hover();
  expect(await inside()).toBeGreaterThanOrEqual(1);
  await page.locator('#login-password').focus();
  await page.keyboard.press('Tab');
  await expect(eye).toBeFocused();
  expect(await eye.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
  expect(await inside()).toBeGreaterThanOrEqual(1);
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

test.describe('reports', () => {
  // The page policy lets reports go to Sentry only (`csp.test.ts`); this build's address is made up.
  test.use({ bypassCSP: true });
  test('a failed step is reported to us, codes only, although this visitor allowed no analytics', async ({
    page,
  }) => {
    test.skip(
      process.env.SIGN_IN_REPORTS !== '1',
      'needs a build with an error-report address (STATE_AUDIT_PUBLIC_KEYS=1)',
    );
    const reports: string[] = [];
    const seen = await world(page);
    await page.route(/audit\.invalid\/api\//, (route) => {
      reports.push(route.request().postData() ?? '');
      return route.fulfill({ json: {} });
    });
    await toProfileStep(page, seen);
    await holdSavedSessions(page);
    await createAccount(page);
    await expect(ready(page)).toBeVisible();
    await expect.poll(() => reports.join()).toContain('SignInStepFailed save store/timeout');
    for (const personal of [PHONE, NAME, EMAIL, PASSWORD]) expect(reports.join()).not.toContain(personal);
  });
});
