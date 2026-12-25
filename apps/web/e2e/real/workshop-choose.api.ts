/**
 * "Let MechDost choose" on /workshops (spec 06, founder 2026-12-25): a pop-up from every place that offers it, offered once,
 * nothing typed is lost, Back closes it, and what is sent is what the old form sent.
 */
import type { Page } from '@playwright/test';
import { NearbyWorkshopsDto, ServiceRequestCreatedDto } from '@mechdost/shared/service-api';
import en from '../../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import { axe } from '../helpers/axe.ts';
import type { Mock, MockCtx } from '../state-audit/api-mode/mock-api.ts';
import { expect, test } from './open.ts';

const ROW = 'API-SVC-HOMEFIND';
const CODE = 'SR-RPR-2026-7M2P9X';
const nearby = (workshops: unknown[]): Mock => ({
  method: 'GET',
  path: /^\/workshops$/,
  schema: NearbyWorkshopsDto,
  reply: () => ({ body: { origin: { lat: 21.2514, lng: 81.6296 }, workshops } }),
});
const NOBODY = [nearby([])];

/** What the form sent, and the API's answers in turn. */
function requests(...answers: ('sent' | 'AUTH_REQUIRED' | 'SERVICE_NO_WORKSHOP_NEARBY')[]) {
  const sent: unknown[] = [];
  const mock: Mock = {
    method: 'POST',
    path: /^\/service-requests$/,
    schema: ServiceRequestCreatedDto,
    reply: (ctx: MockCtx) => {
      sent.push(ctx.body);
      const a = answers[sent.length - 1] ?? 'sent';
      if (a === 'sent') return { status: 201, body: { code: CODE, status: 'needs_routing', version: 1 } };
      return { status: a === 'AUTH_REQUIRED' ? 401 : 422, code: a };
    },
  };
  return { sent, mock };
}

const dialog = (page: Page) => page.getByRole('dialog');
const pinOf = (page: Page) => page.locator('#finder-pin');
const emptyButton = (page: Page) => page.locator('[data-track="finder_empty_let_mechdost_choose"]');
const cardButton = (page: Page) => page.locator('[data-track="finder_let_mechdost_choose"]');
/** By their ids: while a list is open, its label names both the field and the list. */
const makeField = (page: Page) => dialog(page).locator('input[id$="-make"]');
const modelField = (page: Page) => dialog(page).locator('input[id$="-model"]');

async function pickVehicle(page: Page) {
  const d = dialog(page);
  await makeField(page).fill('Honda');
  await d.getByRole('option', { name: 'Honda', exact: true }).click();
  await modelField(page).fill('Activa');
  await d.getByRole('option', { name: /Activa 6G/ }).click();
}
async function fill(page: Page) {
  await pickVehicle(page);
  await dialog(page).getByLabel('What does the vehicle need?').fill('Noise from the front brakes');
  await dialog(page).getByLabel('Preferred time').selectOption('evening');
  await dialog(page).getByLabel('I need pickup and drop').check();
}

test('nothing found: one offer, and it opens over the page with the PIN filled in', async ({
  page,
  open,
}) => {
  await open({ role: 'customer', path: '/workshops', row: ROW, own: NOBODY });
  // Before a search the card makes the offer.
  await expect(cardButton(page)).toBeVisible();
  await pinOf(page).fill('492001');
  await expect(page.getByRole('heading', { name: 'Workshops near you are joining soon' })).toBeVisible();
  // Founder 2026-12-25: "why is this there twice".
  await expect(cardButton(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Let MechDost choose' })).toHaveCount(0);
  await expect(page.locator('#finder').getByText('Let MechDost choose')).toHaveCount(1);

  const button = emptyButton(page);
  await button.scrollIntoViewIfNeeded();
  const at = await page.evaluate(() => window.scrollY);
  await button.click();
  await expect(dialog(page)).toBeVisible();
  await expect(page).toHaveURL(/\/workshops\?choose=1$/);
  await expect(dialog(page).getByRole('heading', { name: 'Let MechDost choose' })).toBeFocused();
  await expect(dialog(page).getByLabel('PIN code where the vehicle is')).toHaveValue('492001');
  // The three vehicle types stand on one line.
  const tops = await dialog(page)
    .locator('label:has(input[type="radio"])')
    .evaluateAll((all) => all.map((x) => Math.round(x.getBoundingClientRect().top)));
  expect(tops).toHaveLength(3);
  expect(new Set(tops).size).toBe(1);
  // The button is there without scrolling, and the page behind stands still.
  await expect(dialog(page).getByRole('button', { name: 'Send request' })).toBeInViewport({ ratio: 1 });
  await page.mouse.move(4, 4);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.scrollY)).toBe(at);
});

test('searching again keeps what was found on the page: no offer comes and goes, nothing jumps', async ({
  page,
  open,
}) => {
  let asked = 0;
  const slow: Mock = {
    method: 'GET',
    path: /^\/workshops$/,
    schema: NearbyWorkshopsDto,
    reply: () => ({
      body: { origin: { lat: 21.2514, lng: 81.6296 }, workshops: [] },
      ...((asked += 1) > 1 && { delayMs: 2000 }),
    }),
  };
  await open({ role: 'customer', path: '/workshops', row: ROW, own: [slow] });
  await pinOf(page).fill('492001');
  await expect(emptyButton(page)).toBeVisible();
  const top = () => emptyButton(page).evaluate((b) => b.getBoundingClientRect().top + window.scrollY);
  const before = await top();
  await pinOf(page).fill('492004');
  await expect(page.locator('#finder').getByText(en.workshop.api_finderLoading)).toBeVisible();
  await expect(emptyButton(page)).toBeVisible();
  await expect(cardButton(page)).toHaveCount(0);
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
  await expect(page.getByText('No workshops match')).toBeVisible();
  expect(asked).toBe(2);
});

test('closed by mistake, nothing typed is lost; Back closes it, and the focus returns', async ({
  page,
  open,
}) => {
  await open({ role: 'customer', path: '/workshops', row: ROW, own: NOBODY });
  await pinOf(page).fill('492001');
  await emptyButton(page).click();
  await fill(page);
  const kept = async () => {
    await expect(dialog(page).getByLabel('What does the vehicle need?')).toHaveValue(
      'Noise from the front brakes',
    );
    await expect(modelField(page)).toHaveValue(/Activa 6G/);
    await expect(dialog(page).getByLabel('Preferred time')).toHaveValue('evening');
    await expect(dialog(page).getByLabel('I need pickup and drop')).toBeChecked();
  };
  for (const close of [
    () => dialog(page).getByRole('button', { name: 'Close', exact: true }).click(),
    () => page.keyboard.press('Escape'),
    () => page.mouse.click(5, 5),
    () => page.goBack(),
  ]) {
    await close();
    await expect(dialog(page)).toBeHidden();
    await expect(page).toHaveURL(/\/workshops$/);
    await expect(emptyButton(page)).toBeFocused();
    await emptyButton(page).click();
    await kept();
  }
  // Another page and back, and a reload: what the browser tab keeps.
  await page.reload();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByLabel('What does the vehicle need?')).toHaveValue(
    'Noise from the front brakes',
  );
  await expect(dialog(page).getByLabel('Preferred time')).toHaveValue('evening');
});

test('Escape closes an open list first, and only then the pop-up', async ({ page, open }) => {
  await open({ role: 'customer', path: '/workshops?choose=1', row: ROW, own: NOBODY });
  await makeField(page).fill('Hon');
  await expect(dialog(page).getByRole('option', { name: 'Honda', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page).getByRole('listbox')).toHaveCount(0);
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
});

test('"Describe the problem" opens it where the visitor is, without a service filled in', async ({
  page,
  open,
}) => {
  await open({ role: 'customer', path: '/workshops', row: ROW, own: NOBODY });
  await page.getByRole('button', { name: 'Car', exact: true }).click();
  const bar = page.getByRole('button', { name: 'Describe the problem' });
  await bar.scrollIntoViewIfNeeded();
  const at = await page.evaluate(() => window.scrollY);
  await bar.click();
  await expect(dialog(page).getByRole('heading', { name: 'Describe the problem' })).toBeFocused();
  await expect(page).toHaveURL(/describe=1/);
  await expect(dialog(page).getByLabel('What does the vehicle need?')).toHaveValue('');
  await expect(dialog(page).getByRole('radio', { name: /4W/ })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(bar).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(at);
});

test('a shared link opens it, and closing stays on the page', async ({ page, open }) => {
  await open({ role: 'out', path: '/workshops?describe=1', row: ROW, own: NOBODY });
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page).toHaveURL(/\/workshops$/);
  // No button opened it, so the focus goes to the page's own offer and not to the top of the page.
  await expect(cardButton(page)).toBeFocused();
});

test('on a phone held sideways the whole sheet scrolls, down to the button', async ({ page, open }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await open({ role: 'customer', path: '/workshops?choose=1', row: ROW, own: NOBODY });
  const send = dialog(page).getByRole('button', { name: 'Send request' });
  await expect(send).not.toBeInViewport();
  await dialog(page).getByLabel('PIN code where the vehicle is').hover();
  await page.mouse.wheel(0, 2000);
  await expect(send).toBeInViewport({ ratio: 1 });
});

test('after a service was picked the offer stands on top and names the service', async ({ page, open }) => {
  await open({ role: 'customer', path: '/workshops?service=battery&vehicle=4W', row: ROW });
  await pinOf(page).fill('492001');
  await expect(page.locator('#workshop-home-garage-1')).toBeVisible();
  await expect(cardButton(page)).toHaveCount(1);
  const above = await cardButton(page).evaluate(
    (b) =>
      b.getBoundingClientRect().top <
      (document.getElementById('workshop-home-garage-1')?.getBoundingClientRect().top ?? 0),
  );
  expect(above).toBe(true);
  await cardButton(page).click();
  await expect(dialog(page).getByLabel('What does the vehicle need?')).toHaveValue('Battery');
});

test('what is missing is said at the field; then it is sent, once, and the outcome stands in the pop-up', async ({
  page,
  open,
}) => {
  const r = requests('SERVICE_NO_WORKSHOP_NEARBY', 'sent');
  await open({ role: 'customer', path: '/workshops', row: ROW, own: [r.mock, ...NOBODY] });
  await pinOf(page).fill('492001');
  await emptyButton(page).click();
  const send = dialog(page).getByRole('button', { name: 'Send request' });
  await send.click();
  const concern = 'Describe the problem in a few words.';
  await expect(dialog(page).getByText(concern)).toBeVisible();
  expect(r.sent).toEqual([]);
  // The focus stands in the first wrong field, which is read with its reason.
  const make = makeField(page);
  await expect(make).toBeFocused();
  await expect(make).toHaveAccessibleDescription(/^Choose the make and model/);
  await fill(page);
  await expect(dialog(page).getByText(concern)).toHaveCount(0); // corrected, so no longer called wrong
  await send.click();
  await expect(dialog(page).getByLabel('PIN code where the vehicle is')).toBeFocused();
  await send.click();
  await expect(dialog(page).getByRole('heading', { name: 'Request sent' })).toBeFocused();
  await expect(dialog(page).getByText(CODE)).toBeVisible();
  expect(r.sent).toHaveLength(2);
  expect(r.sent[1]).toEqual({
    workshopSlug: null,
    vehicleType: '2W',
    vehicle: expect.stringContaining('Activa 6G'),
    vehicleMakeId: expect.any(String),
    vehicleModelId: expect.any(String),
    vehicleCustom: false,
    vehicleMakeName: 'Honda',
    vehicleModelName: 'Activa 6G',
    serviceKeys: [],
    concern: 'Noise from the front brakes',
    pincode: '492001',
    lat: null,
    lng: null,
    preferredDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    preferredSlot: 'evening',
    pickup: true,
  });
  // One next step; Back from the request does not show an empty form.
  await expect(dialog(page).getByRole('link')).toHaveCount(1);
  await expect(dialog(page).getByRole('link', { name: 'See my request' })).toHaveAttribute(
    'href',
    `/service/${CODE}?new=1`,
  );
  await dialog(page).getByRole('button', { name: 'Close', exact: true }).click();
  await emptyButton(page).click();
  await expect(dialog(page).getByLabel('What does the vehicle need?')).toHaveValue('');
});

test('signed out: the request waits for the sign-in, which comes back to the open form', async ({
  page,
  open,
}) => {
  const r = requests('AUTH_REQUIRED');
  await open({
    role: 'out',
    path: '/workshops?service=battery&vehicle=2W',
    row: ROW,
    own: [r.mock, ...NOBODY],
  });
  await pinOf(page).fill('492001');
  await emptyButton(page).click();
  await fill(page);
  await dialog(page).getByRole('button', { name: 'Send request' }).click();
  const signIn = dialog(page).getByRole('alert').getByRole('link', { name: 'Sign in' });
  await expect(signIn).toBeInViewport({ ratio: 1 });
  await expect(signIn).toHaveAttribute(
    'href',
    `/login?next=${encodeURIComponent('/workshops?service=battery&vehicle=2W&choose=1')}`,
  );
  await signIn.click();
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.goto('/workshops?service=battery&vehicle=2W&choose=1');
  await expect(dialog(page).getByLabel('What does the vehicle need?')).toHaveValue(
    'Noise from the front brakes',
  );
  await expect(dialog(page).getByLabel('PIN code where the vehicle is')).toHaveValue('492001');
});

test('keyboard only: in, through the form, and out again', async ({ page, open }) => {
  await open({ role: 'customer', path: '/workshops', row: ROW, own: NOBODY });
  await pinOf(page).fill('492001');
  await emptyButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  // A whole round stays inside the pop-up.
  for (let i = 0; i < 24; i += 1) {
    await page.keyboard.press('Tab');
    const where = await page.evaluate(() => {
      const el = document.activeElement;
      return el === document.body || el === null ? 'browser' : el.closest('dialog') ? 'inside' : 'behind';
    });
    expect(where, `Tab ${String(i + 1)}`).not.toBe('behind');
  }
  // "Other" swaps the list for a text field, and back: the focus goes along.
  const make = makeField(page);
  await make.fill('zzz');
  await page.keyboard.press('Enter');
  await expect(make).not.toHaveRole('combobox');
  await expect(make).toBeFocused();
  await dialog(page).getByRole('button', { name: 'Choose from the list' }).click();
  await expect(make).toHaveRole('combobox');
  await expect(make).toBeFocused();
});

for (const theme of ['light', 'dark'] as const)
  test(`axe, ${theme}: the empty state, the form and its errors`, async ({ page, open }) => {
    await page.addInitScript((t) => {
      window.localStorage.setItem('mechdost-theme', t);
    }, theme);
    await open({ role: 'customer', path: '/workshops', row: ROW, own: NOBODY });
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t;
    }, theme);
    await pinOf(page).fill('492001');
    await expect(emptyButton(page)).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await emptyButton(page).click();
    await dialog(page).getByRole('button', { name: 'Send request' }).click();
    await page.waitForTimeout(400);
    expect(await axe(page)).toEqual([]);
  });

test('in Hindi', async ({ page, open }) => {
  const r = requests('sent');
  await open({
    role: 'customer',
    path: '/workshops?choose=1',
    row: ROW,
    locale: 'hi',
    own: [r.mock, ...NOBODY],
  });
  await expect(dialog(page).getByRole('heading', { name: 'MechDost को चुनने दें' })).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: 'अनुरोध भेजें' })).toBeInViewport({ ratio: 1 });
});
