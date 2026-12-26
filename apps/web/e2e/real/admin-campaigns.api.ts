/** Admin → Notifications → Campaigns on the build staff get (founder 2026-12-25), with the UI audit's pretend API. Nothing is sent. */
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import en from '../../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { latinOffenders } from '../../test/hindi-allowlist';
import {
  CAMPAIGN_STATES,
  campaignBody,
  campaignListBody,
  campaignStaff,
  launchBody,
  type CampaignState,
} from '../state-audit/api-mode/campaigns-fixtures.ts';
import type { Mock, Reply } from '../state-audit/api-mode/mock-api.ts';
import { expect, test } from './open.ts';

const SHOTS = process.env.CAMPAIGN_SHOTS;
const ROW = { role: 'admin', path: '/admin/notifications?tab=campaigns', row: 'API-ADM-CAMPAIGNS' } as const;
const LIST = '[aria-labelledby="campaigns-title"]';
const ONE = '[aria-labelledby="campaign-title"]';
const c = en.adminCampaigns;
const ID = /^\/admin\/campaigns\/0199f3a2-[0-9a-f-]+$/;

const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
/** The words of ours: not what people typed, and not the English message in its own box. */
const words = (page: Page, selector: string) =>
  page.evaluate((s) => {
    const part = document.querySelector(s)?.cloneNode(true) as HTMLElement;
    for (const el of part.querySelectorAll('[lang="en"], [data-user-content]')) el.remove();
    return part.textContent;
  }, selector);
const openOne = (page: Page, state: CampaignState) =>
  page.locator(`#campaign-${campaignBody(state).id}`).click();
const press = (part: Locator, name: string) => part.getByRole('button', { name, exact: true }).click();

/** One campaign the test can move, and what the page asked for. */
function moving(from: CampaignState, over: Parameters<typeof campaignBody>[1] = {}, refuse?: Reply) {
  let state = from;
  const asked: { path: string; body: unknown }[] = [];
  const answer = (path: RegExp, next: CampaignState | null, method: 'POST' | 'PATCH' = 'POST'): Mock => ({
    method,
    path,
    reply: (ctx): Reply => {
      asked.push({ path: ctx.path.split('/').slice(4).join('/'), body: ctx.body });
      if (refuse) return refuse;
      if (next) state = next;
      return { body: { ok: true } };
    },
  });
  const { id } = campaignBody(from);
  const own: Mock[] = [
    {
      method: 'GET',
      path: /^\/admin\/campaigns$/,
      reply: () => ({ body: campaignListBody([state]) }),
    },
    { method: 'GET', path: ID, reply: () => ({ body: { ...campaignBody(state, over), id } }) },
    answer(/^\/admin\/campaigns\/[^/]+\/(start|resume)$/, 'sending'),
    answer(/^\/admin\/campaigns\/[^/]+\/pause$/, 'paused'),
    answer(/^\/admin\/campaigns\/[^/]+\/stop$/, 'stopped'),
    answer(/^\/admin\/campaigns\/[^/]+\/test$/, null),
    answer(ID, null, 'PATCH'),
  ];
  return { own, asked };
}

async function clean(page: Page, selector: string, name: string) {
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((v) => {
      document.documentElement.dataset.theme = v;
    }, theme);
    const results = await new AxeBuilder({ page }).include(selector).analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes[0]?.html ?? ''}`),
      `${name}, ${theme}`,
    ).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${theme}.png`, fullPage: true });
  }
}

for (const [locale, t] of [
  ['en', en],
  ['hi', hi],
] as const) {
  const w = t.adminCampaigns;

  test(`/${locale}: the list has counts and no number; light and dark are axe clean`, async ({
    page,
    open,
  }, info) => {
    await open({ ...ROW, locale });
    const list = page.locator(LIST);
    // The one tab row of the admin (usability 2): buttons with aria-current.
    await expect(page.getByRole('button', { name: w.tab, exact: true })).toHaveAttribute(
      'aria-current',
      'true',
    );
    for (const state of CAMPAIGN_STATES)
      await expect(list.getByText(w[`status_${state}`], { exact: true }).first()).toBeVisible();
    // What the button brought stands with the campaigns that have started.
    await expect(list.getByText(w.signUps, { exact: true })).toHaveCount(4);
    expect(await list.innerText()).not.toMatch(/\+91\d|\d{10}/u);
    if (locale === 'hi') expect(latinOffenders(await words(page, LIST))).toEqual([]);
    expect(await wide(page)).toBeLessThanOrEqual(0);
    await clean(page, LIST, `list-${locale}-${info.project.name}`);
  });

  for (const state of ['draft', 'ready', 'paused', 'done'] as const)
    test(`/${locale}: a campaign, ${state}: the message, the people, the cost, what happened`, async ({
      page,
      open,
    }, info) => {
      await open({ ...ROW, locale });
      await openOne(page, state);
      const one = page.locator(ONE);
      const body = campaignBody(state);
      await expect(one.getByText(w[`status_${state}`], { exact: true }).first()).toBeVisible();
      await expect(page.locator('#campaign-title')).toBeFocused();
      // The very words that go out, with the picture, the way to stop them and the button; no box for a language it does not have.
      const box = one.locator('[data-campaign-message]');
      await expect(box).toHaveCount(1);
      await expect(box).toHaveAttribute('lang', 'hi');
      await expect(box).toContainText(body.message.hi?.footer ?? 'no message');
      await expect(box).toContainText(body.message.hi?.button?.label ?? 'no button');
      await expect(box).toContainText('नमस्ते उस्ताद');
      // The very picture, once it is in view (it loads late on purpose).
      const picture = box.locator('img');
      await picture.scrollIntoViewIfNeeded();
      await expect.poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1200);
      await expect(one.getByText(locale === 'en' ? /5 Jan(uary)? 2027/ : /5 जन/).first()).toBeVisible();
      await expect(one.getByRole('heading', { name: w.cost_title })).toBeVisible();
      expect(await one.innerText()).not.toMatch(/\+91\d|\b\d{10}\b/u);
      if (state === 'draft') {
        // The dry run first, then what to add to load the list for real.
        const code = one.locator('code');
        await expect(code).toHaveCount(2);
        await expect(code.first()).toContainText(`--campaign ${body.key} `);
        await expect(code.first()).not.toContainText('--apply');
        await expect(code.last()).toHaveText('--apply --yes');
      }
      if (state === 'paused') {
        await expect(one.getByText(w.reason_failed_share).first()).toBeVisible();
        await expect(one.getByText(w.why_meta_131049).first()).toBeVisible();
        // An old list has many numbers that are not on WhatsApp: a figure of its own, no failure.
        await expect(one.getByText(w.count_notOnWhatsApp, { exact: true })).toBeVisible();
      }
      // Nothing of the page is folded away by the shell's list tools.
      await expect(one.locator('ol > li').filter({ visible: true })).toHaveCount(body.events.length);
      // The oldest line says that it was made (2026-12-25: it said that Meta took our limit away).
      await expect(one.locator('ol > li').last()).toContainText(w.ev_created);
      if (locale === 'hi') expect(latinOffenders(await words(page, ONE))).toEqual([]);
      expect(await wide(page)).toBeLessThanOrEqual(0);
      await clean(page, ONE, `${state}-${locale}-${info.project.name}`);
    });
}

for (const [locale, t] of [
  ['en', en],
  ['hi', hi],
] as const)
  test(`/${locale}: the launch offer: both languages, who ordered before is left out, one limit for all campaigns`, async ({
    page,
    open,
  }, info) => {
    const w = t.adminCampaigns;
    let state: 'draft' | 'ready' = 'draft';
    const own: Mock[] = [
      { method: 'GET', path: ID, reply: () => ({ body: launchBody(state) }) },
      {
        method: 'POST',
        path: /^\/admin\/campaigns\/[^/]+\/build$/,
        reply: () => {
          state = 'ready';
          return { body: { version: 5 } };
        },
      },
    ];
    await open({ ...ROW, locale, own });
    await openOne(page, 'draft');
    const one = page.locator(ONE);
    await expect(one.locator('[data-campaign-message]')).toHaveCount(2);
    // No file and no command: the list is made from the accounts.
    await expect(one.locator('code')).toHaveCount(0);
    await press(one, w.action_build);
    await press(one, w.yes_build);
    await expect(one.getByText(w.why_ordered_before)).toBeVisible();
    await expect(one.getByText(w.plan_shared)).toBeVisible();
    for (const img of await one.locator('[data-campaign-message] img').all()) {
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(600);
    }
    if (locale === 'hi') expect(latinOffenders(await words(page, ONE))).toEqual([]);
    expect(await wide(page)).toBeLessThanOrEqual(0);
    await clean(page, ONE, `launch-${locale}-${info.project.name}`);
  });

test('starts after one question in the page; Cancel gives the focus back; the answer is read out', async ({
  page,
  open,
}) => {
  const { own, asked } = moving('ready');
  await open({ ...ROW, own });
  await openOne(page, 'ready');
  const one = page.locator(ONE);
  await press(one, c.action_start);
  const question = one.getByRole('heading', { name: /^Start sending to 1,602 people\?/ });
  await expect(question).toBeFocused();
  await expect(question).toContainText('₹1,382.69');
  // Before that the page said how long it takes at Meta's limit, and that the message ends earlier.
  await expect(
    one.getByText('Meta allows this number 250 new people in 24 hours', { exact: false }),
  ).toBeVisible();
  await expect(one.getByText('This list of 1,602 needs about 11 days, until 7 Jan 2027.')).toBeVisible();
  await expect(one.getByText('At this pace 262 people will not be reached by 5 Jan 2027.')).toBeVisible();
  await expect(page.locator('dialog[open], [role="dialog"], [role="alertdialog"]')).toHaveCount(0);
  await press(one, c.cancel);
  await expect(one.getByRole('button', { name: c.action_start, exact: true })).toBeFocused();
  expect(asked).toEqual([]);
  await press(one, c.action_start);
  await press(one, c.yes_start);
  await expect(one.getByText(c.done_start)).toBeFocused();
  expect(asked).toEqual([{ path: 'start', body: { version: 4 } }]);
  await expect(one.getByText(c.status_sending, { exact: true })).toBeVisible();
  // Sending: the main step is to pause.
  await press(one, c.action_pause);
  await press(one, c.yes_pause);
  await expect(one.getByText(c.done_pause)).toBeVisible();
  await press(one, c.action_stop);
  await press(one, c.yes_stop);
  await expect(one.getByText(c.done_stop, { exact: true }).last()).toBeFocused();
  await expect(one.getByRole('button', { name: c.action_test })).toHaveCount(0);
  // Pause and End carry no version: nothing the page still showed may stand in their way.
  expect(asked.slice(1)).toEqual([
    { path: 'pause', body: {} },
    { path: 'stop', body: {} },
  ]);
});

test('without Meta’s approval there is no Start, and the page says why', async ({ page, open }) => {
  const { own } = moving('ready', { approved: false });
  await open({ ...ROW, own });
  await openOne(page, 'ready');
  const one = page.locator(ONE);
  await expect(one.getByText(c.blocked_template_not_approved)).toBeVisible();
  await expect(one.getByRole('button', { name: c.action_start, exact: true })).toHaveCount(0);
});

test('a test goes to me, in the language of the list', async ({ page, open }) => {
  const { own, asked } = moving('ready');
  await open({ ...ROW, own });
  await openOne(page, 'ready');
  const one = page.locator(ONE);
  await press(one, c.action_test);
  await press(one, c.yes_test);
  await expect(one.getByText(c.done_test)).toBeVisible();
  expect(asked).toEqual([{ path: 'test', body: { language: 'hi' } }]);
});

for (const [code, sentence] of [
  ['STALE_CAMPAIGN', c.stale],
  ['CAMPAIGN_NOT_APPROVED', c.not_approved],
  ['CAMPAIGN_NOT_TESTED', c.not_tested],
  ['CAMPAIGN_PICTURE', c.no_picture],
  ['CAMPAIGN_OFFER_OFF', c.blocked_offer_off],
] as const)
  test(`a press the server refuses (${code}) is explained and nothing pretends`, async ({ page, open }) => {
    const { own } = moving('ready', {}, { status: 409, code });
    await open({ ...ROW, own });
    await openOne(page, 'ready');
    const one = page.locator(ONE);
    await press(one, c.action_start);
    await press(one, c.yes_start);
    await expect(one.getByText(sentence)).toBeFocused();
    await expect(one.getByText(c.status_ready, { exact: true }).first()).toBeVisible();
  });

test('size, hours and days change in their card; a wrong day keeps the form and says so', async ({
  page,
  open,
}) => {
  const { own, asked } = moving('sending');
  await open({ ...ROW, own });
  await openOne(page, 'sending');
  const one = page.locator(ONE);
  await press(one, c.pace_edit);
  const size = one.getByLabel(/People in one hour/);
  await expect(size).toBeFocused();
  await expect(size).toHaveValue('150');
  await size.fill('100');
  const days = one.getByLabel(c.field_skip);
  await days.fill('26-01-2027');
  await press(one, c.pace_save);
  await expect(one.getByText(c.err_skip)).toBeVisible();
  await expect(days).toBeFocused();
  expect(asked).toEqual([]);
  await days.fill('');
  await press(one, c.pace_save);
  await expect(one.getByText(c.pace_saved)).toBeVisible();
  await expect(one.getByRole('button', { name: c.pace_edit, exact: true })).toBeFocused();
  expect(asked[0]?.body).toEqual({
    version: 4,
    batchSize: 100,
    windowFromHour: 10,
    windowToHour: 19,
    skipDates: [],
  });
});

test('a new campaign is a draft: the first wrong field gets the focus, then it opens', async ({
  page,
  open,
}, info) => {
  const sent: unknown[] = [];
  const own: Mock[] = [
    {
      method: 'POST',
      path: /^\/admin\/campaigns$/,
      reply: ({ body }) => {
        sent.push(body);
        return { status: 201, body: { id: campaignBody('draft').id } };
      },
    },
  ];
  await open({ ...ROW, state: { view: 'empty' }, own });
  const list = page.locator(LIST);
  await expect(list.getByText(c.empty_title)).toBeVisible();
  await press(list, c.new);
  await expect(list.getByRole('heading', { name: c.new })).toBeFocused();
  await press(list, c.create);
  await expect(list.getByText(c.err_title)).toBeVisible();
  const title = list.getByLabel(c.field_title);
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await clean(page, LIST, `new-${info.project.name}`);
  await title.fill('Invite to mechanics');
  await press(list, c.create);
  await expect(list.getByLabel(c.field_note)).toBeFocused();
  await list.getByLabel(c.field_note).fill('They gave them to us');
  await press(list, c.create);
  await expect(page.locator(ONE).getByText(c.done_create)).toBeVisible();
  await page.goBack();
  await expect(list.getByText(c.empty_title)).toBeVisible();
  expect(sent).toEqual([
    {
      title: 'Invite to mechanics',
      template: 'outreach.mechanic_invite',
      templateValues: {},
      audience: 'imported_list',
      consentBasis: 'number_given_to_us',
      consentNote: 'They gave them to us',
      language: 'hi',
      batchSize: 150,
      windowFromHour: 10,
      windowToHour: 19,
      skipDates: [],
    },
  ]);
});

/** Is the middle of it on the screen with nothing over it? */
const inSight = (part: Locator) =>
  part.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return top !== null && (el.contains(top) || top.contains(el));
  });

test('a campaign from the end of the list opens at its top, and Back shows the place it was opened from', async ({
  page,
  open,
}) => {
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 1280, height: 575 });
  await open(ROW);
  const last = page.locator(`#campaign-${campaignBody('stopped').id}`);
  await last.scrollIntoViewIfNeeded();
  await last.click();
  await expect(page.locator('#campaign-title')).toBeFocused();
  await expect(page.locator('#campaign-title')).toHaveText(campaignBody('stopped').title);
  const back = page.locator(ONE).getByRole('button', { name: c.back, exact: true });
  expect(await inSight(back)).toBe(true);
  expect(await inSight(page.locator('#campaign-title'))).toBe(true);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await back.click();
  await expect(last).toBeFocused();
  await expect.poll(() => inSight(last)).toBe(true);
});

test('back to the list, by our button or the browser’s, is back at the same campaign; its address opens it', async ({
  page,
  open,
}) => {
  await open(ROW);
  const done = page.locator(`#campaign-${campaignBody('done').id}`);
  await openOne(page, 'done');
  await press(page.locator(ONE), c.back);
  await expect(done).toBeFocused();
  await openOne(page, 'done');
  await expect(page.locator('#campaign-title')).toBeFocused();
  await page.goBack();
  await expect(done).toBeFocused();
  await page.goForward();
  await expect(page.locator('#campaign-title')).toHaveText(campaignBody('done').title);
  // Anything else in the address is the list, and nothing of it reaches the API.
  const asked: string[] = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await page.goto('/admin/notifications?tab=campaigns&campaign=../results');
  await expect(done).toBeVisible();
  expect(asked.filter((p) => p.endsWith('/admin/campaigns/..') || p.endsWith('/admin/results'))).toEqual([]);
});

test('who may only edit the texts has no Campaigns, not even by its address', async ({ page, open }) => {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await open({ ...ROW, own: [campaignStaff('en', false)] });
  await expect(page.getByRole('button', { name: en.adminEmails.tab_whatsapp, exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(page.getByRole('button', { name: c.tab, exact: true })).toHaveCount(0);
  expect(asked.filter((p) => p.includes('/admin/campaigns'))).toEqual([]);
});

test('the founder’s screen, 1280 x 575: the next step is on it, and nothing is wider', async ({
  page,
  open,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'one size is enough');
  await page.setViewportSize({ width: 1280, height: 575 });
  await open({ ...ROW, own: moving('ready').own });
  await openOne(page, 'ready');
  const start = page.locator(ONE).getByRole('button', { name: c.action_start, exact: true });
  await expect(start).toBeInViewport({ ratio: 1 });
  expect(await wide(page)).toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/1280x575.png` });
  await start.click();
  await expect(page.locator(ONE).getByRole('button', { name: c.yes_start })).toBeInViewport({ ratio: 1 });
});
