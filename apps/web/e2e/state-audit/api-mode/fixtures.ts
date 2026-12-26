/**
 * Typed fixtures of the mocked API (`mock-api.ts`) for the API-mode audit rows (`model-api.ts`). Every builder
 * returns a value typed with the shared DTO (`z.infer` of the response schema), so a contract change breaks the
 * build (`pnpm typecheck`), and every mock carries the schema so a fixture that no longer parses fails the case
 * (and `test/state-audit-api-fixtures.test.ts`). Pure data: no Playwright import, so Vitest runs it.
 */
import { listingJob } from '../../real/listing-job.ts';
import { ServiceRequestCreatedDto } from '@mechdost/shared/service-api';
import { ustaadOrdersMocks, ustaadServicesMocks } from './ustaad-records-fixtures.ts';
import { AdminContentList, CustomerBlockList } from '@mechdost/shared/admin-config-api';
import {
  AuditPageDto,
  CustomerSearchDto,
  NewestCustomersDto,
  CustomerViewDto,
  StaffListDto,
} from '@mechdost/shared/admin-people-api';
import { AdminErrors } from '@mechdost/shared/admin-errors-api';
import { ServiceTypesDto } from '@mechdost/shared/service-types';
import { seedPublicServiceTypes } from '@mechdost/shared/service-types-seed';
import { EXPORT_DATASETS, ExportOptionsDto, ExportTicketDto } from '@mechdost/shared/exports';
import {
  AdminFeedDto,
  AdminOverviewDto,
  AnalyticsDashboardDto,
  type AnalyticsDashboard,
} from '@mechdost/shared/admin-analytics-api';
import { AudienceDto, type Audience } from '@mechdost/shared/admin-audience-api';
import { addDays } from '@mechdost/shared/growth';
import { ROLES, type Permission, type RoleKey } from '@mechdost/shared/rbac';
import { istDateString } from '@mechdost/shared/time';
import { AdminProductList } from '@mechdost/shared/admin-catalogue';
import { AdminCoinActivityDto } from '@mechdost/shared/coins-api';
import { QuoteDetailDto, QuotePageDto, QuoteReadDto } from '@mechdost/shared/quote-api';
import { AdminReviewsDto } from '@mechdost/shared/reviews-api';
import { MyOrderDto } from '@mechdost/shared/checkout-api';
import { OrderSavingsDto } from '@mechdost/shared/savings-api';
import {
  OrderChanged,
  RoutingOrder,
  RoutingQueue,
  ShopOrderList,
  type ShopOrderDto,
} from '@mechdost/shared/order-views';
import {
  type PartnerWarningsView,
  AdminPartnerWarnings,
  ShopWarningsList,
} from '@mechdost/shared/partner-warnings';
import { type MeRoles, ShopAgreement, ShopOffers, PriceRequestPage } from '@mechdost/shared/partner-api';
import { AdminRefundDto, AdminRefundPageDto } from '@mechdost/shared/refunds-api';
import {
  AdminShopDetail,
  AdminShopList,
  MyShops,
  type AdminShopRowDto,
  type MyShopDto,
} from '@mechdost/shared/shop-api';
import { ShopTeam } from '@mechdost/shared/shop-team';
import {
  AdminCouponListDto,
  CouponCategoryListDto,
  CouponUsageReportDto,
  ShopOffersDto,
} from '@mechdost/shared/coupon-api';
import type { AuditCase } from '../cases.ts';
import { layoutMocks, policyMocks, settingsMocks } from './admin-config-fixtures.ts';
import { garageMocks } from './garage-fixtures.ts';
import { vehicleAdminMocks, vehiclePickerMocks } from './vehicle-fixtures.ts';
import { usageMocks } from './usage-fixtures.ts';
import { aiCostMocks, assistantPanelMocks, chatbotMocks } from './assistant-fixtures.ts';
import { homeFinderMocks, homeJobMocks, homeRequestMocks, roleMock } from './home-fixtures.ts';
import { adminWorkshopAnalyticsMocks, workshopPerformanceMocks } from './workshop-analytics-fixtures.ts';
import { growthMocks } from './growth-fixtures.ts';
import { linksMocks } from './links-fixtures.ts';
import { whatsappMocks } from './whatsapp-fixtures.ts';
import { campaignsMocks } from './campaigns-fixtures.ts';
import { navQuietMocks } from './nav-fixtures.ts';
import {
  customerPhotoMocks,
  productPhotoMocks,
  shopPictureMocks,
  workshopPhotoMocks,
} from './photo-fixtures.ts';
import { accountDeletionMocks, accountSupportMocks, adminSupportMocks } from './support-fixtures.ts';
import { myWorkshopMocks, profileMocks } from './tier1-fixtures.ts';
import { adminRoutingMocks, billPayMocks } from './tier3-fixtures.ts';
import { slipMocks, staffPortalMocks, tier2PortalMocks } from './tier2-fixtures.ts';
import { adminRecoMocks, demandMocks, notifyMeMocks, privacyMocks } from './catalogue-tier2-fixtures.ts';
import { ustaadAdminMocks } from './ustaad-admin-fixtures.ts';
import { ustaadAskMocks } from './ustaad-ask-fixtures.ts';
import {
  ustaadStaffReaderCitiesMock,
  ustaadStaffReaderMeMock,
  ustaadStaffViewMocks,
} from './ustaad-console-fixtures.ts';
import { ustaadCreateMocks, ustaadStoryViewerMocks } from './ustaad-compose-fixtures.ts';
import {
  ustaadDiscoverMocks,
  ustaadDiscoverSuggestMocks,
  ustaadMessagesMocks,
  ustaadNetworkMocks,
  ustaadThreadMocks,
} from './ustaad-network-fixtures.ts';
import { ustaadFeedMocks, ustaadMeMocks, ustaadProfileMocks } from './ustaad-social-fixtures.ts';
import { ustaadPostSheetsMocks, ustaadTagSavedMocks, ustaadTeaserMocks } from './ustaad-post-fixtures.ts';
import {
  mechanicApplyMocks,
  ustaadAttestMocks,
  ustaadEntryMocks,
  ustaadJoinMocks,
  ustaadPartnersStatusMocks,
  ustaadWelcomeMocks,
} from './ustaad-identity-fixtures.ts';
import { ustaadJobsMocks, ustaadLearnMocks, ustaadSavedMocks } from './ustaad-member-fixtures.ts';
import { ustaadLeaderboardMocks, ustaadMonthMocks } from './ustaad-recognition-fixtures.ts';
import { ustaadMyPostsMocks, ustaadMyReactionsMocks } from './ustaad-mine-fixtures.ts';
import { photoQueueMocks, wishlistMocks } from './storefront-fixtures.ts';
import { roadsideTrackMocks } from './roadside-fixtures.ts';
import { appsCardsMocks, appsUstaadMocks, devicesMocks, myAccountMocks } from './late-fixtures.ts';
import type { Mock, Reply } from './mock-api.ts';
import { signupMocks } from './signups-fixtures.ts';

const NOW = Date.parse('2026-11-15T10:00:00.000Z');
const iso = (offsetMin: number) => new Date(NOW + offsetMin * 60_000).toISOString();
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const SHOP_ID = uuid(1);
const LONG_EN =
  'Sharma Auto Parts and Genuine Lubricants Wholesale Dealers, Telibandha Main Road Opposite Marine Drive Raipur';
const LONG_HI =
  'शर्मा ऑटो पार्ट्स एंड जेनुइन लुब्रिकेंट्स होलसेल डीलर्स, तेलीबांधा मेन रोड, मरीन ड्राइव के सामने, रायपुर छत्तीसगढ़';

const long = (c: AuditCase) => c.state.stress === 'long-text';
const loc = (c: AuditCase) => (c.locale === 'hi' ? LONG_HI : LONG_EN);

/** The type a shared Zod schema parses to (the web app does not depend on zod itself). */
type Dto<S extends { parse(value: unknown): unknown }> = ReturnType<S['parse']>;

// ── Who is signed in ───────────────────────────────────────────────────────────────────────────────────────────

function meMock(): Mock {
  return {
    method: 'GET',
    path: /^\/me$/,
    reply: ({ c }) => ({
      body: {
        name: 'Audit User',
        phone: '+919876543210',
        email: 'audit@example.com',
        emailVerified: true,
        language: c.locale,
        version: 1,
        // `staff=expired`: the admin's staff session ended, so the API lists no staff grant (founder 2026-12-02).
        ...(c.state.staff === 'expired' ? { staffSessionExpired: true } : {}),
        roles:
          c.state.staff === 'expired'
            ? [{ role: 'customer', shopId: null, workshopId: null }]
            : c.auth === 'shop'
              ? [{ role: 'seller_owner', shopId: SHOP_ID, workshopId: null }]
              : c.auth === 'admin'
                ? [{ role: c.state.staffrole ?? 'ops_manager', shopId: null, workshopId: null }]
                : [{ role: 'customer', shopId: null, workshopId: null }],
      } satisfies Dto<typeof MeRoles> & Record<string, unknown>,
    }),
  };
}

// ── Refunds (spec 05) ──────────────────────────────────────────────────────────────────────────────────────────

type Refund = Dto<typeof AdminRefundDto>;

function refundBase(over: Partial<Refund>): Refund {
  return {
    id: 'rf-1',
    status: 'requested',
    version: 1,
    source: 'support_claim',
    reasonCode: 'faulty',
    note: 'Customer sent a photo of the cracked seal',
    amountPaise: 489_900,
    orderCode: 'MD-RPR-2026-HND301-1',
    groupCode: 'MD-RPR-2026-HND301',
    paymentMethod: 'online',
    mode: 'source',
    destinationMasked: null,
    manualReference: null,
    requestedBy: 'staff-2',
    approvedBy: null,
    requestedAt: iso(-240),
    decidedAt: null,
    processedAt: null,
    rejectReasonCode: null,
    failureCode: null,
    providerReportedPaise: null,
    providerRefundId: null,
    settleReasonCode: null,
    creditNote: null,
    overdue: false,
    canApprove: true,
    canSettle: false,
    ...over,
  };
}

export function refundVariant(name: string): Refund {
  switch (name) {
    case 'requested-own':
      return refundBase({ requestedBy: 'me', canApprove: false });
    case 'overdue':
      return refundBase({ overdue: true, requestedAt: iso(-60 * 80) });
    case 'approved-razorpay':
      return refundBase({
        status: 'initiated',
        approvedBy: 'staff-3',
        decidedAt: iso(-30),
        providerRefundId: 'rfnd_audit000001',
      });
    case 'approved-cod':
      return refundBase({
        status: 'approved',
        paymentMethod: 'cod',
        mode: 'bank_upi',
        destinationMasked: 'ra***@okhdfc',
        approvedBy: 'staff-3',
        decidedAt: iso(-30),
        canApprove: false,
      });
    case 'processed':
      return refundBase({
        status: 'processed',
        approvedBy: 'staff-3',
        decidedAt: iso(-300),
        processedAt: iso(-20),
        providerRefundId: 'rfnd_audit000002',
        canApprove: false,
      });
    case 'failed':
      return refundBase({
        status: 'failed',
        failureCode: 'BAD_REQUEST_ERROR',
        approvedBy: 'staff-3',
        canApprove: false,
      });
    case 'needs-reconciliation':
      return refundBase({
        status: 'needs_reconciliation',
        providerReportedPaise: 489_000,
        approvedBy: 'staff-3',
        canApprove: false,
        canSettle: true,
      });
    case 'needs-reconciliation-own':
      return refundBase({
        status: 'needs_reconciliation',
        requestedBy: 'me',
        approvedBy: 'staff-3',
        canApprove: false,
        canSettle: false,
      });
    case 'settled-by-hand':
      return refundBase({
        status: 'processed',
        approvedBy: 'staff-3',
        decidedAt: iso(-300),
        processedAt: iso(-20),
        providerRefundId: 'rfnd_audit000003',
        settleReasonCode: 'dashboard_checked',
        canApprove: false,
      });
    case 'processed-credit-note':
      return refundBase({
        status: 'processed',
        approvedBy: 'staff-3',
        decidedAt: iso(-300),
        processedAt: iso(-20),
        providerRefundId: 'rfnd_audit000004',
        creditNote: { number: 'CN/2627/000012', totalPaise: 489_900, issuedAt: iso(-20) },
        canApprove: false,
      });
    case 'after-close':
      return refundBase({
        source: 'payment_after_close',
        reasonCode: 'payment_after_close',
        requestedBy: null,
      });
    default:
      return refundBase({});
  }
}

function refundMocks(): Mock[] {
  const filler = (n: number): Refund =>
    refundBase({
      id: `rf-f${String(n)}`,
      amountPaise: 99_900 * n,
      orderCode: `MD-RPR-2026-HND30${String(n)}-1`,
      groupCode: `MD-RPR-2026-HND30${String(n)}`,
    });
  return [
    {
      method: 'GET',
      path: /^\/admin\/refunds$/,
      schema: AdminRefundPageDto,
      reply: ({ c }) => ({
        body: {
          items: [refundVariant(c.state.refund ?? 'requested'), filler(2), filler(3)],
          nextCursor: null,
          counts: { waiting: 3, overdue: 1, attention: 1 },
        } satisfies Dto<typeof AdminRefundPageDto>,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/refunds\/[^/]+$/,
      schema: AdminRefundDto,
      reply: ({ c }) => ({ body: refundVariant(c.state.refund ?? 'requested') }),
    },
    {
      method: 'POST',
      path: /^\/admin\/refunds\/[^/]+\/settle$/,
      schema: AdminRefundDto,
      reply: () => ({
        body: refundVariant('settled-by-hand'),
      }),
    },
  ];
}

/** "Your savings" on the order page (decision 2026-11-26): a delivered part whose saving a refund reduced. */
function orderSavingsMock(): Mock {
  return {
    method: 'GET',
    path: /^\/me\/orders\/[^/]+\/savings$/,
    schema: OrderSavingsDto,
    reply: () => ({
      body: {
        enabled: true,
        status: 'final',
        mrpPaise: 12_000,
        couponPaise: 0,
        coinsPaise: 0,
        deliveryPaise: 4_000,
        totalPaise: 16_000,
        excludedLines: 0,
        refunded: true,
      },
    }),
  };
}

/** The customer's order with one or two refunds on its part (`ORD-REFUNDLINE`). */
function orderRefundMock(): Mock {
  return {
    method: 'GET',
    path: /^\/orders\/[^/]+$/,
    schema: MyOrderDto,
    reply: ({ c }) => {
      const kind = c.state.refund ?? 'under_review';
      const one = (
        status: 'under_review' | 'processing' | 'refunded' | 'declined' | 'failed',
        amountPaise: number,
      ) => ({
        status,
        amountPaise,
        requestedAt: iso(-2_000),
        processedAt: status === 'refunded' ? iso(-600) : null,
      });
      const refunds =
        kind === 'two-refunds'
          ? [one('refunded', 100_000), one('under_review', 89_900)]
          : [one(kind as 'under_review', 189_900)];
      const title = long(c) ? loc(c) : 'Castrol Activ 4T 20W-40 900 ml';
      return {
        body: {
          code: 'MD-RPR-2026-HND301',
          placedAt: iso(-3_000),
          totalPaise: 289_900,
          placedTotalPaise: 289_900,
          paymentMethod: 'online',
          paymentStatus: 'paid',
          business: null,
          coins: null,
          orders: [
            {
              code: 'MD-RPR-2026-HND301-1',
              status: 'delivered',
              version: 5,
              totalPaise: 289_900,
              shippingPaise: 0,
              seller: 'Sharma Auto Parts',
              items: [{ title, sku: 'CAS-4T-900', qty: 2, unitPaise: 144_950, totalPaise: 289_900 }],
              timeline: [
                { status: 'placed', at: iso(-3_000) },
                { status: 'confirmed', at: iso(-2_900) },
                { status: 'delivered', at: iso(-2_200) },
              ],
              message: null,
              deliveryCode: null,
              canCancel: false,
              refunds,
            },
          ],
        } satisfies Dto<typeof MyOrderDto>,
      };
    },
  };
}

/**
 * A closed part with each payment status (`ORD-CLOSED`; founder 2026-12-01): a prepaid agent-delivery part cancelled
 * by admin after packing. The answer still carries a stale delivery block so the page proves it hides delivery
 * progress on a closed part, and the summary names the payment honestly (never "pending" once refunded).
 */
function orderClosedMock(): Mock {
  return {
    method: 'GET',
    path: /^\/orders\/[^/]+$/,
    schema: MyOrderDto,
    reply: ({ c }) => {
      const pay = c.state.payment ?? 'refunded';
      const part = c.state.part === 'rejected' || c.state.part === 'returned' ? c.state.part : 'cancelled';
      const title = long(c) ? loc(c) : 'Castrol Activ 4T 20W-40 900 ml';
      return {
        body: {
          code: 'MD-RPR-2026-HND302',
          placedAt: iso(-3_000),
          totalPaise: 289_900,
          placedTotalPaise: 289_900,
          paymentMethod: pay === 'cod' ? 'cod' : 'online',
          paymentStatus: pay === 'cod' ? 'cod_pending' : pay,
          business: null,
          coins: null,
          orders: [
            {
              code: 'MD-RPR-2026-HND302-1',
              status: part,
              version: 6,
              totalPaise: 289_900,
              shippingPaise: 0,
              seller: 'Sharma Auto Parts',
              items: [{ title, sku: 'CAS-4T-900', qty: 2, unitPaise: 144_950, totalPaise: 289_900 }],
              timeline: [
                { status: 'placed', at: iso(-3_000) },
                { status: 'confirmed', at: iso(-2_900) },
                { status: 'packed', at: iso(-2_800) },
                { status: part, at: iso(-2_000) },
              ],
              message: long(c)
                ? loc(c)
                : 'The shop could not hand this order over. Your money is on its way back.',
              deliveryCode: null,
              canCancel: false,
              delivery: {
                stage: part === 'returned' ? 'returned' : 'finding_agent',
                agentFirstName: null,
                vehicleType: null,
                failReason: null,
                canRate: false,
                rating: null,
              },
            },
          ],
        } satisfies Dto<typeof MyOrderDto>,
      };
    },
  };
}

// ── Shop portal (specs 04, 07) ─────────────────────────────────────────────────────────────────────────────────

function myShop(c: AuditCase): MyShopDto {
  const shop = c.state.shop ?? 'open';
  const status = shop === 'paused' ? 'paused' : shop === 'suspended' ? 'suspended' : 'approved';
  return {
    id: SHOP_ID,
    name: long(c) ? loc(c) : 'Sharma Auto Parts',
    nameHi: long(c) ? LONG_HI : 'शर्मा ऑटो पार्ट्स',
    addressLine: long(c) ? loc(c) : 'Shop 4, Telibandha Main Road',
    addressLineHi: long(c) ? LONG_HI : 'दुकान 4, तेलीबांधा मेन रोड',
    pincode: '492006',
    status,
    standing:
      status === 'approved'
        ? null
        : {
            reasonCode: status === 'paused' ? 'missed_offers' : 'policy_violation',
            note: long(c) ? loc(c) : 'Three offers missed this week',
            until: status === 'paused' ? iso(60 * 48) : null,
            since: iso(-60 * 5),
          },
    busy: c.state.busy === 'closed' || c.state.busy === 'hours',
    busyUntil:
      c.state.busy === 'closed'
        ? new Date(Date.now() + 8 * 3_600_000).toISOString()
        : c.state.busy === 'hours'
          ? new Date(Date.now() + 2 * 3_600_000).toISOString()
          : null,
    coverage: { pincodes: 21, minShippingPaise: 0, maxShippingPaise: 9_900 },
    freeDeliveryMinPaise: 99_900,
    hours: { open: '09:00', close: '21:00', days: [1, 2, 3, 4, 5, 6] },
    openNow: shop !== 'closed-hours',
    version: 4,
    offersOnSale: 38,
    offers30d: { accepted: 41, answered: 48 },
    isOwner: c.state.role !== 'staff',
  };
}

function shopOrder(c: AuditCase, n: number, over: Partial<ShopOrderDto>): ShopOrderDto {
  return {
    code: `MD-RPR-2026-HND40${String(n)}-1`,
    status: 'confirmed',
    version: 3,
    totalPaise: 289_900,
    payoutPaise: 264_000,
    collectPaise: n % 2 === 0 ? 289_900 : null,
    pincode: '492001',
    items: [
      {
        title: long(c) ? loc(c) : 'Castrol Activ 4T 20W-40 900 ml',
        titleHi: 'कैस्ट्रॉल एक्टिव 4T',
        sku: 'CAS-4T-900',
        qty: 2,
        unitPaise: 132_000,
      },
      {
        title: 'Spark plug iridium',
        titleHi: 'स्पार्क प्लग इरिडियम',
        sku: 'SPK-IR',
        qty: 1,
        unitPaise: 38_000,
      },
    ],
    assignmentId: uuid(100 + n),
    expiresAt: null,
    address: {
      contactName: 'Ravi Sahu',
      contactPhone: '9876543210',
      line1: 'C-605 Salasar Greens, Sarona',
      landmark: 'Near Tatibandh chowk',
      pincode: '492099',
    },
    givenUpReason: null,
    ...over,
  };
}

function shopOrders(c: AuditCase, view: string): ShopOrderDto[] {
  const kind = c.state.orders ?? 'none';
  if (kind === 'none') return [];
  if (view === 'offers')
    return kind === 'offer' || kind === 'many'
      ? [
          shopOrder(c, 1, {
            status: 'awaiting_shop',
            // The page compares with the browser's clock, so the end time is relative to it.
            expiresAt: new Date(Date.now() + 25 * 60_000).toISOString(),
            address: null,
          }),
        ]
      : kind === 'expired-offer'
        ? [
            shopOrder(c, 1, {
              status: 'awaiting_shop',
              expiresAt: new Date(Date.now() - 60_000).toISOString(),
              address: null,
            }),
          ]
        : [];
  if (view === 'done' && kind === 'returned-history')
    return [shopOrder(c, 8, { status: 'returned', payoutPaise: null, collectPaise: null, address: null })];
  if (view === 'done')
    return kind === 'given-up-history'
      ? [
          shopOrder(c, 3, {
            status: 'given_up',
            payoutPaise: null,
            collectPaise: null,
            items: [],
            givenUpReason: 'out_of_stock',
            address: null,
          }),
        ]
      : kind === 'many'
        ? [shopOrder(c, 4, { status: 'delivered', address: null })]
        : [];
  if (kind === 'confirmed') return [shopOrder(c, 2, { status: 'confirmed' })];
  if (kind === 'locked-delivery')
    return [shopOrder(c, 2, { status: 'out_for_delivery', deliveryLocked: true })];
  // Staff never see what the shop is paid (spec 13).
  if (kind === 'staff-view')
    return [
      shopOrder(c, 2, {
        status: 'packed',
        payoutPaise: null,
        items: [
          {
            title: 'Castrol Activ 4T 20W-40 900 ml',
            titleHi: null,
            sku: 'CAS-4T-900',
            qty: 2,
            unitPaise: null,
          },
        ],
      }),
    ];
  if (kind === 'packed') return [shopOrder(c, 2, { status: 'packed' })];
  if (kind === 'many')
    return [
      shopOrder(c, 2, { status: 'confirmed' }),
      shopOrder(c, 5, { status: 'packed' }),
      shopOrder(c, 6, { status: 'shipped' }),
      shopOrder(c, 7, { status: 'out_for_delivery' }),
    ];
  return [];
}

function warningsView(c: AuditCase): Dto<typeof PartnerWarningsView> {
  const w = c.state.warn ?? c.state.warnings ?? 'none';
  const row = (
    n: number,
    reasonCode: 'missed_offers' | 'gave_up_orders' | 'other',
    withdrawn: boolean,
    note: string | null,
  ) => ({
    id: uuid(200 + n),
    reasonCode,
    note,
    createdAt: iso(-60 * 24 * n),
    withdrawn,
  });
  const warnings =
    w === 'one' || w === 'issued'
      ? [row(1, 'missed_offers', false, 'Three offers expired unanswered')]
      : w === 'threshold' || w === 'prompt'
        ? [
            row(1, 'missed_offers', false, null),
            row(2, 'gave_up_orders', false, 'Gave up two confirmed orders'),
            row(3, 'other', false, 'Rude on the phone'),
          ]
        : w === 'withdrawn'
          ? [row(1, 'missed_offers', true, 'Issued by mistake'), row(2, 'gave_up_orders', false, null)]
          : w === 'long-note'
            ? [row(1, 'other', false, long(c) ? loc(c) : `${LONG_EN} ${LONG_EN}`.slice(0, 290))]
            : [];
  return { windowDays: 30, counting: warnings.filter((x) => !x.withdrawn).length, warnings };
}

function shopPortalMocks(c0: AuditCase): Mock[] {
  const offer = (n: number) => ({
    sku: `SKU-${String(n)}`,
    product: c0.locale === 'hi' ? `इंजन ऑयल ${String(n)}` : `Engine oil ${String(n)}`,
    productSlug: `engine-oil-${String(n)}`,
    mrpPaise: 99_900,
    sellingPaise: 89_900,
    onHand: 12,
    reserved: 2,
    free: 10,
    leadDays: 1,
    active: true,
    version: 1,
  });
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/shop\/me$/,
      schema: MyShops,
      reply: ({ c }) => ({ body: { shops: [myShop(c)] } satisfies Dto<typeof MyShops> }),
    },
    {
      method: 'GET',
      path: /^\/shop\/team\/[^/]+$/,
      schema: ShopTeam,
      reply: ({ c }): Reply => {
        const kind = c.state.team ?? 'only-you';
        if (kind === 'error') return { status: 500, code: 'INTERNAL' };
        const member = (n: number, name: string | null) => ({
          userId: uuid(300 + n),
          role: 'staff' as const,
          name,
          phoneLast4: String(1000 + n),
          isYou: false,
        });
        const members = [
          { userId: uuid(300), role: 'owner' as const, name: 'Audit User', phoneLast4: '3210', isYou: true },
          ...(kind === 'only-you'
            ? []
            : kind === 'full'
              ? Array.from({ length: 9 }, (_, i) =>
                  member(i + 1, long(c) ? loc(c) : `Helper ${String(i + 1)}`),
                )
              : [member(1, long(c) ? loc(c) : 'Mohan Lal'), member(2, null)]),
        ];
        const invites =
          kind === 'invite-open'
            ? [
                {
                  id: uuid(400),
                  name: long(c) ? loc(c) : 'Sita Devi',
                  phoneLast4: '2299',
                  expiresAt: iso(60 * 24 * 5),
                },
              ]
            : [];
        return { body: { members, invites, max: 10 } satisfies Dto<typeof ShopTeam> };
      },
    },
    {
      method: 'GET',
      path: /^\/shop\/offers\/[^/]+$/,
      schema: ShopOffersDto,
      reply: ({ c }): Reply => {
        const kind = c.state.offers ?? 'none';
        if (kind === 'error') return { status: 500, code: 'INTERNAL' };
        const status = kind === 'accepted' ? 'accepted' : kind === 'declined' ? 'declined' : 'pending';
        const count = kind === 'none' ? 0 : kind === 'many' ? 6 : 1;
        return {
          body: {
            offers: Array.from({ length: count }, (_, i) => ({
              couponId: uuid(700 + i),
              code: `SHOP${String(10 + i)}OFF`,
              title: long(c) ? loc(c) : 'Ten percent off engine oil',
              titleHi: long(c) ? loc(c) : 'इंजन ऑयल पर दस प्रतिशत छूट',
              terms: long(c) ? loc(c) : 'Valid on your products only.',
              termsHi: long(c) ? loc(c) : 'केवल आपके उत्पादों पर मान्य।',
              kind: i % 2 === 0 ? ('percent' as const) : ('flat' as const),
              value: i % 2 === 0 ? 10 : 5_000,
              minSubtotalPaise: 50_000,
              maxDiscountPaise: i % 2 === 0 ? 20_000 : null,
              startsAt: iso(-60 * 24),
              endsAt: iso(60 * 24 * 20),
              usageLimitTotal: 200,
              usageLimitPerUser: 1,
              usedCount: i * 3,
              firstOrderOnly: i === 1,
              status: i === 0 ? status : ('pending' as const),
              version: 1,
              decidedAt: status === 'pending' || i > 0 ? null : iso(-30),
            })),
          } satisfies Dto<typeof ShopOffersDto>,
        };
      },
    },
    {
      method: 'GET',
      path: /^\/shop\/orders$/,
      schema: ShopOrderList,
      reply: ({ c, query }) => ({
        body: { orders: shopOrders(c, query.get('view') ?? 'active'), nextCursor: null } satisfies Dto<
          typeof ShopOrderList
        >,
      }),
    },
    {
      method: 'POST',
      path: /^\/shop\/orders\/[^/]+\/give-up$/,
      schema: OrderChanged,
      reply: () => ({ body: { status: 'needs_rerouting', version: 4 } }),
    },
    {
      method: 'GET',
      path: /^\/shop\/warnings$/,
      schema: ShopWarningsList,
      reply: ({ c }): Reply =>
        c.state.warnings === 'error'
          ? { status: 500, code: 'INTERNAL' }
          : {
              body: { shops: [{ shopId: SHOP_ID, ...warningsView(c) }] } satisfies Dto<
                typeof ShopWarningsList
              >,
            },
    },
    {
      method: 'GET',
      path: /^\/shop-onboarding\/[^/]+\/agreement$/,
      schema: ShopAgreement,
      reply: ({ c }) => ({
        body: {
          current: {
            version: 2,
            textEn: 'MechDost partner agreement. Keep stock honest and answer offers on time.',
            textHi: 'मेकदोस्त पार्टनर समझौता। स्टॉक सही रखें और ऑफ़र का समय पर जवाब दें।',
            publishedAt: iso(-60 * 24 * 3),
          },
          acceptedVersions: c.state.agreement === 'new-version' ? [1] : [1, 2],
        } satisfies Dto<typeof ShopAgreement>,
      }),
    },
    {
      method: 'GET',
      path: /^\/shops\/[^/]+\/inventory$/,
      schema: ShopOffers,
      reply: () => ({ body: { offers: [offer(1), offer(2)] } satisfies Dto<typeof ShopOffers> }),
    },
    {
      method: 'GET',
      path: /^\/shop-onboarding\/[^/]+\/price-requests$/,
      schema: PriceRequestPage,
      reply: () => ({ body: { items: [], nextCursor: null } satisfies Dto<typeof PriceRequestPage> }),
    },
  ];
}

// ── Admin: shops, warnings ─────────────────────────────────────────────────────────────────────────────────────

function adminShopRow(c: AuditCase, n: number, over: Partial<AdminShopRowDto> = {}): AdminShopRowDto {
  return {
    id: n === 1 ? SHOP_ID : uuid(n),
    cityId: uuid(900),
    name: long(c) ? loc(c) : `Sharma Auto Parts ${String(n)}`,
    nameHi: long(c) ? LONG_HI : `शर्मा ऑटो पार्ट्स ${String(n)}`,
    addressLine: long(c) ? loc(c) : 'Shop 4, Telibandha Main Road',
    addressLineHi: long(c) ? LONG_HI : 'दुकान 4, तेलीबांधा मेन रोड',
    pincode: '492006',
    status: 'approved',
    gstStatus: 'registered',
    busy: false,
    busyUntil: null,
    coveragePincodes: 21,
    offersOnSale: 38,
    freeDeliveryMinPaise: 99_900,
    hours: { open: '09:00', close: '21:00', days: [1, 2, 3, 4, 5, 6] },
    openNow: true,
    version: 4,
    deliveryMode: 'agents',
    missingHindi: n % 3 === 0 ? ['name'] : [],
    ...over,
  };
}

function shopRows(c: AuditCase): AdminShopRowDto[] {
  switch (c.state.shops ?? 'one') {
    case 'none':
      return [];
    case 'many':
      return Array.from({ length: 12 }, (_, i) => adminShopRow(c, i + 1));
    case 'mixed-status':
      return [
        adminShopRow(c, 1),
        adminShopRow(c, 2, { status: 'pending', gstStatus: 'enrolled', openNow: false }),
        adminShopRow(c, 3, { status: 'paused', busy: true, busyUntil: iso(60 * 6) }),
        adminShopRow(c, 4, { status: 'suspended', openNow: false }),
      ];
    default:
      return [adminShopRow(c, 1)];
  }
}

/** Where a workshop stands on its way to the customers, by whose turn it is (`API-ADM-WSLISTING`). */
const LISTING_TURN: Readonly<Record<string, Parameters<typeof listingJob>[0]>> = {
  owner: {},
  decide: { addressMissing: false, pinWaiting: true, hoursConfirmed: true },
  look: { addressMissing: false, pinWaiting: true, hoursConfirmed: true },
  check: { addressMissing: false, pinAtPinCentre: false, hoursConfirmed: true },
  publish: { addressMissing: false, pinAtPinCentre: false, hoursConfirmed: true, locationVerified: true },
};

function adminShopsMocks(): Mock[] {
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/admin\/shops$/,
      schema: AdminShopList,
      reply: ({ c }): Reply =>
        c.state.shops === 'error'
          ? { status: 500, code: 'INTERNAL' }
          : { body: { items: shopRows(c), nextCursor: null } satisfies Dto<typeof AdminShopList> },
    },
    {
      method: 'GET',
      path: /^\/admin\/shops\/[^/]+$/,
      schema: AdminShopDetail,
      reply: ({ c }) => ({
        body: {
          ...adminShopRow(c, 1),
          legalName: 'Sharma Auto Parts Pvt Ltd',
          gstin: '22ABVCS4888H1ZL',
          phone: '+919876543210',
          email: 'shop@example.com',
          acceptanceTimeoutMin: 30,
          statusReason: null,
          statusReasonCode: null,
          statusChangedAt: null,
          pausedUntil: null,
          coverage: [
            { pincode: '492001', shippingPaise: 0, leadDays: 1, active: true },
            { pincode: '492006', shippingPaise: 4_900, leadDays: 2, active: true },
            { pincode: '492099', shippingPaise: 9_900, leadDays: 3, active: false },
          ],
          history: [],
          members: [{ userId: uuid(7), role: 'seller_owner', phoneLast4: '3210' }],
        } satisfies Dto<typeof AdminShopDetail>,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/shops\/[^/]+\/inventory$/,
      schema: ShopOffers,
      reply: ({ c }) => ({
        body: {
          offers: [
            {
              sku: 'SKU-1',
              product: c.locale === 'hi' ? 'इंजन ऑयल 1' : 'Engine oil 1',
              productSlug: 'engine-oil-1',
              mrpPaise: 99_900,
              sellingPaise: 89_900,
              onHand: 12,
              reserved: 2,
              free: 10,
              leadDays: 1,
              active: true,
              version: 1,
            },
          ],
        } satisfies Dto<typeof ShopOffers>,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/shops\/[^/]+\/warnings$/,
      schema: AdminPartnerWarnings,
      reply: ({ c }) => {
        const view = warningsView(c);
        return {
          body: { ...view, threshold: 3, suggestPause: c.state.warn === 'prompt' } satisfies Dto<
            typeof AdminPartnerWarnings
          >,
        };
      },
    },
  ];
}

// ── Admin: reroute queue ───────────────────────────────────────────────────────────────────────────────────────

function queueMocks(): Mock[] {
  const item = (n: number, gaveUp: boolean): Dto<typeof RoutingQueue>['items'][number] => ({
    code: `MD-RPR-2026-HND50${String(n)}-1`,
    status: 'needs_rerouting',
    pincode: '492001',
    placedAt: iso(-120),
    totalPaise: 289_900,
    items: 2,
    version: 3,
    attempts: gaveUp ? 2 : 1,
    gaveUpReason: gaveUp ? 'out_of_stock' : null,
    offer: null,
  });
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/admin\/orders$/,
      schema: RoutingQueue,
      reply: ({ c, query }): Reply => {
        if (c.state.queue === 'error') return { status: 500, code: 'INTERNAL' };
        const q = c.state.queue ?? 'empty';
        // The closed view holds every closed status; each must land in a group of its own (returned once vanished).
        const closed = ['delivered', 'rejected', 'cancelled', 'returned'].map((status, i) => ({
          ...item(i + 1, false),
          status,
        }));
        const items =
          query.get('view') === 'closed'
            ? q === 'closed-all'
              ? closed
              : []
            : query.get('view') !== 'needs_routing' || q === 'empty'
              ? []
              : q === 'many'
                ? Array.from({ length: 6 }, (_, i) => item(i + 1, i % 2 === 0))
                : [item(1, q === 'reason-line' || q === 'both')];
        return { body: { items, nextCursor: null } satisfies Dto<typeof RoutingQueue> };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/orders\/[^/]+$/,
      schema: RoutingOrder,
      reply: ({ c }) => {
        const q = c.state.queue ?? 'empty';
        const tag = q === 'tag-on-suggestion' || q === 'both';
        const ranked = (n: number, gaveUpBefore: boolean) => ({
          shopId: uuid(n),
          name: long(c) ? loc(c) : c.locale === 'hi' ? `दुकान ${String(n)}` : `Shop ${String(n)}`,
          distanceKm: 1.5 * n,
          stockedItems: 2,
          totalItems: 2,
          acceptanceRate: 0.9,
          rating: 4.5,
          pricePaise: 289_900,
          triedBefore: gaveUpBefore,
          gaveUpBefore,
          eligible: true,
          openNow: true,
          opensAt: null,
        });
        return {
          body: {
            code: 'MD-RPR-2026-HND501-1',
            status: 'needs_rerouting',
            version: 3,
            pincode: '492001',
            totalPaise: 289_900,
            items: [
              { sku: 'CAS-4T-900', title: 'Castrol Activ 4T 20W-40 900 ml', qty: 2, unitPaise: 144_950 },
            ],
            history: [
              {
                shop: c.locale === 'hi' ? 'शर्मा ऑटो पार्ट्स' : 'Sharma Auto Parts',
                status: 'given_up',
                offeredAt: iso(-90),
                respondedAt: iso(-60),
                declineReason: null,
                giveUpReason: q === 'reason-line' || q === 'both' ? 'out_of_stock' : null,
              },
            ],
            shops: [ranked(2, tag), ranked(3, false)],
          } satisfies Dto<typeof RoutingOrder>,
        };
      },
    },
  ];
}

// ── Admin: errors ──────────────────────────────────────────────────────────────────────────────────────────────

function errorsMocks(): Mock[] {
  const issue = (n: number, c: AuditCase) => ({
    id: String(1000 + n),
    shortId: `MECHDOST-WEB-${String(n)}`,
    title:
      long(c) || c.state.errors === 'many-long'
        ? `TypeError: ${LONG_EN} is not a function`
        : `TypeError: x${String(n)} is undefined`,
    level: n % 2 === 0 ? ('error' as const) : ('warning' as const),
    count24h: n * 7,
    countTotal: n * 120,
    usersAffected: n,
    firstSeen: iso(-60 * 24 * 9),
    lastSeen: iso(-n * 11),
    link: 'https://sentry.io/organizations/audit/issues/1000/',
  });
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/admin\/errors$/,
      schema: AdminErrors,
      reply: ({ c }): Reply => {
        const e = c.state.errors ?? 'none';
        if (e === 'error') return { status: 500, code: 'INTERNAL' };
        const n = e === 'many-long' ? 10 : e === 'issues' || e === 'one-down' ? 3 : 0;
        return {
          body: {
            connected: e !== 'not-connected',
            environment: e === 'not-connected' ? null : 'production',
            fetchedAt: e === 'not-connected' ? null : iso(-1),
            projects:
              e === 'not-connected'
                ? []
                : [
                    {
                      project: 'web',
                      ok: true,
                      issues: Array.from({ length: n }, (_, i) => issue(i + 1, c)),
                    },
                    {
                      project: 'api',
                      ok: e !== 'one-down',
                      issues: e === 'one-down' ? [] : Array.from({ length: n }, (_, i) => issue(i + 4, c)),
                    },
                  ],
          } satisfies Dto<typeof AdminErrors>,
        };
      },
    },
  ];
}

// ── Admin Home (spec 08 "Admin shell"): the ranked waiting rows, the work feed and the in-progress counts ──────────

type Overview = Dto<typeof AdminOverviewDto>;
/** The counts of the overview, without the switch that travels with them. */
type QueueField = Exclude<keyof Overview, 'homeToday' | 'analyticsGlance'>;
const NO_QUEUES: Overview = {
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
};
const BUSY: Overview = {
  ordersNeedRouting: 3,
  ordersAwaitingShop: 2,
  ordersInProgress: 9,
  servicesNeedRouting: 1,
  ticketsOpen: 4,
  reviewsPending: 5,
  applicationsPending: 2,
  priceRequestsPending: 1,
  refundsWaiting: 3,
  refundsNeedChecking: 1,
  roadsideNeedDispatch: 2,
  codRequestsPending: 2,
  quotesWaiting: 1,
  workshopChangesPending: 1,
  workshopsToFinish: 1,
  verificationsPending: 3,
  networkReportsOpen: 2,
  recordFlagsOpen: 1,
  signupsUnfinished: 4,
  ordersToday: 12,
  gmvTodayPaise: 4_589_900,
  homeToday: true,
  analyticsGlance: true,
};
/** Seven kinds of work wait (the fold is measured with these), and one kind only: a partner's application. */
const SEVEN: Partial<Overview> = {
  reviewsPending: 0,
  applicationsPending: 0,
  codRequestsPending: 0,
  quotesWaiting: 0,
  workshopChangesPending: 0,
  workshopsToFinish: 0,
  verificationsPending: 0,
  networkReportsOpen: 0,
  recordFlagsOpen: 0,
};
/**
 * The permission each count needs, and whether it needs every city (`overviewScopesOrThrow`, `apps/api/src/routes/admin-analytics.ts`):
 * a queue a role cannot read is null, and Home shows nothing for it.
 */
const NEEDS: Record<QueueField, readonly [permission: Permission, everyCity?: true]> = {
  ordersNeedRouting: ['orders:read'],
  ordersAwaitingShop: ['orders:read'],
  ordersInProgress: ['orders:read'],
  servicesNeedRouting: ['service:read'],
  ticketsOpen: ['tickets:read'],
  reviewsPending: ['reviews:moderate'],
  applicationsPending: ['applications:review', true],
  priceRequestsPending: ['prices:approve'],
  refundsWaiting: ['refunds:read'],
  refundsNeedChecking: ['refunds:read'],
  roadsideNeedDispatch: ['roadside:read'],
  codRequestsPending: ['customers:cod_approve'],
  quotesWaiting: ['quotes:negotiate'],
  workshopChangesPending: ['partners:approve'],
  workshopsToFinish: ['partners:approve'],
  verificationsPending: ['ustaad:verify'],
  networkReportsOpen: ['ustaad:moderate'],
  recordFlagsOpen: ['garage:review', true],
  signupsUnfinished: ['signups:follow_up', true],
  ordersToday: ['analytics:read'],
  gmvTodayPaise: ['analytics:read'],
};
const staffRole = (c: AuditCase) => ROLES[(c.state.staffrole ?? 'super_admin') as RoleKey];

function homeOverview(c: AuditCase): Overview {
  const role = staffRole(c);
  const may = (field: QueueField) => {
    const [permission, everyCity] = NEEDS[field];
    return (
      (role.permissions as readonly Permission[]).includes(permission) &&
      !(everyCity === true && role.scope === 'city')
    );
  };
  const home = c.state.home;
  const base: Overview = {
    ...BUSY,
    ...(home === 'empty' || home === 'onlyapps' ? zeroed() : {}),
    ...(home === 'onlyapps' ? { applicationsPending: 1 } : {}),
    ...(home === 'seven' ? SEVEN : {}),
  };
  const out: Overview = { ...NO_QUEUES, homeToday: home !== 'before' };
  for (const k of Object.keys(NEEDS) as QueueField[]) if (may(k)) out[k] = base[k];
  return out;
}
function zeroed(): Partial<Overview> {
  return {
    ordersNeedRouting: 0,
    ordersAwaitingShop: 0,
    ordersInProgress: 0,
    servicesNeedRouting: 0,
    ticketsOpen: 0,
    reviewsPending: 0,
    applicationsPending: 0,
    priceRequestsPending: 0,
    refundsWaiting: 0,
    refundsNeedChecking: 0,
    roadsideNeedDispatch: 0,
    codRequestsPending: 0,
    quotesWaiting: 0,
    workshopChangesPending: 0,
    workshopsToFinish: 0,
    verificationsPending: 0,
    networkReportsOpen: 0,
    recordFlagsOpen: 0,
    signupsUnfinished: 0,
    ordersToday: 0,
    gmvTodayPaise: 0,
  };
}

/** The role's real permissions, so Home shows what this person may open (without them the frame lists everything). */
function homeMe(): Mock {
  const base = meMock();
  return {
    ...base,
    reply: (ctx): Reply => {
      const answer = base.reply(ctx);
      const role = staffRole(ctx.c);
      const permissions = [...role.permissions];
      return {
        ...answer,
        body: {
          ...(answer.body as Record<string, unknown>),
          permissions,
          allCitiesPermissions: role.scope === 'city' ? [] : permissions,
        },
      };
    },
  };
}

/** The last seven days of Home's strip, for the days the page asks about (its clock is the real one). */
function sevenDayMocks(): Mock[] {
  const down = (c: AuditCase) => c.state.home === 'daysfailed' || c.state.home === 'failed';
  const held = (c: AuditCase) => (c.state.home === 'loading' ? { delayMs: 60_000 } : {});
  const quiet = (c: AuditCase) => c.state.home === 'empty';
  const lastDays = (to: string) => Array.from({ length: 7 }, (_, i) => addDays(to, i - 6));
  const today = () => istDateString(new Date());
  return [
    {
      method: 'GET',
      path: /^\/admin\/analytics\/dashboard$/,
      schema: AnalyticsDashboardDto,
      reply: ({ c, query }): Reply => {
        if (down(c)) return { status: 503, code: 'QUERY_TIMEOUT' };
        const to = query.get('to') ?? today();
        const zero = { sessions: 0, productViews: 0, searches: 0, cartVisitors: 0, checkoutVisitors: 0 };
        const body: AnalyticsDashboard = {
          range: { from: query.get('from') ?? to, to, days: 7 },
          city: null,
          cities: [{ code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' }],
          traffic: { visitors: 0, ...zero },
          kpis: {
            ordersPlaced: 0,
            gmvPaise: 0,
            aovPaise: null,
            codOrders: 0,
            onlineOrders: 0,
            paymentsNotCompleted: 0,
            cancelled: 0,
            cancelReasons: [],
            rejected: 0,
            rejectReasons: [],
            customers: 0,
            newCustomers: 0,
            repeatCustomers: 0,
            serviceRequests: 0,
            bookingsConfirmed: 0,
            bookingsCompleted: 0,
            bookingsCancelled: 0,
            offersAnswered: 0,
            offersAccepted: 0,
            medianSecondsToAccept: null,
          },
          daily: lastDays(to).map((date, i) => ({
            date,
            visitors: null,
            orders: quiet(c) ? 0 : ([5, 8, 4, 0, 11, 9, 12][i] ?? 0),
            gmvPaise: quiet(c)
              ? 0
              : ([1_840_000, 2_910_000, 1_120_000, 0, 5_260_000, 5_010_000, 4_589_900][i] ?? 0),
            bookings: 0,
          })),
          funnel: [],
          topViewed: null,
          topOrdered: [],
          topSearches: null,
          areas: [],
          shops: [],
          workshops: [],
        };
        return { body, ...held(c) };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/analytics\/audience$/,
      schema: AudienceDto,
      reply: ({ c }): Reply => {
        if (c.state.staffrole === 'city_manager') return { status: 403, code: 'ALL_CITIES_REQUIRED' };
        if (down(c)) return { status: 503, code: 'QUERY_TIMEOUT' };
        const days = lastDays(today());
        const body: Audience = {
          range: '7d',
          from: days[0] ?? '',
          to: days[6] ?? '',
          bucket: 'day',
          totals: {
            visitors: 0,
            pageViews: 0,
            newVisitors: 0,
            returningVisitors: 0,
            signIns: 0,
            signedInUsers: 0,
            signUps: 0,
            activeUsers: null,
          },
          signInsByRole: [],
          series: days.map((key, i) => ({
            key,
            visitors: quiet(c) ? 0 : ([210, 184, 246, 198, 305, 322, 187][i] ?? 0),
            signIns: 0,
            signUps: quiet(c) ? 0 : ([3, 1, 4, 2, 6, 5, 5][i] ?? 0),
          })),
          topPages: [],
          sources: [],
        };
        return { body, ...held(c) };
      },
    },
  ];
}

function homeMocks(): Mock[] {
  const item = (i: number, code: string, kind: string | null, amount: number | null) => ({
    code: `${code}-${String(100 + i)}`,
    at: new Date(NOW - (i + 1) * 3_600_000).toISOString(),
    kind,
    amountPaise: amount,
  });
  return [
    homeMe(),
    ...sevenDayMocks(),
    {
      method: 'GET',
      path: /^\/admin\/overview$/,
      schema: AdminOverviewDto,
      reply: ({ c }): Reply => {
        if (c.state.home === 'loading') return { body: BUSY, delayMs: 60_000 };
        if (c.state.home === 'failed') return { status: 503, code: 'UNAVAILABLE' };
        return { body: homeOverview(c) };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/overview\/feed$/,
      schema: AdminFeedDto,
      reply: ({ c }): Reply => {
        if (c.state.home === 'loading')
          return {
            body: {
              orders: null,
              tickets: null,
              applications: null,
              roadside: null,
              refunds: null,
              workshopChanges: null,
              workshopsToFinish: null,
            },
            delayMs: 60_000,
          };
        if (c.state.home === 'failed' || c.state.home === 'feedfailed')
          return { status: 503, code: 'UNAVAILABLE' };
        const mine = homeOverview(c);
        const some = (n: number | null, code: string, kind: string | null, amount: number | null) =>
          n === null || n === 0
            ? n === null
              ? null
              : []
            : [item(0, code, kind, amount), item(1, code, kind, amount)];
        return {
          body: {
            orders: some(mine.ordersNeedRouting, 'MD-RPR-2026-HND', '492001', 289_900),
            tickets: some(mine.ticketsOpen, 'REQ-RPR-2026-HND', 'faulty_part', null),
            applications: some(mine.applicationsPending, 'PA-RPR-2026-HND', 'shop', null),
            roadside: some(mine.roadsideNeedDispatch, 'RSA-RPR-2026-HND', 'battery', null),
            // A refund's code is its id (never shown); `kind` names its order.
            refunds: some(
              mine.refundsWaiting,
              '0193a000-0000-7000-8000-000000000',
              'MD-RPR-2026-HND',
              489_900,
            ),
            workshopChanges: some(
              mine.workshopChangesPending,
              '0193a000-0000-7000-8000-000000001',
              'Sahu Auto Works',
              null,
            ),
            workshopsToFinish: some(
              mine.workshopsToFinish,
              '0193a000-0000-7000-8000-000000002',
              'Ram Garage',
              null,
            ),
          } satisfies Dto<typeof AdminFeedDto>,
        };
      },
    },
  ];
}

// ── Admin: analytics, coins, reviews, bulk quotes ─────────────────────────────────────────────────────────────

/** The days an answer is about: what was asked for, or a preset of the visitors report that ends today. */
function askedDays(query: URLSearchParams): string[] {
  const today = new Date(NOW + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const preset = { today: 1, yesterday: 1, '7d': 7, '30d': 30 }[query.get('range') ?? ''];
  const to = query.get('to') ?? (query.get('range') === 'yesterday' ? addDays(today, -1) : today);
  const from = query.get('from') ?? addDays(to, 1 - (preset ?? 30));
  const n = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  return Array.from({ length: n }, (_, i) => addDays(from, i));
}

/**
 * Visitors and sign-ins for the days asked: `young` is the live picture of 25 December 2026 (19 accounts, 45 sign-ins, 1,478 page
 * views), `full` a busy month. Days further back count a third less, so the change under the figures has something to say.
 */
function audienceAnswer(mode: string, query: URLSearchParams): Audience {
  const days = askedDays(query);
  const hourly = days.length === 1;
  const past = (days.at(-1) ?? '') < new Date(NOW).toISOString().slice(0, 10);
  const none = mode === 'empty';
  const young = mode === 'young';
  const n = (little: number, busy: number) =>
    none ? 0 : Math.round((young ? little : busy) * (past ? 0.66 : 1) * (hourly ? 0.1 : 1));
  const keys = hourly ? Array.from({ length: 24 }, (_, h) => String(h)) : days;
  return {
    range: query.get('range') === '30d' ? '30d' : 'custom',
    from: days[0] ?? '',
    to: days.at(-1) ?? '',
    bucket: hourly ? 'hour' : 'day',
    totals: {
      visitors: n(212, 5_400),
      pageViews: n(1_478, 48_210),
      newVisitors: n(150, 3_900),
      returningVisitors: n(62, 1_500),
      signIns: n(45, 940),
      signedInUsers: n(21, 610),
      signUps: n(19, 312),
      activeUsers: none ? 0 : n(12, 480),
    },
    signInsByRole: none
      ? []
      : [
          { role: 'customer', signIns: n(31, 700), users: n(15, 480) },
          { role: 'mechanic', signIns: n(9, 160), users: n(4, 90) },
          { role: 'staff', signIns: n(5, 80), users: 2 },
        ],
    series: keys.map((key, i) => ({
      key,
      visitors: none ? 0 : young ? ([4, 9, 6, 11, 3, 8, 12][i % 7] ?? 0) : 150 + ((i * 37) % 90),
      signIns: none ? 0 : young ? ([1, 0, 3, 2, 0, 1, 3][i % 7] ?? 0) : 20 + ((i * 11) % 18),
      signUps: none ? 0 : young ? ([1, 0, 1, 0, 0, 2, 0][i % 7] ?? 0) : 6 + ((i * 5) % 9),
    })),
    topPages: none
      ? []
      : [
          { path: '/', views: n(420, 9_100), visitors: n(160, 3_800) },
          { path: '/shop', views: n(310, 8_400), visitors: n(120, 3_100) },
          { path: '/mechanics', views: n(96, 2_050), visitors: n(41, 900) },
        ],
    sources: none
      ? []
      : [
          { group: 'direct', source: null, visitors: n(118, 2_600) },
          { group: 'search', source: 'google.com', visitors: n(64, 1_900) },
          { group: 'social', source: 'instagram.com', visitors: n(21, 700) },
          { group: 'whatsapp', source: null, visitors: n(9, 200) },
        ],
  };
}

/** The dashboard of the same days: not one order, a few product pages looked at. */
function youngDashboard(query: URLSearchParams): Dto<typeof AnalyticsDashboardDto> {
  const days = askedDays(query);
  return {
    range: { from: days[0] ?? '', to: days.at(-1) ?? '', days: days.length },
    city: null,
    cities: [{ code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' }],
    traffic: {
      visitors: 212,
      sessions: 340,
      productViews: 388,
      searches: 27,
      cartVisitors: 6,
      checkoutVisitors: 1,
    },
    kpis: {
      ordersPlaced: 0,
      gmvPaise: 0,
      aovPaise: null,
      codOrders: 0,
      onlineOrders: 0,
      paymentsNotCompleted: 0,
      cancelled: 0,
      cancelReasons: [],
      rejected: 0,
      rejectReasons: [],
      customers: 0,
      newCustomers: 0,
      repeatCustomers: 0,
      serviceRequests: 0,
      bookingsConfirmed: 0,
      bookingsCompleted: 0,
      bookingsCancelled: 0,
      offersAnswered: 0,
      offersAccepted: 0,
      medianSecondsToAccept: null,
    },
    daily: days.map((date) => ({ date, visitors: 7, orders: 0, gmvPaise: 0, bookings: 0 })),
    funnel: [
      { step: 'product_view', count: 94 },
      { step: 'add_to_cart', count: 6 },
      { step: 'checkout_started', count: 1 },
      { step: 'order_placed', count: 0 },
      { step: 'order_delivered', count: 0 },
    ],
    topViewed: [
      {
        slug: 'castrol-activ-4t-20w40-900ml',
        name: 'Castrol Activ 4T 20W-40 900 ml',
        nameHi: 'कैस्ट्रॉल एक्टिव',
        views: 41,
      },
    ],
    topOrdered: [],
    topSearches: [{ query: 'engine oil', count: 9, matches: true }],
    areas: [],
    shops: [],
    workshops: [],
  };
}

function analyticsMocks(): Mock[] {
  const day = (i: number) => new Date(NOW - (29 - i) * 86_400_000).toISOString().slice(0, 10);
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/admin\/overview$/,
      schema: AdminOverviewDto,
      reply: ({ c }) => ({
        body: {
          ordersNeedRouting: 3,
          ordersAwaitingShop: 2,
          ordersInProgress: 9,
          servicesNeedRouting: 1,
          ticketsOpen: 4,
          reviewsPending: 5,
          applicationsPending: 2,
          priceRequestsPending: 1,
          refundsWaiting: 3,
          refundsNeedChecking: 1,
          roadsideNeedDispatch: 2,
          codRequestsPending: 2,
          quotesWaiting: 1,
          workshopChangesPending: 1,
          workshopsToFinish: 1,
          verificationsPending: 3,
          networkReportsOpen: 2,
          recordFlagsOpen: 1,
          signupsUnfinished: 4,
          ordersToday: 12,
          gmvTodayPaise: 4_589_900,
          homeToday: true,
          analyticsGlance: c.state.analytics !== 'before',
        } satisfies Dto<typeof AdminOverviewDto>,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/analytics\/audience$/,
      schema: AudienceDto,
      reply: ({ c, query }): Reply => {
        const mode = c.state.analytics ?? 'full';
        if (mode === 'city-scoped') return { status: 403, code: 'ALL_CITIES_REQUIRED' };
        if (mode === 'error') return { status: 503, code: 'QUERY_TIMEOUT' };
        return { body: audienceAnswer(mode, query) };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/analytics\/dashboard$/,
      schema: AnalyticsDashboardDto,
      reply: ({ c, query }): Reply => {
        const mode = c.state.analytics ?? 'full';
        if (mode === 'error') return { status: 503, code: 'QUERY_TIMEOUT' };
        if (mode === 'young') return { body: youngDashboard(query) };
        const full = mode === 'full' || mode === 'long-text' || mode === 'before';
        const name = mode === 'long-text' ? loc(c) : 'Castrol Activ 4T 20W-40 900 ml';
        const n = (v: number) => (full ? v : 0);
        return {
          body: {
            range: { from: query.get('from') ?? day(0), to: query.get('to') ?? day(29), days: 30 },
            city: null,
            cities: [{ code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' }],
            traffic:
              mode === 'city-scoped'
                ? null
                : {
                    visitors: n(5_400),
                    sessions: n(7_100),
                    productViews: n(21_000),
                    searches: n(1_900),
                    cartVisitors: n(640),
                    checkoutVisitors: n(310),
                  },
            kpis: {
              ordersPlaced: n(180),
              gmvPaise: n(52_890_000),
              aovPaise: full ? 293_833 : null,
              codOrders: n(70),
              onlineOrders: n(110),
              paymentsNotCompleted: n(14),
              cancelled: n(9),
              cancelReasons: full
                ? [
                    { code: 'changed_mind', count: 6 },
                    { code: 'wrong_item', count: 3 },
                  ]
                : [],
              rejected: n(4),
              rejectReasons: full ? [{ code: 'out_of_stock', count: 4 }] : [],
              customers: n(150),
              newCustomers: n(90),
              repeatCustomers: n(30),
              serviceRequests: n(44),
              bookingsConfirmed: n(31),
              bookingsCompleted: n(22),
              bookingsCancelled: n(5),
              offersAnswered: n(190),
              offersAccepted: n(171),
              medianSecondsToAccept: full ? 540 : null,
            },
            daily: Array.from({ length: 30 }, (_, i) => ({
              date: day(i),
              visitors: mode === 'city-scoped' ? null : n(150 + i * 3),
              orders: n(4 + (i % 7)),
              gmvPaise: n(1_200_000 + i * 20_000),
              bookings: n(i % 3),
            })),
            funnel: [
              { step: 'product_view', count: n(5_400) },
              { step: 'add_to_cart', count: n(640) },
              { step: 'checkout_started', count: n(310) },
              { step: 'order_placed', count: n(180) },
              { step: 'order_delivered', count: n(160) },
            ],
            topViewed:
              mode === 'city-scoped'
                ? null
                : full
                  ? [{ slug: 'castrol-activ-4t-20w40-900ml', name, nameHi: 'कैस्ट्रॉल एक्टिव', views: 920 }]
                  : [],
            topOrdered: full
              ? [{ slug: 'castrol-activ-4t-20w40-900ml', name, nameHi: null, orders: 61, units: 88 }]
              : [],
            topSearches:
              mode === 'city-scoped'
                ? null
                : full
                  ? [
                      { query: 'engine oil', count: 120, matches: true },
                      { query: 'ev charger 22kw', count: 9, matches: false },
                    ]
                  : [],
            areas: full
              ? [
                  {
                    pincode: '492001',
                    locality: 'Shankar Nagar',
                    localityHi: 'शंकर नगर',
                    orders: 40,
                    bookings: 9,
                  },
                ]
              : [],
            shops: full
              ? [
                  {
                    id: SHOP_ID,
                    name: long(c) ? loc(c) : 'Sharma Auto Parts',
                    nameHi: 'शर्मा ऑटो पार्ट्स',
                    offers: 80,
                    accepted: 71,
                    declined: 5,
                    expired: 4,
                    medianSecondsToAccept: 420,
                  },
                ]
              : [],
            workshops: full
              ? [
                  {
                    id: uuid(5),
                    name: 'Telibandha Car Clinic',
                    nameHi: 'तेलीबांधा कार क्लिनिक',
                    requests: 30,
                    confirmed: 22,
                    completed: 18,
                    cancelled: 3,
                    expired: 1,
                    medianMinutesToPropose: 25,
                  },
                ]
              : [],
          } satisfies Dto<typeof AnalyticsDashboardDto>,
        };
      },
    },
  ];
}

function coinsMocks(): Mock[] {
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/admin\/coins\/activity$/,
      schema: AdminCoinActivityDto,
      reply: ({ c }): Reply => {
        const mode = c.state.coins ?? 'few';
        if (mode === 'error') return { status: 500, code: 'INTERNAL' };
        const kinds = ['earn', 'redeem', 'adjust', 'expire', 'restore'] as const;
        const count = mode === 'none' ? 0 : mode === 'many' ? 20 : 3;
        return {
          body: {
            entries: Array.from({ length: count }, (_, i) => ({
              id: `coin-${String(i)}`,
              userId: uuid(300 + i),
              delta: i % 2 === 0 ? 50 + i : -(20 + i),
              kind: kinds[i % kinds.length] ?? 'earn',
              reasonCode: i % 3 === 0 ? 'order' : null,
              note: mode === 'long-text' ? loc(c) : null,
              orderCode: i % 2 === 0 ? `MD-RPR-2026-HND60${String(i)}` : null,
              createdAt: iso(-i * 90),
              expiresAt: i % 2 === 0 ? iso(60 * 24 * 300) : null,
            })),
            nextCursor: mode === 'many' ? 'next' : null,
          } satisfies Dto<typeof AdminCoinActivityDto>,
        };
      },
    },
  ];
}

/** The catalogue product table (2026-12-14): a few products with and without a photo, a price, Hindi and a live status. */
function adminProductsMocks(c: AuditCase): Mock[] {
  const base = {
    version: 1,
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
  };
  const rows = [
    {
      slug: 'exide-xltz4a',
      brand: 'Exide',
      category: 'batteries',
      name: 'XLTZ4A 12V 3Ah',
      nameHi: 'XLTZ4A 12V 3Ah',
      status: 'live',
      missingHindi: [],
      sku: 'EXI-XLTZ4A',
      mrpFromPaise: 129_900,
      photo: {
        path: '0194f0c0-0000-7000-8000-000000000a01',
        alt: 'Battery',
        width: 800,
        height: 800,
        lqip: null,
        cdn: null,
      },
    },
    {
      slug: 'mrf-zvtv-90-90-17',
      brand: 'MRF',
      category: 'tyres',
      name: long(c) ? loc(c) : 'ZVTV 90/90-17',
      nameHi: null,
      status: 'draft',
      missingHindi: ['name'],
      sku: 'MRF-ZVTV-9090',
      mrpFromPaise: null,
      photo: null,
    },
    {
      slug: 'castrol-activ-4t',
      brand: 'Castrol',
      category: 'lubricants',
      name: 'Activ 4T 20W-40 900 ml',
      nameHi: 'एक्टिव 4T 20W-40 900 ml',
      status: 'live',
      missingHindi: [],
      sku: 'CAS-ACT4T-900',
      mrpFromPaise: 38_500,
      photo: null,
    },
    {
      slug: 'bosch-wiper',
      brand: 'Bosch',
      category: 'accessories',
      name: 'Wiper blade 16 in',
      nameHi: 'वाइपर ब्लेड 16 in',
      status: 'archived',
      missingHindi: [],
      sku: null,
      mrpFromPaise: 24_900,
      photo: null,
    },
  ].map((r) => ({ ...base, ...r }));
  return [
    {
      method: 'GET',
      path: /^\/admin\/catalogue\/products$/,
      schema: AdminProductList,
      reply: (): Reply => ({ body: { items: rows, next: null } satisfies Dto<typeof AdminProductList> }),
    },
  ];
}

function couponsMocks(c0: AuditCase): Mock[] {
  const coupon = (c: AuditCase, i: number, over: Record<string, unknown> = {}) => ({
    id: uuid(800 + i),
    code: `AUDIT${String(10 + i)}`,
    title: long(c) ? loc(c) : 'Festival offer',
    titleHi: long(c) ? loc(c) : 'त्योहार ऑफ़र',
    terms: i % 2 === 0 ? (long(c) ? loc(c) : 'Valid on products only.') : null,
    termsHi: i % 2 === 0 ? (long(c) ? loc(c) : 'केवल उत्पादों पर मान्य।') : null,
    kind: (['percent', 'flat', 'free_shipping'] as const)[i % 3] ?? ('percent' as const),
    value: i % 3 === 0 ? 10 : i % 3 === 1 ? 5_000 : 0,
    minSubtotalPaise: i % 2 === 0 ? 50_000 : 0,
    maxDiscountPaise: i % 3 === 0 ? 20_000 : null,
    startsAt: iso(-60 * 24 * 3),
    endsAt: i % 2 === 0 ? iso(60 * 24 * 20) : null,
    startsAtIst: '2026-11-12T10:00',
    endsAtIst: i % 2 === 0 ? '2026-12-05T10:00' : null,
    usageLimitTotal: i % 2 === 0 ? 200 : null,
    usageLimitPerUser: 1,
    usedCount: i * 4,
    firstOrderOnly: i === 2,
    cityCode: i % 2 === 0 ? 'RPR' : null,
    funder: 'mechdost' as const,
    shop: null,
    shopTerms: null,
    // 2026-11-16: shown on the offers page, applied without a code, limited to a category.
    isPublic: i % 2 === 0,
    autoApply: i === 1,
    category: i === 2 ? { slug: 'tyres', name: 'Tyres', nameHi: 'टायर' } : null,
    active: true,
    pausedReason: null,
    live: true,
    version: 1,
    ...over,
  });
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/catalogue\/categories$/,
      schema: CouponCategoryListDto,
      reply: ({ query }): Reply => ({
        body: {
          categories: [
            { slug: 'tyres', parentSlug: null, name: query.get('locale') === 'hi' ? 'टायर' : 'Tyres' },
            {
              slug: 'batteries',
              parentSlug: null,
              name: query.get('locale') === 'hi' ? 'बैटरी' : 'Batteries',
            },
          ],
        } satisfies Dto<typeof CouponCategoryListDto>,
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/coupons\/[0-9a-f-]{36}\/usage$/,
      schema: CouponUsageReportDto,
      reply: ({ c }): Reply => {
        const empty = c.state.usage === 'empty';
        return {
          body: {
            couponId: uuid(800),
            code: 'AUDIT10',
            totals: empty
              ? { orders: 0, released: 0, uses: 0, discountPaise: 0, uniqueCustomers: 0 }
              : { orders: 14, released: 2, uses: 12, discountPaise: 84_000, uniqueCustomers: 9 },
            days: empty
              ? []
              : [
                  { day: '2026-11-15', orders: 6, released: 1, discountPaise: 36_000, uniqueCustomers: 4 },
                  { day: '2026-11-14', orders: 8, released: 1, discountPaise: 48_000, uniqueCustomers: 6 },
                ],
            nextCursor: null,
          } satisfies Dto<typeof CouponUsageReportDto>,
        };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/coupons$/,
      schema: AdminCouponListDto,
      reply: ({ c }): Reply => {
        const mode = c.state.coupons ?? 'few';
        if (mode === 'error') return { status: 500, code: 'INTERNAL' };
        const count = mode === 'none' ? 0 : mode === 'many' ? 20 : 4;
        return {
          body: {
            coupons: Array.from({ length: count }, (_, i) =>
              coupon(
                c,
                i,
                mode === 'paused' && i === 0
                  ? { active: false, pausedReason: 'Budget used up', live: false }
                  : mode === 'waiting-shop' && i === 0
                    ? {
                        funder: 'shop' as const,
                        kind: 'flat' as const,
                        value: 5_000,
                        maxDiscountPaise: null,
                        shop: { id: uuid(900), name: 'Sharma Auto Parts', nameHi: 'शर्मा ऑटो पार्ट्स' },
                        shopTerms: 'pending' as const,
                        live: false,
                      }
                    : {},
              ),
            ),
            nextCursor: mode === 'many' ? 'next' : null,
          } satisfies Dto<typeof AdminCouponListDto>,
        };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/shops$/,
      schema: AdminShopList,
      reply: () => ({
        body: { items: [adminShopRow(c0, 1)], nextCursor: null } satisfies Dto<typeof AdminShopList>,
      }),
    },
  ];
}

/** "Add workshop" picks its services from this list. */
const serviceTypesMock = (c: AuditCase): Mock => ({
  method: 'GET',
  path: /^\/service-types$/,
  schema: ServiceTypesDto,
  reply: () => ({ body: { services: seedPublicServiceTypes(c.locale), buttonShine: true } }),
});

function reviewsMocks(): Mock[] {
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/admin\/reviews$/,
      schema: AdminReviewsDto,
      reply: ({ c, query }): Reply => {
        const mode = c.state.reviews ?? 'pending';
        if (mode === 'error') return { status: 500, code: 'INTERNAL' };
        const status = (query.get('status') ?? 'pending') as 'pending' | 'approved' | 'hidden';
        const count = mode === 'none' ? 0 : mode === 'many' ? 12 : 2;
        return {
          body: {
            reviews: Array.from({ length: count }, (_, i) => ({
              id: `rv-${String(i)}`,
              targetType: i % 2 === 0 ? ('product' as const) : ('workshop' as const),
              targetSlug: 'castrol-activ-4t-20w40-900ml',
              targetName: mode === 'long-text' ? loc(c) : 'Castrol Activ 4T 20W-40 900 ml',
              rating: (i % 5) + 1,
              body: mode === 'long-text' ? `${LONG_HI} ${LONG_HI}` : 'Good oil, bike runs smoother',
              author: 'Ravi S.',
              status,
              hiddenReason: status === 'hidden' ? ('spam' as const) : null,
              note: null,
              orderCode: 'MD-RPR-2026-HND301',
              serviceCode: null,
              createdAt: iso(-i * 600),
              moderatedAt: status === 'pending' ? null : iso(-i * 300),
              version: 1,
            })),
            nextCursor: null,
          } satisfies Dto<typeof AdminReviewsDto>,
        };
      },
    },
  ];
}

/** Admin -> Content: the eight trust lines, published in both languages (long wording, hidden, or none yet). */
function contentMocks(): Mock[] {
  const KEYS = [
    'trust.homeGenuine',
    'trust.homeBill',
    'trust.homeEstimates',
    'trust.product',
    'trust.checkout',
    'trust.emailFooter',
    'trust.workshop',
    'trust.partner',
  ];
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/admin\/content$/,
      schema: AdminContentList,
      reply: ({ c }): Reply => {
        const mode = c.state.content ?? 'default';
        if (mode === 'error') return { status: 500, code: 'INTERNAL' };
        const value = (locale: 'en' | 'hi') =>
          mode === 'hidden'
            ? '-'
            : `${locale === 'hi' ? LONG_HI : LONG_EN} ${locale === 'hi' ? LONG_HI : LONG_EN}`.slice(0, 140);
        return {
          body: {
            entries:
              mode === 'default'
                ? []
                : KEYS.flatMap((key) =>
                    (['en', 'hi'] as const).map((locale) => ({
                      key,
                      locale,
                      draft: null,
                      published: { value: value(locale), version: 1, publishedAt: iso(-60) },
                    })),
                  ),
          } satisfies Dto<typeof AdminContentList>,
        };
      },
    },
  ];
}

function quotesMocks(): Mock[] {
  const statuses = [
    'open',
    'negotiating',
    'offered',
    'accepted',
    'declined',
    'expired',
    'withdrawn',
  ] as const;
  // The closed views of the desk (closed-state sweep, 2026-12-01): every state the machine ends a quote in but accepted.
  const closedStatuses = ['withdrawn', 'declined', 'expired'] as const;
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/admin\/quotes$/,
      schema: QuotePageDto,
      reply: ({ c }): Reply => {
        const mode = c.state.quotes ?? 'mixed';
        if (mode === 'error') return { status: 500, code: 'INTERNAL' };
        const closedOnly = mode === 'closed';
        const count = mode === 'none' ? 0 : mode === 'one' ? 1 : closedOnly ? 3 : 7;
        return {
          body: {
            items: Array.from({ length: count }, (_, i) => {
              const status = closedOnly
                ? (closedStatuses[i % closedStatuses.length] ?? 'withdrawn')
                : (statuses[i % statuses.length] ?? 'open');
              return {
                code: `QT-RPR-2026-HND70${String(i)}`,
                status,
                cityCode: 'RPR',
                pincode: '492001',
                lines: 3,
                units: 120 + i,
                listTotalPaise: i === 2 ? null : 4_590_000,
                lastMessageAt: iso(-i * 40),
                lastMessageBy: i % 2 === 0 ? ('customer' as const) : ('staff' as const),
                offer:
                  status === 'offered'
                    ? { version: 1, totalPaise: 4_250_000, validUntil: iso(60 * 20), expired: false }
                    : null,
                orderCode: status === 'accepted' ? 'MD-RPR-2026-HND801' : null,
                orderPayment: status === 'accepted' ? { method: 'cod', status: 'cod_pending' } : null,
                createdAt: iso(-i * 300),
                version: 2,
              };
            }),
            nextCursor: null,
          } satisfies Dto<typeof QuotePageDto>,
        };
      },
    },
  ];
}

/**
 * The customer's quote thread (spec 19, 2026-11-16): an offer with the payment choice, an accepted quote whose online
 * order is unpaid ("Pay now") or paid, and a thread with photos and "Seen" marks. One tiny PNG answers the photo URLs.
 */
const QUOTE_PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** The code the API records for each closed state (decline, withdraw, expiry: `QUOTE_*_REASONS`). */
function closedReason(state: 'declined' | 'expired' | 'withdrawn' | null): string | null {
  if (state === 'declined') return 'price_too_high';
  if (state === 'withdrawn') return 'cannot_supply';
  return state === 'expired' ? 'inactive' : null;
}

function quoteThreadMocks(): Mock[] {
  const photo = (n: number) => ({
    id: uuid(700 + n),
    width: 800,
    height: 600,
    thumbUrl: `/quote-photos/${uuid(700 + n)}/thumb?e=9999999999&s=audit`,
    largeUrl: `/quote-photos/${uuid(700 + n)}/large?e=9999999999&s=audit`,
  });
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/quote-photos\//,
      reply: (): Reply => ({ raw: { contentType: 'image/png', base64: QUOTE_PIXEL } }),
    },
    {
      method: 'POST',
      path: /^\/(admin\/)?quotes\/[^/]+\/read$/,
      schema: QuoteReadDto,
      reply: (): Reply => ({ body: { readThrough: null } satisfies Dto<typeof QuoteReadDto> }),
    },
    {
      method: 'GET',
      path: /^\/(admin\/)?quotes\/[^/]+$/,
      schema: QuoteDetailDto,
      reply: ({ c, path }): Reply => {
        // The admin desk reads the same detail for ANY code of its list: with the closed list the state follows the
        // list row (`...HND70<i>` is `closed[i % 3]`), so the opened quote matches the card.
        const rowState = ['withdrawn', 'declined', 'expired'] as const;
        const row = /HND70(\d)$/.exec(path)?.[1];
        const adminClosed =
          c.state.quotes === 'closed' ? (rowState[Number(row ?? 0) % 3] ?? 'withdrawn') : null;
        const mode = c.state.thread ?? adminClosed ?? 'offered';
        if (mode === 'error') return { status: 500, code: 'INTERNAL' };
        const accepted = mode === 'accepted_unpaid' || mode === 'accepted_paid';
        const closedState = mode === 'declined' || mode === 'expired' || mode === 'withdrawn' ? mode : null;
        const photos = mode === 'photos_seen';
        return {
          body: {
            code: path.split('/').pop() ?? 'QT-RPR-2026-HND901',
            status: closedState ?? (accepted ? 'accepted' : 'offered'),
            cityCode: 'RPR',
            pincode: '492001',
            lines: 1,
            units: 120,
            listTotalPaise: 4_590_000,
            lastMessageAt: iso(-30),
            lastMessageBy: 'staff',
            offer: closedState
              ? null
              : { version: 1, totalPaise: 4_250_000, validUntil: iso(60 * 20), expired: false },
            orderCode: accepted ? 'MD-RPR-2026-HND901' : null,
            orderPayment: accepted
              ? { method: 'online', status: mode === 'accepted_paid' ? 'paid' : 'created' }
              : null,
            createdAt: iso(-600),
            version: 3,
            lineItems: [
              {
                lineNo: 1,
                slug: 'audit-product-1',
                sku: 'AUD-0001',
                title: c.locale === 'hi' ? 'ऑडिट इंजन ऑयल 1 L' : 'Audit engine oil 1 L',
                qty: 120,
                listUnitPaise: 38_250,
                mrpPaise: 42_000,
                costPaise: null,
                stock: null,
              },
            ],
            currentOffer: {
              version: 1,
              status: accepted ? 'accepted' : closedState ? 'closed' : 'active',
              lines: [{ lineNo: 1, unitPaise: 35_000 }],
              subtotalPaise: 4_200_000,
              deliveryPaise: 50_000,
              totalPaise: 4_250_000,
              validUntil: iso(60 * 20),
              expired: false,
              terms: null,
              createdAt: iso(-60),
            },
            messages: [
              {
                id: uuid(600),
                from: 'customer',
                body: 'Need 120 for the workshop, delivery by Friday.',
                at: iso(-600),
                attachments: photos ? [photo(1), photo(2)] : [],
                seen: photos,
              },
              {
                id: uuid(601),
                from: 'staff',
                body: 'We can do ₹350 each with free delivery above ₹40,000.',
                at: iso(-30),
                attachments: photos ? [photo(3)] : [],
                seen: false,
              },
            ],
            address: {
              contactName: 'Audit User',
              contactPhone: '+919876543210',
              line1: 'House 12, Pandri',
              landmark: null,
              pincode: '492001',
            },
            reasonCode: closedReason(closedState),
            closingMessage: closedState === 'withdrawn' ? 'We cannot supply this quantity right now.' : null,
          } satisfies Dto<typeof QuoteDetailDto>,
        };
      },
    },
  ];
}

// ── Admin people screens (design 2026-11-15) ──────────────────────────────────────────────────────────────────

const ROLE_NAMES: Readonly<Record<string, string>> = {
  super_admin: 'Super admin',
  ops_manager: 'Operations manager',
  city_manager: 'City manager',
  support_agent: 'Support agent',
  finance: 'Finance',
  catalogue_manager: 'Catalogue manager',
  marketing: 'Marketing',
};
const CITY_ID = uuid(900);

function staffMocks(): Mock[] {
  const member = (
    n: number,
    role: string,
    c: AuditCase,
    extra: Partial<{ self: boolean; phone: boolean }> = {},
  ) => ({
    userId: uuid(100 + n),
    name: long(c) ? loc(c) : `Staff Member ${String(n)}`,
    phoneMasked: '••••••4410',
    emailMasked: 's•••@example.com',
    status: 'active',
    lastSignInAt: extra.phone ? null : iso(-n * 90),
    twoFactor: extra.phone ? ('phone_missing' as const) : ('ready' as const),
    isSelf: extra.self === true,
    grants: [
      {
        grantId: uuid(200 + n),
        role,
        roleName: ROLE_NAMES[role] ?? role,
        cityId: role === 'city_manager' ? CITY_ID : null,
        grantedAt: iso(-60 * 24 * n),
      },
    ],
  });
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/admin\/staff$/,
      schema: StaffListDto,
      reply: ({ c }): Reply => {
        const s = c.state.staff ?? 'several';
        if (s === 'error') return { status: 500, code: 'INTERNAL' };
        const staff =
          s === 'empty'
            ? []
            : s === 'self-only'
              ? [member(1, 'super_admin', c, { self: true })]
              : s === 'phone-missing'
                ? [member(1, 'super_admin', c, { self: true }), member(2, 'marketing', c, { phone: true })]
                : [
                    member(1, 'super_admin', c, { self: true }),
                    member(2, 'city_manager', c),
                    member(3, 'support_agent', c),
                    member(4, 'finance', c),
                  ];
        return {
          body: {
            staff,
            truncated: false,
            roles: Object.entries(ROLE_NAMES).map(([key, name]) => ({
              key,
              name,
              scope: key === 'city_manager' ? ('city' as const) : ('global' as const),
              superAdminOnly: key === 'super_admin' || key === 'finance',
            })),
            cities: [{ id: CITY_ID, code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' }],
          } satisfies Dto<typeof StaffListDto>,
        };
      },
    },
    {
      method: 'POST',
      path: /^\/admin\/staff\/grants$/,
      reply: (): Reply => ({ status: 422, code: 'ROLE_SCOPE' }),
    },
  ];
}

function customerMocks(): Mock[] {
  const id = uuid(300);
  const result = (n: number, c: AuditCase) => ({
    id: uuid(300 + n),
    name: long(c) ? loc(c) : `Asha Verma ${String(n)}`,
    phoneMasked: '••••••4410',
    emailMasked: 'a•••@example.com',
    status: 'active',
    createdAt: iso(-60 * 24 * 30),
  });
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/admin\/customers$/,
      schema: NewestCustomersDto,
      reply: ({ c, query }): Reply => {
        const s = c.state.customers ?? 'newest';
        if (s === 'listerror') return { status: 503, code: 'INTERNAL' };
        const later = query.get('cursor') !== null;
        return {
          body: {
            items:
              s === 'nobody'
                ? []
                : Array.from({ length: later ? 3 : 12 }, (_, i) => ({
                    ...result(i + (later ? 20 : 4), c),
                    name: i === 3 ? null : long(c) ? loc(c) : `Rekha Sahu ${String(i + 1)}`,
                    createdAt: iso(-60 * 9 * (i + 1)),
                    ordered: i === 5,
                  })),
            nextCursor: s === 'nobody' || later ? null : 'next-page',
          } satisfies Dto<typeof NewestCustomersDto>,
        };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/customers\/search$/,
      schema: CustomerSearchDto,
      reply: ({ c }): Reply => {
        const s = c.state.customers ?? 'results';
        if (s === 'error') return { status: 422, code: 'SEARCH_QUERY' };
        return {
          body: {
            kind: 'name' as const,
            results: s === 'none' ? [] : [result(0, c), result(1, c), result(2, c)],
          } satisfies Dto<typeof CustomerSearchDto>,
        };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/customers\/[0-9a-f-]{36}$/,
      schema: CustomerViewDto,
      reply: ({ c }): Reply => {
        const s = c.state.customers ?? 'masked';
        const hidden = s === 'sections-hidden';
        const unmasked = s === 'unmasked';
        return {
          body: {
            profile: {
              id,
              name: long(c) ? loc(c) : 'Asha Verma',
              phone: unmasked ? '+919844444410' : '••••••4410',
              email: unmasked ? 'asha@example.com' : 'a•••@example.com',
              masked: !unmasked,
              phoneVerified: true,
              emailVerified: false,
              status: 'active',
              language: c.locale,
              createdAt: iso(-60 * 24 * 90),
            },
            orders: hidden
              ? null
              : [
                  {
                    code: 'MD-RPR-2026-7K3Q9X-1',
                    status: 'delivered',
                    totalPaise: 124_500,
                    at: iso(-60 * 24 * 3),
                  },
                ],
            serviceRequests: hidden ? null : [],
            tickets: hidden ? null : [{ code: 'REQ-RPR-2026-000A01', status: 'open', at: iso(-60 * 5) }],
            refunds: hidden
              ? null
              : [{ id: uuid(301), amountPaise: 50_000, status: 'processed', at: iso(-60 * 24) }],
            coins: hidden ? null : { balance: 40, lifetimeEarned: 90 },
            consents: [
              { purpose: 'marketing', granted: false, at: iso(-60 * 24) },
              { purpose: 'analytics', granted: true, at: iso(-60 * 48) },
            ],
          } satisfies Dto<typeof CustomerViewDto>,
        };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/customers\/[0-9a-f-]{36}\/blocks$/,
      schema: CustomerBlockList,
      reply: (): Reply => ({ body: { blocks: [] } satisfies Dto<typeof CustomerBlockList> }),
    },
  ];
}

function auditMocks(): Mock[] {
  const row = (n: number, c: AuditCase) => ({
    id: 1000 - n,
    at: iso(-n * 17),
    actorUserId: n % 3 === 0 ? null : uuid(100 + (n % 3)),
    actorName: n % 3 === 0 ? null : long(c) ? loc(c) : `Staff Member ${String(n % 3)}`,
    actorRole: n % 3 === 0 ? 'system' : 'staff',
    action: n % 2 === 0 ? 'role.granted' : 'setting.changed',
    entity: n % 2 === 0 ? 'user_role' : 'setting',
    entityId: n % 2 === 0 ? uuid(200 + n) : 'delivery.free_over_paise',
    reason: n % 2 === 0 ? (long(c) ? loc(c) : 'Joins the support desk') : null,
    before: n % 2 === 0 ? null : { value: 49_900, phone: '••••••4410' },
    after: n % 2 === 0 ? { role: 'support_agent', cityId: null } : { value: 59_900 },
  });
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/admin\/audit$/,
      schema: AuditPageDto,
      reply: ({ c }): Reply => {
        const s = c.state.audit ?? 'rows';
        if (s === 'error') return { status: 422, code: 'AUDIT_FILTER' };
        return {
          body: {
            rows: s === 'empty' ? [] : Array.from({ length: 6 }, (_, i) => row(i + 1, c)),
            nextCursor: s === 'more' ? 'MTAwMA' : null,
          } satisfies Dto<typeof AuditPageDto>,
        };
      },
    },
  ];
}

/** Admin → Exports: the options, the request (done, empty, too large) and the file itself (or an expired link). */
function exportsMocks(): Mock[] {
  const csv = Buffer.from(
    String.fromCharCode(0xfeff) + 'code,placed_at_ist\r\nMD-RPR-2026-ABCDEF,2026-11-15 10:00:00\r\n',
  ).toString('base64');
  return [
    meMock(),
    {
      method: 'GET',
      path: /^\/admin\/exports\/options$/,
      schema: ExportOptionsDto,
      reply: ({ c }): Reply => {
        const s = c.state.exports ?? 'form';
        if (s === 'load-error') return { status: 403, code: 'FORBIDDEN' };
        return {
          body: {
            datasets: s === 'none' ? [] : [...EXPORT_DATASETS],
            cities: [
              { code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' },
              { code: 'BSP', name: 'Bilaspur', nameHi: 'बिलासपुर' },
            ],
            contactsMasked: s !== 'customers-open',
          } satisfies Dto<typeof ExportOptionsDto>,
        };
      },
    },
    {
      method: 'POST',
      path: /^\/admin\/exports$/,
      schema: ExportTicketDto,
      reply: ({ c }): Reply => {
        const s = c.state.exports ?? 'form';
        if (s === 'error-large') return { status: 422, code: 'EXPORT_TOO_LARGE' };
        return {
          body: {
            downloadPath: '/admin/exports/download?t=audit-token-audit-token',
            expiresAt: iso(10),
            fileName: 'mechdost-orders-2026-10-17_to_2026-11-15.csv',
            rowCount: s === 'done-empty' ? 0 : 1,
            masked: false,
          } satisfies Dto<typeof ExportTicketDto>,
        };
      },
    },
    {
      method: 'GET',
      path: /^\/admin\/exports\/download$/,
      reply: ({ c }): Reply =>
        c.state.exports === 'error-link'
          ? { status: 403, code: 'EXPORT_LINK_EXPIRED' }
          : { raw: { contentType: 'text/csv; charset=utf-8', base64: csv } },
    },
  ];
}

// ── Registry ───────────────────────────────────────────────────────────────────────────────────────────────────

/** The mocks of one audit case: its screen's endpoints, plus `/me`. Unmocked calls fail the case. */
export function mocksFor(c: AuditCase): Mock[] {
  switch (c.code) {
    case 'API-STAFF-MENU':
    case 'API-STAFF-ADMIN':
      // Only `GET /me` is answered: the guard must hold every other admin call back (founder 2026-12-02).
      return [meMock()];
    case 'API-ADM-HOME':
      return homeMocks();
    case 'API-ADM-REFUNDQ':
      return [meMock(), ...refundMocks()];
    case 'API-ORD-REFUNDLINE':
      return [meMock(), orderRefundMock(), orderSavingsMock()];
    case 'API-ORD-CLOSED':
      return [meMock(), orderClosedMock(), orderSavingsMock()];
    case 'API-SHOP-PORTAL':
    case 'API-SHOP-TIER1':
    case 'API-SHOP-OFFERS':
    case 'API-SHOP-TIER2':
      // The portal also loads its performance card and CSV tool: the tier 2 mocks sit under every portal row.
      return [...shopPortalMocks(c), ...tier2PortalMocks()];
    case 'API-SHOP-STOCKSTEP':
    case 'API-SHOP-MASTERDETAIL':
      // The stock and orders tabs of the same portal (batch P, 2026-11-28): the portal's own mocks.
      return [...shopPortalMocks(c), ...tier2PortalMocks()];
    case 'API-WS-CALENDAR':
    case 'API-WS-MASTERDETAIL':
      // The job list answers from the baseline (empty); the strip and calendar read the workshop profile.
      return [meMock(), ...profileMocks(c)];
    case 'API-ACC-DEVICES':
    case 'API-ACC-SECURITY':
      return [meMock(), ...devicesMocks(c)];
    case 'API-ADM-ACCOUNT':
      return myAccountMocks(c);
    case 'API-ADM-APPS-CARDS':
      return [meMock(), ...appsCardsMocks(c)];
    case 'API-ADM-APPS-USTAAD':
      return [meMock(), ...appsUstaadMocks(c)];
    case 'API-SHOP-STAFF':
      return [...shopPortalMocks(c), ...tier2PortalMocks(), ...staffPortalMocks()];
    case 'API-SHOP-SLIP':
      return [meMock(), ...slipMocks()];
    case 'API-ADM-SHOPS':
      return [...adminShopsMocks(), serviceTypesMock(c)];
    case 'API-ADM-QUEUE':
    case 'API-ADM-SIDE':
      return queueMocks();
    case 'API-ADM-ERRORS':
      return errorsMocks();
    case 'API-ADM-USAGE':
      return [meMock(), ...usageMocks(c)];
    case 'ADM-AICOST':
      return aiCostMocks(c);
    case 'ADM-CHATBOT':
      return chatbotMocks(c);
    case 'ASSIST-PANEL':
      return assistantPanelMocks(c);
    case 'API-ADM-GARAGE':
      return [meMock(), ...garageMocks(c)];
    case 'API-ADM-ANALYTICS':
      return analyticsMocks();
    case 'API-ADM-WORKSHOPS':
      return [...analyticsMocks(), ...adminWorkshopAnalyticsMocks(c)];
    case 'API-ADM-GROWTH':
      // The staff member's `/me` (with `analytics:growth`) comes first, so the Growth tab shows.
      return [...growthMocks(c), ...analyticsMocks()];
    case 'API-ADM-LINKS':
      return [...linksMocks(c), ...analyticsMocks()];
    case 'API-ADM-WHATSAPP':
      return [...whatsappMocks(c), ...analyticsMocks()];
    case 'API-ADM-CAMPAIGNS':
      return [...campaignsMocks(c), ...navQuietMocks()];
    case 'API-WS-PERFORMANCE':
      return [...workshopPerformanceMocks(c), ...profileMocks(c)];
    case 'API-ADM-COINS':
      return coinsMocks();
    case 'API-WISHLIST':
      return [meMock(), ...wishlistMocks(c)];
    case 'API-ADM-PHOTOS':
      // The catalogue page also shows the recommendation rules under the queue.
      return [meMock(), ...photoQueueMocks(c), ...adminProductsMocks(c), ...adminRecoMocks(c)];
    case 'API-ADM-COUPONS':
      return couponsMocks(c);
    case 'API-ADM-REVIEWS':
      return reviewsMocks();
    case 'API-QUOTE-THREAD':
      return quoteThreadMocks();
    case 'API-ADM-QUOTES':
      // The closed list opens its first quote: the detail mock of the thread answers the admin path too.
      return [
        ...quotesMocks(),
        ...quoteThreadMocks().filter(
          (m) => m.path.test('/admin/quotes/QT-ANY') || m.path.test('/admin/quotes/QT-ANY/read'),
        ),
      ];
    case 'API-ADM-CONTENT':
      // The trust lines plus the policy editor under them (no policy published: it lists none and no history).
      return [...contentMocks(), ...policyMocks({ ...c, state: { ...c.state, policies: 'none' } }).slice(1)];
    case 'API-ADM-POLICIES':
      return [meMock(), ...policyMocks(c)];
    case 'API-ADM-LAYOUT':
      return [meMock(), ...layoutMocks(c)];
    case 'API-ADM-SETTINGS':
    case 'API-ADM-SETTINGS-HOME':
    case 'API-ADM-SETTINGS-CITY':
    case 'API-ADM-COMPANY':
      // The PIN waiting list sits under Service area on the same screen (design 2026-11-15 item 7).
      return [meMock(), ...settingsMocks(c), ...demandMocks(c)];
    case 'API-ADM-DEMAND':
      return [meMock(), ...settingsMocks(c), ...demandMocks(c)];
    case 'API-ACC-PRIVACY':
      return privacyMocks(c);
    case 'API-ACC-NOTIFYME':
      return notifyMeMocks(c);
    case 'API-ADM-RECO':
      return adminRecoMocks(c);
    case 'API-ADM-USTAAD':
    case 'API-ADM-USTAAD-CONSOLE':
      return [meMock(), ...ustaadAdminMocks(c)];
    case 'API-USTAAD-FEED':
      return ustaadFeedMocks();
    case 'API-USTAAD-PROFILE':
      return ustaadProfileMocks();
    case 'API-USTAAD-ME':
    case 'API-USTAAD-THEME':
      return ustaadMeMocks();
    case 'API-USTAAD-MESSAGES':
      return ustaadMessagesMocks();
    case 'API-USTAAD-THREAD':
      return ustaadThreadMocks();
    case 'API-USTAAD-NETWORK':
      return ustaadNetworkMocks();
    case 'API-USTAAD-DISCOVER':
      return ustaadDiscoverMocks();
    case 'API-USTAAD-DISCOVER-SUGGEST':
      return ustaadDiscoverSuggestMocks();
    case 'API-USTAAD-CREATE':
      return ustaadCreateMocks();
    case 'API-USTAAD-STORY-VIEWER':
      return ustaadStoryViewerMocks();
    case 'API-USTAAD-ASK':
      return ustaadAskMocks(c);
    case 'API-USTAAD-LEARN':
      return ustaadLearnMocks();
    case 'API-USTAAD-LEADERBOARD':
      return ustaadLeaderboardMocks();
    case 'API-USTAAD-MONTH':
      return ustaadMonthMocks();
    case 'API-USTAAD-JOBS':
      return ustaadJobsMocks();
    case 'API-USTAAD-SAVED':
      return ustaadSavedMocks();
    case 'API-USTAAD-ORDERS':
      return ustaadOrdersMocks();
    case 'API-USTAAD-SERVICES':
      return ustaadServicesMocks();
    case 'API-USTAAD-MY-POSTS':
      return ustaadMyPostsMocks();
    case 'API-USTAAD-MY-REACTIONS':
      return ustaadMyReactionsMocks();
    case 'API-USTAAD-JOIN':
      return ustaadJoinMocks();
    case 'API-USTAAD-WELCOME':
      return ustaadWelcomeMocks();
    case 'API-USTAAD-ATTEST':
      return ustaadAttestMocks();
    case 'API-USTAAD-PARTNERS-STATUS':
      return ustaadPartnersStatusMocks();
    case 'API-USTAAD-TEASER':
      return ustaadTeaserMocks();
    case 'API-USTAAD-POST-SHEETS':
      return ustaadPostSheetsMocks();
    case 'API-USTAAD-STAFF-SHEET': {
      // Founder 2026-12-02: a staff session loads the staff caps and the panel's item status; a member must not
      // call either (an unmocked call fails the case, and the hook asserts no staff element is rendered).
      const page = c.state.surface === 'profile' ? ustaadProfileMocks() : ustaadPostSheetsMocks();
      return c.auth === 'admin' ? [meMock(), ...ustaadStaffViewMocks(), ...page] : page;
    }
    case 'API-USTAAD-STAFF-READ': {
      // Q-U-STAFF1: the reader's /ustaad/me answer comes first (first match wins), then the page's own mocks.
      const page =
        c.state.surface === 'profile'
          ? ustaadProfileMocks()
          : c.state.surface === 'feed'
            ? ustaadFeedMocks()
            : ustaadPostSheetsMocks();
      return [
        ustaadStaffReaderMeMock(),
        ustaadStaffReaderCitiesMock(),
        meMock(),
        ...ustaadStaffViewMocks(),
        ...page,
      ];
    }
    case 'API-USTAAD-TAG-SAVED':
      return ustaadTagSavedMocks();
    case 'API-SVC-HOMEFIND':
    case 'API-WS-VERIFIED-SINCE':
      return homeFinderMocks(c);
    // The Workshops tab since 2026-12-25: nothing near the PIN opens the pop-up from the empty state, a list from the card.
    case 'API-WS-PICKER':
    case 'API-WS-CHOOSE':
      return [
        {
          method: 'POST',
          path: /^\/service-requests$/,
          schema: ServiceRequestCreatedDto,
          reply: (): Reply => ({
            status: 201,
            body: { code: 'SR-RPR-2026-7M2P9X', status: 'needs_routing', version: 1 },
          }),
        },
        ...homeFinderMocks({
          ...c,
          state: { ...c.state, addresses: 'pinned', listing: c.state.choose === 'card' ? 'some' : 'none' },
        }),
      ];
    case 'API-ADM-WSLISTING':
      return [...listingJob(LISTING_TURN[c.state.turn ?? 'owner']).mocks, ...adminShopsMocks()];
    case 'API-SVC-HOMEREQ':
      return homeRequestMocks(c);
    case 'API-WS-HOMEJOB':
      return [...homeJobMocks(c), ...profileMocks(c)];
    case 'API-ADM-STAFF':
      return staffMocks();
    case 'API-ADM-CUSTOMERS':
      return customerMocks();
    case 'API-ADM-SIGNUPS':
      return [meMock(), ...signupMocks(c)];
    case 'API-ADM-AUDIT':
      return auditMocks();
    case 'API-ADM-EXPORTS':
      return exportsMocks();
    case 'API-WS-PHOTOS':
      return [...workshopPhotoMocks(c), ...profileMocks(c)];
    case 'API-WS-LISTING':
    case 'API-WS-MYWORKSHOP':
      return myWorkshopMocks(c);
    case 'API-SVC-RESCHEDULE':
      return homeRequestMocks(c);
    case 'API-SVC-PAYBILL':
      // The request page also lists the request's photos (the bill's own detail mock stays first).
      return [...billPayMocks(c), ...customerPhotoMocks(c).filter((m) => String(m.path).includes('photos'))];
    case 'API-ADM-SVCROUTE':
      return adminRoutingMocks(c);
    case 'API-SVC-PHOTOS':
      return customerPhotoMocks(c);
    case 'API-PDP-GALLERY':
    case 'API-PDP-PRICE-HISTORY': // the audit products 0-4 carry photos too
      return [meMock(), ...productPhotoMocks(c)];
    case 'API-SHOP-PICTURES':
      return [meMock(), ...shopPictureMocks(c)];
    case 'API-ACC-SUPPORT':
      return accountSupportMocks(c);
    case 'API-ADM-SUPPORT':
    case 'API-ADM-SUPPORT-TOOLS':
      return adminSupportMocks(c);
    case 'API-ACC-DELETION':
      return accountDeletionMocks(c);
    case 'RSA-TRACK':
    case 'API-RSA-CLOSED':
      return [meMock(), ...roadsideTrackMocks()];
    case 'API-GUEST-SUPPORT':
      return [];
    case 'API-USTAAD-ENTRY':
      return ustaadEntryMocks();
    case 'API-MECHANIC-APPLY':
      return mechanicApplyMocks();
    case 'API-VEHICLE-PICKER':
      return [roleMock(c), ...vehiclePickerMocks(c)];
    case 'API-VEHICLE-ADMIN':
      // The catalogue page also loads its product list and the recommendation rules under the vehicles panel.
      return [meMock(), ...vehicleAdminMocks(c), ...adminRecoMocks(c)];
    case 'API-USTAAD-PREVIEW':
      return []; // static placeholder: it asks the API for nothing
    default:
      // Navigation rows: the bar is under test; the screen behind it answers "not mocked" (see `mock-api.ts`).
      return [meMock()];
  }
}
