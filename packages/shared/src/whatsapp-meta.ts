import { z } from 'zod';
import { linkTags, type LinkTags } from './tracked-links';
import { campaignImageUrl, campaignTemplate, type CampaignReason } from './whatsapp-campaign';
import { WELCOME_CHROME } from './whatsapp-welcome-image';
import en from './notify-templates/en.json';
import hi from './notify-templates/hi.json';
import {
  WHATSAPP_TEMPLATES,
  isWhatsAppTemplateKey,
  placeholderProblem,
  utilityTemplateProblem,
  whatsAppSwitchKey,
  whatsAppTemplateLanguages,
  type WhatsAppLocale,
  type WhatsAppTemplateKey,
} from './whatsapp';

/**
 * Meta WhatsApp Business Management API: what the template CLI (`pnpm wa:templates`) submits and reads, and the
 * rules Meta enforces on a template before it will review it (checked here so a dry run catches them first).
 * Template bodies are the `notify-templates/{en,hi}.json` files (the same text the admin sees in Notifications); the
 * button labels and sample values live here. Catalogue = `whatsapp.ts`; this file never invents a template.
 */

/** Site origin used in URL buttons; Meta needs a fixed https base with one `{{1}}` suffix. */
export const WHATSAPP_BUTTON_ORIGIN = 'https://mechdost.com';

export const META_CATEGORY = {
  utility: 'UTILITY',
  authentication: 'AUTHENTICATION',
  marketing: 'MARKETING',
} as const;
export type MetaCategory = (typeof META_CATEGORY)[keyof typeof META_CATEGORY];

export interface MetaBodyComponent {
  type: 'BODY';
  text: string;
  /** Absent when the body has no variable (Meta refuses samples for none). */
  example?: { body_text: string[][] };
}
export interface MetaUrlButton {
  type: 'URL';
  text: string;
  url: string;
  /** Absent on a static button (a URL without a variable). */
  example?: string[];
}
/** A quick-reply button: its text is static, the payload comes with each send (a signed action token). */
export interface MetaQuickReplyButton {
  type: 'QUICK_REPLY';
  text: string;
}
/** An image header. The picture itself goes at send time; the example handle comes from Meta's upload (the lead's submission). */
export interface MetaHeaderComponent {
  type: 'HEADER';
  format: 'IMAGE';
  example?: { header_handle: string[] };
}
export interface MetaFooterComponent {
  type: 'FOOTER';
  text: string;
}
export interface MetaButtonsComponent {
  type: 'BUTTONS';
  /** Quick replies come first, then the link (Meta groups button types). */
  buttons: (MetaQuickReplyButton | MetaUrlButton)[];
}
export interface MetaTemplatePayload {
  name: string;
  language: WhatsAppLocale;
  category: MetaCategory;
  components: (MetaHeaderComponent | MetaBodyComponent | MetaFooterComponent | MetaButtonsComponent)[];
}

export interface BuiltMetaTemplate {
  key: WhatsAppTemplateKey;
  payload: MetaTemplatePayload;
}

/** Sample values Meta requires for every `{{n}}` (reviewers see them; they look like real codes). */
const SAMPLE: Record<string, string> = {
  orderCode: 'MD-RPR-2026-7K3QWX',
  requestCode: 'SR-RPR-2026-4H2MNP',
  ticketCode: 'REQ-RPR-2026-9D5TXA',
  quoteCode: 'QT-RPR-2026-8N3R4T',
  rsaCode: 'RSA-RPR-2026-6M4QZB',
  acceptMinutes: '10',
  minutes: '15',
  name: 'Ravi Sahu',
  hours: '72',
  code: 'PA-RPR-2026-7K3QWX',
  dashboard: 'partner/shop',
  paper: 'PUC',
  when: '15 Dec 2026',
  vehicleId: '0193f2a4-7c1e-7b2a-9d3e-5f6a7b8c9d0e',
  reason: 'we need a few more details',
  count: '3',
  product: 'Bosch brake pad',
  slug: 'bosch-brake-pad',
  notice: 'one of your posts was removed',
  level: 'Critical',
  what: 'Resend emails this month',
  value: '92%',
  action: 'Upgrade Resend or pause bulk emails',
  kind: 'shop',
  why: 'out of stock',
  phone: 'ending 4821',
  place: 'Raipur 492001',
  gst: 'GST registered',
  offers: '12 products',
  items: '2 items: Exide battery, Bosch spark plug',
  total: 'Rs 4,250',
  payment: 'Paid online',
  shop: 'Sharma Auto Parts, 2.4 km away',
  from: 'Gupta Lubes & Spares',
  city: 'Raipur',
  excerpt: 'Clutch plate badla, call [phone] for parts',
  reportCode: 'UR-RPR-2026-7K3QWX',
  proofs: 'workshop owner, certificate',
  supportPhone: '7978776551',
  applyKind: 'seller',
};

/**
 * Samples of one template where the shared ones do not fit: the words the code really sends for it, in the template's language
 * (`whatsapp-meta.test.ts` compares them with the locale files). Anything not named here falls back to `SAMPLE`.
 */
const HELD_POST_SAMPLES = {
  en: { when: '15 Dec, 4:30 pm', why: 'spam or a contact number' },
  hi: {
    name: 'रवि साहू',
    city: 'रायपुर',
    when: '15 दिस॰, 4:30 pm',
    why: 'स्पैम या संपर्क नंबर',
    excerpt: 'क्लच प्लेट बदली, पार्ट के लिए [phone] पर कॉल करें',
  },
};
const TEMPLATE_SAMPLES: Partial<
  Record<WhatsAppTemplateKey, Record<WhatsAppLocale, Readonly<Record<string, string>>>>
> = {
  'staff.ustaad_held_post': HELD_POST_SAMPLES,
  'staff.ustaad_held_post_photo': HELD_POST_SAMPLES,
  'staff.ustaad_verification': {
    en: { when: '15 Dec, 4:30 pm', level: 'Pakka', proofs: 'certificate' },
    hi: {
      name: 'रवि साहू',
      city: 'रायपुर',
      when: '15 दिस॰, 4:30 pm',
      level: 'पक्का',
      proofs: 'सर्टिफ़िकेट',
    },
  },
  'staff.ustaad_appeal': {
    en: { when: '15 Dec, 4:30 pm', why: 'abusive words' },
    hi: { name: 'रवि साहू', city: 'रायपुर', when: '15 दिस॰, 4:30 pm', why: 'गाली या बदतमीज़ी' },
  },
  'partner.application_rejected': {
    en: { reason: 'we could not verify the details you gave' },
    hi: { kind: 'दुकान', reason: 'आपके दिए विवरण की पुष्टि नहीं हो पाई' },
  },
};

/** In both languages, or in Hindi alone for a template that exists only there (`WhatsAppTemplate.languages`). */
type TemplateTexts = Record<WhatsAppLocale, string> | { hi: string; en?: undefined };

interface ButtonCopy {
  label: TemplateTexts;
  /** Staff alerts: the quick-reply button shown before the link (its payload is a signed token at send time). */
  reply?: Record<WhatsAppLocale, string>;
  /** A second quick reply (a held Mechanic Network post: Remove), shown after `reply`. */
  reply2?: Record<WhatsAppLocale, string>;
  /** Path after the origin; ends in `{{1}}` for a dynamic button, has none for a static one (Mechanic Network). */
  path: string;
  /** The Hindi template's own path when it differs (the picture welcomes send Hindi readers to `/hi/...`). */
  pathHi?: string;
}

/**
 * A static staff link through the sign-in page (2026-12-22): `/admin` answers 404 to anyone the server does not know as staff,
 * so a WhatsApp link (often opened signed out) goes to `/login?next=<encoded admin path>`. The path is encoded exactly once,
 * here; nothing after this encodes or decodes it (Meta stores the address as sent).
 */
const staffLogin = (adminPath: string): { path: string; pathHi: string } => ({
  path: `/login?next=${encodeURIComponent(adminPath)}`,
  pathHi: `/hi/login?next=${encodeURIComponent(`/hi${adminPath}`)}`,
});

/**
 * The launch offer (founder 2026-12-25), the same under both pictures. What the footer promises is true since migration 0183: a bare
 * "STOP" ends offers for that number.
 */
const LAUNCH_OFFER_COPY: { button: ButtonCopy; footer: Record<WhatsAppLocale, string> } = {
  footer: { en: 'Reply STOP to stop offers', hi: 'ऑफ़र बंद करने के लिए STOP लिखें' },
  button: {
    label: { en: 'Shop now', hi: 'अभी ख़रीदें' },
    path: '/shop?utm_source=whatsapp&utm_medium=message&utm_campaign=launch-offer',
    pathHi: '/hi/shop?utm_source=whatsapp&utm_medium=message&utm_campaign=launch-offer',
  },
};

/** Button per catalogue entry with a `urlParam` (labels ≤ 25 characters). Partner templates have none. */
export const META_TEMPLATE_COPY: Record<
  WhatsAppTemplateKey,
  { button?: ButtonCopy; footer?: TemplateTexts }
> = {
  // Picture welcomes (founder 2026-12-17): image header, bold greeting, footer with the opt-out phrase, a static button with UTM marks.
  'account.welcome_photo': {
    footer: WELCOME_CHROME.footer,
    button: {
      label: WELCOME_CHROME.button['account.welcome_photo'],
      path: '/garage?utm_source=whatsapp&utm_medium=notification&utm_campaign=welcome',
      pathHi: '/hi/garage?utm_source=whatsapp&utm_medium=notification&utm_campaign=welcome',
    },
  },
  // The utility picture welcome (founder 2026-12-20): same chrome, the button opens the account page.
  'account.ready_photo': {
    footer: WELCOME_CHROME.footer,
    button: {
      label: WELCOME_CHROME.button['account.ready_photo'],
      path: '/account?utm_source=whatsapp&utm_medium=notification&utm_campaign=welcome',
      pathHi: '/hi/account?utm_source=whatsapp&utm_medium=notification&utm_campaign=welcome',
    },
  },
  'account.mechanic_welcome': {
    footer: WELCOME_CHROME.footer,
    button: {
      label: WELCOME_CHROME.button['account.mechanic_welcome'],
      path: '/ustaad/me/verify?utm_source=whatsapp&utm_medium=notification&utm_campaign=mechanic_welcome',
      pathHi:
        '/hi/ustaad/me/verify?utm_source=whatsapp&utm_medium=notification&utm_campaign=mechanic_welcome',
    },
  },
  'order.confirmed': {
    button: { label: { en: 'Track order', hi: 'ऑर्डर ट्रैक करें' }, path: '/orders/{{1}}' },
  },
  // Welcome (2026-12-15): a static button; the UTM marks are part of the fixed URL.
  'account.welcome': {
    button: {
      label: { en: 'Add your vehicle', hi: 'अपनी गाड़ी जोड़ें' },
      path: '/garage?utm_source=whatsapp&utm_medium=notification&utm_campaign=welcome',
    },
  },
  'account.ready': {},
  'order.out_for_delivery': {
    button: { label: { en: 'Track order', hi: 'ऑर्डर ट्रैक करें' }, path: '/orders/{{1}}' },
  },
  'order.rejected': { button: { label: { en: 'View order', hi: 'ऑर्डर देखें' }, path: '/orders/{{1}}' } },
  'service.estimate_sent': {
    button: { label: { en: 'Review estimate', hi: 'अनुमान देखें' }, path: '/service/{{1}}' },
  },
  'ticket.replied': {
    button: { label: { en: 'Open request', hi: 'रिक्वेस्ट खोलें' }, path: '/account/support?ticket={{1}}' },
  },
  'quote.offer_sent': {
    button: { label: { en: 'Review price', hi: 'कीमत देखें' }, path: '/quotes/{{1}}' },
  },
  'quote.message': { button: { label: { en: 'Read message', hi: 'संदेश पढ़ें' }, path: '/quotes/{{1}}' } },
  'quote.expiring': { button: { label: { en: 'Review quote', hi: 'कोटेशन देखें' }, path: '/quotes/{{1}}' } },
  'quote.withdrawn': { button: { label: { en: 'See reason', hi: 'कारण देखें' }, path: '/quotes/{{1}}' } },
  'rsa.accepted': {
    button: { label: { en: 'Track request', hi: 'अनुरोध ट्रैक करें' }, path: '/roadside/{{1}}' },
  },
  'rsa.arrived': {
    button: { label: { en: 'Track request', hi: 'अनुरोध ट्रैक करें' }, path: '/roadside/{{1}}' },
  },
  'rsa.bill_ready': {
    button: { label: { en: 'See bill', hi: 'बिल देखें' }, path: '/roadside/{{1}}' },
  },
  'rsa.refunded': {
    button: { label: { en: 'View request', hi: 'अनुरोध देखें' }, path: '/roadside/{{1}}' },
  },
  'rsa.offer': {},
  'order.routed': {},
  'delivery.offer': {},
  'delivery.agent_invite': {},
  'delivery.agent_application': {},
  'partner.application_approved': {
    button: { label: { en: 'Open dashboard', hi: 'डैशबोर्ड खोलें' }, path: '/{{1}}' },
  },
  'partner.application_rejected': {
    button: {
      label: { en: 'Apply again', hi: 'फिर से आवेदन करें' },
      path: '/partners/apply/{{1}}',
      pathHi: '/hi/partners/apply/{{1}}',
    },
  },
  'service.proposed': {
    button: { label: { en: 'Review proposal', hi: 'प्रस्ताव देखें' }, path: '/service/{{1}}' },
  },
  'service.workshop_cancelled': {},
  'service.ready': {
    button: { label: { en: 'View request', hi: 'रिक्वेस्ट देखें' }, path: '/service/{{1}}' },
  },
  'service.billed': { button: { label: { en: 'See bill', hi: 'बिल देखें' }, path: '/service/{{1}}' } },
  'order.delivery_failed': {
    button: { label: { en: 'View order', hi: 'ऑर्डर देखें' }, path: '/orders/{{1}}' },
  },
  'garage.paper_due': {
    button: { label: { en: 'Open My Vehicles', hi: 'मेरे वाहन खोलें' }, path: '/garage?vehicle={{1}}' },
  },
  'garage.service_due': {
    button: { label: { en: 'Open My Vehicles', hi: 'मेरे वाहन खोलें' }, path: '/garage?vehicle={{1}}' },
  },
  'garage.km_update': {
    button: { label: { en: 'Update the km', hi: 'किलोमीटर अपडेट करें' }, path: '/garage?vehicle={{1}}' },
  },
  'offer.launch': LAUNCH_OFFER_COPY,
  'offer.launch_parts': LAUNCH_OFFER_COPY,
  // Cart reminders and alerts (founder 2026-12-21): the opt-out phrase in the footer, like the welcomes.
  'cart.reminder': {
    footer: WELCOME_CHROME.footer,
    button: {
      label: { en: 'Open my cart', hi: 'मेरा कार्ट खोलें' },
      path: '/cart?utm_source=whatsapp&utm_medium=notification&utm_campaign=cart_reminder',
      pathHi: '/hi/cart?utm_source=whatsapp&utm_medium=notification&utm_campaign=cart_reminder',
    },
  },
  'alert.price_drop': {
    footer: WELCOME_CHROME.footer,
    button: { label: { en: 'See the price', hi: 'दाम देखें' }, path: '/shop/{{1}}' },
  },
  'alert.back_in_stock': {
    footer: WELCOME_CHROME.footer,
    button: { label: { en: 'View the product', hi: 'प्रोडक्ट देखें' }, path: '/shop/{{1}}' },
  },
  // Mechanic Network: static buttons (no variable in the URL).
  'ustaad.verified': { button: { label: { en: 'Open the network', hi: 'अड्डा खोलें' }, path: '/ustaad' } },
  'ustaad.verification_update': {
    button: { label: { en: 'See status', hi: 'स्थिति देखें' }, path: '/ustaad/me' },
  },
  'ustaad.message_request': {
    button: { label: { en: 'View requests', hi: 'रिक्वेस्ट देखें' }, path: '/ustaad/messages' },
  },
  'ustaad.question_answered': {
    button: { label: { en: 'View answers', hi: 'जवाब देखें' }, path: '/ustaad/notifications' },
  },
  'ustaad.account_notice': {
    button: { label: { en: 'View details', hi: 'विवरण देखें' }, path: '/ustaad/me/standing' },
  },
  'ops.system_alert': {
    button: { label: { en: 'Open System health', hi: 'सिस्टम हेल्थ खोलें' }, path: '/admin/usage' },
  },
  'ops.status_report': {
    button: { label: { en: 'Open analytics', hi: 'एनालिटिक्स खोलें' }, path: '/admin/analytics' },
  },
  // Staff alerts (2026-12-10): quick reply (acts) + View (opens the admin page). The View link ends in the code; the admin
  // pages ignore the query string today and open the list.
  'staff.application_new': {
    button: {
      label: { en: 'View', hi: 'देखें' },
      reply: { en: 'Approve', hi: 'मंज़ूर करें' },
      path: '/admin/applications?code={{1}}',
    },
  },
  'staff.order_to_route': {
    button: {
      label: { en: 'View', hi: 'देखें' },
      reply: { en: 'Route to suggested shop', hi: 'सुझाई दुकान को भेजें' },
      path: '/admin/orders?order={{1}}',
    },
  },
  'staff.order_back': {
    button: {
      label: { en: 'View', hi: 'देखें' },
      reply: { en: 'Route to suggested shop', hi: 'सुझाई दुकान को भेजें' },
      path: '/admin/orders?order={{1}}',
    },
  },
  'order.refund_processed': {
    button: { label: { en: 'View order', hi: 'ऑर्डर देखें' }, path: '/orders/{{1}}' },
  },
  'service.refund_processed': {
    button: { label: { en: 'View request', hi: 'रिक्वेस्ट देखें' }, path: '/service/{{1}}' },
  },
  'service.closed': {
    button: { label: { en: 'See details', hi: 'ब्योरा देखें' }, path: '/service/{{1}}' },
  },
  // Partner and dispatcher alerts: a static button (no variable) that opens the portal page.
  'partner.order_cancelled': {
    button: { label: { en: 'Open portal', hi: 'पोर्टल खोलें' }, path: '/partner/shop' },
  },
  'partner.new_service_request': {
    button: { label: { en: 'Open portal', hi: 'पोर्टल खोलें' }, path: '/partner/workshop' },
  },
  // Static on purpose: opens the "Finish your listing" block of the portal home, also after a sign-in on the way.
  'workshop.listing_incomplete': {
    button: {
      label: { en: 'Add on website', hi: 'वेबसाइट पर जोड़ें' },
      path: '/partner/workshop?listing=finish',
      pathHi: '/hi/partner/workshop?listing=finish',
    },
  },
  'staff.roadside_to_route': {
    button: { label: { en: 'Open Roadside', hi: 'रोडसाइड खोलें' }, path: '/admin/roadside' },
  },
  // Mechanic Network staff alerts (founder 2026-12-22): static links to the console section, through sign-in.
  'staff.ustaad_held_post': {
    button: {
      label: { en: 'Open to review', hi: 'जाँच के लिए खोलें' },
      reply: { en: 'Publish', hi: 'पब्लिश करें' },
      reply2: { en: 'Remove', hi: 'हटाएँ' },
      ...staffLogin('/admin/ustaad?section=holds'),
    },
  },
  'staff.ustaad_held_post_photo': {
    button: {
      label: { en: 'Open to review', hi: 'जाँच के लिए खोलें' },
      reply: { en: 'Publish', hi: 'पब्लिश करें' },
      reply2: { en: 'Remove', hi: 'हटाएँ' },
      ...staffLogin('/admin/ustaad?section=holds'),
    },
  },
  'staff.ustaad_verification': {
    button: {
      label: { en: 'Open to review', hi: 'जाँच के लिए खोलें' },
      ...staffLogin('/admin/ustaad?section=verify'),
    },
  },
  'staff.ustaad_appeal': {
    button: {
      label: { en: 'Open to review', hi: 'जाँच के लिए खोलें' },
      ...staffLogin('/admin/ustaad?section=appeals'),
    },
  },
  // The founder's words (2026-12-25), Hindi only. The footer is true because a bare STOP ends every marketing message to the number.
  'outreach.mechanic_invite': {
    footer: { hi: 'STOP लिखकर भेजें, फिर संदेश नहीं आएगा' },
    button: {
      label: { hi: 'अभी जुड़ें' },
      path: '/hi/partners/apply/mechanic?utm_source=whatsapp&utm_medium=message&utm_campaign=mechanic-invite',
    },
  },
  'outreach.mechanic_invite_ask': {
    footer: { hi: 'STOP लिखकर भेजें, फिर संदेश नहीं आएगा' },
    button: {
      label: { hi: 'अभी जुड़ें' },
      path: '/hi/partners/apply/mechanic?utm_source=whatsapp&utm_medium=message&utm_campaign=mechanic-invite&utm_content=ask',
    },
  },
  'outreach.mechanic_invite_name': {
    footer: { hi: 'STOP लिखकर भेजें, फिर संदेश नहीं आएगा' },
    button: {
      label: { hi: 'अभी जुड़ें' },
      path: '/hi/partners/apply/mechanic?utm_source=whatsapp&utm_medium=message&utm_campaign=mechanic-invite&utm_content=name',
    },
  },
  'outreach.mechanic_invite_inside': {
    footer: { hi: 'STOP लिखकर भेजें, फिर संदेश नहीं आएगा' },
    button: {
      label: { hi: 'अभी जुड़ें' },
      path: '/hi/partners/apply/mechanic?utm_source=whatsapp&utm_medium=message&utm_campaign=mechanic-invite&utm_content=inside',
    },
  },
  'outreach.mechanic_form_left': {
    footer: { hi: 'STOP लिखकर भेजें, फिर संदेश नहीं आएगा' },
    button: {
      label: { hi: 'फ़ॉर्म भरें' },
      path: '/hi/partners/apply/mechanic?utm_source=whatsapp&utm_medium=message&utm_campaign=mechanic-invite&utm_content=form',
    },
  },
};

const BODIES: Record<
  WhatsAppLocale,
  {
    account: Record<string, string>;
    order: Record<string, string>;
    service: Record<string, string>;
    ticket: Record<string, string>;
    quote: Record<string, string>;
    rsa: Record<string, string>;
    delivery: Record<string, string>;
    garage: Record<string, string>;
    partner: Record<string, string>;
    workshop: Record<string, string>;
    ustaad: Record<string, string>;
    ops: Record<string, string>;
    staff: Record<string, string>;
    outreach: Record<string, string>;
    offer: Record<string, string>;
  }
> = {
  en,
  hi,
};

/** The locale-file text of a catalogue event, e.g. `order.confirmed` → `notifyTemplates.order.confirmed`. */
export function whatsAppBodyText(key: WhatsAppTemplateKey, locale: WhatsAppLocale): string {
  const [group, event] = key.split('.') as [
    (
      | 'account'
      | 'order'
      | 'service'
      | 'ticket'
      | 'quote'
      | 'rsa'
      | 'delivery'
      | 'garage'
      | 'partner'
      | 'workshop'
      | 'ustaad'
      | 'ops'
      | 'staff'
      | 'outreach'
      | 'offer'
    ),
    string,
  ];
  const own = BODIES[locale][group][event];
  if (own !== undefined) return own;
  // A variant without words of its own says those of its event (`offer.launch_parts`: another picture, the same message).
  const base = whatsAppSwitchKey(key);
  return base !== key && isWhatsAppTemplateKey(base) ? whatsAppBodyText(base, locale) : '';
}

/** The link tags of a campaign template's button, the same in both languages; null when it has none (then no visit can be counted). */
export function campaignLinkTags(key: WhatsAppTemplateKey): LinkTags | null {
  const path = META_TEMPLATE_COPY[key].button?.path ?? '';
  const tags = linkTags(path.slice(path.indexOf('?') + 1));
  return tags.source === '' ? null : tags;
}

/** Why a campaign stopped by itself, as part of a sentence for the staff notice. */
export const campaignReasonWords = (reason: CampaignReason, locale: WhatsAppLocale): string =>
  (locale === 'hi' ? hi : en).campaignReason[reason];

export interface CampaignMessage {
  image: string | null;
  body: string;
  footer: string;
  button: { label: string; url: string } | null;
}

/** A campaign message as the reader sees it, for the preview in the admin: the same texts that go to Meta. null = not in this language. */
export function campaignMessage(
  key: WhatsAppTemplateKey,
  locale: WhatsAppLocale,
  values: Readonly<Record<string, string>>,
): CampaignMessage | null {
  if (!whatsAppTemplateLanguages(key).includes(locale)) return null;
  const params: readonly string[] = WHATSAPP_TEMPLATES[key].params;
  const { footer, button } = META_TEMPLATE_COPY[key];
  const image = campaignTemplate(key)?.image;
  return {
    image: image ? campaignImageUrl(image, locale) : null,
    body: whatsAppBodyText(key, locale).replace(
      /\{\{(\d+)\}\}/gu,
      (hole, n: string) => values[params[Number(n) - 1] ?? ''] ?? hole,
    ),
    footer: footer?.[locale] ?? '',
    button: button
      ? {
          label: button.label[locale] ?? '',
          url: `${WHATSAPP_BUTTON_ORIGIN}${locale === 'hi' ? (button.pathHi ?? button.path) : button.path}`,
        }
      : null,
  };
}

export function buildMetaTemplates(): BuiltMetaTemplate[] {
  const out: BuiltMetaTemplate[] = [];
  for (const key of Object.keys(WHATSAPP_TEMPLATES) as WhatsAppTemplateKey[]) {
    const def: {
      name: string;
      category: keyof typeof META_CATEGORY;
      params: readonly string[];
      urlParam?: string;
      header?: 'image';
    } = WHATSAPP_TEMPLATES[key];
    for (const language of whatsAppTemplateLanguages(key)) {
      const sampleOf = (param: string) =>
        TEMPLATE_SAMPLES[key]?.[language][param] ?? SAMPLE[param] ?? 'sample';
      const components: MetaTemplatePayload['components'] = [
        // An image header goes first. Its example handle is Meta's own upload (made when the lead submits it), so it is not built here.
        ...(def.header === 'image' ? [{ type: 'HEADER' as const, format: 'IMAGE' as const }] : []),
        {
          type: 'BODY',
          text: whatsAppBodyText(key, language),
          ...(def.params.length > 0 ? { example: { body_text: [def.params.map(sampleOf)] } } : {}),
        },
      ];
      const footer = META_TEMPLATE_COPY[key].footer;
      if (footer) components.push({ type: 'FOOTER', text: footer[language] ?? '' });
      const button = META_TEMPLATE_COPY[key].button;
      const buttonPath = button ? (language === 'hi' ? (button.pathHi ?? button.path) : button.path) : '';
      if (button && (def.urlParam || !buttonPath.includes('{{1}}'))) {
        const sample = sampleOf(def.urlParam ?? '');
        components.push({
          type: 'BUTTONS',
          buttons: [
            ...(button.reply ? [{ type: 'QUICK_REPLY' as const, text: button.reply[language] }] : []),
            ...(button.reply2 ? [{ type: 'QUICK_REPLY' as const, text: button.reply2[language] }] : []),
            {
              type: 'URL',
              text: button.label[language] ?? '',
              url: `${WHATSAPP_BUTTON_ORIGIN}${buttonPath}`,
              ...(def.urlParam
                ? { example: [`${WHATSAPP_BUTTON_ORIGIN}${buttonPath.replace('{{1}}', sample)}`] }
                : {}),
            },
          ],
        });
      }
      out.push({
        key,
        payload: { name: def.name, language, category: META_CATEGORY[def.category], components },
      });
    }
  }
  return out;
}

export type MetaProblem =
  | 'name_pattern'
  | 'body_missing'
  | 'body_too_long'
  | 'placeholder_numbering'
  | 'example_count'
  | 'param_at_edge'
  | 'promo_wording'
  | 'button_text_too_long'
  | 'button_url_too_long'
  | 'button_example';

/** Meta's template rules we can check offline. Empty array = ready to submit. */
export function metaTemplateProblems(p: MetaTemplatePayload): MetaProblem[] {
  const problems: MetaProblem[] = [];
  if (!/^[a-z0-9_]{1,512}$/.test(p.name)) problems.push('name_pattern');
  const body = p.components.find((c): c is MetaBodyComponent => c.type === 'BODY');
  if (!body || body.text.trim() === '') {
    problems.push('body_missing');
  } else {
    if (body.text.length > 1024) problems.push('body_too_long');
    const numbers = [...body.text.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
    const count = new Set(numbers).size;
    if (placeholderProblem(body.text, count) !== null || (count > 0 && Math.max(...numbers) !== count)) {
      problems.push('placeholder_numbering');
    }
    if ((body.example?.body_text[0]?.length ?? 0) !== count) problems.push('example_count');
    if (/^\s*\{\{\d+\}\}/.test(body.text) || /\{\{\d+\}\}[\s.!?।]*$/.test(body.text))
      problems.push('param_at_edge');
    if (p.category === 'UTILITY' && utilityTemplateProblem(body.text) === 'promo_wording') {
      problems.push('promo_wording');
    }
  }
  for (const c of p.components) {
    if (c.type !== 'BUTTONS') continue;
    for (const b of c.buttons) {
      if (b.text.length > 25) problems.push('button_text_too_long');
      if (b.type === 'QUICK_REPLY') continue;
      if (b.url.length > 2000) problems.push('button_url_too_long');
      if (b.url.includes('{{1}}') && (b.example?.length ?? 0) !== 1) problems.push('button_example');
    }
  }
  return problems;
}

const MetaTemplateRow = z.object({
  name: z.string(),
  language: z.string(),
  status: z.string(),
  category: z.string().optional(),
  id: z.string().optional(),
});
export type MetaTemplateRow = z.infer<typeof MetaTemplateRow>;

const MetaTemplateList = z.object({
  data: z.array(MetaTemplateRow),
  paging: z
    .object({ next: z.string().optional(), cursors: z.object({ after: z.string().optional() }).optional() })
    .optional(),
});

/**
 * Parses a `GET /{waba}/message_templates` page; throws on a malformed body. `after` is the cursor for the next
 * page (null on the last page). Meta's `paging.next` URL embeds the access token, so it is never used or kept.
 */
export function parseMetaTemplateList(raw: unknown): { items: MetaTemplateRow[]; after: string | null } {
  const parsed = MetaTemplateList.parse(raw);
  const after = parsed.paging?.next ? (parsed.paging.cursors?.after ?? null) : null;
  return { items: parsed.data, after };
}

/** Catalogue templates (per language) that Meta does not have yet. Existing ones are never touched. */
export function missingTemplates(
  wanted: readonly BuiltMetaTemplate[],
  existing: readonly Pick<MetaTemplateRow, 'name' | 'language'>[],
): BuiltMetaTemplate[] {
  return wanted.filter(
    (w) => !existing.some((e) => e.name === w.payload.name && e.language === w.payload.language),
  );
}

export type WhatsAppTemplateStatuses = Partial<
  Record<WhatsAppTemplateKey, Partial<Record<WhatsAppLocale, string>>>
>;

/** Meta status per catalogue key and language (lower case). Templates the catalogue does not own are ignored. */
export function statusesByKey(
  rows: readonly (Pick<MetaTemplateRow, 'name' | 'language' | 'status'> & { category?: string })[],
): WhatsAppTemplateStatuses {
  const out: Record<string, Partial<Record<WhatsAppLocale, string>>> = {};
  const keyByName = new Map<string, WhatsAppTemplateKey>(
    (Object.keys(WHATSAPP_TEMPLATES) as WhatsAppTemplateKey[]).map((k) => [WHATSAPP_TEMPLATES[k].name, k]),
  );
  for (const r of rows) {
    const key = keyByName.get(r.name);
    if (!key || (r.language !== 'en' && r.language !== 'hi')) continue;
    (out[key] ??= {})[r.language] = r.status.toLowerCase();
  }
  return out;
}

export type WhatsAppTemplateCategories = Partial<
  Record<WhatsAppTemplateKey, Partial<Record<WhatsAppLocale, string>>>
>;

/** Meta's category per catalogue key and language (lower case: utility, marketing, authentication). */
export function categoriesByKey(
  rows: readonly (Pick<MetaTemplateRow, 'name' | 'language'> & { category?: string })[],
): WhatsAppTemplateCategories {
  const out: Record<string, Partial<Record<WhatsAppLocale, string>>> = {};
  const keyByName = new Map<string, WhatsAppTemplateKey>(
    (Object.keys(WHATSAPP_TEMPLATES) as WhatsAppTemplateKey[]).map((k) => [WHATSAPP_TEMPLATES[k].name, k]),
  );
  for (const r of rows) {
    const key = keyByName.get(r.name);
    if (!key || (r.language !== 'en' && r.language !== 'hi') || !r.category) continue;
    (out[key] ??= {})[r.language] = r.category.toLowerCase();
  }
  return out;
}

/** Stored shape of `notifications.whatsapp_template_status` (written by `pnpm wa:templates --status --save`). */
export const WhatsAppStatusSetting = z.object({
  syncedAt: z.string(),
  templates: z.record(z.string(), z.record(z.string(), z.string())),
  /** Meta's category per template and language, saved since 2026-12-15; absent in older syncs. */
  categories: z.record(z.string(), z.record(z.string(), z.string())).optional(),
});
export type WhatsAppStatusSetting = z.infer<typeof WhatsAppStatusSetting>;

/**
 * Send gate: before the first status sync everything stays admin-switch only (no change in behaviour); after it,
 * only templates Meta reports `approved` for that language may be queued.
 */
export function whatsAppTemplateApproved(
  statuses: WhatsAppTemplateStatuses | Readonly<Record<string, Readonly<Record<string, string>>>> | null,
  key: string,
  locale: WhatsAppLocale,
): boolean {
  // A template that does not exist in a language is never sent in it, synced or not.
  if (isWhatsAppTemplateKey(key) && !whatsAppTemplateLanguages(key).includes(locale)) return false;
  if (statuses === null) return true;
  if (!isWhatsAppTemplateKey(key)) return false;
  const byKey = statuses as Readonly<Record<string, Readonly<Partial<Record<string, string>>> | undefined>>;
  return byKey[key]?.[locale] === 'approved';
}

/**
 * The category Meta gave a template in one language, as last synced: `null` when never synced or not saved (older sync).
 * A caller that must not send a MARKETING message without consent treats `null` as unknown and fails closed.
 */
export function whatsAppTemplateCategory(
  categories: Readonly<Record<string, Readonly<Partial<Record<string, string>>>>> | null | undefined,
  key: string,
  locale: WhatsAppLocale,
): string | null {
  return categories?.[key]?.[locale] ?? null;
}
