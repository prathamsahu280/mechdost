/**
 * Runs one audit case (`cases.ts`) in Playwright: seeds the demo store, opens the page at the case's width,
 * theme and language, performs the case's interaction or action, applies data-shape stress, then measures
 * (`geometry.ts`), sweeps hover and keyboard focus over the component's controls, runs axe and the Hindi gate,
 * and fails with a screenshot (offending boxes outlined) and the state description.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';
import { latinOffenders } from '../../test/hindi-allowlist';
import { busyWorld } from '../fixtures/demo-world';
import { deliveryWorld } from '../fixtures/delivery-world';
import { fullWorld, FULL_WORLD_ADDRESSES } from '../fixtures/full-world';
import type { Mock } from './api-mode/mock-api.ts';
import { describeCase, type AuditCase } from './cases.ts';
import {
  applyStress,
  auditDom,
  behindOpenLayer,
  centre,
  compareFacts,
  compareProblems,
  trayHiddenByBanner,
  focusFacts,
  markControls,
  markStepper,
  paintFindings,
  rememberShadows,
  scopeText,
  syncFacts,
  type Box,
  type Finding,
} from './geometry.ts';
import {
  analyseConsistency,
  collectRowFacts,
  rowAlign,
  collectConsistencyFacts,
  countByRule,
  focusRing,
  loadTokens,
  readFocusRing,
  type ConsistencyFinding,
  type FocusFact,
} from './consistency.ts';
import {
  analyseGridLeak,
  analyseSweep,
  collectSweepFacts,
  sweepPositions,
  type SweepFinding,
} from './scroll-sweep.ts';
import { analyseFit, collectFitFacts, parseFitViewport, defaultHeight } from './fit.ts';
import { isBlockedOriginNoise } from './console-noise.ts';
import { isWebkitRun } from './webkit-rows.ts';
import { dismissCheck } from './dismiss.ts';
import { filledFieldValue } from './fill-values.ts';
import { echoedWords, withoutEcho } from './hindi-echo.ts';
import { setStaffHint } from '../helpers/staff-hint.ts';
import { knownIssueFor } from './known-issues.ts';
import { navCheck } from './nav-run.ts';
import { pinnedCheck } from './pinned.ts';
import { analysePageEnd, collectPageEndFacts } from './page-end.ts';
import { CARTS, COMPARES, PRODUCTS, TRUST_KEYS } from './model.ts';

/** Never measured: the map canvas, its controls and pins (dedicated map tests cover them, T10). */
const IGNORE =
  '.maplibregl-map, .maplibregl-canvas-container, .maplibregl-control-container, [data-sa-paint]';
/** "Essential only" answered on the current notice: a stale version would show the banner again over the row. */
const CONSENT = JSON.stringify({
  analytics: false,
  version: CONSENT_NOTICE_VERSION,
  at: '2026-11-01T00:00:00.000Z',
});
const ACCOUNTS: Readonly<Record<string, string | null>> = {
  out: null,
  customer: 'demo-customer',
  shop: 'demo-shop',
  workshop: 'demo-workshop',
  admin: 'demo-admin',
  // Delivery agents (spec 24): Sunil the agent, and Gupta Lubes & Spares (the agent-mode demo shop).
  agent: 'demo-agent',
  agentshop: 'demo-shop-3',
};
/** The state matrix's "cart" world: a battery and two engine oils in the cart, two oils in the compare list. */
const CART_WORLD = {
  cart: [
    { slug: PRODUCTS.exide, qty: 1 },
    { slug: PRODUCTS.castrol, qty: 2 },
  ],
  compare: { category: 'lubricants', slugs: [PRODUCTS.castrol, PRODUCTS.motul] },
};

const LONG_HI = 'महात्मा गांधी मार्ग, शंकर नगर, पुरानी बस्ती के पास, रायपुर छत्तीसगढ़ की सबसे लंबी गली संख्या बयालीस';

/**
 * The signed-in demo customer with saved vehicles and addresses at a given size (state `data`): none, one, the
 * limit of 10, or one of each with very long Hindi text. Same shape as `DemoAccount` (`src/demo/session-state.ts`).
 */
const PHOTO_VEHICLES = [
  ['2W', 'Hero MotoCorp', 'Splendor+', 'CG04 LP 0951', 41_236],
  ['4W', 'Maruti Suzuki', 'Swift', 'CG04 AZ 4410', 26_950],
  ['3W', 'Bajaj', 'RE', 'CG04 E 7723', 88_412],
  ['2W', 'Honda', 'Activa 6G', 'CG04 MK 2201', 12_180],
].map(([type, make, model, registration, km], i) => ({
  id: `veh-photo-${String(i)}`,
  type,
  make,
  model,
  year: 2021,
  fuel: 'petrol',
  registration,
  odometerKm: km,
}));

function customerWithSavedData(kind: string) {
  const count = kind === 'empty' ? 0 : kind === 'limit' ? 10 : kind === FULL_WORLD_ADDRESSES ? 3 : 1;
  const long = kind === 'long';
  const types = ['2W', '3W', '4W'] as const;
  return {
    id: 'demo-customer',
    phone: '9876543210',
    name: 'Ravi Sahu',
    email: 'ravi.sahu@example.com',
    role: 'customer',
    partner: null,
    language: 'en',
    createdAt: '2026-09-12T10:00:00.000Z',
    // `photos` (2026-12-02): three catalogue models with a reviewed photo plus one typed model without (drawing).
    vehicles:
      kind === 'photos'
        ? PHOTO_VEHICLES
        : Array.from({ length: count }, (_, i) => ({
            id: `veh-audit-${String(i)}`,
            type: types[i % 3],
            make: long ? LONG_HI.slice(0, 40) : 'Honda',
            model: long ? LONG_HI.slice(0, 60) : `Activa ${String(i + 1)}`,
            year: 2015 + (i % 10),
            fuel: 'petrol',
            registration: `CG04 MK 22${String(i).padStart(2, '0')}`,
            odometerKm: 10_000 * (i + 1),
          })),
    addresses: Array.from({ length: count }, (_, i) => ({
      id: `addr-audit-${String(i)}`,
      label: long ? LONG_HI.slice(0, 30) : '',
      line1: long ? LONG_HI : `C-${String(605 + i)} Salasar Greens, Sarona`,
      landmark: long ? LONG_HI.slice(0, 100) : 'Near Tatibandh chowk',
      pincode: '492099',
      isDefault: i === 0,
    })),
  };
}

const LONG_TRUST = {
  en: 'Only original parts from verified shops, with a bill for every order. Ask us anything on WhatsApp before you buy, in English or Hindi.',
  hi: 'केवल असली पार्ट्स, सत्यापित दुकानों से, हर ऑर्डर के साथ बिल। ख़रीदने से पहले WhatsApp पर हमसे कुछ भी पूछें, हिंदी या अंग्रेज़ी में, हम तुरंत जवाब देते हैं।',
} as const;
const SHORT_TRUST = { en: 'Genuine parts, bill included.', hi: 'असली पार्ट्स, बिल सहित।' } as const;

/**
 * The demo site config the case seeds for the `trust` and `promise` states (design 2026-11-15): trust lines as the
 * locale-file default, a short admin wording, a 140-character wording, or hidden with "-"; the labour promise off or on
 * for 30 days (on the bill of the busy world's billed request too).
 */
function trustSeed(c: AuditCase, now: number): Record<string, string> {
  const { trust, promise } = c.state;
  if (trust === undefined && promise === undefined) return {};
  const text = (locale: 'en' | 'hi') =>
    trust === 'override'
      ? SHORT_TRUST[locale]
      : trust === 'long'
        ? LONG_TRUST[locale]
        : trust === 'hidden'
          ? '-'
          : '';
  const content: Record<string, Record<string, string>> = {};
  if (trust !== undefined && trust !== 'default')
    for (const key of TRUST_KEYS) content[key] = { en: text('en'), hi: text('hi') };
  const out: Record<string, string> = {
    'mechdost-demo-site': JSON.stringify({
      content,
      settings: { labourPromiseDays: promise === 'on' ? 30 : 0 },
    }),
  };
  if (promise === 'on' && c.world === 'busy') {
    // the billed request of the busy world carries the promise frozen on its bill
    const seeded = busyWorld(now)['mechdost-demo-requests'];
    const requests = Array.isArray(seeded) ? (seeded as { bill?: object }[]) : [];
    out['mechdost-demo-requests'] = JSON.stringify(
      requests.map((r) => (r.bill ? { ...r, bill: { ...r.bill, labourPromiseDays: 30 } } : r)),
    );
  }
  return out;
}

export const localised = (path: string, locale: string) =>
  locale === 'en' ? path : path === '/' ? '/hi' : `/hi${path}`;

/** What the case stores before the first page load (once per test; later loads keep what the app changed). */
export function seedFor(c: AuditCase, now: number): Record<string, string> {
  const seed: Record<string, string> = { 'mechdost-theme': c.theme };
  if (c.state.consent !== 'open') seed['mechdost-consent'] = CONSENT;
  const account = ACCOUNTS[c.auth];
  if (account)
    seed['mechdost-demo-session'] = JSON.stringify([
      { accountId: account, signedInAt: new Date(now).toISOString() },
    ]);
  if (c.state.data !== undefined)
    seed['mechdost-demo-accounts'] = JSON.stringify([customerWithSavedData(c.state.data)]);
  if (c.world === 'busy') for (const [k, v] of Object.entries(busyWorld(now))) seed[k] = JSON.stringify(v);
  // The busy world plus agent-delivered orders and jobs (`fixtures/delivery-world.ts`).
  if (c.world === 'delivery')
    for (const [k, v] of Object.entries({ ...busyWorld(now), ...deliveryWorld(now) }))
      seed[k] = JSON.stringify(v);
  // The busy world plus recently viewed, coins and saved vehicles/addresses (`fixtures/full-world.ts`).
  if (c.world === 'full') {
    for (const [k, v] of Object.entries({ ...busyWorld(now), ...fullWorld(now) }))
      seed[k] = JSON.stringify(v);
    if (c.state.data === undefined)
      seed['mechdost-demo-accounts'] = JSON.stringify([customerWithSavedData(FULL_WORLD_ADDRESSES)]);
  }
  if (c.world === 'cart') {
    seed['mechdost-cart'] = JSON.stringify(CART_WORLD.cart);
    seed['mechdost-compare'] = JSON.stringify(CART_WORLD.compare);
  }
  Object.assign(seed, trustSeed(c, now));
  const cart = c.state.cart;
  if (cart !== undefined) {
    const lines = CARTS[cart];
    if (!lines) throw new Error(`${c.id}: unknown cart state ${cart}`);
    seed['mechdost-cart'] = JSON.stringify(lines);
  }
  const qty = c.state.qty;
  if (qty !== undefined)
    seed['mechdost-cart'] = JSON.stringify([{ slug: PRODUCTS.castrol, qty: Number(qty) }]);
  const compare = c.state.compare;
  if (compare !== undefined) {
    if (!(compare in COMPARES)) throw new Error(`${c.id}: unknown compare state ${compare}`);
    const list = COMPARES[compare];
    if (list) seed['mechdost-compare'] = JSON.stringify(list);
    else delete seed['mechdost-compare'];
  }
  return seed;
}

/**
 * The first submit button the "errors" step presses. Enabled ones only: a disabled one (the quote chat's Send with
 * nothing typed) makes Playwright wait for it to turn on, which used up the 90 s test budget (QT-PAGES, 2026-11-16).
 */
export const SUBMIT_SELECTOR = 'form button[type="submit"]:visible:enabled';

interface TabScope {
  locator(selector: string): { count(): Promise<number>; click(): Promise<unknown> };
}

/**
 * The Admin -> Partners tab a row's `tab` state names. Many other rows have a `tab` state of their own (garage
 * flags, Ustaad feed and network tabs, workshop home), which their hooks open. Pressing a tab that does not exist
 * waited for the whole 90 s test budget (no action timeout), so 137 api-mode cases timed out on every run before
 * this check (audit 2026-11-30): press only when the page has it.
 */
export async function clickPartnersTab(scope: TabScope, tab: string): Promise<void> {
  const target = scope.locator(`#partners-tab-${tab}`);
  if ((await target.count()) > 0) await target.click();
}

export async function settle(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
  // Hydration first: a row that rewrites page text (the stress states) before React has attached would make React
  // report a text mismatch (#418). WebKit hydrates later than Chromium, which showed it on the iPhone run (2026-12-13).
  await page
    .waitForFunction(
      () => {
        const root = document.querySelector('main') ?? document.body;
        return Object.keys(root).some((k) => k.startsWith('__reactFiber'));
      },
      undefined,
      { timeout: 5_000 },
    )
    .catch(() => undefined);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

/** Opens disclosures, fills or submits forms, presses card actions — whatever the case's state names. */
export async function prepare(page: Page, c: AuditCase): Promise<string[]> {
  const notes: string[] = [];
  const scope = page.locator(c.scope).first();
  const open = c.state.open;
  if (open === 'first' || open === 'last' || open === 'all') {
    if (c.code === 'HOME-FAQ') {
      if (open === 'all')
        await page.evaluate((s) => {
          for (const d of document.querySelectorAll(`${s} details`)) d.setAttribute('open', '');
        }, c.scope);
      else await scope.locator('summary').first().click();
    } else if (c.code === 'SHOP-POPOVER') {
      const infos = page.locator('main article button[data-track^="product_info_"]');
      await (open === 'first' ? infos.first() : infos.nth(Math.max(0, (await infos.count()) - 1))).click();
    } else if (c.code === 'CHR-ACCOUNT-MENU') {
      await page.locator('header [data-track="header_account"]').click();
      // The menu is a lazy chunk: wait for it, so the audit never measures the gap between click and mount.
      await page.locator('header [role="menu"]').waitFor({ state: 'visible' });
    } else if (c.code === 'CHR-SEARCH' || c.code === 'CHR-SEARCH-ROADSIDE' || c.code === 'CHR-SEARCH-NAV') {
      // The desktop pill from 1024 px, the top-bar icon under it: both open the one modal <dialog> (2026-12-02).
      const pill = page.locator('[data-track="header_search"]');
      const desktop = await pill.isVisible();
      await (desktop ? pill : page.locator('[data-track="header_search_phone"]')).click();
      await page.locator('#header-search-panel').waitFor({ state: 'visible' });
      if (c.code === 'CHR-SEARCH-NAV') {
        const q = c.state.query ?? 'mechanic network';
        const typed = c.locale === 'hi' && q === 'mechanic network' ? 'मैकेनिक नेटवर्क' : q;
        await page.getByRole('combobox').fill(typed);
        await page.getByRole('option').first().waitFor({ state: 'visible' });
        if (q === 'mechanic network' || q === 'ustaad') {
          await page
            .locator('#header-search-panel [data-row-kind="page"]')
            .first()
            .waitFor({ state: 'visible' });
        }
        await page.getByRole('combobox').press('ArrowDown');
      }
      if (c.code === 'CHR-SEARCH-ROADSIDE') {
        // A breakdown word puts "Roadside help" on top of the suggestions (spec 22, 2026-11-24).
        await page.getByRole('combobox').fill(c.locale === 'hi' ? 'पंक्चर' : 'puncture');
        await page.getByRole('option').first().waitFor({ state: 'visible' });
      }
    } else if (c.code === 'ACC-MYGARAGE-ADD') {
      // "Add vehicle" sits in the top bar once a vehicle is parked; the sheet is a lazy chunk: wait for it.
      await page.locator('[data-track="garage_add_open"]').click();
      await page.locator(c.scope).waitFor({ state: 'visible' });
      if (c.state.pick === 'search') {
        await page.locator(`${c.scope} [role="combobox"]`).fill('splendor');
        await page.locator(`${c.scope} [role="option"]`).first().waitFor({ state: 'visible' });
      }
      if (c.state.pick === 'confirm') {
        await page.locator(`${c.scope} .g-tile`).first().click();
        await page.locator(`${c.scope} .g-add-foot`).waitFor({ state: 'visible' });
      }
    } else if (c.code === 'ACC-MYGARAGE-VEHICLES') {
      // The sheet is a lazy chunk behind "Manage vehicles": wait for it, never measure the gap before it mounts.
      await page.locator('[data-track="garage_manage_open"]').click();
      await page.locator(c.scope).waitFor({ state: 'visible' });
    } else if (c.code === 'LOGIN-SIGNUP-PHONE') {
      // "Create an account" opens the phone step; its +91 box is measured against the number field.
      await page.locator('[data-step-signup]').click();
      await page.locator('[data-phone-prefix]').waitFor({ state: 'visible' });
    } else if (c.code === 'CHR-ASSIST') {
      await page.locator('.assistant-launcher').click();
      // The panel is a lazy chunk: wait for it, so the audit never measures the gap between click and mount.
      await page.locator('#assistant-panel').waitFor({ state: 'visible' });
    }
  }
  const tab = c.state.tab;
  if (tab) await clickPartnersTab(scope, tab);
  const form = c.state.form;
  if (form === 'filled' || form === 'errors') {
    const root = page.locator('main');
    if (form === 'filled') {
      const fields = root.locator(
        // Read-only boxes (City and State filled from the PIN, decision 2026-12-06) are not typed into.
        'input[type="text"]:not([readonly]):visible, input[type="tel"]:visible, input[type="email"]:visible, input:not([type]):not([readonly]):visible, textarea:visible',
      );
      const n = await fields.count();
      for (let i = 0; i < n; i++) {
        const f = fields.nth(i);
        const type = (await f.getAttribute('type')) ?? 'text';
        const name =
          `${(await f.getAttribute('name')) ?? ''} ${(await f.getAttribute('id')) ?? ''}`.toLowerCase();
        const value = filledFieldValue(type, name, c.locale);
        await f.fill(value, { timeout: 3_000 }).catch(() => notes.push(`could not fill field ${String(i)}`));
      }
    } else {
      const submit = root.locator(SUBMIT_SELECTOR).first();
      if ((await submit.count()) > 0)
        await submit.click({ timeout: 3_000 }).catch(() => notes.push('submit not clickable'));
      else notes.push('no enabled submit button found');
    }
  }
  const action = c.state.action;
  if (action && action !== 'none') {
    const card = (slug: string) => page.locator(`main article:has(a[data-track="product_${slug}"])`);
    const lub = card(PRODUCTS.castrol);
    if (action === 'lamp-off') {
      // My Garage bay (2026-12-02): the pull-cord lamp switches the bay to its lamp-off look (aria-pressed false).
      const lamp = page.locator('.gb-lamp');
      await lamp.click({ timeout: 3_000 }).catch(() => notes.push('garage lamp not clickable'));
      if ((await lamp.getAttribute('aria-pressed')) !== 'false') notes.push('garage lamp did not switch off');
      // Pull cord (8A, 2026-12-04): the bay's look follows the 120 ms tug and the 420 ms spring back; shoot it settled.
      await page
        .locator('section.gb[data-off]')
        .waitFor({ timeout: 3_000 })
        .catch(() => notes.push('garage bay did not show the lamp-off look'));
      await page.waitForTimeout(500);
    } else if (action === 'theme-toggle') {
      // Theme switch (founder 2026-12-01): pressing flips <html data-theme> at once (no reload); again flips back.
      const before = await page.evaluate(() => document.documentElement.dataset.theme ?? '');
      const sw = page.locator('[data-track$="_theme_toggle"]:visible').first();
      await sw.click({ timeout: 3_000 }).catch(() => notes.push('theme switch not clickable'));
      const flipped = await page.evaluate(() => document.documentElement.dataset.theme ?? '');
      if (flipped === before) notes.push('theme switch did not change html[data-theme]');
      await sw.click({ timeout: 3_000 }).catch(() => notes.push('theme switch not clickable (2nd)'));
      const back = await page.evaluate(() => document.documentElement.dataset.theme ?? '');
      if (back !== before) notes.push('theme switch did not flip back');
    } else if (action === 'compare-other' || action === 'start-new') {
      await lub.locator('input[type="checkbox"][data-compare-toggle]').click();
      // The tray asks (compare redesign 2026-11-14): "Start new" is the question's first button.
      if (action === 'start-new')
        await page.locator('[data-compare-tray] [role="dialog"] button').first().click();
    } else if (action === 'add') {
      await card(PRODUCTS.motul).locator('[data-slot="add-to-cart"]').first().click();
    } else if (action === 'inc' || action === 'dec-remove') {
      const part: 'inc' | 'dec' = action === 'inc' ? 'inc' : 'dec';
      const times = action === 'inc' ? 1 : 2;
      for (let i = 0; i < times; i++) {
        const ok = await page.evaluate(markStepper, { scope: c.scope, slug: PRODUCTS.castrol, part });
        if (!ok) {
          notes.push(`no stepper to press (${part})`);
          break;
        }
        await page.locator('[data-sa-target]').click();
      }
    }
    await settle(page);
  }
  return notes;
}

/** Stepper interaction cases: hover, keyboard focus or press one part, measure while it holds. */
async function interact(page: Page, c: AuditCase, run: (label: string) => Promise<void>): Promise<string[]> {
  const notes: string[] = [];
  const interaction = c.state.interaction;
  if (!interaction || interaction === 'none') return notes;
  const part: 'inc' | 'dec' = interaction.endsWith('-dec') ? 'dec' : 'inc';
  const slug = c.state.surface === 'card' ? PRODUCTS.castrol : null;
  const scope = c.state.surface === 'cart' ? 'main [role="group"]' : c.scope;
  const marked = await page.evaluate(markStepper, { scope: slug ? c.scope : scope, slug, part });
  if (!marked) {
    notes.push('stepper not found');
    return notes;
  }
  const target = page.locator('[data-sa-target]');
  await target.evaluate(centre);
  const disabled = await target.isDisabled();
  if (interaction.startsWith('hover')) {
    await target.hover({ force: disabled });
  } else if (interaction.startsWith('focus')) {
    if (disabled) {
      notes.push('control disabled at this quantity: focus not possible (by design)');
      return notes;
    }
    await target.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
  } else if (interaction === 'active-inc') {
    await target.hover({ force: disabled });
    await page.mouse.down();
  }
  await page.evaluate(() => {
    document.querySelector('[data-sa-target]')?.setAttribute('data-sa-focus', '');
  });
  await run(`while ${interaction}`);
  if (interaction === 'active-inc') {
    await page.mouse.move(0, 0);
    await page.mouse.up();
  }
  await page.evaluate(() => {
    document.querySelector('[data-sa-focus]')?.removeAttribute('data-sa-focus');
  });
  return notes;
}

/**
 * Review screenshots (`STATE_AUDIT_SHOTS=<folder>`): a viewport picture of the case as the audit saw it, scrolled the
 * way a visitor would be (scroll rows 250 px down, card rows to the first card, footer rows to the foot). Off unless
 * the variable is set; used to show the user a change before it ships.
 */
async function takeReviewShot(page: Page, c: AuditCase): Promise<void> {
  const dir = process.env.STATE_AUDIT_SHOTS;
  if (!dir) return;
  const scrollTo = (y: number | 'end') =>
    page.evaluate((to) => {
      window.scrollTo(0, to === 'end' ? document.body.scrollHeight : to);
    }, y);
  if (c.code.endsWith('SCROLL')) await scrollTo(250);
  else if (c.code === 'CHR-FOOTER') await scrollTo('end');
  else if ((await page.locator('main article').count()) > 0)
    await page.locator('main article').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${dir}/${c.id}.png` });
}

/** One JSON file per row next to the report: counts and findings per consistency rule (summary script totals them). */
function writeConsistency(info: TestInfo, c: AuditCase, fs: readonly ConsistencyFinding[]): void {
  const dir = process.env.STATE_AUDIT_CONSISTENCY ?? 'test-results/consistency';
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${c.id.replace(/[^A-Za-z0-9_-]+/g, '_')}-${String(info.workerIndex)}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      id: c.id,
      path: c.path,
      state: describeCase(c),
      counts: countByRule(fs),
      findings: fs.slice(0, 200),
    }),
  );
}

const summarise = (fs: readonly Finding[]) => {
  const counts = new Map<string, number>();
  for (const f of [...fs].sort((a, b) => a.severity.localeCompare(b.severity))) {
    const k = `${f.severity} ${f.rule}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].map(([k, n]) => `${k} ×${String(n)}`).join('; ');
};

/**
 * What the API-mode audit adds to a case (`api-mode/`): the mocked API and session, the extra stored state, and the
 * page set-up the real-mode screens need. Absent for the demo audit.
 */
export interface ApiHooks {
  /** `own`: answers of the test itself, asked before the row's (the real-build specs in `e2e/real/`). */
  install(
    page: Page,
    c: AuditCase,
    now: number,
    own?: readonly Mock[],
  ): Promise<{ list: string[]; expectsErrors: boolean }>;
  seed(c: AuditCase, now: number): Record<string, string>;
  prepare(page: Page, c: AuditCase): Promise<string[]>;
}

export async function runCase(page: Page, base: AuditCase, info: TestInfo, api?: ApiHooks): Promise<void> {
  // STATE_AUDIT_FIT=1366x768 runs the row at that window (fit.ts); otherwise the row's own width and the default height.
  const fitVp = parseFitViewport(process.env.STATE_AUDIT_FIT);
  const c: AuditCase = fitVp ? { ...base, width: fitVp.w } : base;
  const allowKnown = process.env.STATE_AUDIT_KNOWN === 'allow';
  const now = Date.now();
  await page.setViewportSize({ width: c.width, height: fitVp ? fitVp.h : defaultHeight(c.width, c.code) });
  // The saved theme is the opposite of the system one, so a lost choice shows; reduced motion measures the
  // final state of every transition (T7).
  await page.emulateMedia({ colorScheme: c.theme === 'light' ? 'dark' : 'light', reducedMotion: 'reduce' });
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  // A seeded staff session has not signed in, so the hint the server reads for `/admin` is set here (2026-12-22).
  if (c.auth === 'admin' || c.state.staff === 'expired') await setStaffHint(page);
  const apiState = api ? await api.install(page, c, now) : null;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !isBlockedOriginNoise(m.text(), m.location().url))
      errors.push(`console: ${m.text().slice(0, 200)} @ ${m.location().url}`);
  });
  page.on('response', (r) => {
    if (r.url().startsWith('http://localhost') && r.status() >= 400)
      errors.push(`${String(r.status())} ${r.url()}`);
  });
  await page.addInitScript(
    (seed: Record<string, string>) => {
      if (window.localStorage.getItem('mechdost-e2e-seeded') === '1') return;
      window.localStorage.setItem('mechdost-e2e-seeded', '1');
      for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
    },
    { ...seedFor(c, now), ...api?.seed(c, now) },
  );

  const url = localised(c.path, c.locale);
  await page.goto(url);
  await settle(page);
  // API screens first open what the case names (a refund, a shop), then the shared form step fills or submits.
  const notes = api ? await api.prepare(page, c) : [];
  notes.push(...(await prepare(page, c)));
  // A component that appears after hydration (the compare hint, the admin edit bar) can take WebKit a moment longer.
  await page
    .locator(c.scope)
    .first()
    .waitFor({ state: 'attached', timeout: 4_000 })
    .catch(() => undefined);
  if (c.state.stress && c.state.stress !== 'none') {
    // Boundaries below the fold hydrate lazily and WebKit is slower at it: rewriting their text first makes React report a
    // hydration text mismatch (#418) that is the row's own doing, not the page's (2026-12-13, iPhone run).
    if (isWebkitRun()) await page.waitForTimeout(2_500);
    await page.evaluate(applyStress, { scope: c.scope, stress: c.state.stress, locale: c.locale });
  }

  const findings: Finding[] = [];
  // STATE_AUDIT_CHECKS=rowalign: run only the listed checks (a fast crawl of one rule across every row).
  const only = (process.env.STATE_AUDIT_CHECKS ?? '').split(',').filter(Boolean);
  const has = (k: string) =>
    (c.checks as readonly string[]).includes(k) && (only.length === 0 || only.includes(k));
  // The privacy banner hides the compare tray below 1024 px until it is answered (decision 2026-11-14): by design.
  const trayWaits =
    c.code === 'SHOP-TRAY' &&
    trayHiddenByBanner({
      consentOpen: c.state.consent === 'open',
      width: c.width,
      compare: COMPARES[c.state.compare ?? 'none']?.slugs.length ?? 0,
    });
  const domRules = [
    'present',
    'inside',
    'overlap',
    'covered',
    'launcher',
    'clipped',
    'aligned',
    'tap',
    'hscroll',
    'offphoto',
    'scroll',
    'adminhead',
  ].filter((k) => has(k) && !(trayWaits && k === 'present'));
  const localRules = ['inside', 'overlap', 'covered'].filter(has);
  const local = async (label: string) => {
    if (localRules.length === 0) return;
    const fs = await page.evaluate(auditDom, {
      scope: c.scope,
      rules: localRules,
      align: [],
      ignore: IGNORE,
      local: true,
      scan: false,
    });
    for (const f of fs) findings.push({ ...f, detail: `${label}: ${f.detail}` });
  };

  // Interaction cases measure while the pointer or focus holds.
  notes.push(...(await interact(page, c, local)));

  const fitOnly = process.env.STATE_AUDIT_FIT_ONLY === '1';
  // Fit layer (fit.ts): open layers inside the window, no sideways scroll, nothing cut, no bar over a control.
  {
    const facts = await page.evaluate(collectFitFacts, { scope: c.scope, cta: true });
    const fit = analyseFit(facts);
    notes.push(
      `fit ${String(facts.viewport.w)}x${String(facts.viewport.h)}: ${String(facts.layers.length)} open layers, ${String(facts.layers.reduce((n, l) => n + l.actions.length, 0))} controls in them`,
    );
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    const seen = new Set<string>();
    for (const f of fit) {
      const key = `${f.rule}|${f.where}`;
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push({ rule: f.rule, severity: f.severity, where: f.where, detail: f.detail });
    }
  }

  if (fitOnly) {
    // STATE_AUDIT_FIT_ONLY=1: open the layer, run the fit rules only (fast matrix runs); skip every other check.
    for (const n of notes.filter((x) => x.startsWith('fit ')))
      info.annotations.push({ type: 'fit', description: n });
    const shot = info.outputPath('fit.png');
    if (findings.some((f) => f.severity === 'P1')) await page.screenshot({ path: shot });
    await info.attach('fit-findings', {
      body: JSON.stringify({ id: c.id, state: describeCase(c), vp: fitVp, notes, findings }, null, 2),
      contentType: 'application/json',
    });
    expect(
      findings.filter((f) => f.severity === 'P1').length,
      [
        `${c.id} · ${describeCase(c)}`,
        ...findings.map((f) => `${f.severity} ${f.rule} · ${f.where} · ${f.detail}`),
      ].join('\n'),
    ).toBe(0);
    return;
  }

  // Whole-component measurement.
  findings.push(
    ...(await page.evaluate(auditDom, {
      scope: c.scope,
      rules: domRules,
      align: c.align,
      ignore: IGNORE,
      local: false,
      scan: true,
    })),
  );
  // The seeded views must render the account's "Recently viewed" block (the founder's overlap photo, 2026-12-01).
  if (c.code === 'ACC-OVERVIEW-FULL' && (await page.locator('[data-reco-surface="account"]').count()) === 0)
    findings.push({
      rule: 'present',
      severity: 'P0',
      where: c.scope,
      detail: 'the seeded world must render "Recently viewed" under the overview',
    });
  if (c.mustShow && (await page.locator(c.scope).filter({ hasText: c.mustShow }).count()) === 0)
    findings.push({ rule: 'present', severity: 'P0', where: c.scope, detail: `must show "${c.mustShow}"` });

  // Consistency layer (consistency.ts): paired-align fails the row (P1); the c-* rules are P2 notes written to a file
  // per row that `scripts/state-audit-consistency-summary.mjs` totals.
  const focusRings: FocusFact[] = [];
  const consistency: ConsistencyFinding[] = [];
  const wantsConsistency = has('paired') || has('consistency') || has('rowalign');
  if (wantsConsistency) {
    const facts = await page.evaluate(collectConsistencyFacts, { scope: c.scope, max: 3000 });
    const all = analyseConsistency(facts, [], loadTokens(), c.theme);
    consistency.push(...all.filter((f) => (f.rule === 'paired-align' ? has('paired') : has('consistency'))));
  }

  // c-row-align (founder 2026-12-10): sibling cards in one row start titles, bodies, prices and actions together.
  if (has('rowalign'))
    consistency.push(...rowAlign(await page.evaluate(collectRowFacts, { scope: c.scope })));

  if (has('sync'))
    for (const p of [
      ...(await page.evaluate(syncFacts)),
      ...compareProblems(await page.evaluate(compareFacts)),
    ])
      findings.push({ rule: 'sync', severity: 'P0', where: 'store', detail: p });

  // Hover sweep: every kind of control once, then more up to the cap.
  if (c.sweep > 0 && localRules.length > 0) {
    const n = await page.evaluate(markControls, { scope: c.scope, max: c.sweep, ignore: IGNORE });
    for (let i = 0; i < n; i++) {
      const el = page.locator(`[data-sa-i="${String(i)}"]`);
      const name =
        (await el.getAttribute('aria-label')) ?? ((await el.textContent()) ?? '').trim().slice(0, 30);
      try {
        await el.evaluate(centre);
        // Under an open dialog, popover or viewer the control cannot be reached, and nothing is wrong.
        if (await el.evaluate(behindOpenLayer)) continue;
        await el.hover({ timeout: 2_000 });
      } catch (e) {
        const msg = (e instanceof Error ? e.message : String(e))
          .split('\n')
          .find((l) => /intercepts|outside|not visible|detached/.test(l));
        if (msg?.includes('intercepts'))
          findings.push({
            rule: 'covered',
            severity: 'P0',
            where: name,
            detail: `cannot hover: ${msg.trim()}`,
          });
        continue;
      }
      await el.evaluate((node) => {
        node.setAttribute('data-sa-focus', '');
      });
      await local(`while hovering "${name}"`);
      await el.evaluate((node) => {
        node.removeAttribute('data-sa-focus');
      });
    }
    await page.mouse.move(0, 0);
  }

  // Keyboard focus sweep: Tab through the component, every stop needs a visible, unclipped ring.
  if (has('focus')) {
    await page.evaluate(rememberShadows, { scope: c.scope });
    const started = await page.evaluate((s) => {
      const root = document.querySelector<HTMLElement>(s);
      if (!root) return false;
      // Focus the component root itself (kept focusable for the rest of this test), so the first Tab lands on
      // its first control with keyboard modality (:focus-visible).
      if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
      root.focus({ preventScroll: true });
      return true;
    }, c.scope);
    const max = Math.max(8, c.sweep);
    for (let i = 0; started && i < max; i++) {
      await page.keyboard.press('Tab');
      // Reduced motion (set above) makes every transition 0.01 ms, but a transition still starts on the next frame: a
      // field's border colour reads as the resting colour until then (2026-12-13), so wait two frames before measuring.
      await page.evaluate(
        () =>
          new Promise<void>((r) => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                r();
              });
            });
          }),
      );
      const f = await page.evaluate(focusFacts, { scope: c.scope });
      if (!f.inScope) break;
      if (has('consistency')) {
        const ring = await page.evaluate(readFocusRing);
        if (ring) focusRings.push(ring);
      }
      if (!f.visible)
        findings.push({
          rule: 'focus',
          severity: 'P1',
          where: f.where,
          detail: 'no visible focus ring',
          box: f.box ?? undefined,
        });
      else if (f.ringClipped > 2)
        findings.push({
          rule: 'focus-clipped',
          severity: 'P2',
          where: f.where,
          detail: `focus ring cut by ${String(f.ringClipped)} px by a container`,
          box: f.box ?? undefined,
        });
      if (i < 6) {
        await page.evaluate(() => document.activeElement?.setAttribute('data-sa-focus', ''));
        await local(`while focused on ${f.where}`);
        await page.evaluate(() => document.activeElement?.removeAttribute('data-sa-focus'));
      }
    }
  }

  if (focusRings.length > 0) consistency.push(...focusRing(focusRings, loadTokens(), c.theme));
  // The same element repeats across widths and states: one finding per rule, element and message.
  const gated = new Set<string>();
  for (const f of consistency) {
    const key = `${f.rule}|${f.where}|${f.detail}`;
    if (f.severity !== 'P1' || gated.has(key)) continue;
    gated.add(key);
    findings.push({ rule: f.rule, severity: 'P1', where: f.where, detail: f.detail });
  }
  if (wantsConsistency) writeConsistency(info, c, consistency);

  // Scroll sweep (scroll-sweep.ts): sticky and fixed panels against the content they pass over, and the grid column
  // a sticky item must own. Bounded: at most 8 positions, none for short pages.
  if (has('sweep')) {
    const sweep: SweepFinding[] = [];
    const size = await page.evaluate(() => ({
      page: document.documentElement.scrollHeight,
      view: window.innerHeight,
    }));
    const positions = sweepPositions(size.page, size.view);
    if (positions.length > 0) {
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      const first = await page.evaluate(collectSweepFacts, { grids: true, max: 1500 });
      sweep.push(...analyseGridLeak(first.grids));
      for (const [i, y] of positions.entries()) {
        await page.evaluate(async (to) => {
          window.scrollTo(0, to);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        }, y);
        const at = (await page.evaluate(collectSweepFacts, { grids: false, max: 1500 })).facts;
        sweep.push(...analyseSweep({ ...at, atEnd: i === positions.length - 1 }));
      }
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
    }
    for (const f of sweep)
      findings.push({ rule: f.rule, severity: f.severity, where: f.where, detail: f.detail });
  }

  // Page end (page-end.ts): no stray room under the last content, rails keep their column, bottom bars do not lift.
  if (has('pageend')) {
    const facts = await page.evaluate(collectPageEndFacts);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    for (const f of analysePageEnd(facts))
      findings.push({ rule: f.rule, severity: f.severity, where: f.where, detail: f.detail });
  }

  if (has('axe')) {
    // From the top of the page: a sticky side bar that has slid under the sticky header at the end of a scan is not
    // a target a visitor can use there (axe counts the header over it as an overlap; triage 2026-11-16, ACC-COINS).
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    const result = await new AxeBuilder({ page })
      .include(c.scope)
      .exclude(IGNORE)
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
      .catch(() => null);
    // axe measures target size against the page painted beneath a top-layer popover or dialog (the tab bar "covers" the
    // popover's own button: elementFromPoint says it does not). Such a node is not a finding (2026-12-13).
    const violations: NonNullable<typeof result>['violations'] = [];
    for (const v of result?.violations ?? []) {
      if (v.id !== 'target-size') {
        violations.push(v);
        continue;
      }
      const inTop = await page.evaluate(
        (sels) =>
          sels.map(
            (q) => document.querySelector(q)?.closest('[popover]:popover-open, dialog[open]') !== null,
          ),
        v.nodes.map((n) => String(n.target[n.target.length - 1] ?? '')),
      );
      if (inTop.some((x) => !x)) violations.push(v);
    }
    for (const v of violations)
      findings.push({
        rule: `axe:${v.id}`,
        severity: v.impact === 'critical' || v.impact === 'serious' ? 'P1' : 'P2',
        where: v.nodes[0]?.target.join(' ') ?? c.scope,
        detail: `${v.help} (${String(v.nodes.length)} nodes)`,
      });
  }

  if (has('hindi') && c.locale === 'hi') {
    const text = (await page.evaluate(scopeText, { scope: c.scope })).join('\n');
    const words = latinOffenders(
      withoutEcho(text, echoedWords(c.path, c.state.query ? [c.state.query] : [])),
    );
    if (words.length > 0)
      findings.push({
        rule: 'hindi',
        severity: 'P1',
        where: c.scope,
        detail: `English on /hi: ${words.slice(0, 12).join(', ')}`,
      });
  }

  // Panels opened by a button can be closed (clicks the openers, so it runs after the measurements).
  if (has('dismiss')) findings.push(...(await dismissCheck(page, c.scope)));

  if (has('pinned')) findings.push(...(await pinnedCheck(page)));

  // Last: the walk leaves the page.
  if (has('nav')) findings.push(...(await navCheck(page, c)));

  for (const p of apiState?.list ?? [])
    findings.push({ rule: 'api-mock', severity: 'P0', where: 'mock API', detail: p });

  // Error statuses the case asks for make the browser log "Failed to load resource": not a finding.
  const consoleErrors = apiState?.expectsErrors
    ? errors.filter((e) => !e.includes('Failed to load resource'))
    : errors;
  if (has('console'))
    for (const e of consoleErrors)
      findings.push({ rule: 'console', severity: 'P1', where: 'page', detail: e });

  // Report.
  const known: Finding[] = [];
  const failing: Finding[] = [];
  const notesOnly: Finding[] = [];
  for (const f of findings) {
    if (f.severity === 'P2') notesOnly.push(f);
    else if (allowKnown && knownIssueFor(c, f)) known.push(f);
    else failing.push(f);
  }
  const summary = summarise([...failing, ...notesOnly]);
  await takeReviewShot(page, c);
  await info.attach('state-audit-summary', { body: summary, contentType: 'text/plain' });
  await info.attach('state-audit-findings', {
    body: JSON.stringify({ id: c.id, state: describeCase(c), url, notes, findings }, null, 2),
    contentType: 'application/json',
  });
  for (const f of notesOnly.slice(0, 10))
    info.annotations.push({ type: `P2 ${f.rule}`, description: `${f.where}: ${f.detail}` });
  for (const f of known.slice(0, 10))
    info.annotations.push({ type: 'known issue', description: `${f.rule} ${f.where}: ${f.detail}` });

  if (failing.length > 0) {
    const boxes = failing.map((f) => f.box).filter((b): b is Box => b !== undefined);
    await page.evaluate(paintFindings, boxes);
    const first = boxes[0];
    if (first)
      await page.evaluate((y) => {
        window.scrollTo(0, Math.max(0, y - 120));
      }, first.y);
    const path = info.outputPath('state-audit-failure.png');
    await page.screenshot({ path, fullPage: false });
    await info.attach('state-audit-failure', { path, contentType: 'image/png' });
  }
  const message = [
    `${c.id} · ${describeCase(c)}`,
    ...notes.map((n) => `note: ${n}`),
    ...failing.slice(0, 40).map((f) => `${f.severity} ${f.rule} · ${f.where} · ${f.detail}`),
    ...(failing.length > 40
      ? [`... and ${String(failing.length - 40)} more (see the consistency file)`]
      : []),
  ].join('\n');
  expect(failing.length, message).toBe(0);
}
