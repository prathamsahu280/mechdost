/**
 * Staff and a workshop customers do not see (specs 07 and 08, founder 2026-12-25): its row in Partners says why in plain words
 * and whose turn it is; looking at the place, saying it is right and showing it to customers are three presses.
 */
import type { Page } from '@playwright/test';
import { axe } from '../helpers/axe.ts';
import { listingJob } from './listing-job.ts';
import { expect, test } from './open.ts';

const ROW = 'API-ADM-SHOPS';
const QUIET = { shops: 'none', panel: 'closed' };
const note = (page: Page) => page.locator('section[data-listing-stage]');
async function openWorkshop(page: Page) {
  await page.getByText('Sahu Auto Works').filter({ visible: true }).first().click();
  await expect(note(page)).toBeVisible();
}

test('the owner has not acted: what is missing is said, and nothing is offered to press', async ({
  page,
  open,
}) => {
  await open({ role: 'admin', path: '/admin/partners', row: ROW, state: QUIET, own: listingJob().mocks });
  await expect(page.getByText('No location yet').filter({ visible: true })).toBeVisible();
  await openWorkshop(page);
  for (const said of [
    'Not shown to customers',
    'No address yet.',
    'The map pin is the centre of the PIN code, not the workshop.',
    'Location not checked.',
    'Not published.',
    'Waiting for the owner',
  ])
    await expect(note(page).getByText(said, { exact: true })).toBeVisible();
  await expect(note(page).getByRole('button')).toHaveCount(0);
});

test('from the place sent on WhatsApp to live: look, approve, checked, shown', async ({ page, open }) => {
  const j = listingJob({ addressMissing: false, pinWaiting: true, hoursConfirmed: true });
  j.after('decide', { pinWaiting: false, pinAtPinCentre: false });
  j.after('checked', { locationVerified: true });
  j.after('show', { published: true });
  await open({ role: 'admin', path: '/admin/partners', row: ROW, state: QUIET, own: j.mocks });
  await expect(page.getByText('Check the location', { exact: true }).filter({ visible: true })).toBeVisible();
  await openWorkshop(page);
  await expect(note(page).getByText('Waiting for you: check the location')).toBeVisible();
  await note(page).getByRole('button', { name: 'Look at the location' }).click();
  await expect(note(page).getByText('Sent on WhatsApp.')).toBeVisible();
  await expect(note(page).getByText(/The pin it has now, 3\.\d km away/)).toBeVisible();
  await note(page).getByRole('button', { name: 'Approve' }).click();

  await expect(page.locator('[id^="ws-name-"]')).toBeFocused();
  await expect(note(page).getByText('Waiting for you: is the pin right?')).toBeVisible();
  await note(page).getByRole('button', { name: 'Mark location as checked' }).click();
  await expect(note(page).getByText('Ready to be shown')).toBeVisible();
  await note(page).getByRole('button', { name: 'Show to customers' }).click();
  // The box is gone: what happened is said, and the reader stands at the workshop's name.
  await expect(note(page)).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Customers can see this workshop now.' }),
  ).toBeVisible();
  await expect(page.locator('[id^="ws-name-"]')).toBeFocused();

  expect(j.sent).toEqual([
    { step: 'decide', body: { approve: true, note: null, version: 1 } },
    { step: 'checked', body: { version: 2, locationVerified: true } },
    { step: 'show', body: { version: 3, published: true } },
  ]);
});

test('in Hindi, and axe in both themes', async ({ page, open }) => {
  const own = listingJob({ addressMissing: false, pinWaiting: true }).mocks;
  await open({ role: 'admin', path: '/admin/partners', row: ROW, state: QUIET, locale: 'hi', own });
  await page.getByText('साहू ऑटो वर्क्स').filter({ visible: true }).first().click();
  await expect(note(page).getByText('ग्राहकों को नहीं दिख रहा')).toBeVisible();
  await note(page).getByRole('button', { name: 'लोकेशन देखें' }).click();
  await expect(note(page).getByText('WhatsApp पर भेजी गई।')).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t;
    }, theme);
    await page.waitForTimeout(300);
    expect(await axe(page), theme).toEqual([]);
  }
});
