import { expect, test, type Page } from '@playwright/test';

/**
 * Cart motion (founder pick 2026-12-04, small touch 1B; decision 2026-12-05; demo build). The first add of a product
 * flies a copy of its picture into the header cart, which squashes on landing. The admin switch turns it off, reduced
 * motion turns it off, and the count always updates. Motion is observed by recording every `Element.animate()` call
 * by role.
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

test('on: the picture flies into the cart and the cart squashes; "+" does not fly', async ({ page }) => {
  await recordMotion(page);
  await addFirstCard(page);
  await expect(cartCount(page)).toHaveText('1');
  await expect.poll(() => motion(page)).toEqual(expect.arrayContaining(['ghost', 'cart']));
  // The copy removes itself after landing.
  await expect(page.locator('[data-cart-ghost]')).toHaveCount(0);
  const before = await flights(page);
  await page
    .getByRole('main')
    .getByRole('button', { name: /^Add one more/ })
    .first()
    .click();
  await expect(cartCount(page)).toHaveText('2');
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
  await add.click();
  await expect(cartCount(page)).toHaveText('1');
  if (pictureShown) {
    await expect.poll(() => motion(page)).toEqual(expect.arrayContaining(['ghost', 'cart']));
  } else {
    await page.waitForTimeout(900);
    expect(await motion(page)).not.toContain('ghost');
  }
});

test('flight switch off: nothing flies, the count is 1', async ({ page }) => {
  await recordMotion(page, { addToCartFlight: false });
  await addFirstCard(page);
  await expect(cartCount(page)).toHaveText('1');
  await page.waitForTimeout(900);
  const m = await motion(page);
  expect(m).not.toContain('ghost');
  expect(m).not.toContain('cart');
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
