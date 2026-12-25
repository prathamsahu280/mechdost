/**
 * The notice catalogue (spec 10, design 2026-11-15 bell and push): every in-app and push message MechDost sends.
 * SERVER ONLY: it reads the locale files for the default texts, so the website must never import it (the website
 * gets finished texts from the API; its types and limits live in `notice-api.ts`).
 *
 * One definition per kind (a code such as `order.confirmed`): who it is for, its category, the closed list of
 * placeholders its text may use, and the page it opens. Default texts live in the locale files under `notify.*`
 * (hard rule 10); staff can override title and body per language through `notification_templates` rows with the
 * channel `inapp` (the bell) or `push` (the push message; none = the in-app text). Text is rendered when the
 * notice is written, in the recipient's language.
 *
 * What may appear in the text: codes and names the person already sees on the page the notice opens. Never an
 * address, phone, amount or the delivery code (lock-screen rule of the design). Placeholders are therefore a
 * closed list per kind.
 */
import type { EmailTemplateKey } from './email-templates';
import en from './i18n/en.json';
import hi from './i18n/hi.json';
import type { NoticeCategory, NoticeEntityType } from './notice-api';
import { approvalHomeOf, isApprovalKind } from './partner-approval';
import { DIGEST_PARTS, type DigestCounts } from './ustaad/weekly-digest';

/** `member` = an Ustaad Network member (spec 23 § 12). */
export type NoticeAudience = 'customer' | 'partner' | 'staff' | 'member';

export interface NoticeDef {
  category: NoticeCategory;
  entity: NoticeEntityType;
  audience: NoticeAudience;
  /** Placeholders the text may use. */
  text: readonly string[];
  /** Path (no `/hi` prefix) the notice opens. */
  link: (p: Record<string, string>) => string;
}

const enc = encodeURIComponent;
const order = (p: Record<string, string>) => `/orders/${enc(p.orderCode ?? '')}`;
const service = (p: Record<string, string>) => `/service/${enc(p.requestCode ?? '')}`;
const roadside = (p: Record<string, string>) => `/roadside/${enc(p.requestCode ?? '')}`;
const quote = (p: Record<string, string>) => `/quotes/${enc(p.quoteCode ?? '')}`;
const ticket = (p: Record<string, string>) => `/account/support?ticket=${enc(p.ticketCode ?? '')}`;
const at = (path: string) => () => path;
/** The portal home with its "Finish your listing" block; the WhatsApp template carries the same address. */
const LISTING_PATH = '/partner/workshop?listing=finish';
/** A staff notice opens the record it is about (`?open=`, the screen's side panel); without a code, its queue. */
const adminRecord = (path: string, param: string) => (p: Record<string, string>) =>
  p[param] ? `${path}${path.includes('?') ? '&' : '?'}open=${enc(p[param])}` : path;
/** One checkout can have several refunds, so a refund's notice names the refund; one written before 2026-12-25 its order. */
const adminRefund = (path: string) => (p: Record<string, string>) =>
  adminRecord(path, p.refundId ? 'refundId' : 'orderCode')(p);
const ustaadQuestion = (p: Record<string, string>) => `/ustaad/q/${enc(p.questionCode ?? '')}`;
/** The member's standing page (SIM-P19): reason, what is limited and until when, and the one Appeal action. */
const ustaadStanding = () => '/ustaad/me/standing';
const ustaadJob = (p: Record<string, string>) => `/ustaad/jobs/${enc(p.jobCode ?? '')}`;

const product = (p: Record<string, string>) =>
  `/shop/${enc(p.slug ?? '')}?utm_source=notification&utm_medium=inapp&utm_campaign=${enc(p.campaign ?? 'alert')}`;

/** Opens the review form on the order or service page (`REVIEW_REQUEST_PARAM`); the campaign is for the page view. */
const REVIEW_LINK = '?review=bell&utm_source=notification&utm_medium=inapp&utm_campaign=review_request';

const garage = (p: Record<string, string>) =>
  `/account/garage${p.vehicleId ? `?vehicle=${enc(p.vehicleId)}` : ''}`;

const T = 'transactional' as const;
const def = (d: NoticeDef): NoticeDef => d;

export const NOTICE_CATALOGUE = {
  // ----- Customer: orders and money -------------------------------------------------------------------------
  'order.placed': def({
    category: T,
    entity: 'order',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'order.confirmed': def({
    category: T,
    entity: 'order',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'order.out_for_delivery': def({
    category: T,
    entity: 'order',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'order.delivered': def({
    category: T,
    entity: 'order',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'order.cancelled': def({
    category: T,
    entity: 'order',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'order.rejected': def({
    category: T,
    entity: 'order',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'payment.received': def({
    category: T,
    entity: 'order',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'refund.requested': def({
    category: T,
    entity: 'refund',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'refund.processed': def({
    category: T,
    entity: 'refund',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'refund.failed': def({
    category: T,
    entity: 'refund',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'refund.declined': def({
    category: T,
    entity: 'refund',
    audience: 'customer',
    text: ['orderCode'],
    link: at('/support'),
  }),
  // ----- Customer: services, quotes, support ------------------------------------------------------------------
  'service.received': def({
    category: T,
    entity: 'service_request',
    audience: 'customer',
    text: ['requestCode'],
    link: service,
  }),
  // ----- Customer: roadside assistance (spec 22) -------------------------------------------------------------
  'rsa.accepted': def({
    category: T,
    entity: 'rsa_request',
    audience: 'customer',
    text: ['requestCode', 'workshopName'],
    link: roadside,
  }),
  'rsa.arrived': def({
    category: T,
    entity: 'rsa_request',
    audience: 'customer',
    text: ['requestCode', 'workshopName'],
    link: roadside,
  }),
  'rsa.bill_ready': def({
    category: T,
    entity: 'rsa_request',
    audience: 'customer',
    text: ['requestCode'],
    link: roadside,
  }),
  'rsa.refunded': def({
    category: T,
    entity: 'rsa_request',
    audience: 'customer',
    text: ['requestCode'],
    link: roadside,
  }),
  'rsa.offer': def({
    category: T,
    entity: 'rsa_request',
    audience: 'partner',
    text: ['requestCode', 'minutes'],
    link: at('/partner/workshop'),
  }),
  /** The same offer for an individual mechanic (founder 2026-12-10): opens the mechanic's roadside page. */
  'rsa.mechanic_offer': def({
    category: T,
    entity: 'rsa_request',
    audience: 'partner',
    text: ['requestCode', 'minutes'],
    link: at('/partner/mechanic'),
  }),
  'staff.rsa_needs_routing': def({
    category: T,
    entity: 'rsa_request',
    audience: 'staff',
    text: ['requestCode'],
    link: adminRecord('/admin/roadside?tab=queue', 'requestCode'),
  }),
  'staff.rsa_cash': def({
    category: T,
    entity: 'rsa_request',
    audience: 'staff',
    text: ['requestCode'],
    link: at('/admin/roadside'),
  }),
  'service.proposed': def({
    category: T,
    entity: 'service_request',
    audience: 'customer',
    text: ['requestCode', 'workshopName'],
    link: service,
  }),
  'service.confirmed': def({
    category: T,
    entity: 'service_request',
    audience: 'customer',
    text: ['requestCode', 'workshopName'],
    link: service,
  }),
  'service.estimate_ready': def({
    category: T,
    entity: 'service_request',
    audience: 'customer',
    text: ['requestCode'],
    link: service,
  }),
  'service.ready': def({
    category: T,
    entity: 'service_request',
    audience: 'customer',
    text: ['requestCode', 'workshopName'],
    link: service,
  }),
  'service.bill_ready': def({
    category: T,
    entity: 'service_request',
    audience: 'customer',
    text: ['requestCode'],
    link: service,
  }),
  'service.completed': def({
    category: T,
    entity: 'service_request',
    audience: 'customer',
    text: ['requestCode'],
    link: service,
  }),
  'service.cancelled': def({
    category: T,
    entity: 'service_request',
    audience: 'customer',
    text: ['requestCode'],
    link: service,
  }),
  'quote.offer': def({
    category: T,
    entity: 'quote',
    audience: 'customer',
    text: ['quoteCode'],
    link: quote,
  }),
  // "Notify me" for a PIN that was not served (spec 15, design 2026-11-15 item 7): the customer asked for it.
  'account.pin_served': def({
    category: T,
    entity: 'account',
    audience: 'customer',
    text: ['pincode'],
    link: at('/shop'),
  }),
  // Cash on delivery decided by staff (founder ruling 2026-11-26): the account's Payments page explains it.
  'account.cod_approved': def({
    category: T,
    entity: 'account',
    audience: 'customer',
    text: [],
    link: at('/account/payments'),
  }),
  'account.cod_rejected': def({
    category: T,
    entity: 'account',
    audience: 'customer',
    text: [],
    link: at('/account/payments'),
  }),
  'account.cod_revoked': def({
    category: T,
    entity: 'account',
    audience: 'customer',
    text: [],
    link: at('/account/payments'),
  }),
  'quote.expiring': def({
    category: 'reminders',
    entity: 'quote',
    audience: 'customer',
    text: ['quoteCode'],
    link: quote,
  }),
  // My Garage reminders (design 2026-11-29): rules only, sent by the daily sweep; they name the vehicle and the item
  // the person already sees on the Garage page. Opens the vehicle's garage.
  'garage.paper_due': def({
    category: 'reminders',
    entity: 'account',
    audience: 'customer',
    text: ['vehicle', 'item', 'when'],
    link: garage,
  }),
  'garage.part_due': def({
    category: 'reminders',
    entity: 'account',
    audience: 'customer',
    text: ['vehicle', 'item'],
    link: garage,
  }),
  'garage.service_due': def({
    category: 'reminders',
    entity: 'account',
    audience: 'customer',
    text: ['vehicle'],
    link: garage,
  }),
  // Monthly "update your km" (founder 2026-11-30): the last reading is a month old.
  'garage.km_update': def({
    category: 'reminders',
    entity: 'account',
    audience: 'customer',
    text: ['vehicle'],
    link: garage,
  }),
  // Cart reminders and alerts (founder 2026-12-21): only item names the person already sees on the page the notice opens
  // (never a price: lock-screen rule); the email carries the prices. One sender, `repo/engagement-sweep.ts`.
  'cart.reminder': def({
    // A cart reminder is promotional: the bell and push need the marketing consent, the promotional switch and the weekly
    // promotions cap (`queueNotice`), whatever the caller does (security review 2026-12-21).
    category: 'promotional',
    entity: 'account',
    audience: 'customer',
    text: ['names'],
    link: at('/cart?utm_source=notification&utm_medium=inapp&utm_campaign=cart_reminder'),
  }),
  'alert.price_drop': def({
    category: 'reminders',
    entity: 'account',
    audience: 'customer',
    text: ['product'],
    link: product,
  }),
  'alert.back_in_stock': def({
    category: 'reminders',
    entity: 'account',
    audience: 'customer',
    text: ['product'],
    link: product,
  }),
  // One review request per delivered order or paid booking (growth item 10; one sender, `repo/review-requests.ts`): item or workshop
  // names only, never an amount. A reminder about the person's own purchase, not a promotion (decision 2026-12-23).
  'review.order': def({
    category: 'reminders',
    entity: 'order',
    audience: 'customer',
    text: ['names'],
    link: (p) => `${order(p)}${REVIEW_LINK}`,
  }),
  'review.service': def({
    category: 'reminders',
    entity: 'service_request',
    audience: 'customer',
    text: ['workshopName'],
    link: (p) => `${service(p)}${REVIEW_LINK}`,
  }),
  // Staff decisions on an owner's flag (admin My Garage, 2026-11-29): the owner hears the outcome, the workshop hears
  // when one of its entries was voided. Names only the vehicle make and model, never a plate, reading or reason text.
  'garage.flag_kept': def({
    category: T,
    entity: 'account',
    audience: 'customer',
    text: ['vehicle'],
    link: garage,
  }),
  'garage.flag_voided': def({
    category: T,
    entity: 'account',
    audience: 'customer',
    text: ['vehicle'],
    link: garage,
  }),
  // Staff hid the owner's own vehicle photo (Admin → My Garage → Owner photos, 2026-12-08). Names only the vehicle;
  // never the reason code or the note (the owner can ask support).
  'garage.photo_hidden': def({
    category: T,
    entity: 'account',
    audience: 'customer',
    text: ['vehicle'],
    link: garage,
  }),
  'garage.entry_voided': def({
    category: T,
    entity: 'shop',
    audience: 'partner',
    text: ['vehicle'],
    link: at('/partner/workshop'),
  }),
  'ticket.received': def({
    category: T,
    entity: 'ticket',
    audience: 'customer',
    text: ['ticketCode'],
    link: ticket,
  }),
  'ticket.reply': def({
    category: T,
    entity: 'ticket',
    audience: 'customer',
    text: ['ticketCode'],
    link: ticket,
  }),
  'ticket.resolved': def({
    category: T,
    entity: 'ticket',
    audience: 'customer',
    text: ['ticketCode'],
    link: ticket,
  }),
  // ----- Shops and workshops ----------------------------------------------------------------------------------
  'shop.order_routed': def({
    category: T,
    entity: 'order',
    audience: 'partner',
    text: ['orderCode', 'minutes'],
    link: at('/partner/shop'),
  }),
  // An order the shop already accepted was cancelled: do not hand it over (spec 05, live test 2026-11-30).
  'shop.order_cancelled': def({
    category: T,
    entity: 'order',
    audience: 'partner',
    text: ['orderCode'],
    link: at('/partner/shop'),
  }),
  // A booking the workshop holds was cancelled (customer or staff): no work needed (founder 2026-12-01, Q-CS-1).
  'workshop.booking_cancelled': def({
    category: T,
    entity: 'service_request',
    audience: 'partner',
    text: ['requestCode'],
    link: at('/partner/workshop'),
  }),
  'shop.offer_expiring': def({
    category: 'reminders',
    entity: 'order',
    audience: 'partner',
    text: ['orderCode', 'minutes'],
    link: at('/partner/shop'),
  }),
  /**
   * An approved workshop customers cannot see, because its address or its place on the map is missing (founder 2026-12-25). To
   * its owners; opens the "Finish your listing" block. `entity` stays `application`: the listing is the end of joining.
   */
  'workshop.listing_incomplete': def({
    category: T,
    entity: 'application',
    audience: 'partner',
    text: ['workshop'],
    link: at(LISTING_PATH),
  }),
  // Staff looked at the place the owner sent and could not use it; the block says why and takes a new one.
  'workshop.place_declined': def({
    category: T,
    entity: 'application',
    audience: 'partner',
    text: ['workshop'],
    link: at(LISTING_PATH),
  }),
  // Checked and shown: the end of "You will hear from us".
  'workshop.listed': def({
    category: T,
    entity: 'application',
    audience: 'partner',
    text: ['workshop'],
    link: at('/partner/workshop'),
  }),
  // The applicant's own application was approved (founder 2026-12-10): opens the dashboard of the kind (`kindCode`).
  'partner.application_approved': def({
    category: T,
    entity: 'application',
    audience: 'partner',
    text: ['kind', 'applicationCode'],
    link: (p) => approvalHomeOf(p.kindCode ?? ''),
  }),
  // The applicant's own application was not approved (founder 2026-12-22): the reason from its code; opens the apply page again.
  'partner.application_rejected': def({
    category: T,
    entity: 'application',
    audience: 'partner',
    text: ['kind', 'applicationCode', 'reason'],
    link: (p) => `/partners/apply/${isApprovalKind(p.kindCode ?? '') ? (p.kindCode ?? 'seller') : 'seller'}`,
  }),
  'partner.warning': def({
    category: T,
    entity: 'shop',
    audience: 'partner',
    text: [],
    link: at('/partner/shop/numbers'),
  }),
  // ----- Staff (by permission and city, like live pings) ------------------------------------------------------
  'staff.order_needs_routing': def({
    category: T,
    entity: 'order',
    audience: 'staff',
    text: ['orderCode'],
    link: adminRecord('/admin/orders', 'orderCode'),
  }),
  'staff.shop_declined': def({
    category: T,
    entity: 'order',
    audience: 'staff',
    text: ['orderCode'],
    link: adminRecord('/admin/orders', 'orderCode'),
  }),
  'staff.shop_timed_out': def({
    category: T,
    entity: 'order',
    audience: 'staff',
    text: ['orderCode'],
    link: adminRecord('/admin/orders', 'orderCode'),
  }),
  'staff.shop_gave_up': def({
    category: T,
    entity: 'order',
    audience: 'staff',
    text: ['orderCode'],
    link: adminRecord('/admin/orders', 'orderCode'),
  }),
  'staff.partner_whatsapp_off': def({
    category: T,
    entity: 'account',
    audience: 'staff',
    text: ['who'],
    // To that partner in Admin -> Partners (the page ignores the query string today and opens the list).
    link: (p) => `/admin/partners${p.partnerId ? `?partner=${enc(p.partnerId)}` : ''}`,
  }),
  'staff.order_sla_breach': def({
    category: T,
    entity: 'order',
    audience: 'staff',
    text: ['orderCode', 'stage'],
    link: adminRecord('/admin/orders', 'orderCode'),
  }),
  'staff.refund_overdue': def({
    category: T,
    entity: 'refund',
    audience: 'staff',
    text: ['orderCode'],
    link: adminRefund('/admin/refunds?tab=waiting'),
  }),
  'staff.refund_alert': def({
    category: T,
    entity: 'refund',
    audience: 'staff',
    text: ['orderCode'],
    link: adminRefund('/admin/refunds?tab=attention'),
  }),
  'staff.new_application': def({
    category: T,
    entity: 'application',
    audience: 'staff',
    text: [],
    link: at('/admin/applications'),
  }),
  // A workshop's owner asks to move its pin or change its GSTIN: nothing changes until staff decide (spec 07).
  'staff.workshop_change': def({
    category: T,
    entity: 'application',
    audience: 'staff',
    text: ['workshop'],
    link: adminRecord('/admin/partners?tab=changes', 'changeId'),
  }),
  'staff.new_ticket': def({
    category: T,
    entity: 'ticket',
    audience: 'staff',
    text: ['ticketCode'],
    link: adminRecord('/admin/support', 'ticketCode'),
  }),
  // ----- Ustaad Network (spec 23 § 12): names, codes and counts only; links stay inside /ustaad ----------
  'ustaad.question_waiting': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['memberName', 'topic', 'questionCode'],
    link: ustaadQuestion,
  }),
  'ustaad.answer_received': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['memberName', 'questionCode'],
    link: ustaadQuestion,
  }),
  'ustaad.best_answer': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['questionCode'],
    link: ustaadQuestion,
  }),
  'ustaad.reply': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['memberName'],
    link: (p) => (p.postId ? `/ustaad/p/${enc(p.postId)}` : '/notifications'),
  }),
  // Questions that closed for silence (`qa.auto_close_days`, 2026-12-24): one a day at most; one question opens itself.
  'ustaad.questions_closed': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['count', 'days'],
    link: (p) => (p.questionCode ? ustaadQuestion(p) : '/ustaad/ask?filter=mine'),
  }),
  // The weekly summary (`notify.digest`, 2026-12-24): `summary` is the localized list of counts (`ustaadWeeklySummary`).
  'ustaad.weekly_digest': def({
    category: 'reminders',
    entity: 'ustaad',
    audience: 'member',
    text: ['summary'],
    link: at('/ustaad'),
  }),
  'ustaad.likes_digest': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['count'],
    link: at('/ustaad/me'),
  }),
  'ustaad.follow': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['count'],
    link: at('/ustaad/network'),
  }),
  'ustaad.connect_request': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['memberName'],
    link: at('/ustaad/network'),
  }),
  'ustaad.connect_accepted': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['memberName'],
    link: at('/ustaad/network'),
  }),
  'ustaad.message_request': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['memberName'],
    link: at('/ustaad/messages'),
  }),
  'ustaad.message': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['memberName'],
    link: at('/ustaad/messages'),
  }),
  'ustaad.vouch_requested': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['memberName'],
    // SIM-P11/P19: /ustaad/me/verify was never built; Me holds the member's verification card.
    link: at('/ustaad/me'),
  }),
  'ustaad.attestation_requested': def({
    category: T,
    entity: 'ustaad',
    audience: 'partner',
    text: ['memberName', 'workshopName'],
    link: at('/partner/workshop'),
  }),
  'ustaad.verification_decided': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: [],
    link: at('/ustaad/me'),
  }),
  'ustaad.level_up': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: [],
    link: at('/ustaad/me'),
  }),
  /** Ustaad of the Month (founder 2026-12-08): the winner hears first and is asked about showing their name. */
  'ustaad.month_winner': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['month', 'coins'],
    link: at('/ustaad'),
  }),
  'ustaad.badge_earned': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['badge'],
    link: at('/ustaad/me'),
  }),
  'ustaad.mentor_request': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['memberName'],
    link: at('/ustaad/network'),
  }),
  'ustaad.mentor_accepted': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['memberName'],
    link: at('/ustaad/network'),
  }),
  'ustaad.job_application': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['jobCode'],
    // The job page shows its employer the applicants (SIM-P18); `/ustaad/jobs/mine` was never a page.
    link: ustaadJob,
  }),
  'ustaad.application_status': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['jobCode'],
    link: ustaadJob,
  }),
  'ustaad.report_outcome': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['reportCode'],
    link: at('/notifications'),
  }),
  /** SIM-P26: the appeal's outcome goes to the appellant (never the reporter's report_outcome text). */
  'ustaad.appeal_upheld': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['reportCode'],
    link: ustaadStanding,
  }),
  'ustaad.appeal_overturned': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: ['reportCode'],
    link: ustaadStanding,
  }),
  'ustaad.content_removed': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: [],
    link: ustaadStanding,
  }),
  'ustaad.strike': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: [],
    link: ustaadStanding,
  }),
  /** SIM-F1/F3: a ban is told in the bell (and by email), never discovered through a refused action. */
  'ustaad.banned': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: [],
    link: ustaadStanding,
  }),
  'ustaad.rules_reminder': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: [],
    link: at('/policies/community-rules'),
  }),
  'ustaad.invite': def({
    category: T,
    entity: 'ustaad',
    audience: 'customer',
    text: [],
    link: at('/ustaad/join'),
  }),
  'ustaad.security_freeze': def({
    category: T,
    entity: 'ustaad',
    audience: 'member',
    text: [],
    link: at('/account'),
  }),
  'staff.ustaad_report': def({
    category: T,
    entity: 'ustaad',
    audience: 'staff',
    text: ['reportCode'],
    link: at('/admin/ustaad'),
  }),
  'staff.ustaad_report_overdue': def({
    category: T,
    entity: 'ustaad',
    audience: 'staff',
    text: ['reportCode'],
    link: at('/admin/ustaad'),
  }),
  /** Usage and free limits (2026-11-26): a metric reached a threshold; once per metric, level and month. */
  'staff.usage_alert': def({
    category: T,
    entity: 'platform',
    audience: 'staff',
    text: ['metric', 'percent'],
    link: at('/admin/usage'),
  }),
  /** A WhatsApp campaign paused or ended by itself (2026-12-25): its title and the reason in words. */
  'staff.campaign_paused': def({
    category: T,
    entity: 'platform',
    audience: 'staff',
    text: ['campaign', 'reason'],
    link: at('/admin/notifications?tab=campaigns'),
  }),
  /** System health (2026-12-02): an ops alert or its resolution; once per monitor, level and period or incident. */
  'staff.ops_alert': def({
    category: T,
    entity: 'platform',
    audience: 'staff',
    text: ['what', 'level', 'value'],
    link: at('/admin/usage'),
  }),
  'staff.ustaad_media_budget': def({
    category: T,
    entity: 'ustaad',
    audience: 'staff',
    text: ['count'],
    link: at('/admin/ustaad'),
  }),
  // A member asked for verification (founder 2026-12-22: raised with the staff WhatsApp alert); opens the console's Verify.
  'staff.ustaad_verification': def({
    category: T,
    entity: 'ustaad',
    audience: 'staff',
    text: [],
    link: at('/admin/ustaad?section=verify'),
  }),
  // A member appealed a moderation decision (founder 2026-12-22); opens the console's Appeals.
  'staff.ustaad_appeal': def({
    category: T,
    entity: 'ustaad',
    audience: 'staff',
    text: ['reportCode'],
    link: at('/admin/ustaad?section=appeals'),
  }),
  // ----- Delivery agents (spec 24) ----------------------------------------------------------------------------
  'delivery.offer': def({
    category: T,
    entity: 'order',
    audience: 'partner',
    text: ['orderCode', 'minutes'],
    link: at('/partner/delivery'),
  }),
  'delivery.job_withdrawn': def({
    category: T,
    entity: 'order',
    audience: 'partner',
    text: ['orderCode'],
    link: at('/partner/delivery'),
  }),
  'delivery.retry': def({
    category: T,
    entity: 'order',
    audience: 'partner',
    text: ['orderCode'],
    link: at('/partner/delivery'),
  }),
  'delivery.return_to_shop': def({
    category: T,
    entity: 'order',
    audience: 'partner',
    text: ['orderCode'],
    link: at('/partner/delivery'),
  }),
  // DC-P16: both open the profile (where the document and the status are) and say what changed.
  'delivery.document_decided': def({
    category: T,
    entity: 'account',
    audience: 'partner',
    text: ['document', 'result'],
    link: at('/partner/delivery/profile'),
  }),
  'delivery.status_changed': def({
    category: T,
    entity: 'account',
    audience: 'partner',
    text: ['status'],
    link: at('/partner/delivery/profile'),
  }),
  'shop.delivery_agent_assigned': def({
    category: T,
    entity: 'order',
    audience: 'partner',
    text: ['orderCode'],
    link: at('/partner/shop'),
  }),
  'shop.delivery_switch': def({
    category: T,
    entity: 'order',
    audience: 'partner',
    text: ['orderCode'],
    link: at('/partner/shop'),
  }),
  'shop.delivery_returning': def({
    category: T,
    entity: 'order',
    audience: 'partner',
    text: ['orderCode'],
    link: at('/partner/shop'),
  }),
  'shop.delivery_mode_decided': def({
    category: T,
    entity: 'shop',
    audience: 'partner',
    text: [],
    link: at('/partner/shop/profile'),
  }),
  'order.picked_up': def({
    category: T,
    entity: 'order',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'order.delivery_failed': def({
    category: T,
    entity: 'order',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'order.returned': def({
    category: T,
    entity: 'order',
    audience: 'customer',
    text: ['orderCode'],
    link: order,
  }),
  'staff.delivery_agent_application': def({
    category: T,
    entity: 'application',
    audience: 'staff',
    text: [],
    link: at('/admin/delivery'),
  }),
  'staff.delivery_documents': def({
    category: T,
    entity: 'account',
    audience: 'staff',
    text: [],
    link: at('/admin/delivery'),
  }),
  'staff.delivery_needs_agent': def({
    category: T,
    entity: 'order',
    audience: 'staff',
    text: ['orderCode'],
    link: at('/admin/delivery'),
  }),
  'staff.delivery_offer_expired': def({
    category: T,
    entity: 'order',
    audience: 'staff',
    text: ['orderCode'],
    link: at('/admin/delivery'),
  }),
  'staff.delivery_declined': def({
    category: T,
    entity: 'order',
    audience: 'staff',
    text: ['orderCode'],
    link: at('/admin/delivery'),
  }),
  'staff.delivery_failed': def({
    category: T,
    entity: 'order',
    audience: 'staff',
    text: ['orderCode'],
    link: at('/admin/delivery'),
  }),
  'staff.delivery_switch_declined': def({
    category: T,
    entity: 'order',
    audience: 'staff',
    text: ['orderCode'],
    link: at('/admin/delivery'),
  }),
  'staff.shop_delivery_mode_request': def({
    category: T,
    entity: 'shop',
    audience: 'staff',
    text: [],
    link: at('/admin/delivery'),
  }),
  'staff.delivery_agent_unavailable': def({
    category: T,
    entity: 'order',
    audience: 'staff',
    text: ['orderCode'],
    link: at('/admin/delivery'),
  }),
  'staff.delivery_low_rating': def({
    category: T,
    entity: 'account',
    audience: 'staff',
    text: [],
    link: at('/admin/delivery'),
  }),
} as const satisfies Record<string, NoticeDef>;

export type NoticeKind = keyof typeof NOTICE_CATALOGUE;

export const noticeKinds = (): NoticeKind[] => Object.keys(NOTICE_CATALOGUE) as NoticeKind[];

export function isNoticeKind(kind: string): kind is NoticeKind {
  return Object.hasOwn(NOTICE_CATALOGUE, kind);
}

/** The notice that goes with an email milestone (the email carries the same facts). Emails with no notice are absent. */
export const NOTICE_FOR_EMAIL: Partial<Record<EmailTemplateKey, NoticeKind>> = {
  order_placed: 'order.placed',
  order_confirmed: 'order.confirmed',
  order_out_for_delivery: 'order.out_for_delivery',
  order_delivered: 'order.delivered',
  order_cancelled: 'order.cancelled',
  order_rejected: 'order.rejected',
  payment_received: 'payment.received',
  refund_requested: 'refund.requested',
  refund_processed: 'refund.processed',
  refund_failed: 'refund.failed',
  refund_declined: 'refund.declined',
  service_request_received: 'service.received',
  service_proposed: 'service.proposed',
  service_confirmed: 'service.confirmed',
  service_estimate_ready: 'service.estimate_ready',
  service_ready: 'service.ready',
  service_bill_ready: 'service.bill_ready',
  service_completed: 'service.completed',
  service_cancelled: 'service.cancelled',
  quote_offer: 'quote.offer',
  quote_expiring: 'quote.expiring',
  ticket_received: 'ticket.received',
  ticket_reply: 'ticket.reply',
  ticket_resolved: 'ticket.resolved',
  shop_order_routed: 'shop.order_routed',
  shop_order_cancelled: 'shop.order_cancelled',
  workshop_booking_cancelled: 'workshop.booking_cancelled',
  workshop_listing_incomplete: 'workshop.listing_incomplete',
  workshop_place_declined: 'workshop.place_declined',
  workshop_listed: 'workshop.listed',
  delivery_job_withdrawn: 'delivery.job_withdrawn',
  partner_warning_issued: 'partner.warning',
  cod_approved: 'account.cod_approved',
  cod_rejected: 'account.cod_rejected',
  cod_revoked: 'account.cod_revoked',
};

export type NoticeLocale = 'en' | 'hi';

export const NOTICE_LIMITS = { title: 80, body: 240 } as const;

export interface NoticeCopy {
  title: string;
  body: string;
}

interface CopyTree {
  notify: Record<string, { title: string; body: string }>;
}

/** Locale-file key of a kind: `order.confirmed` is `notify.order_confirmed`. */
export const noticeLocaleKey = (kind: NoticeKind): string => kind.replace('.', '_');

/** The shipped default text of a kind. */
export function defaultNoticeCopy(kind: NoticeKind, locale: NoticeLocale): NoticeCopy {
  const tree = (locale === 'hi' ? hi : en) as unknown as CopyTree;
  const copy = tree.notify[noticeLocaleKey(kind)];
  if (!copy) throw new Error(`Missing notice text for ${kind} (${locale})`);
  return { title: copy.title, body: copy.body };
}

/**
 * A delivery word for a notice placeholder in the recipient's language (DC-P16): an agent status ("Suspended"), a
 * document kind or its result. The words are the ones the screens use (`delivery.agentStatus`, `delivery.document`).
 */
export function deliveryNoticeWord(
  locale: NoticeLocale,
  group: 'agentStatus' | 'document.kind' | 'document.status',
  key: string,
): string {
  const delivery = (locale === 'hi' ? hi : en).delivery as unknown as Record<string, unknown>;
  const node = group
    .split('.')
    .reduce<unknown>((n, part) => (n as Record<string, unknown> | undefined)?.[part], delivery);
  const word = (node as Record<string, string> | undefined)?.[key];
  return word ?? key;
}

interface TopicTree {
  segments?: Record<string, string>;
  ustaad?: { labels?: Record<string, string> };
}

/**
 * SIM-F7: a question's work or vehicle code in the reader's language, for bell and push texts ("Engine" / "इंजन"),
 * never the raw code. An unknown code is returned as it is, so a new code cannot blank a notice.
 */
export function ustaadTopicLabel(locale: NoticeLocale, code: string): string {
  const tree = (locale === 'hi' ? hi : en) as unknown as TopicTree;
  return (
    tree.ustaad?.labels?.[`work_${code}`] ??
    tree.ustaad?.labels?.[`seg_${code}`] ??
    tree.segments?.[code] ??
    code
  );
}

interface DigestTree {
  ustaad: { digest: Record<`${(typeof DIGEST_PARTS)[number]}_${'one' | 'other'}`, string> };
}

/**
 * The body of the weekly summary in the member's language: only the counts above zero, in a fixed order ("2 new answers to your
 * questions, 12 likes on your posts"). Empty when nothing happened: then no notice is written.
 */
export function ustaadWeeklySummary(locale: NoticeLocale, counts: DigestCounts): string {
  const words = ((locale === 'hi' ? hi : en) as unknown as DigestTree).ustaad.digest;
  return DIGEST_PARTS.filter((part) => counts[part] > 0)
    .map((part) =>
      words[`${part}_${counts[part] === 1 ? 'one' : 'other'}`].replace('{n}', String(counts[part])),
    )
    .join(', ');
}

/** Plain text only: line breaks and control characters become spaces. */
const plain = (v: string) =>
  v
    // eslint-disable-next-line no-control-regex -- stripping control characters is the point
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

/** Fill `{name}` by plain replacement (never as a message format); a placeholder outside the allowed list is left alone. */
export function fillNotice(text: string, params: Record<string, string>, allowed: readonly string[]): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    allowed.includes(name) && Object.hasOwn(params, name) ? plain(params[name] ?? '') : whole,
  );
}

export interface NoticeOverride {
  title: string | null;
  body: string | null;
}

export type NoticeOverrideProblem =
  'NOTICE_UNKNOWN_KIND' | 'NOTICE_TOO_LONG' | 'NOTICE_UNKNOWN_PLACEHOLDER' | 'NOTICE_HTML';

/** The first problem with an admin override, or null. Unknown placeholders, markup and over-long text are refused. */
export function noticeOverrideProblem(kind: string, o: NoticeOverride): NoticeOverrideProblem | null {
  if (!isNoticeKind(kind)) return 'NOTICE_UNKNOWN_KIND';
  const allowed = new Set<string>(NOTICE_CATALOGUE[kind].text);
  for (const [value, max] of [
    [o.title, NOTICE_LIMITS.title],
    [o.body, NOTICE_LIMITS.body],
  ] as const) {
    if (value === null || value.trim() === '') continue;
    if (value.length > max) return 'NOTICE_TOO_LONG';
    if (/[<>]/.test(value)) return 'NOTICE_HTML';
    for (const m of value.matchAll(/\{(\w*)\}/g))
      if (!allowed.has(m[1] ?? '')) return 'NOTICE_UNKNOWN_PLACEHOLDER';
  }
  return null;
}

/**
 * Title and body for one recipient: the override where set (null or blank = the default), with the facts filled
 * in. Values are cleaned to plain text and the result is cut to the limits (a long name never breaks the push).
 */
export function composeNotice(
  kind: NoticeKind,
  locale: NoticeLocale,
  params: Record<string, string>,
  override?: NoticeOverride | null,
): NoticeCopy {
  const base = defaultNoticeCopy(kind, locale);
  const use = (custom: string | null | undefined, fallback: string) =>
    custom && custom.trim() !== '' ? custom.trim() : fallback;
  const allowed = NOTICE_CATALOGUE[kind].text;
  const cut = (v: string, max: number) => (v.length > max ? `${v.slice(0, max - 1).trimEnd()}…` : v);
  return {
    title: cut(fillNotice(use(override?.title, base.title), params, allowed), NOTICE_LIMITS.title),
    body: cut(fillNotice(use(override?.body, base.body), params, allowed), NOTICE_LIMITS.body),
  };
}

/** `/hi` prefix for Hindi, like every other link the site builds. */
export const noticePath = (locale: NoticeLocale, path: string): string =>
  locale === 'hi' ? `/hi${path}` : path;

/** The page a notice opens, with the language prefix; always a path on this site. */
export function noticeLink(kind: NoticeKind, locale: NoticeLocale, params: Record<string, string>): string {
  return noticePath(locale, NOTICE_CATALOGUE[kind].link(params));
}

/** The stage names an order SLA alert uses (`staff.order_sla_breach`), in the staff member's language. */
export const ORDER_SLA_STAGE_NAMES = {
  confirmed: { en: 'accepted but not packed', hi: 'स्वीकार हुआ पर पैक नहीं' },
  packed: { en: 'packed but not sent', hi: 'पैक हुआ पर भेजा नहीं' },
  out_for_delivery: { en: 'out for delivery but not delivered', hi: 'डिलीवरी पर निकला पर पहुँचा नहीं' },
} as const;
