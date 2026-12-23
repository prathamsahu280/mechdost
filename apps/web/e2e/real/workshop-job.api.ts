/**
 * The workshop's side of a job on the real portal (spec 06), moved off demo data from `service-estimate.spec.ts`: propose a visit,
 * vehicle received with the odometer, the itemised estimate, only approved work started and billed, paid at the workshop, a
 * revision, and nothing approved. The customer's side is `service-estimate.api.ts`.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './open.ts';
import { billOf, estimate, job, serviceJob } from './service-job.ts';

const ROW = 'API-WS-MASTERDETAIL';
const CODE = 'SR-RPR-2026-HND401';
/** The job opened in place: beside the list on a computer, alone on a phone. */
const JOB = `/partner/workshop/jobs?job=${CODE}`;
const card = (page: Page) => page.locator('main article').filter({ hasText: CODE });
/** A finished job is no longer in a lane with work: it is listed under Done. */
async function expectDone(page: Page) {
  await page.goto('/partner/workshop/jobs?lane=done');
  await expect(page.getByRole('link', { name: 'Done 1 jobs' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('main').getByText(CODE)).toBeVisible();
}
const LINE_1 = {
  description: 'General service (2W)',
  serviceKey: 'routine2w',
  qty: 1,
  unitPaise: 115_000,
  gstRateBp: 1800,
};
const LINE_2 = {
  description: 'Brake pads (front)',
  serviceKey: null,
  qty: 1,
  unitPaise: 120_000,
  gstRateBp: 1800,
};

test('a proposal needs an hour, and carries the day, the hour and the cost', async ({ page, open }) => {
  const s = serviceJob(job('en', { status: 'awaiting_workshop', proposal: null }));
  s.after('propose', { status: 'proposed' });
  await open({ role: 'workshop', path: '/partner/workshop', row: ROW, own: s.mocks });
  await card(page).getByRole('button', { name: 'Send proposal' }).click();
  await expect(card(page).getByRole('alert')).toHaveText('Choose an hour for the visit.');
  expect(s.sent).toEqual([]);

  await expect(card(page).getByRole('radio', { name: /10/ })).toBeDisabled(); // full
  await card(page).getByText('11:00').click();
  await card(page).getByRole('button', { name: 'Send proposal' }).click();
  await expect(page.getByText('No new requests.')).toBeVisible();
  expect(s.sent).toEqual([
    {
      step: 'propose',
      body: { date: '2026-11-16', hour: 11, lowPaise: 80_000, highPaise: 150_000, version: 4 },
    },
  ]);
});

test('from the vehicle to the payment: only the approved line is billed', async ({ page, open }) => {
  const s = serviceJob(job('en'));
  s.after('vehicle-received', { status: 'vehicle_received', odometerKm: 24_500 });
  s.after('estimates', { status: 'estimate_sent', estimate: estimate(1, 'pending', 'pending') });
  await open({ role: 'workshop', path: JOB, row: ROW, own: s.mocks });

  await card(page).getByLabel('Odometer (km)').fill('24500');
  await card(page).getByRole('button', { name: 'Vehicle received' }).click();
  // Line 1 comes prefilled from the requested service.
  await expect(card(page).getByLabel('Line 1: description')).toHaveValue('General service (2W)');
  await card(page).getByRole('button', { name: 'Add a line' }).click();
  await card(page).getByLabel('Line 2: description').fill('Brake pads (front)');
  await card(page).getByLabel('Line 2: quantity').fill('1');
  await card(page).getByLabel('Line 2: price (₹)').fill('1200');
  await card(page).getByLabel('Line 2: GST').selectOption('1800');
  await card(page).getByRole('button', { name: 'Send estimate' }).click();
  await expect(card(page).getByText('Waiting for the customer to approve')).toBeVisible();
  await expect(card(page).getByRole('button', { name: 'Start approved work' })).toHaveCount(0);

  // The customer declines the service and approves the brake pads.
  const decided = estimate(1, 'declined', 'approved');
  s.becomes({ status: 'approved', estimate: decided });
  s.after('start', { status: 'in_progress' });
  s.after('ready', { status: 'ready' });
  s.after('bill', { status: 'billed', bill: billOf(decided.items) });
  s.after('mark-paid', { status: 'paid', bill: billOf(decided.items, true) });
  await page.reload();
  await card(page).getByRole('button', { name: 'Start approved work' }).click();
  await card(page).getByRole('button', { name: 'Ready for pickup' }).click();
  await card(page).getByRole('button', { name: 'Create bill' }).click();
  await expect(card(page).getByText('Bill total: ₹1,416')).toBeVisible();
  await card(page).getByRole('button', { name: 'Mark paid at the workshop' }).click();
  await expect(card(page).getByText('Choose how the customer paid.')).toBeVisible();
  await card(page).getByText('Cash', { exact: true }).click();
  await card(page).getByRole('button', { name: 'Mark paid at the workshop' }).click();

  await expect(card(page).getByRole('button', { name: 'Mark paid at the workshop' })).toHaveCount(0);
  await expectDone(page);
  expect(s.sent).toEqual([
    { step: 'vehicle-received', body: { odometerKm: 24_500, version: 4 } },
    { step: 'estimates', body: { lines: [LINE_1, LINE_2], version: 5 } },
    { step: 'start', body: { version: 7 } },
    { step: 'ready', body: { version: 8 } },
    { step: 'bill', body: { version: 9 } },
    { step: 'mark-paid', body: { method: 'cash', version: 10 } },
  ]);
});

test('a revision starts from the approved lines and waits for the customer again', async ({ page, open }) => {
  const s = serviceJob(job('en', { status: 'approved', estimate: estimate(1, 'approved', 'approved') }));
  s.after('estimates', { status: 'estimate_sent', estimate: estimate(2, 'pending', 'pending') });
  await open({ role: 'workshop', path: JOB, row: ROW, own: s.mocks });
  await card(page).getByRole('button', { name: 'Revise estimate' }).click();
  await expect(card(page).getByRole('heading', { name: 'Revised estimate (v2)' })).toBeVisible();
  await card(page).getByRole('button', { name: 'Add a line' }).click();
  await card(page).getByLabel('Line 3: description').fill('Brake disc skimming');
  await card(page).getByLabel('Line 3: price (₹)').fill('450');
  await card(page).getByRole('button', { name: 'Send estimate' }).click();
  await expect(card(page).getByText('Waiting for the customer to approve')).toBeVisible();
  await expect(card(page).getByRole('button', { name: 'Start approved work' })).toHaveCount(0);
  const extra = {
    description: 'Brake disc skimming',
    serviceKey: null,
    qty: 1,
    unitPaise: 45_000,
    gstRateBp: 1800,
  };
  expect(s.sent).toEqual([{ step: 'estimates', body: { lines: [LINE_1, LINE_2, extra], version: 4 } }]);
});

test('nothing approved: the workshop gives the vehicle back', async ({ page, open }) => {
  const s = serviceJob(
    job('en', { status: 'no_work_approved', estimate: estimate(1, 'declined', 'declined') }),
  );
  s.after('return-vehicle', { status: 'completed' });
  await open({ role: 'workshop', path: JOB, row: ROW, own: s.mocks });
  await expect(card(page).getByText('No work approved')).toBeVisible();
  await card(page).getByRole('button', { name: 'Vehicle returned' }).click();
  await expect(card(page).getByRole('button', { name: 'Vehicle returned' })).toHaveCount(0);
  await expectDone(page);
  expect(s.sent).toEqual([{ step: 'return-vehicle', body: { version: 4 } }]);
});

test('a missing or too low odometer reading and an empty price are said at the field', async ({
  page,
  open,
}) => {
  const s = serviceJob(job('en'));
  s.refuse('vehicle-received', 'ODOMETER_BELOW_LAST', { lastKm: 32_000 });
  await open({ role: 'workshop', path: JOB, row: ROW, own: s.mocks });
  const received = card(page).getByRole('button', { name: 'Vehicle received' });
  await received.click();
  await expect(card(page).getByText('Enter the odometer reading in km.')).toBeVisible();
  expect(s.sent).toEqual([]);
  await card(page).getByLabel('Odometer (km)').fill('31000');
  await received.click();
  await expect(card(page).getByText(/can’t be below the last one recorded \(32,000 km\)/)).toBeVisible();

  s.after('vehicle-received', { status: 'vehicle_received', odometerKm: 33_000 });
  await card(page).getByLabel('Odometer (km)').fill('33000');
  await received.click();
  await card(page).getByLabel('Line 1: price (₹)').fill('0');
  await card(page).getByRole('button', { name: 'Send estimate' }).click();
  await expect(card(page).getByText(/Enter a price above ₹0/)).toBeVisible();
  await expect(card(page).getByLabel('Line 1: price (₹)')).toBeFocused();
  expect(s.sent.map((x) => x.step)).toEqual(['vehicle-received', 'vehicle-received']);
});

test('the estimate form is in Hindi on /hi', async ({ page, open }) => {
  const s = serviceJob(job('hi', { status: 'vehicle_received', odometerKm: 24_500 }));
  await open({ role: 'workshop', path: JOB, row: ROW, locale: 'hi', own: s.mocks });
  await expect(card(page).getByRole('heading', { name: 'पूरा एस्टिमेट' })).toBeVisible();
  await expect(card(page).getByRole('button', { name: 'एस्टिमेट भेजें' })).toBeVisible();
});
