/**
 * Staff and a workshop customers do not see (specs 07 and 08, founder 2026-12-25): its row in Partners says why in plain words
 * and whose turn it is; looking at the place, saying it is right and showing it to customers are three presses.
 */
import type { Page } from '@playwright/test';
import { AdminFeedDto } from '@mechdost/shared/admin-analytics-api';
import { AdminWorkshopChangeList } from '@mechdost/shared/admin-partners-api';
import en from '../../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import { axe } from '../helpers/axe.ts';
import type { Mock } from '../state-audit/api-mode/mock-api.ts';
import { CHANGE_ID, listingJob, NEW_PIN } from './listing-job.ts';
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

test('a row on Home opens the request itself; decided, it leaves the address; later it is said to be gone', async ({
  page,
  open,
}) => {
  const j = listingJob({ addressMissing: false, pinWaiting: true });
  j.after('decide', { pinWaiting: false, pinAtPinCentre: false });
  const feed: Mock = {
    method: 'GET',
    path: /^\/admin\/overview\/feed$/,
    schema: AdminFeedDto,
    reply: () => ({
      body: {
        orders: null,
        tickets: null,
        applications: null,
        roadside: null,
        refunds: null,
        workshopChanges: [
          { code: CHANGE_ID, at: '2026-12-25T08:00:00.000Z', kind: 'Sahu Auto Works', amountPaise: null },
        ],
        workshopsToFinish: null,
      },
    }),
  };
  await open({
    role: 'admin',
    path: '/admin',
    row: 'API-ADM-HOME',
    state: { staffrole: 'super_admin', home: 'busy' },
    own: [feed, ...j.mocks],
  });
  // The request has no code, so the row says whose it is.
  const row = page.locator('[data-home-feed]').getByRole('link', { name: /Sahu Auto Works/ });
  await expect(row).toContainText(en.adminShell.part_changes);
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/admin/partners\\?tab=changes&open=${CHANGE_ID}$`));
  const card = page.locator(`#wchange-${CHANGE_ID}`);
  await expect(card).toBeFocused();
  await expect(card.getByText('Sahu Auto Works')).toBeInViewport();
  await card.getByRole('button', { name: 'Approve' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.locator('#admin-wchanges-title')).toBeFocused();
  await expect(page).toHaveURL(/\/admin\/partners\?tab=changes$/);
  // Approved is not yet visible to customers, and this says so.
  await expect(page.getByRole('status').filter({ hasText: en.portal.wchanges_moved })).toBeVisible();
  // The notice of a colleague still names it.
  await page.goto(`/admin/partners?tab=changes&open=${CHANGE_ID}`);
  await expect(page.getByText(en.adminShell.recordGone)).toBeVisible();
});

test('after "Approve" in the list of requests, a link leads to the workshop, where the next step waits', async ({
  page,
  open,
}) => {
  const j = listingJob({ addressMissing: false, pinWaiting: true });
  j.after('decide', { pinWaiting: false, pinAtPinCentre: false });
  await open({
    role: 'admin',
    path: '/admin/partners?tab=changes',
    row: ROW,
    state: QUIET,
    own: j.mocks,
  });
  await page.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('link', { name: en.portal.wchanges_openWorkshop }).click();
  await expect(page).toHaveURL(/\/admin\/partners\?open=[0-9a-f-]{36}$/);
  await expect(note(page).getByText('Waiting for you: is the pin right?')).toBeVisible();
  // Closing the panel takes the workshop out of the address again.
  await page.keyboard.press('Escape');
  await expect(note(page)).toBeHidden();
  await expect(page).toHaveURL(/\/admin\/partners$/);
});

test('several requests: a map opens with a press, not all of them at once', async ({ page, open }) => {
  const j = listingJob({ addressMissing: false, pinWaiting: true });
  const several: Mock = {
    method: 'GET',
    path: /^\/admin\/workshop-changes$/,
    schema: AdminWorkshopChangeList,
    reply: () => ({
      body: {
        changes: [1, 2, 3].map((i) => ({ ...j.change(), id: `${CHANGE_ID.slice(0, -1)}${String(i)}` })),
      },
    }),
  };
  await open({
    role: 'admin',
    path: '/admin/partners?tab=changes',
    row: ROW,
    state: QUIET,
    own: [several, ...j.mocks],
  });
  const see = page.getByRole('button', { name: 'See the pin on the map' });
  await expect(see).toHaveCount(3);
  await expect(page.getByText(/The pin it has now, 3\.\d km away/)).toHaveCount(0);
  await see.first().click();
  await expect(page.getByText(/The pin it has now, 3\.\d km away/)).toHaveCount(1);
  await expect(see).toHaveCount(2);
});

test('an approved application says what comes next and leads to the workshop', async ({ page, open }) => {
  const j = listingJob({ addressMissing: false, pinAtPinCentre: false });
  const code = 'PA-RPR-2026-7K3QWX';
  let status: 'new' | 'approved' = 'new';
  const row = () => ({
    code,
    kind: 'garage',
    status,
    source: 'public',
    name: 'Raju Sahu',
    shopName: 'Sahu Auto Works',
    pincode: '492001',
    gstStatus: null,
    createdAt: '2026-12-25T06:30:00.000Z',
  });
  const answers: Mock[] = [
    {
      method: 'GET',
      path: /^\/admin\/partner-applications$/,
      reply: () => ({ body: { items: [row()], nextCursor: null } }),
    },
    {
      method: 'GET',
      path: new RegExp(`^/admin/partner-applications/${code}$`),
      reply: () => ({
        body: {
          ...row(),
          version: 1,
          phone: '+919999900001',
          email: null,
          businessName: 'Sahu Auto Works',
          gstNumber: null,
          duplicateGstin: false,
          addressLine: 'Shop 7, Pachpedi Naka Road',
          landmark: null,
          location: { ...NEW_PIN, accuracyM: null, source: 'pin' },
          products: 0,
          productSlugs: [],
          reasonCode: null,
        },
      }),
    },
    {
      method: 'POST',
      path: new RegExp(`^/admin/partner-applications/${code}/approve-workshop$`),
      reply: () => {
        status = 'approved';
        return { body: { workshopId: j.profile().workshopId, slug: 'sahu-auto-works' } };
      },
    },
  ];
  await open({
    role: 'admin',
    path: '/admin/applications',
    row: ROW,
    state: QUIET,
    own: [...answers, ...j.mocks],
  });
  await page.getByRole('button', { name: en.portal.appApprove, exact: true }).click();
  await expect(page.getByText(en.portal.api_on_approvedWorkshop)).toBeVisible();
  await page.getByRole('link', { name: en.portal.wchanges_openWorkshop }).click();
  await expect(note(page).getByText('Waiting for you: is the pin right?')).toBeVisible();
});

test('in Hindi, and axe in both themes', async ({ page, open }) => {
  const own = listingJob({ addressMissing: false, pinWaiting: true }).mocks;
  await open({ role: 'admin', path: '/admin/partners', row: ROW, state: QUIET, locale: 'hi', own });
  await page.getByText('साहू ऑटो वर्क्स').filter({ visible: true }).first().click();
  await expect(note(page).getByText('ग्राहकों को नहीं दिख रही')).toBeVisible();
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
