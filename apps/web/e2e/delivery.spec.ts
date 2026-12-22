import { expect, test, type Page } from '@playwright/test';
import { clickSignOut } from './helpers/sign-out';
import { routeTo } from './helpers/route-order';

/**
 * Proof of delivery (decision 2026-11-01, "like any e-commerce site"): out for delivery → the customer sees a
 * 4-digit code → the shop enters it to mark the order delivered; 5 wrong codes lock it; admins can confirm
 * without the code only with a reason.
 */
async function signIn(page: Page, phone: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Mobile number or email').fill(phone);
  await page.getByLabel('Password', { exact: true }).fill('Raipur@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  if (phone === '9000000003') {
    await page.getByLabel('One-time code').fill('123456');
  }
  await expect(page).toHaveURL(new RegExp(`${next}$`));
}

async function signOut(page: Page) {
  await clickSignOut(page);
  // Sign-out ends with a fresh load of the home page (bug 2026-11-23): wait for it before the next step.
  await expect(page.locator('html[data-signing-out]')).toHaveCount(0);
  await page.waitForLoadState();
}

/** Guest order → admin routes it to Sharma Auto Parts → the shop accepts, packs and sends it out. */
async function orderOutForDelivery(page: Page): Promise<string> {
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
  await expect(page).toHaveURL(/\/orders\/MD-RPR-/);
  const code = new URL(page.url()).pathname.split('/').at(-1) ?? '';

  await signIn(page, '9000000003', '/admin/orders');
  await routeTo(page.locator('article').filter({ hasText: code }), 'Sharma Auto Parts');
  await signOut(page);

  await signIn(page, '9000000001', '/partner/shop');
  const card = page.locator('article').filter({ hasText: code });
  await card.getByRole('button', { name: /Accept order/ }).click();
  await card.getByRole('button', { name: 'Mark packed' }).click();
  await card.getByRole('button', { name: 'Mark out for delivery' }).click();
  await expect(card.getByLabel("Customer's delivery code")).toBeVisible();
  return code;
}

/**
 * Reads the code the way it reaches the shop in real life: from the customer. The shop's own account never sees
 * it on the order page (QA 2026-11-14, U11): sign out (the guest placed the order on this device), read it, and
 * sign the shop back in.
 */
async function deliveryCodeOf(page: Page, order: string): Promise<string> {
  await page.goto('/partner/shop');
  await signOut(page);
  await page.goto(`/orders/${order}`);
  const box = page.getByRole('region', { name: /Your delivery code/ });
  await expect(box).toBeVisible();
  const text = (await box.locator('p').first().innerText()).trim();
  expect(text).toMatch(/^\d{4}$/);
  await expect(
    page.getByText('Give this code to the delivery person only after', { exact: false }),
  ).toBeVisible();
  await signIn(page, '9000000001', '/partner/shop');
  return text;
}

test.describe('proof of delivery', () => {
  test('the shop needs the customer code to mark an order delivered', async ({ page }) => {
    const order = await orderOutForDelivery(page);
    // No plain "Mark delivered" button any more.
    const card = page.locator('article').filter({ hasText: order });
    await expect(card.getByRole('button', { name: 'Mark delivered' })).toHaveCount(0);

    const code = await deliveryCodeOf(page, order);
    await page.goto('/partner/shop');
    const field = card.getByLabel("Customer's delivery code");
    // Habit: type the code, then press the button anyway. The code was already checked by itself, so the press must
    // not send it again and spend a second try (bug found 2026-11-25).
    await field.fill(code === '0000' ? '1111' : '0000');
    await card.getByRole('button', { name: 'Confirm delivery' }).click();
    await expect(card.getByText("That code doesn't match. 4 tries left.")).toBeVisible();
    // The right code is checked by itself; the order leaves the list.
    await field.fill(code);
    await expect(card).toHaveCount(0);

    await page.goto(`/orders/${order}`);
    await expect(page.getByText(/confirmed with your delivery code/)).toBeVisible();
    await expect(page.getByRole('region', { name: /Your delivery code/ })).toHaveCount(0);
  });

  test('5 wrong codes lock it; an admin confirms with a reason', async ({ page }) => {
    const order = await orderOutForDelivery(page);
    const code = await deliveryCodeOf(page, order);
    await page.goto('/partner/shop');
    const card = page.locator('article').filter({ hasText: order });
    // Each code is checked by itself at 4 digits, once per distinct value (2026-11-25): five different wrong codes.
    const wrongs = ['0000', '1111', '2222', '3333', '4444', '5555'].filter((w) => w !== code).slice(0, 5);
    for (const [i, wrong] of wrongs.entries()) {
      await card.getByLabel("Customer's delivery code").fill(wrong);
      if (i < 4) await expect(card.getByText(new RegExp(`${String(4 - i)} (try|tries) left`))).toBeVisible();
    }
    await expect(
      card.getByText('Too many wrong codes. Call MechDost support', { exact: false }),
    ).toBeVisible();
    await signOut(page);

    await signIn(page, '9000000003', '/admin/orders');
    const adminCard = page.locator('article').filter({ hasText: order });
    await adminCard.getByRole('button', { name: 'Confirm delivery without the code' }).click();
    await adminCard.getByLabel('Reason (kept on the order)').fill('ok');
    await adminCard.getByRole('button', { name: 'Confirm delivery' }).click();
    await expect(adminCard.getByText('Write a reason of at least 5 characters.')).toBeVisible();
    await adminCard
      .getByLabel('Reason (kept on the order)')
      .fill('Customer phone was off; delivery confirmed by call to the alternate number');
    await adminCard.getByRole('button', { name: 'Confirm delivery' }).click();
    // Calm mode folds long notes away (founder 2026-12-10); the "Details" switch brings them back.
    await page.getByRole('button', { name: 'Details', exact: true }).click();
    await expect(adminCard.getByText(/without the code: Customer phone was off/)).toBeVisible();

    await page.goto(`/orders/${order}`);
    // The timeline step and the line below both say so now (QA 2026-11-14, B4): check the dated line.
    await expect(page.getByText(/Delivered on .*, confirmed by MechDost support\./)).toBeVisible();
  });
});
