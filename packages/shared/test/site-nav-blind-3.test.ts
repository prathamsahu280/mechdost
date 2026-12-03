/**
 * Third blind set (2026-12-03, Q-SEARCH-5): BLIND, NOT TUNED. 64 long conversational queries (Hinglish, Hindi,
 * English, with misspellings) written by a separate model that never saw the matcher; the file stayed sealed (only
 * row counts were checked) until the matcher was frozen in commit 0cdcfae7, then run once. Its score is the honest
 * measure of Q-SEARCH-5. Do not add phrases, synonyms or scoring rules for its misses: write a fourth set instead.
 * Caveat: the same model, from a near-identical brief, also wrote the development set in site-nav-queries.test.ts
 * (19 of these rows overlap it by 70 % of their words or more, 4 exactly), so the sets are correlated.
 */
import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import {
  SITE_DESTINATIONS,
  destinationAudience,
  matchDestinations,
  type NavCandidate,
} from '../src/search/site-nav';

const PORTAL = new Set(['admin', 'shop', 'workshop', 'delivery_agent']);
const EN: NavCandidate[] = SITE_DESTINATIONS.filter((d) => !PORTAL.has(destinationAudience(d.href))).map(
  (d) => ({
    id: d.id,
    href: d.href,
    title: (en.siteSearch as Record<string, string>)[`dest_${d.id}`] ?? d.id,
    keywords: d.keywords,
  }),
);
/**
 * First (only) run 2026-12-03: 57/64 = 89.1 % top-1, 90.6 % top-3 (the 45 rows not near the development set: 40/45 =
 * 88.9 %). The floor sits a little under it, so it only catches regressions.
 */
const BLIND_3_FLOOR = 0.85;

export const BLIND_3: readonly (readonly [string, string])[] = [
  ['bhai mera order abhi kahan tak pahuncha hai batao', 'track_order'],
  ['yaar maine galti se order kar diya, usko cancel kaise karun', 'track_order'],
  ['where is my package, it was supposed to arrive yesterday', 'track_order'],
  ['mujhe apni gaadi ki servise karwani hai raipur mein', 'workshops'],
  ['pass mein koi achha garej batao jahan repair ho jaye', 'workshops'],
  ['need to book my car for a full service near me', 'workshops'],
  ['गाड़ी की सर्विस करवानी है कोई अच्छा वर्कशॉप दिखाओ', 'workshops'],
  ['bike raste mein band ho gayi hai koi madad bhejo jaldi', 'roadside'],
  ['mere scooter ka puncture ho gaya highway par please help', 'roadside'],
  ['car battery dead hai aur gaadi start nahi ho rahi, towing chahiye', 'roadside'],
  ['गाड़ी खराब हो गई है सड़क पर, टोइंग वाला चाहिए', 'roadside'],
  ['mera rifund kab tak wapas aayega account mein', 'refunds'],
  ['order cancel kiya tha paise abhi tak nahi mile', 'refunds'],
  ['पैसे वापस कब मिलेंगे मेरा रिफंड कहाँ है', 'refunds'],
  ['meri gaadi ka insurance kab expire ho raha hai dekhna hai', 'my_garage'],
  ['PUC ki date yaad dilane wala reminder lagana hai apni bike ka', 'my_garage'],
  ['apni saari gadiyan save karke rakhni hai ek jagah', 'my_garage'],
  ['garage mein jo service booking ki thi uska estimate dikhao', 'my_services'],
  ['mere workshop booking ka status kya hai abhi', 'my_services'],
  ['I want to see the cost estimate for my repair request', 'my_services'],
  ['bhai koi offer ya discount chal raha hai kya abhi', 'offers'],
  ['any coupon code available for first purchase', 'offers'],
  ['सस्ते में सामान मिले ऐसा कोई डील बताओ', 'offers'],
  ['sau tyres ek saath kharidne hain wholesale rate chahiye', 'bulk_quote'],
  ['I need a price quote for buying parts in large quantity', 'bulk_quote'],
  ['maine jo bulk quote manga tha uska reply aaya kya', 'my_quotes'],
  ['mere coins kitne bache hain balance dekhna hai', 'coins'],
  ['reward points ka istemal kaise karte hain yahan', 'coins'],
  ['मेरे सिक्के कितने हैं रिवॉर्ड पॉइंट देखना है', 'coins'],
  ['delivery ka address badalna hai naya add karo', 'addresses'],
  ['please save my home adress for faster checkout', 'addresses'],
  ['ghar ka pata change karna hai sir', 'addresses'],
  ['jo cheez baad mein kharidni hai woh save karke rakhi thi kahan hai', 'wishlist'],
  ['whatsapp aur sms ke messages band karne hain bahut aate hain', 'notification_settings'],
  ['mujhe notifiction aana band karwana hai email ka', 'notification_settings'],
  ['mera account hamesha ke liye delete karna hai', 'privacy_settings'],
  ['I want to download all the data you have about me', 'privacy_settings'],
  ['meri jaankari delete kar do please', 'privacy_settings'],
  ['pasward badalna hai mera, bhool gaya purana', 'profile'],
  ['apna naam aur phone number update karna hai profile mein', 'profile'],
  ['मेरा पासवर्ड और ईमेल बदलना है', 'profile'],
  ['wrong part bhej diya hai, complaint karni hai kahan karun', 'support_requests'],
  ['received a damaged item and want to raise a ticket', 'support_requests'],
  ['पार्ट खराब निकला है शिकायत दर्ज करनी है', 'support_requests'],
  ['customer care se baat karni hai koi number do', 'help'],
  ['I need to talk to someone on whatsapp for support', 'help'],
  ['mujhe apni dukaan par saman bechna hai kaise shuru karun', 'apply_seller'],
  ['my shop wants to start selling parts on your platform', 'apply_seller'],
  ['mera garage hai usko list karwana hai yahan', 'apply_workshop'],
  ['मैं मैकेनिक हूँ और नौकरी के लिए अप्लाई करना है', 'apply_mechanic'],
  ['bike se delivery karke paise kamane hain rider banna hai', 'apply_delivery'],
  ['maine partner ke liye apply kiya tha uska status kya hai', 'application_status'],
  ['mechanics ke liye forum jahan sab apni problem share karte hain', 'mechanic_network'],
  ['ustaad log aapas mein baat kahan karte hain post dalni hai', 'mechanic_network'],
  ['meri company ke paas 40 gaadiyan hain fleet ke liye plan chahiye', 'fleets'],
  ['garage owner ke liye GST invoice wala business kharid', 'business_garages'],
  ['return policy kya hai kitne din mein wapas kar sakte hain', 'policy_returns'],
  ['delivery kitne din mein hoti hai aur shipping charge kitna lagta hai', 'policy_delivery'],
  ['aap log meri personal details ka kya karte ho privacy policy', 'policy_privacy'],
  ['company ka office address aur contact kahan hai', 'policy_company'],
  ['mechanic network mein kya likhna allowed nahi hai rules batao', 'community_rules'],
  ['cart mein jo daala hai uska checkout karna hai', 'cart'],
  ['do products ko side by side compare karna hai', 'compare'],
  ['mera login nahi ho raha naya account banana hai', 'sign_in'],
];

describe('page finding: third blind set (blind, not tuned)', () => {
  it('reports the untuned top-1 and top-3 score', () => {
    const misses: string[] = [];
    let top3 = 0;
    for (const [q, want] of BLIND_3) {
      const got = matchDestinations(q, EN, 3).map((m) => m.id);
      if (got.includes(want)) top3 += 1;
      if (got[0] !== want) misses.push(`${q} → ${got[0] ?? '(none)'} (want ${want})`);
    }
    const top1 = (BLIND_3.length - misses.length) / BLIND_3.length;
    console.warn(
      `site-nav blind-3: top-1 ${String(BLIND_3.length - misses.length)}/${String(BLIND_3.length)} = ${(top1 * 100).toFixed(1)} %, top-3 ${((top3 / BLIND_3.length) * 100).toFixed(1)} %`,
    );
    if (misses.length) console.warn(misses.join('\n'));
    expect(top1).toBeGreaterThanOrEqual(BLIND_3_FLOOR);
  });
});
