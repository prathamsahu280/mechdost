import { expect, test } from '@playwright/test';

/**
 * Checkout with an empty cart (spec 03; JS budget Q-RCPT-1, spec 16): the empty-cart view is its own chunk, shown only
 * when the browser cart really is empty. Before the cart is read, the server HTML holds a skeleton, never a false
 * "Your cart is empty" for a full cart. Demo build.
 */
test('an empty cart shows the empty state with its one action; the server HTML never claims the cart is empty', async ({
  page,
  request,
}) => {
  const html = await (await request.get('/checkout')).text();
  // The locale messages travel to the browser inside <script> tags (RSC payload), so the string can be in the
  // document; what must not happen is the server rendering it as markup.
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  expect(markup).not.toContain('Your cart is empty');
  expect(markup).toContain('skeleton h-80');

  await page.goto('/checkout');
  await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Shop products' })).toBeVisible();
  await expect(page.getByLabel('Full name')).toHaveCount(0);
});

test('a full cart goes straight to the form after the skeleton, without the empty state', async ({
  page,
}) => {
  await page.goto('/shop/exide-xltz4a-2w-battery');
  await page.getByRole('button', { name: 'Add to cart' }).first().click();
  await page.goto('/checkout');
  await expect(page.getByLabel('Full name')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toHaveCount(0);
});
