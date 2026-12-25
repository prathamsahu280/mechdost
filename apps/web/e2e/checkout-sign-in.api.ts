/**
 * The checkout asks to sign in before the first field (founder 2026-12-23, spec 03 "Sign in before the form"), driven for
 * real in the real-sign-in build: a new buyer lands on "Create account" and comes back with the cart; a returning one
 * signs in; a sign-in that ends while the form is open keeps what was typed for that person and nobody else; the first
 * order offer shows by itself and a refused total is asked for again. Run: see `playwright.checkout.config.ts`.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { AddressesDto } from '@mechdost/shared/account-api';
import { CartDto } from '@mechdost/shared/cart-api';
import { CheckoutQuoteDto, MyOrderDto } from '@mechdost/shared/checkout-api';
import { CouponPreviewDto } from '@mechdost/shared/coupon-api';
import en from '../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { latinOffenders } from '../test/hindi-allowlist';
import {
  PASSWORD,
  realSignInWorld,
  refused,
  type Answer,
  type Person,
  type World,
} from './helpers/real-sign-in.ts';

const LOCALES = [
  { locale: 'en', prefix: '', t: en },
  { locale: 'hi', prefix: '/hi', t: hi },
] as const;
const DRAFT = 'mechdost-checkout-draft';
const GSTIN = '22ABVCS4888H1ZL';

const asha: Person = {
  uid: 'person-asha',
  phone: '9812345678',
  name: 'Asha Verma',
  email: 'asha@example.com',
  hasPassword: true,
};
const imran: Person = {
  uid: 'person-imran',
  phone: '9812300000',
  name: 'Imran Khan',
  email: 'imran@example.com',
  hasPassword: true,
};

const LINE = { sku: 'EXIDE-1', slug: 'exide-battery', qty: 1 };
const PRODUCT = 'Exide XLTZ4A';
const PRICE = 260_000;
const OFFER = 10_000;
const ONLINE_CODE = 'MD-RPR-2026-NLN123';
/** The online order after that one was closed by ordering again. */
const ONLINE_AGAIN = 'MD-RPR-2026-NLN456';
const CASH_CODE = 'MD-RPR-2026-ABC123';
const inTheWay = (code: string, orderCode: string): Answer => ({
  status: 409,
  json: { error: { code, message: code, details: { orderCode } } },
});

function quote(pincode: string) {
  return CheckoutQuoteDto.parse({
    cityCode: 'RPR',
    deliveryStateCode: '22',
    pincode,
    lines: [
      {
        ...LINE,
        name: PRODUCT,
        unitPaise: PRICE,
        mrpPaise: null,
        totalPaise: PRICE,
        group: 0,
        issue: null,
        available: null,
      },
    ],
    groups: [
      {
        seller: 'MechDost',
        subtotalPaise: PRICE,
        shippingPaise: 0,
        freeDeliveryMinPaise: null,
        taxPaise: 0,
        totalPaise: PRICE,
        leadDays: 1,
      },
    ],
    subtotalPaise: PRICE,
    shippingPaise: 0,
    codFeePaise: 0,
    taxPaise: 0,
    totalPaise: PRICE,
    onlineTotalPaise: PRICE,
    ok: true,
    cod: { allowed: true, reason: null, capPaise: 5_000_000 },
  });
}
const cart = (lines: unknown[]) =>
  CartDto.parse({
    lines: lines.map((l) => ({ ...LINE, name: PRODUCT, brand: 'Exide', ...(l as object) })),
    dropped: [],
    version: 3,
  });
/** As staff named it (founder 2026-12-25), with its last day. */
const OFFER_TITLE = { en: 'Launch offer', hi: 'लॉन्च ऑफ़र' } as const;
const OFFER_END = '2099-01-05T18:29:59.999Z';
const offered = (locale: 'en' | 'hi') =>
  CouponPreviewDto.parse({
    ok: true,
    coupon: {
      code: 'FIRSTORDER',
      title: OFFER_TITLE[locale],
      terms: null,
      kind: 'flat',
      value: OFFER,
      minSubtotalPaise: 200_000,
      maxDiscountPaise: null,
      funder: 'mechdost',
      shopName: null,
      endsAt: OFFER_END,
      firstOrderOnly: true,
    },
    source: 'automatic',
    beaten: null,
    discountPaise: OFFER,
    productDiscountPaise: OFFER,
    shippingDiscountPaise: 0,
    groups: [{ productDiscountPaise: OFFER, shippingDiscountPaise: 0 }],
    netSubtotalPaise: PRICE - OFFER,
    totalPaise: PRICE - OFFER,
    onlineTotalPaise: PRICE - OFFER,
    cod: { allowed: true, reason: null, capPaise: 5_000_000 },
  });

/** A PIN the API does not deliver to: it answers no question about offers there. */
const FAR_PIN = '110001';

interface Shop {
  world: World;
  /** The next priced cart of a signed-in customer answers "this session has ended". */
  endSession: boolean;
  offer: boolean;
  /** The PIN the offer was last checked for. */
  offerPin: string | null;
  /** The latest online order's payment, once it is placed; a test moves it. */
  payment: 'created' | 'attempted' | 'expired' | null;
  /** Unpaid online orders closed because the same products were ordered again. */
  closed: number;
  /** A cash order was placed. */
  cash: boolean;
  /** The next cash order is placed but its answer gets lost. */
  loseAnswer: boolean;
  /** Orders the API was asked to place, newest last. */
  orders: {
    paymentMethod: 'cod' | 'online';
    expectedTotalPaise: number;
    couponCode?: string | null;
    address: { line1: string };
    business?: unknown;
  }[];
}

async function shop(page: Page, person: Person, over: Partial<Pick<Shop, 'offer'>> = {}): Promise<Shop> {
  const s: Shop = {
    world: undefined as never,
    endSession: false,
    offer: false,
    offerPin: null,
    payment: null,
    closed: 0,
    cash: false,
    loseAnswer: false,
    orders: [],
    ...over,
  };
  s.world = await realSignInWorld(page, person, (method, path, body): Answer | undefined => {
    if (path === '/checkout/quote') {
      if (s.endSession) {
        s.endSession = false;
        return refused('SESSION_ENDED', 401);
      }
      return { json: quote((body as { pincode: string }).pincode) };
    }
    if (path === '/checkout/coupon') {
      const asked = body as { locale: 'en' | 'hi'; pincode: string };
      s.offerPin = asked.pincode;
      if (asked.pincode === FAR_PIN) return refused('PINCODE_NOT_SERVICEABLE', 422);
      return { json: s.offer ? offered(asked.locale) : { ok: false, reason: 'not_found', coupon: null } };
    }
    if (path === '/me/cart/merge') {
      const { lines } = body as { lines: unknown[] };
      return { json: cart(lines.length > 0 ? lines : [LINE]) };
    }
    if (path === '/me/cart') return { json: cart([LINE]) };
    if (path === '/me/addresses')
      return {
        json: AddressesDto.parse({
          addresses: [
            {
              id: 'address-1',
              label: 'home',
              contactName: s.world.person.name,
              contactPhone: `+91${s.world.person.phone}`,
              line1: 'Saved house 9',
              line2: 'Pandri',
              landmark: null,
              pincode: '492004',
              cityName: 'Raipur',
              stateName: 'Chhattisgarh',
              lat: null,
              lng: null,
              isDefaultShipping: true,
              isDefaultBilling: false,
              serviceable: true,
              version: 1,
            },
          ],
        }),
      };
    if (path === '/payments/razorpay/verify')
      return {
        json: { orderCode: ONLINE_AGAIN, outcome: s.payment === 'expired' ? 'needs_refund' : 'paid' },
      };
    if (path === `/orders/${CASH_CODE}` && method === 'GET' && s.cash) {
      const placedAt = '2026-12-26T06:00:00.000Z';
      const total = PRICE - (s.offer ? OFFER : 0);
      return {
        json: MyOrderDto.parse({
          code: CASH_CODE,
          placedAt,
          totalPaise: total,
          placedTotalPaise: total,
          paymentMethod: 'cod',
          paymentStatus: 'cod_pending',
          business: null,
          coins: null,
          offer: s.offer ? { title: OFFER_TITLE.en, discountPaise: OFFER } : null,
          orders: [
            {
              code: `${CASH_CODE}-1`,
              status: 'placed',
              version: 1,
              totalPaise: total,
              shippingPaise: 0,
              seller: null,
              items: [{ title: PRODUCT, sku: LINE.sku, qty: 1, unitPaise: PRICE, totalPaise: PRICE }],
              timeline: [{ status: 'placed', at: placedAt }],
              message: null,
              deliveryCode: null,
              canCancel: false,
            },
          ],
        }),
      };
    }
    if (path === '/orders' && method === 'POST') {
      const order = body as Shop['orders'][number];
      s.orders.push(order);
      const total = PRICE - (s.offer ? OFFER : 0);
      if (order.expectedTotalPaise !== total) return refused('PRICE_CHANGED', 409);
      const online = order.paymentMethod === 'online';
      // One cart, one live order, as `settleSameCart` decides it (packages/db/src/repo/unpaid-orders.ts).
      if (s.payment === 'attempted') return inTheWay('PAYMENT_BEING_CONFIRMED', ONLINE_CODE);
      if (online && s.cash) return inTheWay('ORDER_ALREADY_PLACED', CASH_CODE);
      if (s.payment === 'created') {
        s.closed += 1;
        s.payment = 'expired';
      }
      if (online) s.payment = 'created';
      else s.cash = true;
      const lost = !online && s.loseAnswer;
      s.loseAnswer = false;
      return {
        lost,
        status: 201,
        json: {
          code: online ? (s.closed > 0 ? ONLINE_AGAIN : ONLINE_CODE) : CASH_CODE,
          paymentMethod: order.paymentMethod,
          paymentStatus: online ? 'created' : 'cod_pending',
          totalPaise: total,
          orders: [],
          replayed: false,
          ...(online
            ? { razorpay: { keyId: 'rzp_test_x', orderId: 'order_x', amountPaise: total, currency: 'INR' } }
            : {}),
        },
      };
    }
    return undefined;
  });
  return s;
}

/** A guest who filled the cart in this browser. */
async function guestCart(page: Page) {
  await page.addInitScript((line) => {
    if (window.sessionStorage.getItem('e2e-cart')) return;
    window.sessionStorage.setItem('e2e-cart', '1');
    window.localStorage.setItem('mechdost-cart', JSON.stringify([line]));
  }, LINE);
}
const name = (page: Page) => page.locator('#checkout-name');
/** The form is ready to send: the saved address arrives after the name and the prices, and without it a press only marks fields. */
const addressFilled = (page: Page) => expect(page.locator('#checkout-house')).toHaveValue('Saved house 9');
const gate = (page: Page) => page.locator('section[aria-labelledby="checkout-sign-in-title"]');
const draft = (page: Page) => page.evaluate((k) => window.sessionStorage.getItem(k), DRAFT);

async function signIn(page: Page, person: Person) {
  await page.locator('#login-identifier').fill(person.phone);
  await page.locator('#login-password').fill(PASSWORD);
  await page.locator('#login-password').press('Enter');
}

for (const { locale, prefix, t } of LOCALES)
  test.describe(`/${locale}`, () => {
    test('a new buyer is asked first, creates an account and is back at the checkout with the cart', async ({
      page,
    }) => {
      await guestCart(page);
      const s = await shop(page, { ...asha, name: null, email: null, hasPassword: false });
      await page.goto(`${prefix}/checkout`);
      await expect(gate(page).getByRole('heading', { name: t.checkout.signInTitle })).toBeVisible();
      await expect(page.locator('main input')).toHaveCount(0);
      // What they are about to order stays in sight.
      await expect(page.getByRole('complementary').last()).toContainText('₹2,600');

      await gate(page).getByRole('link', { name: t.checkout.signUpCta }).click();
      await expect(page).toHaveURL(new RegExp(`${prefix}/login\\?mode=signup&next=`));
      await expect(page.getByRole('heading', { level: 1, name: t.auth.signupPageTitle })).toBeVisible();
      await expect(page.locator('#login-password')).toHaveCount(0);
      await expect(page.locator('#login-phone')).toBeFocused();
      await page.locator('#login-phone').fill(asha.phone);
      await page.locator('#login-phone').press('Enter');
      await expect.poll(() => s.world.sms).toBe(1);
      await page.locator('#login-otp').fill('123456');
      await page.locator('#login-name').fill('Asha Verma');
      await page.locator('#login-email').fill('asha@example.com');
      await page.locator('#login-new-password').fill('Naya-Raipur-7421');
      await page.locator('#login-new-password').press('Enter');
      await page.getByRole('button', { name: t.auth.continue }).click();

      await expect(page).toHaveURL(new RegExp(`${prefix}/checkout$`));
      await expect(name(page)).toBeVisible();
      await expect(gate(page)).toHaveCount(0);
      await expect(page.getByRole('complementary').last()).toContainText(PRODUCT);
    });

    test('a returning buyer signs in with one tap, also from "Create account"', async ({ page }) => {
      await guestCart(page);
      await shop(page, asha);
      await page.goto(`${prefix}/checkout`);
      await gate(page).getByRole('link', { name: t.checkout.signUpCta }).click();
      await page.locator('main').getByRole('button', { name: t.auth.signInButton }).click();
      await expect(page.locator('#login-identifier')).toBeFocused();
      await page.goBack();
      await gate(page).getByRole('link', { name: t.checkout.signInCta }).click();
      await signIn(page, asha);
      await expect(page).toHaveURL(new RegExp(`${prefix}/checkout$`));
      await expect(name(page)).toHaveValue('Asha Verma');
      await expect(page.getByRole('complementary').last()).toContainText(PRODUCT);
    });

    for (const theme of ['light', 'dark'] as const)
      test(`the step fits, is 44 px to press, axe clean and in one language (${theme})`, async ({ page }) => {
        await page.addInitScript((v) => {
          window.localStorage.setItem('mechdost-theme', v);
        }, theme);
        await guestCart(page);
        await shop(page, asha);
        await page.goto(`${prefix}/checkout`);
        await expect(gate(page)).toBeVisible();
        await expect(page.getByRole('complementary').last()).toContainText('₹2,600');
        await page.evaluate(() => document.fonts.ready);
        if (process.env.CHECKOUT_SHOTS)
          await page.screenshot({
            path: `${process.env.CHECKOUT_SHOTS}/gate-${locale}-${theme}-${test.info().project.name}.png`,
          });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
        for (const link of await gate(page).getByRole('link').all())
          expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
        const axe = await new AxeBuilder({ page })
          .include('main')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(axe.violations).toEqual([]);
        if (locale === 'hi') expect(latinOffenders(await gate(page).innerText())).toEqual([]);
      });
  });

/** Signed in, at the form, and half-way through it. */
async function halfFilled(page: Page, prefix: string) {
  await page.goto(`${prefix}/login?next=${encodeURIComponent(`${prefix}/checkout`)}`);
  await signIn(page, asha);
  // The saved default address fills the form first; then they type another one over it.
  await addressFilled(page);
  await name(page).fill('Asha V');
  await page.locator('#checkout-house').fill('C-605');
  await page.locator('#checkout-street').fill('Sarona');
  await page.locator('#checkout-business').check();
  await page.locator('#checkout-gstin').fill(GSTIN);
  await page.locator('#checkout-businessName').fill('Verma Motors');
  await page.locator('#checkout-consent').check();
}

for (const { locale, prefix, t } of LOCALES)
  test(`/${locale}: the sign-in ends while the form is open; signing in again brings back what was typed`, async ({
    page,
  }) => {
    const s = await shop(page, asha);
    await halfFilled(page, prefix);
    s.endSession = true;
    await page.locator('#checkout-pincode').fill('493221');
    const heading = gate(page).getByRole('heading', { name: t.checkout.signInAgainTitle });
    await expect(heading).toBeFocused();
    await expect(gate(page)).toContainText(t.checkout.signInTyped);
    await expect(page.locator('main input')).toHaveCount(0);
    await gate(page).getByRole('link', { name: t.checkout.signInCta }).click();
    await signIn(page, asha);

    await expect(page).toHaveURL(new RegExp(`${prefix}/checkout$`));
    await expect(name(page)).toHaveValue('Asha V');
    await expect(page.locator('#checkout-house')).toHaveValue('C-605');
    await expect(page.locator('#checkout-street')).toHaveValue('Sarona');
    await expect(page.locator('#checkout-pincode')).toHaveValue('493221');
    await expect(page.locator('#checkout-gstin')).toHaveValue(GSTIN);
    await expect(page.locator('#checkout-businessName')).toHaveValue('Verma Motors');
    // The saved address is offered, not poured over what they typed.
    await expect(page.getByLabel(t.accountApi.pickAddress)).toHaveValue('');
    await expect(page.locator('#checkout-house')).toHaveValue('C-605');
    // Consent is given again, never remembered.
    await expect(page.locator('#checkout-consent')).not.toBeChecked();

    await page.locator('#checkout-consent').check();
    await page.locator('#checkout-street').press('Enter');
    await expect(page).toHaveURL(/\/orders\/MD-RPR-2026-ABC123/);
    expect(s.orders.at(-1)?.address.line1).toBe('C-605');
    expect(s.orders.at(-1)?.business).toEqual({ gstin: GSTIN, businessName: 'Verma Motors' });
    expect(await draft(page)).toBeNull();
  });

test('someone else signs in after that: nothing of the first person is on the form or in the browser', async ({
  page,
}) => {
  const s = await shop(page, asha);
  await halfFilled(page, '');
  s.endSession = true;
  await page.locator('#checkout-pincode').fill('493221');
  expect(await draft(page)).toContain('C-605');
  // The way to pay and the consent are never written down.
  expect(await draft(page)).not.toMatch(/consent|payment|"cod"|online/);
  await gate(page).getByRole('link', { name: en.checkout.signInCta }).click();
  s.world.person = imran;
  await signIn(page, imran);
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(name(page)).toHaveValue('Imran Khan');
  await expect(page.locator('#checkout-house')).toHaveValue('Saved house 9');
  await expect(page.locator('main')).not.toContainText('Asha');
  expect(await draft(page)).toBeNull();
});

for (const { locale, prefix, t } of LOCALES)
  test(`/${locale}: the first order offer comes off by itself; a total the API refuses is asked for again`, async ({
    page,
  }) => {
    await guestCart(page);
    const s = await shop(page, asha, { offer: true });
    await page.goto(`${prefix}/login?next=${encodeURIComponent(`${prefix}/checkout`)}`);
    await signIn(page, asha);
    const summary = page.getByRole('complementary').last();
    const line = summary.locator('dt').filter({ hasText: new RegExp(`^${OFFER_TITLE[locale]}$`) });
    await expect(line).toHaveCount(1);
    await expect(page.locator('main')).toContainText('2099');
    await expect(summary).toContainText('−₹100');
    await expect(summary).toContainText('₹2,500');
    if (locale === 'hi') expect(latinOffenders((await summary.innerText()).replace(PRODUCT, ''))).toEqual([]);
    if (process.env.CHECKOUT_SHOTS)
      await summary.screenshot({
        path: `${process.env.CHECKOUT_SHOTS}/checkout-line-${locale}-${test.info().project.name}.png`,
      });
    // The address brings its PIN, and with it the last check of the offer.
    await addressFilled(page);
    await expect.poll(() => s.offerPin).toBe('492004');
    // The offer stops (an admin pauses it, or another order of this person used it) before they press.
    s.offer = false;
    await page.locator('#checkout-consent').check();
    const place = page.getByRole('button', { name: new RegExp(t.checkout.place) });
    await place.click();
    await expect(page.getByText(t.checkout.cod_price_changed)).toBeVisible();
    expect(s.orders).toMatchObject([{ expectedTotalPaise: PRICE - OFFER }]);
    // The browser never names an automatic offer: the server finds it.
    expect(s.orders[0]?.couponCode ?? null).toBeNull();
    await expect(line).toHaveCount(0);
    // And why it went up, by the offer's name.
    await expect(page.getByText(t.coupons.auto_gone.replace('{title}', OFFER_TITLE[locale]))).toBeVisible();
    await expect(summary).toContainText('₹2,600');
    // Now the total on screen is the one the API agrees with: the next press works.
    await place.click();
    await expect(page).toHaveURL(/\/orders\/MD-RPR-2026-ABC123/);
    expect(s.orders.at(-1)).toMatchObject({ expectedTotalPaise: PRICE });
  });

test('a PIN we do not serve takes the offer off without blaming the offer, and a served one brings it back', async ({
  page,
}) => {
  await guestCart(page);
  const s = await shop(page, asha, { offer: true });
  await page.goto('/login?next=%2Fcheckout');
  await signIn(page, asha);
  await addressFilled(page);
  await expect.poll(() => s.offerPin).toBe('492004');
  const line = page.getByRole('complementary').last().locator('dt').filter({ hasText: OFFER_TITLE.en });
  await expect(line).toHaveCount(1);
  await page.locator('#checkout-pincode').fill(FAR_PIN);
  await expect.poll(() => s.offerPin).toBe(FAR_PIN);
  await expect(line).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('does not apply to this order any more');
  await page.locator('#checkout-pincode').fill('493221');
  await expect(line).toHaveCount(1);
  await expect(page.locator('main')).not.toContainText('does not apply to this order any more');
});

test('cash after a closed online payment is an order of its own, with the offer still on it', async ({
  page,
}) => {
  await guestCart(page);
  const s = await shop(page, asha, { offer: true });
  const keys: (string | null)[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/v1/orders'))
      keys.push(r.headers()['idempotency-key'] ?? null);
  });
  await page.goto('/login?next=%2Fcheckout');
  await signIn(page, asha);
  await expect(page.getByRole('complementary').last()).toContainText('₹2,500');
  await addressFilled(page);
  await page.locator('#checkout-consent').check();
  await page.locator('input[name="payment"][value="online"]').check();
  await page.getByRole('button', { name: en.checkout.payNow }).click();
  await expect(page.getByText(en.checkout.online_cancelled)).toBeVisible();

  await page.locator('input[name="payment"][value="cod"]').check();
  await page.getByRole('button', { name: /Place order/ }).click();
  await expect(page).toHaveURL(/\/orders\/MD-RPR-2026-ABC123\?new=1/);
  expect(s.orders.map((o) => [o.paymentMethod, o.expectedTotalPaise])).toEqual([
    ['online', PRICE - OFFER],
    ['cod', PRICE - OFFER],
  ]);
  expect(keys[1]).not.toBe(keys[0]);
  // The unpaid one is closed with it (server rule, `packages/db/test/one-cart-one-order.test.ts`).
  expect([s.payment, s.cash]).toEqual(['expired', true]);

  // The order says what came off, by the offer's name, on the page and on the receipt; the receipt's rows add up.
  const main = page.locator('main');
  await expect(main.getByText(`${OFFER_TITLE.en}: −₹100`)).toBeVisible();
  const row = main.locator('dl > div').filter({ hasText: OFFER_TITLE.en });
  await expect(row).toContainText('−₹100');
  // From now on this browser knows: no first order offer for this account.
  expect((await page.context().cookies()).find((c) => c.name === 'md-ordered')?.value).toBe('1');
});

/** Signed in, at the checkout, consent given; `link` = they allowed analytics and opened this address first. */
async function readyToOrder(page: Page, prefix: string, link?: string): Promise<Shop> {
  await guestCart(page);
  const s = await shop(page, link ? { ...asha, analytics: true } : asha);
  if (link) await page.goto(link);
  await page.goto(`${prefix}/login?next=${encodeURIComponent(`${prefix}/checkout`)}`);
  await signIn(page, asha);
  await addressFilled(page);
  await page.locator('#checkout-consent').check();
  return s;
}
const pay = (page: Page, how: 'cod' | 'online') =>
  page.locator(`input[name="payment"][value="${how}"]`).check();
/** The note above the button: its words, and its one link to the order that is in the way. */
async function sendsTo(page: Page, prefix: string, text: string, link: string, code: string) {
  const note = page.locator('main p[role="alert"]').filter({ hasText: text });
  await expect(note).toBeVisible();
  if (prefix) expect(latinOffenders(await note.innerText())).toEqual([]);
  const results = await new AxeBuilder({ page }).include('main').analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  await note.getByRole('link', { name: link }).click();
  await expect(page).toHaveURL(new RegExp(`${prefix}/orders/${code}$`));
}

for (const { locale, prefix, t } of LOCALES) {
  test(`/${locale}: the online window was closed but the payment is on its way: cash places nothing and leads to that order`, async ({
    page,
  }) => {
    const s = await readyToOrder(page, prefix);
    await pay(page, 'online');
    await page.getByRole('button', { name: t.checkout.payNow }).click();
    await expect(page.getByText(t.checkout.online_cancelled)).toBeVisible();
    s.payment = 'attempted';
    await pay(page, 'cod');
    await page.getByRole('button', { name: new RegExp(t.checkout.place) }).click();
    await sendsTo(page, prefix, t.checkout.online_confirming, t.checkout.onlineOrderLink, ONLINE_CODE);
    expect(s.cash).toBe(false);
  });

  test(`/${locale}: the answer to a cash order got lost: paying online opens no payment window and leads to that order`, async ({
    page,
  }) => {
    const s = await readyToOrder(page, prefix);
    let windows = 0;
    page.on('request', (r) => {
      if (r.url().includes('checkout.razorpay.com')) windows += 1;
    });
    s.loseAnswer = true;
    await page.getByRole('button', { name: new RegExp(t.checkout.place) }).click();
    await expect(page.getByText(t.checkout.cod_unavailable)).toBeVisible();
    await pay(page, 'online');
    await page.getByRole('button', { name: t.checkout.payNow }).click();
    await sendsTo(page, prefix, t.checkout.online_order_exists, t.checkout.onlineOrderLink, CASH_CODE);
    expect(windows).toBe(0);
    expect(s.payment).toBeNull();
  });
}

/** The form half filled in this tab, and a second tab of the same browser. */
async function twoTabs(page: Page, context: BrowserContext) {
  await shop(page, asha);
  await halfFilled(page, '');
  await page.locator('#checkout-street').blur();
  await expect.poll(() => draft(page)).toContain('C-605');
  const other = await context.newPage();
  return { other, s: await shop(other, asha) };
}

for (const { locale, prefix, t } of LOCALES)
  test(`/${locale}: online again after a reload closes the first order; paying in a window whose order was closed is a refund`, async ({
    page,
  }) => {
    const s = await readyToOrder(page, prefix);
    const keys: (string | null)[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/v1/orders'))
        keys.push(r.headers()['idempotency-key'] ?? null);
    });
    await pay(page, 'online');
    await page.getByRole('button', { name: t.checkout.payNow }).click();
    await expect(page.getByText(t.checkout.online_cancelled)).toBeVisible();

    await page.reload();
    await addressFilled(page);
    await page.evaluate(() => Object.assign(window, { holdPayment: true }));
    await page.locator('#checkout-consent').check();
    await pay(page, 'online');
    await page.getByRole('button', { name: t.checkout.payNow }).click();
    await page.waitForFunction(() => 'payNow' in window);
    // The page forgot its request key, so this is a new order: the server closed the first one for it.
    expect(new Set(keys).size).toBe(2);
    expect([s.closed, s.payment, s.cash]).toEqual([1, 'created', false]);

    // The same cart is ordered in another tab while this window is open, then the customer pays here.
    s.payment = 'expired';
    await page.evaluate(() => {
      (window as unknown as { payNow: () => void }).payNow();
    });
    await sendsTo(page, prefix, t.checkout.online_needs_refund, t.checkout.onlineOrderLink, ONLINE_AGAIN);
  });

test('two tabs: the other one notices the ended session first, this one keeps the form and asks to sign in again', async ({
  page,
  context,
}) => {
  const { other, s } = await twoTabs(page, context);
  s.endSession = true;
  await other.goto('/checkout');
  await expect(gate(other)).toBeVisible();
  await expect(gate(page)).toContainText(en.checkout.signInAgainTitle);
  await expect(gate(page)).toContainText(en.checkout.signInTyped);
  expect(await draft(page)).toContain('C-605');
  // Closed first: while it is open, that tab ends the new sign-in again at once (found 2026-12-24, open in
  // docs/progress.md).
  await other.close();
  await gate(page).getByRole('link', { name: en.checkout.signInCta }).click();
  await signIn(page, asha);
  await expect(page.locator('#checkout-house')).toHaveValue('C-605');
});

test('two tabs: a sign-out by hand in the other one deletes the form here', async ({ page, context }) => {
  const { other } = await twoTabs(page, context);
  await other.goto('/checkout');
  await other.getByRole('button', { name: /^Account menu/ }).click();
  await other.getByRole('menuitem', { name: en.auth.signOut }).click();
  await expect.poll(() => draft(page)).toBeNull();
  await expect(page.locator('#checkout-house')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(en.checkout.signInTyped);
});

/** Orders per link (2026-12-24): what the browser tells the events endpoint about an order, and when. */
test('paid online: one order event with the code and the link the buyer first came through, none before the money', async ({
  page,
}) => {
  // Two waits longer than the transport's five seconds, on top of a sign-in and two payment windows.
  test.setTimeout(150_000);
  const orders: Record<string, unknown>[] = [];
  // Every tab of this browser, not only this one.
  page.context().on('request', (r) => {
    if (r.method() !== 'POST' || !r.url().endsWith('/v1/events')) return;
    const { events } = r.postDataJSON() as { events: { event: string; props: Record<string, unknown> }[] };
    orders.push(...events.filter((e) => e.event === 'purchase_submitted').map((e) => e.props));
  });
  await readyToOrder(page, '', '/raipur?utm_source=poster&utm_medium=qr&utm_campaign=mechanic');
  await pay(page, 'online');
  await page.getByRole('button', { name: en.checkout.payNow }).click();
  await expect(page.getByText(en.checkout.online_cancelled)).toBeVisible();
  // Longer than the transport waits: a closed window is no order.
  await page.waitForTimeout(6_000);
  expect(orders).toEqual([]);

  await page.evaluate(() => Object.assign(window, { holdPayment: true }));
  await page.getByRole('button', { name: en.checkout.payNow }).click();
  await page.waitForFunction(() => 'payNow' in window);
  await page.evaluate(() => {
    (window as unknown as { payNow: () => void }).payNow();
  });
  await expect(page.getByRole('heading', { name: en.checkout.paidTitle })).toBeVisible();
  await expect.poll(() => orders.length, { timeout: 10_000 }).toBe(1);
  expect(orders[0]).toEqual({
    code: ONLINE_AGAIN,
    valuePaise: PRICE,
    demo: false,
    businessPurchase: false,
    offer: null,
    ftSource: 'poster',
    ftMedium: 'qr',
    ftCampaign: 'mechanic',
  });

  // A reload, the back button and a second tab tell it no second time.
  await page.reload();
  await page.goBack();
  const other = await page.context().newPage();
  await shop(other, { ...asha, analytics: true });
  await other.goto('/checkout');
  // Signed in there too, and the order emptied the cart both tabs share.
  await expect(other.getByRole('button', { name: /^Account menu/ })).toBeVisible();
  await expect(other.getByRole('heading', { name: en.cart.empty, exact: true })).toBeVisible();
  await page.waitForTimeout(6_000);
  expect(orders).toHaveLength(1);
});
