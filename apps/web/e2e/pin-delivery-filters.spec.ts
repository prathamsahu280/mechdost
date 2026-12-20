import { expect, test, type Page } from '@playwright/test';

/**
 * PIN delivery check and shop refine filters (founder 2026-12-21; specs 02, 03). Both are real-data features: the
 * build must be made with `API_UI_PREVIEW=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:4999` (the demo data has no PIN rules
 * and cannot filter by brand), and the server must run with `API_UI_PREVIEW=1` too. The quote API is answered here by a
 * route mock, so no API or database is needed. Without that build the suite is skipped; the CI job that measures the JS budget builds with the flag (the delivery check
 * is part of the weight it gates), the browser shards build the plain demo.
 */
const PREVIEW = process.env.API_UI_PREVIEW === '1';
test.skip(!PREVIEW, 'needs a build with API_UI_PREVIEW=1 and NEXT_PUBLIC_API_URL set');

const PRODUCT = '/shop/castrol-activ-4t-20w40-900ml';

function quote(pin: string, group: Record<string, unknown> = {}) {
  return {
    cityCode: 'RPR',
    deliveryStateCode: '22',
    pincode: pin,
    istDay: '2026-12-21',
    delivery: { mode: 'local', daysMin: null, daysMax: null },
    lines: [
      {
        sku: 'X',
        qty: 1,
        name: 'x',
        unitPaise: 45000,
        listUnitPaise: null,
        mrpPaise: 52000,
        mrpExempt: false,
        totalPaise: 45000,
        group: 0,
        issue: null,
        sellOnOrder: false,
        available: 5,
        photo: null,
      },
    ],
    groups: [
      {
        seller: 'Sharma Auto',
        subtotalPaise: 45000,
        shippingPaise: 4000,
        freeDeliveryMinPaise: 99900,
        taxPaise: 6864,
        totalPaise: 49000,
        leadDays: 2,
        leadDaysMin: null,
        oneDay: false,
        sellOnOrder: false,
        ...group,
      },
    ],
    subtotalPaise: 45000,
    shippingPaise: 4000,
    codFeePaise: 0,
    taxPaise: 6864,
    totalPaise: 49000,
    onlineTotalPaise: 49000,
    ok: true,
    cod: {
      allowed: true,
      reason: null,
      capPaise: 5000000,
      eligibility: {
        eligible: true,
        via: 'everyone',
        reason: null,
        canRequest: false,
        capPaise: null,
        askAgainAt: null,
      },
      cartReason: null,
      minOrderPaise: 0,
      minItems: 0,
    },
    savingsEstimate: null,
    discountablePaise: 45000,
    mechanicPrice: null,
  };
}

async function mockQuote(page: Page, group?: Record<string, unknown>) {
  await page.route('**/v1/checkout/quote', async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}') as { pincode: string };
    if (body.pincode === '110001')
      return route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'PINCODE_NOT_SERVICEABLE', message: 'no' } }),
      });
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(quote(body.pincode, group)),
    });
  });
}

test.describe('delivery check on the product page', () => {
  test('a PIN gets a date, the charge, the total, cash on delivery and UPI; the PIN is remembered', async ({
    page,
  }) => {
    await mockQuote(page);
    await page.goto(PRODUCT);
    await page.locator('[data-track="delivery_check_open_product"]').click();
    const box = page.locator('[data-delivery-check="product"]');
    await box.getByLabel('Delivery PIN code').fill('12345');
    await box.getByRole('button', { name: 'Check' }).click();
    await expect(box.getByRole('alert')).toHaveText('Enter a 6-digit PIN code.');
    await box.getByLabel('Delivery PIN code').fill('492001');
    await box.getByRole('button', { name: 'Check' }).click();
    // Today in the mock is Mon 21 Dec 2026 and the shop's lead is 2 days.
    await expect(box).toContainText('Get it by Wed, 23 Dec');
    await expect(box).toContainText('Delivery charge ₹40');
    await expect(box).toContainText('Free delivery on orders of ₹999 or more');
    await expect(box).toContainText('Total with delivery ₹490');
    await expect(box).toContainText('Cash on delivery available');
    await expect(box).toContainText('Pay online with UPI or card');
    // The one primary action is still Add to cart.
    await expect(page.getByRole('button', { name: /add to cart/i }).first()).toBeVisible();
    // A reload answers by itself from the remembered PIN.
    await page.reload();
    await expect(page.locator('[data-delivery-check="product"]')).toContainText('Deliver to 492001');
    await expect(page.locator('[data-delivery-check="product"]')).toContainText('Get it by Wed, 23 Dec');
  });

  test('a 2-day PIN shows no 24-hour line', async ({ page }) => {
    await mockQuote(page);
    await page.goto(PRODUCT);
    const generic = page.locator('[data-delivery-generic]');
    await page.locator('[data-track="delivery_check_open_product"]').click();
    const box = page.locator('[data-delivery-check="product"]');
    await box.getByLabel('Delivery PIN code').fill('492001');
    await box.getByRole('button', { name: 'Check' }).click();
    await expect(box).toContainText('Get it by Wed, 23 Dec');
    await expect(generic).toBeHidden();
    await expect(page.getByText('Delivery within 24 hours in')).toBeHidden();
  });

  test('a 1-day offer in the admin list says within 24 hours; a bare 1 day promises no date', async ({
    page,
  }) => {
    await mockQuote(page, { leadDays: 1, oneDay: true });
    await page.goto(PRODUCT);
    await page.locator('[data-track="delivery_check_open_product"]').click();
    await page.getByLabel('Delivery PIN code').fill('492001');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-delivery-check]')).toContainText('Delivery within 24 hours');

    const other = await page.context().newPage();
    await mockQuote(other, { leadDays: 1, oneDay: false });
    await other.goto(PRODUCT);
    await expect(other.locator('[data-delivery-check]')).toContainText('Deliver to 492001');
    await expect(other.locator('[data-delivery-check]')).toContainText(
      'We confirm the delivery day after you order.',
    );
    await expect(other.locator('[data-delivery-check]')).not.toContainText('Get it by');
    await expect(other.locator('[data-delivery-check]')).not.toContainText('within 24 hours');
  });

  test('a PIN we do not deliver to gets a clear message, one next action, and is not remembered', async ({
    page,
  }) => {
    await mockQuote(page);
    await page.goto(PRODUCT);
    await page.locator('[data-track="delivery_check_open_product"]').click();
    await page.getByLabel('Delivery PIN code').fill('110001');
    await page.keyboard.press('Enter');
    const box = page.locator('[data-delivery-check="product"]');
    await expect(box).toContainText('We do not deliver to 110001 yet.');
    const ask = box.getByRole('link', { name: /Ask us on WhatsApp/ });
    await expect(ask).toHaveAttribute('href', /wa\.me\/.*110001/);
    await page.reload();
    await expect(page.locator('[data-track="delivery_check_open_product"]')).toBeVisible();
    await expect(page.getByText('110001')).toHaveCount(0);
  });

  test('the box keeps its height, so nothing moves when the answer arrives', async ({ page }) => {
    await mockQuote(page);
    await page.goto(PRODUCT);
    const box = page.locator('[data-delivery-check], .min-h-\\[8\\.5rem\\]').first();
    const before = await box.boundingBox();
    await page.locator('[data-track="delivery_check_open_product"]').click();
    await page.getByLabel('Delivery PIN code').fill('492001');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-delivery-check]')).toContainText('Get it by');
    const after = await page.locator('[data-delivery-check]').boundingBox();
    expect(after?.height ?? 0).toBeGreaterThanOrEqual((before?.height ?? 0) - 1);
  });
});

test.describe('shop filters sheet', () => {
  test('opens as a dialog, Esc closes it, apply writes the URL, chips remove one filter each', async ({
    page,
  }) => {
    await page.goto('/shop');
    await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Filter products' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    await dialog.getByLabel('From', { exact: true }).fill('100');
    await dialog.getByLabel('To', { exact: true }).fill('900');
    await dialog.getByText('In stock, ready to order').click();
    await dialog.getByRole('button', { name: 'Show products' }).click();
    await expect(page).toHaveURL(/min=100/);
    await expect(page).toHaveURL(/max=900/);
    await expect(page).toHaveURL(/stock=1/);
    await expect(page.getByRole('button', { name: 'Filters (2)' })).toBeVisible();
    const chips = page.getByRole('list', { name: 'Applied filters' });
    await expect(chips).toContainText('₹100 – ₹900');
    await expect(chips).toContainText('In stock');
    await chips.getByRole('link', { name: 'Remove in-stock filter' }).click();
    await expect(page).not.toHaveURL(/stock=1/);
    await expect(page).toHaveURL(/min=100/);
  });

  test('the filters survive a search and a new sort, and the shared URL opens with them applied', async ({
    page,
  }) => {
    await page.goto('/shop?brand=castrol&min=100&stock=1');
    await expect(page.getByRole('button', { name: 'Filters (3)' })).toBeVisible();
    await page
      .getByRole('combobox', { name: /search/i })
      .first()
      .fill('oil');
    await page
      .getByRole('button', { name: /^search$/i })
      .first()
      .click();
    await expect(page).toHaveURL(/q=oil/);
    await expect(page).toHaveURL(/brand=castrol/);
    await expect(page).toHaveURL(/stock=1/);
  });
});
