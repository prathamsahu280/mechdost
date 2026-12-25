import type { AdminPanelSection } from '@mechdost/shared/admin-access';
import { ADMIN_QUOTE_VIEWS } from '@mechdost/shared/quote-api';
import { ADMIN_REFUND_VIEWS } from '@mechdost/shared/refunds-api';
import { CONSOLE_SECTIONS } from './admin-ustaad-console';
import { USTAAD_ADMIN_SECTIONS } from './admin-ustaad-view';
import type { SettingsCategoryId } from './admin-settings-registry';
import type { AdminSection } from './sections';

/**
 * Every tab of every admin screen, for the search of the admin (Ctrl+K) and of the shop header (founder 2026-12-25: "im
 * still not able to easily access it"): the screen, the tab's code in the address, its title in the locale files and the
 * words people type for it in English, Hinglish and Hindi. The words are never shown.
 *
 * SERVER ONLY: read by the index route (`lib/admin-search-index.ts`), so no browser chunk carries the words.
 * `test/admin-search-places.test.ts` holds the codes equal to the ones the screens declare.
 */
export interface AdminTabPlace {
  section: AdminSection;
  tab: string;
  /** Path of the title in the locale files. */
  title: string;
  words: readonly string[];
  /** The tab's own rule in the shared access table; without one the screen's rule is enough. */
  panel?: { section: AdminPanelSection; panel: string };
  /** What follows `/admin/<section>?`; default `tab=<tab>`. */
  query?: string;
  /** The tab the screen opens with and is named after ("Partners"): its words lead to the screen, it is no row of its own. */
  isScreen?: true;
}

const tab = (
  section: AdminSection,
  id: string,
  title: string,
  words: readonly string[] = [],
  panel?: { section: AdminPanelSection; panel: string },
): AdminTabPlace => ({ section, tab: id, title, words, ...(panel ? { panel } : {}) });

const REFUND_WORDS: Record<(typeof ADMIN_REFUND_VIEWS)[number], readonly string[]> = {
  waiting: ['approve refund', 'refund approval', 'refund manzoor', 'रिफ़ंड मंज़ूर'],
  overdue: ['late refund', 'refund overdue'],
  in_progress: ['refund being sent'],
  attention: ['refund check', 'failed refund', 'refund reconciliation', 'razorpay check'],
  closed: ['paid refunds', 'refund history'],
};
const QUOTE_WORDS: Record<(typeof ADMIN_QUOTE_VIEWS)[number], readonly string[]> = {
  waiting: ['quote to answer', 'new quote', 'naya quote', 'थोक अनुरोध'],
  active: ['open quotes'],
  offered: ['quote offers', 'offers sent'],
  expiring: ['quote expiring'],
  closed: ['old quotes', 'quote history'],
};
const NETWORK_WORDS: Record<(typeof CONSOLE_SECTIONS)[number], readonly string[]> = {
  queue: ['reports queue', 'reported posts', 'moderation', 'moderation queue', 'spam', 'शिकायत वाली पोस्ट'],
  holds: ['held posts', 'photo review', 'posts on hold'],
  appeals: ['appeal', 'member appeal', 'अपील'],
  verify: [
    'verify mechanic',
    'mechanic verification',
    'mechanic verify karna',
    'verification request',
    'मैकेनिक वेरिफ़ाई',
  ],
  members: ['network member', 'ban mechanic', 'restrict member', 'mechanic members', 'सदस्य'],
  legal: ['takedown', 'legal hold', 'court order', 'remove content'],
  names: ['reserved names', 'blocked names'],
  pinned: ['pinned post', 'featured post'],
  analytics: ['network analytics', 'network numbers', 'community stats'],
  month: ['ustaad of the month', 'monthly award', 'mechanic award'],
  audit: ['my moderation', 'my decisions'],
};
const NETWORK_SETTING_WORDS: Record<(typeof USTAAD_ADMIN_SECTIONS)[number], readonly string[]> = {
  general: ['open the network', 'network settings', 'preview testers', 'who can join'],
  levels: ['hunar points', 'network levels', 'badges', 'हुनर'],
  verify: ['verification settings', 'vouch settings'],
  posts: ['post settings', 'photo limits', 'video length', 'voice note settings'],
  corr: ['autocorrect', 'spelling correction'],
  loc: ['network map', 'zones', 'location settings'],
  feed: ['feed settings', 'like counts'],
  promo: ['network promotions', 'network ads'],
  mod: ['blocked words', 'bad words', 'moderation settings'],
  jobs: ['mechanic jobs', 'job posts settings', 'naukri settings'],
};

/** In this order an equal score is decided: the first one wins (shops' payouts before delivery payouts). */
export const ADMIN_TAB_PLACES: readonly AdminTabPlace[] = [
  // Orders
  tab('orders', 'needs', 'portal.queue_needs', ['route order', 'new order', 'order bhejna', 'send to shop']),
  tab('orders', 'awaiting', 'portal.queue_awaiting', ['shop not answered', 'waiting for shop accept']),
  tab('orders', 'done', 'portal.queue_done', ['orders in delivery', 'packed', 'shipped', 'out for delivery']),
  tab('orders', 'delivered', 'portal.queue_delivered', ['delivered orders', 'डिलीवर ऑर्डर']),
  tab('orders', 'rejected', 'portal.queue_rejected', ['rejected orders']),
  tab('orders', 'cancelled', 'portal.queue_cancelled', ['cancelled orders', 'cancel order', 'रद्द ऑर्डर']),
  tab('orders', 'returned', 'portal.queue_returned', ['failed delivery', 'returned orders']),
  // Refunds
  ...ADMIN_REFUND_VIEWS.map((v) => tab('refunds', v, `refunds.view_${v}`, REFUND_WORDS[v])),
  // Services
  tab('services', 'needs_routing', 'portal.ws_api_view_needs_routing', ['assign workshop', 'route service']),
  tab('services', 'awaiting', 'portal.ws_api_view_awaiting', ['waiting for workshop']),
  tab('services', 'active', 'portal.ws_api_view_active', ['service in progress', 'running services']),
  tab('services', 'closed', 'portal.ws_api_view_closed', ['finished services', 'service history']),
  tab('services', 'types', 'adminServiceTypes.tab', ['service list', 'service tiles', 'service price range']),
  // Roadside
  tab('roadside', 'queue', 'roadside.admin_queue', ['dispatch', 'sos queue', 'send mechanic'], {
    section: 'roadside',
    panel: 'queue',
  }),
  tab(
    'roadside',
    'settings',
    'roadside.admin_settings',
    ['roadside districts', 'roadside charges', 'roadside price', 'roadside advance'],
    { section: 'roadside', panel: 'settings' },
  ),
  // Support
  tab('support', 'active', 'support.filter_active', ['open tickets', 'unanswered']),
  tab('support', 'done', 'support.filter_done', ['closed tickets', 'solved complaints']),
  // Partners
  {
    section: 'partners',
    tab: 'list',
    title: 'adminShell.part_list',
    words: ['shops', 'workshops', 'add workshop', 'suspend shop', 'pause shop', 'mechanics list', 'दुकानें'],
    isScreen: true,
  },
  tab(
    'partners',
    'prices',
    'adminShell.part_prices',
    ['price request', 'approve price', 'shop price change'],
    {
      section: 'partners',
      panel: 'price_requests',
    },
  ),
  tab(
    'partners',
    'invites',
    'adminShell.part_invites',
    ['invite', 'invitation', 'invite shop', 'seller invite', 'dukaan jodna', 'आमंत्रण'],
    { section: 'partners', panel: 'invites' },
  ),
  tab('partners', 'agreement', 'adminShell.part_agreement', ['agreement', 'contract', 'seller terms'], {
    section: 'partners',
    panel: 'agreement',
  }),
  tab(
    'partners',
    'changes',
    'adminShell.part_changes',
    ['workshop pin change', 'workshop gstin change', 'workshop change request'],
    { section: 'partners', panel: 'workshop_changes' },
  ),
  tab(
    'partners',
    'payouts',
    'adminShell.part_payouts',
    ['payout', 'shop payouts', 'pay shops', 'money owed', 'dukaan ka paisa', 'दुकान का भुगतान'],
    { section: 'partners', panel: 'payouts' },
  ),
  // Delivery
  tab('delivery', 'jobs', 'deliveryAdmin.tab_jobs', ['delivery jobs', 'assign delivery', 'assign rider'], {
    section: 'delivery',
    panel: 'jobs',
  }),
  tab(
    'delivery',
    'applications',
    'deliveryAdmin.tab_applications',
    ['delivery agent application', 'new rider'],
    { section: 'delivery', panel: 'applications' },
  ),
  tab(
    'delivery',
    'agents',
    'deliveryAdmin.tab_agents',
    ['rider', 'riders', 'delivery boy', 'delivery agent', 'डिलीवरी बॉय'],
    { section: 'delivery', panel: 'agents' },
  ),
  tab(
    'delivery',
    'payouts',
    'deliveryAdmin.tab_payouts',
    ['rider payout', 'agent payout', 'pay agents', 'delivery boy salary'],
    { section: 'delivery', panel: 'payouts' },
  ),
  tab(
    'delivery',
    'requests',
    'deliveryAdmin.tab_requests',
    ['shop delivers itself', 'delivery mode request'],
    {
      section: 'delivery',
      panel: 'requests',
    },
  ),
  tab('delivery', 'settings', 'deliveryAdmin.tab_settings', ['delivery pay settings'], {
    section: 'delivery',
    panel: 'settings',
  }),
  // Quotes
  ...ADMIN_QUOTE_VIEWS.map((v) => tab('quotes', v, `quote.api_admin_view_${v}`, QUOTE_WORDS[v])),
  // Reviews
  tab('applications', 'waiting', 'portal.apps_tab_waiting', [
    'new application',
    'application to approve',
    'approve shop',
    'approve workshop',
    'naya aavedan',
    'नया आवेदन',
  ]),
  tab('applications', 'decided', 'portal.apps_tab_decided', [
    'approved applications',
    'rejected applications',
    'old applications',
    'purane aavedan',
    'पुराने आवेदन',
  ]),
  tab('reviews', 'pending', 'reviews.api_admin_tab_pending', ['approve review', 'new review']),
  tab('reviews', 'approved', 'reviews.api_admin_tab_approved', ['published reviews']),
  tab('reviews', 'hidden', 'reviews.api_admin_tab_hidden', ['hidden reviews']),
  // Customers
  tab(
    'customers',
    'accounts',
    'adminShell.part_accounts',
    ['find customer', 'customer search', 'block customer'],
    {
      section: 'customers',
      panel: 'accounts',
    },
  ),
  tab(
    'customers',
    'cod',
    'adminShell.part_cod',
    ['cod', 'cash on delivery', 'cod request', 'approve cod', 'cash payment', 'कैश ऑन डिलीवरी'],
    { section: 'customers', panel: 'cod' },
  ),
  tab(
    'customers',
    'signups',
    'adminShell.part_signups',
    ['signup', 'sign up', 'incomplete sign up', 'otp not received', 'lost customers', 'साइन अप'],
    { section: 'customers', panel: 'signups' },
  ),
  // Customers' vehicles
  tab('garage', 'flags', 'adminGarage.tab_flags', ['owner flag', 'wrong service entry'], {
    section: 'garage',
    panel: 'flags',
  }),
  tab('garage', 'odometer', 'adminGarage.tab_odometer', ['odometer', 'km reading', 'meter reading'], {
    section: 'garage',
    panel: 'odometer',
  }),
  tab('garage', 'photos', 'adminGarage.tab_photos', ['vehicle photo', 'gaadi ki photo', 'गाड़ी की फ़ोटो'], {
    section: 'garage',
    panel: 'photos',
  }),
  tab('garage', 'parts', 'adminGarage.tab_parts', ['part life', 'service interval', 'km interval'], {
    section: 'garage',
    panel: 'parts',
  }),
  tab(
    'garage',
    'papers',
    'adminGarage.tab_papers',
    ['insurance reminder', 'puc reminder', 'paper reminder'],
    {
      section: 'garage',
      panel: 'papers',
    },
  ),
  // Catalogue
  tab('catalogue', 'products', 'adminShell.part_products', [
    'add product',
    'edit product',
    'product price',
    'import csv',
    'mrp',
  ]),
  tab('catalogue', 'segments', 'adminShell.part_segments', [
    'vehicle type',
    'two wheeler',
    'truck',
    'tractor',
  ]),
  tab('catalogue', 'synonyms', 'adminShell.part_synonyms', ['synonyms', 'search synonyms', 'spelling']),
  tab('catalogue', 'vehicles', 'adminShell.part_vehicles', [
    'vehicle list',
    'makes and models',
    'bike models',
    'add vehicle model',
  ]),
  tab('catalogue', 'reco', 'adminShell.part_reco', [
    'recommendation',
    'related products',
    'suggestions rules',
  ]),
  tab('catalogue', 'boosts', 'adminShell.part_boosts', ['boost', 'sponsored', 'ranking', 'promote product']),
  // Coins
  tab('coins', 'adjust', 'adminShell.part_adjust', ['give coins', 'add coins', 'coins dena']),
  tab('coins', 'activity', 'adminShell.part_activity', ['coin history', 'coin ledger']),
  // Content and layout
  tab('content', 'texts', 'adminShell.part_texts', ['banner', 'headline', 'website text', 'hero text']),
  tab('content', 'policies', 'adminShell.part_policies', [
    'policy',
    'privacy policy',
    'terms',
    'refund policy',
    'नीति',
    'नियम',
  ]),
  {
    section: 'layout',
    tab: 'home',
    title: 'adminShell.part_home',
    words: ['homepage', 'home sections', 'home page order'],
    isScreen: true,
  },
  tab('layout', 'search', 'adminShell.part_searchPages', ['search pages', 'search shortcuts']),
  // WhatsApp has two places with one name. "whatsapp" alone means the numbers and the people (founder 2026-12-25), so this
  // tab of Analytics stands before the texts under Notifications.
  tab(
    'analytics',
    'whatsapp',
    'workshopAnalytics.admin_tab_whatsapp',
    [
      'whatsapp report',
      'whatsapp analytics',
      'who wrote on whatsapp',
      'who got a whatsapp message',
      'whatsapp kisko gaya',
      'whatsapp kisne likha',
      'whatsapp numbers',
      'व्हाट्सऐप रिपोर्ट',
      'व्हाट्सऐप किसने लिखा',
    ],
    { section: 'analytics', panel: 'whatsapp' },
  ),
  // Notifications
  tab('notifications', 'whatsapp', 'adminEmails.tab_whatsapp', [
    'whatsapp',
    'whatsapp template',
    'whatsapp message',
    'meta template',
    'whatsapp budget',
  ]),
  tab('notifications', 'emails', 'adminEmails.tab_emails', ['email', 'email template', 'mail', 'ईमेल']),
  tab('notifications', 'notices', 'adminNotices.tab_notices', ['bell', 'push message', 'app message', 'घंटी']),
  tab(
    'notifications',
    'campaigns',
    'adminCampaigns.tab',
    [
      'whatsapp campaign',
      'bulk message',
      'bulk whatsapp',
      'message to many',
      'broadcast',
      'invite mechanics',
      'sabko message',
      'व्हाट्सऐप अभियान',
      'सबको संदेश',
    ],
    { section: 'notifications', panel: 'campaigns' },
  ),
  // Chatbot
  tab('chatbot', 'suggestions', 'adminChatbot.tab_suggestions', [
    'chatbot suggestions',
    'unanswered questions',
  ]),
  tab('chatbot', 'answers', 'adminChatbot.tab_answers', [
    'faq',
    'chatbot answers',
    'bot answers',
    'सवाल जवाब',
  ]),
  tab('chatbot', 'notes', 'adminChatbot.tab_notes', ['chatbot notes', 'bot knowledge']),
  // Analytics
  tab('analytics', 'overview', 'workshopAnalytics.admin_tab_overview', ['orders and sales', 'sales report']),
  tab('analytics', 'workshops', 'workshopAnalytics.admin_tab_workshops', ['workshop numbers']),
  tab(
    'analytics',
    'growth',
    'workshopAnalytics.admin_tab_growth',
    ['growth', 'retention', 'active users', 'dau mau', 'cart', 'abandoned cart', 'left the cart'],
    { section: 'analytics', panel: 'growth' },
  ),
  tab(
    'analytics',
    'links',
    'workshopAnalytics.admin_tab_links',
    ['utm', 'link', 'qr code', 'poster', 'campaign', 'instagram link', 'पोस्टर'],
    { section: 'analytics', panel: 'links' },
  ),
  // Mechanic Network: the console's sections, then its settings (addresses `?section=` and `?section=settings&sec=`).
  ...CONSOLE_SECTIONS.map((s): AdminTabPlace => ({
    section: 'ustaad',
    tab: s,
    title: `ustaad.console.sec_${s}`,
    words: NETWORK_WORDS[s],
    query: `section=${s}`,
    // "My actions" is open to everybody who can open the console.
    ...(s === 'audit' ? {} : { panel: { section: 'ustaad' as const, panel: s } }),
  })),
  ...USTAAD_ADMIN_SECTIONS.map((s): AdminTabPlace => ({
    section: 'ustaad',
    tab: `set_${s}`,
    title: `ustaad.admin.sec_${s}`,
    words: NETWORK_SETTING_WORDS[s],
    query: `section=settings&sec=${s}`,
    panel: { section: 'ustaad', panel: 'settings' },
  })),
];

/**
 * The words for the screens themselves. A word that means one tab stands at that tab only ("policy", "invite"): at the
 * screen too, the screen would win and the person would have to look for the tab.
 */
export const ADMIN_SECTION_WORDS: Record<AdminSection, readonly string[]> = {
  overview: ['home', 'dashboard', 'overview', 'today', 'aaj', 'डैशबोर्ड', 'सारांश', 'आज'],
  analytics: [
    'stats',
    'traffic',
    'numbers',
    'visitor',
    'visitors',
    'report',
    'sales',
    'revenue',
    'turnover',
    'bikri',
    'aankde',
    'आँकड़े',
    'बिक्री',
    'विज़िटर',
  ],
  orders: ['order', 'order queue', 'routing', 'assign shop', 'naya order', 'ऑर्डर', 'नया ऑर्डर'],
  refunds: ['refund', 'money back', 'paisa wapas', 'रिफंड', 'पैसा वापस'],
  services: ['service', 'servicing', 'workshop booking', 'booking', 'सर्विस', 'बुकिंग'],
  roadside: ['roadside', 'rsa', 'breakdown', 'towing', 'puncture', 'sos', 'रोडसाइड', 'पंक्चर'],
  delivery: ['delivery', 'delivery agents', 'डिलीवरी'],
  quotes: ['quote', 'bulk order', 'wholesale', 'thok', 'थोक', 'कोटेशन'],
  applications: ['application', 'apply', 'new partner', 'approve partner', 'naya partner', 'आवेदन'],
  partners: ['partner', 'shop', 'seller', 'vendor', 'dukaan', 'dukandar', 'दुकान', 'विक्रेता', 'पार्टनर'],
  ustaad: [
    'mechanic',
    'ustaad',
    'community',
    'network',
    'mistri',
    'mechanic network',
    'मैकेनिक',
    'मिस्त्री',
    'उस्ताद',
  ],
  catalogue: [
    'product',
    'products',
    'part numbers',
    'hsn',
    'hsn code',
    'brand',
    'price',
    'item',
    'saman',
    'उत्पाद',
    'प्रोडक्ट',
    'ब्रांड',
    'कीमत',
  ],
  customers: ['customer', 'user', 'buyer', 'grahak', 'ग्राहक'],
  reviews: ['review', 'rating', 'stars', 'feedback', 'रिव्यू', 'रेटिंग'],
  support: ['support', 'ticket', 'complaint', 'help', 'inbox', 'shikayat', 'शिकायत', 'सहायता'],
  coins: ['coin', 'loyalty', 'reward', 'कॉइन'],
  coupons: ['coupon', 'offer', 'discount', 'promo code', 'chhoot', 'कूपन', 'छूट', 'ऑफ़र'],
  content: ['site text', 'website content', 'pages', 'logo'],
  layout: ['home page', 'homepage layout'],
  settings: ['setting', 'configuration', 'सेटिंग'],
  notifications: ['notification', 'message', 'alert', 'सूचना', 'संदेश'],
  staff: ['add staff', 'employee', 'team', 'role', 'permission', 'karmchari', 'स्टाफ़', 'कर्मचारी'],
  audit: ['history', 'activity log', 'who changed', 'kisne badla', 'ऑडिट'],
  exports: [
    'export',
    'csv',
    'excel',
    'download',
    // What the accountant asks for is made from these files.
    'invoice',
    'tax invoice',
    'tax',
    'gst report',
    'bill',
    'डाउनलोड',
    'इनवॉइस',
    'टैक्स',
    'जीएसटी रिपोर्ट',
  ],
  errors: ['error', 'sentry', 'bug', 'crash', 'website problem', 'गड़बड़ी'],
  usage: ['limit', 'free limits', 'storage', 'server', 'database', 'backup', 'system health', 'free plan'],
  ai_cost: ['ai', 'ai usage', 'ai cost', 'ai bill', 'ai kharcha'],
  chatbot: ['bot', 'assistant', 'ask mechdost', 'चैटबॉट'],
  garage: ['vehicle', 'customer vehicle', 'my vehicles', 'gaadi', 'garage', 'गाड़ी', 'वाहन'],
  account: [
    'password',
    'change password',
    'my devices',
    'sign out devices',
    'my roles',
    'mera khata',
    'my profile',
    'पासवर्ड',
  ],
};

/**
 * Words for whole categories of Settings, beside their names. Our own company's details stand in one card there; "gstin" alone
 * means ours, a workshop's stands under Partners, Changes.
 */
export const ADMIN_CATEGORY_WORDS: Readonly<Partial<Record<SettingsCategoryId, readonly string[]>>> = {
  store: [
    'company',
    'company details',
    'company gstin',
    'gstin',
    'cin',
    'legal name',
    'company address',
    'store address',
    'registered address',
    'support number',
    'support phone',
    'phone number',
    'grievance officer',
    'कंपनी',
    'कंपनी का पता',
    'सपोर्ट नंबर',
  ],
  support: ['support number', 'support hours'],
};
