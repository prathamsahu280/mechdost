import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
/**
 * A staff member never stays on the console's empty skeleton (review 2026-12-22). Real-sign-in build with a mocked API
 * (`playwright.admin-stuck.config.ts`): the demo never asks the API, so its console cannot show this.
 */
import { expect, test, type Page } from '@playwright/test';
import { apiHooks } from './state-audit/api-mode/hooks.ts';
import { AUDIT_API_ORIGIN, fakeIdToken } from './state-audit/api-mode/session.ts';
import { buildCases, type AuditCase } from './state-audit/cases.ts';
import { seedFor } from './state-audit/harness.ts';

/** `STAFF_ANSWER_LIMIT_MS` (`lib/auth/staff-limit.ts`) plus the page load. */
const OPEN_WITHIN = 8000 + 5000;
const ME = `${AUDIT_API_ORIGIN}/v1/me`;
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const shell = (page: Page) => page.locator('[data-admin-shell]');
const card = (page: Page) => page.getByRole('heading', { name: 'Staff sign-in needed' });

/** Not the phone of a built-in demo account: that one would be found first, and the sign-in would be someone else's. */
const STAFF_PHONE = '9876500000';

/** The account a real sign-in leaves in this browser (`adoptRealAccount`): signing in again keeps it, so no reload. */
const realAccount = (now: number) => ({
  'mechdost-demo-accounts': JSON.stringify([
    {
      id: 'real-audit',
      phone: STAFF_PHONE,
      name: 'Audit User',
      email: 'audit@example.com',
      role: 'admin',
      partner: null,
      language: 'en',
      vehicles: [],
      addresses: [],
      createdAt: new Date(now).toISOString(),
    },
  ]),
  'mechdost-demo-session': JSON.stringify([
    { accountId: 'real-audit', signedInAt: new Date(now).toISOString() },
  ]),
});

/** Signed in as staff on this browser, the API answering everything; the test then breaks one answer. */
async function staffBrowser(page: Page, staff: 'live' | 'expired' = 'live') {
  const base = buildCases().find((c) => c.code === 'API-ADM-HOME');
  if (!base) throw new Error('no audit case');
  const c: AuditCase = {
    ...base,
    width: 1440,
    theme: 'light',
    locale: 'en',
    auth: 'admin',
    path: '/admin',
    state: { ...base.state, stress: 'none', staff },
  };
  const now = Date.now();
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
  await apiHooks.install(page, c, now);
  await page.addInitScript(
    (seed: Record<string, string>) => {
      if (window.localStorage.getItem('seeded') === '1') return;
      window.localStorage.setItem('seeded', '1');
      for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
    },
    { ...seedFor(c, now), ...apiHooks.seed(c, now), ...realAccount(now) },
  );
  await page
    .context()
    .addCookies(
      ['md-signed-in', 'md-staff'].map((name) => ({ name, value: '1', domain: 'localhost', path: '/' })),
    );
}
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
const never = () => new Promise<void>(() => undefined);

/** The made-up site key is inlined into a client script only when the build was given it. */
function builtWithTurnstileKey(): boolean {
  const chunks = join(process.env.STATE_AUDIT_DIST ?? '.next-api', 'static', 'chunks');
  return readdirSync(chunks, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.js'))
    .some((file) => readFileSync(join(chunks, file), 'utf8').includes('audit-fake-site-key'));
}

test('GET /v1/me never answers: the console and its section still open', async ({ page }) => {
  test.setTimeout(60_000);
  await staffBrowser(page);
  await page.route(ME, never);
  await page.goto('/admin/orders');
  await expect(shell(page)).toBeVisible({ timeout: OPEN_WITHIN });
  // The section waits for its own answer about permissions, with the same end.
  await expect(shell(page).getByRole('link', { name: 'Order routing' }).first()).toBeVisible({
    timeout: OPEN_WITHIN,
  });
  await expect(card(page)).toHaveCount(0);
});

test('the sign-in service never answers: the console still opens', async ({ page }) => {
  test.setTimeout(60_000);
  await staffBrowser(page);
  await page.route(/googleapis\.com/, never);
  await page.goto('/admin/orders');
  await expect(shell(page)).toBeVisible({ timeout: OPEN_WITHIN });
});

test('an "ended" answer that comes after the limit still shows the calm card', async ({ page }) => {
  test.setTimeout(60_000);
  await staffBrowser(page, 'expired');
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(ME, async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/admin/orders');
  await expect(shell(page)).toBeVisible({ timeout: OPEN_WITHIN });
  release();
  await expect(card(page)).toBeVisible();
});

test('ended session → staff link → one sign-in → the console, with no second card and no wait for /v1/me', async ({
  page,
}) => {
  test.setTimeout(60_000);
  // Fail here, with the reason, rather than at "We couldn't confirm you're not a robot" on the form.
  expect(
    builtWithTurnstileKey(),
    'Build .next-api with STATE_AUDIT_TURNSTILE_KEY=audit-fake-site-key (docs/runbooks/ui-test-catalogue.md)',
  ).toBe(true);
  await staffBrowser(page, 'expired');
  const now = Date.now();
  await page.route(/challenges\.cloudflare\.com/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: TURNSTILE }),
  );
  await page.route(`${AUDIT_API_ORIGIN}/v1/auth/password`, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: cors })
      : route.fulfill({
          headers: cors,
          json: {
            status: 'signed_in',
            customToken: 'audit-custom-token',
            me: {
              name: 'Audit User',
              phone: `+91${STAFF_PHONE}`,
              email: 'audit@example.com',
              emailVerified: true,
              language: 'en',
              version: 1,
              roles: [{ role: 'super_admin', shopId: null, workshopId: null }],
            },
          },
        }),
  );
  await page.route(/accounts:signInWithCustomToken/, (route) =>
    route.fulfill({
      json: {
        idToken: fakeIdToken('audit-admin', now),
        refreshToken: 'audit-refresh',
        expiresIn: '3600',
        isNewUser: false,
      },
    }),
  );
  // The page has the "ended" answer and stays on the form.
  const told = page.waitForResponse((r) => r.url() === ME && r.request().method() === 'GET');
  await page.goto('/login?next=%2Fadmin%2Forders');
  await told;
  await expect(page).toHaveURL(/\/login\?/);
  await page.evaluate(() => Object.assign(window, { samePage: true }));
  // From here on the API says nothing about the session: the sign-in's own answer has to be enough.
  await page.route(ME, never);
  await page.getByLabel('Mobile number or email').fill(STAFF_PHONE);
  await page.getByLabel('Password', { exact: true }).fill('Raipur@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/orders$/);
  await expect(shell(page)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  // The answer kept for the page load is what this checks, so it must still be the same page load.
  expect(await page.evaluate(() => 'samePage' in window)).toBe(true);
});
