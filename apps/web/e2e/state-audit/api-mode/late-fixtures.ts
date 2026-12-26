/**
 * Mocks for the screens added after the last green API-mode audit (2026-11-24 → 2026-11-29): the devices card, the
 * calls every admin, shop, workshop and account page now makes on its own (COD requests, delivery jobs, the Ustaad
 * notice and settings, PIN areas, the shop strip, savings, COD, recently viewed), and the job list of the workshop
 * rows. UI state audit 2026-11-29: each was an "unmocked API call" P0 on every row that loads it. Quiet answers
 * (nothing pending) unless the row is about the data; every body carries its shared schema (hard rule 4).
 */
import { AdminCodRequestsDto, MyCodDto } from '@mechdost/shared/cod-api';
import { CodeAttemptListDto } from '@mechdost/shared/code-attempts-api';
import { AdminJobCounts, AdminJobPage, ShopDeliveryModeView } from '@mechdost/shared/delivery/api';
import { DevicesDto, DevicesSignedOutDto } from '@mechdost/shared/devices';
import { MyAccessDto } from '@mechdost/shared/staff-account';
import { AdminPincodeAreaList } from '@mechdost/shared/geo-api';
import { ApplicationDetail, ApplicationPage } from '@mechdost/shared/partner-api';
import { BusinessApplicationPage } from '@mechdost/shared/business-api';
import { MySavingsDto } from '@mechdost/shared/savings-api';
import { ServiceRequestPageDto } from '@mechdost/shared/service-api';
import { PublicGalleryDto } from '@mechdost/shared/service-photos';
import { MyShops } from '@mechdost/shared/shop-api';
import { UstaadSettingsListDto } from '@mechdost/shared/ustaad/dto/admin';
import { MyMonthAwardDto } from '@mechdost/shared/ustaad/dto/recognition';
import { COACHMARK_TARGETS } from '@mechdost/shared/ustaad/codes';
import { ChoicesViewDto } from '@mechdost/shared/ustaad/dto/members';
import {
  OnboardingViewDto,
  TutorialDto,
  VerificationOpenCountDto,
} from '@mechdost/shared/ustaad/dto/verification';
import { JobsResponse, QuestionListResponse } from '@mechdost/shared/ustaad/dto/responses';
import { LocalityList } from '@mechdost/shared/geo-api';
import { MechanicNudgeViewDto } from '@mechdost/shared/ustaad/nudge';
import { WhatsAppPromptViewDto } from '@mechdost/shared/whatsapp-prompt';
import type { AuditCase } from '../cases.ts';
import type { Mock, Reply } from './mock-api.ts';
import { meMember, myCard } from './ustaad-member-fixtures.ts';
import { PIXEL } from './ustaad-social-fixtures.ts';

type Dto<S extends { parse(value: unknown): unknown }> = ReturnType<S['parse']>;

const iso = (minutesAgo: number) =>
  new Date(Date.UTC(2026, 10, 28, 6, 30) - minutesAgo * 60_000).toISOString();
const uuid = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

/** An empty list whatever its item type (the schema checks the shape). */
const emptyPage = { items: [], nextCursor: null };

/** The quiet answers: every signed-in page may make these calls; a row about the data lists its own mock first. */
export function lateQuietMocks(): Mock[] {
  return [
    // The pictures of the home page's products (2026-12-24, `server-mock.ts`).
    {
      method: 'GET',
      path: /^\/product-photos\//,
      reply: (): Reply => ({ raw: { contentType: 'image/png', base64: PIXEL } }),
    },
    {
      method: 'GET',
      path: /^\/me\/devices$/,
      schema: DevicesDto,
      reply: (): Reply => ({ body: { devices: [], cap: 10 } satisfies Dto<typeof DevicesDto> }),
    },
    {
      method: 'GET',
      path: /^\/me\/savings$/,
      schema: MySavingsDto,
      reply: (ctx): Reply => ({
        body: {
          enabled: false,
          period: ctx.query.get('period') === 'year' ? 'year' : 'month',
          label: '2026-11',
          from: '2026-11-01',
          to: '2026-11-30',
          mrpPaise: 0,
          couponPaise: 0,
          coinsPaise: 0,
          deliveryPaise: 0,
          totalPaise: 0,
          excludedLines: 0,
          orders: 0,
        } satisfies Dto<typeof MySavingsDto>,
      }),
    },
    {
      method: 'GET',
      path: /^\/me\/cod$/,
      schema: MyCodDto,
      reply: (): Reply => ({
        body: {
          cityCode: 'RPR',
          eligibility: {
            eligible: true,
            via: 'everyone',
            reason: null,
            canRequest: false,
            capPaise: 500_000,
            askAgainAt: null,
          },
          minOrderPaise: 0,
          minItems: 1,
          requests: [],
        } satisfies Dto<typeof MyCodDto>,
      }),
    },
    // The sign-in page wakes the API up before the person has typed.
    { method: 'POST', path: /^\/auth\/warm$/, reply: (): Reply => ({ status: 204 }) },
    // Calls pages make since December (found by the Hindi crawl of the real build, 2026-12-24): the WhatsApp question on the
    // account and the order page, the mechanic's month award, a workshop's gallery, how a shop's orders are delivered.
    {
      method: 'GET',
      path: /^\/me\/whatsapp-prompt$/,
      schema: WhatsAppPromptViewDto,
      reply: (): Reply => ({ body: { prompt: null } satisfies Dto<typeof WhatsAppPromptViewDto> }),
    },
    // The PIN field's area search (the mechanic form's filled state types a PIN).
    {
      method: 'GET',
      path: /^\/geo\/localities$/,
      schema: LocalityList,
      reply: (): Reply => ({ body: { results: [] } satisfies Dto<typeof LocalityList> }),
    },
    // Asked once per signed-in browser by the root layout's lazy pop-up (spec 23 § 4a-sexies).
    {
      method: 'GET',
      path: /^\/me\/mechanic-nudge$/,
      schema: MechanicNudgeViewDto,
      reply: (): Reply => ({ body: { prompt: null } satisfies Dto<typeof MechanicNudgeViewDto> }),
    },
    // Asked once on every network page: is this person a member or a visitor (spec 23 § 4a-quinquies).
    meMember(),
    {
      method: 'GET',
      path: /^\/ustaad\/me\/month-award$/,
      schema: MyMonthAwardDto,
      reply: (): Reply => ({ body: { award: null } satisfies Dto<typeof MyMonthAwardDto> }),
    },
    {
      method: 'GET',
      path: /^\/workshops\/[^/]+\/photos$/,
      schema: PublicGalleryDto,
      reply: (): Reply => ({ body: { enabled: false, photos: [] } satisfies Dto<typeof PublicGalleryDto> }),
    },
    {
      method: 'GET',
      path: /^\/shop\/delivery-mode\/[^/]+$/,
      schema: ShopDeliveryModeView,
      reply: (): Reply => ({
        body: { mode: 'self', agentsEnabled: false, requests: [] } satisfies Dto<typeof ShopDeliveryModeView>,
      }),
    },
    // The account sync reads (GET) and merges this device's list (POST); both answer "nothing stored".
    {
      method: 'GET',
      path: /^\/me\/recently-viewed$/,
      reply: (): Reply => ({ body: { stored: false, items: [] } }),
    },
    {
      method: 'POST',
      path: /^\/me\/recently-viewed$/,
      reply: (): Reply => ({ body: { stored: false, items: [] } }),
    },
    {
      method: 'GET',
      path: /^\/admin\/cod-requests$/,
      schema: AdminCodRequestsDto,
      reply: (): Reply => ({ body: emptyPage satisfies Dto<typeof AdminCodRequestsDto> }),
    },
    {
      method: 'GET',
      path: /^\/admin\/code-attempts$/,
      schema: CodeAttemptListDto,
      reply: (): Reply => ({ body: emptyPage satisfies Dto<typeof CodeAttemptListDto> }),
    },
    {
      method: 'GET',
      path: /^\/admin\/delivery\/job-counts$/,
      schema: AdminJobCounts,
      reply: (): Reply => ({
        body: { needs_agent: 0, offered: 0, active: 0, failed: 0, returning: 0 } satisfies Dto<
          typeof AdminJobCounts
        >,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/delivery\/jobs$/,
      schema: AdminJobPage,
      reply: (): Reply => ({ body: emptyPage satisfies Dto<typeof AdminJobPage> }),
    },
    {
      method: 'GET',
      path: /^\/admin\/ustaad\/verifications\/open-count$/,
      schema: VerificationOpenCountDto,
      reply: (): Reply => ({
        body: { open: 0, access: 'staff_preview' } satisfies Dto<typeof VerificationOpenCountDto>,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/ustaad\/settings$/,
      schema: UstaadSettingsListDto,
      reply: (): Reply => ({
        body: { settings: [], canEdit: false, canRaiseVideo: false } satisfies Dto<
          typeof UstaadSettingsListDto
        >,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/ustaad\/preview-testers$/,
      reply: (): Reply => ({ body: { testers: [] } }),
    },
    {
      method: 'GET',
      path: /^\/admin\/pincode-areas$/,
      schema: AdminPincodeAreaList,
      reply: (): Reply => ({
        body: { city: { code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' }, areas: [] } satisfies Dto<
          typeof AdminPincodeAreaList
        >,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/partner-applications$/,
      schema: ApplicationPage,
      reply: (): Reply => ({ body: emptyPage satisfies Dto<typeof ApplicationPage> }),
    },
    {
      method: 'GET',
      path: /^\/admin\/business-applications$/,
      schema: BusinessApplicationPage,
      reply: (): Reply => ({ body: emptyPage satisfies Dto<typeof BusinessApplicationPage> }),
    },
    {
      method: 'GET',
      path: /^\/shop\/me$/,
      schema: MyShops,
      reply: (): Reply => ({ body: { shops: [] } satisfies Dto<typeof MyShops> }),
    },
    {
      method: 'GET',
      path: /^\/workshop\/requests$/,
      schema: ServiceRequestPageDto,
      reply: (): Reply => ({ body: emptyPage satisfies Dto<typeof ServiceRequestPageDto> }),
    },
    // Mechanic Network pages that render since the guard reads the cookie first (audit 2026-11-29): the coach marks
    // on the feed, Discover, Jobs and Pin a garage ask for the tutorial and the member progress; My card asks for the
    // member choices. A returning member: tutorial done, every coach mark seen (none paints over the page).
    // Network Home redesign (2026-11-30): the header Izzat chip asks for my card on every network screen; Home asks for
    // the questions waiting near me and open jobs. Quiet: a small card, nothing waiting, no jobs.
    myCard(),
    {
      method: 'GET',
      path: /^\/ustaad\/questions$/,
      schema: QuestionListResponse,
      reply: (): Reply => ({ body: emptyPage satisfies Dto<typeof QuestionListResponse> }),
    },
    {
      method: 'GET',
      path: /^\/ustaad\/jobs$/,
      schema: JobsResponse,
      reply: (): Reply => ({ body: { items: [], next: null } satisfies Dto<typeof JobsResponse> }),
    },
    {
      method: 'GET',
      path: /^\/ustaad\/tutorial$/,
      schema: TutorialDto,
      reply: (): Reply => ({ body: { cards: [], coachmarks: [] } satisfies Dto<typeof TutorialDto> }),
    },
    {
      method: 'GET',
      path: /^\/ustaad\/onboarding$/,
      schema: OnboardingViewDto,
      reply: (): Reply => ({
        body: {
          lastCard: null,
          completed: true,
          skipped: false,
          coachmarksSeen: [...COACHMARK_TARGETS],
        } satisfies Dto<typeof OnboardingViewDto>,
      }),
    },
    {
      method: 'GET',
      path: /^\/ustaad\/me\/choices$/,
      schema: ChoicesViewDto,
      reply: (): Reply => ({
        body: {
          dmMode: 'request',
          suggestMe: true,
          correctionMode: 'suggest',
          canChangeCorrection: true,
          dataSaver: false,
          consents: {
            ustaad_profile: true,
            ustaad_directory: true,
            ustaad_training: false,
            ustaad_offers: false,
            ustaad_voice: false,
            ustaad_correction: false,
          },
          version: 1,
        } satisfies Dto<typeof ChoicesViewDto>,
      }),
    },
  ];
}

/** The open-verification notice on Admin → Applications: hidden (access not open), zero, one, many. */
export function appsUstaadMocks(c: AuditCase): Mock[] {
  const notice = c.state.notice ?? 'hidden';
  const open = notice === 'many' ? 12 : notice === 'one' ? 1 : 0;
  return [
    {
      method: 'GET',
      path: /^\/admin\/ustaad\/verifications\/open-count$/,
      schema: VerificationOpenCountDto,
      reply: (): Reply => ({
        body: { open, access: notice === 'hidden' ? 'staff_preview' : 'open' } satisfies Dto<
          typeof VerificationOpenCountDto
        >,
      }),
    },
  ];
}

/** Devices card (spec 01 § Devices): error, empty, only this device, several with a rough place, confirm and busy. */
export function devicesMocks(c: AuditCase): Mock[] {
  const kind = c.state.devices ?? 'several';
  const place = c.state.place ?? 'city';
  const where =
    place === 'none'
      ? null
      : {
          region: 'Chhattisgarh',
          gstStateCode: '22',
          city: place === 'city' ? 'Raipur' : null,
          cityHi: place === 'city' ? 'रायपुर' : null,
        };
  const device = (n: number, current: boolean) => ({
    id: uuid(900 + n),
    deviceKind: n % 2 === 0 ? ('mobile' as const) : ('desktop' as const),
    browser: n % 2 === 0 ? ('chrome' as const) : ('edge' as const),
    os: n % 2 === 0 ? ('android' as const) : ('windows' as const),
    place: where,
    createdAt: iso(60 * 24 * (n + 3)),
    lastActiveAt: iso(30 * n),
    current,
  });
  const devices =
    kind === 'empty'
      ? []
      : kind === 'this-only'
        ? [device(0, true)]
        : [0, 1, 2].map((n) => device(n, n === 0));
  return [
    {
      method: 'GET',
      path: /^\/me\/devices$/,
      schema: DevicesDto,
      reply: (): Reply =>
        kind === 'error'
          ? { status: 500, code: 'INTERNAL' }
          : { body: { devices, cap: 10 } satisfies Dto<typeof DevicesDto> },
    },
    {
      method: 'POST',
      path: /^\/me\/devices\/(?:[^/]+\/sign-out|sign-out-others)$/,
      schema: DevicesSignedOutDto,
      // "busy" holds the answer back so the shot catches "Signing out…".
      reply: (): Reply => ({
        body: { signedOut: 1 } satisfies Dto<typeof DevicesSignedOutDto>,
        delayMs: kind === 'busy' ? 20_000 : 0,
      }),
    },
  ];
}

/** Admin → Partner applications cards (founder 2026-12-01): one application by kind and status, list and detail. */
export function appsCardsMocks(c: AuditCase): Mock[] {
  const kind: 'mechanic' | 'seller' | 'garage' =
    c.state.kind === 'seller' ? 'seller' : c.state.kind === 'garage' ? 'garage' : 'mechanic';
  const status: 'new' | 'approved' | 'rejected' =
    c.state.status === 'approved' ? 'approved' : c.state.status === 'rejected' ? 'rejected' : 'new';
  const long = c.state.stress === 'long-text';
  const name = long ? 'Satyajit Sarangi Bahut Lambe Naam Wala Aavedak' : 'Satyajit Sarangi';
  const shopName =
    kind === 'mechanic' ? null : long ? 'Sarangi Auto Parts And Accessories Wholesale' : 'Sarangi Auto Parts';
  const row = {
    code: 'PA-RPR-2026-E5XT7S',
    kind,
    status,
    source: 'public',
    name,
    shopName,
    pincode: '492099',
    gstStatus: kind === 'mechanic' ? null : 'registered',
    createdAt: iso(60),
  };
  return [
    {
      method: 'GET',
      path: /^\/admin\/partner-applications$/,
      schema: ApplicationPage,
      // `view` splits what waits from what is decided (2026-12-25), as the API does.
      reply: ({ query }): Reply => {
        const here = c.state.status !== 'none' && (query.get('view') === 'waiting') === (status === 'new');
        return {
          body: { items: here ? [row] : [], nextCursor: null } satisfies Dto<typeof ApplicationPage>,
        };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/partner-applications\/PA-RPR-2026-E5XT7S$/,
      schema: ApplicationDetail,
      reply: (): Reply => ({
        body: {
          ...row,
          version: 1,
          phone: '+919999900001',
          email: null,
          businessName: shopName,
          gstNumber: kind === 'mechanic' ? null : '22AAAAA0000A1Z5',
          duplicateGstin: false,
          addressLine: kind === 'mechanic' ? null : 'Shop 4, Main Road',
          landmark: null,
          location: null,
          products: kind === 'seller' ? 12 : 0,
          productSlugs: [],
          productList:
            kind === 'seller'
              ? Array.from({ length: 12 }, (_, i) => ({
                  slug: `fixture-oil-${String(i + 1)}`,
                  name: `Engine oil ${String(i + 1)}`,
                  nameHi: `इंजन ऑयल ${String(i + 1)}`,
                  brand: 'Castrol',
                  categorySlug: 'engine-oil',
                  category: 'Engine oil',
                  categoryHi: 'इंजन ऑयल',
                  pack: '900 ml',
                  mrpPaise: 45000,
                  packCount: 1,
                }))
              : [],
          reasonCode: status === 'rejected' ? 'duplicate' : null,
          details:
            kind === 'mechanic'
              ? c.locale === 'hi'
                ? 'दोपहिया और कार पर दस साल का काम, अपने औज़ार, पूरे रायपुर में जा सकता हूँ।'
                : 'Ten years on two-wheelers and cars, own tools, can travel across Raipur.'
              : null,
          mechanic:
            kind === 'mechanic'
              ? {
                  vehicles: c.locale === 'hi' ? ['दोपहिया', 'कार'] : ['Two-wheeler', 'Car'],
                  work: c.locale === 'hi' ? ['इंजन', 'ब्रेक'] : ['Engine', 'Brakes'],
                  yearsExperience: 10,
                  areas: ['492099', c.locale === 'hi' ? 'तेलीबांधा' : 'Tatibandh'],
                }
              : null,
          applicantRole: kind === 'garage' ? 'owner' : null,
          vehicleTypes: kind === 'garage' ? ['2W', 'EV'] : null,
          membership: null,
          servicePincodes:
            kind === 'garage'
              ? [
                  { pincode: '492001', area: 'Telibandha', areaHi: 'तेलीबांधा', known: true },
                  { pincode: '495999', area: null, areaHi: null, known: false },
                ]
              : [],
        } satisfies Dto<typeof ApplicationDetail>,
      }),
    },
  ];
}

/**
 * Admin → My account (founder 2026-12-08): the staff member's own profile (`GET /me` with the email verified or not),
 * "Your access" (`GET /me/access`: several roles with a city, all cities only, none, error) with the latest two staff
 * sign-ins, and the devices card (its own mocks).
 */
export function myAccountMocks(c: AuditCase): Mock[] {
  const access = c.state.access ?? 'several';
  const signins = c.state.signins ?? 'two';
  const long = c.state.stress === 'long-text';
  const grants =
    access === 'none'
      ? []
      : access === 'all-cities'
        ? [{ role: 'super_admin', city: null, grantedAt: iso(60 * 24 * 90) }]
        : [
            { role: 'ops_manager', city: null, grantedAt: iso(60 * 24 * 60) },
            {
              role: 'city_manager',
              city: {
                code: 'RPR',
                name: long ? 'Raipur Naya Raipur Atal Nagar Metropolitan Region' : 'Raipur',
                nameHi: long ? 'रायपुर नया रायपुर अटल नगर महानगर क्षेत्र' : 'रायपुर',
              },
              grantedAt: iso(60 * 24 * 20),
            },
            {
              role: 'community_manager',
              city: { code: 'BSP', name: 'Bilaspur', nameHi: 'बिलासपुर' },
              grantedAt: iso(60 * 24 * 3),
            },
          ];
  return [
    {
      method: 'GET',
      path: /^\/me$/,
      reply: (): Reply => ({
        body: {
          name: long ? 'Satyajit Sarangi Bahut Lambe Naam Wala Staff' : 'Audit Staff',
          phone: '+919876543210',
          email: 'staff.audit@example.com',
          emailVerified: c.state.email !== 'unverified',
          language: c.locale,
          version: 1,
          roles: [{ role: 'ops_manager', cityId: null, shopId: null, workshopId: null }],
        },
      }),
    },
    {
      method: 'GET',
      path: /^\/me\/access$/,
      schema: MyAccessDto,
      reply: (): Reply =>
        access === 'error'
          ? { status: 500, code: 'INTERNAL' }
          : {
              body: {
                grants,
                lastSignInAt: signins === 'none' ? null : iso(5),
                previousSignInAt: signins === 'two' ? iso(60 * 26) : null,
              },
            },
    },
    ...devicesMocks(c),
  ];
}
