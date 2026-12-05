import { expect, test, type Page } from '@playwright/test';

/**
 * Cart motion (founder picks 2026-12-04, small touches 1B and 2B; decision 2026-12-05; demo build). The first add of
 * a product flies a copy of its picture into the header cart, which squashes on landing; the cart badge pops in at
 * 0 → 1 and bumps on later changes. Each admin switch turns its part off, reduced motion turns all of it off, a page
 * load with a stored cart never pops, and the count always updates. Motion is observed by recording every
 * `Element.animate()` call by role.
 */
// The demo copy of the shared motion switches (`lib/motion.ts` DEMO_MOTION_KEY).
const DEMO_MOTION_KEY = 'mechdost-demo-motion';

async function recordMotion(page: Page, rules?: Record<string, boolean>) {
  await page.addInitScript(
    ({ key, value }) => {
      if (value) window.localStorage.setItem(key, value);
      const w = window as unknown as { __motion: string[]; __motionAt: number[] };
      w.__motion = [];
      w.__motionAt = [];
      // The original method, called below with the element as `this`.
      const animate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')
        ?.value as Element['animate'];
      Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
        const role = this.hasAttribute('data-cart-ghost')
          ? 'ghost'
          : this.hasAttribute('data-cart-target')
            ? 'cart'
            : this.hasAttribute('data-cart-badge')
              ? 'badge'
              : null;
        if (role) {
          w.__motion.push(role);
          w.__motionAt.push(performance.now());
        }
        return animate.apply(this, args);
      };
    },
    { key: DEMO_MOTION_KEY, value: rules ? JSON.stringify(rules) : null },
  );
}

const motion = (page: Page) => page.evaluate(() => (window as unknown as { __motion: string[] }).__motion);
const cartCount = (page: Page) => page.locator('[data-cart-target] > span[aria-hidden="true"]').last();
const flights = async (page: Page) => (await motion(page)).filter((m) => m === 'ghost').length;

async function addFirstCard(page: Page) {
  // The demo shop loads its catalogue after the page and may then re-order the list: let it settle first.
  await page.goto('/shop', { waitUntil: 'networkidle' });
  const addName = { name: 'Add to cart' };
  const card = page
    .locator('main article[data-cart-fly-scope]')
    .filter({ has: page.getByRole('button', addName) })
    .first();
  // The whole card on screen (picture and button): a picture scrolled out of view does not fly, by design.
  await card.evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
  });
  await card.getByRole('button', addName).click();
}

const count = async (page: Page, role: string) => (await motion(page)).filter((m) => m === role).length;

test('on: the picture flies, the cart squashes, the badge pops; "+" only bumps the badge', async ({
  page,
}) => {
  await recordMotion(page);
  await addFirstCard(page);
  await expect(cartCount(page)).toHaveText('1');
  await expect.poll(() => motion(page)).toEqual(expect.arrayContaining(['ghost', 'cart', 'badge']));
  // The copy removes itself after landing.
  await expect(page.locator('[data-cart-ghost]')).toHaveCount(0);
  const before = await flights(page);
  await page
    .getByRole('main')
    .getByRole('button', { name: /^Add one more/ })
    .first()
    .click();
  await expect(cartCount(page)).toHaveText('2');
  await expect.poll(() => count(page, 'badge')).toBe(2);
  await page.waitForTimeout(800);
  expect(await flights(page)).toBe(before);
});

test('product page: the picture flies when it is on screen, and not when it is scrolled away', async ({
  page,
}) => {
  await recordMotion(page);
  await page.goto('/shop/exide-xltz4a-2w-battery');
  const add = page.getByRole('main').getByRole('button', { name: 'Add to cart' }).first();
  const picture = page.locator('[data-product-media] [data-item-placeholder]').first();
  // Side by side from 768 px; on phones the buy box sits under the picture, which scrolls away.
  await add.scrollIntoViewIfNeeded();
  const pictureShown = await picture.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight;
  });
  const tappedAt = await page.evaluate(() => performance.now());
  await add.click();
  await expect(cartCount(page)).toHaveText('1');
  if (pictureShown) {
    await expect.poll(() => motion(page)).toEqual(expect.arrayContaining(['ghost', 'cart']));
  } else {
    // Nothing flies, so the badge does not wait for a landing (590 ms): it pops right after the tap.
    await expect.poll(() => motion(page)).toContain('badge');
    const popAt = await page.evaluate(() => {
      const w = window as unknown as { __motion: string[]; __motionAt: number[] };
      return w.__motionAt[w.__motion.indexOf('badge')] ?? 0;
    });
    expect(popAt - tappedAt).toBeLessThan(450);
    await page.waitForTimeout(900);
    expect(await motion(page)).not.toContain('ghost');
  }
});

test('flight switch off: nothing flies, the badge still pops, the count is 1', async ({ page }) => {
  await recordMotion(page, { addToCartFlight: false });
  await addFirstCard(page);
  await expect(cartCount(page)).toHaveText('1');
  await expect.poll(() => motion(page)).toContain('badge');
  await page.waitForTimeout(900);
  const m = await motion(page);
  expect(m).not.toContain('ghost');
  expect(m).not.toContain('cart');
});

test('count switch off: the photo still lands, the badge stays still, the count is 1', async ({ page }) => {
  await recordMotion(page, { cartCountBump: false });
  await addFirstCard(page);
  await expect(cartCount(page)).toHaveText('1');
  await expect.poll(() => motion(page)).toContain('cart');
  await page.waitForTimeout(400);
  expect(await motion(page)).not.toContain('badge');
});

test('a page load with a stored cart does not pop the badge', async ({ page }) => {
  await recordMotion(page);
  await addFirstCard(page);
  await expect(cartCount(page)).toHaveText('1');
  await page.reload();
  await expect(cartCount(page)).toHaveText('1');
  await page.waitForTimeout(1200);
  expect(await motion(page)).toEqual([]);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('nothing moves and the count still updates', async ({ page }) => {
    await recordMotion(page);
    await addFirstCard(page);
    await expect(cartCount(page)).toHaveText('1');
    await page
      .getByRole('main')
      .getByRole('button', { name: /^Add one more/ })
      .first()
      .click();
    await expect(cartCount(page)).toHaveText('2');
    await page.waitForTimeout(900);
    expect(await motion(page)).toEqual([]);
  });
});
