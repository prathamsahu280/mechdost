/**
 * Response shapes of the admin analytics routes (`apps/api/src/routes/admin-analytics.ts`, spec 08 "Analytics"), for
 * the website in real sign-in mode to validate what it receives (hard rule 4). Loaded only by the lazy admin screens.
 * Every number is an integer: counts, or money in paise. No personal data: ids, codes, product/shop/workshop names
 * (both languages) and aggregated, scrubbed search phrases searched by at least two visitors.
 */
import { z } from 'zod';

const Count = z.number().int().min(0);
const Paise = z.number().int().min(0);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Named = { name: z.string(), nameHi: z.string().nullable() };

export const ANALYTICS_FUNNEL_STEPS = [
  'product_view',
  'add_to_cart',
  'checkout_started',
  'order_placed',
  'order_delivered',
] as const;

const ReasonCount = z.object({ code: z.string(), count: Count });

/**
 * Site traffic from the first-party event store. Web events carry no city yet, so traffic is site-wide and returned
 * only to staff whose analytics grant covers every city; it is null for city-scoped staff.
 */
export const AnalyticsTrafficDto = z.object({
  visitors: Count,
  sessions: Count,
  productViews: Count,
  searches: Count,
  /** Visitors who added something to the cart / started checkout (distinct visitor ids). */
  cartVisitors: Count,
  checkoutVisitors: Count,
});

export const AnalyticsKpisDto = z.object({
  /** Checkouts that became orders: cash on delivery, or online and paid. */
  ordersPlaced: Count,
  /** Value of order parts not cancelled or rejected (paise). */
  gmvPaise: Paise,
  /** GMV ÷ orders with at least one part still live; null without such orders. */
  aovPaise: Paise.nullable(),
  codOrders: Count,
  onlineOrders: Count,
  /** Online checkouts whose payment never completed (not orders). */
  paymentsNotCompleted: Count,
  /** Order parts (one per shop) cancelled or rejected, with their reason codes, most frequent first. */
  cancelled: Count,
  cancelReasons: z.array(ReasonCount),
  rejected: Count,
  rejectReasons: z.array(ReasonCount),
  customers: Count,
  /** Customers whose first order ever is in the range. */
  newCustomers: Count,
  /** Customers in the range with more than one order up to its end. */
  repeatCustomers: Count,
  serviceRequests: Count,
  /** Service requests that reached "confirmed" or later / were paid or completed / were cancelled or rejected. */
  bookingsConfirmed: Count,
  bookingsCompleted: Count,
  bookingsCancelled: Count,
  /** Shop offers answered (accepted, declined or timed out) and accepted; median seconds to accept. */
  offersAnswered: Count,
  offersAccepted: Count,
  medianSecondsToAccept: Count.nullable(),
});

export const AnalyticsDayDto = z.object({
  date: Day,
  /** Null when traffic is not available to this staff member. */
  visitors: Count.nullable(),
  orders: Count,
  gmvPaise: Paise,
  bookings: Count,
});

export const AnalyticsDashboardDto = z.object({
  range: z.object({ from: Day, to: Day, days: z.number().int().min(1) }),
  /** The city filter (code) or null for every city in the staff member's scope. */
  city: z.string().nullable(),
  cities: z.array(z.object({ code: z.string(), ...Named })),
  traffic: AnalyticsTrafficDto.nullable(),
  kpis: AnalyticsKpisDto,
  daily: z.array(AnalyticsDayDto),
  /** Steps in order; the first three are distinct visitors (traffic), the last two orders. */
  funnel: z.array(z.object({ step: z.enum(ANALYTICS_FUNNEL_STEPS), count: Count })),
  topViewed: z.array(z.object({ slug: z.string(), ...Named, views: Count })).nullable(),
  topOrdered: z.array(z.object({ slug: z.string(), ...Named, orders: Count, units: Count })),
  /** `matches` = the live catalogue has a product for the phrase now (false = a gap to fill). */
  topSearches: z.array(z.object({ query: z.string(), count: Count, matches: z.boolean() })).nullable(),
  areas: z.array(
    z.object({
      pincode: z.string(),
      locality: z.string().nullable(),
      localityHi: z.string().nullable(),
      orders: Count,
      bookings: Count,
    }),
  ),
  shops: z.array(
    z.object({
      id: z.string(),
      ...Named,
      offers: Count,
      accepted: Count,
      declined: Count,
      expired: Count,
      medianSecondsToAccept: Count.nullable(),
    }),
  ),
  workshops: z.array(
    z.object({
      id: z.string(),
      ...Named,
      requests: Count,
      confirmed: Count,
      completed: Count,
      cancelled: Count,
      /** Requests this workshop let time out (acceptance timeout) in the range; counts against its score. */
      expired: Count,
      medianMinutesToPropose: Count.nullable(),
    }),
  ),
});
export type AnalyticsDashboard = z.infer<typeof AnalyticsDashboardDto>;

/**
 * Live work queues for the admin Overview. A count is null when the staff member lacks the permission that reads
 * that queue; counts are limited to the staff member's cities.
 */
export const AdminOverviewDto = z.object({
  ordersNeedRouting: Count.nullable(),
  ordersAwaitingShop: Count.nullable(),
  ordersInProgress: Count.nullable(),
  servicesNeedRouting: Count.nullable(),
  ticketsOpen: Count.nullable(),
  reviewsPending: Count.nullable(),
  applicationsPending: Count.nullable(),
  priceRequestsPending: Count.nullable(),
  /** Refunds waiting for approval, and refunds that need checking at Razorpay (needs `refunds:read`). */
  refundsWaiting: Count.nullable(),
  refundsNeedChecking: Count.nullable(),
  /** Roadside requests waiting for staff to send a responder (`roadside:read`), for the admin side bar badge. */
  roadsideNeedDispatch: Count.nullable(),
  /** Founder 2026-12-25: more of what waits for a person. Cash-on-delivery requests (`customers:cod_approve`). */
  codRequestsPending: Count.nullable(),
  /** Bulk quotes that wait for our reply (`quotes:negotiate`). */
  quotesWaiting: Count.nullable(),
  /** Workshops' pin and GSTIN changes (`partners:approve`). */
  workshopChangesPending: Count.nullable(),
  /** Approved workshops customers cannot see although their owner is done: staff check the pin, then show them (`partners:approve`). */
  workshopsToFinish: Count.nullable().default(null),
  /** Mechanic Network verification requests whose proofs are complete, for a reviewer to decide (`ustaad:verify`). */
  verificationsPending: Count.nullable(),
  /** Reports of the Mechanic Network to decide, held posts among them; each has a due time (`ustaad:moderate`). */
  networkReportsOpen: Count.nullable(),
  /** Wrong entries customers flagged on their vehicle records (`garage:review`, every city). */
  recordFlagsOpen: Count.nullable(),
  /** Numbers whose sign-up did not finish and nobody has marked as sorted (`signups:follow_up`, every city): a count only. */
  signupsUnfinished: Count.nullable(),
  /** Today (IST): orders placed and their value; null without `analytics:read`. */
  ordersToday: Count.nullable(),
  gmvTodayPaise: Paise.nullable(),
  /**
   * The admin setting `ui.admin_home_today`: the Home of 2026-12-25, or the one before. It travels here because only staff
   * can read this answer, and because Home, the badges and the header chips then change together.
   */
  homeToday: z.boolean(),
  /** The admin setting `ui.admin_analytics_glance`: Analytics as it is since 2026-12-25, or the page before. */
  analyticsGlance: z.boolean(),
});
export type AdminOverview = z.infer<typeof AdminOverviewDto>;

/**
 * Admin Home feed (spec 08 "Admin shell"): the oldest few waiting items per queue, so Home shows what is waiting and for
 * whom. Same scoping as `AdminOverviewDto`: a queue the staff member may not read is null, items are limited to their cities.
 */
export const FEED_LIMIT = 5;
const FeedItem = z.object({
  /** Public code where the entity has one (order, ticket, application, roadside); otherwise the id of the refund or the request. */
  code: z.string(),
  /** When it started waiting (ISO). */
  at: z.string(),
  /** Short facts for the row: kind code, PIN, the order's code for a refund, the workshop's name for its change; never contact details. */
  kind: z.string().nullable(),
  amountPaise: Paise.nullable(),
});
export const AdminFeedDto = z.object({
  orders: z.array(FeedItem).nullable(),
  tickets: z.array(FeedItem).nullable(),
  applications: z.array(FeedItem).nullable(),
  roadside: z.array(FeedItem).nullable(),
  refunds: z.array(FeedItem).nullable(),
  /** Pins and GSTINs workshops asked to change: the records behind `workshopChangesPending`. */
  workshopChanges: z.array(FeedItem).nullable().default(null),
  /** Workshops to check or show: the records behind `workshopsToFinish`, by the workshop's id. */
  workshopsToFinish: z.array(FeedItem).nullable().default(null),
});
export type AdminFeed = z.infer<typeof AdminFeedDto>;

/**
 * What an empty work queue says about itself (spec 08 "Empty queues"): `GET /v1/admin/overview/quiet?queue=`, asked only by a screen
 * that has nothing to show. A time and a count; no code, no name.
 */
export const QUIET_QUEUES = [
  'orders',
  'services',
  'roadside',
  'refunds',
  'support',
  'quotes',
  'reviews',
  'delivery',
] as const;
export type QuietQueueId = (typeof QUIET_QUEUES)[number];
/** The IST days, today included, in which new accounts are counted: the default range of Analytics. */
export const QUIET_ACCOUNT_DAYS = 30;
export const QuietQueueDto = z.object({
  queue: z.enum(QUIET_QUEUES),
  /** When the last one came in, in the staff member's cities; null = there has been none. */
  lastAt: z.string().nullable(),
  /** The tab (`?tab=` code) that last one stands in now; null where the screen has none for it. */
  lastTab: z.string().nullable(),
  /** Accounts opened in the last 30 days; null for staff who may not open the list of customers. */
  newAccounts: Count.nullable(),
});
export type QuietQueue = z.infer<typeof QuietQueueDto>;
