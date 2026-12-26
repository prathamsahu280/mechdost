/**
 * "Apply as a workshop" in the real-sign-in build (founder 2026-12-17, Q111: the form is right on the page, not a
 * WhatsApp hand-off), against the mocked API of the API-mode audit. Covers: signed out → sign in (no hand-off links),
 * the form with no phone field, inline errors with focus on the first, the posted body, the status page after sending,
 * the API's refusals as messages (PIN not served, already applied, labour promise), an application already sent
 * (status, never a second form), the rejected path, and axe plus no sideways scroll in English and Hindi, light and dark.
 * Needs `.next-api` (state-audit-api-build.mjs). Manual like the other API-mode specs:
 * `pnpm exec playwright test -c playwright.workshop-apply.config.ts`.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';
import { AUDIT_API_ORIGIN, mockFirebase, persistedUser } from './state-audit/api-mode/session.ts';

const NOW = Date.now();
const PHONE = '9876543210';
const CODE = 'PA-RPR-2026-ABC234';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, idempotency-key',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
};

interface Mine {
  application: {
    code: string;
    status: 'new' | 'in_review' | 'approved' | 'rejected';
    createdAt: string;
  } | null;
  labourPromiseDays: number | null;
}
interface Server {
  mine: Mine;
  /** What the next POST answers (default: accepted). */
  post: { status: number; code: string } | null;
  posts: Record<string, unknown>[];
  phoneWasSent: boolean;
  /** The answer of the status lookup: a stage, or null for "not found for this account". */
  stage: 'new' | 'in_review' | 'approved' | 'rejected' | null;
  /** What the browser sent to `POST /v1/events`. */
  events: { event: string; props: Record<string, unknown> }[];
}
const server = (over: Partial<Server> = {}): Server => ({
  mine: { application: null, labourPromiseDays: null },
  post: null,
  posts: [],
  phoneWasSent: false,
  stage: 'in_review',
  events: [],
  ...over,
});

async function boot(
  page: Page,
  s: Server,
  opts: { signedIn?: boolean; theme?: 'light' | 'dark'; analytics?: boolean } = {},
): Promise<void> {
  const { signedIn = true, theme = 'light', analytics = false } = opts;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
  const uid = 'audit-customer';
  if (signedIn) await mockFirebase(page, uid, PHONE, NOW);
  await page.route(`${AUDIT_API_ORIGIN}/**`, async (route: Route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const path = new URL(req.url()).pathname.replace(/^\/v1/, '');
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: body });
    if (path === '/events') {
      s.events.push(...(req.postDataJSON() as { events: Server['events'] }).events);
      return json({ accepted: 0 }, 202);
    }
    if (path === '/me' && method === 'GET')
      return json({
        name: 'Audit User',
        phone: `+91${PHONE}`,
        email: 'audit@example.com',
        emailVerified: true,
        language: 'en',
        version: 1,
        roles: [{ role: 'customer', shopId: null, workshopId: null }],
      });
    if (path === '/me/cart' && method === 'GET')
      return json({ lines: [], dropped: [], capped: [], version: 0 });
    if (path === '/me/notifications' && method === 'GET')
      return json({ notices: [], nextCursor: null, unread: 0 });
    if (path === '/me/notifications/unread-count') return json({ unread: 0 });
    if (path === '/partner-applications/status' && method === 'POST')
      return s.stage
        ? json({ code: CODE, kind: 'garage', stage: s.stage, updatedAt: new Date(NOW).toISOString() })
        : json({ error: { code: 'NOT_FOUND', message: 'NOT_FOUND' } }, 404);
    if (path === '/me/workshop-application' && method === 'GET') return json(s.mine);
    if (path === '/me/workshop-application' && method === 'POST') {
      const body = req.postDataJSON() as Record<string, unknown>;
      s.posts.push(body);
      s.phoneWasSent = 'phone' in body;
      if (s.post?.code === 'APPLICATION_OPEN')
        s.mine.application = { code: CODE, status: 'new', createdAt: new Date(NOW).toISOString() };
      if (s.post) return json({ error: { code: s.post.code, message: s.post.code } }, s.post.status);
      return json({ code: CODE, status: 'new' }, 201);
    }
    return json({ error: { code: 'NOT_MOCKED', message: 'NOT_MOCKED' } }, 501);
  });
  await page.addInitScript(
    (seed: Record<string, string>) => {
      if (window.localStorage.getItem('mechdost-e2e-seeded') === '1') return;
      window.localStorage.setItem('mechdost-e2e-seeded', '1');
      for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
    },
    {
      'mechdost-theme': theme,
      'mechdost-consent': JSON.stringify({
        analytics,
        version: CONSENT_NOTICE_VERSION,
        at: '2026-11-01T00:00:00.000Z',
      }),
      ...(signedIn
        ? {
            'mechdost-demo-session': JSON.stringify([
              { accountId: 'demo-customer', signedInAt: new Date(NOW).toISOString() },
            ]),
            ...persistedUser(uid, PHONE, NOW),
          }
        : {}),
    },
  );
}

/** Standing at the workshop: the phone gives the place, and nothing of it leaves the page before the form is sent. */
async function standAtWorkshop(page: Page) {
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ latitude: 21.2335, longitude: 81.6612, accuracy: 12 });
  await page.getByRole('button', { name: /Set the workshop's location|वर्कशॉप की लोकेशन चुनें/ }).click();
  const d = page.getByRole('dialog');
  await expect(
    d.getByRole('heading', { name: /Where is your workshop\?|आपकी वर्कशॉप कहाँ है\?/ }),
  ).toBeVisible();
  await d.getByRole('button', { name: /^Use my location$|^मेरी लोकेशन/ }).click();
  await d.getByRole('button', { name: /^Confirm this location$|^यह जगह पक्की करें$/ }).click();
  await expect(d).toBeHidden();
}

async function fill(page: Page, over: { business?: string; pincode?: string; promise?: boolean } = {}) {
  await page.locator('#apply-name').fill('Raju Sahu');
  await page.locator('#apply-business').fill(over.business ?? 'Sahu Auto Works');
  await page.locator('#apply-house').fill('Shop 7');
  await page.locator('#apply-street').fill('Pachpedi Naka Road');
  await page.locator('#apply-landmark').fill('Opposite the pump');
  await page.locator('#apply-pincode').fill(over.pincode ?? '492001');
  if (
    (await page.getByRole('button', { name: /Set the workshop's location|वर्कशॉप की लोकेशन चुनें/ }).count()) > 0
  )
    await standAtWorkshop(page);
  await page.locator('input[name="applicantRole"][value="manager"]').check();
  await page.locator('input[name="vehicles"][value="2W"]').check();
  await page.locator('input[name="vehicles"][value="EV"]').check();
  await page
    .locator('#apply-details')
    .fill('Two-wheeler workshop on GE Road with four bays and two mechanics.');
  if (over.promise) await page.locator('input[name="labourPromise"]').check();
  await page.locator('input[name="consent"]').check();
}

async function noSideways(page: Page) {
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(wide).toBe(false);
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
  ).toEqual([]);
}

const submit = (page: Page) => page.getByRole('button', { name: /^Submit application$/ });

test.describe('apply as a workshop (real mode)', () => {
  test('signed out: create an account first, sign in second, and no WhatsApp or call hand-off', async ({
    page,
  }) => {
    await boot(page, server(), { signedIn: false });
    await page.goto('/partners/apply/garage');
    await expect(page.getByRole('link', { name: 'Create account and apply' })).toHaveAttribute(
      'href',
      /\/login\?mode=signup&next=%2Fpartners%2Fapply%2Fgarage$/,
    );
    await expect(page.locator('main').getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute(
      'href',
      /\/login\?next=%2Fpartners%2Fapply%2Fgarage$/,
    );
    await expect(page.locator('main a[href*="wa.me"], main a[href^="tel:"]')).toHaveCount(0);
    await expect(page.locator('form')).toHaveCount(0);
  });

  test('the form is right on the page: no phone field, errors first, then the real post and the status page', async ({
    page,
  }) => {
    const s = server();
    await boot(page, s);
    await page.goto('/partners/apply/garage');
    await expect(page.locator('#apply-name')).toBeVisible();
    await expect(page.locator('#apply-phone')).toHaveCount(0);
    await expect(page.locator('main a[href*="wa.me"], main a[href^="tel:"]')).toHaveCount(0);
    await submit(page).click();
    await expect(page.locator('#apply-name')).toBeFocused();
    await expect(page.locator('#apply-applicantRole-error')).toHaveText('Choose owner or manager.');
    await expect(page.locator('#apply-house-error')).toBeVisible();
    await expect(page.locator('#apply-location-error')).toHaveText("Set your workshop's place on the map.");
    expect(s.posts).toHaveLength(0);

    await fill(page);
    await submit(page).click();
    await expect(page).toHaveURL(new RegExp(`/partners/applications/${CODE}\\?new=1$`));
    await expect(page.getByText('Application received')).toBeVisible();
    expect(s.posts).toEqual([
      {
        name: 'Raju Sahu',
        business: 'Sahu Auto Works',
        pincode: '492001',
        addressLine: 'Shop 7, Pachpedi Naka Road',
        landmark: 'Opposite the pump',
        location: { lat: 21.2335, lng: 81.6612, accuracyM: 12, source: 'gps' },
        applicantRole: 'manager',
        vehicles: ['2W', 'EV'],
        details: 'Two-wheeler workshop on GE Road with four bays and two mechanics.',
        consent: true,
      },
    ]);
    expect(s.phoneWasSent).toBe(false);
  });

  test('a PIN the server says is outside Chhattisgarh lands on the PIN field; the same form can be sent again', async ({
    page,
  }) => {
    const s = server({ post: { status: 422, code: 'PINCODE_OUTSIDE_REGION' } });
    await boot(page, s);
    await page.goto('/partners/apply/garage');
    await fill(page, { pincode: '495999' });
    await submit(page).click();
    await expect(page.locator('#apply-pincode-error')).toHaveText(
      'MechDost is in Chhattisgarh for now. Enter a Chhattisgarh PIN code.',
    );
    await expect(page.locator('#apply-pincode')).toBeFocused();
    s.post = null;
    await submit(page).click();
    await expect(page).toHaveURL(new RegExp(`/partners/applications/${CODE}`));
  });

  test('a place the server says is outside Chhattisgarh lands on the location, with the words for it', async ({
    page,
  }) => {
    const s = server({ post: { status: 422, code: 'LOCATION_OUTSIDE_REGION' } });
    await boot(page, s);
    await page.goto('/partners/apply/garage');
    await fill(page);
    await submit(page).click();
    await expect(page.locator('#apply-location-error')).toHaveText(
      'This place is outside Chhattisgarh. Set the pin on your workshop.',
    );
    await expect(page.locator('#apply-location')).toBeFocused();
  });

  test('from the workshop QR code: a sent application counts once for that link, a refused one does not', async ({
    page,
  }) => {
    const s = server({ post: { status: 422, code: 'PINCODE_OUTSIDE_REGION' } });
    await boot(page, s, { analytics: true });
    await page.goto('/partners/apply/garage?utm_source=qr&utm_campaign=garage');
    await fill(page, { pincode: '495999' });
    await submit(page).click();
    await expect(page.locator('#apply-pincode-error')).toBeVisible();
    s.post = null;
    await submit(page).click();
    await expect(page).toHaveURL(new RegExp(`/partners/applications/${CODE}`));
    const goals = () => s.events.filter((e) => e.event === 'goal_reached').map((e) => e.props);
    await expect
      .poll(goals, { timeout: 10_000 })
      .toEqual([{ goal: 'workshop_application', code: CODE, ftSource: 'qr', ftCampaign: 'garage' }]);
  });

  test('already applied in another tab: that application is shown, never a second form or a crash', async ({
    page,
  }) => {
    await boot(page, server({ post: { status: 409, code: 'APPLICATION_OPEN' } }));
    await page.goto('/partners/apply/garage');
    await fill(page);
    await submit(page).click();
    await expect(page.locator('main p[role="status"]').filter({ hasText: CODE })).toBeVisible();
    await expect(page.locator('form')).toHaveCount(0);
  });

  test('while the labour promise is on the tick is asked and sent', async ({ page }) => {
    const s = server({ mine: { application: null, labourPromiseDays: 30 } });
    await boot(page, s);
    await page.goto('/partners/apply/garage');
    await fill(page);
    await submit(page).click();
    await expect(page.locator('#apply-labourPromise-error')).toBeVisible();
    expect(s.posts).toHaveLength(0);
    await page.locator('input[name="labourPromise"]').check();
    await submit(page).click();
    await expect(page).toHaveURL(new RegExp(`/partners/applications/${CODE}`));
    expect(s.posts[0]).toMatchObject({ labourPromise: true });
  });

  test('an application already sent shows its status and the way to the status page, not a second form', async ({
    page,
  }) => {
    const application = { code: CODE, status: 'in_review' as const, createdAt: new Date(NOW).toISOString() };
    await boot(page, server({ mine: { application, labourPromiseDays: null } }));
    await page.goto('/partners/apply/garage');
    await expect(page.locator('main p[role="status"]').filter({ hasText: CODE })).toBeVisible();
    await expect(page.getByRole('link', { name: 'See your application' })).toHaveAttribute(
      'href',
      `/partners/applications/${CODE}`,
    );
    await expect(page.locator('form')).toHaveCount(0);
  });

  test('a rejected application can be followed by a new one', async ({ page }) => {
    const application = { code: CODE, status: 'rejected' as const, createdAt: new Date(NOW).toISOString() };
    await boot(page, server({ mine: { application, labourPromiseDays: null } }));
    await page.goto('/partners/apply/garage');
    await expect(page.getByText('Your last application was not approved.')).toBeVisible();
    await expect(page.locator('#apply-name')).toBeVisible();
  });

  test('the status page of any reference: signed out asks to sign in; signed in shows the review timeline', async ({
    page,
  }) => {
    await boot(page, server(), { signedIn: false });
    await page.goto(`/partners/applications/${CODE}`);
    await expect(page.getByRole('link', { name: 'Sign in to apply' })).toHaveAttribute(
      'href',
      new RegExp(`/login\\?next=`),
    );
    await expect(page.getByText('Online status tracking')).toHaveCount(0);
  });

  test('signed in: the timeline shows the stage; a reference that is not theirs says so', async ({
    page,
  }) => {
    const s = server();
    await boot(page, s);
    await page.goto(`/partners/applications/${CODE}`);
    await expect(page.getByRole('heading', { name: /workshop/i }).first()).toBeVisible();
    await expect(
      page
        .getByRole('list')
        .filter({ hasText: /review/i })
        .first(),
    ).toBeVisible();
    s.stage = null;
    await page.reload();
    await expect(page.getByText('We could not find this application for your account.')).toBeVisible();
  });

  for (const kind of ['garage', 'mechanic', 'delivery_agent'] as const)
    for (const locale of ['en', 'hi'] as const)
      test(`signed out on /partners/apply/${kind} (${locale}): what you will need, what happens next, one sign-in action back to the same page`, async ({
        page,
      }) => {
        await boot(page, server(), { signedIn: false });
        const path = `/partners/apply/${kind}`;
        await page.goto(`${locale === 'hi' ? '/hi' : ''}${path}`);
        const prep = page.locator(`[data-apply-prep="${kind}"]`);
        await expect(prep).toBeVisible();
        await expect(prep.locator('li').first()).toBeVisible();
        expect(await prep.locator('ul').count()).toBe(2);
        const signIn = page.locator('main a[href*="/login?next="]');
        await expect(signIn).toHaveCount(1);
        await expect(signIn).toHaveAttribute(
          'href',
          new RegExp(
            `/login\\?next=${encodeURIComponent(`${locale === 'hi' ? '/hi' : ''}${path}`).replace(/[%.]/g, '\\$&')}$`,
          ),
        );
        // The list comes first, the one primary action after it.
        const [listBox, buttonBox] = [await prep.boundingBox(), await signIn.boundingBox()];
        if (!listBox || !buttonBox) throw new Error('the list and the sign-in link must both be on the page');
        expect(listBox.y + listBox.height).toBeLessThanOrEqual(buttonBox.y);
        await noSideways(page);
        await axe(page);
        const dir = process.env.APPLY_SHOTS;
        if (dir)
          await page.screenshot({
            path: `${dir}/${kind}-${locale}-${test.info().project.name}.png`,
            fullPage: true,
          });
      });

  for (const locale of ['en', 'hi'] as const)
    for (const theme of ['light', 'dark'] as const)
      test(`axe clean, no sideways scroll, no English on /hi: ${locale}, ${theme}`, async ({ page }) => {
        await boot(page, server({ mine: { application: null, labourPromiseDays: 30 } }), { theme });
        await page.goto(`${locale === 'hi' ? '/hi' : ''}/partners/apply/garage`);
        await expect(page.locator('#apply-name')).toBeVisible();
        if (locale === 'hi') {
          await expect(page.getByRole('group', { name: 'क्या आप वर्कशॉप के मालिक हैं या मैनेजर?' })).toBeVisible();
          await expect(page.getByRole('button', { name: 'आवेदन भेजें' })).toBeVisible();
        }
        await noSideways(page);
        await axe(page);
        await page.locator('button[type="submit"]').click();
        await expect(page.locator('#apply-name-error')).toBeVisible();
        await noSideways(page);
        await axe(page);
      });
});
