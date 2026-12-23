/**
 * The customer's side of a workshop job on the real request page (spec 06), moved off demo data from `service-estimate.spec.ts`:
 * accept the visit, approve or decline every line with consent, a revised estimate asks again, nothing approved costs
 * nothing, and the bill shows approved work only. The workshop's side is `workshop-job.api.ts`.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './open.ts';
import { billOf, estimate, job, serviceJob } from './service-job.ts';

const ROW = 'API-SVC-RESCHEDULE';
const PATH = '/service/SR-RPR-2026-HND401';
const review = (page: Page, revision: number) =>
  page.getByRole('region', { name: `Review estimate v${String(revision)}` });
const choose = (page: Page, revision: number, line: RegExp, choice: 'Approve' | 'Decline') =>
  review(page, revision).getByRole('group', { name: line }).getByLabel(choice).check();

test('the customer accepts the visit the workshop proposed', async ({ page, open }) => {
  const s = serviceJob(job('en', { status: 'proposed' }));
  s.after('proposal', { status: 'confirmed' });
  await open({ role: 'customer', path: PATH, row: ROW, own: s.mocks });
  await page.getByRole('button', { name: 'Accept proposal' }).click();
  await expect(page.getByRole('button', { name: 'Accept proposal' })).toHaveCount(0);
  expect(s.sent).toEqual([{ step: 'proposal', body: { accept: true, version: 4 } }]);
});

test('every line needs a choice and the choice needs consent; then exactly that is sent', async ({
  page,
  open,
}) => {
  const s = serviceJob(job('en', { status: 'estimate_sent', estimate: estimate(1, 'pending', 'pending') }));
  s.after('estimate', { status: 'approved', estimate: estimate(1, 'declined', 'approved') });
  await open({ role: 'customer', path: PATH, row: ROW, own: s.mocks });
  const form = review(page, 1);
  const confirm = form.getByRole('button', { name: 'Confirm my choices' });
  // Nothing is chosen for the customer, no total is shown before a line is approved, and the form says what is missing.
  await expect(form.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(form.getByText('Approve the lines you want; the total appears here.')).toBeVisible();
  await confirm.click();
  await expect(form.getByText('Approve or decline every item.')).toBeVisible();
  await choose(page, 1, /Brake pads/, 'Approve');
  await choose(page, 1, /General service/, 'Decline');
  await expect(form.getByText('Approved total (incl. GST): ₹1,416')).toBeVisible();
  await confirm.click();
  await expect(form.getByText('Confirm your choices using the checkbox.')).toBeVisible();
  expect(s.sent).toEqual([]);

  await form.getByLabel(/I authorise only the selected work/).check();
  await confirm.click();
  await expect(page.getByText('Selected work approved.')).toBeVisible();
  expect(s.sent).toEqual([
    {
      step: 'estimate',
      body: {
        revision: 1,
        version: 4,
        consent: true,
        decisions: [
          { itemId: 'line-1-1', decision: 'declined' },
          { itemId: 'line-1-2', decision: 'approved' },
        ],
      },
    },
  ]);
});

test('a revised estimate says so and starts with no choice', async ({ page, open }) => {
  const s = serviceJob(job('en', { status: 'estimate_sent', estimate: estimate(1, 'pending', 'pending') }));
  s.refuse('estimate', 'STALE_ESTIMATE');
  await open({ role: 'customer', path: PATH, row: ROW, own: s.mocks });
  await choose(page, 1, /Brake pads/, 'Approve');
  await choose(page, 1, /General service/, 'Approve');
  await review(page, 1)
    .getByLabel(/I authorise only the selected work/)
    .check();
  // The workshop sends version 2 while the customer is still on version 1.
  s.becomes({ estimate: estimate(2, 'pending', 'pending') });
  await review(page, 1).getByRole('button', { name: 'Confirm my choices' }).click();
  await expect(review(page, 2).getByText(/The workshop revised the estimate/)).toBeVisible();
  await expect(review(page, 2).getByRole('group')).toHaveCount(2);
  await expect(review(page, 2).getByRole('radio', { checked: true })).toHaveCount(0);
});

test('declining every line costs nothing', async ({ page, open }) => {
  const s = serviceJob(job('en', { status: 'estimate_sent', estimate: estimate(1, 'pending', 'pending') }));
  s.after('estimate', { status: 'no_work_approved', estimate: estimate(1, 'declined', 'declined') });
  await open({ role: 'customer', path: PATH, row: ROW, own: s.mocks });
  await choose(page, 1, /Brake pads/, 'Decline');
  await choose(page, 1, /General service/, 'Decline');
  await review(page, 1)
    .getByLabel(/I authorise only the selected work/)
    .check();
  await review(page, 1).getByRole('button', { name: 'Confirm my choices' }).click();
  await expect(page.getByText('No work approved', { exact: true })).toBeVisible();
  await expect(page.getByText(/Nothing is charged/)).toBeVisible();
});

test('the bill shows approved work only, with GST and round-off, and how it was paid', async ({
  page,
  open,
}) => {
  const decided = estimate(1, 'declined', 'approved');
  const s = serviceJob(
    job('en', {
      status: 'paid',
      odometerKm: 24_500,
      estimate: decided,
      bill: billOf(decided.items, true),
    }),
  );
  await open({ role: 'customer', path: PATH, row: ROW, own: s.mocks });
  const bill = page.getByRole('region', { name: 'Bill' });
  await expect(bill.getByText('Brake pads (front)')).toBeVisible();
  await expect(bill.getByText('General service (2W)')).toHaveCount(0); // declined: never billed
  await expect(bill.getByText('CGST 9%')).toBeVisible();
  await expect(bill.getByText('₹108.00').first()).toBeVisible();
  await expect(bill.getByText('₹1,416').last()).toBeVisible();
  await expect(bill.getByText(/Paid at the workshop on/)).toBeVisible();
  await expect(page.getByText('Odometer: 24,500 km')).toBeVisible();
});

test('the estimate is in Hindi on /hi', async ({ page, open }) => {
  const s = serviceJob(job('hi', { status: 'estimate_sent', estimate: estimate(1, 'pending', 'pending') }));
  await open({ role: 'customer', path: PATH, row: ROW, locale: 'hi', own: s.mocks });
  await expect(page.getByRole('button', { name: 'मेरी पसंद पक्की करें' })).toBeVisible();
});
