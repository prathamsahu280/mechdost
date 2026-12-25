/**
 * "Finish your listing" (spec 07, founder 2026-12-25): the owner of an approved workshop nobody can see, from the message on
 * their phone to "we are checking it". The staff's side is `workshop-listing-staff.api.ts`.
 */
import type { Page } from '@playwright/test';
import { WorkshopProfilesDto } from '@mechdost/shared/service-api';
import { axe } from '../helpers/axe.ts';
import type { Mock } from '../state-audit/api-mode/mock-api.ts';
import { CHAT, listingJob } from './listing-job.ts';
import { expect, test } from './open.ts';

const ROW = 'API-WS-MASTERDETAIL';
/** The address the bell, the email and the WhatsApp message carry. */
const PATH = '/partner/workshop?listing=finish';
const block = (page: Page) => page.locator('section[data-listing-stage]');
const step = (page: Page, id: string) => block(page).locator(`[data-step="${id}"]`);

test('from the placeholder to "we are checking it": address, place, hours, one button at a time', async ({
  page,
  open,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 21.2335, longitude: 81.6612, accuracy: 9 });
  const j = listingJob();
  j.after('address', { addressMissing: false });
  j.after('place', { pinWaiting: true });
  j.after('hours', { hoursConfirmed: true });
  await open({ role: 'workshop', path: PATH, row: ROW, own: j.mocks });

  const b = block(page);
  await expect(b.getByRole('heading', { name: 'Finish your listing' })).toBeFocused();
  await expect(b.getByText(/^Customers cannot see your workshop yet\. Add what is missing/)).toBeVisible();
  await expect(step(page, 'address')).toHaveAttribute('data-state', 'next');
  await expect(b.getByRole('button')).toHaveCount(1);

  await b.getByRole('button', { name: 'Add the address' }).click();
  await b.getByRole('button', { name: 'Save' }).click();
  await expect(b.getByText('Enter the shop number or the building.')).toBeVisible();
  await b.getByLabel('Shop number and building').fill('Shop 7');
  await b.getByLabel('Street and area').fill('Pachpedi Naka Road');
  await b.getByRole('button', { name: 'Save' }).click();
  await expect(step(page, 'address')).toHaveAttribute('data-state', 'done');
  await expect(step(page, 'pin')).toHaveAttribute('data-state', 'next');

  // The second way: our own chat, with the number the API reads from Meta.
  await expect(b.getByRole('link', { name: 'Or send it on WhatsApp' })).toHaveAttribute('href', CHAT);
  await b.getByRole('button', { name: "Set the workshop's location" }).click();
  const map = page.getByRole('dialog');
  await map.getByRole('button', { name: 'Use my location' }).click();
  await expect(map.getByText('Accurate to about 9 m.')).toBeVisible();
  await map.getByRole('button', { name: 'Confirm this location' }).click();
  await expect(step(page, 'pin')).toHaveAttribute('data-state', 'done');
  await expect(step(page, 'check')).toHaveAttribute('data-state', 'waiting');
  await expect(b.getByRole('link')).toHaveCount(0);

  await b.getByRole('button', { name: 'Check your opening hours' }).click();
  await b.getByLabel('Closes').fill('21:00');
  await b.getByRole('button', { name: 'Save' }).click();
  await expect(b.getByText(/We are checking your location\. You will hear from us\.$/)).toBeVisible();
  await expect(b.getByRole('button')).toHaveCount(0);

  expect(j.sent).toEqual([
    { step: 'address', body: { version: 1, addressLine: 'Shop 7, Pachpedi Naka Road' } },
    {
      step: 'place',
      body: { kind: 'location', lat: 21.2335, lng: 81.6612, accuracyM: 9, source: 'gps' },
    },
    {
      step: 'hours',
      body: { version: 3, hours: { open: '09:00', close: '21:00', days: [1, 2, 3, 4, 5, 6] } },
    },
  ]);
});

test('the owner of two: each block is whole, no id stands twice, and the chat is not offered', async ({
  page,
  open,
}) => {
  const j = listingJob({ addressMissing: false });
  const two: Mock = {
    method: 'GET',
    path: /^\/workshop\/profile$/,
    schema: WorkshopProfilesDto,
    reply: () => ({
      body: {
        chatLink: CHAT,
        workshops: [
          j.profile(),
          { ...j.profile(), workshopId: '00000000-0000-4000-8000-0000000000e9', name: 'Ram Garage' },
        ],
      },
    }),
  };
  await open({ role: 'workshop', path: '/partner/workshop', row: ROW, own: [two, ...j.mocks] });
  await expect(block(page)).toHaveCount(2);
  await expect(page.getByRole('button', { name: "Set the workshop's location" })).toHaveCount(2);
  // A location in the chat could be of either.
  await expect(page.getByRole('link', { name: 'Or send it on WhatsApp' })).toHaveCount(0);
  const twice = await block(page).evaluateAll((all) => {
    const ids = all.flatMap((x) => [...x.querySelectorAll('[id]')].map((e) => e.id));
    return ids.filter((id, i) => ids.indexOf(id) !== i);
  });
  expect(twice).toEqual([]);
});

test('a live workshop sees nothing of it', async ({ page, open }) => {
  const j = listingJob({
    addressMissing: false,
    pinAtPinCentre: false,
    hoursConfirmed: true,
    locationVerified: true,
    published: true,
  });
  await open({ role: 'workshop', path: '/partner/workshop', row: ROW, own: j.mocks });
  await expect(page.locator('#new-requests')).toBeVisible();
  await expect(block(page)).toHaveCount(0);
});

test('opened and closed again: every form has a way out', async ({ page, open }) => {
  await open({ role: 'workshop', path: '/partner/workshop', row: ROW, own: listingJob().mocks });
  await block(page).getByRole('button', { name: 'Add the address' }).click();
  await block(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(block(page).getByRole('button', { name: 'Add the address' })).toBeVisible();
});

test('in Hindi, and axe in both themes', async ({ page, open }) => {
  await open({ role: 'workshop', path: PATH, row: ROW, locale: 'hi', own: listingJob().mocks });
  await expect(block(page).getByRole('heading', { name: 'अपनी लिस्टिंग पूरी करें' })).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t;
    }, theme);
    await page.waitForTimeout(300);
    expect(await axe(page), theme).toEqual([]);
  }
});
