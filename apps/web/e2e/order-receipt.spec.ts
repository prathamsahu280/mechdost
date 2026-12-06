import { expect, test, type Page } from '@playwright/test';

/**
 * Order-placed receipt (decision 2026-12-04, receipt A; spec 03): prints after the customer's own Place-order tap,
 * tears off and settles; a reload shows the settled card without printing again; Skip keeps keyboard focus; the Sound
 * switch is remembered; Save as PDF prints only the receipt; Share falls back to copying; the admin switch brings the
 * old banner back. Demo build.
 */
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

async function placeOrder(page: Page): Promise<string> {
  await page.goto('/shop/exide-xltz4a-2w-battery');
  await page.getByRole('button', { name: 'Add to cart' }).first().click();
  await page.goto('/checkout');
  await page.getByLabel('Full name').fill('Ravi Sahu');
  await page.getByLabel('Mobile number').fill('9876543210');
  await page.getByLabel('Flat / house no., building').fill('C-605 Salasar Greens');
  await page.getByLabel('Street, area / locality').fill('Sarona, Raipur');
  await page.getByLabel('PIN code').fill('492099');
  await page.getByLabel(/I agree to share/).check();
  await page.getByRole('button', { name: /Place order/ }).click();
  await expect(page).toHaveURL(/\/orders\/MD-RPR-.*\?new=1$/);
  return new URL(page.url()).pathname.split('/').at(-1) ?? '';
}

const receipt = (page: Page) => page.locator('section[data-state]');

test.beforeEach(async ({ page }) => {
  // Collect the analytics events the page sends (lib/analytics dispatches `mechdost:track`).
  await page.addInitScript(() => {
    const w = window as unknown as { __events: string[] };
    w.__events = [];
    window.addEventListener('mechdost:track', (e) => {
      w.__events.push((e as CustomEvent<{ event: string }>).detail.event);
    });
  });
});

test('prints after the tap, settles, and a reload shows the card without printing again', async ({
  page,
}) => {
  const code = await placeOrder(page);
  await expect(receipt(page)).toHaveAttribute('data-state', /idle|printing/);
  await expect(page.getByRole('heading', { name: 'Order placed', level: 2 })).toBeFocused();
  await expect(receipt(page)).toHaveAttribute('data-state', 'torn', { timeout: 5000 });
  await expect(page.getByRole('group', { name: new RegExp(`Receipt for order ${code}`) })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save as PDF' })).toBeVisible();
  await expect(receipt(page).getByRole('status')).toContainText('is ready');
  expect(await page.evaluate(() => (window as unknown as { __events: string[] }).__events)).toContain(
    'receipt_shown',
  );

  await page.reload();
  await expect(receipt(page)).toHaveAttribute('data-state', 'torn');
  await expect(page.getByRole('button', { name: 'Skip printing' })).toHaveCount(0);
});

test('Skip ends the print and keeps keyboard focus on the heading', async ({ page }) => {
  await placeOrder(page);
  const skip = page.getByRole('button', { name: 'Skip printing' });
  await skip.focus();
  await page.keyboard.press('Enter');
  await expect(receipt(page)).toHaveAttribute('data-state', 'torn');
  await expect(page.getByRole('heading', { name: 'Order placed', level: 2 })).toBeFocused();
});

test('the Sound switch is remembered; Share copies; Save as PDF prints only the receipt', async ({
  page,
}) => {
  await page.addInitScript(() => {
    // A browser without the share sheet: Share copies the text instead.
    delete (Navigator.prototype as { share?: unknown }).share;
    window.print = () => undefined;
  });
  await placeOrder(page);
  const sound = page.getByRole('button', { name: 'Sound' });
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await expect(receipt(page)).toHaveAttribute('data-state', 'torn', { timeout: 5000 });

  await page.getByRole('button', { name: 'Share' }).click();
  await expect(receipt(page).getByRole('status')).toHaveText('Order details copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
    /^MechDost order MD-RPR-.* · Total ₹/,
  );

  await page.getByRole('button', { name: 'Save as PDF' }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#receipt-print-box')).toBeVisible();
  await expect(page.locator('#receipt-print-box')).toContainText('MD-RPR-');
  await expect(page.locator('header').first()).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  const events = await page.evaluate(() => (window as unknown as { __events: string[] }).__events);
  expect(events).toEqual(
    expect.arrayContaining(['receipt_sound_toggled', 'receipt_shared', 'receipt_pdf_clicked']),
  );

  await page.reload();
  await expect(page.getByRole('button', { name: 'Sound' })).toHaveAttribute('aria-pressed', 'false');
});

test('admin switch off (demo order rules): the plain banner as before', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'mechdost-demo-order-rules',
      JSON.stringify({ customerSelfCancel: false, receiptPrint: false }),
    );
  });
  await placeOrder(page);
  await expect(page.getByText('Thank you! Your order is placed.')).toBeVisible();
  await expect(receipt(page)).toHaveCount(0);
});
