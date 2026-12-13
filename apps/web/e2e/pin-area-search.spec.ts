import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * The PIN field also takes an area name (decision 2026-12-13, founder: "the customers should be able to search by area
 * name"; spec 15 "Area names"). Needs a build with NEXT_PUBLIC_API_URL set (E2E_DATA_MODE=api, like the other API specs):
 * the browser demo has no API and keeps the field digits-only. The area search and the PIN lookup are answered by
 * routes in the test, so the run needs no data, only the API-mode build. The workshop finder (public) carries the field; checkout, account and roadside share the component and were checked in a real browser signed in.
 */
test.skip(process.env.E2E_DATA_MODE !== 'api', 'needs a data-mode api build');

const hit = (id: string, name: string, pincode: string, place: string) => ({
  id,
  name,
  pincode,
  place,
  district: 'Raipur',
  kind: 'alias',
  delivery: 'local',
  roadside: true,
});

test.beforeEach(async ({ page }) => {
  await page.route('**/v1/geo/localities?**', async (route) => {
    const url = new URL(route.request().url());
    const hi = url.searchParams.get('locale') === 'hi';
    await route.fulfill({
      json: {
        results: hi
          ? [hit('a', 'मोवा', '492014', 'सड्डू'), hit('b', 'मोवा', '492008', 'डब्ल्यूआरएस कॉलोनी / खमतराई')]
          : [hit('a', 'Mowa', '492014', 'Saddu'), hit('b', 'Mowa', '492008', 'WRS Colony / Khamtarai')],
      },
    });
  });
  await page.route('**/v1/geo/pincode/**', async (route) => {
    const pin = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    await route.fulfill({
      json: {
        pincode: pin,
        area: 'Saddu',
        city: 'Raipur',
        state: 'Chhattisgarh',
        serviceable: true,
        delivery: { promise: 'local', reason: null, daysMin: null, daysMax: null, shippingPaise: null },
      },
    });
  });
});

/** The workshop finder asks for a PIN without a sign-in, so the spec needs no account. */
/** Type until the list shows: the first keystrokes can land before React has attached its handlers. */
async function typeArea(page: Page, pin: Locator, text: string) {
  await expect(async () => {
    await pin.fill('');
    await pin.fill(text);
    await expect(page.getByRole('listbox')).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}

async function openPage(page: Page, prefix = '') {
  await page.goto(`${prefix}/workshops`);
  const essential = page.getByRole('button', { name: /Essential only|केवल जरूरी|सिर्फ़ ज़रूरी/ });
  if (await essential.count()) await essential.first().click();
}

test('typing "mowa" in the PIN field lists both PINs; picking one fills the PIN', async ({ page }) => {
  await openPage(page);
  const pin = page.getByRole('combobox', { name: /^PIN code/ });
  await expect(pin).toHaveAttribute('inputmode', 'numeric');
  await typeArea(page, pin, 'mowa');
  const list = page.getByRole('listbox', { name: 'Areas that match' });
  await expect(list.getByRole('option')).toHaveCount(2);
  await expect(list.getByRole('option').first()).toHaveText(/Mowa · 492014 \(Saddu\)/);
  await expect(list.getByRole('option').nth(1)).toHaveText(/Mowa · 492008 \(WRS Colony/);
  await pin.press('ArrowDown');
  await expect(pin).toHaveAttribute('aria-activedescendant', /-o0$/);
  await pin.press('Enter');
  await expect(pin).toHaveValue('492014');
  await expect(list).toHaveCount(0);
});

test('numbers work as before and open no list; Escape closes the list', async ({ page }) => {
  await openPage(page);
  const pin = page.getByRole('combobox', { name: /^PIN code/ });
  await pin.fill('492001');
  await expect(pin).toHaveValue('492001');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await typeArea(page, pin, 'mowa');
  await pin.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
});

test('the keypad button switches the field to the full keyboard and back', async ({ page }) => {
  await openPage(page);
  const pin = page.getByRole('combobox', { name: /^PIN code/ });
  const toggle = page.getByRole('button', { name: 'Search by area name' });
  await expect(async () => {
    await toggle.click();
    await expect(pin).toHaveAttribute('inputmode', 'text', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Use the number keypad' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Use the number keypad' }).click();
  await expect(pin).toHaveAttribute('inputmode', 'numeric');
});

test('Hindi: a Hindi area name finds the PIN and the list is in Hindi', async ({ page }) => {
  await openPage(page, '/hi');
  const pin = page.getByRole('combobox', { name: /^पिन कोड/ });
  await typeArea(page, pin, 'मोवा');
  const list = page.getByRole('listbox');
  await expect(list.getByRole('option').first()).toHaveText(/मोवा · 492014 \(सड्डू\)/);
  await list.getByRole('option').first().click();
  await expect(pin).toHaveValue('492014');
});
