import { expect, test, type Page } from '@playwright/test';

/**
 * Coins moment (founder 2026-12-04, coins v3 variant 4; spec 20): when a delivered order earned MechDost Coins, the
 * tick in the Delivered pill becomes a coin that rolls into the "On the way" row once; the usable balance does not
 * change; a reload shows the settled card; sound only after the customer's own tap that delivered it; the admin switch
 * and reduced motion give the settled card. Demo build; earning rates are set in the demo settings (0 by default).
 */
async function signIn(page: Page) {
  await page.goto(`/login?next=${encodeURIComponent('/account/coins')}`);
  await page.getByLabel('Mobile number or email').fill('9876543210');
  await page.getByLabel('Password', { exact: true }).fill('Raipur@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/account\/coins$/);
}

/** 2% of what the products cost + a 16-coin first-order bonus, usable 8 days after delivery (demo settings). */
async function setEarning(page: Page, extra: Record<string, unknown> = {}) {
  await page.evaluate((rules) => {
    window.localStorage.setItem(
      'mechdost-demo-site',
      JSON.stringify({ settings: { coinEarnOrderBp: 200, coinFirstOrderBonus: 16, coinUnlockDays: 8 } }),
    );
    window.localStorage.setItem('mechdost-demo-order-rules', JSON.stringify(rules));
  }, extra);
}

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

/** The customer's own taps on the demo control, up to delivered (the last one arms the sound). */
async function deliver(page: Page, code: string) {
  await page.goto(`/orders/${code}`);
  await page.getByText('Demo controls').click();
  const next = page.getByRole('button', { name: 'Simulate next update' });
  // The control is fetched when the panel opens (2026-12-23): counting before it is there would press nothing.
  await expect(next).toBeVisible();
  while ((await next.count()) > 0) await next.click();
  await expect(page.getByText(/confirmed with your delivery code/)).toBeVisible();
}

const card = (page: Page) => page.locator('[data-coins-card]');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __events: { event: string; props: Record<string, unknown> }[] };
    w.__events = [];
    window.addEventListener('mechdost:track', (e) => {
      w.__events.push((e as CustomEvent<{ event: string; props: Record<string, unknown> }>).detail);
    });
  });
});

test('the coin rolls once after the delivering tap; balance unchanged; a reload is settled and silent', async ({
  page,
}) => {
  await signIn(page);
  await setEarning(page);
  const code = await placeOrder(page);
  await deliver(page, code);

  const c = card(page);
  // No scrolling here: the delivering tap brings the card into view and the coin rolls.
  // ₹1,000 battery: 2% = 20 coins + 16 first-order bonus = 36, on the way; the usable balance stays at the demo 250.
  await expect(c.getByRole('heading', { name: 'You earned 36 MechDost Coins' })).toBeVisible();
  await expect(c.getByText('Delivered', { exact: true })).toBeVisible();
  await expect(c.getByText(/usable from/)).toBeVisible();
  await expect(c.getByRole('button', { name: 'Sound' })).toHaveAttribute('aria-pressed', 'true');
  await expect(c.getByRole('status')).toContainText('On the way: 36', { timeout: 6000 });
  await expect(c.getByText('+36')).toBeVisible();
  await expect(c.getByText('250', { exact: true })).toBeVisible();
  await expect(c).not.toContainText('₹');
  await expect(c.getByText('Coins have no cash value', { exact: false })).toBeVisible();
  const events = await page.evaluate(
    () => (window as unknown as { __events: { event: string; props: Record<string, unknown> }[] }).__events,
  );
  expect(events.find((e) => e.event === 'coins_moment_shown')?.props).toMatchObject({
    code,
    coins: 36,
    animated: true,
    sound: true,
  });

  await page.reload();
  await expect(c.getByRole('heading', { name: 'You earned 36 MechDost Coins' })).toBeVisible();
  await expect(c.getByText('+36')).toBeVisible();
  // Settled: no coin to roll and no Sound switch (nothing can sound without a new tap).
  await expect(c.getByRole('button', { name: 'Sound' })).toHaveCount(0);
  expect(
    (
      await page.evaluate(
        () =>
          (window as unknown as { __events: { event: string; props: Record<string, unknown> }[] }).__events,
      )
    ).find((e) => e.event === 'coins_moment_shown')?.props,
  ).toMatchObject({ animated: false, sound: false });

  // Hindi: the same card in the page language (brand name and numbers stay).
  await page.goto(`/hi/orders/${code}`);
  await expect(page.getByRole('heading', { name: 'आपको 36 MechDost कॉइन मिले' })).toBeVisible();
  await expect(page.getByText('रास्ते में', { exact: false }).first()).toBeVisible();
});

test('admin switch off: the same rows, settled, no sound', async ({ page }) => {
  await signIn(page);
  await setEarning(page, { coinsMoment: false });
  const code = await placeOrder(page);
  await deliver(page, code);
  const c = card(page);
  await expect(c.getByText('+36')).toBeVisible();
  await expect(c.getByRole('button', { name: 'Sound' })).toHaveCount(0);
  await expect(c.getByRole('status')).toContainText('usable from');
});

test('reduced motion: settled card, no sound', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await setEarning(page);
  const code = await placeOrder(page);
  await deliver(page, code);
  const c = card(page);
  await expect(c.getByText('+36')).toBeVisible();
  await expect(c.getByRole('button', { name: 'Sound' })).toHaveCount(0);
});

test('no earning rate set (the default): a delivered order shows no coins card', async ({ page }) => {
  await signIn(page);
  const code = await placeOrder(page);
  await deliver(page, code);
  await expect(page.getByText(/confirmed with your delivery code/)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});
