/**
 * Page set-up of the Mechanic Network join, welcome, attest and post-sheet rows (spec 23 § 21i-L, batch I): press
 * what the case's state names so the shot shows that state. Every click is bounded (`clickIfPresent`), and a state
 * the screen cannot reach (Block on one's own post) is noted and the page shows as it is. Not run in the worktree
 * (no real-mode build); the first CI run proves the selectors.
 */
import type { Locator, Page } from '@playwright/test';
import type { AuditCase } from '../cases.ts';
import { clickIfPresent } from './hook-click.ts';

const settle = (page: Page) => page.waitForTimeout(500);
const WAIT_MS = 5_000;

async function appears(target: Locator, notes: string[], what: string): Promise<boolean> {
  try {
    await target.first().waitFor({ timeout: WAIT_MS });
    return true;
  } catch {
    notes.push(`${what} did not appear`);
    return false;
  }
}

// ── Join ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Answers of one step, enough for the next check to pass. */
async function fillJoinStep(page: Page, step: number, notes: string[]): Promise<void> {
  const form = page.locator('main form');
  const pick = (name: string) =>
    clickIfPresent(form.locator(`label:has(input[name="${name}"])`), notes, `no ${name} choice`);
  if (step === 1) await pick('track');
  if (step === 2) await pick('specialities');
  if (step === 3) {
    await form.locator('#uj-name').fill('Ramesh Sahu');
    await form.locator('#uj-pincode').fill('492001');
    await form.locator('#uj-years').fill('4');
    await form.locator('#uj-area').fill('Telibandha');
    await pick('workPlace');
  }
}

export async function prepareJoin(page: Page, c: AuditCase, notes: string[]): Promise<void> {
  // Signed out shows the sign-in card only: there is no form to walk through.
  if (c.auth !== 'customer') return;
  // Not eligible (no workshop or approved mechanic link): the page shows the explanation card, not the form.
  if (c.state.link === 'not-eligible') return;
  const target = Number(c.state.step);
  const form = page.locator('main form');
  if (!(await appears(form, notes, 'the join form'))) return;
  const next = form.locator('button[type="submit"]');
  // `errors` stops one step short of the answers and presses Next with the step still empty.
  const filled = c.state.form === 'errors' ? target - 1 : target;
  for (let step = 1; step <= filled && step < 5; step += 1) {
    await fillJoinStep(page, step, notes);
    await clickIfPresent(next, notes, `no Next on step ${String(step)}`);
    await settle(page);
  }
  if (c.state.form === 'errors') {
    if (target === 4) notes.push('step 4 has no required answer, so no error to show');
    else {
      await clickIfPresent(next, notes, `no Next on step ${String(target)}`);
    }
  }
  await settle(page);
}

// ── Apply as a mechanic (founder 2026-12-01) ──────────────────────────────────────────────────────────────────

/** `form=filled` selects chips, years, area and radius; `form=errors` presses Submit on the empty form. */
export async function prepareMechanicApply(page: Page, c: AuditCase, notes: string[]): Promise<void> {
  if (c.auth !== 'customer') return;
  const form = page.locator('main form');
  if (!(await appears(form, notes, 'the mechanic application form'))) return;
  const choice = (name: string, n: number) =>
    clickIfPresent(
      form.locator(`label:has(input[name="${name}"])`).nth(n),
      notes,
      `no ${name} choice ${String(n)}`,
    );
  if (c.state.form === 'filled') {
    await form.locator('#mech-name').fill('Ramesh Sahu');
    await choice('specialities', 0);
    await choice('specialities', 8);
    await form
      .locator('#mech-yearsClaimed')
      .selectOption('6')
      .catch(() => notes.push('no years select'));
    // The PIN is typed (founder 2026-12-21): any Chhattisgarh PIN, no list to choose from.
    await form.locator('#mech-pincode').fill('492001');
    await choice('serviceRadiusKm', 1);
    await choice('track', 1);
    await choice('workPlace', 0);
    await form
      .locator('#mech-profileConsent')
      .check()
      .catch(() => notes.push('no profile consent'));
    await form.locator('#mech-note').fill('Gudhiyari side');
  }
  if (c.state.form === 'errors') {
    await clickIfPresent(form.locator('button[type="submit"]'), notes, 'no Submit');
  }
  await settle(page);
}

// ── Welcome ───────────────────────────────────────────────────────────────────────────────────────────────────

const CARDS_BEFORE: Readonly<Record<string, number>> = { middle: 2, last: 5 };

export async function prepareWelcome(page: Page, c: AuditCase, notes: string[]): Promise<void> {
  const deck = page.locator('section[aria-roledescription="carousel"]');
  if (c.state.tutorial === 'error') return;
  if (!(await appears(deck, notes, 'the guide cards'))) return;
  const next = deck.locator('> div:last-child > button:last-child');
  for (let n = 0; n < (CARDS_BEFORE[String(c.state.tutorial)] ?? 0); n += 1) {
    await clickIfPresent(next, notes, 'no Next button');
    await page.waitForTimeout(150);
  }
  await settle(page);
}

// ── Attest ────────────────────────────────────────────────────────────────────────────────────────────────────

/** A security check that answers at once: the real widget is Cloudflare's script, which a shot never reaches. */
async function stubSecurityCheck(page: Page): Promise<void> {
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
}

export async function prepareAttest(page: Page, c: AuditCase, notes: string[]): Promise<void> {
  const mode = String(c.state.attest);
  if (mode === 'loading' || mode === 'gone' || mode === 'ask') return;
  const trigger = (name: string) => page.locator(`[data-disclosure-trigger="attest-${name}"]`);
  if (!(await appears(trigger('confirm'), notes, 'the question'))) return;
  const submit = page.locator('main form button[type="submit"]');
  if (mode === 'confirm-errors') {
    await clickIfPresent(trigger('confirm'), notes, 'no confirm button');
    await clickIfPresent(submit, notes, 'no send button');
  }
  if (mode === 'location-denied') {
    await clickIfPresent(trigger('confirm'), notes, 'no confirm button');
    await clickIfPresent(
      page.locator('button[aria-describedby^="attest-location-hint"]'),
      notes,
      'no location button',
    );
  }
  if (mode === 'decline') await clickIfPresent(trigger('decline'), notes, 'no decline button');
  if (mode === 'done') {
    await clickIfPresent(trigger('decline'), notes, 'no decline button');
    await stubSecurityCheck(page);
    await clickIfPresent(submit, notes, 'no send button');
    notes.push(
      'done needs NEXT_PUBLIC_TURNSTILE_SITE_KEY in the build; without it the form shows the check error',
    );
  }
  await settle(page);
}

// ── Post sheets ───────────────────────────────────────────────────────────────────────────────────────────────

export async function preparePostSheet(page: Page, c: AuditCase, notes: string[]): Promise<void> {
  const sheet = String(c.state.sheet);
  const post = String(c.state.post);
  if (post === 'gone' || sheet === 'none') return;
  const track = (name: string) => page.locator(`[data-track="${name}"]`);
  const dialog = page.locator('dialog[open]');
  if (!(await appears(track('ustaad_post_more'), notes, 'the post'))) return;
  if (sheet === 'photo') {
    // Founder 2026-11-30: a tap on a post photo opens the full-screen viewer (it waits out the double-tap window).
    await clickIfPresent(page.locator('[data-photo-open]').first(), notes, 'no photo to open');
    await appears(dialog, notes, 'the photo viewer');
    await settle(page);
    return;
  }
  if (sheet === 'pdf') {
    // Decision 2026-11-30: the PDF card opens the in-app viewer; wait for the pages to be drawn.
    await clickIfPresent(page.locator('[data-pdf-open]').first(), notes, 'no PDF to open');
    if (await appears(dialog, notes, 'the PDF viewer')) {
      await appears(dialog.locator('[data-pdf-page] canvas').first(), notes, 'a drawn PDF page');
    }
    await settle(page);
    return;
  }
  if (sheet === 'comments' || sheet === 'comments-voice') {
    await clickIfPresent(track('ustaad_post_comment'), notes, 'no Comment button');
    await appears(dialog, notes, 'the comments sheet');
    // Redesign 2026-11-30: the pinned composer's mic opens the hold-to-talk recorder.
    if (sheet === 'comments-voice')
      await clickIfPresent(dialog.locator('button.u-mic'), notes, 'no voice reply button');
    await settle(page);
    return;
  }
  await clickIfPresent(track('ustaad_post_more'), notes, 'no More button');
  if (!(await appears(dialog, notes, 'the menu'))) return;
  const rows = dialog.locator('ul li button');
  // A visible post lists Copy link first; a held one does not. Others: Report, Hide, Mute, Block; own: Delete.
  const mine = post === 'mine' || post === 'held';
  const lead = post === 'held' ? 0 : 1;
  const row = (index: number, what: string) => clickIfPresent(rows.nth(index), notes, `no ${what} row`);
  if (sheet === 'report' || sheet === 'report-error') {
    if (mine) notes.push('Report is not offered on one’s own post');
    else await row(lead, 'Report');
  }
  if (sheet === 'report-error' && !mine)
    await clickIfPresent(dialog.locator('form button[type="submit"]'), notes, 'no Send report button');
  if (sheet === 'block') {
    if (mine) notes.push('Block is not offered on one’s own post');
    else await row(lead + 3, 'Block');
  }
  // Own post rows: [Copy link], Edit, Delete (Edit, founder 2026-12-01).
  if (sheet === 'edit') {
    if (mine) {
      await row(lead, 'Edit');
      await dialog
        .locator('form')
        .waitFor({ timeout: 5_000 })
        .catch(() => notes.push('no edit form'));
    } else notes.push('Edit is only offered on one’s own post');
  }
  if (sheet === 'delete') {
    if (mine) await row(lead + 1, 'Delete');
    else notes.push('Delete is only offered on one’s own post');
  }
  await settle(page);
}

// ── Staff view (founder 2026-12-02; spec 23 § 21-ST) ─────────────────────────────────────────────────────────

const STAFF_ELEMENTS =
  '[data-staff-view], [data-staff-tools], [data-staff-panel], [data-staff-read], [data-staff-read-tools], [data-staff-member-only]';

/** Role leak: a member never gets the Staff view pill or any staff tool (throws, so the case fails). */
export async function assertNoStaffTools(page: Page, where: string): Promise<void> {
  const leaked = await page.locator(STAFF_ELEMENTS).count();
  if (leaked > 0)
    throw new Error(`role leak: ${String(leaked)} staff element(s) rendered for a member (${where})`);
}

/**
 * `API-USTAAD-STAFF-SHEET`: a staff session opens the staff tools on a post (⋯ sheet), on a comment (the inline
 * disclosure in the replies sheet) and on a profile (More sheet), and picks the first decision so the reason form
 * shows. The same steps as a member must show no staff element at all. For staff, a missing pill or panel fails the
 * case (never a silent note).
 */
export async function prepareStaffSheet(page: Page, c: AuditCase, notes: string[]): Promise<void> {
  const staff = c.auth === 'admin';
  const surface = String(c.state.surface);
  const dialog = page.locator('dialog[open]');
  if (staff && !(await appears(page.locator('[data-staff-view]'), notes, 'the Staff view pill')))
    throw new Error('Staff view pill missing for a staff session');
  if (surface === 'post-menu') {
    await clickIfPresent(page.locator('[data-track="ustaad_post_more"]'), notes, 'no More button');
    if (!(await appears(dialog, notes, 'the menu'))) throw new Error('post menu did not open');
    if (staff) await clickIfPresent(dialog.locator('ul li button').last(), notes, 'no Staff tools row');
  } else if (surface === 'comment') {
    await clickIfPresent(page.locator('[data-track="ustaad_post_comment"]'), notes, 'no Comment button');
    if (!(await appears(dialog, notes, 'the comments sheet'))) throw new Error('comments sheet did not open');
    if (staff) {
      const tools = dialog.locator('[data-staff-tools] button');
      if (!(await appears(tools, notes, 'Staff tools on a comment')))
        throw new Error('Staff tools missing on a comment for a staff session');
      await clickIfPresent(tools.first(), notes, 'no Staff tools button');
    }
  } else {
    const more = page.locator('.u-actions button[aria-haspopup="dialog"]');
    await appears(more, notes, 'the More button');
    await clickIfPresent(more, notes, 'no More button');
    if (!(await appears(dialog, notes, 'the More sheet'))) throw new Error('profile More sheet did not open');
    if (staff) await clickIfPresent(dialog.locator('[data-staff-open]'), notes, 'no Staff tools row');
  }
  await settle(page);
  if (!staff) {
    await assertNoStaffTools(page, surface);
    return;
  }
  const panel = page.locator('[data-staff-panel]');
  if (!(await appears(panel, notes, 'the staff panel'))) throw new Error(`staff panel missing (${surface})`);
  await clickIfPresent(panel.locator('button[aria-pressed]').first(), notes, 'no decision choice');
  await settle(page);
}

/**
 * `API-USTAAD-STAFF-READ` (Q-U-STAFF1): a staff reader sees the read-only note and no member control; the post ⋯
 * sheet, the comment disclosure and the profile action open the staff panel, where the first decision is picked so the
 * reason, note, consequence and confirm show. Any missing piece fails the case.
 */
export async function prepareStaffRead(page: Page, c: AuditCase, notes: string[]): Promise<void> {
  const surface = String(c.state.surface);
  const dialog = page.locator('dialog[open]');
  if (!(await appears(page.locator('[data-staff-read]'), notes, 'the read-only note')))
    throw new Error('read-only staff note missing');
  const memberControls = [
    '[data-track="ustaad_post_like"]',
    '[data-track="ustaad_post_save"]',
    '[data-track="ustaad_post_share"]',
    '[data-track="ustaad_story_add"]',
    '[data-track="ustaad_home_ask"]',
    '[data-track="ustaad_feed_following"]',
    '[data-track="ustaad_header_messages"]',
    '[data-track="ustaad_tab_create"]',
    '[data-track="ustaad_tab_me"]',
  ].join(', ');
  const leaked = await page.locator(memberControls).count();
  if (leaked > 0) throw new Error(`staff reader: ${String(leaked)} member control(s) drawn`);
  if (surface === 'feed' || surface === 'post-menu') {
    await clickIfPresent(page.locator('[data-track="ustaad_post_more"]'), notes, 'no More button');
    if (!(await appears(dialog, notes, 'the menu'))) throw new Error('post menu did not open');
    if ((await dialog.locator('ul li button').count()) !== 1)
      throw new Error('a staff reader post menu must hold only Staff tools');
    await clickIfPresent(dialog.locator('ul li button').first(), notes, 'no Staff tools row');
  } else if (surface === 'comment') {
    await clickIfPresent(page.locator('[data-track="ustaad_post_comment"]'), notes, 'no Comment button');
    if (!(await appears(dialog, notes, 'the comments sheet'))) throw new Error('comments sheet did not open');
    if ((await dialog.locator('form textarea').count()) > 0)
      throw new Error('a staff reader got the reply composer');
    const tools = dialog.locator('[data-staff-tools] button');
    if (!(await appears(tools, notes, 'Staff tools on a comment')))
      throw new Error('Staff tools missing on a comment');
    await clickIfPresent(tools.first(), notes, 'no Staff tools button');
  } else {
    await clickIfPresent(page.locator('[data-staff-open]'), notes, 'no Staff tools action');
  }
  await settle(page);
  const panel = page.locator('[data-staff-panel]');
  if (!(await appears(panel, notes, 'the staff panel'))) throw new Error(`staff panel missing (${surface})`);
  await clickIfPresent(panel.locator('button[aria-pressed]').first(), notes, 'no decision choice');
  await settle(page);
}
