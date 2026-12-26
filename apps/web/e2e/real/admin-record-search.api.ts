/**
 * The admin's search finds records, and a price is changed in two steps (usability stage 3, 2026-12-26), on the build
 * staff get, with the UI audit's pretend API.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import {
  AdminPriceBoard,
  AdminPriceSaved,
  AdminProductDetail,
  AdminProductList,
} from '@mechdost/shared/admin-catalogue';
import { AdminScopeCities } from '@mechdost/shared/admin-config-api';
import {
  AdminSearchResult,
  type AdminSearchItem,
  type AdminSearchResultDto,
} from '@mechdost/shared/admin-search-api';
import type { AdminShopRowDto } from '@mechdost/shared/shop-api';
import { AdminShopList } from '@mechdost/shared/shop-api';
import en from '../../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { homeRequestMocks } from '../state-audit/api-mode/home-fixtures.ts';
import type { AuditCase } from '../state-audit/cases.ts';
import type { Mock, Reply } from '../state-audit/api-mode/mock-api.ts';
import { quietAdmin } from './admin-quiet.ts';
import type { Opening } from './open.ts';
import { expect, test } from './open.ts';

/** The founder's window (decision 2026-12-25 "the founder's window"). */
const WINDOW = { width: 1280, height: 575 };
const SPARE = 16;
const SLUG = 'exide-mileage-ml75d23lbh-long';
const NAME_HI = 'एक्साइड माइलेज एमएल75डी23एलबीएच बहुत लंबे नाम वाली कार बैटरी 68 एम्पियर घंटे';

const item = (v: Partial<AdminSearchItem> & { ref: string }): AdminSearchItem => ({
  title: null,
  titleHi: null,
  status: null,
  detail: null,
  phoneMasked: null,
  emailMasked: null,
  ...v,
});
const FOUND: AdminSearchResultDto = {
  groups: [
    {
      kind: 'orders',
      failed: false,
      items: [item({ ref: 'MD-RPR-2026-7K3M9Q-1', title: 'MD-RPR-2026-7K3M9Q-1', status: 'placed' })],
    },
    {
      kind: 'customers',
      failed: false,
      items: [
        item({
          ref: '01920000-0000-7000-8000-000000000001',
          title: 'Asha Verma',
          status: 'active',
          phoneMasked: '••••••0001',
        }),
      ],
    },
    {
      kind: 'products',
      failed: false,
      items: [
        item({
          ref: SLUG,
          title: 'Exide Mileage ML75D23LBH',
          titleHi: NAME_HI,
          status: 'live',
          detail: 'EXI-ML75',
        }),
      ],
    },
  ],
};

const searchMock = (reply: (q: string) => Reply): Mock => ({
  method: 'GET',
  path: /^\/admin\/search$/,
  schema: AdminSearchResult,
  reply: ({ query }) => reply(query.get('q') ?? ''),
});

const product = {
  slug: SLUG,
  status: 'live',
  version: 1,
  brand: 'Exide',
  category: 'batteries',
  name: 'Mileage ML75D23LBH',
  nameHi: NAME_HI,
  specSummary: null,
  specSummaryHi: null,
  compatibility: null,
  compatibilityHi: null,
  description: null,
  descriptionHi: null,
  highlights: [],
  highlightsHi: [],
  vehicleTypes: [],
  segments: [],
  rejectionReason: null,
  missingHindi: [],
};

/** The catalogue of one product with one pack, its price ₹4,000 under an MRP of ₹5,000. */
function catalogue(saved: unknown[], asked: string[] = []): Mock[] {
  let price = 400_000;
  let version = 3;
  const get = (path: RegExp, schema: Mock['schema'], reply: (q: URLSearchParams) => unknown): Mock => ({
    method: 'GET',
    path,
    ...(schema ? { schema } : {}),
    reply: ({ query }) => ({ body: reply(query) }),
  });
  return [
    get(/^\/admin\/catalogue\/products$/, AdminProductList, (q) => {
      asked.push(q.get('q') ?? '');
      return { items: [{ ...product, sku: 'EXI-ML75', mrpFromPaise: 500_000, photo: null }], next: null };
    }),
    get(new RegExp(`^/admin/catalogue/products/${SLUG}$`), AdminProductDetail, () => ({
      ...product,
      attributes: {},
      variants: [],
    })),
    get(/^\/admin\/scope\/cities$/, AdminScopeCities, () => ({
      all: true,
      cities: [{ code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' }],
    })),
    get(new RegExp(`^/admin/prices/products/${SLUG}$`), AdminPriceBoard, () => ({
      productSlug: SLUG,
      cityCode: 'RPR',
      variants: [
        {
          sku: 'EXI-ML75',
          mrpPaise: 500_000,
          mrpExempt: false,
          city: { pricePaise: price, version },
          pins: [],
        },
      ],
    })),
    {
      method: 'PUT',
      path: /^\/admin\/prices\/EXI-ML75$/,
      schema: AdminPriceSaved,
      reply: ({ body }) => {
        saved.push(body);
        price = (body as { pricePaise: number }).pricePaise;
        version += 1;
        return { body: { version } };
      },
    },
  ];
}

const home = (own: readonly Mock[], locale: 'en' | 'hi' = 'en', path = '/admin'): Opening => ({
  role: 'admin',
  path,
  row: path === '/admin' ? 'API-ADM-HOME' : 'API-NAV-ADMIN',
  state: path === '/admin' ? { home: 'busy', staffrole: 'super_admin' } : { staffrole: 'super_admin' },
  locale,
  own,
});
const box = (page: Page) => page.locator('dialog[open]').getByRole('combobox');
const rows = (page: Page) => page.locator('dialog[open] [role="option"]');
const openSearch = async (page: Page) => {
  await page.locator('[data-admin-shell] [aria-keyshortcuts^="Control+K"]').waitFor({ state: 'visible' });
  await page.keyboard.press('Control+k');
  await expect(box(page)).toBeFocused();
};
const events = async (page: Page) => {
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    window.addEventListener('mechdost:track', (e) => {
      const { event, props } = (e as CustomEvent<{ event: string; props: Record<string, unknown> }>).detail;
      seen.push(`${event}:${JSON.stringify(props)}`);
    });
  });
  return () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
};
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** On Orders, with empty queues: the screen a result of these tests leads to. */
const orders = (own: readonly Mock[]) => home([...own, ...quietAdmin()], 'en', '/admin/orders');

test.describe('the search finds records', () => {
  test('groups them under the screens, and Enter opens the first', async ({ page, open }) => {
    const asked: string[] = [];
    await open(
      orders([
        searchMock((q) => {
          asked.push(q);
          return { body: FOUND };
        }),
      ]),
    );
    const seen = await events(page);
    await openSearch(page);
    // Two texts within the pause: only the last one is asked.
    await box(page).fill('98765');
    await box(page).fill('98765 00001');
    for (const kind of ['orders', 'customers', 'products'] as const)
      await expect(page.getByRole('group', { name: en.adminShell[`records_${kind}`] })).toBeVisible();
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).first()).toHaveAttribute('aria-selected', 'true');
    // One question, after the typing stopped.
    expect(asked).toEqual(['98765 00001']);
    await expect(page.locator('dialog[open] [role="status"]').filter({ hasText: '3' })).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await expect(rows(page).nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(rows(page).nth(1)).toContainText('••••••0001');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/admin\/orders\?open=MD-RPR-2026-7K3M9Q-1$/);
    const said = (await seen()).join('\n');
    expect(said).toContain('admin_palette_go:{"dest":"record.orders","from":"records"}');
    expect(said).toContain('admin_record_search:{"kinds":3,"results":3,"failed":0}');
    expect(said).not.toMatch(/98765|00001|7K3M9Q/u);
  });

  test('records come under the screens without moving the row the keyboard is on', async ({ page, open }) => {
    await open(home([searchMock(() => ({ body: FOUND, delayMs: 1_200 }))]));
    await openSearch(page);
    await box(page).fill('whatsapp');
    await page.keyboard.press('ArrowDown');
    const second = page.locator('[data-place="notifications.tab.whatsapp"]');
    await expect(second).toHaveAttribute('aria-selected', 'true');
    const top = (await second.boundingBox())?.y;
    await expect(page.locator('[data-record="record.products"]')).toBeAttached();
    await expect(second).toHaveAttribute('aria-selected', 'true');
    expect((await second.boundingBox())?.y).toBe(top);
  });

  test('an Enter before the records is kept for them', async ({ page, open }) => {
    await open(orders([searchMock(() => ({ body: FOUND, delayMs: 800 }))]));
    await openSearch(page);
    await box(page).fill('7k3m9q');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/admin\/orders\?open=MD-RPR-2026-7K3M9Q-1$/);
  });

  test('an answer for an older text is dropped; under three characters nothing is asked', async ({
    page,
    open,
  }) => {
    const asked: string[] = [];
    await open(
      home([
        searchMock((q) => {
          asked.push(q);
          return q === 'asha' ? { body: FOUND, delayMs: 1_500 } : { body: { groups: [] } };
        }),
      ]),
    );
    await openSearch(page);
    await box(page).fill('as');
    await page.waitForTimeout(600);
    expect(asked).toEqual([]);
    await box(page).fill('asha');
    await expect.poll(() => asked).toContain('asha');
    await box(page).fill('zzqx');
    await page.waitForTimeout(2_000);
    await expect(rows(page)).toHaveCount(0);
    await expect(page.locator('dialog[open]').getByText(en.adminShell.noResults).first()).toBeVisible();
  });

  test('one kind that failed is named beside the others; too many searches is said calmly', async ({
    page,
    open,
  }) => {
    await open(
      home([
        searchMock((q) =>
          q === 'busy'
            ? { status: 429, code: 'RATE_LIMITED' }
            : { body: { groups: [{ kind: 'orders', failed: true, items: [] }, FOUND.groups[2]] } },
        ),
      ]),
    );
    await openSearch(page);
    await box(page).fill('exide');
    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByText(en.adminShell.records_failed_orders)).toBeVisible();
    await expect(page.locator('[data-record="record.products"]')).toBeVisible();
    await box(page).fill('busy');
    await expect(dialog.getByText(en.adminShell.records_busy)).toBeVisible();
  });
});

test.describe('change a price in two steps', () => {
  test('the row’s button, then Save; the new price is read back', async ({ page, open }) => {
    const saved: unknown[] = [];
    await open(home(catalogue(saved), 'en', '/admin/catalogue'));
    await page
      .getByRole('button', {
        name: en.portal.cat_changePriceOf.replace('{name}', 'Exide Mileage ML75D23LBH'),
      })
      .click();
    const panel = page.locator('dialog[open]');
    const field = panel.getByLabel(en.portal.cat_city.replace('{city}', 'RPR'));
    await expect(field).toBeFocused();
    await expect(panel).toContainText(en.portal.cat_priceNow);
    await expect(panel).toContainText('₹5,000');
    await field.fill('4500');
    await panel.getByRole('button', { name: en.portal.cat_setCity }).click();
    await expect(panel.getByText(en.portal.cat_saved)).toBeVisible();
    expect(saved).toEqual([{ city: 'RPR', pincode: null, pricePaise: 450_000, version: 3 }]);
    await expect(panel).toContainText('₹4,500');
  });

  test('a price above the MRP is refused and nothing is sent', async ({ page, open }) => {
    const saved: unknown[] = [];
    await open(home(catalogue(saved), 'en', `/admin/catalogue?price=${SLUG}`));
    const panel = page.locator('dialog[open]');
    await panel.getByLabel(en.portal.cat_city.replace('{city}', 'RPR')).fill('5001');
    await panel.getByRole('button', { name: en.portal.cat_setCity }).click();
    await expect(panel.getByText(en.portal.cat_err_MRP_EXCEEDED)).toBeVisible();
    expect(saved).toEqual([]);
  });

  test('a product found by the search opens its price form', async ({ page, open }) => {
    await open(
      home(
        [searchMock(() => ({ body: { groups: FOUND.groups.slice(2, 3) } })), ...catalogue([])],
        'en',
        '/admin/catalogue',
      ),
    );
    await openSearch(page);
    await box(page).fill('ML75D23');
    await page.locator('[data-record="record.products"]').click();
    await expect(page).toHaveURL(new RegExp(`/admin/catalogue\\?price=${SLUG}$`));
    await expect(
      page.locator('dialog[open]').getByLabel(en.portal.cat_city.replace('{city}', 'RPR')),
    ).toBeVisible();
  });

  test('the list’s search box asks the server from three characters', async ({ page, open }) => {
    const asked: string[] = [];
    await open(home(catalogue([], asked), 'en', '/admin/catalogue'));
    await page.getByPlaceholder(en.portal.cat_searchPlaceholder).fill('94109-12000');
    await expect.poll(() => asked.at(-1)).toBe('94109-12000');
    // A part number is in no column: the row stays because the server found it.
    await expect(page.getByRole('button', { name: /Change price of/u })).toHaveCount(1);
  });
});

test.describe('the founder’s window and a phone, in Hindi', () => {
  test('the search with records and the price form fit, and are axe clean', async ({ page, open }, info) => {
    if (info.project.name === 'desktop') await page.setViewportSize(WINDOW);
    await open(home([searchMock(() => ({ body: FOUND })), ...catalogue([])], 'hi', '/admin/catalogue'));
    const change = page.getByRole('button', {
      name: hi.portal.cat_changePriceOf.replace('{name}', `Exide ${NAME_HI}`),
    });
    await change.scrollIntoViewIfNeeded();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    const height = page.viewportSize()?.height ?? 0;
    const width = page.viewportSize()?.width ?? 0;
    const buttonBox = await change.boundingBox();
    expect((buttonBox?.x ?? 0) + (buttonBox?.width ?? 0)).toBeLessThanOrEqual(width - SPARE);
    await change.click();
    const panel = page.locator('dialog[open]');
    const save = panel.getByRole('button', { name: hi.portal.cat_setCity });
    await expect(save).toBeVisible();
    const at = await save.boundingBox();
    expect((at?.y ?? 0) + (at?.height ?? 0)).toBeLessThanOrEqual(height - SPARE);
    expect(await panel.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: info.outputPath('price-form.png') });
    expect((await new AxeBuilder({ page }).include('dialog[open]').analyze()).violations).toEqual([]);
    await page.keyboard.press('Escape');
    await openSearch(page);
    await box(page).fill('exide');
    await expect(page.locator('[data-record="record.products"]')).toBeAttached();
    expect(
      await page.locator('dialog[open]').evaluate((d) => d.scrollWidth - d.clientWidth),
    ).toBeLessThanOrEqual(0);
    const dialog = await page.locator('dialog[open]').boundingBox();
    expect((dialog?.y ?? 0) + (dialog?.height ?? 0)).toBeLessThanOrEqual(height - SPARE);
    await page.screenshot({ path: info.outputPath('search.png') });
    expect((await new AxeBuilder({ page }).include('dialog[open]').analyze()).violations).toEqual([]);
  });
});

test.describe('the address opens one record', () => {
  const panel = (page: Page) => page.locator('dialog[open]');

  test('a service request that is not in the loaded list', async ({ page, open }) => {
    const found = homeRequestMocks({ locale: 'en', state: {} } as AuditCase).at(-1);
    if (!found) throw new Error('no request to open');
    const detail: Mock = { ...found, path: /^\/admin\/service-requests\/SR-RPR-2026-HND401$/ };
    await open(home([detail, ...quietAdmin()], 'en', '/admin/services?open=SR-RPR-2026-HND401'));
    await expect(panel(page)).toContainText('SR-RPR-2026-HND401');
  });

  test('a customer who is not among the newest', async ({ page, open }) => {
    await open({
      role: 'admin',
      path: '/admin/customers?tab=accounts&open=01920000-0000-7000-8000-000000000001',
      row: 'API-ADM-CUSTOMERS',
    });
    await expect(panel(page)).toContainText('Asha Verma');
  });

  test('a shop on the second page of the list', async ({ page, open }) => {
    const shop = (n: number): AdminShopRowDto => ({
      id: `01920000-0000-7000-8000-00000000000${String(n)}`,
      cityId: '01920000-0000-7000-8000-000000000900',
      name: `Paged Shop ${String(n)}`,
      nameHi: null,
      addressLine: 'GE Road',
      addressLineHi: null,
      pincode: '492006',
      status: 'approved',
      gstStatus: 'registered',
      busy: false,
      busyUntil: null,
      coveragePincodes: 1,
      offersOnSale: 1,
      freeDeliveryMinPaise: null,
      hours: { open: '09:00', close: '21:00', days: [1] },
      openNow: true,
      version: 1,
      deliveryMode: 'agents',
      missingHindi: [],
    });
    const list: Mock = {
      method: 'GET',
      path: /^\/admin\/shops$/,
      schema: AdminShopList,
      reply: ({ query }) => ({
        body: query.get('cursor')
          ? { items: [shop(2)], nextCursor: null }
          : { items: [shop(1)], nextCursor: 'page-2' },
      }),
    };
    await open({
      role: 'admin',
      path: `/admin/partners?tab=list&open=${shop(2).id}`,
      row: 'API-ADM-SHOPS',
      own: [list],
    });
    await expect(panel(page)).toContainText('Paged Shop 2');
  });
});
