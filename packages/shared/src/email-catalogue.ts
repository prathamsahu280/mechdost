/**
 * The email catalogue (spec 10, design 2026-11-15): one definition per customer-visible milestone, with default
 * copy in English and Hindi. `text` is the closed list of placeholders the copy may use (and admin overrides may
 * use); `params` are all the payload keys the template reads (the invite token only builds the button link).
 * Order of paragraphs: blank line = new paragraph; one line break stays inside a paragraph.
 * Wording rules: never say "refunded" before it is (only `refund_processed` does); the delivery code is only for
 * the person at the door; sellers never see customer contact details.
 */
import { emailActionPath } from './email-action-link';
import type { EmailPurpose } from './email-templates';
import { approvalHomeOf } from './partner-approval';

export interface EmailCopy {
  subject: string;
  heading: string;
  body: string;
  /** Button label; null when the template has no button. */
  button: string | null;
}

export interface EmailTemplateDef {
  purpose: EmailPurpose;
  category: 'transactional' | 'promotional';
  /** `staff`: MechDost's own team (usage alerts, 2026-11-26). */
  audience: 'customer' | 'partner' | 'staff';
  /** Placeholders usable in the text. */
  text: readonly string[];
  /** Every payload key the template reads. */
  params: readonly string[];
  /** Path (without the /hi prefix) the button opens; null = no button. */
  button: ((p: Record<string, string>) => string) | null;
  sample: Record<string, string>;
  /** The footer carries a "stop these messages" link to Account → Alerts (cart reminders, alerts and review requests). */
  stop?: true;
  en: EmailCopy;
  hi: EmailCopy;
}

const enc = encodeURIComponent;
const order = (p: Record<string, string>) => `/orders/${enc(p.orderCode ?? '')}`;
const service = (p: Record<string, string>) => `/service/${enc(p.requestCode ?? '')}`;
const ticket = (p: Record<string, string>) => `/account/support?ticket=${enc(p.ticketCode ?? '')}`;
const roadside = (p: Record<string, string>) => `/roadside/${enc(p.requestCode ?? '')}`;
const partnerHome = () => '/partner/shop';
const workshopHome = () => '/partner/workshop';
const workshopListing = () => '/partner/workshop?listing=finish';
/** Opens the review form on the order or service page; the campaign is for the page view. */
const REVIEW_LINK = '?review=email&utm_source=email&utm_medium=notification&utm_campaign=review_request';
const garage = (p: Record<string, string>) =>
  `/account/garage${p.vehicleId ? `?vehicle=${enc(p.vehicleId)}` : ''}`;
/** Mechanic Network decisions open the member's standing page (reasons, end dates, appeal; spec 23 § 12, SIM-F1). */
const ustaadStanding = () => '/ustaad/me/standing';

const T = {
  customer: 'customer',
  partner: 'partner',
  staff: 'staff',
} as const;

const def = (d: EmailTemplateDef): EmailTemplateDef => d;

export const EMAIL_CATALOGUE = {
  // ----- Account -------------------------------------------------------------------------------------------
  /** Welcome to a new account (founder 2026-12-15): sent once, only to a verified address, behind its own admin switch (default off). */
  account_welcome: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['name'],
    params: ['name'],
    button: () => '/garage?utm_source=email&utm_medium=notification&utm_campaign=welcome',
    sample: { name: 'Ravi' },
    en: {
      subject: 'Welcome to MechDost',
      heading: 'Your account is ready',
      body: 'Hi {name}, your MechDost account is ready. You can now order parts, book a workshop and track everything in one place.\n\nNeed a part? Search the shop, or send us its name, number or a photo on WhatsApp.',
      button: 'Add your vehicle',
    },
    hi: {
      subject: 'MechDost में आपका स्वागत है',
      heading: 'आपका अकाउंट तैयार है',
      body: 'नमस्ते {name}, आपका MechDost अकाउंट तैयार है। अब आप पार्ट ऑर्डर कर सकते हैं, वर्कशॉप बुक कर सकते हैं और सब कुछ एक ही जगह देख सकते हैं।\n\nपार्ट चाहिए? दुकान में खोजिए, या WhatsApp पर उसका नाम, नंबर या फ़ोटो भेजिए।',
      button: 'अपनी गाड़ी जोड़ें',
    },
  }),
  // ----- Orders ----------------------------------------------------------------------------------------------
  order_placed: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['orderCode', 'items', 'total', 'saving', 'paymentMethod'],
    params: ['orderCode', 'items', 'total', 'saving', 'paymentMethod'],
    button: order,
    sample: {
      orderCode: 'MD-RPR-2026-4K7Q2M',
      items: 'Brake pad set × 1\nEngine oil 10W-30 × 2',
      total: '₹3,240.00',
      saving: '\nYou save: ₹380.00',
      paymentMethod: 'Cash on delivery',
    },
    en: {
      subject: 'We got your order {orderCode}',
      heading: 'Your order is placed',
      body: 'Thank you for ordering on MechDost. Your order {orderCode} has been placed.\n\n{items}\n\nTotal: {total}{saving}\nPayment: {paymentMethod}\n\nWe are now confirming it for you. You will get another email as soon as it is confirmed.',
      button: 'View your order',
    },
    hi: {
      subject: 'आपका ऑर्डर {orderCode} मिल गया',
      heading: 'आपका ऑर्डर दर्ज हो गया है',
      body: 'MechDost पर ऑर्डर करने के लिए धन्यवाद। आपका ऑर्डर {orderCode} दर्ज हो गया है।\n\n{items}\n\nकुल: {total}{saving}\nपेमेंट: {paymentMethod}\n\nहम अभी आपके लिए इसकी पुष्टि कर रहे हैं। पुष्टि होते ही आपको दूसरा ईमेल मिलेगा।',
      button: 'अपना ऑर्डर देखें',
    },
  }),
  order_confirmed: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['orderCode', 'shopArea'],
    params: ['orderCode', 'shopArea'],
    button: order,
    sample: { orderCode: 'MD-RPR-2026-4K7Q2M', shopArea: 'Pandri, Raipur' },
    en: {
      subject: 'Order {orderCode} is confirmed',
      heading: 'Confirmed, and it will be shipped',
      body: 'Good news: MechDost has confirmed your order {orderCode}.\n\nIt will be shipped soon. We will email you again when it is out for delivery.',
      button: 'Track your order',
    },
    hi: {
      subject: 'ऑर्डर {orderCode} की पुष्टि हो गई',
      heading: 'पुष्टि हो गई, जल्द भेजा जाएगा',
      body: 'अच्छी खबर: MechDost ने आपके ऑर्डर {orderCode} की पुष्टि कर दी है।\n\nइसे जल्द ही भेजा जाएगा। जब यह डिलीवरी के लिए निकलेगा, हम आपको ईमेल करेंगे।',
      button: 'ऑर्डर ट्रैक करें',
    },
  }),
  order_out_for_delivery: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['orderCode', 'deliveryCode'],
    params: ['orderCode', 'deliveryCode'],
    button: order,
    sample: { orderCode: 'MD-RPR-2026-4K7Q2M', deliveryCode: '4821' },
    en: {
      subject: 'Order {orderCode} is out for delivery',
      heading: 'Your order is on its way',
      body: 'Your order {orderCode} is out for delivery.\n\nYour delivery code: {deliveryCode}\n\nShare this code only with the delivery person, at your door and only when you hold the parcel. MechDost staff will never ask you for it by phone, message or email.',
      button: 'Track your order',
    },
    hi: {
      subject: 'ऑर्डर {orderCode} डिलीवरी के लिए निकल गया है',
      heading: 'आपका ऑर्डर रास्ते में है',
      body: 'आपका ऑर्डर {orderCode} डिलीवरी के लिए निकल गया है।\n\nआपका डिलीवरी कोड: {deliveryCode}\n\nयह कोड सिर्फ़ दरवाज़े पर, पार्सल हाथ में लेने के बाद, डिलीवरी करने वाले को ही बताएं। MechDost का कोई भी व्यक्ति फ़ोन, मैसेज या ईमेल पर यह कोड कभी नहीं माँगेगा।',
      button: 'ऑर्डर ट्रैक करें',
    },
  }),
  order_delivered: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['orderCode'],
    params: ['orderCode'],
    button: order,
    sample: { orderCode: 'MD-RPR-2026-4K7Q2M' },
    en: {
      subject: 'Order {orderCode} was delivered',
      heading: 'Delivered, thank you',
      body: 'Your order {orderCode} has been delivered. Thank you for choosing MechDost.',
      button: 'View your order',
    },
    hi: {
      subject: 'ऑर्डर {orderCode} डिलीवर हो गया',
      heading: 'डिलीवर हो गया, धन्यवाद',
      body: 'आपका ऑर्डर {orderCode} डिलीवर हो गया है। MechDost चुनने के लिए धन्यवाद।',
      button: 'ऑर्डर देखें',
    },
  }),
  order_cancelled: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['orderCode', 'reason', 'refundNote'],
    params: ['orderCode', 'reason', 'refundNote'],
    button: order,
    sample: {
      orderCode: 'MD-RPR-2026-4K7Q2M',
      reason: 'The order was cancelled because you changed your mind.',
      refundNote:
        'You paid online, so we are starting your refund. We will email you again once it is approved.',
    },
    en: {
      subject: 'Order {orderCode} was cancelled',
      heading: 'Your order is cancelled',
      body: 'Your order {orderCode} has been cancelled.\n\n{reason}\n\n{refundNote}',
      button: 'View your order',
    },
    hi: {
      subject: 'ऑर्डर {orderCode} रद्द हो गया',
      heading: 'आपका ऑर्डर रद्द हो गया है',
      body: 'आपका ऑर्डर {orderCode} रद्द कर दिया गया है।\n\n{reason}\n\n{refundNote}',
      button: 'ऑर्डर देखें',
    },
  }),
  order_rejected: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['orderCode', 'reason', 'message', 'refundNote'],
    params: ['orderCode', 'reason', 'message', 'refundNote'],
    button: order,
    sample: {
      orderCode: 'MD-RPR-2026-4K7Q2M',
      reason: 'This item is not in stock near you right now.',
      message: 'Sorry for the trouble. Please try again in a few days or call us.',
      refundNote:
        'You paid online, so we are starting your refund. We will email you again once it is approved.',
    },
    en: {
      subject: 'We could not fulfil order {orderCode}',
      heading: 'We are sorry, we could not fulfil your order',
      body: 'We could not fulfil your order {orderCode}.\n\n{reason}\n\n{message}\n\n{refundNote}',
      button: 'View your order',
    },
    hi: {
      subject: 'हम ऑर्डर {orderCode} पूरा नहीं कर पाए',
      heading: 'क्षमा करें, हम आपका ऑर्डर पूरा नहीं कर पाए',
      body: 'हम आपका ऑर्डर {orderCode} पूरा नहीं कर पाए।\n\n{reason}\n\n{message}\n\n{refundNote}',
      button: 'ऑर्डर देखें',
    },
  }),
  // ----- Payments and refunds --------------------------------------------------------------------------------
  payment_received: def({
    purpose: 'billing',
    category: 'transactional',
    audience: T.customer,
    text: ['orderCode', 'amount', 'method', 'paymentId'],
    params: ['orderCode', 'amount', 'method', 'paymentId'],
    button: order,
    sample: {
      orderCode: 'MD-RPR-2026-4K7Q2M',
      amount: '₹3,240.00',
      method: 'UPI',
      paymentId: 'pay_Qx7Lm2Hs9Kd01a',
    },
    en: {
      subject: 'Payment received for {orderCode}',
      heading: 'We received your payment',
      body: 'We received your payment of {amount} for order {orderCode}.\n\nMethod: {method}\nPayment id: {paymentId}\n\nKeep this email for your records. We are now confirming your order with a seller.',
      button: 'View your order',
    },
    hi: {
      subject: '{orderCode} का पेमेंट मिल गया',
      heading: 'आपका पेमेंट मिल गया है',
      body: 'ऑर्डर {orderCode} के लिए आपका {amount} का पेमेंट हमें मिल गया है।\n\nतरीका: {method}\nपेमेंट आईडी: {paymentId}\n\nअपने रिकॉर्ड के लिए यह ईमेल संभालकर रखें। अब हम किसी विक्रेता से आपके ऑर्डर की पुष्टि करा रहे हैं।',
      button: 'ऑर्डर देखें',
    },
  }),
  refund_requested: def({
    purpose: 'billing',
    category: 'transactional',
    audience: T.customer,
    text: ['orderCode', 'amount'],
    params: ['orderCode', 'amount'],
    button: order,
    sample: { orderCode: 'MD-RPR-2026-4K7Q2M', amount: '₹3,240.00' },
    en: {
      subject: 'Refund requested for {orderCode}',
      heading: 'Your refund is being reviewed',
      body: 'We have started a refund of {amount} for order {orderCode}.\n\nFirst we approve it, which we do as quickly as we can. After approval your bank or payment app usually takes 5 to 7 working days to show the money. It goes back to the same payment method you used.',
      button: 'View your order',
    },
    hi: {
      subject: '{orderCode} के लिए रिफंड का अनुरोध दर्ज हुआ',
      heading: 'आपके रिफंड की जाँच हो रही है',
      body: 'हमने ऑर्डर {orderCode} के लिए {amount} का रिफंड शुरू किया है।\n\nपहले हम इसे मंज़ूर करते हैं, जो हम जितनी जल्दी हो सके करते हैं। मंज़ूरी के बाद आपके बैंक या पेमेंट ऐप में पैसे दिखने में आमतौर पर 5 से 7 कार्य-दिवस लगते हैं। पैसे उसी पेमेंट तरीके से वापस जाएँगे जिससे आपने भुगतान किया था।',
      button: 'ऑर्डर देखें',
    },
  }),
  refund_processed: def({
    purpose: 'billing',
    category: 'transactional',
    audience: T.customer,
    text: ['orderCode', 'amount'],
    params: ['orderCode', 'amount'],
    button: order,
    sample: { orderCode: 'MD-RPR-2026-4K7Q2M', amount: '₹3,240.00' },
    en: {
      subject: 'Refund processed for {orderCode}',
      heading: 'Your refund is on its way to you',
      body: 'We have processed your refund of {amount} for order {orderCode}. It goes back to the payment method you used.\n\nYour bank or payment app may take 5 to 7 working days to show it. If it has not arrived after that, write to us and we will help.',
      button: 'View your order',
    },
    hi: {
      subject: '{orderCode} का रिफंड भेज दिया गया',
      heading: 'आपका रिफंड आप तक आ रहा है',
      body: 'हमने ऑर्डर {orderCode} का {amount} का रिफंड भेज दिया है। यह उसी पेमेंट तरीके में वापस जाएगा जिससे आपने भुगतान किया था।\n\nआपके बैंक या पेमेंट ऐप में दिखने में 5 से 7 कार्य-दिवस लग सकते हैं। इसके बाद भी न आए तो हमें लिखें, हम मदद करेंगे।',
      button: 'ऑर्डर देखें',
    },
  }),
  refund_failed: def({
    purpose: 'billing',
    category: 'transactional',
    audience: T.customer,
    text: ['orderCode', 'amount'],
    params: ['orderCode', 'amount'],
    button: order,
    sample: { orderCode: 'MD-RPR-2026-4K7Q2M', amount: '₹3,240.00' },
    en: {
      subject: 'We need to retry your refund for {orderCode}',
      heading: 'Your refund did not go through yet',
      body: 'The refund of {amount} for order {orderCode} did not go through the first time. Your money is safe and we are looking into it.\n\nYou do not need to do anything. If we need something from you, our support team will contact you.',
      button: 'View your order',
    },
    hi: {
      subject: '{orderCode} का रिफंड दोबारा करना होगा',
      heading: 'आपका रिफंड अभी पूरा नहीं हो पाया',
      body: 'ऑर्डर {orderCode} का {amount} का रिफंड पहली बार में पूरा नहीं हो पाया। आपके पैसे सुरक्षित हैं और हम इसे देख रहे हैं।\n\nआपको कुछ करने की ज़रूरत नहीं है। हमें आपसे कुछ चाहिए होगा तो हमारी सहायता टीम आपसे संपर्क करेगी।',
      button: 'ऑर्डर देखें',
    },
  }),
  /** Finance declined a refund request (spec 05; every refund needs an approval, decision 2026-11-15). */
  refund_declined: def({
    purpose: 'billing',
    category: 'transactional',
    audience: T.customer,
    text: ['orderCode', 'amount'],
    params: ['orderCode', 'amount'],
    button: () => '/support',
    sample: { orderCode: 'MD-RPR-2026-4K7Q2M', amount: '₹3,240.00' },
    en: {
      subject: 'About your refund for {orderCode}',
      heading: 'We could not approve this refund',
      body: 'We could not approve the refund of {amount} for order {orderCode}.\n\nPlease contact support to understand why or to have it looked at again.',
      button: 'Contact support',
    },
    hi: {
      subject: '{orderCode} के रिफंड के बारे में',
      heading: 'हम यह रिफंड मंज़ूर नहीं कर सके',
      body: 'ऑर्डर {orderCode} के {amount} के रिफंड का अनुरोध हम मंज़ूर नहीं कर सके।\n\nकारण जानने या इसे दोबारा देखने के लिए सहायता टीम से संपर्क करें।',
      button: 'सहायता से संपर्क करें',
    },
  }),
  // ----- Service requests ------------------------------------------------------------------------------------
  service_request_received: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'workshop'],
    params: ['requestCode', 'workshop'],
    button: service,
    sample: { requestCode: 'SR-RPR-2026-7M2P9X', workshop: 'Sharma Auto Works, Pandri' },
    en: {
      subject: 'We got your service request {requestCode}',
      heading: 'Your service request is in',
      body: 'We have your service request {requestCode}. It is with: {workshop}.\n\nThe workshop will propose a time and an expected cost. You decide whether it suits you, and nothing is booked until you accept.',
      button: 'View your request',
    },
    hi: {
      subject: 'आपका सर्विस अनुरोध {requestCode} मिल गया',
      heading: 'आपका सर्विस अनुरोध दर्ज हो गया है',
      body: 'हमें आपका सर्विस अनुरोध {requestCode} मिल गया है। यह यहाँ भेजा गया है: {workshop}।\n\nवर्कशॉप आपको समय और अनुमानित खर्च बताएगी। आपको ठीक लगे तभी आप हाँ कहें, उससे पहले कुछ बुक नहीं होता।',
      button: 'अनुरोध देखें',
    },
  }),
  // ----- Roadside assistance (spec 22, 2026-11-24) ----------------------------------------------------------
  // Wording rules: nothing is called "refunded" before it is; the arrival code is only for the mechanic who reaches the
  // customer (it is in the accepted email because the customer asked to have it in writing, never in push or WhatsApp).
  rsa_received: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'amount'],
    params: ['requestCode', 'amount'],
    button: roadside,
    sample: { requestCode: 'RSA-RPR-2026-6M4QZB', amount: '₹500.00' },
    en: {
      subject: 'We got your roadside request {requestCode}',
      heading: 'Your roadside request is in',
      body: 'We received your advance of {amount} for roadside request {requestCode}.\n\nMechDost is now finding the nearest verified mechanic. You will get another email as soon as one accepts. After the work you pay only what is left after this advance.',
      button: 'Track your request',
    },
    hi: {
      subject: 'आपका रोडसाइड अनुरोध {requestCode} मिल गया',
      heading: 'आपका रोडसाइड अनुरोध दर्ज हो गया',
      body: 'हमें आपके रोडसाइड अनुरोध {requestCode} का {amount} अग्रिम मिल गया है।\n\nMechDost अब सबसे नज़दीकी जाँचा हुआ मैकेनिक ढूँढ रहा है। कोई मैकेनिक स्वीकार करते ही आपको दूसरा ईमेल मिलेगा। काम के बाद आप इस अग्रिम के बाद जो बचे सिर्फ़ वही देंगे।',
      button: 'अनुरोध ट्रैक करें',
    },
  }),
  rsa_accepted: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'workshopName', 'arrivalCode'],
    params: ['requestCode', 'workshopName', 'arrivalCode'],
    button: roadside,
    sample: { requestCode: 'RSA-RPR-2026-6M4QZB', workshopName: 'Sharma Auto Works', arrivalCode: '4821' },
    en: {
      subject: 'A mechanic is coming for {requestCode}',
      heading: 'Help is on the way',
      body: '{workshopName} accepted your roadside request {requestCode} and is coming to you.\n\nYour arrival code: {arrivalCode}\n\nShow this code to the mechanic only when they reach you. MechDost staff will never ask you for it by phone, message or email.',
      button: 'Track your request',
    },
    hi: {
      subject: '{requestCode} के लिए मैकेनिक आ रहा है',
      heading: 'मदद आ रही है',
      body: '{workshopName} ने आपका रोडसाइड अनुरोध {requestCode} स्वीकार कर लिया है और आपके पास आ रहा है।\n\nआपका आगमन कोड: {arrivalCode}\n\nयह कोड मैकेनिक के आपके पास पहुँचने पर ही उसे दिखाएँ। MechDost का कोई कर्मचारी इसे फ़ोन, संदेश या ईमेल पर कभी नहीं माँगेगा।',
      button: 'अनुरोध ट्रैक करें',
    },
  }),
  rsa_arrived: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'workshopName'],
    params: ['requestCode', 'workshopName'],
    button: roadside,
    sample: { requestCode: 'RSA-RPR-2026-6M4QZB', workshopName: 'Sharma Auto Works' },
    en: {
      subject: 'Your mechanic has arrived ({requestCode})',
      heading: 'Your mechanic has arrived',
      body: '{workshopName} has reached you for roadside request {requestCode} and is looking at your vehicle.\n\nThe bill comes after the work. You will see every line and what is left to pay after your advance.',
      button: 'Track your request',
    },
    hi: {
      subject: 'आपका मैकेनिक पहुँच गया ({requestCode})',
      heading: 'आपका मैकेनिक पहुँच गया',
      body: '{workshopName} रोडसाइड अनुरोध {requestCode} के लिए आपके पास पहुँच गया है और आपकी गाड़ी देख रहा है।\n\nबिल काम के बाद आएगा। आप हर पंक्ति और अग्रिम के बाद देना बाकी राशि देख पाएँगे।',
      button: 'अनुरोध ट्रैक करें',
    },
  }),
  rsa_bill_ready: def({
    purpose: 'billing',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'workshopName', 'total', 'advance', 'balance'],
    params: ['requestCode', 'workshopName', 'total', 'advance', 'balance'],
    button: roadside,
    sample: {
      requestCode: 'RSA-RPR-2026-6M4QZB',
      workshopName: 'Sharma Auto Works',
      total: '₹1,800.00',
      advance: '₹500.00',
      balance: '₹1,300.00',
    },
    en: {
      subject: 'Your roadside bill is ready ({requestCode})',
      heading: 'Your roadside bill is ready',
      body: '{workshopName} has prepared the bill for roadside request {requestCode}.\n\nTotal: {total}\nAdvance already paid: {advance}\nLeft to pay: {balance}\n\nYou can pay the balance online on the request page, or pay the mechanic in cash.',
      button: 'See the bill and pay',
    },
    hi: {
      subject: 'आपका रोडसाइड बिल तैयार है ({requestCode})',
      heading: 'आपका रोडसाइड बिल तैयार है',
      body: '{workshopName} ने रोडसाइड अनुरोध {requestCode} का बिल बना दिया है।\n\nकुल: {total}\nपहले दिया अग्रिम: {advance}\nदेना बाकी: {balance}\n\nबाकी राशि आप अनुरोध वाले पेज पर ऑनलाइन दे सकते हैं, या मैकेनिक को नकद दे सकते हैं।',
      button: 'बिल देखें और भुगतान करें',
    },
  }),
  rsa_completed: def({
    purpose: 'billing',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'workshopName', 'total'],
    params: ['requestCode', 'workshopName', 'total'],
    button: roadside,
    sample: { requestCode: 'RSA-RPR-2026-6M4QZB', workshopName: 'Sharma Auto Works', total: '₹1,800.00' },
    en: {
      subject: 'Roadside request {requestCode} is complete',
      heading: 'All done, thank you',
      body: 'Your roadside request {requestCode} with {workshopName} is complete and paid. The total was {total}.\n\nIf anything about the work is not right, write to us and we will help.',
      button: 'View the request',
    },
    hi: {
      subject: 'रोडसाइड अनुरोध {requestCode} पूरा हुआ',
      heading: 'सब पूरा हुआ, धन्यवाद',
      body: '{workshopName} के साथ आपका रोडसाइड अनुरोध {requestCode} पूरा हो गया और भुगतान हो चुका है। कुल राशि {total} थी।\n\nकाम में कुछ भी ठीक न लगे तो हमें लिखें, हम मदद करेंगे।',
      button: 'अनुरोध देखें',
    },
  }),
  rsa_cancelled: def({
    purpose: 'billing',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'amount'],
    params: ['requestCode', 'amount'],
    button: roadside,
    sample: { requestCode: 'RSA-RPR-2026-6M4QZB', amount: '₹500.00' },
    en: {
      subject: 'Roadside request {requestCode} was cancelled',
      heading: 'We could not find a mechanic',
      body: 'We are sorry: no mechanic could take your roadside request {requestCode}, so we cancelled it.\n\nWe have asked for a refund of your advance of {amount}. Our team approves it first, and we will email you again once it is processed. It goes back to the payment method you used.',
      button: 'View the request',
    },
    hi: {
      subject: 'रोडसाइड अनुरोध {requestCode} रद्द हुआ',
      heading: 'हमें मैकेनिक नहीं मिल सका',
      body: 'क्षमा करें: कोई मैकेनिक आपका रोडसाइड अनुरोध {requestCode} नहीं ले सका, इसलिए हमने इसे रद्द कर दिया।\n\nहमने आपके {amount} अग्रिम के रिफंड की माँग की है। पहले हमारी टीम इसे मंज़ूर करेगी, और प्रक्रिया पूरी होने पर आपको फिर ईमेल मिलेगा। यह उसी तरीके से वापस जाएगा जिससे आपने भुगतान किया था।',
      button: 'अनुरोध देखें',
    },
  }),
  rsa_refund_processed: def({
    purpose: 'billing',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'amount'],
    params: ['requestCode', 'amount'],
    button: roadside,
    sample: { requestCode: 'RSA-RPR-2026-6M4QZB', amount: '₹500.00' },
    en: {
      subject: 'Refund processed for {requestCode}',
      heading: 'Your refund is on its way to you',
      body: 'We have processed your refund of {amount} for roadside request {requestCode}. It goes back to the payment method you used.\n\nYour bank or payment app may take 5 to 7 working days to show it. If it has not arrived after that, write to us and we will help.',
      button: 'View the request',
    },
    hi: {
      subject: '{requestCode} का रिफंड पूरा हुआ',
      heading: 'आपका रिफंड आपके पास आ रहा है',
      body: 'हमने रोडसाइड अनुरोध {requestCode} के {amount} का रिफंड भेज दिया है। यह उसी तरीके से वापस जाता है जिससे आपने भुगतान किया था।\n\nआपके बैंक या पेमेंट ऐप में दिखने में 5 से 7 कार्य दिवस लग सकते हैं। उसके बाद भी न आए तो हमें लिखें, हम मदद करेंगे।',
      button: 'अनुरोध देखें',
    },
  }),
  service_proposed: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'workshopName', 'slot', 'expectedCost'],
    params: ['requestCode', 'workshopName', 'slot', 'expectedCost'],
    button: service,
    sample: {
      requestCode: 'SR-RPR-2026-7M2P9X',
      workshopName: 'Sharma Auto Works',
      slot: '20 Nov 2026, morning',
      expectedCost: '₹800.00 to ₹1,200.00',
    },
    en: {
      subject: '{workshopName} proposed a time for {requestCode}',
      heading: 'Please review the proposed time and cost',
      body: '{workshopName} has proposed a visit for your request {requestCode}.\n\nWhen: {slot}\nExpected cost: {expectedCost}\n\nThis is an estimate, and the final price is agreed with you line by line before any work starts. Please accept the time if it suits you, or ask for another.',
      button: 'Review and answer',
    },
    hi: {
      subject: '{workshopName} ने {requestCode} के लिए समय बताया है',
      heading: 'कृपया बताया गया समय और खर्च देखें',
      body: '{workshopName} ने आपके अनुरोध {requestCode} के लिए आने का समय बताया है।\n\nकब: {slot}\nअनुमानित खर्च: {expectedCost}\n\nयह सिर्फ़ अनुमान है। काम शुरू होने से पहले अंतिम कीमत आपके साथ हर मद के हिसाब से तय होगी। समय ठीक लगे तो स्वीकार करें, नहीं तो दूसरा समय माँगें।',
      button: 'देखें और जवाब दें',
    },
  }),
  service_confirmed: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'workshopName', 'slot'],
    params: ['requestCode', 'workshopName', 'slot'],
    button: service,
    sample: {
      requestCode: 'SR-RPR-2026-7M2P9X',
      workshopName: 'Sharma Auto Works',
      slot: '20 Nov 2026, morning',
    },
    en: {
      subject: 'Your visit is confirmed ({requestCode})',
      heading: 'Your workshop visit is confirmed',
      body: 'Your visit to {workshopName} is confirmed for {slot}.\n\nBring your vehicle at that time. The workshop will note the odometer reading when it receives the vehicle and will send you an itemised estimate to approve before any work starts.',
      button: 'View your booking',
    },
    hi: {
      subject: 'आपकी विज़िट पक्की हो गई ({requestCode})',
      heading: 'वर्कशॉप की आपकी विज़िट पक्की है',
      body: '{workshopName} में आपकी विज़िट {slot} के लिए पक्की हो गई है।\n\nउस समय अपना वाहन लेकर पहुँचें। वाहन लेते समय वर्कशॉप ओडोमीटर की रीडिंग दर्ज करेगी और किसी भी काम से पहले आपको मद-वार अनुमान भेजेगी, जिसे आपको मंज़ूर करना होगा।',
      button: 'बुकिंग देखें',
    },
  }),
  service_estimate_ready: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'workshopName'],
    params: ['requestCode', 'workshopName'],
    button: service,
    sample: { requestCode: 'SR-RPR-2026-7M2P9X', workshopName: 'Sharma Auto Works' },
    en: {
      subject: 'Your estimate is ready ({requestCode})',
      heading: 'Please approve the work, line by line',
      body: '{workshopName} has sent the itemised estimate for your request {requestCode}.\n\nYou can approve or decline every line. Only the lines you approve will be done and billed. The work does not start until you answer.',
      button: 'Review the estimate',
    },
    hi: {
      subject: 'आपका अनुमान तैयार है ({requestCode})',
      heading: 'कृपया काम को मद-दर-मद मंज़ूर करें',
      body: '{workshopName} ने आपके अनुरोध {requestCode} का मद-वार अनुमान भेजा है।\n\nहर मद को आप मंज़ूर या अस्वीकार कर सकते हैं। सिर्फ़ वही काम होगा और उसी का बिल बनेगा जो आप मंज़ूर करेंगे। आपके जवाब से पहले काम शुरू नहीं होगा।',
      button: 'अनुमान देखें',
    },
  }),
  service_ready: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'workshopName'],
    params: ['requestCode', 'workshopName'],
    button: service,
    sample: { requestCode: 'SR-RPR-2026-7M2P9X', workshopName: 'Sharma Auto Works' },
    en: {
      subject: 'Your vehicle is ready ({requestCode})',
      heading: 'Your vehicle is ready',
      body: 'The work on your vehicle at {workshopName} is done. It is ready for you.\n\nThe workshop will prepare the bill next. You can pay once you have it.',
      button: 'View your request',
    },
    hi: {
      subject: 'आपका वाहन तैयार है ({requestCode})',
      heading: 'आपका वाहन तैयार है',
      body: '{workshopName} में आपके वाहन का काम पूरा हो गया है। वाहन आपके लिए तैयार है।\n\nअब वर्कशॉप बिल बनाएगी। बिल मिलने के बाद आप भुगतान कर सकते हैं।',
      button: 'अनुरोध देखें',
    },
  }),
  service_bill_ready: def({
    purpose: 'billing',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'workshopName', 'amount'],
    params: ['requestCode', 'workshopName', 'amount'],
    button: service,
    sample: { requestCode: 'SR-RPR-2026-7M2P9X', workshopName: 'Sharma Auto Works', amount: '₹1,180.00' },
    en: {
      subject: 'Your bill is ready ({requestCode})',
      heading: 'Your bill is ready',
      body: '{workshopName} has prepared your bill for request {requestCode}.\n\nTotal: {amount}\n\nIt covers only the work you approved. You can see every line on the request page.',
      button: 'View the bill',
    },
    hi: {
      subject: 'आपका बिल तैयार है ({requestCode})',
      heading: 'आपका बिल तैयार है',
      body: '{workshopName} ने आपके अनुरोध {requestCode} का बिल बना दिया है।\n\nकुल: {amount}\n\nइसमें सिर्फ़ वही काम है जो आपने मंज़ूर किया था। हर मद आप अनुरोध वाले पेज पर देख सकते हैं।',
      button: 'बिल देखें',
    },
  }),
  service_completed: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'workshopName'],
    params: ['requestCode', 'workshopName'],
    button: service,
    sample: { requestCode: 'SR-RPR-2026-7M2P9X', workshopName: 'Sharma Auto Works' },
    en: {
      subject: 'Your service is complete ({requestCode})',
      heading: 'Service complete, thank you',
      body: 'Your service request {requestCode} at {workshopName} is complete. Thank you for booking through MechDost.',
      button: 'View your service',
    },
    hi: {
      subject: 'आपकी सर्विस पूरी हुई ({requestCode})',
      heading: 'सर्विस पूरी हुई, धन्यवाद',
      body: '{workshopName} में आपका सर्विस अनुरोध {requestCode} पूरा हो गया है। MechDost से बुक करने के लिए धन्यवाद।',
      button: 'सर्विस देखें',
    },
  }),
  /** Staff cancelled a service request (spec 06 'Staff cancel'); a paid bill is refunded through the refunds queue. */
  service_cancelled: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'reason', 'refundNote'],
    params: ['requestCode', 'reason', 'refundNote'],
    button: service,
    sample: {
      requestCode: 'SR-RPR-2026-7M2P9X',
      reason: 'The workshop could not take your booking.',
      refundNote: 'You have not paid anything for this request, so there is nothing to refund.',
    },
    en: {
      subject: 'Your service request was cancelled ({requestCode})',
      heading: 'Your service request was cancelled',
      body: 'We cancelled your service request {requestCode}.\n\n{reason}\n\n{refundNote}\n\nYou can book another workshop any time.',
      button: 'View your request',
    },
    hi: {
      subject: 'आपका सर्विस अनुरोध रद्द किया गया ({requestCode})',
      heading: 'आपका सर्विस अनुरोध रद्द किया गया',
      body: 'हमने आपका सर्विस अनुरोध {requestCode} रद्द कर दिया है।\n\n{reason}\n\n{refundNote}\n\nआप कभी भी दूसरी वर्कशॉप बुक कर सकते हैं।',
      button: 'अनुरोध देखें',
    },
  }),
  // ----- Bulk quotes -----------------------------------------------------------------------------------------
  /** MechDost sent (or revised) a bulk price offer (spec 19); the customer accepts it on the quote page. */
  quote_offer: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['quoteCode', 'validUntil'],
    params: ['quoteCode', 'validUntil'],
    button: (p) => `/quotes/${enc(p.quoteCode ?? '')}`,
    sample: { quoteCode: 'QT-RPR-2026-8N3R4T', validUntil: '25 Nov 2026' },
    en: {
      subject: 'Your bulk price is ready ({quoteCode})',
      heading: 'Your bulk price is ready',
      body: 'MechDost has sent a price for your bulk request.\n\nReview the offer and accept it on the same page if it works for you. The offer is valid until {validUntil}.',
      button: 'View the offer',
    },
    hi: {
      subject: 'आपकी थोक कीमत तैयार है ({quoteCode})',
      heading: 'आपकी थोक कीमत तैयार है',
      body: 'MechDost ने आपके थोक अनुरोध के लिए कीमत भेजी है।\n\nऑफ़र देखें और ठीक लगे तो उसी पेज पर स्वीकार करें। यह ऑफ़र {validUntil} तक मान्य है।',
      button: 'ऑफ़र देखें',
    },
  }),
  /** The offer ends within 24 hours (worker sweep): one reminder per offer. */
  quote_expiring: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['quoteCode', 'validUntil'],
    params: ['quoteCode', 'validUntil'],
    button: (p) => `/quotes/${enc(p.quoteCode ?? '')}`,
    sample: { quoteCode: 'QT-RPR-2026-8N3R4T', validUntil: '25 Nov 2026' },
    en: {
      subject: 'Your bulk price ends soon ({quoteCode})',
      heading: 'Your bulk price ends soon',
      body: 'The price MechDost sent for your bulk request {quoteCode} is valid until {validUntil}.\n\nIf it works for you, accept it on the offer page before then. After that you can ask us for a new price.',
      button: 'View the offer',
    },
    hi: {
      subject: 'आपकी थोक कीमत जल्द खत्म होने वाली है ({quoteCode})',
      heading: 'आपकी थोक कीमत जल्द खत्म होने वाली है',
      body: 'आपके थोक अनुरोध {quoteCode} के लिए MechDost की भेजी कीमत {validUntil} तक मान्य है।\n\nठीक लगे तो उससे पहले ऑफ़र वाले पेज पर इसे स्वीकार करें। उसके बाद आप हमसे नई कीमत माँग सकते हैं।',
      button: 'ऑफ़र देखें',
    },
  }),
  // ----- My Vehicles reminders (design 2026-11-29): sent by the daily sweep to owners who opted in to email ---------
  /** A paper is close to its date (or past it). `item` and `when` come in the owner's language from `garageNotice`. */
  garage_paper_due: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['vehicle', 'item', 'when'],
    params: ['vehicle', 'item', 'when', 'vehicleId'],
    button: garage,
    sample: {
      vehicle: 'Honda Activa',
      item: 'Third-party insurance',
      when: 'expires in 7 days',
      vehicleId: '',
    },
    en: {
      subject: '{vehicle}: {item} {when}',
      heading: 'A paper needs your attention',
      body: '{vehicle}: {item} {when}.\n\nOpen My Vehicles to see the date, and update the paper there once you renew it. We only remind you from what you have saved.',
      button: 'Open My Vehicles',
    },
    hi: {
      subject: 'मेरे वाहन: {vehicle}, {item} {when}',
      heading: 'एक काग़ज़ पर ध्यान चाहिए',
      body: '{vehicle}: {item} {when}।\n\nतारीख़ देखने के लिए मेरे वाहन खोलें, और नवीनीकरण के बाद काग़ज़ वहीं अपडेट करें। हम सिर्फ़ वही याद दिलाते हैं जो आपने सहेजा है।',
      button: 'मेरे वाहन खोलें',
    },
  }),
  /** A part is due a check or a replacement by km or date. */
  garage_part_due: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['vehicle', 'item'],
    params: ['vehicle', 'item', 'vehicleId'],
    button: garage,
    sample: { vehicle: 'Honda Activa', item: 'Brake pads', vehicleId: '' },
    en: {
      subject: '{vehicle}: time to check {item}',
      heading: 'A part needs attention',
      body: '{vehicle}: it is time to check or replace the {item}.\n\nOpen My Vehicles to see the last check, and book a workshop if you would like one to look at it.',
      button: 'Open My Vehicles',
    },
    hi: {
      subject: '{vehicle}: {item} की जाँच का समय',
      heading: 'एक पुर्ज़े का समय हो गया',
      body: '{vehicle}: {item} की जाँच या बदलने का समय है।\n\nपिछली जाँच देखने के लिए मेरे वाहन खोलें, और चाहें तो वर्कशॉप बुक करें।',
      button: 'मेरे वाहन खोलें',
    },
  }),
  /** The next service is due by km or by time. */
  garage_service_due: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['vehicle'],
    params: ['vehicle', 'vehicleId'],
    button: garage,
    sample: { vehicle: 'Honda Activa', vehicleId: '' },
    en: {
      subject: 'Service time for your {vehicle}',
      heading: 'Service is due',
      body: 'The next service of your {vehicle} is due.\n\nOpen My Vehicles to see when it was last done, and book a workshop if you would like.',
      button: 'Open My Vehicles',
    },
    hi: {
      subject: '{vehicle} की सर्विस का समय',
      heading: 'सर्विस का समय हो गया',
      body: '{vehicle} की अगली सर्विस का समय है।\n\nआख़िरी सर्विस कब हुई थी यह देखने के लिए मेरे वाहन खोलें, और चाहें तो वर्कशॉप बुक करें।',
      button: 'मेरे वाहन खोलें',
    },
  }),
  // ----- Cart reminders and alerts (founder 2026-12-21) ----------------------------------------------------
  /** The second cart reminder (the first is the bell and push): the real items and today's prices, no discount, no urgency. */
  cart_reminder: def({
    purpose: 'promotions',
    category: 'promotional',
    audience: T.customer,
    text: ['items'],
    params: ['items', 'total'],
    button: () => '/cart?utm_source=email&utm_medium=notification&utm_campaign=cart_reminder',
    sample: { items: '• Bosch brake pad × 1: ₹450\n• Castrol 10W-30 × 2: ₹1,240', total: '₹1,690' },
    stop: true,
    en: {
      subject: 'Your MechDost cart is saved',
      heading: 'Your cart is saved',
      body: "You left these in your cart. Prices are today's prices:\n{items}\n\nWhen you are ready, open your cart to check the total and delivery for your PIN code. Nothing has been ordered.",
      button: 'Open my cart',
    },
    hi: {
      subject: 'आपका MechDost कार्ट सुरक्षित है',
      heading: 'आपका कार्ट सुरक्षित है',
      body: 'आपने ये सामान कार्ट में छोड़ा था। दाम आज के हैं:\n{items}\n\nजब चाहें कार्ट खोलकर कुल रकम और अपने पिन कोड पर डिलीवरी देख लें। अभी कुछ ऑर्डर नहीं हुआ है।',
      button: 'मेरा कार्ट खोलें',
    },
  }),
  /**
   * The one review email (growth item 10; spec 10 "Review request"), only when the bell was ignored and nothing was reviewed. Neutral
   * wording: an honest review, never a good one; no reward. The delivered and completed emails do not ask (one request per order).
   */
  review_request_order: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['orderCode', 'items'],
    params: ['orderCode', 'items'],
    button: (p) => `${order(p)}${REVIEW_LINK}`,
    sample: { orderCode: 'MD-RPR-2026-4K7Q2M', items: '• Bosch brake pad\n• Castrol 10W-30' },
    stop: true,
    en: {
      subject: 'How is your order {orderCode} working for you?',
      heading: 'How is it working for you?',
      body: 'Your order {orderCode} was delivered:\n{items}\n\nIf you have a minute, please rate it. Good or bad, an honest review helps other drivers choose. Words are optional.\n\nThis is the only email we will send you about it.',
      button: 'Rate my order',
    },
    hi: {
      subject: 'ऑर्डर {orderCode} का सामान कैसा चल रहा है?',
      heading: 'सामान कैसा चल रहा है?',
      body: 'आपका ऑर्डर {orderCode} पहुँच गया था:\n{items}\n\nएक मिनट हो तो रेटिंग दे दें। अच्छा हो या ख़राब, आपके सच्चे रिव्यू से दूसरे ग्राहकों को चुनने में मदद मिलती है। लिखना ज़रूरी नहीं है।\n\nइसके बारे में हम आपको यही एक ईमेल भेजेंगे।',
      button: 'रेटिंग दें',
    },
  }),
  review_request_service: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['requestCode', 'workshopName'],
    params: ['requestCode', 'workshopName'],
    button: (p) => `${service(p)}${REVIEW_LINK}`,
    sample: { requestCode: 'SR-RPR-2026-7M2P9X', workshopName: 'Sharma Auto Works' },
    stop: true,
    en: {
      subject: 'How was your service at {workshopName}?',
      heading: 'How was the work?',
      body: 'Your vehicle was serviced at {workshopName} (request {requestCode}).\n\nIf you have a minute, please rate the workshop. Good or bad, an honest review helps other drivers choose. Words are optional.\n\nThis is the only email we will send you about it.',
      button: 'Rate the workshop',
    },
    hi: {
      subject: '{workshopName} में सर्विस कैसी रही?',
      heading: 'काम कैसा रहा?',
      body: '{workshopName} में आपकी गाड़ी की सर्विस हुई थी (रिक्वेस्ट {requestCode})।\n\nएक मिनट हो तो वर्कशॉप को रेटिंग दे दें। अच्छा हो या ख़राब, आपके सच्चे रिव्यू से दूसरे ग्राहकों को चुनने में मदद मिलती है। लिखना ज़रूरी नहीं है।\n\nइसके बारे में हम आपको यही एक ईमेल भेजेंगे।',
      button: 'वर्कशॉप को रेटिंग दें',
    },
  }),
  /** The price of a pack the customer asked about fell at least the admin percent below the price when they asked. */
  alert_price_drop: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['product', 'was', 'now'],
    params: ['product', 'was', 'now', 'slug'],
    button: (p) =>
      `/shop/${enc(p.slug ?? '')}?utm_source=email&utm_medium=notification&utm_campaign=price_alert`,
    sample: { product: 'Bosch brake pad', was: '₹500', now: '₹450', slug: 'bosch-brake-pad' },
    stop: true,
    en: {
      subject: 'Price drop: {product}',
      heading: 'The price dropped',
      body: 'You asked us to tell you when the price of {product} drops.\n\nIt was {was} when you asked. It is {now} now.\n\nThis is the one message for this request.',
      button: 'See the price',
    },
    hi: {
      subject: 'दाम घटे: {product}',
      heading: 'दाम घट गया',
      body: 'आपने कहा था कि {product} का दाम घटे तो बताएँ।\n\nजब आपने पूछा था तब यह {was} था। अब {now} है।\n\nइस माँग के लिए यही एक संदेश है।',
      button: 'दाम देखें',
    },
  }),
  /** A pack the customer asked about can be ordered again. */
  alert_back_in_stock: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['product'],
    params: ['product', 'slug'],
    button: (p) =>
      `/shop/${enc(p.slug ?? '')}?utm_source=email&utm_medium=notification&utm_campaign=stock_alert`,
    sample: { product: 'Bosch brake pad', slug: 'bosch-brake-pad' },
    stop: true,
    en: {
      subject: 'Available again: {product}',
      heading: 'It is available again',
      body: 'You asked us to tell you when {product} can be ordered again. It can be ordered now.\n\nThis is the one message for this request.',
      button: 'View the product',
    },
    hi: {
      subject: 'फिर उपलब्ध: {product}',
      heading: 'अब फिर उपलब्ध है',
      body: 'आपने कहा था कि {product} फिर से ऑर्डर हो सके तो बताएँ। अब ऑर्डर हो सकता है।\n\nइस माँग के लिए यही एक संदेश है।',
      button: 'प्रोडक्ट देखें',
    },
  }),
  /** Monthly "update your km" (founder 2026-11-30): the last odometer reading of the vehicle is a month old. */
  garage_km_update: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['vehicle'],
    params: ['vehicle', 'vehicleId'],
    button: garage,
    sample: { vehicle: 'Honda Activa', vehicleId: '' },
    en: {
      subject: '{vehicle}: time to update the km',
      heading: 'Update your km',
      body: 'It has been a month since the last km reading of your {vehicle}.\n\nOpen My Vehicles and type the number on the meter. It keeps your service and part dates right.',
      button: 'Update km',
    },
    hi: {
      subject: '{vehicle}: किलोमीटर अपडेट करने का समय',
      heading: 'किलोमीटर अपडेट करें',
      body: 'आपकी {vehicle} की पिछली किलोमीटर रीडिंग को एक महीना हो गया।\n\nमेरे वाहन खोलें और मीटर पर दिख रहा नंबर लिखें। इससे सर्विस और पुर्ज़ों की तारीख़ें सही रहती हैं।',
      button: 'किलोमीटर अपडेट करें',
    },
  }),
  // ----- Support ---------------------------------------------------------------------------------------------
  ticket_received: def({
    purpose: 'support',
    category: 'transactional',
    audience: T.customer,
    text: ['ticketCode'],
    params: ['ticketCode'],
    button: ticket,
    sample: { ticketCode: 'REQ-RPR-2026-5H8W1V' },
    en: {
      subject: 'We got your request {ticketCode}',
      heading: 'We have your request',
      body: 'Your support request {ticketCode} is with our team. We will reply as soon as we can, usually within one working day.\n\nYou can add details or follow the conversation on the request page.',
      button: 'Open your request',
    },
    hi: {
      subject: 'आपका अनुरोध {ticketCode} मिल गया',
      heading: 'हमें आपका अनुरोध मिल गया है',
      body: 'आपका सहायता अनुरोध {ticketCode} हमारी टीम के पास है। हम जल्द से जल्द जवाब देंगे, आमतौर पर एक कार्य-दिवस में।\n\nआप अनुरोध वाले पेज पर और जानकारी जोड़ सकते हैं या बातचीत देख सकते हैं।',
      button: 'अनुरोध खोलें',
    },
  }),
  ticket_reply: def({
    purpose: 'support',
    category: 'transactional',
    audience: T.customer,
    text: ['ticketCode'],
    params: ['ticketCode'],
    button: ticket,
    sample: { ticketCode: 'REQ-RPR-2026-5H8W1V' },
    en: {
      subject: 'New reply on your request {ticketCode}',
      heading: 'MechDost support replied',
      body: 'Our support team has replied to your request {ticketCode}.\n\nOpen the request to read the reply and answer if we asked you something.',
      button: 'Read the reply',
    },
    hi: {
      subject: 'आपके अनुरोध {ticketCode} पर नया जवाब',
      heading: 'MechDost सहायता ने जवाब दिया है',
      body: 'हमारी सहायता टीम ने आपके अनुरोध {ticketCode} पर जवाब दिया है।\n\nजवाब पढ़ने के लिए अनुरोध खोलें, और अगर हमने कुछ पूछा है तो वहीं उत्तर दें।',
      button: 'जवाब पढ़ें',
    },
  }),
  ticket_resolved: def({
    purpose: 'support',
    category: 'transactional',
    audience: T.customer,
    text: ['ticketCode'],
    params: ['ticketCode'],
    button: ticket,
    sample: { ticketCode: 'REQ-RPR-2026-5H8W1V' },
    en: {
      subject: 'Your request {ticketCode} is resolved',
      heading: 'We have marked your request as resolved',
      body: 'We have marked your support request {ticketCode} as resolved.\n\nIf something is still not right, reply on the request page and we will pick it up again.',
      button: 'Open your request',
    },
    hi: {
      subject: 'आपका अनुरोध {ticketCode} सुलझ गया',
      heading: 'हमने आपका अनुरोध सुलझा हुआ मार्क किया है',
      body: 'हमने आपके सहायता अनुरोध {ticketCode} को सुलझा हुआ मार्क कर दिया है।\n\nअगर कुछ अब भी ठीक नहीं है, तो अनुरोध वाले पेज पर जवाब दें, हम इसे फिर से देखेंगे।',
      button: 'अनुरोध खोलें',
    },
  }),
  // ----- Partners --------------------------------------------------------------------------------------------
  /** An admin invited a seller (design 2026-11-13): the one-time link to the prefilled application. */
  partner_invite: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.partner,
    text: ['name', 'expiresOn'],
    params: ['name', 'expiresOn', 'token'],
    button: (p) => `/partners/invite/${enc(p.token ?? '')}`,
    sample: { name: 'Asha Verma', expiresOn: '22 Nov 2026', token: 'preview-only' },
    en: {
      subject: 'Your invitation to sell on MechDost',
      heading: 'You are invited to sell on MechDost',
      body: 'Hello {name},\n\nMechDost has invited you to join as a seller. Use the link below to finish your application: your GST number, address, shop location and the products you sell.\n\nThe link works once and is valid until {expiresOn}.',
      button: 'Finish your application',
    },
    hi: {
      subject: 'MechDost पर विक्रेता के रूप में जुड़ने का निमंत्रण',
      heading: 'MechDost पर बेचने के लिए आपको निमंत्रण है',
      body: 'नमस्ते {name},\n\nMechDost ने आपको विक्रेता के रूप में जुड़ने के लिए आमंत्रित किया है। नीचे दिए लिंक से अपना आवेदन पूरा करें: GST नंबर, पता, दुकान की जगह और आप जो प्रोडक्ट बेचते हैं।\n\nयह लिंक {expiresOn} तक मान्य है और केवल एक बार काम करता है।',
      button: 'आवेदन पूरा करें',
    },
  }),
  application_received: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.partner,
    text: ['name', 'applicationCode'],
    params: ['name', 'applicationCode'],
    button: null,
    sample: { name: 'Asha Verma', applicationCode: 'PA-RPR-2026-3D6F8G' },
    en: {
      subject: 'We received your application {applicationCode}',
      heading: 'We received your application',
      body: 'Hello {name},\n\nThank you for applying to MechDost. Your application {applicationCode} is with our team. We check the details and will email you the result. It usually takes a few working days.',
      button: null,
    },
    hi: {
      subject: 'आपका आवेदन {applicationCode} मिल गया',
      heading: 'हमें आपका आवेदन मिल गया है',
      body: 'नमस्ते {name},\n\nMechDost में आवेदन करने का धन्यवाद। आपका आवेदन {applicationCode} हमारी टीम के पास है। हम जानकारी जाँचकर नतीजा आपको ईमेल करेंगे। इसमें आमतौर पर कुछ कार्य-दिवस लगते हैं।',
      button: null,
    },
  }),
  application_approved: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.partner,
    // Seller, workshop and mechanic applications (founder 2026-12-10): the portal and the first step come as phrases in the
    // person's language, and `kindCode` only chooses the dashboard the button opens.
    text: ['name', 'applicationCode', 'portal', 'next'],
    params: ['name', 'applicationCode', 'portal', 'next', 'kindCode'],
    button: (p) => approvalHomeOf(p.kindCode ?? ''),
    sample: {
      name: 'Asha Verma',
      applicationCode: 'PA-RPR-2026-3D6F8G',
      portal: 'shop portal',
      next: 'add your prices and start receiving orders',
      kindCode: 'seller',
    },
    en: {
      subject: 'Your MechDost application is approved',
      heading: 'Welcome to MechDost',
      body: 'Hello {name},\n\nYour application {applicationCode} is approved. Sign in with the mobile number you applied with to open your {portal}, {next}.',
      button: 'Open your dashboard',
    },
    hi: {
      subject: 'आपका MechDost आवेदन मंज़ूर हो गया',
      heading: 'MechDost में आपका स्वागत है',
      body: 'नमस्ते {name},\n\nआपका आवेदन {applicationCode} मंज़ूर हो गया है। जिस मोबाइल नंबर से आपने आवेदन किया था, उसी से साइन इन करके अपना {portal} खोलें, {next}।',
      button: 'डैशबोर्ड खोलें',
    },
  }),
  application_rejected: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.partner,
    text: ['name', 'applicationCode', 'reason'],
    params: ['name', 'applicationCode', 'reason'],
    button: null,
    sample: {
      name: 'Asha Verma',
      applicationCode: 'PA-RPR-2026-3D6F8G',
      reason: 'We could not verify the details you gave.',
    },
    en: {
      subject: 'About your MechDost application {applicationCode}',
      heading: 'We are not able to approve your application',
      body: 'Hello {name},\n\nThank you for your interest in joining MechDost. We are not able to approve application {applicationCode} right now.\n\n{reason}\n\nYou are welcome to apply again once this is sorted out. Call our support line if you would like to talk it through.',
      button: null,
    },
    hi: {
      subject: 'आपके MechDost आवेदन {applicationCode} के बारे में',
      heading: 'हम अभी आपका आवेदन मंज़ूर नहीं कर पा रहे',
      body: 'नमस्ते {name},\n\nMechDost से जुड़ने में रुचि दिखाने का धन्यवाद। हम अभी आवेदन {applicationCode} को मंज़ूर नहीं कर पा रहे हैं।\n\n{reason}\n\nयह ठीक हो जाने पर आप दोबारा आवेदन कर सकते हैं। बात करना चाहें तो हमारी सहायता लाइन पर कॉल करें।',
      button: null,
    },
  }),
  // ----- Business applications (audience entry design 2026-11-22) ------------------------------------------
  trade_application_received: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.customer,
    text: ['name', 'applicationCode'],
    params: ['name', 'applicationCode'],
    button: () => '/account',
    sample: { name: 'Ravi Sahu', applicationCode: 'BA-RPR-2026-3D6F8G' },
    en: {
      subject: 'We received your trade account application {applicationCode}',
      heading: 'We received your trade account application',
      body: 'Hello {name},\n\nThank you for applying for a MechDost trade account. Your application {applicationCode} is with our team. We check the details, may call you, and will email you the result. It usually takes a few working days.',
      button: 'Open your account',
    },
    hi: {
      subject: 'आपका ट्रेड खाता आवेदन {applicationCode} मिल गया',
      heading: 'हमें आपका ट्रेड खाता आवेदन मिल गया है',
      body: 'नमस्ते {name},\n\nMechDost ट्रेड खाते के लिए आवेदन करने का धन्यवाद। आपका आवेदन {applicationCode} हमारी टीम के पास है। हम जानकारी जाँचेंगे, ज़रूरत पड़ने पर आपको फ़ोन कर सकते हैं, और नतीजा आपको ईमेल करेंगे। इसमें आमतौर पर कुछ कार्य-दिवस लगते हैं।',
      button: 'अपना खाता खोलें',
    },
  }),
  fleet_application_received: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.customer,
    text: ['name', 'applicationCode'],
    params: ['name', 'applicationCode'],
    button: null,
    sample: { name: 'Asha Verma', applicationCode: 'BA-RPR-2026-7H2K9M' },
    en: {
      subject: 'We received your fleet enquiry {applicationCode}',
      heading: 'We received your fleet enquiry',
      body: 'Hello {name},\n\nThank you for telling us about your fleet. Your enquiry {applicationCode} is with our team, and someone will contact you to talk about what you need.',
      button: null,
    },
    hi: {
      subject: 'आपकी फ़्लीट पूछताछ {applicationCode} मिल गई',
      heading: 'हमें आपकी फ़्लीट पूछताछ मिल गई है',
      body: 'नमस्ते {name},\n\nअपनी फ़्लीट के बारे में बताने का धन्यवाद। आपकी पूछताछ {applicationCode} हमारी टीम के पास है, और कोई आपसे संपर्क करके आपकी ज़रूरत पर बात करेगा।',
      button: null,
    },
  }),
  trade_account_verified: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.customer,
    text: ['name', 'applicationCode'],
    params: ['name', 'applicationCode'],
    button: () => '/account',
    sample: { name: 'Ravi Sahu', applicationCode: 'BA-RPR-2026-3D6F8G' },
    en: {
      subject: 'Your MechDost trade account is verified',
      heading: 'Your trade account is verified',
      body: 'Hello {name},\n\nYour application {applicationCode} is approved and your account now shows the Trade account badge. Your GSTIN is filled in for you at checkout when you buy for your business.',
      button: 'Open your account',
    },
    hi: {
      subject: 'आपका MechDost ट्रेड खाता सत्यापित हो गया',
      heading: 'आपका ट्रेड खाता सत्यापित हो गया है',
      body: 'नमस्ते {name},\n\nआपका आवेदन {applicationCode} मंज़ूर हो गया है और आपके खाते में अब ट्रेड खाता बैज दिखता है। अपने व्यवसाय के लिए खरीदते समय चेकआउट पर आपका GSTIN अपने-आप भरा मिलेगा।',
      button: 'अपना खाता खोलें',
    },
  }),
  shop_order_routed: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.partner,
    text: ['orderCode', 'minutes'],
    params: ['orderCode', 'minutes'],
    button: partnerHome,
    sample: { orderCode: 'MD-RPR-2026-4K7Q2M', minutes: '30' },
    en: {
      subject: 'New order {orderCode} is waiting for you',
      heading: 'A new order is waiting for you',
      body: 'MechDost has offered you order {orderCode}.\n\nPlease accept or decline it within {minutes} minutes in your shop portal. If we do not hear from you in time, the order goes to another seller.',
      button: 'Open the order',
    },
    hi: {
      subject: 'नया ऑर्डर {orderCode} आपका इंतज़ार कर रहा है',
      heading: 'आपके लिए एक नया ऑर्डर है',
      body: 'MechDost ने आपको ऑर्डर {orderCode} भेजा है।\n\nकृपया अपने शॉप पोर्टल में {minutes} मिनट के अंदर इसे स्वीकार या अस्वीकार करें। समय पर जवाब न मिला तो ऑर्डर किसी दूसरे विक्रेता को चला जाएगा।',
      button: 'ऑर्डर खोलें',
    },
  }),
  /**
   * An order the shop already accepted was cancelled (by staff, by the customer or by the system; spec 05, live test
   * 2026-11-30): the shop must not hand the parcel to anyone. The stock went back to its MechDost count in the cancel.
   */
  shop_order_cancelled: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.partner,
    text: ['orderCode'],
    params: ['orderCode'],
    button: partnerHome,
    sample: { orderCode: 'MD-RPR-2026-4K7Q2M-1' },
    en: {
      subject: 'Order {orderCode} is cancelled: do not hand it over',
      heading: 'This order is cancelled',
      body: 'Order {orderCode}, which you accepted, is cancelled.\n\nDo not pack, send or hand this parcel to anyone, including a delivery partner. If you already packed it, unpack it and keep the item in your stock: it is already added back to your stock on MechDost.\n\nYou do not need to do anything else.',
      button: 'Open your orders',
    },
    hi: {
      subject: 'ऑर्डर {orderCode} रद्द हो गया: इसे किसी को न सौंपें',
      heading: 'यह ऑर्डर रद्द हो गया है',
      body: 'आपका स्वीकार किया हुआ ऑर्डर {orderCode} रद्द हो गया है।\n\nइस पार्सल को पैक न करें, न भेजें और किसी को न सौंपें, डिलीवरी पार्टनर को भी नहीं। अगर आपने इसे पैक कर लिया है, तो खोलकर सामान अपने स्टॉक में रखें: MechDost पर यह आपके स्टॉक में वापस जोड़ दिया गया है।\n\nआपको और कुछ नहीं करना है।',
      button: 'अपने ऑर्डर खोलें',
    },
  }),
  /**
   * A booking the workshop holds was cancelled by the customer or by staff (founder 2026-12-01, Q-CS-1): do not start or
   * continue work. Only the request code; never the customer's name, phone or vehicle.
   */
  workshop_booking_cancelled: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.partner,
    text: ['requestCode'],
    params: ['requestCode'],
    button: workshopHome,
    sample: { requestCode: 'SR-RPR-2026-7M2P9X' },
    en: {
      subject: 'Booking {requestCode} is cancelled: no work needed',
      heading: 'This booking is cancelled',
      body: 'Booking {requestCode} for your workshop is cancelled.\n\nYou do not need to work on this vehicle. If you already started, please stop. Any hour held for this booking is free again.\n\nYou do not need to do anything else.',
      button: 'Open your jobs',
    },
    hi: {
      subject: 'बुकिंग {requestCode} रद्द हो गई: काम की ज़रूरत नहीं',
      heading: 'यह बुकिंग रद्द हो गई है',
      body: 'आपकी वर्कशॉप की बुकिंग {requestCode} रद्द हो गई है।\n\nइस गाड़ी पर आपको काम करने की ज़रूरत नहीं है। अगर काम शुरू कर चुके हैं, तो कृपया रोक दें। इस बुकिंग के लिए रोका गया समय फिर से खाली हो गया है।\n\nआपको और कुछ नहीं करना है।',
      button: 'अपने जॉब खोलें',
    },
  }),
  // ----- A workshop on its way to the customers (founder 2026-12-25) -----
  workshop_listing_incomplete: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.partner,
    text: ['name', 'workshop', 'chat'],
    params: ['name', 'workshop', 'chat'],
    button: workshopListing,
    sample: { name: 'Raju Sahu', workshop: 'Sahu Auto Works', chat: 'https://wa.me/910000000000' },
    en: {
      subject: 'Customers cannot see your workshop yet',
      heading: 'Add the location of your workshop',
      body: 'Hello {name},\n\nYour workshop {workshop} is approved on MechDost, but customers cannot see it yet, because its location is missing.\n\nThere are two ways to add it. Add the address and the place on the map on the website, with the button below. Or stand at your workshop and send us your location on WhatsApp, from the mobile number of your account: {chat}\n\nWe check the location, and then we show your workshop to customers.',
      button: 'Add on website',
    },
    hi: {
      subject: 'ग्राहक अभी आपकी वर्कशॉप नहीं देख सकते',
      heading: 'अपनी वर्कशॉप की लोकेशन जोड़ें',
      body: 'नमस्ते {name},\n\nMechDost पर आपकी वर्कशॉप {workshop} मंज़ूर हो गई है, लेकिन ग्राहक उसे अभी नहीं देख सकते, क्योंकि उसकी लोकेशन नहीं है।\n\nउसे जोड़ने के दो तरीके हैं। नीचे के बटन से वेबसाइट पर पता और नक्शे की जगह जोड़ें। या वर्कशॉप पर खड़े होकर, अपने खाते के मोबाइल नंबर से, हमें WhatsApp पर अपनी लोकेशन भेजें: {chat}\n\nहम लोकेशन जाँचते हैं, और फिर आपकी वर्कशॉप ग्राहकों को दिखाते हैं।',
      button: 'वेबसाइट पर जोड़ें',
    },
  }),
  workshop_place_declined: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.partner,
    text: ['name', 'workshop', 'reason', 'chat'],
    params: ['name', 'workshop', 'reason', 'chat'],
    button: workshopListing,
    sample: {
      name: 'Raju Sahu',
      workshop: 'Sahu Auto Works',
      reason: 'The pin lies on the main road, not at the workshop.',
      chat: 'https://wa.me/910000000000',
    },
    en: {
      subject: 'We could not use the location of your workshop',
      heading: 'Please send the location again',
      body: 'Hello {name},\n\nWe looked at the location you sent for {workshop} and could not use it.\n\n{reason}\n\nStand at your workshop and send it again, on the website with the button below, or on WhatsApp: {chat}\n\nCustomers can see your workshop once the location is right.',
      button: 'Send it again',
    },
    hi: {
      subject: 'हम आपकी वर्कशॉप की लोकेशन इस्तेमाल नहीं कर पाए',
      heading: 'कृपया लोकेशन फिर से भेजें',
      body: 'नमस्ते {name},\n\nहमने {workshop} के लिए भेजी गई लोकेशन देखी, और उसे इस्तेमाल नहीं कर पाए।\n\n{reason}\n\nवर्कशॉप पर खड़े होकर उसे फिर से भेजें, नीचे के बटन से वेबसाइट पर, या WhatsApp पर: {chat}\n\nलोकेशन सही होने पर ग्राहक आपकी वर्कशॉप देख सकेंगे।',
      button: 'फिर से भेजें',
    },
  }),
  workshop_listed: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.partner,
    text: ['name', 'workshop'],
    params: ['name', 'workshop'],
    button: workshopHome,
    sample: { name: 'Raju Sahu', workshop: 'Sahu Auto Works' },
    en: {
      subject: 'Customers can see your workshop now',
      heading: 'Your workshop is on MechDost',
      body: 'Hello {name},\n\nWe checked the location of {workshop}, and customers near you can find and book it now.\n\nNew requests appear in your workshop portal. Answer them with a time and the expected cost.',
      button: 'Open your workshop portal',
    },
    hi: {
      subject: 'ग्राहक अब आपकी वर्कशॉप देख सकते हैं',
      heading: 'आपकी वर्कशॉप MechDost पर है',
      body: 'नमस्ते {name},\n\nहमने {workshop} की लोकेशन जाँच ली है। आपके पास के ग्राहक अब उसे खोज और बुक कर सकते हैं।\n\nनई रिक्वेस्ट आपके वर्कशॉप पोर्टल में दिखती हैं। समय और अनुमानित ख़र्च के साथ उनका जवाब दें।',
      button: 'वर्कशॉप पोर्टल खोलें',
    },
  }),
  // ----- Account emails (decision 2026-11-24): sent by us, not by Firebase, so the link is on mechdost.com -----
  /** Verify the address (sign-up, "send again"): the button opens `/auth/action` with the one-time code (`token`). */
  auth_verify_email: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.customer,
    text: [],
    params: ['mode', 'token', 'lang'],
    button: (p) => emailActionPath({ mode: p.mode, oobCode: p.token, lang: p.lang }),
    sample: { mode: 'verifyEmail', token: 'preview-only-code', lang: 'en' },
    en: {
      subject: 'Confirm your email for MechDost',
      heading: 'Confirm your email address',
      body: 'Welcome to MechDost. Tap the button below to confirm this email address. It takes a few seconds.\n\nThe link works once. If you did not create a MechDost account, you can ignore this email.',
      button: 'Confirm email',
    },
    hi: {
      subject: 'MechDost के लिए अपना ईमेल कन्फ़र्म करें',
      heading: 'अपना ईमेल पता कन्फ़र्म करें',
      body: 'MechDost में आपका स्वागत है। इस ईमेल पते को कन्फ़र्म करने के लिए नीचे का बटन दबाएं। इसमें कुछ ही सेकंड लगते हैं।\n\nयह लिंक सिर्फ़ एक बार काम करता है। अगर आपने MechDost पर खाता नहीं बनाया है, तो इस ईमेल को अनदेखा करें।',
      button: 'ईमेल कन्फ़र्म करें',
    },
  }),
  /** Reset the password: the button opens `/auth/action`, where the person types the new one. */
  auth_password_reset: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.customer,
    text: [],
    params: ['mode', 'token', 'lang'],
    button: (p) => emailActionPath({ mode: p.mode, oobCode: p.token, lang: p.lang }),
    sample: { mode: 'resetPassword', token: 'preview-only-code', lang: 'en' },
    en: {
      subject: 'Reset your MechDost password',
      heading: 'Reset your password',
      body: 'We got a request to reset the password of your MechDost account. Tap the button below to choose a new one.\n\nThe link works once and expires in 1 hour. If you did not ask for this, ignore this email: your password stays as it is.',
      button: 'Choose a new password',
    },
    hi: {
      subject: 'अपना MechDost पासवर्ड रीसेट करें',
      heading: 'अपना पासवर्ड रीसेट करें',
      body: 'आपके MechDost खाते का पासवर्ड रीसेट करने का अनुरोध मिला है। नया पासवर्ड चुनने के लिए नीचे का बटन दबाएं।\n\nयह लिंक सिर्फ़ एक बार काम करता है और 1 घंटे में खत्म हो जाता है। अगर आपने यह अनुरोध नहीं किया, तो इस ईमेल को अनदेखा करें: आपका पासवर्ड वैसा ही रहेगा।',
      button: 'नया पासवर्ड चुनें',
    },
  }),
  /**
   * Security notice after a password change or reset (decision 2026-11-24): carries no code and no secret. The button
   * opens the sign-in page (where "Forgot password?" starts a reset); support is named in the text.
   */
  auth_password_changed: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.customer,
    text: [],
    params: [],
    button: () => '/login',
    sample: {},
    en: {
      subject: 'Your MechDost password was changed',
      heading: 'Your password was changed',
      body: 'The password of your MechDost account was just changed. If it was you, there is nothing more to do.\n\nIf it was not you, reset your password now with the button below, then contact support on 7978776551 or at support@mechdost.com so we can secure your account.',
      button: 'Reset my password',
    },
    hi: {
      subject: 'आपका MechDost पासवर्ड बदल दिया गया है',
      heading: 'आपका पासवर्ड बदल दिया गया है',
      body: 'आपके MechDost खाते का पासवर्ड अभी बदला गया है। अगर यह आपने किया है, तो कुछ और करने की ज़रूरत नहीं है।\n\nअगर यह आपने नहीं किया, तो नीचे के बटन से अभी अपना पासवर्ड रीसेट करें, और फिर 7978776551 पर या support@mechdost.com पर सहायता से संपर्क करें ताकि हम आपका खाता सुरक्षित कर सकें।',
      button: 'मेरा पासवर्ड रीसेट करें',
    },
  }),
  partner_warning_issued: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.partner,
    text: ['name', 'reason', 'count', 'windowDays'],
    params: ['name', 'reason', 'count', 'windowDays'],
    button: partnerHome,
    sample: {
      name: 'Asha Verma',
      reason: 'several order requests were not answered in time',
      count: '2',
      windowDays: '30',
    },
    en: {
      subject: 'A note from MechDost about your shop',
      heading: 'A note from MechDost',
      body: 'Hello {name},\n\nWe are writing to let you know that {reason}. This is a note, not a penalty, and it is on your record so that you can see it too.\n\nYou have {count} note(s) in the last {windowDays} days. Many of these can be avoided with small changes, and we are happy to help. If you think this note is a mistake, reply to this email or call support.',
      button: 'See your notes',
    },
    hi: {
      subject: 'आपकी दुकान के बारे में MechDost का एक नोट',
      heading: 'MechDost की तरफ़ से एक नोट',
      body: 'नमस्ते {name},\n\nहम आपको बताना चाहते हैं कि {reason}। यह एक नोट है, कोई जुर्माना नहीं, और यह आपके रिकॉर्ड में है ताकि आप भी इसे देख सकें।\n\nपिछले {windowDays} दिनों में आपके {count} नोट हैं। इनमें से कई छोटे बदलावों से टल सकते हैं, और हम मदद करने को तैयार हैं। अगर आपको लगता है कि यह नोट गलती से आया है, तो इस ईमेल का जवाब दें या सहायता को कॉल करें।',
      button: 'अपने नोट देखें',
    },
  }),
  /**
   * Usage and free limits (founder 2026-11-26): a metric reached the warning or the critical threshold. Once per
   * metric, level and month; to the configured addresses or the super admins. Numbers come formatted.
   */
  usage_limit_alert: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.staff,
    text: ['metric', 'percent', 'value', 'limit'],
    params: ['metric', 'percent', 'value', 'limit'],
    button: () => '/admin/usage',
    sample: { metric: 'Cloudflare R2 storage', percent: '72', value: '7.2 GB', limit: '10 GB' },
    en: {
      subject: 'MechDost usage: {metric} at {percent}%',
      heading: 'A free limit is filling up',
      body: '{metric} has reached {percent}% of its limit ({value} of {limit}).\n\nOpen Usage & limits to see the trend, raise the limit if the plan changed, or free some space. This email comes once a month for each level.',
      button: 'Open Usage & limits',
    },
    hi: {
      subject: 'MechDost उपयोग: {metric} {percent}% पर',
      heading: 'एक मुफ़्त सीमा भरने वाली है',
      body: '{metric} अपनी सीमा के {percent}% तक पहुँच गया है ({limit} में से {value})।\n\nरुझान देखने, प्लान बदला हो तो सीमा बढ़ाने, या जगह खाली करने के लिए "उपयोग और सीमाएँ" खोलें। हर स्तर के लिए यह ईमेल महीने में एक बार आता है।',
      button: 'उपयोग और सीमाएँ खोलें',
    },
  }),
  /**
   * Status report (founder 2026-12-13): numbers only, every few hours between 08:00 and 22:00 IST on WhatsApp and a daily
   * summary at 22:00 by email. Sent directly by the ops sender (never the outbox) to OPS_ALERT_EMAIL_TO.
   */
  ops_status_report: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.staff,
    text: [
      'when',
      'site',
      'visitorsLast',
      'signupsLast',
      'ordersLast',
      'roadsideLast',
      'visitorsToday',
      'signupsToday',
      'ordersToday',
    ],
    params: [
      'when',
      'site',
      'visitorsLast',
      'signupsLast',
      'ordersLast',
      'roadsideLast',
      'visitorsToday',
      'signupsToday',
      'ordersToday',
    ],
    button: () => '/admin/analytics',
    sample: {
      when: '22:00',
      site: 'all checks OK',
      visitorsLast: '120',
      signupsLast: '4',
      ordersLast: '3',
      roadsideLast: '1',
      visitorsToday: '860',
      signupsToday: '21',
      ordersToday: '17',
    },
    en: {
      subject: 'MechDost status {when}: website {site}',
      heading: 'Status {when}: website {site}',
      body: 'Last period: {visitorsLast} visitors, {signupsLast} new sign-ups, {ordersLast} orders, {roadsideLast} roadside requests.\n\nToday so far: {visitorsToday} visitors, {signupsToday} sign-ups, {ordersToday} orders.\n\nNumbers only, no personal data.',
      button: 'Open analytics',
    },
    hi: {
      subject: 'MechDost स्टेटस {when}: वेबसाइट {site}',
      heading: 'स्टेटस {when}: वेबसाइट {site}',
      body: 'पिछली अवधि: {visitorsLast} विज़िटर, {signupsLast} नए साइन-अप, {ordersLast} ऑर्डर, {roadsideLast} रोडसाइड रिक्वेस्ट।\n\nआज अब तक: {visitorsToday} विज़िटर, {signupsToday} साइन-अप, {ordersToday} ऑर्डर।\n\nसिर्फ़ संख्याएँ, कोई निजी जानकारी नहीं।',
      button: 'एनालिटिक्स खोलें',
    },
  }),
  /**
   * System health (founder 2026-12-02): something that could stop the website, the API or messages, or a free limit at
   * its threshold; also "resolved" when an incident ends. Sent directly by the ops alert sender (not the outbox, which it
   * watches) to OPS_ALERT_EMAIL_TO and the Usage & limits addresses (else the super admins). Words come from `ops-copy`.
   */
  ops_system_alert: def({
    purpose: 'system',
    category: 'transactional',
    audience: T.staff,
    text: ['level', 'what', 'value', 'action'],
    params: ['level', 'what', 'value', 'action'],
    button: () => '/admin/usage',
    sample: {
      level: 'Critical',
      what: 'Resend emails this month',
      value: '92%',
      action: 'Upgrade Resend or pause bulk emails',
    },
    en: {
      subject: 'MechDost {level}: {what}',
      heading: '{level}: {what}',
      body: '{what}. Reading: {value}.\n\nSuggested next step: {action}.\n\nSystem health in the admin console shows every check, its thresholds and the alert history. This message comes once per level; an incident sends another message when it is resolved.',
      button: 'Open System health',
    },
    hi: {
      subject: 'MechDost सिस्टम अलर्ट, {level}: {what}',
      heading: '{level}: {what}',
      body: '{what}। अभी की रीडिंग: {value}।\n\nसुझाया गया अगला कदम: {action}।\n\nएडमिन कंसोल में सिस्टम हेल्थ हर जाँच, उसकी सीमाएँ और अलर्ट का इतिहास दिखाता है। यह संदेश हर स्तर पर एक बार आता है; कोई समस्या ठीक होने पर एक और संदेश आता है।',
      button: 'सिस्टम हेल्थ खोलें',
    },
  }),
  // ----- Cash on delivery (founder ruling 2026-11-26, spec 03) -----------------------------------------------
  cod_approved: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: [],
    params: ['reason'],
    button: () => '/account/payments',
    sample: { reason: '' },
    en: {
      subject: 'Cash on delivery is now available to you',
      heading: 'You can pay cash on delivery',
      body: 'Our team approved your request. At checkout you can now choose cash on delivery, within the order limits shown there.',
      button: 'See your payment options',
    },
    hi: {
      subject: 'अब आप कैश ऑन डिलीवरी चुन सकते हैं',
      heading: 'आप डिलीवरी पर नकद दे सकते हैं',
      body: 'हमारी टीम ने आपका अनुरोध मंज़ूर कर दिया है। अब चेकआउट पर आप कैश ऑन डिलीवरी चुन सकते हैं, वहाँ दिखाई गई ऑर्डर सीमा के भीतर।',
      button: 'अपने भुगतान विकल्प देखें',
    },
  }),
  cod_rejected: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['reason'],
    params: ['reason'],
    button: () => '/account/payments',
    sample: { reason: 'we need a few delivered orders first' },
    en: {
      subject: 'About your cash on delivery request',
      heading: 'We could not approve cash on delivery yet',
      body: 'We could not approve your request for cash on delivery: {reason}.\n\nYou can still pay online by UPI, card or net banking. You can ask again later from your account.',
      button: 'See your payment options',
    },
    hi: {
      subject: 'आपके कैश ऑन डिलीवरी अनुरोध के बारे में',
      heading: 'अभी कैश ऑन डिलीवरी मंज़ूर नहीं हो पाया',
      body: 'हम आपका कैश ऑन डिलीवरी का अनुरोध मंज़ूर नहीं कर पाए: {reason}।\n\nआप अब भी UPI, कार्ड या नेट बैंकिंग से ऑनलाइन भुगतान कर सकते हैं। बाद में अपने खाते से फिर अनुरोध कर सकते हैं।',
      button: 'अपने भुगतान विकल्प देखें',
    },
  }),
  cod_revoked: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['reason'],
    params: ['reason'],
    button: () => '/account/payments',
    sample: { reason: 'a cash parcel was not accepted at the door' },
    en: {
      subject: 'Cash on delivery is no longer available to you',
      heading: 'Cash on delivery has been turned off',
      body: 'Cash on delivery is no longer available on your account: {reason}.\n\nOrders you already placed are not affected. You can keep ordering and pay online by UPI, card or net banking.',
      button: 'See your payment options',
    },
    hi: {
      subject: 'अब आपके लिए कैश ऑन डिलीवरी उपलब्ध नहीं है',
      heading: 'कैश ऑन डिलीवरी बंद कर दिया गया है',
      body: 'आपके खाते पर अब कैश ऑन डिलीवरी उपलब्ध नहीं है: {reason}।\n\nजो ऑर्डर आप दे चुके हैं, उन पर इसका असर नहीं है। आप ऑर्डर करते रहें और UPI, कार्ड या नेट बैंकिंग से ऑनलाइन भुगतान करें।',
      button: 'अपने भुगतान विकल्प देखें',
    },
  }),
  // ----- Delivery agents (spec 24) --------------------------------------------------------------------------
  delivery_agent_invite: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.partner,
    text: ['name', 'hours'],
    params: ['name', 'hours', 'token'],
    button: (p) => `/partners/delivery-invite/${enc(p.token ?? '')}`,
    sample: { name: 'Ravi Sahu', hours: '72', token: 'preview-only' },
    en: {
      subject: 'Your invitation to deliver with MechDost',
      heading: 'You are invited to be a MechDost delivery agent',
      body: 'Hello {name},\n\nMechDost has invited you to join as a delivery agent. Open the link below and sign in with the mobile number this invite was sent to, then upload your PAN, driving licence and vehicle RC.\n\nThe link works once and only for your number. It stops working after {hours} hours.',
      button: 'Join as a delivery agent',
    },
    hi: {
      subject: 'MechDost के साथ डिलीवरी करने का न्योता',
      heading: 'आपको MechDost डिलीवरी एजेंट बनने का न्योता है',
      body: 'नमस्ते {name},\n\nMechDost ने आपको डिलीवरी एजेंट के रूप में जुड़ने के लिए बुलाया है। नीचे दिया लिंक खोलें और उसी मोबाइल नंबर से साइन इन करें जिस पर यह न्योता आया है, फिर अपना पैन, ड्राइविंग लाइसेंस और गाड़ी की आरसी अपलोड करें।\n\nयह लिंक एक बार और सिर्फ़ आपके नंबर के लिए काम करता है। {hours} घंटे बाद यह काम नहीं करेगा।',
      button: 'डिलीवरी एजेंट बनें',
    },
  }),
  delivery_agent_application: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.partner,
    // The address is typed by the applicant and unverified: fixed text, the reference and a fixed link only.
    text: ['code'],
    params: ['code'],
    button: () => '/partners/delivery-application',
    sample: { code: 'PA-RPR-2026-7K3QWX' },
    en: {
      subject: 'We received your delivery agent application',
      heading: 'Application received',
      body: 'Hello,\n\nMechDost received your application to deliver with us. Your reference is {code}. Keep it safe.\n\nWe will call you on the mobile number you gave. If you sign in with that number you can follow your application any time.',
      button: 'Track my application',
    },
    hi: {
      subject: 'हमें आपका डिलीवरी एजेंट आवेदन मिल गया है',
      heading: 'आवेदन मिल गया',
      body: 'नमस्ते,\n\nMechDost को हमारे साथ डिलीवरी करने का आपका आवेदन मिल गया है। आपका संदर्भ नंबर {code} है। इसे संभालकर रखें।\n\nहम आपके दिए मोबाइल नंबर पर फ़ोन करेंगे। उसी नंबर से साइन इन करके आप कभी भी अपना आवेदन देख सकते हैं।',
      button: 'मेरा आवेदन देखें',
    },
  }),
  delivery_offer: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.partner,
    text: ['orderCode', 'minutes'],
    params: ['orderCode', 'minutes'],
    button: () => '/partner/delivery',
    sample: { orderCode: 'MD-RPR-2026-7K3QWX', minutes: '15' },
    en: {
      subject: 'New delivery job {orderCode}',
      heading: 'A delivery job is waiting for you',
      body: 'Order {orderCode} is offered to you. Open your delivery portal and accept or decline within {minutes} minutes.',
      button: 'Open the delivery portal',
    },
    hi: {
      subject: 'नया डिलीवरी काम {orderCode}',
      heading: 'एक डिलीवरी काम आपका इंतज़ार कर रहा है',
      body: 'ऑर्डर {orderCode} आपको दिया गया है। अपना डिलीवरी पोर्टल खोलें और {minutes} मिनट में स्वीकार या मना करें।',
      button: 'डिलीवरी पोर्टल खोलें',
    },
  }),
  /** A delivery job offered to or accepted by the agent was taken back (order cancelled, staff withdrew it; spec 24 § 10). */
  delivery_job_withdrawn: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.partner,
    text: ['orderCode'],
    params: ['orderCode'],
    button: () => '/partner/delivery',
    sample: { orderCode: 'MD-RPR-2026-7K3QWX-1' },
    en: {
      subject: 'Delivery job {orderCode} is off',
      heading: 'This delivery job is off',
      body: 'MechDost took back the delivery job for order {orderCode}.\n\nDo not go to the shop to pick it up. You do not need to do anything else.',
      button: 'Open the delivery portal',
    },
    hi: {
      subject: 'डिलीवरी काम {orderCode} रद्द हो गया',
      heading: 'यह डिलीवरी काम रद्द हो गया है',
      body: 'MechDost ने ऑर्डर {orderCode} का डिलीवरी काम वापस ले लिया है।\n\nइसे लेने के लिए दुकान पर न जाएँ। आपको और कुछ नहीं करना है।',
      button: 'डिलीवरी पोर्टल खोलें',
    },
  }),
  // ----- Mechanic Network moderation (spec 23 § 12, SIM-F1): bell + email; reasons are shown on the standing page ----
  ustaad_content_removed: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: [],
    params: [],
    button: ustaadStanding,
    sample: {},
    en: {
      subject: 'Something you posted on the Mechanic Network was removed',
      heading: 'Your post was removed',
      body: 'Something you posted on the Mechanic Network broke the community rules, so our team removed it.\n\nOpen your standing page to see the reason. If you think this is a mistake, you can appeal from the same page.',
      button: 'See why',
    },
    hi: {
      subject: 'उस्ताद अड्डा पर आपकी डाली हुई चीज़ हटाई गई',
      heading: 'आपकी पोस्ट हटाई गई',
      body: 'आपने उस्ताद अड्डा पर जो डाला था वह समुदाय के नियमों के ख़िलाफ़ था, इसलिए हमारी टीम ने उसे हटा दिया।\n\nकारण देखने के लिए अपना स्टैंडिंग पेज खोलें। अगर आपको लगता है कि यह गलती है, तो उसी पेज से अपील कर सकते हैं।',
      button: 'कारण देखें',
    },
  }),
  ustaad_strike: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: [],
    params: [],
    button: ustaadStanding,
    sample: {},
    en: {
      subject: 'A strike on your Mechanic Network account',
      heading: 'Your account got a strike',
      body: 'Our team gave your Mechanic Network account a strike for breaking the community rules. More strikes can limit or close your account.\n\nOpen your standing page to see the reason and, if you disagree, appeal.',
      button: 'See why',
    },
    hi: {
      subject: 'उस्ताद अड्डा: आपके खाते पर चेतावनी',
      heading: 'आपके खाते को चेतावनी मिली',
      body: 'समुदाय के नियम तोड़ने पर हमारी टीम ने उस्ताद अड्डा पर आपके खाते को चेतावनी दी है। और चेतावनियाँ मिलने पर खाता सीमित या बंद हो सकता है।\n\nकारण देखने के लिए अपना स्टैंडिंग पेज खोलें, और सहमत न हों तो अपील करें।',
      button: 'कारण देखें',
    },
  }),
  ustaad_banned: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: [],
    params: [],
    button: ustaadStanding,
    sample: {},
    en: {
      subject: 'Your Mechanic Network account is blocked',
      heading: 'Your account is blocked for now',
      body: 'Our team blocked your Mechanic Network account for breaking the community rules. Your MechDost account for orders and services is not affected.\n\nOpen your standing page to see the reason and the end date, and to appeal.',
      button: 'See why',
    },
    hi: {
      subject: 'उस्ताद अड्डा पर आपका खाता रोका गया है',
      heading: 'आपका खाता अभी रोका गया है',
      body: 'समुदाय के नियम तोड़ने पर हमारी टीम ने उस्ताद अड्डा पर आपका खाता रोक दिया है। ऑर्डर और सर्विस वाला आपका MechDost खाता पहले जैसा चलता रहेगा।\n\nकारण, ख़त्म होने की तारीख़ देखने और अपील करने के लिए अपना स्टैंडिंग पेज खोलें।',
      button: 'कारण देखें',
    },
  }),
  /** SIM-F2: the appeal receipt opens the standing page (every account kind can), not /account/support. */
  ustaad_appeal_received: def({
    purpose: 'support',
    category: 'transactional',
    audience: T.customer,
    text: ['ticketCode'],
    params: ['ticketCode'],
    button: ustaadStanding,
    sample: { ticketCode: 'REQ-RPR-2026-5H8W1V' },
    en: {
      subject: 'We got your appeal {ticketCode}',
      heading: 'We have your appeal',
      body: 'Your appeal {ticketCode} on an Mechanic Network decision is with our team. A different person from the one who decided will check it again, usually within a few working days.\n\nYou can follow it on your standing page.',
      button: 'Open your appeal',
    },
    hi: {
      subject: 'आपकी अपील {ticketCode} मिल गई',
      heading: 'हमें आपकी अपील मिल गई है',
      body: 'उस्ताद अड्डा के फ़ैसले पर आपकी अपील {ticketCode} हमारी टीम के पास है। फ़ैसला लेने वाले से अलग कोई व्यक्ति इसे फिर से जाँचेगा, आमतौर पर कुछ कार्य-दिवसों में।\n\nआप इसे अपने स्टैंडिंग पेज पर देख सकते हैं।',
      button: 'अपील खोलें',
    },
  }),
  ustaad_appeal_upheld: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['reportCode'],
    params: ['reportCode'],
    button: ustaadStanding,
    sample: { reportCode: 'UR-RPR-2026-G3ZBUV' },
    en: {
      subject: 'Your appeal on {reportCode} was decided',
      heading: 'The decision stays',
      body: 'A different person on our team checked your appeal on {reportCode} again. The decision stays.\n\nOpen your standing page to see the reason.',
      button: 'See the decision',
    },
    hi: {
      subject: '{reportCode} पर आपकी अपील का फ़ैसला हो गया',
      heading: 'फ़ैसला वही रहेगा',
      body: 'हमारी टीम के एक दूसरे व्यक्ति ने {reportCode} पर आपकी अपील फिर से जाँची। फ़ैसला वही रहेगा।\n\nकारण देखने के लिए अपना स्टैंडिंग पेज खोलें।',
      button: 'फ़ैसला देखें',
    },
  }),
  ustaad_appeal_overturned: def({
    purpose: 'updates',
    category: 'transactional',
    audience: T.customer,
    text: ['reportCode'],
    params: ['reportCode'],
    button: ustaadStanding,
    sample: { reportCode: 'UR-RPR-2026-G3ZBUV' },
    en: {
      subject: 'Your appeal on {reportCode} was accepted',
      heading: 'We took the decision back',
      body: 'A different person on our team checked your appeal on {reportCode} again and took the decision back. What was removed is back.',
      button: 'Open your standing',
    },
    hi: {
      subject: '{reportCode} पर आपकी अपील मान ली गई',
      heading: 'हमने फ़ैसला वापस ले लिया',
      body: 'हमारी टीम के एक दूसरे व्यक्ति ने {reportCode} पर आपकी अपील फिर से जाँची और फ़ैसला वापस ले लिया। जो हटाया गया था वह वापस आ गया है।',
      button: 'अपना स्टैंडिंग खोलें',
    },
  }),
} as const satisfies Record<string, EmailTemplateDef>;
