/**
 * What the Hindi crawl of the real build opens (`hindi-coverage.api.ts`). One line a page: who opens it, the row of the UI audit
 * that answers its calls and in which state (`state-audit/model-api.ts`), records of its own, and `shows`: something only the
 * loaded page can say. An error page in Hindi has no English word either, so without it a page could pass unseen.
 *
 * Not here yet, and still in the demo crawl (`e2e/hindi-coverage.spec.ts`) until their stage of docs/plans/demo-mode-removal.md
 * (the full list is in its § 4): the delivery agent's pages and what an agent delivers, for the shop, the customer and the admin
 * (3), My Vehicles (6), and the products of other kinds than oil with their comparison (9): the pretend catalogue has only oil.
 */
import type { Page } from '@playwright/test';
import hi from '../../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import type { AuditCase, Role } from '../state-audit/cases.ts';
import type { Mock } from '../state-audit/api-mode/mock-api.ts';
import { QUIET_QUEUES } from '@mechdost/shared/admin-analytics-api';
import { quietAdmin, QUIET_ROW } from './admin-quiet.ts';
import * as answer from './hindi-answers.ts';
import { estimate, job, serviceJob } from './service-job.ts';

export interface HindiPage {
  role: Role;
  path: string;
  row: string;
  shows: string | RegExp;
  state?: AuditCase['state'];
  own?: readonly Mock[];
  /** The state is behind a tab, a search or a panel: press and type what leads there, as the audit does (`reachState`). */
  reach?: true;
  /** What a visitor does before the page says it. */
  act?: (page: Page) => Promise<void>;
  /** The page's own answer; 404 for the two that must not exist. */
  status?: number;
  /** Tells two lines of the same address apart in the test's title. */
  as?: string;
  /** English words this page shows today because of a bug already reported; once it is fixed, the test asks for this to go. */
  knownEnglish?: readonly string[];
}

/** This row answers the calls of every plain page (`navSectionMocks`). */
const PLAIN = 'API-NAV-ACCOUNT';
const page = (
  role: Role,
  row: string,
  path: string,
  shows: string | RegExp,
  more: Partial<HindiPage> = {},
) => ({
  role,
  row,
  path,
  shows,
  ...more,
});
const guest = (path: string, shows: string | RegExp, more: Partial<HindiPage> = {}) =>
  page('out', PLAIN, path, shows, more);

/** The finder lists workshops once it knows the PIN. */
const findNearby = (page: Page) => page.getByLabel('पिन कोड', { exact: true }).first().fill('492001');
/** A map comes in its own time, after the words around it: read the page once its buttons are there. */
const mapIsThere = (page: Page) =>
  page.locator('.maplibregl-ctrl-zoom-in').first().waitFor({ state: 'visible' });
/** The list, then the bubble of the first workshop on the map: its name, rating and buttons are text too. */
const findOnMap = async (page: Page) => {
  await findNearby(page);
  await page.locator('article button[aria-pressed]').first().click();
  await page.locator('.maplibregl-popup').first().waitFor({ state: 'visible' });
};
/** Said only by a map that was given its texts (`mapLibreTexts`). */
const MAP_WORDS = 'ज़ूम इन करें';
/** The map in the dialog of the seller's application. */
const chooseOnMap = async (page: Page) => {
  await page.getByRole('button', { name: 'दुकान की जगह चुनें' }).click();
  await mapIsThere(page);
};
/** Staff tools of the first post: the menu, then the panel with the decisions. */
const staffTools = async (page: Page) => {
  await page.locator('[data-track="ustaad_post_more"]').first().click();
  await page.locator('dialog[open] ul li button').last().click();
  await page.locator('[data-staff-panel]').waitFor({ state: 'visible' });
};

const GUEST: readonly HindiPage[] = [
  // The products and the workshops of the city, in this order.
  guest('/', /लॉन्च ऑफ़र[\s\S]*ऑडिट उत्पाद \d[\s\S]*होम गैराज 1/),
  guest('/shop', 'Castrol ऑडिट उत्पाद 1'),
  guest('/shop?category=batteries', 'Castrol ऑडिट उत्पाद 1'),
  guest('/shop?segment=two_wheeler', 'Castrol ऑडिट उत्पाद 1'),
  guest('/shop?q=बैटरी', 'Castrol ऑडिट उत्पाद 1'),
  guest('/shop/audit-product-0', 'पूरी तरह सिंथेटिक · 900 ml'),
  guest('/shop/audit-product-3', '6 में से फ़ोटो 1'),
  guest('/shop/audit-sizes', 'कीमत और स्टॉक देखने के लिए साइज़ चुनें।'),
  guest('/compare', 'तुलना के लिए प्रोडक्ट चुनें'),
  guest('/compare?p=audit-product-0,audit-product-1,audit-product-2', 'सिर्फ़ अंतर'),
  page('out', 'API-SVC-HOMEFIND', '/workshops', 'आपके पास 3 वर्कशॉप', {
    state: { mode: 'workshop', addresses: 'none', listing: 'some' },
    act: findOnMap,
  }),
  guest('/workshops/services/oil_change', 'काम के बाद लीक की जाँच'),
  guest('/workshops/home-garage-1', 'जनरल सर्विस (2W)', {
    act: mapIsThere,
  }),
  guest('/offers', 'त्योहार ऑफ़र'),
  guest('/cart', 'आपका कार्ट खाली है'),
  guest('/checkout', 'आपका कार्ट खाली है'),
  guest('/login', 'पासवर्ड भूल गए?'),
  guest('/auth/action', 'यह लिंक काम नहीं किया'),
  guest('/quotes/new', 'थोक कीमत माँगने और अपने कोटेशन देखने के लिए साइन इन करें।'),
  guest('/business/apply?kind=trade', 'थोक कीमत माँगने और अपने कोटेशन देखने के लिए साइन इन करें।'),
  guest('/policies/returns', 'जो ऑर्डर हम पूरे नहीं कर पाते'),
  guest('/policies/privacy', 'हम इसका इस्तेमाल क्यों करते हैं'),
  guest('/policies/delivery', 'सिर्फ़ आपके कोड से डिलीवरी'),
  guest('/policies/community-rules', 'इज़्ज़त से बात करें'),
  guest('/policies/service-terms', 'हर काम को आप मंज़ूरी देते हैं'),
  guest('/policies/company', '22ABVCS4888H1ZL'),
  guest('/terms', 'भुगतान और रिफ़ंड'),
  guest('/photo-credits', 'लाइसेंस'),
  guest('/partners', 'वाहन प्रोडक्ट बेचें'),
  guest('/mechanics', 'उस्ताद से पूछें'),
  guest('/raipur', 'WhatsApp पर ऑर्डर करें'),
  guest('/business/garages', 'थोक ऑर्डर'),
  guest('/business/fleets', 'रखरखाव के रिमाइंडर'),
  guest('/partners/apply/seller', 'मेरे पास GSTIN है'),
  guest('/partners/apply/seller', MAP_WORDS, { as: 'choosing the place on the map', act: chooseOnMap }),
  guest('/partners/apply/garage', 'आप मालिक हैं या मैनेजर।'),
  guest('/partners/apply/mechanic', 'आपके अनुभव के साल और आप कितनी दूर तक जा सकते हैं (2, 5, 10 या 20 km)।'),
  guest('/partners/apply/delivery_agent', 'अभी कोई दस्तावेज़ नहीं।'),
  guest('/partners/status', 'जिससे आपने आवेदन किया था'),
  guest('/partners/invite/not-a-real-invite', /लिंक/, { own: [answer.missing(/^\/partner-invites\//)] }),
  guest('/partners/delivery-invite/0000000000000000000000000000000000000000', /लिंक/, {
    own: [answer.missing(/^\/delivery-invites\//)],
  }),
  guest('/partners/applications/PA-RPR-2026-ABC123', 'आवेदन के लिए साइन इन करें'),
  guest('/support/guest', 'अपना सवाल पूछें'),
  guest('/support', 'अतिथि के रूप में सपोर्ट को लिखें'),
  guest('/partners/delivery-application', 'अपना आवेदन देखने के लिए उसी मोबाइल नंबर से साइन इन करें'),
  page('out', 'API-USTAAD-ATTEST', `/ustaad-attest/${'0'.repeat(64)}`, 'क्या रमेश साहू आपके गैराज में काम करते हैं?', {
    state: { attest: 'ask' },
  }),
  guest('/roadside', 'सड़क पर फँस गए? हम मदद भेजते हैं'),
  guest('/account', 'अपना अकाउंट देखने के लिए साइन इन करें'),
  ...['', '/orders', '/stock', '/numbers', '/profile'].map((part) =>
    guest(`/partner/shop${part}`, 'यह हिस्सा दुकान मालिक अकाउंट के लिए है।'),
  ),
  ...['', '/jobs', '/numbers', '/profile'].map((part) =>
    guest(`/partner/workshop${part}`, 'आगे बढ़ने के लिए साइन इन करें'),
  ),
  page('out', 'API-USTAAD-PREVIEW', '/ustaad', 'मैकेनिक के रूप में आवेदन करें'),
  // Reported 2026-12-24: on `/hi` the network's door stands where the shared post's card should be (`public-switch.tsx` compares
  // the address with `/hi` in front). Once it is fixed this line is red and wants 'देखने के लिए मिस्त्री के तौर पर साइन इन करें।'.
  page(
    'out',
    'API-USTAAD-TEASER',
    '/ustaad/s/aaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbb',
    'पहले से मंज़ूर हैं? साइन इन करें',
    { state: { teaser: 'live' } },
  ),
  guest('/admin', 'पेज नहीं मिला', { status: 404 }),
  guest('/no-such-page', 'पेज नहीं मिला', { status: 404 }),
];

const customer = (path: string, shows: string | RegExp, row = PLAIN, more: Partial<HindiPage> = {}) =>
  page('customer', row, path, shows, more);
const CUSTOMER: readonly HindiPage[] = [
  customer('/account', 'MD-RPR-2026-HND511', PLAIN, { own: [answer.orderList] }),
  customer('/account/orders', 'MD-RPR-2026-HND512', PLAIN, { own: [answer.orderList] }),
  customer('/account/refunds', 'rfnd_AuditDone0001', PLAIN, { own: [answer.refundList] }),
  customer('/account/services', 'श्री ऑटो केयर', 'API-USTAAD-SERVICES', { state: { list: 'few' } }),
  customer('/account/quotes', 'QT-RPR-2026-HND901', PLAIN, { own: [answer.quoteList] }),
  customer(
    '/account/support?order=MD-RPR-2026-ABC123',
    'समस्या: टूटा-फूटा · ऑर्डर MD-RPR-2026-ABC123',
    'API-ACC-SUPPORT',
    { state: { tickets: 'open-photos', form: 'closed' } },
  ),
  customer('/account/support', 'हाँ, अनुरोध भेजें', 'API-ACC-DELETION', {
    state: { deletion: 'confirm' },
    reach: true,
  }),
  customer('/account/coins', '250', PLAIN, { own: answer.coins }),
  customer('/account/payments', 'आपकी सीमा: हर ऑर्डर पर ₹5,000'),
  customer('/account/addresses', 'हम अभी यहाँ डिलीवरी नहीं करते।', 'API-ACC-NOTIFYME', {
    state: { waitlist: 'waiting' },
  }),
  customer('/account/addresses', MAP_WORDS, PLAIN, {
    as: 'the form with the map pin',
    act: mapIsThere,
  }),
  customer('/account/wishlist', '5 उत्पाद रखे हैं', 'API-WISHLIST', {
    state: { list: 'items', bar: 'none', picture: 'ok' },
  }),
  customer('/account/alerts', 'ऑडिट उत्पाद 1', PLAIN, { own: [answer.alerts] }),
  customer('/alerts/new?sku=AUDIT-1&kind=price_drop&slug=audit-product-0', /आज का दाम ₹899 है/, PLAIN, {
    own: [answer.alertState],
  }),
  customer('/account/notifications', 'WhatsApp अपडेट'),
  customer('/account/privacy', '12 नव॰ 2026 को अनुमति दी', 'API-ACC-PRIVACY', {
    state: { consent: 'allowed', export: 'ready' },
  }),
  customer('/account/profile', 'रायपुर, छत्तीसगढ़ के पास', 'API-ACC-DEVICES', {
    state: { devices: 'several', place: 'city' },
  }),
  customer('/notifications', 'वर्कशॉप ने समय सुझाया', PLAIN, { own: [answer.notices] }),
  customer('/cart', 'Castrol ऑडिट उत्पाद 1', PLAIN, { own: answer.cartWithProduct }),
  customer('/checkout', 'पूरा नाम', PLAIN, { own: answer.cartWithProduct }),
  customer('/roadside', 'आप कहाँ हैं?'),
  customer('/roadside/RSA-RPR-2026-DEMO10', 'रायपुर ऑटो केयर', 'RSA-TRACK'),
  customer('/orders/MD-RPR-2026-HND501', '4821', 'API-ORD-REFUNDLINE', { own: [answer.orderOnItsWay] }),
  customer('/orders/MD-RPR-2026-HND502', 'हमें आपका ऑर्डर मिल गया।', 'API-ORD-REFUNDLINE', {
    own: [answer.orderJustPlaced],
  }),
  customer('/orders/MD-RPR-2026-HND502?new=1', 'ऑर्डर हो गया', 'API-ORD-REFUNDLINE', {
    own: [answer.orderJustPlaced],
  }),
  customer('/orders/MD-RPR-2026-HND301', 'इस ऑर्डर पर रिफ़ंड से बचत कम हुई।', 'API-ORD-REFUNDLINE', {
    state: { refund: 'processing' },
  }),
  customer('/orders/MD-RPR-2026-HND302', 'ऑनलाइन भुगतान हुआ · पैसे वापस भेजे गए', 'API-ORD-CLOSED', {
    state: { part: 'rejected', payment: 'refunded' },
  }),
  customer('/service/SR-RPR-2026-HND401', /प्रस्ताव: .*₹800/, 'API-SVC-RESCHEDULE', {
    as: 'with the visit the workshop proposed',
    own: serviceJob(job('hi', { status: 'proposed' })).mocks,
  }),
  customer('/service/SR-RPR-2026-HND401', 'मेरी पसंद पक्की करें', 'API-SVC-RESCHEDULE', {
    as: 'with an estimate to approve',
    own: serviceJob(job('hi', { status: 'estimate_sent', estimate: estimate(1, 'pending', 'pending') }))
      .mocks,
  }),
  customer('/service/SR-RPR-2026-HND401', 'तारीख़ या समय बदलें', 'API-SVC-RESCHEDULE', {
    as: 'confirmed',
    state: { form: 'closed' },
  }),
  customer('/service/SR-RPR-2026-HND401', 'घर पर विज़िट फ़ीस', 'API-SVC-PAYBILL', {
    as: 'with the bill',
    state: { pay: 'idle' },
  }),
  customer('/service/SR-RPR-2026-HND401', 'पहले की फ़ोटो 1 खोलें', 'API-SVC-PHOTOS', {
    as: 'with photos',
    state: { photos: 'six', viewer: 'closed' },
  }),
  customer('/quotes/QT-RPR-2026-HND901', 'ऑडिट इंजन ऑयल 1 L', 'API-QUOTE-THREAD', {
    state: { thread: 'offered' },
  }),
  customer('/quotes/new', 'प्रोडक्ट खोजें', PLAIN, { own: [answer.quoteRules, answer.pinPlace] }),
  customer('/workshops', 'होम गैराज 1', 'API-SVC-HOMEFIND', {
    as: 'for a visit at home',
    state: { mode: 'home', addresses: 'pinned', listing: 'some' },
    reach: true,
  }),
  customer(
    '/workshops',
    'MechDost आपके पास की जाँची हुई वर्कशॉप चुनता है। वह समय और अनुमानित ख़र्च बताती है।',
    'API-WS-CHOOSE',
    { as: 'the pop-up with what is missing', state: { choose: 'empty', form: 'errors' }, reach: true },
  ),
  customer('/workshops', 'आप उसे मानेंगे, और काम शुरू होने से पहले हर लाइन मंज़ूर करेंगे।', 'API-WS-CHOOSE', {
    as: 'the pop-up after sending',
    state: { choose: 'describe', form: 'sent' },
    reach: true,
  }),
  customer('/partners/status', 'MechDost वेरिफ़िकेशन', 'API-USTAAD-PARTNERS-STATUS', {
    state: { verify: 'proof' },
  }),
  customer('/partner/mechanic', 'अभी कोई रोडसाइड काम चालू नहीं है।', PLAIN, { own: [answer.mechanicRoadside] }),
  customer('/ustaad/notifications', 'वर्कशॉप ने समय सुझाया', PLAIN, { own: [answer.notices] }),
  customer('/partners/apply/mechanic', 'आप किस काम में माहिर हैं', 'API-MECHANIC-APPLY', {
    state: { form: 'empty', pins: 'list' },
  }),
];

const PARTNERS: readonly HindiPage[] = [
  page('shop', 'API-SHOP-PORTAL', '/partner/shop', 'MD-RPR-2026-HND401-1', {
    state: { shop: 'open', orders: 'offer', warnings: 'none', giveup: 'closed', agreement: 'accepted' },
  }),
  page('shop', 'API-SHOP-PORTAL', '/partner/shop/orders', 'MD-RPR-2026-HND402-1', {
    state: { shop: 'open', orders: 'many', warnings: 'none', giveup: 'closed', agreement: 'accepted' },
  }),
  page('shop', 'API-SHOP-OFFERS', '/partner/shop/stock', 'SHOP10OFF', { state: { offers: 'many' } }),
  page('shop', 'API-SHOP-STAFF', '/partner/shop/numbers', /शहर का औसत: 78%[\s\S]*कूपन की छूट: ₹750/, {
    state: { staffdata: 'full', role: 'owner' },
    reach: true,
  }),
  page('shop', 'API-SHOP-TIER1', '/partner/shop/profile', 'आपने संस्करण 2 स्वीकार किया।', {
    state: { orders: 'none', busy: 'hours', team: 'some', role: 'owner' },
  }),
  page('shop', 'API-SHOP-SLIP', '/partner/shop/slip/MD-RPR-2026-HND401-1', 'पैक करने का सामान', {
    state: { slip: 'many-items' },
  }),
  page('workshop', 'API-WS-HOMEJOB', '/partner/workshop', 'ग्राहक ने माँगा: जनरल सर्विस (2W)', {
    state: { job: 'propose', settings: 'on' },
  }),
  page('workshop', 'API-WS-PHOTOS', '/partner/workshop/jobs', /SR-RPR-2026-HND/, {
    state: { photos: 'six', stage: 'before', required: 'on' },
  }),
  page('workshop', 'API-WS-PERFORMANCE', '/partner/workshop/numbers', 'शहर का औसत: ₹5,200', {
    state: { perf: 'full' },
  }),
  page('workshop', 'API-WS-MYWORKSHOP', '/partner/workshop/profile', '₹800–₹1,500', {
    state: { myws: 'pending' },
  }),
  page('workshop', 'API-WS-LISTING', '/partner/workshop', 'दुकान नंबर और बिल्डिंग', {
    as: 'finish your listing, the address',
    state: { listing: 'placeholder', form: 'open' },
    reach: true,
  }),
  page('workshop', 'API-WS-LISTING', '/partner/workshop', 'आपकी भेजी पिछली लोकेशन हम इस्तेमाल नहीं कर पाए:', {
    as: 'finish your listing, the place was turned down',
    state: { listing: 'declined', form: 'closed' },
  }),
  page('workshop', 'API-WS-CALENDAR', '/partner/workshop/calendar', '2 में से 2 जगह खाली'),
];

/** The Mechanic Network, as an approved mechanic. */
const mechanic = (
  path: string,
  shows: string | RegExp,
  row: string,
  state: AuditCase['state'],
  own?: readonly Mock[],
) => page('customer', `API-USTAAD-${row}`, path, shows, own ? { state, own } : { state });
const FEED = { feed: 'kinds', counts: 'shown', waiting: 'one', photos: 'three', trending: 'some' };
const THREAD = '/ustaad/messages/0193a000-0000-7000-8000-000000000301';
const NETWORK: readonly HindiPage[] = [
  mechanic('/ustaad', '13 वोट', 'FEED', { ...FEED, tab: 'for_you', promo: 'served' }),
  mechanic('/ustaad?tab=following', '13 वोट', 'FEED', { ...FEED, tab: 'following' }),
  page('customer', 'API-USTAAD-ENTRY', '/ustaad', 'मैकेनिक के रूप में आवेदन करें', {
    as: 'before the application',
    state: { entry: 'apply' },
  }),
  mechanic('/ustaad/me', '50 फ़ॉलोअर', 'ME', { card: 'pakka', photo: 'none' }),
  page('customer', 'API-USTAAD-ME', '/ustaad/me/location', MAP_WORDS, {
    state: { card: 'pakka' },
    own: [answer.garagePin],
    act: mapIsThere,
  }),
  page('customer', 'API-USTAAD-ME', '/ustaad/pin', 'मेरी जगह छिपाएँ', {
    state: { card: 'pakka' },
    own: [answer.garagePin],
    act: mapIsThere,
  }),
  mechanic('/ustaad/me/verify', '50 फ़ॉलोअर', 'ME', { card: 'pakka', photo: 'none' }),
  mechanic('/ustaad/me/workshop', 'वर्कशॉप की अर्ज़ी आपके कार्ड से भर दी है', 'ME', { card: 'pakka' }, [
    answer.ownWorkshop,
  ]),
  mechanic('/ustaad/me/standing', /अपील/, 'ME', { card: 'pakka' }, [answer.standing]),
  mechanic('/ustaad/me/posts', 'कारण: स्पैम या बेचना', 'MY-POSTS', {
    list: 'mixed',
    delete: 'idle',
    edit: 'idle',
  }),
  mechanic('/ustaad/me/reactions', 'Weak cell found with a load test', 'MY-REACTIONS', {
    type: 'like',
    list: 'posts',
    after: 'idle',
  }),
  mechanic('/ustaad/welcome', 'माइक दबाएँ और बताएँ क्या खराबी है। दूसरे मैकेनिक जवाब देंगे।', 'WELCOME', {
    tutorial: 'first',
  }),
  mechanic('/ustaad/join', 'मैं सीख रहा हूँ। पूछना और देखना है।', 'JOIN', {
    link: 'eligible',
    form: 'clean',
  }),
  mechanic('/ustaad/ask', 'गर्म होने पर क्लच फिसलता है', 'ASK', {
    page: 'list',
    asking: 'on',
    list: 'states',
  }),
  mechanic('/ustaad/ask?filter=mine', 'हॉर्न कभी-कभी बजता है', 'ASK', {
    page: 'list',
    asking: 'on',
    list: 'states',
  }),
  mechanic('/ustaad/ask/new', 'एक लाइन में सवाल (गाड़ी + दिक्कत)', 'ASK', { page: 'new', asking: 'on' }),
  mechanic('/ustaad/q/UQ-RPR-2026-AAAAC2', 'गर्म होने पर क्लच फिसलता है', 'ASK', { asking: 'on' }, [
    answer.questionThread,
  ]),
  mechanic('/ustaad/learn', '2 सबक में से 1 पूरे', 'LEARN', {
    lessons: 'list',
    saved: 'off',
    continue: 'yes',
  }),
  mechanic('/ustaad/area', '24 मिस्त्री', 'ME', { card: 'pakka' }, [answer.garagePin, answer.zones]),
  mechanic('/ustaad/jobs', 'श्री ऑटो वर्क्स', 'JOBS', { list: 'few', saved: 'off', employer: 'verified' }),
  mechanic('/ustaad/jobs/UJ-RPR-2026-AAAA22', 'श्री ऑटो वर्क्स', 'JOBS', { employer: 'verified' }, [
    answer.jobPage,
  ]),
  mechanic('/ustaad/jobs/new', 'काम की किस्म', 'JOBS', { employer: 'verified' }),
  mechanic('/ustaad/create', 'और: लिखो, पोल, लिंक, PDF', 'CREATE', {
    mode: 'post',
    kind: 'none',
    result: 'idle',
  }),
  mechanic('/ustaad/create?story=1', 'बेंच पर आज में डालो', 'CREATE', {
    mode: 'story',
    kind: 'none',
    result: 'idle',
  }),
  mechanic('/ustaad/p/00000000-0000-7000-8000-000000000001', 'इमरान खान को जवाब दें', 'POST-SHEETS', {
    post: 'other',
    sheet: 'none',
  }),
  mechanic('/ustaad/saved', 'ट्यूबलेस पंक्चर 3 मिनट में ठीक करो', 'SAVED', { list: 'items' }),
  mechanic('/ustaad/orders', 'MD-RPR-2026-ABC002', 'ORDERS', { list: 'few' }),
  mechanic('/ustaad/services', 'श्री ऑटो केयर', 'SERVICES', { list: 'few' }),
  mechanic('/ustaad/tags/battery', 'टैग फ़ॉलो कर रहे हैं', 'TAG-SAVED', { list: 'tag-followed' }),
  mechanic('/ustaad/u/somebody', 'इन पर काम करते हैं', 'PROFILE', {
    profile: 'other',
    counts: 'shown',
    tab: 'posts',
  }),
  mechanic('/ustaad/messages', 'शेयर की गई पोस्ट', 'MESSAGES', { box: 'inbox', to: 'none' }),
  mechanic('/ustaad/messages?box=requests', '11 घंटे पहले', 'MESSAGES', { box: 'requests', to: 'none' }),
  mechanic('/ustaad/messages?box=sent', '14 घंटे पहले', 'MESSAGES', { box: 'sent', to: 'none' }),
  mechanic('/ustaad/messages?to=somebody', 'रहने दें', 'MESSAGES', { box: 'inbox', to: 'form' }),
  mechanic(THREAD, 'भेजी गई पोस्ट', 'THREAD', { thread: 'open', panel: 'text' }),
  mechanic('/ustaad/network', 'सुरेश वर्मा', 'NETWORK', { tab: 'followers', list: 'one' }),
  mechanic('/ustaad/network?tab=requests', 'वापस लें', 'NETWORK', { tab: 'requests', list: 'one' }),
  mechanic('/ustaad/network?tab=blocked', 'फिर दिखाएँ', 'NETWORK', { tab: 'blocked', list: 'one' }),
  mechanic('/ustaad/discover', '41 काम के जवाब', 'DISCOVER', { discover: 'top' }),
  mechanic('/ustaad/discover?work=battery&level=pakka', '4 मिस्त्री मिले', 'DISCOVER', {
    discover: 'filters',
  }),
  page('admin', 'API-USTAAD-STAFF-READ', '/ustaad', 'आप क्या करना चाहते हैं?', {
    as: 'staff tools of a post in the feed',
    state: { surface: 'feed' },
    act: staffTools,
  }),
  page(
    'admin',
    'API-USTAAD-STAFF-READ',
    '/ustaad/p/00000000-0000-7000-8000-000000000001',
    'आप क्या करना चाहते हैं?',
    { as: 'staff tools', state: { surface: 'post-menu' }, act: staffTools },
  ),
  mechanic('/ustaad/leaderboard', '84 हुनर', 'LEADERBOARD', { board: 'list' }),
  mechanic('/ustaad/month', 'नवंबर 2026 · रायपुर', 'MONTH', { winners: 'list', award: 'granted' }),
];

const admin = (
  section: string,
  row: string,
  shows: string | RegExp,
  state: AuditCase['state'] = {},
  more: Partial<HindiPage> = {},
) => page('admin', row, section === '' ? '/admin' : `/admin/${section}`, shows, { state, ...more });
/** The state is behind a row, a tab or a search. */
const REACH = { reach: true } as const;
/** Admin → Notifications → Campaigns (founder 2026-12-25): what only that view says. */
const CAMPAIGN_SAYS = {
  list: hi.adminCampaigns.status_draft,
  new: hi.adminCampaigns.field_note_hint,
  draft: hi.adminCampaigns.list_title,
  sending: hi.adminCampaigns.does_pause,
  paused: hi.adminCampaigns.reason_failed_share,
  stopped: hi.adminCampaigns.reason_template_paused,
} as const;
/** Home's seven days as a table, and the search of the admin with its results. */
const openDays = (page: Page) => page.locator('[data-track="admin_home_today_table"]').click();
const searchAdmin = async (page: Page) => {
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox').fill('refund');
  await page.locator('[data-place="refunds.tab.waiting"]').waitFor({ state: 'visible' });
};
const openAnalytics = async (page: Page) => {
  await page.locator('[data-glance-chart] details summary').first().click();
  await page.locator('[data-track="admin_analytics_custom"]').click();
};
/** The "…" menu with the ways to read the admin, once the long explanations are unfolded. */
const openMenu = async (page: Page) => {
  const menu = page.locator('[data-admin-header] [aria-haspopup="menu"]');
  await menu.click();
  await page.getByRole('menuitem').first().click();
  await menu.click();
};
const ADMIN: readonly HindiPage[] = [
  admin('', 'API-ADM-HOME', 'मंज़ूर करने वाले रिफ़ंड', { home: 'busy', staffrole: 'super_admin' }),
  admin(
    '',
    'API-ADM-HOME',
    '₹45,899',
    { home: 'busy', staffrole: 'super_admin' },
    { as: 'the seven days as a table', act: openDays },
  ),
  admin(
    '',
    'API-ADM-HOME',
    'मंज़ूरी का इंतज़ार',
    { home: 'busy', staffrole: 'super_admin' },
    { as: 'the search with its results', act: searchAdmin },
  ),
  admin(
    '',
    'API-ADM-HOME',
    'जाँच के लिए आवेदन',
    { home: 'before', staffrole: 'super_admin' },
    { as: 'the Home before, switched off' },
  ),
  admin('analytics', 'API-ADM-ANALYTICS', 'उससे पहले के 30 दिनों', { analytics: 'full' }),
  admin(
    'analytics',
    'API-ADM-ANALYTICS',
    'इन दिनों में कुछ नहीं',
    { analytics: 'young' },
    { as: 'without an order, own dates and the other charts open', act: openAnalytics },
  ),
  admin(
    'analytics',
    'API-ADM-ANALYTICS',
    '₹5,28,900',
    { analytics: 'before' },
    { as: 'the page before, switched off' },
  ),
  admin('analytics', 'API-ADM-LINKS', 'पोस्टर 1: बैटरी', { links: 'full' }, { ...REACH, as: 'links' }),
  admin(
    'analytics',
    'API-ADM-WHATSAPP',
    'पूरे नंबर और नाम सिर्फ़ सुपर एडमिन देखते हैं',
    { whatsapp: 'full', people: 'masked' },
    { ...REACH, as: 'whatsapp' },
  ),
  admin('orders', 'API-ADM-QUEUE', 'दुकान 3 को भेजें', { queue: 'both' }, REACH),
  admin(
    'refunds',
    'API-ADM-REFUNDQ',
    'रिफ़ंड मंज़ूर करें',
    { view: 'waiting', refund: 'requested', detail: 'open' },
    REACH,
  ),
  admin('services', 'API-ADM-SVCROUTE', 'होम गैराज 1 को सौंपें', { rank: 'ranked', form: 'closed' }, REACH),
  admin('roadside', 'API-NAV-ADMIN', 'RSA-RPR-2026-DEMO11', {}, { own: [answer.roadsideQueue] }),
  // Nothing waits in any queue: each says so, with the one next step.
  ...QUIET_QUEUES.map((queue) =>
    admin(queue, QUIET_ROW, hi.adminQuiet[queue], {}, { as: 'nothing waits', own: quietAdmin() }),
  ),
  admin('quotes', 'API-ADM-QUOTES', 'QT-RPR-2026-HND700', { quotes: 'mixed' }),
  admin('garage', 'API-ADM-GARAGE', 'ब्रेक पैड पिछले महीने दूसरे गैराज में बदले गए थे।', {
    tab: 'flags',
    garage: 'full',
    panel: 'closed',
  }),
  admin('applications', 'API-ADM-APPS-CARDS', /PIN 492099/, { kind: 'mechanic', status: 'new' }),
  admin(
    'applications',
    'API-ADM-APPS-CARDS',
    'कोई आवेदन फ़ैसले का इंतज़ार नहीं कर रहा।',
    { status: 'none' },
    { as: 'none waiting' },
  ),
  admin(
    'applications',
    'API-ADM-APPS-CARDS',
    /PIN 492099/,
    { kind: 'garage', status: 'approved' },
    { ...REACH, as: 'decided' },
  ),
  admin('partners', 'API-ADM-SHOPS', 'शर्मा ऑटो पार्ट्स 1', { shops: 'many', panel: 'closed' }),
  admin(
    'partners',
    'API-ADM-WSLISTING',
    'नक्शे का पिन वर्कशॉप पर नहीं, पिन कोड के बीच में है।',
    { turn: 'owner' },
    { ...REACH, as: 'a workshop without its place' },
  ),
  admin(
    'partners',
    'API-ADM-WSLISTING',
    'WhatsApp पर भेजी गई।',
    { turn: 'look' },
    {
      ...REACH,
      as: 'the place a workshop sent',
    },
  ),
  admin('catalogue', 'API-ADM-PHOTOS', '2 प्रोडक्ट', { queue: 'items' }),
  admin(
    'customers',
    'API-ADM-CUSTOMERS',
    '••••••4410',
    { customers: 'newest' },
    { as: 'the newest accounts' },
  ),
  admin('customers', 'API-ADM-CUSTOMERS', '3 ग्राहक मिले', { customers: 'results' }, REACH),
  admin(
    'customers?tab=signups',
    'API-ADM-SIGNUPS',
    'हमारा अपना टेस्ट',
    { signups: 'all', form: 'open' },
    REACH,
  ),
  admin('reviews', 'API-ADM-REVIEWS', 'मंज़ूर करें और प्रकाशित करें', { reviews: 'pending' }),
  admin('support', 'API-ADM-SUPPORT', 'समस्या: टूटा-फूटा', { tickets: 'open-photos' }, REACH),
  admin('coins', 'API-ADM-COINS', 'डिलीवर हुए ऑर्डर MD-RPR-2026-HND600 पर मिले', { coins: 'few' }),
  admin('coupons', 'API-ADM-COUPONS', 'AUDIT10', { coupons: 'few', form: 'closed', usage: 'closed' }),
  admin('content', 'API-ADM-CONTENT', 'होम पेज की हेडलाइन', { content: 'default' }),
  admin('layout', 'API-ADM-LAYOUT', 'आपका ऑर्डर आप तक कैसे पहुँचता है', { layout: 'custom' }),
  admin('settings', 'API-ADM-SETTINGS-HOME', 'नई दुकानें, आमंत्रण'),
  admin('settings?cat=orders', 'API-ADM-SETTINGS', 'ऑर्डर और डिलीवरी', { edit: 'clean' }),
  admin('notifications', 'API-NAV-ADMIN', 'ऑर्डर पक्का हुआ'),
  admin('notifications', 'API-NAV-ADMIN', 'ऑर्डर पक्का हुआ', {}, { as: 'the menu open', act: openMenu }),
  ...(['list', 'new', 'draft', 'sending', 'paused', 'stopped'] as const).map((view) =>
    admin(
      'notifications?tab=campaigns',
      'API-ADM-CAMPAIGNS',
      CAMPAIGN_SAYS[view],
      { view },
      // The list is there at once; the others are opened from it.
      { ...(view === 'list' ? {} : REACH), as: `campaigns, ${view}` },
    ),
  ),
  admin('staff', 'API-ADM-STAFF', 'भूमिका हटाएँ', { staff: 'several', form: 'closed' }),
  admin('audit', 'API-ADM-AUDIT', 'सेटिंग · delivery.free_over_paise', { audit: 'rows', form: 'closed' }),
  admin('exports', 'API-ADM-EXPORTS', 'CSV डाउनलोड करें', { exports: 'form' }),
  admin('errors', 'API-ADM-ERRORS', 'पिछले 24 घंटे में 7', { errors: 'issues' }),
  admin('usage', 'API-ADM-USAGE', '10 GB में से 7.4 GB', { usage: 'full' }),
  admin('ai_cost', 'ADM-AICOST', 'सुविधा के हिसाब से: इस हफ़्ते', { aicost: 'data', period: 'week' }, REACH),
  admin(
    'chatbot',
    'ADM-CHATBOT',
    'क्या आप मेरे इलाके में डिलीवरी करते हैं',
    { chatbot: 'answers', editor: 'closed' },
    REACH,
  ),
  admin('ustaad?section=queue', 'API-ADM-USTAAD-CONSOLE', 'UR-RPR-2026-SPMAA5', {
    section: 'queue',
    ustaad: 'defaults',
    lists: 'few',
  }),
  admin('account', 'API-ADM-ACCOUNT', '29 सित॰ 2026 से', {
    access: 'several',
    signins: 'two',
    email: 'verified',
    devices: 'several',
  }),
];

export const HINDI_PAGES: Readonly<Record<string, readonly HindiPage[]>> = {
  guest: GUEST,
  customer: CUSTOMER,
  partners: PARTNERS,
  'mechanic network': NETWORK,
  admin: ADMIN,
};
