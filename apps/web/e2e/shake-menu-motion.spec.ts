import { expect, test, type Page } from '@playwright/test';

/**
 * Founder picks 2026-12-04 (a-micro demo, decisions 2026-12-04 "Small touches 5B + 6B"):
 * - 5B: a wrong code shakes only the code field; the error text stays exactly as before.
 * - 6B: the account menu grows from the avatar on a tap or click, closes in 130 ms; keyboard opens and closes at once.
 * Each behind its admin switch (demo copy in browser storage `mechdost-demo-motion`); reduced motion = no motion.
 */
const DEMO_PASSWORD = 'Raipur@2026';
const MOTION_KEY = 'mechdost-demo-motion';

// The privacy choice is made on any port (the shared fixture is bound to localhost:3100, the e2e port trap).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!window.localStorage.getItem('mechdost-consent'))
      window.localStorage.setItem(
        'mechdost-consent',
        JSON.stringify({ analytics: false, version: '2026-11-14', at: '2026-11-01T00:00:00.000Z' }),
      );
  });
});

/** Records which elements of the sign-in form a WAAPI animation ran on (id or tag), before any page script. */
async function recordAnimations(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { __animated: seen });
    const proto = Element.prototype;
    const original = Object.getOwnPropertyDescriptor(proto, 'animate')?.value as (
      this: Element,
      ...args: Parameters<Element['animate']>
    ) => Animation;
    proto.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
      if (this.closest('form')) seen.push(this.id || this.tagName.toLowerCase());
      return original.apply(this, args);
    };
  });
}
const animated = (page: Page) =>
  page.evaluate(() => (window as unknown as { __animated: string[] }).__animated);

async function switchOff(page: Page, name: 'wrongCodeShake' | 'accountMenuGrow') {
  await page.addInitScript(
    ([key, n]) => {
      window.localStorage.setItem(key, JSON.stringify({ [n]: false }));
    },
    [MOTION_KEY, name] as const,
  );
}

async function wrongSignUpCode(page: Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Mobile number').fill('9123456781');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText('Sent by SMS to +91 9123456781.')).toBeVisible();
  await page.getByLabel('One-time code').fill('111111');
  await expect(page.getByText('That code is not right.', { exact: false })).toBeVisible();
}

test.describe('5B wrong code: only the code field shakes', () => {
  test('a wrong sign-up code shows the same error and shakes the code field only', async ({ page }) => {
    await recordAnimations(page);
    await wrongSignUpCode(page);
    expect(await animated(page)).toEqual(['login-otp']);
    // The field is still the field: the error is linked to it and it keeps focus for the next try.
    await expect(page.getByLabel('One-time code')).toHaveAttribute('aria-invalid', 'true');
    // A second wrong try shakes again.
    await page.getByLabel('One-time code').fill('222222');
    await expect.poll(() => animated(page)).toEqual(['login-otp', 'login-otp']);
  });

  test('a wrong staff code shakes the code field', async ({ page }) => {
    await recordAnimations(page);
    await page.goto('/login');
    await page.getByLabel('Mobile number or email').fill('9000000003');
    await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByLabel('One-time code').fill('999999');
    await expect(page.getByText('That code is not right.', { exact: false })).toBeVisible();
    expect(await animated(page)).toEqual(['login-otp']);
  });

  test('switch off: the same error, nothing moves', async ({ page }) => {
    await recordAnimations(page);
    await switchOff(page, 'wrongCodeShake');
    await wrongSignUpCode(page);
    expect(await animated(page)).toEqual([]);
  });

  test('reduced motion: the same error, nothing moves', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await recordAnimations(page);
    await wrongSignUpCode(page);
    expect(await animated(page)).toEqual([]);
  });
});

async function signInCustomer(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Mobile number or email').fill('9876543210');
  await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('[data-track="header_account"]')).toBeVisible();
  await page.goto('/shop');
}

const avatar = (page: Page) => page.locator('[data-track="header_account"]');
const panel = (page: Page) => page.locator('.acct-menu');

test.describe('6B account menu grows from the avatar', () => {
  test('mouse: grows from the avatar, closes fast, aria-expanded and focus change at once', async ({
    page,
  }) => {
    await signInCustomer(page);
    await avatar(page).click();
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(panel(page)).toHaveAttribute('data-grow', '');
    await expect(avatar(page)).toHaveAttribute('aria-expanded', 'true');
    // The origin sits on the avatar (its centre x falls inside the avatar's span).
    const [origin, a, p] = await Promise.all([
      panel(page).evaluate((el) => getComputedStyle(el).transformOrigin),
      avatar(page).boundingBox(),
      panel(page).boundingBox(),
    ]);
    const x = Number(origin.split(' ')[0]?.replace('px', ''));
    expect(a && p).toBeTruthy();
    if (a && p) {
      expect(p.x + x).toBeGreaterThan(a.x);
      expect(p.x + x).toBeLessThan(a.x + a.width);
    }
    await expect(page.getByRole('menuitem').first()).toBeFocused();

    // Close by the avatar: aria-expanded flips at once; the panel leaves (inert) and is then removed.
    await avatar(page).click();
    await expect(avatar(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(panel(page)).toHaveCount(0);
    // The double-press bug (2026-11-28): the second press closed it and it stays closed.
    await page.waitForTimeout(300);
    await expect(panel(page)).toHaveCount(0);

    // It really animates on a click: right after opening, the panel runs its grow transitions (opacity, transform).
    const running = await avatar(page).evaluate((btn) => {
      (btn as HTMLButtonElement).click();
      return new Promise<string[]>((resolve) => {
        requestAnimationFrame(() => {
          const el = document.querySelector('.acct-menu');
          resolve(
            el
              ? el
                  .getAnimations()
                  .map((a) => (a as CSSTransition).transitionProperty)
                  .sort()
              : [],
          );
        });
      });
    });
    expect(running).toEqual(['opacity', 'transform']);

    // A tap outside closes it too.
    await expect(page.getByRole('menu')).toBeVisible();
    // Below the panel (on phones it spans the header's width, so a fixed point can land inside it).
    const box = await panel(page).boundingBox();
    await page.mouse.click(10, (box ? box.y + box.height : 400) + 24);
    await expect(avatar(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(panel(page)).toHaveCount(0);
  });

  test('while leaving the panel is inert, and a quick re-open brings it back', async ({ page }) => {
    await signInCustomer(page);
    await avatar(page).click();
    await expect(page.getByRole('menu')).toBeVisible();
    const leaving = await avatar(page).evaluate((btn) => {
      (btn as HTMLButtonElement).click();
      const el = document.querySelector<HTMLElement>('.acct-menu');
      return new Promise<{ inert: boolean; leaving: boolean } | null>((resolve) => {
        requestAnimationFrame(() => {
          resolve(el ? { inert: el.inert, leaving: el.hasAttribute('data-leaving') } : null);
        });
      });
    });
    expect(leaving).toEqual({ inert: true, leaving: true });
    await avatar(page).click();
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(panel(page)).not.toHaveAttribute('data-leaving');
    await expect(page.getByRole('menuitem').first()).toBeFocused();
  });

  test('keyboard: opens and closes at once, focus moves in and back as before', async ({ page }) => {
    await signInCustomer(page);
    await avatar(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(panel(page)).not.toHaveAttribute('data-grow');
    await expect(page.getByRole('menuitem').first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem').nth(1)).toBeFocused();
    await page.keyboard.press('Escape');
    // Gone in the same frame: no exit motion from the keyboard.
    expect(await panel(page).count()).toBe(0);
    await expect(avatar(page)).toBeFocused();
    await expect(avatar(page)).toHaveAttribute('aria-expanded', 'false');

    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Tab');
    expect(await panel(page).count()).toBe(0);
    await expect(avatar(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('switch off: the menu appears and goes at once, as before', async ({ page }) => {
    await switchOff(page, 'accountMenuGrow');
    await signInCustomer(page);
    await avatar(page).click();
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(panel(page)).not.toHaveAttribute('data-grow');
    await avatar(page).click();
    expect(await panel(page).count()).toBe(0);
    await expect(avatar(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('reduced motion: no grow, closes at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signInCustomer(page);
    await avatar(page).click();
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(panel(page)).not.toHaveAttribute('data-grow');
    await page.keyboard.press('Escape');
    expect(await panel(page).count()).toBe(0);
  });
});
