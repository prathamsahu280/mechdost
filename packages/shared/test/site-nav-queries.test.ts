/**
 * Real-world queries for the header search's page finding (founder 2026-12-02: "make it smart"): questions,
 * Hinglish, Hindi, typos, word order, plurals, partial words. Each row is the destination a person obviously wants
 * first. The suite must stay at 95 % top-1 or better; the score is printed on every run.
 */
import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import hi from '../src/i18n/hi.json';
import {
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
});

/**
 * Held-out queries, written after the phrase table was tuned and never used to tune it: the honest score. Reported
 * with a lower floor (85 %), so a phrase change that hurts unseen wording shows up.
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

describe('page finding: held-out queries', () => {
  it('scores at least 85 % top-1 on wording it was not tuned for', () => {
    const misses: string[] = [];
    for (const [q, want] of HELD_OUT) {
      const got = matchDestinations(q, EN)[0]?.id ?? '(none)';
      if (got !== want) misses.push(`${q} → ${got} (want ${want})`);
    }
    const score = (HELD_OUT.length - misses.length) / HELD_OUT.length;
    console.warn(
      `site-nav held-out top-1: ${String(HELD_OUT.length - misses.length)}/${String(HELD_OUT.length)} = ${(score * 100).toFixed(1)} %`,
    );
    if (misses.length) console.warn(misses.join('\n'));
    expect(score).toBeGreaterThanOrEqual(0.85);
  });
});
