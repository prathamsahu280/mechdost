/**
 * The calls every signed-in page makes on its own, whatever the row is about: the bell's notices (polled on every
 * page), the cart and wishlist refreshes (`?since=<version>` answers "unchanged"), and the lists and details a
 * screen reads after sign-in (service requests, quotes, a workshop's page, the home-visit settings, the photo queue
 * card). They answer with the quiet, empty case; a row that wants something else lists its own mock first
 * (`mocksFor` order wins). Every body carries its shared schema (hard rule 4).
 */
import { QuietQueueDto } from '@mechdost/shared/admin-analytics-api';
import { CartDto, CartUnchangedDto } from '@mechdost/shared/cart-api';
import { FirstOrderDto } from '@mechdost/shared/checkout-api';
import { PublicOffersDto } from '@mechdost/shared/coupon-api';
import { NoticeCountDto, NoticePageDto } from '@mechdost/shared/notice-api';
import { CurrentAgreement, InvitePage, PriceRequestPage } from '@mechdost/shared/partner-api';
import { AdminProductPhotosDto, PhotoQueueDto } from '@mechdost/shared/product-photos';
import { ReviewTargetsDto } from '@mechdost/shared/reviews-api';
import { QuotePageDto } from '@mechdost/shared/quote-api';
import { ServiceTypesDto } from '@mechdost/shared/service-types';
import { seedPublicServiceTypes } from '@mechdost/shared/service-types-seed';
import {
  AdminWorkshopListDto,
  HomeSettingsListDto,
  PublicWorkshopDto,
  ServiceRequestPageDto,
} from '@mechdost/shared/service-api';
import { WishlistDto, WishlistUnchangedDto } from '@mechdost/shared/wishlist-api';
import { buildCases, type AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';
import { workshop } from './home-fixtures.ts';
import { mocksFor } from './fixtures.ts';
import { launchOffer } from './server-mock.ts';
import { roadsideQuietMocks } from './roadside-fixtures.ts';
import { navQuietMocks } from './nav-fixtures.ts';
import { lateQuietMocks } from './late-fixtures.ts';
import { adminTabMocks } from './tab-fixtures.ts';
import { vehicleQuietMocks } from './vehicle-fixtures.ts';

type Dto<S extends { parse(value: unknown): unknown }> = ReturnType<S['parse']>;

/** A body that is either the full answer or the "nothing changed" one, whichever the shared schema accepts. */
const either = (...schemas: { parse(value: unknown): unknown }[]) => ({
  parse(value: unknown): unknown {
    let last: unknown;
    for (const s of schemas) {
      try {
        return s.parse(value);
      } catch (e) {
        last = e;
      }
    }
    throw last;
  },
});

export function baselineMocks(c: AuditCase): Mock[] {
  return [
    {
      // A stored page older than two minutes asks once more whether its offer still runs (`lib/first-order-runtime.ts`): in a
      // long suite the phone project meets such a copy of the home page.
      method: 'GET',
      path: /^\/offers$/,
      schema: PublicOffersDto,
      reply: (): Reply => ({ body: { offers: [launchOffer(c.locale)] } }),
    },
    {
      method: 'GET',
      path: /^\/me\/notifications$/,
      schema: NoticePageDto,
      reply: (): Reply => ({
        body: { notices: [], nextCursor: null, unread: 0 } satisfies Dto<typeof NoticePageDto>,
      }),
    },
    {
      method: 'GET',
      path: /^\/me\/notifications\/unread-count$/,
      schema: NoticeCountDto,
      reply: (): Reply => ({ body: { unread: 0 } satisfies Dto<typeof NoticeCountDto> }),
    },
    {
      method: 'GET',
      path: /^\/me\/cart$/,
      schema: either(CartDto, CartUnchangedDto),
      reply: (ctx): Reply => ({
        body: ctx.query.has('since')
          ? ({ unchanged: true, version: 0 } satisfies Dto<typeof CartUnchangedDto>)
          : ({ lines: [], dropped: [], capped: [], version: 0 } satisfies Dto<typeof CartDto>),
      }),
    },
    // Asked once per tab on the home page and in the cart while a first order offer runs (2026-12-25): it is their first.
    {
      method: 'GET',
      path: /^\/me\/first-order$/,
      schema: FirstOrderDto,
      reply: (): Reply => ({ body: { open: true } satisfies Dto<typeof FirstOrderDto> }),
    },
    {
      method: 'GET',
      path: /^\/me\/wishlist$/,
      schema: either(WishlistDto, WishlistUnchangedDto),
      reply: (ctx): Reply => ({
        body: ctx.query.has('since')
          ? ({ unchanged: true, version: 0 } satisfies Dto<typeof WishlistUnchangedDto>)
          : ({ items: [], max: 100, version: 0 } satisfies Dto<typeof WishlistDto>),
      }),
    },
    {
      method: 'GET',
      path: /^\/workshop\/home-settings$/,
      schema: HomeSettingsListDto,
      reply: (): Reply => ({ body: { workshops: [] } satisfies Dto<typeof HomeSettingsListDto> }),
    },
    {
      method: 'GET',
      path: /^\/service-requests$/,
      schema: ServiceRequestPageDto,
      reply: (): Reply => ({
        body: { items: [], nextCursor: null } satisfies Dto<typeof ServiceRequestPageDto>,
      }),
    },
    {
      method: 'GET',
      path: /^\/quotes$/,
      schema: QuotePageDto,
      reply: (): Reply => ({ body: { items: [], nextCursor: null } satisfies Dto<typeof QuotePageDto> }),
    },
    {
      method: 'GET',
      path: /^\/workshops\/[^/]+$/,
      schema: PublicWorkshopDto,
      reply: (ctx): Reply => {
        const slug = ctx.path.split('/').pop() ?? 'home-garage-1';
        const n = Number(/(\d+)$/.exec(slug)?.[1] ?? '1');
        return { body: { ...workshop(n, c), slug } satisfies Dto<typeof PublicWorkshopDto> };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/catalogue\/photo-queue$/,
      schema: PhotoQueueDto,
      reply: (): Reply => ({ body: { items: [] } satisfies Dto<typeof PhotoQueueDto> }),
    },
    // Second round (batch 2c, 2026-11-16): the cards a portal or order page loads next to its own screen. Quiet
    // answers (nothing pending, nothing to review, no photos); a row that is about them lists its own mock first.
    {
      method: 'GET',
      path: /^\/admin\/partner-invites$/,
      schema: InvitePage,
      reply: (): Reply => ({ body: { items: [], nextCursor: null } satisfies Dto<typeof InvitePage> }),
    },
    {
      method: 'GET',
      path: /^\/admin\/price-requests$/,
      schema: PriceRequestPage,
      reply: (): Reply => ({ body: { items: [], nextCursor: null } satisfies Dto<typeof PriceRequestPage> }),
    },
    {
      method: 'GET',
      path: /^\/admin\/agreements\/current$/,
      schema: CurrentAgreement,
      reply: (): Reply => ({ body: { agreement: null } satisfies Dto<typeof CurrentAgreement> }),
    },
    {
      method: 'GET',
      path: /^\/admin\/workshops$/,
      schema: AdminWorkshopListDto,
      reply: (): Reply => ({ body: { workshops: [] } satisfies Dto<typeof AdminWorkshopListDto> }),
    },
    {
      method: 'GET',
      path: /^\/my-reviews\/eligible$/,
      schema: ReviewTargetsDto,
      reply: (): Reply => ({ body: { targets: [] } satisfies Dto<typeof ReviewTargetsDto> }),
    },
    {
      method: 'GET',
      path: /^\/(?:shop|admin\/catalogue)\/products\/[^/]+\/photos$/,
      schema: AdminProductPhotosDto,
      reply: (): Reply => ({
        body: { photos: [], max: 8, shopUploadsEnabled: true } satisfies Dto<typeof AdminProductPhotosDto>,
      }),
    },
    // Roadside assistance (spec 22, 2026-11-24): the workshop portal's panel and the admin queue load with their page.
    ...roadsideQuietMocks(),
    // The screens added 2026-11-24 → 29 (COD, delivery jobs, Ustaad notice, devices, shop strip …): quiet answers.
    ...lateQuietMocks(),
    // The admin shell's own loads (2026-12-13 audit: unmocked calls failed ~100 admin rows with a P0): the city picker,
    // the partner lists, payouts, the search-destinations setting, the staff WhatsApp switch. Calm answers; the
    // analytics audience and ops health answer 403, which both panels treat as "leave it out".
    ...adminShellQuietMocks(),
    // Tabs of the admin that got an address on 2026-12-25.
    ...adminTabMocks(),
    // Vehicle picker lists, saved vehicles and the admin Vehicles panel (founder 2026-12-01): calm answers.
    ...vehicleQuietMocks(c),
  ];
}

/**
 * The mocks of the sections a navigation row walks to (batch 3c-3, 2026-11-16): each section row's own set, taken
 * from the first case of the row (the calm default state), so there is one source per screen. Admin bar rows get
 * the admin screens first, account bar rows the other signed-in screens first; the rest follow.
 */
/** Rows that open every admin section (or a role's sections): each screen is answered from its section row's mocks. */
const SECTION_PAGE_ROWS = new Set(['API-ADM-SCROLL', 'API-ADM-HEADER', 'API-ADM-ROLES', 'API-ADM-TABS']);
let sectionCases: AuditCase[] | null = null;
function navSectionMocks(c: AuditCase): Mock[] {
  const scroll = SECTION_PAGE_ROWS.has(c.code);
  if (!c.code.startsWith('API-NAV-') && !scroll) return [];
  sectionCases ??= (() => {
    const seen = new Set<string>();
    return buildCases().filter((x) => {
      if (!x.realApi || x.code.startsWith('API-NAV-') || SECTION_PAGE_ROWS.has(x.code) || seen.has(x.code))
        return false;
      seen.add(x.code);
      return true;
    });
  })();
  const admin = c.code === 'API-NAV-ADMIN' || scroll;
  const first = sectionCases.filter((x) => x.code.startsWith('API-ADM-') === admin);
  const rest = sectionCases.filter((x) => x.code.startsWith('API-ADM-') !== admin);
  // Each section's mock data speaks the audited case's language (the Hindi gate reads it on /hi).
  return [...first, ...rest].flatMap((x) => mocksFor({ ...x, locale: c.locale })).concat(navQuietMocks());
}

/** Everything the mocked API answers for one case: its row's mocks first, then the baseline (first match wins). */
export function auditMocksFor(c: AuditCase): Mock[] {
  return [...mocksFor(c), ...navSectionMocks(c), ...baselineMocks(c)];
}

/** What the admin shell and the partner pages load next to their own screen (answered quietly: nothing to show). */
export function adminShellQuietMocks(): Mock[] {
  const empty = (path: RegExp, body: unknown): Mock => ({
    method: 'GET',
    path,
    reply: (): Reply => ({ body }),
  });
  const forbidden = (path: RegExp): Mock => ({
    method: 'GET',
    path,
    reply: (): Reply => ({ status: 403, code: 'FORBIDDEN' }),
  });
  return [
    empty(/^\/admin\/scope\/cities$/, {
      cities: [{ code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' }],
      all: true,
    }),
    empty(/^\/admin\/me\/whatsapp-alerts$/, { enabled: true, hasVerifiedPhone: true }),
    empty(/^\/admin\/mechanics$/, { mechanics: [] }),
    empty(/^\/admin\/mechanics\/roadside$/, { profiles: {} }),
    empty(/^\/admin\/workshop-changes$/, { changes: [] }),
    empty(/^\/admin\/payouts\/entries$/, { entries: [], nextCursor: null, totalPaise: 0 }),
    empty(/^\/admin\/site\/search-destinations$/, { value: null, version: null }),
    // The shell's side tree counts and Home feed: no counts (a queue the person may not read is null).
    empty(/^\/admin\/overview$/, {
      ordersNeedRouting: null,
      ordersAwaitingShop: null,
      ordersInProgress: null,
      servicesNeedRouting: null,
      ticketsOpen: null,
      reviewsPending: null,
      applicationsPending: null,
      priceRequestsPending: null,
      refundsWaiting: null,
      refundsNeedChecking: null,
      roadsideNeedDispatch: null,
      codRequestsPending: null,
      quotesWaiting: null,
      workshopChangesPending: null,
      workshopsToFinish: null,
      verificationsPending: null,
      networkReportsOpen: null,
      recordFlagsOpen: null,
      signupsUnfinished: null,
      ordersToday: null,
      gmvTodayPaise: null,
      homeToday: true,
      analyticsGlance: true,
    }),
    empty(/^\/admin\/overview\/feed$/, {
      orders: null,
      tickets: null,
      applications: null,
      roadside: null,
      refunds: null,
      workshopChanges: null,
      workshopsToFinish: null,
    }),
    // "Add workshop" on Partners offers the services by name; the browser asks for them itself.
    {
      method: 'GET',
      path: /^\/service-types$/,
      schema: ServiceTypesDto,
      reply: (): Reply => ({ body: { services: seedPublicServiceTypes('en'), buttonShine: true } }),
    },
    // What an empty queue says about itself, and the newest accounts (2026-12-25): the live picture of that day.
    {
      method: 'GET',
      path: /^\/admin\/overview\/quiet$/,
      schema: QuietQueueDto,
      reply: ({ query }): Reply => ({
        body: { queue: query.get('queue'), lastAt: null, lastTab: null, newAccounts: 19 },
      }),
    },
    empty(/^\/admin\/customers$/, { items: [], nextCursor: null }),
    forbidden(/^\/admin\/analytics\/audience$/),
    forbidden(/^\/admin\/ops-health$/),
  ];
}
