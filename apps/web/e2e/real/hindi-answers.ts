/**
 * Records for the Hindi crawl that the UI audit keeps empty or does not have: a customer's orders, refunds, quotes, coins and
 * alerts, a filled cart, one question and one job of the Mechanic Network. Every body is parsed with the shared schema of the
 * screen, and texts the API gives in the reader's language are Hindi here, as `packages/db` sends them. Only answers, no rules.
 */
import { CartDto, CartUnchangedDto } from '@mechdost/shared/cart-api';
import { CheckoutQuoteDto, MyOrderDto, MyOrdersDto } from '@mechdost/shared/checkout-api';
import { CoinLedgerDto, MyCoinsDto } from '@mechdost/shared/coins-api';
import { CouponPreviewDto } from '@mechdost/shared/coupon-api';
import { AlertListDto, AlertStateDto } from '@mechdost/shared/engagement';
import { PincodePlace } from '@mechdost/shared/geo-api';
import { NoticePageDto } from '@mechdost/shared/notice-api';
import { QuotePageDto, QuoteRulesDto } from '@mechdost/shared/quote-api';
import { MyRefundPageDto } from '@mechdost/shared/refunds-api';
import { JobDto, MyLocationDto, ZoneDto } from '@mechdost/shared/ustaad/dto/local';
import { StandingDto } from '@mechdost/shared/ustaad/dto/moderation';
import { QuestionDetailDto } from '@mechdost/shared/ustaad/dto/qa';
import { WorkshopPathDto } from '@mechdost/shared/ustaad/dto/verification';
import type { RoadsideMechanicOverview, RoadsideQueueItem } from '../../src/lib/roadside.ts';
import { auditProductName, auditSlug } from '../state-audit/api-mode/audit-products.ts';
import type { Mock, Reply } from '../state-audit/api-mode/mock-api.ts';
import { questionStates } from '../state-audit/api-mode/ustaad-ask-fixtures.ts';
import { jobs } from '../state-audit/api-mode/ustaad-member-fixtures.ts';
import { buildCases } from '../state-audit/cases.ts';

const uuid = (n: number) => `0190b000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const get = <S extends { parse(value: unknown): unknown }>(
  path: RegExp,
  schema: S,
  body: ReturnType<S['parse']>,
): Mock => ({ method: 'GET', path, schema, reply: (): Reply => ({ body }) });
/** The API says no to a read (an invitation that does not exist). */
export const missing = (path: RegExp): Mock => ({
  method: 'GET',
  path,
  reply: (): Reply => ({ status: 404, code: 'NOT_FOUND' }),
});

const [anyCase] = buildCases();
if (!anyCase) throw new Error('no audit case');
const HINDI = { ...anyCase, locale: 'hi' as const, state: { employer: 'verified' } };

const TITLE = `Castrol ${auditProductName(0, 'hi')}`;
const PRICE = 89_900;
const COD = { paymentMethod: 'cod', paymentStatus: 'cod_pending' };

/** One order of the customer, on its way: the page shows the code to give to the person at the door. */
export const orderOnItsWay = get(/^\/orders\/[^/]+$/, MyOrderDto, {
  code: 'MD-RPR-2026-HND501',
  placedAt: ago(600),
  totalPaise: PRICE,
  placedTotalPaise: PRICE,
  ...COD,
  business: null,
  coins: null,
  orders: [
    {
      code: 'MD-RPR-2026-HND501-1',
      status: 'out_for_delivery',
      version: 4,
      totalPaise: PRICE,
      shippingPaise: 0,
      seller: null,
      items: [{ title: TITLE, sku: 'AUDIT-1', qty: 1, unitPaise: PRICE, totalPaise: PRICE }],
      timeline: ['placed', 'confirmed', 'packed', 'out_for_delivery'].map((status, i) => ({
        status,
        at: ago(600 - i * 100),
      })),
      message: null,
      deliveryCode: '4821',
      canCancel: false,
      refunds: [],
      delivery: {
        stage: 'picked_up',
        agentFirstName: 'Sunil',
        vehicleType: 'bike',
        failReason: null,
        canRate: false,
        rating: null,
      },
    },
  ],
});

/** The same order a minute after it was placed: `?new=1` opens the receipt. */
export const orderJustPlaced = get(/^\/orders\/[^/]+$/, MyOrderDto, {
  code: 'MD-RPR-2026-HND502',
  placedAt: ago(1),
  totalPaise: PRICE,
  placedTotalPaise: PRICE,
  ...COD,
  business: null,
  coins: null,
  orders: [
    {
      code: 'MD-RPR-2026-HND502-1',
      status: 'awaiting_routing',
      version: 1,
      totalPaise: PRICE,
      shippingPaise: 0,
      seller: null,
      items: [{ title: TITLE, sku: 'AUDIT-1', qty: 1, unitPaise: PRICE, totalPaise: PRICE }],
      timeline: [{ status: 'placed', at: ago(1) }],
      message: null,
      deliveryCode: null,
      canCancel: false,
      refunds: [],
      delivery: null,
    },
  ],
});

/** The order list: one delivered (order again is offered), one on its way, one cancelled. */
export const orderList = get(/^\/orders$/, MyOrdersDto, {
  orders: (['delivered', 'out_for_delivery', 'cancelled'] as const).map((status, i) => ({
    code: `MD-RPR-2026-HND51${String(i)}`,
    placedAt: ago(1_000 * (i + 1)),
    totalPaise: PRICE,
    placedTotalPaise: PRICE,
    ...COD,
    savingsPaise: 10_000,
    orders: [{ code: `MD-RPR-2026-HND51${String(i)}-1`, status, totalPaise: PRICE }],
  })),
  nextCursor: null,
});

export const refundList = get(/^\/me\/refunds$/, MyRefundPageDto, {
  refunds: (['completed', 'sent', 'requested'] as const).map((stage, i) => ({
    id: uuid(10 + i),
    target: { kind: 'order' as const, code: `MD-RPR-2026-HND52${String(i)}` },
    amountPaise: PRICE,
    reasonCode: 'order_rejected' as const,
    method: 'original' as const,
    stage,
    requestedAt: ago(9_000),
    approvedAt: stage === 'requested' ? null : ago(8_000),
    sentAt: stage === 'requested' ? null : ago(7_000),
    completedAt: stage === 'completed' ? ago(3_000) : null,
    providerRefundId: stage === 'completed' ? 'rfnd_AuditDone0001' : null,
  })),
  nextCursor: null,
});

export const quoteList = get(/^\/quotes$/, QuotePageDto, {
  items: [
    {
      code: 'QT-RPR-2026-HND901',
      status: 'offered',
      cityCode: 'RPR',
      pincode: '492001',
      lines: 1,
      units: 40,
      listTotalPaise: 40 * PRICE,
      lastMessageAt: ago(60),
      lastMessageBy: 'staff',
      offer: { version: 1, totalPaise: 36 * PRICE, validUntil: ago(-2_000), expired: false },
      orderCode: null,
      orderPayment: null,
      createdAt: ago(3_000),
      version: 3,
    },
  ],
  nextCursor: null,
});

export const quoteRules = get(/^\/quotes\/rules$/, QuoteRulesDto, {
  minUnits: 10,
  maxLines: 20,
  maxQty: 999,
  openLimit: 5,
  open: 0,
});

/** 250 coins with something earned, used and waiting. */
export const coins: Mock[] = [
  get(/^\/me\/coins$/, MyCoinsDto, {
    balance: 250,
    lifetimeEarned: 300,
    pendingCoins: 20,
    pending: [
      {
        id: uuid(20),
        source: 'order',
        coins: 20,
        orderCode: 'MD-RPR-2026-HND510',
        availableAt: ago(-5_000),
      },
    ],
    nextExpiry: { coins: 50, at: ago(-40_000) },
    rules: {
      coinValuePaise: 100,
      maxRedeemBp: 2000,
      minOrderPaise: 50_000,
      expiryDays: 365,
      unlockDays: 7,
      earnOrderBp: 100,
      firstOrderBonus: 50,
      workshopBookingBonus: 25,
      workshopRewardMinBillPaise: 100_000,
      workshopRewardCooldownDays: 30,
    },
  }),
  get(/^\/me\/coins\/ledger$/, CoinLedgerDto, {
    entries: [
      { id: uuid(21), delta: 300, kind: 'earn' as const, reasonCode: 'order' },
      { id: uuid(22), delta: -50, kind: 'redeem' as const, reasonCode: null },
    ].map((e) => ({
      ...e,
      note: null,
      orderCode: 'MD-RPR-2026-HND510',
      createdAt: ago(9_000),
      expiresAt: null,
    })),
    nextCursor: null,
  }),
];

export const alerts = get(/^\/me\/alerts$/, AlertListDto, {
  alerts: (['price_drop', 'back_in_stock'] as const).map((kind, i) => ({
    id: uuid(30 + i),
    kind,
    status: 'active' as const,
    sku: `AUDIT-${String(i + 1)}`,
    slug: auditSlug(i),
    name: auditProductName(i, 'hi'),
    brand: 'Castrol',
    basePricePaise: kind === 'price_drop' ? PRICE : null,
    createdAt: ago(2_000),
    expiresAt: ago(-100_000),
    firedAt: null,
  })),
  consent: true,
  cartReminders: true,
  reviewRequests: true,
});

/** The page behind "Tell me when the price drops": nothing asked for yet. */
export const alertState = get(/^\/me\/alerts\/state$/, AlertStateDto, {
  enabled: true,
  kind: 'price_drop',
  active: false,
  currentPricePaise: PRICE,
  name: auditProductName(0, 'hi'),
  brand: 'Castrol',
  slug: auditSlug(0),
  dropPercent: 5,
});

/** Two messages, one of them new, in the words the API sends (`notify` of the locale files). */
export const notices = get(/^\/me\/notifications$/, NoticePageDto, {
  notices: [
    {
      kind: 'service.proposed',
      priority: 'action',
      title: 'वर्कशॉप ने समय सुझाया',
      body: 'होम गैराज 1 ने SR-RPR-2026-HND401 के लिए समय और खर्च सुझाया है।',
      link: '/service/SR-RPR-2026-HND401',
    } as const,
    {
      kind: 'order.delivered',
      priority: 'success',
      title: 'ऑर्डर पहुँच गया',
      body: 'MD-RPR-2026-HND510 पहुँचा दिया गया। MechDost से ऑर्डर करने के लिए धन्यवाद।',
      link: '/orders/MD-RPR-2026-HND510',
    } as const,
  ].map((notice, i) => ({
    ...notice,
    id: uuid(60 + i),
    category: 'transactional' as const,
    read: i > 0,
    resolved: false,
    createdAt: ago(200 * (i + 1)),
  })),
  nextCursor: null,
  unread: 1,
});

/** What a form is told about a PIN: the city and the state in the page's language. */
export const pinPlace = get(/^\/geo\/pincode\/\d{6}$/, PincodePlace, {
  pincode: '492099',
  area: 'सरोना',
  city: 'रायपुर',
  state: 'छत्तीसगढ़',
  serviceable: true,
  delivery: { promise: 'local', reason: null, daysMin: 1, daysMax: 1, shippingPaise: 4_900 },
});

const LINE = { sku: 'AUDIT-1', slug: auditSlug(0), qty: 1 };
const filledCart = {
  lines: [{ ...LINE, name: auditProductName(0, 'hi'), brand: 'Castrol', status: 'ok', available: null }],
  dropped: [],
  capped: [],
  version: 3,
};
/** One product in the account's cart, and what the checkout asks about it. */
export const cartWithProduct: Mock[] = [
  pinPlace,
  {
    method: 'POST',
    path: /^\/checkout\/coupon$/,
    schema: CouponPreviewDto,
    reply: () => ({ body: { ok: false, reason: 'not_found', coupon: null } }),
  },
  {
    method: 'GET',
    path: /^\/me\/cart$/,
    schema: { parse: (v) => CartUnchangedDto.safeParse(v).data ?? CartDto.parse(v) },
    reply: ({ query }) => ({
      body: query.get('since') === '3' ? { unchanged: true, version: 3 } : filledCart,
    }),
  },
  { method: 'POST', path: /^\/me\/cart\/merge$/, schema: CartDto, reply: () => ({ body: filledCart }) },
  {
    method: 'POST',
    path: /^\/(?:checkout\/quote|catalogue\/quote|cart\/quote)$/,
    schema: CheckoutQuoteDto,
    reply: () => ({
      body: {
        cityCode: 'RPR',
        deliveryStateCode: '22',
        pincode: '492099',
        lines: [
          {
            ...LINE,
            name: TITLE,
            unitPaise: PRICE,
            mrpPaise: 99_900,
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
            shippingPaise: 4_900,
            freeDeliveryMinPaise: 99_900,
            taxPaise: 0,
            totalPaise: PRICE + 4_900,
            leadDays: 1,
          },
        ],
        subtotalPaise: PRICE,
        shippingPaise: 4_900,
        codFeePaise: 0,
        taxPaise: 0,
        totalPaise: PRICE + 4_900,
        onlineTotalPaise: PRICE + 4_900,
        ok: true,
        cod: { allowed: true, reason: null, capPaise: 500_000 },
      },
    }),
  },
];

// ── Mechanic Network ──────────────────────────────────────────────────────────────────────────────────────────
const question = questionStates(HINDI)[1];
if (!question) throw new Error('no question in the audit answers');
/** An answered question; both texts are the members' own words, the answer in Latin script as they type it. */
export const questionThread = get(/^\/ustaad\/questions\/[^/]+$/, QuestionDetailDto, {
  ...question,
  body: 'Splendor Plus, 40 hazaar km chali hai',
  bodyOriginal: null,
  correction: 'none',
  voiceMediaId: null,
  bestAnswerId: null,
  vehicleModel: 'Splendor Plus',
  can: { answer: true, chooseBest: false },
  answerList: [
    {
      id: uuid(40),
      body: 'Clutch plate ghis gayi hai, pehle adjuster dekho',
      bodyOriginal: null,
      correction: 'none',
      voiceMediaId: null,
      helpfulCount: 2,
      votedByMe: false,
      isBest: false,
      mine: false,
      savedByMe: false,
      author: question.asker,
      parts: [],
      createdAt: ago(300),
    },
  ],
});

export const jobPage: Mock = {
  method: 'GET',
  path: /^\/ustaad\/jobs\/[^/]+$/,
  schema: JobDto,
  reply: () => ({ body: jobs(HINDI)[0] }),
};

export const garagePin: Mock = {
  method: 'GET',
  path: /^\/ustaad\/me\/location$/,
  schema: { parse: (v) => MyLocationDto.parse((v as { location: unknown }).location) },
  reply: () => ({
    body: {
      location: {
        lat: 21.238,
        lng: 81.67,
        accuracyM: 20,
        source: 'gps',
        landmark: null,
        zoneCell: '886189ab1dfffff',
        useForVerify: true,
        countInZone: true,
        shareExact: false,
        exactAudience: 'connections',
        hidden: false,
        verified: false,
        confirmedAt: ago(4_000),
        version: 1,
      },
    },
  }),
};

/** Two parts of the city: one with a number, one with too few mechanics to say it. */
export const zones: Mock = {
  method: 'GET',
  path: /^\/ustaad\/zones$/,
  schema: { parse: (v) => ZoneDto.array().parse((v as { zones: unknown }).zones) },
  reply: () => ({
    body: {
      zones: [
        {
          zoneCell: '886189ab1dfffff',
          center: { lat: 21.238, lng: 81.67 },
          total: { kind: 'exact', value: 24 },
          segments: { '2W': { kind: 'band', value: 5 }, '4W': { kind: 'few' } },
        },
        {
          zoneCell: '886189ab19fffff',
          center: { lat: 21.25, lng: 81.63 },
          total: { kind: 'few' },
          segments: { '2W': { kind: 'few' } },
        },
      ],
    },
  }),
};

/** One post of the member was removed, with the reason and the way to appeal. */
export const standing = get(/^\/ustaad\/me\/standing$/, StandingDto, {
  status: 'active',
  restrictedUntil: null,
  bannedUntil: null,
  restrictedMode: 'none',
  items: [
    {
      reportCode: 'UR-RPR-2026-AAAAA2',
      action: 'remove',
      reasonCode: 'spam',
      days: null,
      at: ago(5_000),
      endsAt: null,
      appeal: 'can',
    },
  ],
});

/** A mechanic who may open a workshop of their own: the application is filled from their card. */
export const ownWorkshop = get(/^\/ustaad\/me\/workshop-path$/, WorkshopPathDto, {
  problem: null,
  minLevel: 'pakka',
  prefill: { name: 'Ramesh Sahu', garageName: null, pincode: '492001', yearsClaimed: 6 },
  existing: null,
});

/** One breakdown nobody has been sent to yet (this screen, too, reads its answer without a shared schema). */
export const roadsideQueue: Mock = {
  method: 'GET',
  path: /^\/admin\/roadside\/queue$/,
  reply: () => ({
    body: [
      {
        code: 'RSA-RPR-2026-DEMO11',
        status: 'requested',
        version: 1,
        vehicleType: '2W',
        problemType: 'flat_tyre',
        pincode: '492001',
        waitingSeconds: 420,
        workshopName: null,
        offerExpiresAt: null,
        attempts: 0,
        disputed: false,
      },
    ] satisfies RoadsideQueueItem[],
  }),
};

/** A mechanic who takes roadside jobs and has none right now (the screen reads this answer without a shared schema). */
export const mechanicRoadside: Mock = {
  method: 'GET',
  path: /^\/mechanic\/roadside$/,
  reply: () => ({
    body: {
      offers: [],
      jobs: [],
      profiles: [
        {
          applicationId: uuid(50),
          name: 'Ramesh Sahu',
          pincode: '492001',
          switchedOn: true,
          standingOk: true,
          enabled: true,
          availableNow: true,
          vehicleTypes: ['2W'],
          problemTypes: ['dead_battery', 'flat_tyre'],
          version: 1,
        },
      ],
    } satisfies RoadsideMechanicOverview,
  }),
};
