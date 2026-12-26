/**
 * API-mode hooks for `runCase` (`harness.ts` `ApiHooks`): the signed-in Firebase user, the mocked API, and the page
 * set-up for the real-mode screens (open a refund, a shop, the give-up form). See `session.ts` for why none of this
 * can reach production.
 */
import type { Page } from '@playwright/test';
import type { AuditCase } from '../cases.ts';
import type { ApiHooks } from '../harness.ts';
import { auditMocksFor } from './baseline-fixtures.ts';
import { campaignId } from './campaigns-fixtures.ts';
import { clickIfPresent } from './hook-click.ts';
import { HOME_JOB_CODE } from './home-fixtures.ts';
import { installApi } from './mock-api.ts';
import { mockFirebase, persistedUser } from './session.ts';
import { WELCOME_KEY } from '../../../src/lib/auth/welcome-flag.ts';
import {
  prepareAttest,
  prepareJoin,
  prepareMechanicApply,
  assertNoStaffTools,
  preparePostSheet,
  prepareStaffRead,
  prepareStaffSheet,
  prepareWelcome,
} from './ustaad-identity-hooks.ts';
import { prepareComposerBar } from './ustaad-composer-hooks.ts';
import { readFileSync } from 'node:fs';
import { PIXEL } from './ustaad-social-fixtures.ts';

const UID: Readonly<Record<string, string>> = {
  customer: 'audit-customer',
  shop: 'audit-shop',
  workshop: 'audit-workshop',
  admin: 'audit-admin',
};
const PHONE = '9876543210';

/** Sign-in labels per language, read from the locale files (a JSON import needs an import attribute in the runner). */
const authLabels = (locale: string) => {
  const file = new URL(
    `../../../../../packages/shared/src/i18n/${locale === 'hi' ? 'hi' : 'en'}.json`,
    import.meta.url,
  );
  const all = JSON.parse(readFileSync(file, 'utf8')) as { auth: Record<string, string> };
  return all.auth;
};

const CSV_SAMPLE = ['sku,stock', 'AB-12,1', ''].join(String.fromCharCode(10));
const settleApi = (page: Page) => page.waitForTimeout(500);

const COMPOSER_TILES = [
  'voice',
  'photo',
  'video',
  'fix_log',
  'tip',
  'before_after',
  'text',
  'poll',
  'link',
  'document',
];
const COMPOSER_MORE = ['text', 'poll', 'link', 'document'];
const STORY_TILES = ['photo', 'voice', 'video'];

/**
 * Composer: press the tile of the kind, fill what a headless browser can (text, poll, link, fix log, tip, a photo),
 * and send when the state names an answer. Voice, video and PDF need media a headless browser cannot make.
 */
async function prepareCreate(page: Page, c: AuditCase, notes: string[]): Promise<void> {
  const form = page.locator('main form');
  await form.waitFor({ timeout: 5_000 }).catch(() => notes.push('no composer'));
  const kind = String(c.state.kind);
  const story = c.state.mode === 'story';
  const tiles = form.locator('button[aria-pressed]');
  if (!story && kind !== 'none') {
    if (COMPOSER_MORE.includes(kind))
      await clickIfPresent(form.locator('details > summary'), notes, 'no More ways');
    await clickIfPresent(tiles.nth(COMPOSER_TILES.indexOf(kind)), notes, `no ${kind} tile`);
  }
  if (story && STORY_TILES.includes(kind))
    await clickIfPresent(tiles.nth(STORY_TILES.indexOf(kind)), notes, `no ${kind} tile`);
  if (c.state.result === 'idle') return;
  const photo = story ? kind === 'photo' || kind === 'none' : ['photo', 'before_after'].includes(kind);
  const text = !story && ['text', 'poll', 'link', 'fix_log', 'tip'].includes(kind);
  if (!photo && !text) {
    notes.push(`${kind} needs a recording or a file a headless browser cannot make; shown without a send`);
    return;
  }
  if (photo) {
    const png = { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(PIXEL, 'base64') };
    await form
      .locator('input[type="file"][accept="image/*"]')
      .last()
      .setInputFiles(kind === 'before_after' ? [png, png] : [png])
      .catch(() => notes.push('no photo input'));
    await page.waitForTimeout(500);
  }
  const fill = async (selector: string, value: string) => {
    const field = form.locator(selector).first();
    if ((await field.count()) > 0) await field.fill(value);
  };
  await fill('textarea', 'Cleaned the carburettor and the idle is smooth again');
  await fill('#fix-symptom', 'Does not start in the morning');
  await fill('#fix-cause', 'Weak battery terminal');
  await fill('#fix-fix', 'Cleaned and tightened the terminals');
  await fill('#poll-0', '10W-30');
  await fill('#poll-1', '20W-40');
  await fill('input[type="url"]', 'https://www.example.com/manual');
  await clickIfPresent(form.locator('button[type="submit"]'), notes, 'no send button');
  await settleApi(page);
}

/** Opens what the case's state names: a refund's detail, a shop and its panel, the give-up form. */
async function prepareApi(page: Page, c: AuditCase): Promise<string[]> {
  const notes: string[] = [];
  const main = page.locator('main');
  await settleApi(page);

  // Sign-in steps (client state of /login): each step is reached by the buttons a visitor presses.
  if (c.code === 'API-LOGIN-FLOW' && c.state.step && c.state.step !== 'signin') {
    const auth = authLabels(c.locale);
    const step = c.state.step;
    if (step === 'signup-phone')
      await clickIfPresent(
        main.getByRole('button', { name: auth.createAccount ?? '' }),
        notes,
        'no sign-up link',
      );
    else {
      await clickIfPresent(main.getByRole('button', { name: auth.forgot ?? '' }), notes, 'no forgot link');
      await settleApi(page);
      const route = (step === 'forgot-email' ? auth.forgotByEmail : auth.forgotByPhone) ?? '';
      if (step !== 'forgot')
        await clickIfPresent(main.getByRole('button', { name: route }), notes, 'no forgot option');
    }
    await settleApi(page);
  }

  if (c.code === 'API-WISHLIST' && c.state.bar === 'removed') {
    // Press the first saved product's heart: the row slides away and the Undo bar opens (nothing to press when empty).
    await clickIfPresent(main.locator('[data-wl-heart]').first(), notes, 'no saved product to remove');
    await page.waitForTimeout(700);
  }

  if (c.code === 'API-STAFF-MENU') {
    // The menu is a lazy chunk and the staff check answers from `GET /me`: wait for the re-sign-in row itself.
    await page.locator('header [data-track="header_account"]').click();
    await page.locator('header [data-track="menu_staff_resignin"]').waitFor({ state: 'visible' });
  }

  if (c.code === 'API-ADM-REFUNDQ' && (c.state.detail === 'open' || c.state.form !== 'clean')) {
    await main.locator('[data-admin-table]:visible button:visible').first().click();
    await settleApi(page);
    // An unsure refund: open the settle form, then submit it empty (errors) or fill it in (filled).
    if (c.state.refund === 'needs-reconciliation' && c.state.form !== 'clean') {
      await main.locator('[data-testid="refund-settle-open"]').click();
      if (c.state.form === 'errors')
        await main
          .locator('#refund-settle-title')
          .locator('xpath=ancestor::form')
          .locator('button[type="submit"]')
          .click();
      else await main.locator('textarea').fill('Checked the Razorpay dashboard: no refund there');
      await settleApi(page);
    }
  }

  // Admin → AI usage & cost (founder 2026-12-01): the period switch of the per-feature table.
  if (
    c.code === 'ADM-AICOST' &&
    (c.state.aicost === 'data' || c.state.aicost === 'empty') &&
    c.state.period &&
    c.state.period !== 'today'
  ) {
    const index = c.state.period === 'week' ? 1 : 2;
    await clickIfPresent(
      main.locator('button[data-track="admin_ai_cost_period"]').nth(index),
      notes,
      'no period switch',
    );
    await settleApi(page);
  }

  // Admin → Chatbot: the tab of the state, then the editor (approve a suggestion, edit or add an answer, or a save
  // that answers 409 because someone else changed the answer).
  if (c.code === 'ADM-CHATBOT') {
    const state = String(c.state.chatbot);
    const tab = state === 'answers' || state === 'flagged' ? 1 : state === 'notes' ? 2 : 0;
    if (tab > 0)
      await clickIfPresent(
        main.locator('[data-track^="admin_chatbot_tab_"]').nth(tab),
        notes,
        'chatbot tab not found',
      );
    await settleApi(page);
    const editor = c.state.editor ?? 'closed';
    if (editor === 'approve')
      await clickIfPresent(
        main.locator('button[data-track="admin_chatbot_approve_open"]').first(),
        notes,
        'no suggestion to approve',
      );
    if (editor === 'add')
      await clickIfPresent(
        main.locator('button[data-track="admin_chatbot_add"]').first(),
        notes,
        'no add button',
      );
    if (editor === 'edit' || editor === 'stale') {
      if (tab === 0)
        await clickIfPresent(
          main.locator('[data-track^="admin_chatbot_tab_"]').nth(1),
          notes,
          'chatbot tab not found',
        );
      await clickIfPresent(
        main.locator('button[data-track="admin_chatbot_edit"]').first(),
        notes,
        'no answer to edit',
      );
      if (editor === 'stale')
        await clickIfPresent(
          main.locator('button[data-track="admin_chatbot_save"]').first(),
          notes,
          'no save button',
        );
    }
    await settleApi(page);
  }

  // Customer assistant panel: open it from the floating button, ask one question (the fixture picks the answer),
  // and press "Helpful" for the voted state. `typing` holds the answer back, so the typing indicator is captured.
  if (c.code === 'ASSIST-PANEL') {
    await clickIfPresent(page.locator('button.assistant-launcher'), notes, 'no assistant button');
    await page.waitForTimeout(800);
    if (c.state.panel !== 'open') {
      const input = page.locator('#assistant-input');
      if ((await input.count()) === 0) notes.push('no assistant input');
      else {
        await input.fill(c.locale === 'hi' ? 'डिलीवरी कितने दिन में होगी?' : 'How long does delivery take?');
        await input.press('Enter');
        await page.waitForTimeout(c.state.panel === 'typing' ? 400 : 1_200);
      }
      if (c.state.panel === 'voted')
        await clickIfPresent(
          page.locator('#assistant-panel [role="group"] button').first(),
          notes,
          'no vote buttons',
        );
    }
  }

  if (c.code === 'API-ADM-GARAGE') {
    if (c.state.tab && c.state.tab !== 'flags')
      await clickIfPresent(
        main.locator(`button[data-track="admin_garage_tab_${c.state.tab}"]`),
        notes,
        'garage tab not found',
      );
    await settleApi(page);
    if (c.state.panel === 'open') {
      const opener = main.locator('[data-disclosure-trigger]').first();
      if ((await opener.count()) === 0) notes.push('no row to open');
      else {
        await opener.click();
        await settleApi(page);
      }
    }
  }

  if (c.code === 'API-ADM-SHOPS' && c.state.panel && c.state.panel !== 'closed') {
    // The list is the shared table; the first shop's name opens its side panel (spec 08 "Admin shell").
    const manage = main.locator('[data-admin-table]:visible button[aria-haspopup="dialog"]:visible').first();
    if ((await manage.count()) === 0) notes.push('no shop to open');
    else {
      await manage.click();
      await page
        .locator('dialog[open] [role="tab"]')
        .first()
        .waitFor({ timeout: 5_000 })
        .catch(() => notes.push('shop detail did not load'));
      await clickIfPresent(
        page.locator(`dialog[open] [role="tab"][id$="-tab-${c.state.panel}"]`),
        notes,
        'panel tab not found',
      );
      await settleApi(page);
    }
  }

  if (c.code === 'API-ADM-STAFF' && c.state.form && c.state.form !== 'closed') {
    const section = main.locator('section[aria-labelledby="admin-page-title"]');
    if (c.state.form === 'remove') {
      const remove = section.locator('li li button').first();
      if ((await remove.count()) === 0) notes.push('no role to remove');
      else await remove.click();
    } else {
      // The screen's primary action lives in the page header (admin round 2), outside the section element.
      const opened = await clickIfPresent(
        main.locator('[data-disclosure-trigger="staff-grant"]'),
        notes,
        'no give-role button',
      );
      if (opened && c.state.form === 'give-error')
        await clickIfPresent(
          section.locator('form button[type="submit"]:visible:enabled'),
          notes,
          'no enabled submit in the give-role form',
        );
    }
    await settleApi(page);
  }

  if (c.code === 'API-ADM-COUPONS' && c.state.form && c.state.form !== 'closed') {
    const section = main.locator('section[aria-labelledby="admin-page-title"]');
    await main.locator('[data-disclosure-trigger="coupon-new"]').click();
    if (c.state.form === 'errors') await section.locator('form button[type="submit"]').click();
    await settleApi(page);
  }

  // Coupon usage panel (2026-11-16): open the first coupon's report.
  if (c.code === 'API-ADM-COUPONS' && (c.state.usage === 'open' || c.state.usage === 'empty')) {
    const open = main.locator('button[data-disclosure-trigger^="usage-"]').first();
    if ((await open.count()) === 0) notes.push('no coupon to open usage for');
    else {
      await open.click();
      await settleApi(page);
    }
  }

  // Decided applications stand behind their own tab (2026-12-25).
  if (c.code === 'API-ADM-APPS-CARDS' && ['approved', 'rejected'].includes(String(c.state.status))) {
    await page.locator('[data-track="admin_applications_tab_decided"]').click();
    await settleApi(page);
  }

  // The newest accounts stand there before anybody searches.
  if (
    c.code === 'API-ADM-CUSTOMERS' &&
    !['newest', 'nobody', 'listerror'].includes(String(c.state.customers))
  ) {
    // The search is the shared filter bar's box: typing asks the server after a short pause (no submit button).
    await main.locator('#customer-q').fill('asha verma');
    await page.waitForTimeout(700);
    await settleApi(page);
    if (c.state.form === 'open') {
      const open = main.locator('[data-admin-table]:visible button[aria-haspopup="dialog"]:visible').first();
      if ((await open.count()) === 0) notes.push('no result to open');
      else {
        await open.click();
        await settleApi(page);
      }
    }
  }

  // Unfinished sign-ups: the second list, and the mark form of the first line in each of its states.
  if (c.code === 'API-ADM-SIGNUPS' && (c.state.signups === 'list' || c.state.signups === 'all')) {
    if (c.state.signups === 'all') {
      await main.locator('input[type="radio"][value="all"]').check({ force: true });
      await settleApi(page);
    }
    if (c.state.form !== 'closed') {
      await main.locator('[data-disclosure-trigger^="signup-"]').first().click();
      const form = main.locator('form');
      if (c.state.form === 'failed' || c.state.form === 'taken') {
        await form.locator('input[value="called"]').check({ force: true });
        await form.locator('select').selectOption('no_answer');
      }
      if (c.state.form !== 'open') await form.locator('button[type="submit"]').click();
      await settleApi(page);
    }
  }

  // Feed (Mechanic Network): hide the Sponsored card (open "Hide this", pick the first reason), so the list shows without it.
  if (c.code === 'API-USTAAD-FEED' && c.state.promo === 'hidden') {
    const ad = main.locator('aside[aria-label]').first();
    await ad.waitFor({ timeout: 5_000 }).catch(() => notes.push('no Sponsored card to hide'));
    await clickIfPresent(ad.locator('button'), notes, 'Hide this');
    await clickIfPresent(ad.locator('fieldset button'), notes, 'hide reason');
    await settleApi(page);
  }

  // My posts (founder 2026-11-30): press the first Delete, so the inline "Delete this post?" question shows.
  if (c.code === 'API-USTAAD-MY-POSTS' && c.state.delete === 'asking') {
    const del = main.locator('button[data-track="ustaad_my_posts_delete"]').first();
    await del.waitFor({ timeout: 5_000 }).catch(() => notes.push('no Delete button'));
    await clickIfPresent(del, notes, 'Delete');
    await settleApi(page);
  }

  // My posts (founder 2026-12-01, Q-U-MINE1): press the first Edit, so the edit sheet shows.
  if (c.code === 'API-USTAAD-MY-POSTS' && c.state.edit === 'open') {
    const ed = main.locator('button[data-track="ustaad_my_posts_edit"]').first();
    await ed.waitFor({ timeout: 5_000 }).catch(() => notes.push('no Edit button'));
    await clickIfPresent(ed, notes, 'Edit');
    await page
      .locator('dialog[open] form')
      .waitFor({ timeout: 5_000 })
      .catch(() => notes.push('no edit sheet'));
    await settleApi(page);
  }

  // Liked / Kaam ka: open the Kaam ka tab (a link to ?type=useful).
  if (c.code === 'API-USTAAD-MY-REACTIONS' && c.state.type === 'useful') {
    const tab = main.locator('nav a[href*="type=useful"]').first();
    await tab.waitFor({ timeout: 5_000 }).catch(() => notes.push('no Kaam ka tab'));
    await clickIfPresent(tab, notes, 'Kaam ka tab');
    await page.waitForURL(/type=useful/, { timeout: 5_000 }).catch(() => notes.push('Kaam ka did not open'));
    await settleApi(page);
  }

  // Liked / Kaam ka (founder 2026-12-01): take the reaction off the first card; it leaves at once (after=removed, with
  // Undo and the "Removed" line) or the API refuses and it comes back (after=refused, with the message).
  if (c.code === 'API-USTAAD-MY-REACTIONS' && (c.state.after === 'removed' || c.state.after === 'refused')) {
    const track = c.state.type === 'useful' ? 'ustaad_post_useful' : 'ustaad_post_like';
    const btn = main.locator(`button[data-track="${track}"]`).first();
    await btn.waitFor({ timeout: 5_000 }).catch(() => notes.push('no reaction button'));
    await clickIfPresent(btn, notes, 'take reaction off');
    await settleApi(page);
    await page.waitForTimeout(400);
  }

  // Saved (Mechanic Network): press the first collection chip, so the list is the collection's own.
  if (c.code === 'API-USTAAD-SAVED' && c.state.list === 'collection') {
    const chip = main.locator('[role="group"]').nth(1).locator('button[aria-pressed]').first();
    await chip.waitFor({ timeout: 5_000 }).catch(() => notes.push('no collection chip to press'));
    await clickIfPresent(chip, notes, 'collection chip');
    await settleApi(page);
  }

  // Exports: ask for the file (done, empty, too large, expired link), or send a range over 180 days.
  if (
    c.code === 'API-ADM-EXPORTS' &&
    ['done', 'done-empty', 'error-large', 'error-link', 'range-error'].includes(String(c.state.exports))
  ) {
    const form = main.locator('form[aria-busy]');
    await form.waitFor({ timeout: 5_000 }).catch(() => notes.push('the export form did not appear'));
    if (c.state.exports === 'range-error') await main.locator('#export-from').fill('2020-01-01');
    await form.locator('button[type="submit"]').click();
    await settleApi(page);
  }

  if (c.code === 'API-ADM-AUDIT' && c.state.form === 'open') {
    const summary = main.locator('details > summary').first();
    if ((await summary.count()) === 0) notes.push('no entry to open');
    else await summary.click();
    await settleApi(page);
  }

  // Policy editor: with nothing published, start from the built-in text; then open the preview or the restore question.
  if (c.code === 'API-ADM-POLICIES' && c.state.form && c.state.form !== 'closed') {
    const section = main.locator('section[aria-labelledby="policies-title"]');
    if (c.state.policies === 'none') {
      await clickIfPresent(section.locator('button'), notes, 'no button to start from the built-in text');
      await main
        .locator('button[aria-pressed]')
        .first()
        .waitFor({ timeout: 5_000 })
        .catch(() => notes.push('the editor did not open from the built-in text'));
    }
    if (c.state.policies !== 'error') {
      if (c.state.form === 'preview')
        await clickIfPresent(main.locator('button[aria-pressed]'), notes, 'no preview toggle');
      else
        await clickIfPresent(
          section.locator('section[aria-labelledby$="-history"] li button'),
          notes,
          'no version in the history to restore (nothing published)',
        );
    }
    await settleApi(page);
  }

  // Settings: pick the city so the values show as inherited or overridden.
  if (c.code === 'API-ADM-SETTINGS-CITY' && c.state.city !== 'all') {
    await main.locator('#settings-city').selectOption('RPR');
    await settleApi(page);
  }

  // The side menu (founder 2026-12-26): folded, and one group's panel open (below 1024 px there is no side menu).
  if (c.code === 'API-ADM-SIDE') {
    if (c.state.side !== 'open') await page.locator('[data-side-fold]').click();
    if (c.state.side === 'panel') await page.locator('[data-rail-group="b_operate"] button').click();
    const shows = {
      open: '[data-side-fold][aria-expanded="true"]',
      folded: '[data-side-rail]',
      panel: '[data-rail-panel]',
    };
    await page.locator(shows[c.state.side as keyof typeof shows]).waitFor({ state: 'visible' });
  }

  // Settings screen (design 2026-11-24): an unsaved edit, an invalid one, a search, or the confirm step.
  if (c.code === 'API-ADM-SETTINGS' && c.state.edit !== 'clean') {
    const search = main.getByRole('searchbox');
    if (c.state.edit === 'search') await search.fill('delivery');
    else if (c.state.edit === 'nomatch') await search.fill('zzzz');
    else if (c.state.edit === 'confirm') {
      // The search matches the words the page shows: the label of the setting is Hindi on /hi.
      await search.fill(c.locale === 'hi' ? 'कैश ऑन डिलीवरी' : 'cash on delivery');
      await main.locator('[id="api-setting-checkout.cod_cap_paise"]').fill('0');
      await clickIfPresent(
        main.getByRole('button', { name: /Save changes|बदलाव सेव करें/ }),
        notes,
        'no save button',
      );
    } else {
      const field = main.locator('input[inputmode="numeric"]').first();
      await field.fill(c.state.edit === 'invalid' ? '9999999' : '45');
    }
    await settleApi(page);
  }

  // Quote desk, closed list: open the first (withdrawn) quote to read its closed detail.
  if (c.code === 'API-ADM-QUOTES' && c.state.quotes === 'closed') {
    await clickIfPresent(main.locator('section ul li button').first(), notes, 'no closed quote to open');
    await settleApi(page);
  }

  // Support threads: submit the opener empty (its own error), or open the inbox conversation.
  if (c.code === 'API-ACC-SUPPORT' && c.state.form === 'error') {
    await main.locator('form:has(fieldset) button[type="submit"]').first().click();
    await settleApi(page);
  }
  if (c.code === 'API-ADM-SUPPORT' || c.code === 'API-ADM-SUPPORT-TOOLS') {
    await main.locator('[data-admin-table]:visible button:visible').first().click();
    await settleApi(page);
  }

  // Devices card: open the inline confirm on the first other device; "busy" also says yes (the answer is held back).
  if (c.code === 'API-ACC-DEVICES' && (c.state.devices === 'confirming' || c.state.devices === 'busy')) {
    const card = main.locator('section[aria-labelledby="devices-title"]');
    if (
      (await clickIfPresent(card.locator('li button'), notes, 'no device to sign out')) &&
      c.state.devices === 'busy'
    )
      await clickIfPresent(card.locator('[role="group"] button'), notes, 'no confirm button');
    await page.waitForTimeout(300);
  }

  // Support tools: the deletion card (ask, then the inline confirmation, then send) and the guest form's empty submit.
  if (c.code === 'API-ACC-DELETION' && c.state.deletion !== 'card') {
    await main.locator('[data-track="support_deletion_ask"]').click();
    if (c.state.deletion !== 'confirm') {
      await main.locator('[data-track="support_deletion_confirm"]').click();
      await settleApi(page);
    }
  }
  if (c.code === 'API-GUEST-SUPPORT' && c.state.form === 'errors') {
    await main.locator('form#guest-new-form button[type="submit"]').click();
    await settleApi(page);
  }

  if (c.code === 'API-SHOP-PORTAL' && c.state.giveup && c.state.giveup !== 'closed') {
    const open = main.locator('[data-track="shop_order_give_up_open"]').first();
    if ((await open.count()) === 0) notes.push('no give-up button (no confirmed order)');
    else {
      await open.click();
      const form = main.locator('form:has(select[id^="give-up-"])').first();
      if (c.state.giveup === 'filled') {
        await form.locator('select').selectOption({ index: 1 });
        // A person on /hi types Hindi: the reason is shown back on the page (and the Hindi gate reads it).
        await form
          .locator('textarea')
          .fill(
            c.locale === 'hi'
              ? 'बारिश में स्टॉक ख़राब हो गया, इस हफ़्ते सप्लाई नहीं कर सकते'
              : 'Stock damaged in the rain, cannot supply this week',
          );
      } else if (c.state.giveup === 'empty-submit') {
        await form.locator('button[type="submit"]').click();
      }
      await settleApi(page);
    }
  }
  // Shop portal tier 2: choose a file and check it (or apply it), so the card shows the answer of the mocked API.
  if (c.code === 'API-SHOP-TIER2' && c.state.csv && c.state.csv !== 'idle') {
    const card = main.locator('#shop-csv');
    const input = card.locator('input[type="file"]');
    if ((await input.count()) === 0) notes.push('no CSV card');
    else {
      await input.setInputFiles({ name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV_SAMPLE) });
      await card.locator('button.bg-accent-button').first().click();
      await settleApi(page);
      if (c.state.csv === 'applied') {
        await card.locator('button.bg-accent-button').first().click();
        await settleApi(page);
      }
    }
  }
  // Shop portal, staff performance: open the section from its toggle so the mocked API answers it.
  if (c.code === 'API-SHOP-STAFF') {
    const toggle = main.locator('[data-disclosure-trigger="shop-staff-performance"]');
    if ((await toggle.count()) === 0) notes.push('no staff performance toggle');
    else {
      await toggle.click();
      await settleApi(page);
    }
  }
  // Public status form: submit it empty so the field errors show.
  if (c.code === 'API-PARTNER-STATUS' && c.state.form === 'invalid') {
    await main.locator('form button[type="submit"]').first().click();
    await settleApi(page);
  }
  // Vehicle picker (founder 2026-12-01): open "Let MechDost choose", then search, or pick "Other" and type.
  if (c.code === 'API-VEHICLE-PICKER') {
    await clickIfPresent(
      main.locator('[data-disclosure-trigger="finder-choose"]').first(),
      notes,
      'no choose toggle',
    );
    await settleApi(page);
    const picker = main.locator('[data-vehicle-picker]').first();
    const make = picker.locator('input[role="combobox"]').first();
    if (c.state.picker === 'searching' && (await make.count()) > 0) {
      await make.fill('hon');
      await settleApi(page);
    }
    if (c.state.picker === 'other' && (await make.count()) > 0) {
      await make.focus();
      await clickIfPresent(picker.locator('[role="option"]').last(), notes, 'no Other option');
      const typed = picker.locator('input:not([role="combobox"])');
      if ((await typed.count()) >= 2) {
        await typed.nth(0).fill('Shree Ganesh');
        await typed.nth(1).fill('E-Rickshaw Deluxe');
      } else notes.push('no typed fields');
    }
  }
  // Admin → Catalogue → Vehicles: the typed queue tab, or the first make's models.
  if (c.code === 'API-VEHICLE-ADMIN') {
    const panel = main.locator('[data-admin-vehicles]').first();
    if (c.state.tab === 'typed')
      await clickIfPresent(panel.locator('[data-track="admin_vehicles_tab_typed"]'), notes, 'no typed tab');
    else if (c.state.data !== 'error') {
      const select = panel.locator('select').first();
      if ((await select.count()) > 0)
        await select.selectOption({ index: 1 }).catch(() => notes.push('no make'));
    }
    await settleApi(page);
  }
  // Home servicing: switch the finder to "At my home" and pick the first pinned address.
  // The chip row (API-WS-VERIFIED-SINCE) uses the same home listing: it needs no PIN typed.
  if ((c.code === 'API-SVC-HOMEFIND' && c.state.mode === 'home') || c.code === 'API-WS-VERIFIED-SINCE') {
    await main.locator('input[name="serviceMode"][value="home"]').check({ force: true });
    await settleApi(page);
    const pick = main.locator('#finder-home-address');
    if ((await pick.count()) > 0) {
      await pick.selectOption({ index: 1 });
      await settleApi(page);
    }
  }

  // The Workshops tab since 2026-12-25: the picker's vehicle, and the pop-up in each state from each place that opens it.
  if (c.code === 'API-WS-PICKER' || c.code === 'API-WS-CHOOSE') {
    // The build has no API, so the first visitor of a language gets a page without services while the next one is made.
    const picker = main.locator('[data-service-describe]');
    for (let load = 0; load < 3 && (await picker.count()) === 0; load += 1) {
      await page.reload();
      await settleApi(page);
    }
    await picker.waitFor({ timeout: 5_000 });
  }
  if (c.code === 'API-WS-PICKER' && c.state.vehicle === '4W')
    await clickIfPresent(main.locator('[data-service-vehicle="4W"]'), notes, 'no car switch');
  if (c.code === 'API-WS-CHOOSE') {
    // Plain clicks: a press that did not happen has to fail as such, not later as a pop-up that did not open.
    if (c.state.choose === 'describe') await main.locator('[data-service-describe]').click();
    else {
      await main.locator('#finder-pin').fill('492001');
      await settleApi(page);
      const from =
        c.state.choose === 'empty' ? 'finder_empty_let_mechdost_choose' : 'finder_let_mechdost_choose';
      await main.locator(`[data-track="${from}"]`).click();
    }
    const d = page.locator('[data-choose-dialog]');
    await d.waitFor({ state: 'visible' });
    if (c.state.form === 'filled' || c.state.form === 'sent') {
      await d.locator('input[name="pincode"]').fill('492001');
      await d.getByRole('combobox').nth(1).fill('Honda');
      await d.getByRole('option').first().click();
      await d.getByRole('combobox').nth(2).fill('Activa');
      await d.getByRole('option').first().click();
      await d.locator('textarea').fill('Noise from the front brakes, worse when it rains');
    }
    if (c.state.form === 'errors' || c.state.form === 'sent') {
      await d.locator('button[type="submit"]').click();
      await settleApi(page);
    }
  }
  if (c.code === 'API-WS-LISTING' && c.state.form === 'open')
    await clickIfPresent(main.locator('[data-track="workshop_listing_address"]'), notes, 'no address button');
  if (c.code === 'API-ADM-WSLISTING') {
    await clickIfPresent(
      main
        .getByText(/Sahu Auto Works|साहू ऑटो वर्क्स/)
        .filter({ visible: true })
        .first(),
      notes,
      'no workshop row',
    );
    await settleApi(page);
    if (c.state.turn === 'look')
      await clickIfPresent(
        page.locator('section[data-listing-stage="decide"] button').first(),
        notes,
        'no look button',
      );
    await settleApi(page);
  }

  // Workshop job card of a home visit: open the offer-to-move form, or try a wrong code.
  if (c.code === 'API-WS-HOMEJOB') {
    if (c.state.job === 'offer-move') {
      // A job the mechanic has reached is not on the portal home's "Today" list since the portal redesign
      // (2026-11-27): it lives in Jobs, opened in place with `?job=`. Pressing a button that is not there waited out
      // the 90 s budget (audit 2026-11-30).
      let move = main.locator('[data-track="workshop_home_move_open"]').first();
      if ((await move.count()) === 0) {
        const prefix = new URL(page.url()).pathname.startsWith('/hi') ? '/hi' : '';
        await page.goto(`${prefix}/partner/workshop/jobs?job=${HOME_JOB_CODE}`);
        await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
        move = main.locator('[data-track="workshop_home_move_open"]').first();
      }
      await clickIfPresent(move, notes, 'no offer-to-move button');
      await settleApi(page);
    } else if (c.state.job === 'arrival-wrong' || c.state.job === 'arrival-locked') {
      const code = main.locator('input[name="arrivalCode"]').first();
      if ((await code.count()) === 0) notes.push('no arrival form');
      else {
        await code.fill('1111');
        await main.locator('input[name="odometer"]').first().fill('21400');
        await main.locator('form:has(input[name="arrivalCode"]) button[type="submit"]').first().click();
        await settleApi(page);
      }
    }
  }

  // Workshop analytics (design 2026-11-15): open the admin Workshops tab; open Performance (and the 90-day preset).
  if (c.code === 'API-ADM-WORKSHOPS') {
    const tab = main.locator('[data-track="admin_analytics_tab_workshops"]');
    if ((await tab.count()) === 0) notes.push('no Workshops tab');
    else {
      await tab.click();
      await settleApi(page);
    }
  }
  // Growth (founder 2026-12-01): open the tab, then the chosen grouping.
  if (c.code === 'API-ADM-GROWTH') {
    const tab = main.locator('[data-track="admin_analytics_tab_growth"]');
    if ((await tab.count()) === 0) notes.push('no Growth tab');
    else {
      await tab.click();
      await settleApi(page);
      const gran = c.state.gran ?? 'day';
      if (gran !== 'day') {
        await main.locator(`[data-track="admin_growth_by_${gran}"]`).click();
        await settleApi(page);
      }
    }
  }
  // Links (founder 2026-12-24): open the tab.
  if (c.code === 'API-ADM-LINKS') {
    const tab = main.locator('[data-track="admin_analytics_tab_links"]');
    if ((await tab.count()) === 0) notes.push('no Links tab');
    else {
      await tab.click();
      await settleApi(page);
    }
  }
  // Home (review 2026-12-25): the waiting rows stand in the order of their urgency, whatever their numbers are.
  if (c.code === 'API-ADM-HOME') {
    const shown = await main
      .locator('[data-home-attention] [data-queue]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-queue') ?? ''));
    const ranks = shown.map((q) => URGENCY.indexOf(q));
    if (ranks.some((r, i) => r < 0 || r < (ranks[i - 1] ?? 0)))
      // A note would only be printed beside another finding: a wrong order fails the case by itself.
      throw new Error(`waiting rows out of their order: ${shown.join(', ')}`);
  }
  // WhatsApp (founder 2026-12-25): open the tab; the people come with a second question.
  if (c.code === 'API-ADM-WHATSAPP') {
    const tab = main.locator('[data-track="admin_analytics_tab_whatsapp"]');
    if ((await tab.count()) === 0) notes.push('no WhatsApp tab');
    else {
      await tab.click();
      await settleApi(page);
    }
  }
  // Campaigns (founder 2026-12-25): the address opens the tab; one campaign, or a new one, is a press away.
  if (c.code === 'API-ADM-CAMPAIGNS') {
    const view = c.state.view ?? 'list';
    if (!['empty', 'list', 'error'].includes(view)) {
      const press =
        view === 'new'
          ? main.locator('[data-track="admin_campaign_new"]')
          : main.locator(`#campaign-${campaignId(view)}`);
      if ((await press.count()) === 0) notes.push(`no way to ${view}`);
      else {
        await press.first().click();
        await settleApi(page);
      }
    }
  }
  // The Numbers tab (/partner/workshop/numbers, 2026-11-27 tab split) shows Performance without a toggle.
  if (c.code === 'API-WS-PERFORMANCE') {
    await settleApi(page);
    if (c.state.perf === 'ninety') {
      await main.locator('[data-track="workshop_analytics_preset_90"]').click();
      await settleApi(page);
    }
  }

  // Job photos: an upload the API refuses (workshop), the gate refusing 'vehicle received' (workshop), the viewer (customer).
  if (c.code === 'API-WS-PHOTOS') {
    if (c.state.photos === 'upload-error') {
      const input = main.locator('input[type="file"]').first();
      if ((await input.count()) === 0) notes.push('no photo input');
      else {
        await input.setInputFiles({
          name: 'notes.jpg',
          mimeType: 'image/jpeg',
          buffer: Buffer.from('not a picture'),
        });
        await settleApi(page);
      }
    } else if (c.state.photos === 'gate') {
      const km = main.locator('input[name="odometer"]').first();
      if ((await km.count()) === 0) notes.push('no odometer form');
      else {
        await km.fill('21400');
        const submit = main.locator('form:has(input[name="odometer"]) button[type="submit"]').first();
        // Since QA pass 3 (bug 6) the button is disabled with its reason while a required before photo is missing, so
        // the API gate is never reached; clicking a disabled button waited out the test timeout (2026-11-16).
        if (await submit.isDisabled()) {
          const reason = await submit.getAttribute('aria-describedby');
          if (!reason || (await page.locator(`[id="${reason}"]`).count()) === 0)
            notes.push('vehicle received disabled without a visible reason');
        } else {
          await submit.click();
          await settleApi(page);
        }
      }
    }
  }
  // Workshops tier 1: open the customer's reschedule form.
  if (c.code === 'API-SVC-RESCHEDULE' && c.state.form === 'open') {
    const link = main.getByRole('button', { name: /change date or time|तारीख़ या समय बदलें/i }).first();
    if ((await link.count()) === 0) notes.push('no reschedule link');
    else await link.click();
  }
  // Workshops tier 3: the tap on "Pay online" answered with BILL_NOT_PAYABLE; the staff cancel form.
  if (c.code === 'API-SVC-PAYBILL' && c.state.pay === 'error') {
    const pay = main.getByRole('button', { name: /pay online|ऑनलाइन भुगतान करें/i }).first();
    if ((await pay.count()) === 0) notes.push('no pay online button');
    else {
      await pay.click();
      await settleApi(page);
    }
  }
  // Orders and Services list rows; the card's detail (reason lines, ranked suggestions, cancel form) is in the side panel.
  if (c.code === 'API-ADM-QUEUE' && !['empty', 'closed-all', 'error'].includes(String(c.state.queue))) {
    await clickIfPresent(main.locator('[data-admin-table]:visible button:visible'), notes, 'no order row');
    await settleApi(page);
  }
  if (c.code === 'API-ADM-SVCROUTE') {
    await clickIfPresent(main.locator('[data-admin-table]:visible button:visible'), notes, 'no request row');
    await settleApi(page);
  }
  if (c.code === 'API-ADM-SVCROUTE' && c.state.form === 'cancel') {
    const open = main.getByRole('button', { name: /cancel this request|यह अनुरोध रद्द करें/i }).first();
    if ((await open.count()) === 0) notes.push('no staff cancel button');
    else await open.click();
  }
  if (c.code === 'API-PDP-GALLERY' && c.state.viewer === 'open') {
    const big = page
      .locator(
        '[data-product-media] button[aria-label*="larger" i], [data-product-media] button[aria-label*="बड़ी" i]',
      )
      .first();
    if ((await big.count()) === 0) notes.push('no photo to enlarge (none has no viewer)');
    else await big.click();
  }
  if (c.code === 'API-PDP-PRICE-HISTORY' && c.state.panel === 'open') {
    // The link exists only where records exist ("none" has no link); "90 days" only where the panel offers it.
    const link = page.getByRole('button', { name: /^(price history|पुरानी कीमतें)$/i }).first();
    if ((await link.count()) === 0) notes.push('no price history link (no records: nothing to open)');
    else {
      await link.click();
      if (c.state.range === '90') {
        const ninety = page.getByRole('dialog').getByRole('button', { name: /^(90 days|90 दिन)$/ });
        if ((await ninety.count()) === 0) notes.push('no 90-day choice (not enough records)');
        else await ninety.click();
      }
    }
  }
  if (c.code === 'API-SVC-PHOTOS' && c.state.viewer === 'open') {
    const thumb = main.locator('section[aria-labelledby$="-photos-title"] button').first();
    if ((await thumb.count()) === 0) notes.push('no photo thumbnail');
    else await thumb.click();
  }

  // Messages: the request form sent empty shows the field error in words.
  if (c.code === 'API-USTAAD-MESSAGES' && c.state.to === 'form-errors') {
    const form = main.locator('form');
    await form.waitFor({ timeout: 5_000 }).catch(() => notes.push('no request form'));
    await clickIfPresent(form.locator('button[type="submit"]'), notes, 'no send button');
    await settleApi(page);
  }

  // Conversation: open the panel the state names. `blocked` is More, Block, then the confirm (the page then shows the
  // "you blocked" card with Unblock); the other panels need an open conversation (the composer or the More button).
  if (c.code === 'API-USTAAD-THREAD' && c.state.thread !== 'error') {
    const track = (name: string) => page.locator(`[data-track="${name}"]`);
    await track('ustaad_thread_more')
      .first()
      .waitFor({ timeout: 5_000 })
      .catch(() => notes.push('the conversation did not load'));
    if (c.state.thread === 'blocked') {
      await clickIfPresent(track('ustaad_thread_more'), notes, 'no More button');
      await clickIfPresent(track('ustaad_thread_block'), notes, 'no Block button');
      await clickIfPresent(track('ustaad_thread_block_confirm'), notes, 'no block confirm');
    } else {
      const panel = String(c.state.panel);
      if (panel === 'voice')
        await clickIfPresent(track('ustaad_message_voice_open'), notes, 'no voice button');
      if (panel === 'photo')
        await clickIfPresent(track('ustaad_message_photo_open'), notes, 'no photo button');
      if (['more', 'report', 'block-confirm'].includes(panel))
        await clickIfPresent(track('ustaad_thread_more'), notes, 'no More button');
      if (panel === 'report') await clickIfPresent(track('ustaad_thread_report'), notes, 'no Report button');
      if (panel === 'block-confirm')
        await clickIfPresent(track('ustaad_thread_block'), notes, 'no Block button');
      notes.push(...(await prepareComposerBar(page, c)));
    }
    await settleApi(page);
  }

  // Discover: press Connect on the first card; the API answers the daily cap and the words show.
  if (c.code === 'API-USTAAD-DISCOVER' && c.state.discover === 'cap') {
    const connect = page.locator('[data-track="ustaad_discover_connect"]');
    await connect
      .first()
      .waitFor({ timeout: 5_000 })
      .catch(() => notes.push('no Connect button'));
    await clickIfPresent(connect, notes, 'no Connect button');
    await settleApi(page);
  }

  // Discover suggestions: type two letters in the search field; the list opens (the debounce and the answer settle).
  if (c.code === 'API-USTAAD-DISCOVER-SUGGEST') {
    const field = page.getByRole('combobox');
    await field
      .first()
      .waitFor({ timeout: 5_000 })
      .catch(() => notes.push('no search combobox'));
    await field.first().fill('su');
    await page
      .locator('[role="listbox"]')
      .first()
      .waitFor({ timeout: 5_000 })
      .catch(() => notes.push('no suggestion list'));
    if (c.state.suggest !== 'loading') await settleApi(page);
  }

  // Profile (redesign 2026-11-30): the About tab, or the "more" sheet where Connect now sits.
  if (
    c.code === 'API-USTAAD-PROFILE' &&
    (c.state.tab === 'about' || c.state.tab === 'best' || c.state.tab === 'more')
  ) {
    const target =
      c.state.tab === 'about' || c.state.tab === 'best'
        ? page.locator(`#profile-tab-${c.state.tab}`)
        : page.locator('.u-actions button[aria-haspopup="dialog"]');
    await target
      .first()
      .waitFor({ timeout: 5_000 })
      .catch(() => notes.push(c.state.tab === 'about' ? 'no About tab' : 'no more button'));
    await clickIfPresent(target, notes, c.state.tab === 'about' ? 'no About tab' : 'no more button');
    await settleApi(page);
  }

  if (c.code === 'API-USTAAD-CREATE') await prepareCreate(page, c, notes);
  if (c.code === 'API-USTAAD-JOIN') await prepareJoin(page, c, notes);
  if (c.code === 'API-MECHANIC-APPLY') await prepareMechanicApply(page, c, notes);
  if (c.code === 'API-USTAAD-WELCOME') await prepareWelcome(page, c, notes);
  if (c.code === 'API-USTAAD-ATTEST') await prepareAttest(page, c, notes);
  if (c.code === 'API-USTAAD-POST-SHEETS') await preparePostSheet(page, c, notes);
  if (c.code === 'API-USTAAD-STAFF-SHEET') await prepareStaffSheet(page, c, notes);
  if (c.code === 'API-USTAAD-STAFF-READ') await prepareStaffRead(page, c, notes);
  // Role leak (founder 2026-12-02): no member page of the network ever renders a staff element.
  if (c.code.startsWith('API-USTAAD-') && c.auth !== 'admin') await assertNoStaffTools(page, c.code);

  // Story viewer: open the first ring; "paused" presses the Auto next switch off.
  if (c.code === 'API-USTAAD-STORY-VIEWER') {
    const ring = main.locator('ul li button:has(.story-ring)');
    await ring
      .first()
      .waitFor({ timeout: 5_000 })
      .catch(() => notes.push('no story ring'));
    if (await clickIfPresent(ring, notes, 'no story ring')) {
      const auto = page.locator('dialog[open] button[aria-describedby="story-auto-help"]');
      await auto
        .first()
        .waitFor({ timeout: 5_000 })
        .catch(() => notes.push('the viewer did not open'));
      if (c.state.playback === 'paused') await clickIfPresent(auto, notes, 'no Auto next switch');
    }
    await settleApi(page);
  }
  return notes;
}

/** The queues of Home by urgency: the first four are what somebody waits for on the road, at the door or for their money. */
const URGENCY = [
  'kpi_needsRouting',
  'queue_roadside',
  'kpi_support',
  'kpi_refundsWaiting',
  'kpi_refundsChecking',
  'analytics_api_servicesToRoute',
  'queue_reports',
  'queue_cod',
  'queue_quotes',
  'kpi_applications',
  'queue_verify',
  'kpi_priceRequests',
  'queue_changes',
  'queue_finish',
  'queue_flags',
  'kpi_reviews',
];

export const apiHooks: ApiHooks = {
  async install(page, c, now, own = []) {
    const uid = UID[c.auth] ?? UID.customer ?? 'audit-customer';
    await mockFirebase(page, uid, PHONE, now, c.code !== 'API-HOME-WELCOME');
    return installApi(page, c, [...own, ...auditMocksFor(c)]);
  },
  seed(c, now) {
    const uid = UID[c.auth];
    if (!uid) return {};
    // Home welcome (founder 2026-12-02): an account just created here, email not verified yet.
    if (c.code === 'API-HOME-WELCOME')
      return {
        ...persistedUser(uid, PHONE, now, false),
        [WELCOME_KEY]: JSON.stringify({ uid, at: now }),
      };
    return persistedUser(uid, PHONE, now);
  },
  prepare: prepareApi,
};
