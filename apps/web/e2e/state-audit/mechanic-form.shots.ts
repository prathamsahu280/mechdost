/**
 * The invited mechanic (founder 2026-12-26; spec 23 § 4a-quater to sexies), real-sign-in build with the pretend API: the
 * "one step left" pop-up, the one-screen join and the visitor's way into it, at 390 and 1280 px, light and dark, English
 * and Hindi; labelled dialogs, Esc, focus, axe. Invented person only. Config: `playwright.mechanic-form.config.ts`.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { apiHooks } from './api-mode/hooks.ts';
import type { AuditCase } from './cases.ts';
import { localised, seedFor } from './harness.ts';
import { AUDIT_API_ORIGIN } from './api-mode/session.ts';

const OUT = process.env.MECHANIC_FORM_SHOTS ?? '';
type Locale = 'en' | 'hi';
type Theme = 'light' | 'dark';

const facts = {
  displayName: 'Test Mistri',
  pincode: '492001',
  areaLabel: 'Pandri',
  specialities: ['two_wheeler', 'engine'],
  yearsClaimed: 6,
  track: 'ustaad',
  workPlace: 'shop',
};

function caseOf(width: number, theme: Theme, locale: Locale): AuditCase {
  return {
    id: 'MECHFORM',
    code: 'MECHFORM',
    page: 'shots',
    component: 'shots',
    strategy: 'cross',
    path: '/',
    scope: 'main',
    width,
    theme,
    locale,
    auth: 'customer',
    world: 'empty',
    state: {},
    checks: [],
    align: [],
    sweep: 0,
    mustShow: null,
    tier: 'full',
    realApi: true,
    nav: null,
  };
}

/** What the API answers to a join (invented). */
const member = {
  id: '01900000-0000-7000-8000-000000000001',
  handle: 'test_mistri',
  displayName: 'Test Mistri',
  displayNameHi: null,
  track: 'ustaad',
  level: 'ustaad_pending',
  status: 'active',
  verificationState: 'unverified',
  cityCode: 'RPR',
  areaLabel: 'Pandri',
  areaLabelHi: null,
  workPlace: 'shop',
  garageName: null,
  showGarage: false,
  yearsClaimed: 6,
  specialities: facts.specialities,
  dmMode: 'request',
  suggestMe: false,
  lang: 'hi',
  official: false,
  founding: false,
  joinedAt: '2026-12-26T06:00:00.000Z',
  version: 1,
};

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

async function answer(page: Page, path: string, body: unknown, seen?: string[]) {
  await page.route(`${AUDIT_API_ORIGIN}/v1${path}`, (route) => {
    const method = route.request().method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    seen?.push(method);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: cors,
      body: JSON.stringify(method === 'POST' ? { ok: true } : body),
    });
  });
}

async function open(page: Page, c: AuditCase) {
  const now = Date.now();
  await page.setViewportSize({ width: c.width, height: c.width < 768 ? 844 : 900 });
  await page.emulateMedia({ colorScheme: c.theme, reducedMotion: 'reduce' });
  await page.route(/^https?:\/\/(?!localhost[:/])(?!127\.0\.0\.1[:/])/, (route) => route.abort());
  await apiHooks.install(page, c, now);
  await page.addInitScript(
    (seed: Record<string, string>) => {
      for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
      document.cookie = 'md-signed-in=1; path=/';
    },
    { ...seedFor(c, now), ...apiHooks.seed(c, now) },
  );
}

async function clean(page: Page, selector: string) {
  const axe = await new AxeBuilder({ page })
    .include(selector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual(
    [],
  );
}

async function shot(page: Page, name: string) {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `${name}.png`), animations: 'disabled' });
}

for (const width of [390, 1280])
  for (const theme of ['light', 'dark'] as const)
    for (const locale of ['en', 'hi'] as const) {
      const id = `${String(width)}-${theme}-${locale}`;

      test(`pop-up · ${id}`, async ({ page }) => {
        test.setTimeout(90_000);
        await open(page, caseOf(width, theme, locale));
        const calls: string[] = [];
        await answer(page, '/me/mechanic-nudge', { prompt: 'mechanic_form' }, calls);
        await page.goto(localised('/', locale));
        const popup = page.locator('[data-mechanic-popup]');
        await expect(popup).toBeVisible({ timeout: 20_000 });
        await expect(page.getByRole('dialog')).toHaveCount(1);
        await expect(popup.getByRole('heading', { level: 2 })).toBeFocused();
        await expect.poll(() => calls.filter((m) => m === 'POST').length).toBe(1);
        expect(await popup.innerText()).not.toMatch(/[✓✔☑]/);
        const box = await popup.getByRole('button').last().boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        await clean(page, 'dialog');
        await shot(page, `popup-${id}`);
        await page.keyboard.press('Escape');
        await expect(popup).toHaveCount(0);
      });

      test(`one-screen join · ${id}`, async ({ page }) => {
        test.setTimeout(90_000);
        await open(page, caseOf(width, theme, locale));
        await answer(page, '/me/mechanic-nudge', { prompt: null });
        // Approved, but not a member yet.
        await answer(page, '/ustaad/me', { member: null, staffPreview: false, visitor: false });
        await answer(page, '/me/mechanic-application', {
          application: {
            code: 'PA-RPR-2026-ABC234',
            status: 'approved',
            createdAt: new Date().toISOString(),
            pincode: facts.pincode,
            specialities: facts.specialities,
            yearsClaimed: facts.yearsClaimed,
            serviceRadiusKm: 5,
            join: facts,
          },
        });
        await page.goto(localised('/ustaad/join', locale));
        const form = page.locator('[data-one-screen-join]');
        await expect(form).toBeVisible({ timeout: 20_000 });
        const consent = form.getByRole('checkbox');
        await expect(consent).toHaveCount(1);
        await expect(consent).not.toBeChecked();
        await clean(page, '[data-one-screen-join]');
        await shot(page, `join-${id}`);
      });

      test(`visitor · ${id}`, async ({ page }) => {
        test.setTimeout(90_000);
        await open(page, caseOf(width, theme, locale));
        await answer(page, '/me/mechanic-nudge', { prompt: null });
        await answer(page, '/ustaad/me', { member: null, staffPreview: false, visitor: true });
        await answer(page, '/me/mechanic-application', {
          application: {
            code: 'PA-RPR-2026-ABC234',
            status: 'approved',
            createdAt: new Date().toISOString(),
            pincode: facts.pincode,
            specialities: facts.specialities,
            yearsClaimed: facts.yearsClaimed,
            serviceRadiusKm: 5,
            join: facts,
          },
        });
        await page.goto(localised('/ustaad/create', locale));
        const card = page.locator('[data-visitor-only]');
        await expect(card).toBeVisible({ timeout: 20_000 });
        await card.getByRole('button').click();
        const sheet = page.locator('[data-visitor-sheet]');
        await expect(sheet.locator('[data-one-screen-join]')).toBeVisible({ timeout: 20_000 });
        await clean(page, 'dialog');
        await shot(page, `visitor-${id}`);
        // "Change" can be taken back: Escape first closes the fields (the old values stand), only then the sheet.
        const change = sheet.locator('[data-disclosure-trigger="ustaad-one-join"]');
        await change.click();
        const name = sheet.locator('input[name="displayName"]');
        await expect(name).toBeFocused();
        await name.fill('Somebody Else');
        await sheet.locator('[data-panel-cancel]').scrollIntoViewIfNeeded();
        await shot(page, `change-${id}`);
        await page.keyboard.press('Escape');
        await expect(name).toHaveCount(0);
        await expect(change).toBeFocused();
        await expect(sheet).toContainText(facts.displayName);
        await page.keyboard.press('Escape');
        await expect(sheet).toHaveCount(0);
        await expect(card.getByRole('button')).toBeFocused();
      });
    }

/** An application from before 2026-12-26: track and place of work were never asked (the mechanics already approved). */
for (const locale of ['en', 'hi'] as const)
  for (const where of ['page', 'sheet'] as const)
    test(`old application · ${where} · ${locale}`, async ({ page }) => {
      test.setTimeout(90_000);
      await open(page, caseOf(390, 'light', locale));
      await answer(page, '/me/mechanic-nudge', { prompt: null });
      await answer(page, '/ustaad/me', { member: null, staffPreview: false, visitor: where === 'sheet' });
      await answer(page, '/me/mechanic-application', {
        application: {
          code: 'PA-RPR-2026-ABC234',
          status: 'approved',
          createdAt: new Date().toISOString(),
          pincode: facts.pincode,
          specialities: facts.specialities,
          yearsClaimed: facts.yearsClaimed,
          serviceRadiusKm: 5,
          join: { ...facts, track: null, workPlace: null },
        },
      });
      const sent: Record<string, unknown>[] = [];
      await page.route(`${AUDIT_API_ORIGIN}/v1/ustaad/join`, (route) => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        sent.push(route.request().postDataJSON() as Record<string, unknown>);
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          headers: cors,
          body: JSON.stringify(member),
        });
      });
      await page.goto(localised(where === 'page' ? '/ustaad/join' : '/ustaad/create', locale));
      if (where === 'sheet') await page.locator('[data-visitor-only] button').click();
      const form = page.locator('[data-one-screen-join]');
      await expect(form).toBeVisible({ timeout: 20_000 });
      await expect(form.getByRole('radio')).toHaveCount(4);
      await expect(form.locator('input[type="radio"]:checked')).toHaveCount(0);
      await page.evaluate(() => {
        let done: ((token: string) => void) | null = null;
        Object.assign(window, {
          turnstile: {
            render: (_el: HTMLElement, opts: { callback: (token: string) => void }) => {
              done = opts.callback;
              return 'audit-widget';
            },
            execute: () => {
              setTimeout(() => done?.('audit-turnstile-token'), 10);
            },
            reset: () => undefined,
            remove: () => undefined,
          },
        });
      });
      await form.locator('button[type="submit"]').click();
      await expect(form.locator('input[name="displayName"]')).toHaveCount(0);
      await expect(form.locator('[aria-invalid="true"], [data-invalid="true"]').first()).toBeVisible();
      expect(sent).toHaveLength(0);
      await clean(page, '[data-one-screen-join]');
      await shot(page, `old-${where}-${locale}`);
      await form.locator('label:has(input[type="radio"])').nth(1).click();
      await form.locator('label:has(input[type="radio"])').nth(2).click();
      await form.getByRole('checkbox').check();
      await form.locator('button[type="submit"]').click();
      await expect.poll(() => sent.length, { timeout: 20_000 }).toBe(1);
      expect(sent[0]).toMatchObject({
        track: 'ustaad',
        workPlace: 'shop',
        consents: { ustaad_profile: true, ustaad_offers: false },
        source: where === 'page' ? 'page' : 'sheet_action',
      });
      await expect(form).toHaveCount(0, { timeout: 20_000 });
    });
