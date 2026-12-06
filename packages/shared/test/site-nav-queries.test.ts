/**
 * Real-world queries for the header search's page finding (founder 2026-12-02: "make it smart"): questions,
 * Hinglish, Hindi, typos, word order, plurals, partial words. Each row is the destination a person obviously wants
 * first. The suite must stay at 95 % top-1 or better; the score is printed on every run.
 */
import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import hi from '../src/i18n/hi.json';
import {
  NAV_STRONG,
  SITE_DESTINATIONS,
  destinationAudience,
  matchDestinations,
  type NavCandidate,
} from '../src/search/site-nav';

// What a customer or guest can be offered (portal pages are only for their own role, tested in site-nav.test.ts).
const PORTAL = new Set(['admin', 'shop', 'workshop', 'delivery_agent']);
const titles = (lang: Record<string, string>): NavCandidate[] =>
  SITE_DESTINATIONS.filter((d) => !PORTAL.has(destinationAudience(d.href))).map((d) => ({
    id: d.id,
    href: d.href,
    title: lang[`dest_${d.id}`] ?? d.id,
    keywords: d.keywords,
  }));
/** Set after the blind set's first run (a little under it), so it only catches regressions. */
const BLIND_FLOOR = 0.9; // tuned on 2026-12-03 (76 % → 96 %); now a regression floor
/** Set a little under the tuned score of the second set of long sentences, so it only catches regressions. */
const BLIND_2_FLOOR = 0.85; // first run 2026-12-03 untuned 32.5 %; tuned for Q-SEARCH-5 to 90 %
const EN = titles(en.siteSearch);
const HI = titles(hi.siteSearch);

/** [query, expected top destination]. */
export const QUERIES: readonly (readonly [string, string])[] = [
  // Mechanic Network
  ['mechanic network', 'mechanic_network'],
  ['ustaad network', 'mechanic_network'],
  ['ustaad', 'mechanic_network'],
  ['ustad', 'mechanic_network'],
  ['ustaad app', 'mechanic_network'],
  ['network mechanic', 'mechanic_network'],
  ['mechanic community', 'mechanic_network'],
  ['mechanics forum', 'mechanic_network'],
  ['mistri', 'mechanic_network'],
  ['mechnic network', 'mechanic_network'],
  ['मैकेनिक नेटवर्क', 'mechanic_network'],
  ['उस्ताद', 'mechanic_network'],
  ['talk to other mechanics', 'mechanic_network'],
  // Becoming a mechanic / partner applications
  ['become mechanic', 'apply_mechanic'],
  ['become a mechanic', 'apply_mechanic'],
  ['join as mechanic', 'apply_mechanic'],
  ['mechanic job', 'apply_mechanic'],
  ['mechanic jobs', 'apply_mechanic'],
  ['mistri banna', 'apply_mechanic'],
  ['mistri ki naukri', 'apply_mechanic'],
  ['apply', 'partners'],
  ['apply now', 'partners'],
  ['join', 'partners'],
  ['register', 'partners'],
  ['become partner', 'partners'],
  ['become a partner', 'partners'],
  ['work with us', 'partners'],
  ['job', 'partners'],
  ['naukri', 'partners'],
  ['आवेदन', 'partners'],
  ['sell on mechdost', 'apply_seller'],
  ['how do i sell on mechdost', 'apply_seller'],
  ['seller', 'apply_seller'],
  ['become a seller', 'apply_seller'],
  ['register my shop', 'apply_seller'],
  ['dukaan kholna', 'apply_seller'],
  ['sell spare parts', 'apply_seller'],
  ['apply as seller', 'apply_seller'],
  ['register my garage', 'apply_workshop'],
  ['list my workshop', 'apply_workshop'],
  ['garage owner', 'apply_workshop'],
  ['delivery boy job', 'apply_delivery'],
  ['delivery partner', 'apply_delivery'],
  ['rider job', 'apply_delivery'],
  ['application status', 'application_status'],
  ['is my application approved', 'application_status'],
  // My Garage
  ['my garage', 'my_garage'],
  ['garage', 'my_garage'],
  ['my vehicles', 'my_garage'],
  ['add my bike', 'my_garage'],
  ['service reminder', 'my_garage'],
  ['insurance expiry', 'my_garage'],
  ['puc', 'my_garage'],
  ['meri gaadi', 'my_garage'],
  ['मेरा गैराज', 'my_garage'],
  ['मेरे वाहन', 'my_garage'],
  // Roadside
  ['sos', 'roadside'],
  ['breakdown', 'roadside'],
  ['my bike broke down', 'roadside'],
  ['car broke down', 'roadside'],
  ['puncture', 'roadside'],
  ['flat tyre', 'roadside'],
  ['tow truck', 'roadside'],
  ['battery dead', 'roadside'],
  ['bike not starting', 'roadside'],
  ['gaadi band ho gayi', 'roadside'],
  ['पंक्चर', 'roadside'],
  ['roadside assistance', 'roadside'],
  // Workshops
  ['garage near me', 'workshops'],
  ['workshop near me', 'workshops'],
  ['mechanic near me', 'workshops'],
  ['bike service', 'workshops'],
  ['car service', 'workshops'],
  ['book a service', 'workshops'],
  ['workshops', 'workshops'],
  ['repair', 'workshops'],
  ['वर्कशॉप', 'workshops'],
  // Orders, refunds, support
  ['track order', 'track_order'],
  ['where is my order', 'track_order'],
  ['order kahan hai', 'track_order'],
  ['my orders', 'track_order'],
  ['orders', 'track_order'],
  ['order status', 'track_order'],
  ['cancel my order', 'track_order'],
  ['when will my order arrive', 'track_order'],
  ['ऑर्डर कहाँ है', 'track_order'],
  ['refund', 'refunds'],
  ['where is my refund', 'refunds'],
  ['refund status', 'refunds'],
  ['paisa wapas', 'refunds'],
  ['complaint', 'support_requests'],
  ['wrong part received', 'support_requests'],
  ['damaged part', 'support_requests'],
  // Account
  ['change password', 'profile'],
  ['forgot password', 'profile'],
  ['password', 'profile'],
  ['change phone number', 'profile'],
  ['delete account', 'privacy_settings'],
  ['delete my account', 'privacy_settings'],
  ['download my data', 'privacy_settings'],
  ['my account', 'account'],
  ['account', 'account'],
  ['address', 'addresses'],
  ['change address', 'addresses'],
  ['wishlist', 'wishlist'],
  ['saved items', 'wishlist'],
  ['coins', 'coins'],
  ['rewards', 'coins'],
  ['cash on delivery', 'payments'],
  ['cod', 'payments'],
  ['payment methods', 'payments'],
  ['my bookings', 'my_services'],
  ['approve estimate', 'my_services'],
  // Help
  ['contact', 'help'],
  ['contact us', 'help'],
  ['customer care', 'help'],
  ['help', 'help'],
  ['whatsapp', 'help'],
  ['madad', 'help'],
  ['मदद', 'help'],
  // Shopping pages
  ['offers', 'offers'],
  ['coupon code', 'offers'],
  ['discount', 'offers'],
  ['bulk order', 'bulk_quote'],
  ['wholesale', 'bulk_quote'],
  ['request a quote', 'bulk_quote'],
  ['cart', 'cart'],
  ['checkout', 'cart'],
  ['compare', 'compare'],
  ['compare products', 'compare'],
  ['all products', 'all_products'],
  // Business, policies, sign in
  ['for business', 'business_garages'],
  ['gst invoice', 'business_garages'],
  ['fleet', 'fleets'],
  ['fleet owner', 'fleets'],
  ['return policy', 'policy_returns'],
  ['can i return', 'policy_returns'],
  ['exchange', 'policy_returns'],
  ['shipping charges', 'policy_delivery'],
  ['delivery time', 'policy_delivery'],
  ['privacy policy', 'policy_privacy'],
  ['terms', 'policy_terms'],
  ['about us', 'policy_company'],
  ['sign in', 'sign_in'],
  ['login', 'sign_in'],
  ['log in', 'sign_in'],
  ['sign up', 'sign_in'],
  ['create account', 'sign_in'],
  // Typos and partial words
  ['mecanic network', 'mechanic_network'],
  ['refnd', 'refunds'],
  ['wishlst', 'wishlist'],
  ['roadsid', 'roadside'],
  ['worksho', 'workshops'],
  ['pasword', 'profile'],
  ['complain', 'support_requests'],
];

describe('page finding: real-world queries (top-1)', () => {
  it('has at least 100 queries', () => {
    expect(QUERIES.length).toBeGreaterThanOrEqual(100);
  });

  it('ranks the obvious destination first for at least 95 % of them', () => {
    const misses: string[] = [];
    for (const [q, want] of QUERIES) {
      const got = matchDestinations(q, EN)[0]?.id ?? '(none)';
      if (got !== want) misses.push(`${q} → ${got} (want ${want})`);
    }
    const score = (QUERIES.length - misses.length) / QUERIES.length;
    console.warn(
      `site-nav top-1: ${String(QUERIES.length - misses.length)}/${String(QUERIES.length)} = ${(score * 100).toFixed(1)} %`,
    );
    if (misses.length) console.warn(misses.join('\n'));
    expect(score).toBeGreaterThanOrEqual(0.95);
  });

  it('works the same with the Hindi titles (the /hi page)', () => {
    let hits = 0;
    for (const [q, want] of QUERIES) if ((matchDestinations(q, HI)[0]?.id ?? '') === want) hits += 1;
    expect(hits / QUERIES.length).toBeGreaterThanOrEqual(0.95);
  });

  it('"apply" offers every application (regression, founder 2026-12-02)', () => {
    const ids = matchDestinations('apply', EN, 8).map((m) => m.id);
    for (const id of ['partners', 'apply_seller', 'apply_workshop', 'apply_mechanic', 'apply_delivery'])
      expect(ids).toContain(id);
  });

  it('the old trade account and fleet application searches lead to the bulk price request (decisions 2026-12-06)', () => {
    for (const q of [
      'apply for trade account',
      'trade account',
      'business application',
      'fleet application',
      'fleet enquiry',
    ]) {
      expect(matchDestinations(q, EN)[0]?.id, q).toBe('bulk_quote');
      expect(matchDestinations(q, HI)[0]?.id, `${q} (hi)`).toBe('bulk_quote');
    }
    expect(SITE_DESTINATIONS.some((d) => d.href.startsWith('/business/apply'))).toBe(false);
  });
});

/**
 * Second set, written after the first tuning. Not a clean held-out set: its first run scored 55 % and the synonyms,
 * the 50 % rule and the per-destination adding-up were then added in response to those misses. Kept as a regression
 * check with an 85 % floor; the honest score is the blind set below.
 */
const HELD_OUT: readonly (readonly [string, string])[] = [
  ['how to become a seller', 'apply_seller'],
  ['i want to sell parts', 'apply_seller'],
  ['open my shop on mechdost', 'apply_seller'],
  ['want to join as rider', 'apply_delivery'],
  ['need delivery job', 'apply_delivery'],
  ['how to join mechanic network', 'mechanic_network'],
  ['ustaad community', 'mechanic_network'],
  ['mechanics network', 'mechanic_network'],
  ['my scooter details', 'my_garage'],
  ['when is my service due', 'my_garage'],
  ['bike puncture help', 'roadside'],
  ['car stuck on highway', 'roadside'],
  ['need towing', 'roadside'],
  ['nearest garage', 'workshops'],
  ['bike servicing near me', 'workshops'],
  ['car repair shop', 'workshops'],
  ['where is my parcel', 'track_order'],
  ['my order status', 'track_order'],
  ['order cancel', 'track_order'],
  ['refund kab milega', 'refunds'],
  ['money not received back', 'refunds'],
  ['received wrong item', 'support_requests'],
  ['reset my password', 'profile'],
  ['update email', 'profile'],
  ['remove my account', 'privacy_settings'],
  ['saved products', 'wishlist'],
  ['my coins balance', 'coins'],
  ['pay cash', 'payments'],
  ['whatsapp number', 'help'],
  ['customer support', 'help'],
  ['promo', 'offers'],
  ['bulk buy', 'bulk_quote'],
  ['business account', 'business_garages'],
  ['truck fleet', 'fleets'],
  ['return my product', 'policy_returns'],
  ['delivery charge', 'policy_delivery'],
  ['login page', 'sign_in'],
  ['register shop', 'apply_seller'],
  ['application approved', 'application_status'],
  ['about mechdost', 'policy_company'],
];

describe('page finding: second set (regression)', () => {
  it('stays at 85 % top-1 or better', () => {
    const misses: string[] = [];
    for (const [q, want] of HELD_OUT) {
      const got = matchDestinations(q, EN)[0]?.id ?? '(none)';
      if (got !== want) misses.push(`${q} → ${got} (want ${want})`);
    }
    const score = (HELD_OUT.length - misses.length) / HELD_OUT.length;
    console.warn(
      `site-nav second-set top-1: ${String(HELD_OUT.length - misses.length)}/${String(HELD_OUT.length)} = ${(score * 100).toFixed(1)} %`,
    );
    if (misses.length) console.warn(misses.join('\n'));
    expect(score).toBeGreaterThanOrEqual(0.85);
  });
});

/**
 * First blind set (2026-12-02): 50 queries written by a separate model from the titles only. Its first run scored
 * 76 %; on 2026-12-03 the founder asked to fix the gaps it showed (Hinglish fillers, Hindi verbs, 4-letter typos,
 * "notification band"), so it is now a tuned regression set (96 % after). The honest score is BLIND_2 below.
 */
const BLIND: readonly (readonly [string, string])[] = [
  ['mechanic forum kahan hai', 'mechanic_network'],
  ['ustaad community', 'mechanic_network'],
  ['मैकेनिक नेटवर्क', 'mechanic_network'],
  ['my vehicles kaise dekhu', 'my_garage'],
  ['PUC expiry reminder', 'my_garage'],
  ['गाड़ी की सर्विस याद दिलाना', 'my_garage'],
  ['breakdown ho gaya help', 'roadside'],
  ['गाड़ी खराब हो गई सड़क पर', 'roadside'],
  ['puncture wala kaun aayega', 'roadside'],
  ['workshop near me service booking', 'workshops'],
  ['गाड़ी सर्विस सेंटर बुक करें', 'workshops'],
  ['sab products dikhao', 'all_products'],
  ['offers aur discount', 'offers'],
  ['आज के ऑफर', 'offers'],
  ['bulk order karna hai quote chahiye', 'bulk_quote'],
  ['थोक में ऑर्डर कोट', 'bulk_quote'],
  ['mera order kahan hai', 'track_order'],
  ['ordr tracking', 'track_order'],
  ['मेरा ऑर्डर ट्रैक', 'track_order'],
  ['meri service request status', 'my_services'],
  ['workshop booking history', 'my_services'],
  ['mere bulk quotes dikhao', 'my_quotes'],
  ['refund kab aayega', 'refunds'],
  ['पैसे वापस कब मिलेंगे', 'refunds'],
  ['damaged item complaint kahan karu', 'support_requests'],
  ['गलत सामान आया शिकायत', 'support_requests'],
  ['coins kaise use kare', 'coins'],
  ['reward points balance', 'coins'],
  ['cash on delivery ka option', 'payments'],
  ['UPI payment method add', 'payments'],
  ['saved address change', 'addresses'],
  ['पता बदलना', 'addresses'],
  ['wishlist mein save', 'wishlist'],
  ['notification band karna hai', 'notification_settings'],
  ['account delete kaise kare', 'privacy_settings'],
  ['मेरा डेटा डाउनलोड', 'privacy_settings'],
  ['password change karna', 'profile'],
  ['naam update karna profile', 'profile'],
  ['mera account', 'account'],
  ['notifications dikhao', 'notifications'],
  ['cart dekhna', 'cart'],
  ['products compare karna', 'compare'],
  ['whatsapp pe baat karni hai', 'help'],
  ['login karna hai', 'sign_in'],
  ['नया अकाउंट बनाना', 'sign_in'],
  ['dukan kaise khole MechDost pe', 'apply_seller'],
  ['workshop register karna', 'apply_workshop'],
  ['delivery rider ki naukri', 'apply_delivery'],
  ['मेरी application status', 'application_status'],
  ['GST invoice business account', 'business_garages'],
];

describe('page finding: blind set (honest score)', () => {
  it('reports the untuned top-1 score', () => {
    const misses: string[] = [];
    for (const [q, want] of BLIND) {
      const got = matchDestinations(q, EN)[0]?.id ?? '(none)';
      if (got !== want) misses.push(`${q} → ${got} (want ${want})`);
    }
    const score = (BLIND.length - misses.length) / BLIND.length;
    console.warn(
      `site-nav blind top-1: ${String(BLIND.length - misses.length)}/${String(BLIND.length)} = ${(score * 100).toFixed(1)} %`,
    );
    if (misses.length) console.warn(misses.join('\n'));
    expect(score).toBeGreaterThanOrEqual(BLIND_FLOOR);
  });
});

/**
 * Second set of long sentences (2026-12-03): 40 queries by a separate model that saw only the page ids and one-line
 * descriptions. First run untuned: 13/40 = 32.5 %. The founder then chose "improve free matching" (Q-SEARCH-5) and the
 * long-sentence scoring was tuned against it, so it is now a regression set. The honest score is BLIND_3 in
 * `site-nav-blind-3.test.ts`.
 */
const BLIND_2: readonly (readonly [string, string])[] = [
  ['mistri ka forum kahan hai', 'mechanic_network'],
  ['meri gaadi ki insurance expiry kab hai', 'my_garage'],
  ['गाड़ी के कागज़ और PUC की याद दिलाओ', 'my_garage'],
  ['raste mein gaadi band ho gayi help chahiye', 'roadside'],
  ['tyre puncture ho gaya abhi kaun aayega', 'roadside'],
  ['bike service karwani hai kisi garage mein', 'workshops'],
  ['सर्विस सेंटर बुक करना है', 'workshops'],
  ['sabhi saman dikhao', 'all_products'],
  ['ongoing sale aur discount kahan milega', 'offers'],
  ['thok mein order karna hai 50 pieces ka quote', 'bulk_quote'],
  ['mera parcel abhi kahan pahuncha', 'track_order'],
  ['गाड़ी की सर्विस की मेरी बुकिंग कहाँ है', 'my_services'],
  ['paisa wapas kab aayega', 'refunds'],
  ['galat cheez aayi hai complaint karni hai', 'support_requests'],
  ['reward points kitne bache hain', 'coins'],
  ['payment kis tarah karein cash on delivery', 'payments'],
  ['ghar ka pata badalna hai delivery address', 'addresses'],
  ['पसंद की चीज़ें सेव करके रखो', 'wishlist'],
  ['notification band karni hai sms wale', 'notification_settings'],
  ['mera account hamesha ke liye hatao data download', 'privacy_settings'],
  ['naam aur password badalna hai', 'profile'],
  ['mera khaata dikhao', 'account'],
  ['basket mein kya hai dekhna hai', 'cart'],
  ['do cheezon ka muqabla karna hai', 'compare'],
  ['kisi se seedhe baat karni hai help chahiye whatsapp', 'help'],
  ['लॉग इन कैसे करूँ नया अकाउंट', 'sign_in'],
  ['apni dukaan MechDost par chalana chahta hoon', 'apply_seller'],
  ['mera workshop yahan list karna hai', 'apply_workshop'],
  ['mistri ki naukri chahiye join karna hai', 'apply_mechanic'],
  ['bike se delivery ka kaam karna hai rider banna', 'apply_delivery'],
  ['meri application ka kya hua status', 'application_status'],
  ['partner banna hai kaise judein', 'partners'],
  ['company ke GST bill chahiye garage ke liye', 'business_garages'],
  ['meri gaadiyon ka bada fleet hai', 'fleets'],
  ['maal wapas karne ki policy kya hai', 'policy_returns'],
  ['delivery kitne din mein hogi aur payment ka tareeka', 'policy_delivery'],
  ['आपकी डेटा प्राइवेसी नीति', 'policy_privacy'],
  ['niyam aur shartein padhni hain', 'policy_terms'],
  ['office ka pata aur contact number kya hai', 'policy_company'],
  ['password bhool gaya login nahi ho raha', 'sign_in'],
];

/** Top-1 and top-3 share of a set, with the misses printed (the scores are read from the test log). */
export function evaluate(
  name: string,
  set: readonly (readonly [string, string])[],
  candidates: readonly NavCandidate[] = EN,
): { top1: number; top3: number } {
  const misses: string[] = [];
  let top3 = 0;
  for (const [q, want] of set) {
    const got = matchDestinations(q, candidates, 3).map((m) => m.id);
    if (got.includes(want)) top3 += 1;
    if (got[0] !== want) misses.push(`${q} → ${got[0] ?? '(none)'} (want ${want})`);
  }
  const top1 = (set.length - misses.length) / set.length;
  console.warn(
    `site-nav ${name}: top-1 ${String(set.length - misses.length)}/${String(set.length)} = ${(top1 * 100).toFixed(1)} %, top-3 ${((top3 / set.length) * 100).toFixed(1)} %`,
  );
  if (misses.length) console.warn(misses.join('\n'));
  return { top1, top3: top3 / set.length };
}

describe('page finding: second set of long sentences (tuned, regression)', () => {
  it('stays at its floor', () => {
    expect(evaluate('blind-2 (tuned)', BLIND_2).top1).toBeGreaterThanOrEqual(BLIND_2_FLOOR);
  });
});

/**
 * Long conversational sentences (Q-SEARCH-5): the key words carry the match whatever the filler around them; Hinglish
 * verb forms and postpositions, transliteration variants and Devanagari loanwords are understood. Written by hand for
 * the matcher's behaviour (not from any blind set).
 */
const LONG: readonly (readonly [string, string])[] = [
  ['car ki servicing karwani hai koi achha garage batao', 'workshops'],
  ['sarvis karwana hai bike ka', 'workshops'],
  ['garej dhundhna hai paas mein', 'workshops'],
  ['सर्विस सेंटर ढूंढना है', 'workshops'],
  ['mera rifund abhi tak nahi aaya', 'refunds'],
  ['रिफंड कब आएगा', 'refunds'],
  ['oder kab tak aayega bhai', 'track_order'],
  ['mujhe apna pasward badalna hai', 'profile'],
  ['delivery address badalna hai mera', 'addresses'],
  ['meri workshop booking ka status kya hai abhi', 'my_services'],
  ['mechanic network ke rules kya hain', 'community_rules'],
  ['whatsapp ke message band karne hain', 'notification_settings'],
  ['naya account kaise banaye yahan', 'sign_in'],
  ['mistri hoon kaam chahiye mujhe', 'apply_mechanic'],
  ['yaar meri bike ki insurance kab khatam hogi', 'my_garage'],
  ['koi coupon code chal raha hai kya aaj', 'offers'],
];

describe('page finding: long conversational sentences (Q-SEARCH-5)', () => {
  it('finds the page from the key words whatever the filler', () => {
    expect(evaluate('long', LONG).top1).toBe(1);
  });

  it('works the same with the Hindi titles', () => {
    expect(evaluate('long (hi titles)', LONG, HI).top1).toBeGreaterThanOrEqual(0.9);
  });

  it('a long product sentence never puts a page above the products', () => {
    for (const q of [
      'swift ke liye exide battery chahiye',
      'bike ka engine oil kitne ka hai',
      'activa ka brake pad kahan milega',
      'mujhe castrol 20w40 oil chahiye 1 litre',
      'splendor ke liye tyre ka price batao',
      'car ki headlight bulb chahiye',
      'मुझे बाइक की बैटरी चाहिए',
      'pulsar ka clutch cable chahiye jaldi',
      'i need a battery for my honda city',
      'gasket chahiye activa ke liye jaldi',
      'radiator ka price kya hai bhai',
    ]) {
      const best = matchDestinations(q, EN)[0];
      expect(best === undefined || best.score < NAV_STRONG, `${q} → ${best?.id ?? ''}`).toBe(true);
    }
  });

  it('a short product search with a word no page knows never puts a page above the products', () => {
    for (const q of [
      'bike repair kit',
      'car service kit',
      'bike service manual',
      'car vacuum cleaner',
      'bike phone holder',
      'car air freshener',
    ]) {
      const best = matchDestinations(q, EN)[0];
      expect(best === undefined || best.score < NAV_STRONG, `${q} → ${best?.id ?? ''}`).toBe(true);
    }
  });

  it('unrelated chatter finds no page', () => {
    for (const q of ['aaj mausam kaisa hai bhai', 'hello kaise ho aap sab', 'cricket score kya hua'])
      expect(matchDestinations(q, EN), q).toEqual([]);
  });
});

/**
 * Third set of long sentences (2026-12-03, Q-SEARCH-5): 63 queries by a separate model from the page list. Its text
 * was seen while the matcher was being reworked, so it is a development set (tuned), not a blind score. The honest
 * score is BLIND_3 in `site-nav-blind-3.test.ts`.
 */
const LONG_DEV: readonly (readonly [string, string])[] = [
  ['bhai mere order ka status kahan tak pahuncha hai batao', 'track_order'],
  ['mera oder abhi tak nahi aaya kahan hai yaar', 'track_order'],
  ['order cancel karna hai jaldi se please kaise karun', 'track_order'],
  ['मेरा ऑर्डर कहाँ तक पहुँचा है बताओ', 'track_order'],
  ['gadi ki sarvis karwani hai paas mein garage kahan hai', 'workshops'],
  ['bike ki servise ke liye nearby garej dikhao', 'workshops'],
  ['I want to book a car service at a good garage near me', 'workshops'],
  ['मेरी गाड़ी की सर्विस करवानी है पास का वर्कशॉप बताओ', 'workshops'],
  ['raste mein gadi kharab ho gayi hai madad chahiye abhi', 'roadside'],
  ['bike ka tyre puncture ho gaya highway pe kya karu', 'roadside'],
  ['गाड़ी की बैटरी डेड हो गई है रास्ते में कोई मदद भेजो', 'roadside'],
  ['car breakdown on the road need towing help urgently', 'roadside'],
  ['mera rifund kab tak aayega paisa wapas kab milega', 'refunds'],
  ['order cancel hua tha paise wapas nahi aaye abhi tak', 'refunds'],
  ['रिफंड का स्टेटस कहाँ देखें मेरे पैसे वापस चाहिए', 'refunds'],
  ['meri gadi ka insurance kab khatam ho raha hai dekhna hai', 'my_garage'],
  ['PUC expiry aur service reminder kahan dikhega mere vehicle ka', 'my_garage'],
  ['apni saved gaadiyan aur documents ek jagah dekhne hain', 'my_garage'],
  ['mechanic log aapas mein baat karte hain wo group kahan hai', 'mechanic_network'],
  ['ustaad network pe post kaise dekhun mechanics ki', 'mechanic_network'],
  ['मैकेनिक कम्युनिटी में दूसरे उस्ताद की पोस्ट पढ़नी है', 'mechanic_network'],
  ['koi acha discount ya coupon chal raha hai kya abhi', 'offers'],
  ['any deals or festival discounts running this week', 'offers'],
  ['थोक में पार्ट्स खरीदने के लिए कोटेशन चाहिए', 'bulk_quote'],
  ['bulk mein bahut saara maal lena hai rate quote chahiye', 'bulk_quote'],
  ['maine jo bulk quote manga tha uska jawab aaya kya', 'my_quotes'],
  ['meri workshop booking ka estimate aur status dekhna hai', 'my_services'],
  ['garage ne meri service request pe kya update diya batao', 'my_services'],
  ['mujhe galat part mil gaya hai complaint kaise karun', 'support_requests'],
  ['received a damaged part and want to raise a ticket', 'support_requests'],
  ['खराब पार्ट आया है शिकायत दर्ज करनी है', 'support_requests'],
  ['mere coins kitne bache hain balance batao', 'coins'],
  ['reward points ka balance kahan check karun', 'coins'],
  ['UPI ya cash on delivery wala payment option set karna hai', 'payments'],
  ['naya delivery adress add karna hai ghar ka', 'addresses'],
  ['पता बदलना है डिलीवरी का नया एड्रेस डालना है', 'addresses'],
  ['jo cheez baad mein kharidni hai wo kahan save hoti hai', 'wishlist'],
  ['WhatsApp aur SMS ke message band karne hain bahut aate hain', 'notification_settings'],
  ['stop promotional emails and whatsapp alerts please', 'notification_settings'],
  ['mera account delete karna hai aur data download bhi', 'privacy_settings'],
  ['I want to delete my account and download all my data', 'privacy_settings'],
  ['pasward badalna hai aur naam bhi change karna hai', 'profile'],
  ['मेरा मोबाइल नंबर और ईमेल बदलना है प्रोफाइल में', 'profile'],
  ['mere saare alerts aur messages kahan dikhenge', 'notifications'],
  ['cart mein jo daala hai uska checkout karna hai', 'cart'],
  ['do products ko side by side compare karna hai', 'compare'],
  ['customer care se baat karni hai whatsapp number do', 'help'],
  ['I need to talk to support about a problem', 'help'],
  ['login karna hai ya naya account banana hai kaise', 'sign_in'],
  ['apni dukaan MechDost pe becha karni hai kaise judun', 'apply_seller'],
  ['I own a shop and want to sell parts on your platform', 'apply_seller'],
  ['mera garage list karwana hai platform pe kya process hai', 'apply_workshop'],
  ['मैं मैकेनिक हूँ और नौकरी के लिए आवेदन करना है', 'apply_mechanic'],
  ['delivery boy ki job karni hai rider banna hai', 'apply_delivery'],
  ['maine partner ke liye apply kiya tha uska status kya hai', 'application_status'],
  ['garage ke liye GST invoice aur business purchase chahiye', 'business_garages'],
  ['meri 20 gaadiyon ki fleet hai uske liye kya plan hai', 'fleets'],
  ['delivery kitne din mein hoti hai aur shipping charge kitna lagta hai', 'policy_delivery'],
  ['return aur refund ki policy kya hai padhna hai', 'policy_returns'],
  ['company ka office address aur contact detail kahan hai', 'policy_company'],
  ['mechanic network mein kya allowed hai aur kya nahi rules batao', 'community_rules'],
  ['workshop booking ki terms and conditions padhni hain', 'policy_service'],
  ['aap log mera personal data kaise use karte ho privacy policy', 'policy_privacy'],
];
const LONG_DEV_FLOOR = 0.9; // tuned 2026-12-03 (Q-SEARCH-5): 33.3 % before, 93.7 % after

describe('page finding: third set of long sentences (development set, tuned)', () => {
  it('stays at its floor', () => {
    expect(evaluate('long-dev (tuned)', LONG_DEV).top1).toBeGreaterThanOrEqual(LONG_DEV_FLOOR);
  });
});
