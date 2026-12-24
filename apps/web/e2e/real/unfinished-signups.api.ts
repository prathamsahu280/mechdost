/**
 * Admin → Customers → Unfinished sign-ups (founder 2026-12-24, spec 08): who asked for a code and did not get in. A staff member calls,
 * marks the number, and is told when a colleague was faster. The rules behind it: `apps/api/test/code-attempts.test.ts`,
 * `packages/db/test/code-attempts.test.ts`.
 */
import AxeBuilder from '@axe-core/playwright';
import en from '../../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import type { Mock, Reply } from '../state-audit/api-mode/mock-api.ts';
import { attempt } from '../state-audit/api-mode/signups-fixtures.ts';
import { expect, test } from './open.ts';

const TEXT = { en: en.adminSignups, hi: hi.adminSignups };
const ROW = 'API-ADM-SIGNUPS';
const PATH = '/admin/customers?tab=signups';

/** Keeps what was sent, and answers as `reply` says. */
function marks(reply: (body: Record<string, unknown>) => Reply) {
  const sent: Record<string, unknown>[] = [];
  const mock: Mock = {
    method: 'POST',
    path: /^\/admin\/code-attempts\/[^/]+\/mark$/,
    reply: ({ body }) => {
      sent.push(body as Record<string, unknown>);
      return reply(body as Record<string, unknown>);
    },
  };
  return { sent, mock };
}

for (const locale of ['en', 'hi'] as const) {
  const t = TEXT[locale];

  test(`a number is called and marked, by keyboard (${locale})`, async ({ page, open }) => {
    const { sent, mock } = marks(({ mark, note }) => ({ body: { mark, note, markVersion: 1 } }));
    await open({ role: 'admin', row: ROW, state: { signups: 'list' }, path: PATH, locale, own: [mock] });
    const line = page.getByRole('listitem').filter({ hasText: '+91 98110 00002' });
    await expect(
      line.getByRole('link', { name: t.call.replace('{phone}', '+91 98110 00002') }),
    ).toHaveAttribute('href', 'tel:+919811000002');
    await expect(line).toContainText(t.reason_google);
    const opener = line.getByRole('button', { name: t.openMark });
    await opener.focus();
    await page.keyboard.press('Enter');
    const called = line.getByRole('radio', { name: t.mark_called });
    await expect(called).toBeFocused();
    await expect(called).not.toBeChecked(); // nothing is chosen for them

    // Escape closes the form and the button has the focus again.
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(called).toBeFocused();
    await page.keyboard.press('Enter'); // sent without a choice
    await expect(line.getByRole('alert')).toHaveText(t.errMark);
    expect(sent).toEqual([]);
    await page.keyboard.press('Space');
    await expect(called).toBeChecked();
    await page.keyboard.press('Enter');
    await expect(line.getByRole('alert')).toHaveText(t.errNote);
    await expect(line.getByRole('combobox', { name: t.noteLabel })).toBeFocused();
    await line.getByRole('combobox').selectOption({ label: t.note_no_answer });
    await line.getByRole('button', { name: t.save }).click();
    const said = page.getByText(t.done_called, { exact: true });
    await expect(said).toBeFocused();
    expect(sent).toEqual([{ markVersion: 0, mark: 'called', note: 'no_answer' }]);
  });

  test(`both lists read well: axe, no sideways scroll, a masked number is no link (${locale})`, async ({
    page,
    open,
  }) => {
    await open({
      role: 'admin',
      row: ROW,
      state: { signups: 'list', stress: 'long-text' },
      path: PATH,
      locale,
    });
    await expect(page.getByText(t.recent)).toBeVisible();
    // The console folds paragraphs over 90 characters away: nothing a caller needs may be one.
    await expect(page.getByText(t.intro)).toBeVisible();
    await expect(page.getByText(t.reason_other)).toBeVisible();
    await expect(page.getByText(/^Venkatanarasimharajuvaripeta/)).toBeVisible();
    await expect(page.getByText(t.earlier.split(':')[0] ?? '', { exact: false })).toBeVisible();
    await expect(page.getByText('••••••0005')).toBeVisible();
    await expect(page.getByRole('link', { name: /0005/ })).toHaveCount(0);
    const check = async () => {
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        const { violations } = await new AxeBuilder({ page }).include('main').analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html ?? ''}`)).toEqual([]);
        if (process.env.SIGNUP_SHOTS) {
          const width = String(page.viewportSize()?.width);
          const view = (await page.getByText(t.kind_staff).count()) > 0 ? 'all' : 'open';
          await page.locator('main').screenshot({
            path: `${process.env.SIGNUP_SHOTS}/signups-${locale}-${width}-${view}-${colorScheme}.png`,
          });
        }
      }
    };
    await page.getByRole('button', { name: t.openMark }).first().click();
    await check();
    await page.getByRole('radio', { name: t.view_all }).check({ force: true });
    await expect(page.getByText(t.kind_staff)).toBeVisible();
    const inNow = page.getByRole('listitem').filter({ hasText: t.status_finished });
    await expect(inNow).toBeVisible();
    await expect(inNow.getByRole('button')).toHaveCount(0);
    await check();
  });
}

test('a stranger cannot put words on the screen: a code is never shown, only what we say about it', async ({
  page,
  open,
}) => {
  const failed = (n: number, failCode: string) =>
    attempt(n, { status: 'send_failed', failStep: 'send', failCode });
  const list: Mock = {
    method: 'GET',
    path: /^\/admin\/code-attempts$/,
    reply: () => ({
      body: {
        // The API lets no such code through (`knownFailCode`); the screen does not rely on it.
        items: [failed(1, 'auth/call-9876543210-for-your-refund'), failed(2, 'auth/too-many-requests')],
        nextCursor: null,
      },
    }),
  };
  await open({ role: 'admin', row: ROW, state: { signups: 'list' }, path: PATH, own: [list] });
  const lines = page.locator('main').getByRole('listitem');
  await expect(lines.filter({ hasText: '+91 98110 00001' })).toContainText(TEXT.en.reason_other);
  await expect(lines.filter({ hasText: '+91 98110 00002' })).toContainText(TEXT.en.reason_too_many);
  await expect(page.locator('main')).not.toContainText(/refund|auth\//);
});

test('a colleague was faster: said, and the list is asked for again', async ({ page, open }) => {
  const t = TEXT.en;
  const { mock } = marks(() => ({ status: 409, code: 'STALE_MARK' }));
  await open({ role: 'admin', row: ROW, state: { signups: 'list' }, path: PATH, own: [mock] });
  await page.getByRole('button', { name: t.openMark }).first().click();
  await page.getByRole('radio', { name: t.mark_sorted }).check({ force: true });
  await page.getByRole('combobox', { name: t.noteLabel }).selectOption('helped');
  const again = page.waitForRequest((r) => r.method() === 'GET' && r.url().includes('/admin/code-attempts'));
  await page.getByRole('button', { name: t.save }).click();
  await again;
  await expect(page.getByText(t.stale)).toBeFocused();
});

test('nothing to do, and a list that does not come', async ({ page, open }) => {
  const t = TEXT.en;
  await open({ role: 'admin', row: ROW, state: { signups: 'empty' }, path: PATH });
  await expect(page.getByText(t.empty_unfinished)).toBeVisible();
  await page.getByRole('radio', { name: t.view_all }).check({ force: true });
  await expect(page.getByText(t.empty_all)).toBeVisible();
});

test('the other parts of Customers never ask for the numbers', async ({ page, open, isMobile }) => {
  test.skip(isMobile, 'the side bar is the desktop way there and back; the parts are the same code');
  const reviews: Mock = { method: 'GET', path: /^\/admin\/reviews/, reply: () => ({ body: { items: [] } }) };
  await open({ role: 'admin', row: ROW, state: { signups: 'list' }, path: PATH, own: [reviews] });
  await expect(page.getByText(TEXT.en.intro)).toBeVisible(); // the screen's code is loaded by now
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/admin/code-attempts')) asked.push(r.url());
  });
  const side = page.getByRole('navigation').first();
  await side.getByRole('link', { name: 'Reviews', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/reviews/);
  await side.getByRole('link', { name: 'Customers', exact: true }).click();
  await expect(page.locator('#customer-q')).toBeVisible();
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);
});
