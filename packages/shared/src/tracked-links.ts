/**
 * Links that carry UTM tags (Admin → Analytics → Links, founder 2026-12-24: "in the admin we need a section for tracking the
 * utm links too"). The list gives the links we made ourselves a plain name; a tag that is not on it is shown as it is.
 *
 * To add a link: one line in `KNOWN_LINKS` with its tags exactly as in the address (a tag that is not there = '') and a name in
 * both languages. A link is its source, medium, campaign AND content together: the mechanic QR code and poster 4 share the
 * campaign `mechanic` and are different links. Zod-free (the answer's schema is `admin-links-api.ts`).
 */
import { utm } from './first-touch';
import type { BotUtmContent } from './utm';

export interface LinkTags {
  source: string;
  /** Empty when the address has no `utm_medium` (all our QR codes): a real value, not a gap. */
  medium: string;
  campaign: string;
  content: string;
}

/** `given` = links we hand out (posters, QR codes, Instagram, the WhatsApp assistant); `own` = links in our own messages. */
export const LINK_GROUPS = ['given', 'own'] as const;
export type LinkGroup = (typeof LINK_GROUPS)[number];

export interface KnownLink extends LinkTags {
  group: LinkGroup;
  name: { en: string; hi: string };
}

/** What people do after a link besides signing up and ordering. */
export const LINK_GOALS = [
  'mechanic_application',
  'workshop_application',
  'shop_application',
  'bulk_price',
  'workshop_booking',
  'roadside',
] as const;
export type LinkGoal = (typeof LINK_GOALS)[number];
/** The goals of the `goal_reached` event; a workshop booking has its own event (`booking_confirmed`). */
export const GOAL_EVENT_GOALS = [
  'mechanic_application',
  'workshop_application',
  'shop_application',
  'bulk_price',
  'roadside',
] as const satisfies readonly LinkGoal[];

/**
 * The first Indian day whose online orders and other goals (applications, price requests, bookings, roadside) are counted per
 * link; the screen says so. It is the day after the release of this change: releasing later? Move it to the day after that.
 */
export const LINKS_COUNTED_FROM = '2026-12-26';

const link = (
  group: LinkGroup,
  [source, medium, campaign, content = '']: readonly [string, string, string, string?],
  en: string,
  hi: string,
): KnownLink => ({ source, medium, campaign, content, group, name: { en, hi } });

const poster = (campaign: string, en: string, hi: string) =>
  link('given', ['poster', 'qr', campaign], `Poster ${en}`, `पोस्टर ${hi}`);
const qr = (campaign: string, en: string, hi: string) =>
  link('given', ['qr', '', campaign], `QR code: ${en}`, `क्यूआर कोड: ${hi}`);
const bot = (content: BotUtmContent, en: string, hi: string) =>
  link(
    'given',
    ['whatsapp', 'bot', 'assistant', content],
    `WhatsApp assistant: ${en}`,
    `व्हाट्सऐप सहायक: ${hi}`,
  );
const whatsapp = (campaign: string, en: string, hi: string) =>
  link('own', ['whatsapp', 'notification', campaign], `WhatsApp message: ${en}`, `व्हाट्सऐप संदेश: ${hi}`);
const email = (campaign: string, en: string, hi: string) =>
  link('own', ['email', 'notification', campaign], `Email: ${en}`, `ईमेल: ${hi}`);
const bell = (campaign: string, en: string, hi: string) =>
  link('own', ['notification', 'inapp', campaign], `Notification: ${en}`, `सूचना: ${hi}`);

export const KNOWN_LINKS: readonly KnownLink[] = [
  link('given', ['instagram', 'social', 'bio'], 'Instagram page', 'इंस्टाग्राम पेज'),
  // Brand kit 2026-12-24.
  qr('site', 'website', 'वेबसाइट'),
  qr('raipur', 'Raipur page', 'रायपुर पेज'),
  qr('shop', 'shop', 'शॉप'),
  qr('mechanic', 'mechanic sign-up', 'मैकेनिक आवेदन'),
  qr('garage', 'workshop sign-up', 'वर्कशॉप आवेदन'),
  qr('seller', 'parts shop sign-up', 'पार्ट्स दुकान आवेदन'),
  qr('network', 'Mechanic Network', 'उस्ताद अड्डा'),
  qr('quote', 'bulk price request', 'थोक कीमत का अनुरोध'),
  // Posters 2026-12-23. Poster 4 is printed with the campaign `mechanic`.
  poster('battery', '1: battery', '1: बैटरी'),
  poster('oil', '2: engine oil', '2: इंजन ऑयल'),
  poster('truck', '3: truck battery', '3: ट्रक बैटरी'),
  poster('mechanic', '4: garage stock', '4: गैराज का स्टॉक'),
  poster('roadside', '5: roadside help', '5: रोडसाइड मदद'),
  poster('network_fault', '6: Mechanic Network, fault', '6: उस्ताद अड्डा, खराबी'),
  poster('network_ustad', '7: Mechanic Network, ustad', '7: उस्ताद अड्डा, उस्ताद'),
  poster('formal_garage', '8: garages (Hindi)', '8: गैराज (हिंदी)'),
  poster('formal_english', '9: MechDost (English)', '9: मेकदोस्त (अंग्रेज़ी)'),
  poster('formal_partner', '10: partners', '10: पार्टनर'),
  // `tagBotUrl` (utm.ts).
  bot('signup', 'sign-up', 'अकाउंट बनाना'),
  bot('product', 'products', 'प्रोडक्ट'),
  bot('faq', 'answers', 'जवाब'),
  bot('order', 'orders', 'ऑर्डर'),
  bot('support', 'support', 'सहायता'),
  bot('page', 'other pages', 'बाकी पेज'),
  // The join link the assistant gives somebody who answers a mechanic invite (`invite-reply.ts`, 2026-12-26).
  link(
    'given',
    ['whatsapp', 'bot', 'mechanic-invite', 'reply'],
    'WhatsApp assistant: answer to a mechanic invite',
    'व्हाट्सऐप सहायक: मैकेनिक के न्योते का जवाब',
  ),
  // The links of the assistant's follow-ups inside the free window (`follow-up.ts`, 2026-12-27).
  link(
    'given',
    ['whatsapp', 'bot', 'follow-up', 'join'],
    'WhatsApp assistant: follow-up about joining',
    'व्हाट्सऐप सहायक: जुड़ने के बारे में दोबारा संदेश',
  ),
  link(
    'given',
    ['whatsapp', 'bot', 'follow-up', 'part'],
    'WhatsApp assistant: follow-up about a part',
    'व्हाट्सऐप सहायक: पार्ट के बारे में दोबारा संदेश',
  ),
  // whatsapp-meta.ts, email-catalogue.ts, notice-catalogue.ts.
  whatsapp('welcome', 'welcome', 'स्वागत'),
  whatsapp('mechanic_welcome', 'mechanic welcome', 'मैकेनिक का स्वागत'),
  // A campaign staff send (`whatsapp-meta.ts` `outreach.mechanic_invite`), with the medium of campaigns.
  link(
    'own',
    ['whatsapp', 'message', 'mechanic-invite'],
    'WhatsApp message: invite to mechanics',
    'व्हाट्सऐप संदेश: मैकेनिकों को न्योता',
  ),
  link(
    'own',
    ['whatsapp', 'message', 'mechanic-invite', 'ask'],
    'WhatsApp message: invite to mechanics, a question',
    'व्हाट्सऐप संदेश: मैकेनिकों को न्योता, सवाल',
  ),
  link(
    'own',
    ['whatsapp', 'message', 'mechanic-invite', 'name'],
    'WhatsApp message: invite to mechanics, your name',
    'व्हाट्सऐप संदेश: मैकेनिकों को न्योता, आपका नाम',
  ),
  link(
    'own',
    ['whatsapp', 'message', 'mechanic-invite', 'inside'],
    'WhatsApp message: invite to mechanics, what is inside',
    'व्हाट्सऐप संदेश: मैकेनिकों को न्योता, अड्डे के अंदर',
  ),
  link(
    'own',
    ['whatsapp', 'message', 'mechanic-invite', 'form'],
    'WhatsApp message: mechanic form still to fill',
    'व्हाट्सऐप संदेश: मैकेनिक फ़ॉर्म बाकी',
  ),
  whatsapp('cart_reminder', 'cart reminder', 'कार्ट की याद'),
  // A campaign staff send (`whatsapp-meta.ts` `offer.launch`): its own medium, so it stands apart from the service messages.
  link(
    'own',
    ['whatsapp', 'message', 'launch-offer'],
    'WhatsApp message: launch offer',
    'व्हाट्सऐप संदेश: लॉन्च ऑफ़र',
  ),
  email('welcome', 'welcome', 'स्वागत'),
  email('cart_reminder', 'cart reminder', 'कार्ट की याद'),
  email('price_alert', 'price drop', 'दाम घटा'),
  email('stock_alert', 'back in stock', 'स्टॉक में वापस'),
  email('review_request', 'review request', 'रिव्यू का अनुरोध'),
  bell('price_alert', 'price drop', 'दाम घटा'),
  bell('stock_alert', 'back in stock', 'स्टॉक में वापस'),
  bell('cart_reminder', 'cart reminder', 'कार्ट की याद'),
  bell('review_request', 'review request', 'रिव्यू का अनुरोध'),
];

/** One link, one key. `|` cannot be part of a tag (`UTM_CODE`). */
export const linkKey = (t: LinkTags): string => [t.source, t.medium, t.campaign, t.content].join('|');

/** The tags of an address' query string, as the website stores them. */
export function linkTags(search: string): LinkTags {
  const params = new URLSearchParams(search);
  const tag = (name: string) => utm(params.get(`utm_${name}`)) ?? '';
  return { source: tag('source'), medium: tag('medium'), campaign: tag('campaign'), content: tag('content') };
}

/** The group of a link the list does not know: our messages all use one of three media. */
export const linkGroupOf = (t: LinkTags): LinkGroup =>
  ['notification', 'inapp', 'message'].includes(t.medium) ? 'own' : 'given';
