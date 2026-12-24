import { CONSENT_DECIDED } from './fixtures/consent';
import { expect, test } from '@playwright/test';
import { axe } from './helpers/axe';

/** Finding and booking a workshop on demo data. Split from `demo-flows`; goes with stage 7 of docs/plans/demo-mode-removal.md. */

test.describe('workshops → booking → request status', () => {
  test('a customer finds a workshop near a PIN and requests an appointment', async ({ page }) => {
    await page.goto('/workshops');
    await page.getByLabel('PIN code').fill('492006');
    await expect(page.getByText('Sorted by distance from PIN 492006.')).toBeVisible();
    await page.getByLabel('Vehicle type').selectOption('4W');
    const first = page.getByRole('article').first();
    await expect(first).toContainText('Telibandha Car Clinic');
    await first.getByRole('link', { name: 'View services & book' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Telibandha Car Clinic' })).toBeVisible();
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByText('Choose at least one service.')).toBeVisible();

    await page.getByLabel('Make and model').fill('Maruti Dzire');
    await page.getByLabel(/Periodic service/).check();
    await page.getByLabel(/AC inspection/).check();
    await expect(page.getByText(/Expected cost: ₹2,150 – ₹4,700/)).toBeVisible();
    await page.getByLabel('Your name').fill('Ravi Sahu');
    await page.getByLabel('Mobile number').fill('9876543210');
    await page.getByRole('button', { name: 'Send request' }).click();

    await expect(page).toHaveURL(/\/service\/SR-RPR-\d{4}-[0-9A-Z]{6}\?new=1$/);
    await expect(page.getByText('Request sent to Telibandha Car Clinic.')).toBeVisible();
    await page.getByText('Demo controls').click();
    await page.getByRole('button', { name: 'Simulate next update' }).click();
    await expect(page.getByText(/Proposed:/)).toBeVisible();
    await page.getByRole('button', { name: 'Accept proposal' }).click();
    await expect(page.locator('[aria-current="step"]')).toContainText('Appointment confirmed');
  });
});

test.describe('workshop booking date (review B14)', () => {
  test("the date starts at the visitor's today in IST, not the day the page was built", async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-03-15T10:00:00+05:30'));
    await page.goto('/workshops/telibandha-car-clinic');
    const date = page.getByLabel('Preferred date');
    await expect(date).toHaveValue('2027-03-15');
    await expect(date).toHaveAttribute('min', '2027-03-15');
    await expect(date).toHaveAttribute('max', '2027-05-14');
  });
});

test.describe('workshop map (spec 06)', () => {
  // Both tests open their own 1440px desktop context, so the mobile project would only repeat them. MapLibre
  // renders WebGL on the CPU in CI (2 workers on 2 cores), so the long interactive run gets triple time
  // (CI flake 2026-11-12/13: timeouts at different steps, never a wrong result).
  test.skip(({ isMobile }) => isMobile, 'desktop-only: the test creates its own desktop context');
  test.beforeEach(() => {
    test.slow();
  });

  test('is fully interactive: zoom, pins, popups, locate me, show all', async ({ browser }) => {
    const context = await browser.newContext({
      storageState: CONSENT_DECIDED,
      viewport: { width: 1440, height: 900 },
      permissions: ['geolocation'],
      geolocation: { latitude: 21.238, longitude: 81.6337 },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    // Reverse geocoding is mocked: tests never call OpenStreetMap.
    await page.route('**/api/geo/pincode**', (route) =>
      route.fulfill({ json: { pincode: null, area: null } }),
    );
    await page.goto('/workshops');
    const map = page.getByRole('region', { name: 'Map of workshops' });
    await map.scrollIntoViewIfNeeded();
    await expect(map.locator('.maplibregl-canvas')).toBeVisible();
    await expect(map.locator('.md-map-pin')).toHaveCount(8);

    const scale = map.locator('.maplibregl-ctrl-scale');
    await expect(scale).not.toHaveText('');
    const before = await scale.textContent();
    await map.getByRole('button', { name: 'Zoom in' }).click();
    await expect(scale).not.toHaveText(before ?? '');

    // A pin opens its popup and highlights the matching card in the list.
    await map.getByRole('button', { name: 'Telibandha Car Clinic' }).click();
    const popup = map.locator('.maplibregl-popup');
    await expect(popup.getByRole('link', { name: 'Telibandha Car Clinic' })).toBeVisible();
    await expect(popup.getByRole('link', { name: 'View & book' })).toHaveAttribute(
      'href',
      '/workshops/telibandha-car-clinic',
    );
    await expect(popup.getByRole('link', { name: 'Directions' })).toHaveAttribute(
      'href',
      /google\.com\/maps\/dir/,
    );
    await expect(page.locator('article button[aria-pressed="true"]')).toHaveCount(1);

    await map.getByRole('button', { name: 'Show all workshops' }).click();
    await expect(popup).toHaveCount(0);

    // "Locate me" on the map sorts the list by distance, like the finder's own button.
    await map.getByRole('button', { name: 'Show my location' }).click();
    await expect(page.getByText('Sorted by distance from you.')).toBeVisible();
    await expect(map.getByRole('img', { name: 'You are here' })).toBeVisible();
    await expect(map.getByRole('button', { name: 'Full-screen map' })).toBeVisible();

    // Hybrid view (decisions 2026-11-01/02): satellite imagery under roads and labels is the default; the
    // switch to the plain map is remembered.
    const satellite = map.getByRole('button', { name: 'Satellite' });
    await expect(satellite).toHaveAttribute('aria-pressed', 'true');
    await satellite.click();
    await expect(satellite).toHaveAttribute('aria-pressed', 'false');
    await expect(map.locator('.md-map-pin')).toHaveCount(8);
    expect(await page.evaluate(() => localStorage.getItem('mechdost-map-mode'))).toBe('map');
    await satellite.click();
    await expect(satellite).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
    await context.close();
  });

  test('locating after selecting a workshop centres on you and fills your PIN (bug 2026-11-02)', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: CONSENT_DECIDED,
      viewport: { width: 1440, height: 900 },
      permissions: ['geolocation'],
      // Salasar Greens, Sarona: right next to Sarona Car Care, where the old camera kept flying.
      geolocation: { latitude: 21.2085, longitude: 81.6725 },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const asked: string[] = [];
    await page.route('**/api/geo/pincode**', (route) => {
      asked.push(new URL(route.request().url()).search);
      return route.fulfill({ json: { pincode: '492099', area: 'Sarona' } });
    });
    await page.goto('/workshops');
    const map = page.getByRole('region', { name: 'Map of workshops' });
    await expect(map.locator('.md-map-pin')).toHaveCount(8);

    // Select a far workshop first: this used to pin the camera to it.
    const pinBefore = await map.locator('.md-map-pin').first().elementHandle();
    const show = page
      .locator('article')
      .filter({ hasText: 'Telibandha Car Clinic' })
      .getByRole('button', { name: 'Show on map' });
    await show.scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await show.click();
    await expect(map.locator('.maplibregl-popup')).toHaveCount(1);
    await expect(map.locator('.md-map-pin[aria-pressed="true"]')).toHaveCount(1);
    // "Show on map" restyles pins in place (no rebuild = no flash) and never jumps the page.
    expect(await pinBefore.evaluate((el) => el.isConnected)).toBe(true);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore)).toBeLessThan(200);

    for (let i = 0; i < 3; i += 1) {
      await page.getByRole('button', { name: 'Use my location' }).click();
      await expect(page.locator('#finder-pin')).toHaveValue('492099');
    }
    await expect(page.getByText('Sorted by distance from you · PIN 492099.')).toBeVisible();
    await expect(map.locator('.md-map-pin[aria-pressed="true"]')).toHaveCount(0);
    // "You are here" is inside the visible map, not off-screen behind a workshop.
    const you = await map.getByRole('img', { name: 'You are here' }).boundingBox();
    const box = await map.boundingBox();
    expect(you && box).toBeTruthy();
    if (you && box) {
      expect(you.x).toBeGreaterThan(box.x);
      expect(you.x).toBeLessThan(box.x + box.width);
      expect(you.y).toBeGreaterThan(box.y);
      expect(you.y).toBeLessThan(box.y + box.height);
    }
    // Coordinates go to our own server only, rounded by it before any lookup.
    expect(asked.length).toBeGreaterThan(0);
    // The action trail is kept on the device for bug reports.
    const log = await page.evaluate(() => localStorage.getItem('mechdost-demo-events') ?? '');
    expect(log).toContain('"show_on_map"');
    expect(log).toContain('"location_detected"');
    await context.close();
  });
});

test('the workshop finder passes axe in dark mode', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mechdost-theme', 'dark');
  });
  await page.goto('/workshops');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await axe(page)).toEqual([]);
});

test.describe('accessibility of the demo flows', () => {
  for (const path of ['/workshops/shankar-nagar-auto-hub', '/hi/workshops']) {
    test(`no WCAG 2.2 AA violations on ${path}`, async ({ page }) => {
      await page.goto(path);
      expect(await axe(page)).toEqual([]);
    });
  }
});
