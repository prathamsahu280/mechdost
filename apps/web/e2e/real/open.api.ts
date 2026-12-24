/** The ears of this folder (`listenTo` in `open.ts`), tried once on the real build: without this a deaf harness would look green. */
import { expect, test } from '@playwright/test';
import { listenTo } from './open.ts';

test('a page that was not given a group of texts is heard', async ({ page }) => {
  const heard = listenTo(page);
  // The page as the server sends it, with the texts of the cart under another name.
  await page.route('**/hi/cart', async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    await route.fulfill({ response, body: html.replaceAll('\\"cart\\":{', '\\"other\\":{') });
  });
  await page.goto('/hi/cart');
  await expect.poll(() => [...heard.missing].join('\n')).toMatch(/MISSING_MESSAGE.*cart/);
});

test('a page with all its texts is quiet', async ({ page }) => {
  const heard = listenTo(page);
  await page.goto('/hi/cart');
  await expect(page.getByText('आपका कार्ट खाली है').first()).toBeVisible();
  expect([...heard.missing]).toEqual([]);
});
