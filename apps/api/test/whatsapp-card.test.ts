import { tagBotUrl } from '@mechdost/shared/utm';
import { describe, expect, it } from 'vitest';
import type { AssistantCard } from '@mechdost/shared/assistant';
import { formatPack } from '../src/assistant/pack';
import type { AssistantProductDetail } from '../src/assistant/tools';
import {
  buildWhatsAppReply,
  formatWhatsAppPick,
  productListRows,
  waPhotoUrl,
} from '../src/assistant/whatsapp-format';
import { whatsAppMessage, type WhatsAppLinkButton, type WhatsAppListMessage } from '../src/notify/whatsapp';

/**
 * Founder 2026-12-09: the reply to a tapped product was "HP HP Racer Synth 10W-30" and a button: bland. A product reply is
 * a card: the photo as the message header, name, one spec line, the price with MRP struck through and the saving,
 * delivery and payment notes, one friendly line, a "View & order" button. Money is integer paise.
 */
const O = 'https://mechdost.com';
const PHOTO = 'https://api.mechdost.com/v1/product-photos-jpeg/6b8f0e0a-0000-4000-8000-000000000001/640';
const detail: AssistantProductDetail = {
  slug: 'hp-racer-synth-10w-30',
  name: 'HP Racer Synth 10W-30',
  brand: 'HP',
  pricePaise: 38_950,
  mrpPaise: 45_000,
  pack: '1 L',
  spec: '10W-30 · fully synthetic',
  photoId: '6b8f0e0a-0000-4000-8000-000000000001',
  leadDays: 2,
  madeFor: 'Honda Activa, TVS Jupiter',
  locale: 'en',
};
const first = (button: WhatsAppLinkButton) => button;

describe('product pick card', () => {
  it('never prints the brand twice ("HP HP Racer ...")', () => {
    const out = formatWhatsAppPick(detail, 'en', O, { photoUrl: PHOTO });
    expect(out.body).toContain('*HP Racer Synth 10W-30*');
    expect(out.body).not.toMatch(/HP HP/u);
    expect(formatWhatsAppPick({ ...detail, name: 'Racer Synth 10W-30' }, 'en', O).body).toContain(
      '*HP Racer Synth 10W-30*',
    );
  });

  it('photo header, spec line, price with MRP struck and the saving (paise maths), delivery, payment', () => {
    const out = formatWhatsAppPick(detail, 'en', O, { photoUrl: PHOTO });
    expect(out.button.header).toEqual({ image: PHOTO });
    expect(out.body).toBe(
      [
        'Good choice ✅ Here is the one you picked.',
        '',
        '*HP Racer Synth 10W-30*',
        '10W-30 · fully synthetic · 1 L',
        'Price: ₹389.50  ~MRP ₹450~',
        'You save ₹60.50 (13%)',
        '🚚 Delivery in about 2 days',
        'Pay online, or cash on delivery on eligible orders.',
        'Made for Honda Activa, TVS Jupiter',
      ].join('\n'),
    );
    expect(out.button).toMatchObject({
      label: 'View & order',
      url: tagBotUrl(`${O}/shop/hp-racer-synth-10w-30`, 'product'),
    });
  });

  it('whole-rupee prices have no decimals; no MRP or MRP not above the price → no strike, no saving', () => {
    const whole = formatWhatsAppPick({ ...detail, pricePaise: 40_000, mrpPaise: 50_000 }, 'en', O).body;
    expect(whole).toContain('Price: ₹400  ~MRP ₹500~');
    expect(whole).toContain('You save ₹100 (20%)');
    for (const mrpPaise of [null, 40_000, 39_000]) {
      const body = formatWhatsAppPick({ ...detail, pricePaise: 40_000, mrpPaise }, 'en', O).body;
      expect(body).toContain('Price: ₹400');
      expect(body).not.toMatch(/MRP|save/u);
    }
  });

  it('a saving under 1% is not advertised', () => {
    const body = formatWhatsAppPick({ ...detail, pricePaise: 29_999, mrpPaise: 30_000 }, 'en', O).body;
    expect(body).toContain('Price: ₹299.99');
    expect(body).toContain('~MRP ₹300~');
    expect(body).not.toMatch(/save/u);
  });

  it('no photo → the product name as a text header (≤ 60); a non-https photo address is not used either', () => {
    const none = formatWhatsAppPick(detail, 'en', O, { photoUrl: null });
    expect(none.button.header).toEqual({ text: 'HP Racer Synth 10W-30' });
    const long = formatWhatsAppPick({ ...detail, name: 'HP '.repeat(40) }, 'en', O);
    const header = first(long.button).header;
    expect(header && 'text' in header ? Array.from(header.text).length : 0).toBeLessThanOrEqual(60);
    expect(formatWhatsAppPick(detail, 'en', O, { photoUrl: 'http://x.example/a.jpg' }).button.header).toEqual(
      {
        text: 'HP Racer Synth 10W-30',
      },
    );
  });

  it('cannot be bought now → says so, no price lines', () => {
    const body = formatWhatsAppPick({ ...detail, pricePaise: null, mrpPaise: 45_000 }, 'en', O).body;
    expect(body).toContain('Not available to order right now.');
    expect(body).not.toMatch(/Price:|MRP|save/u);
  });

  it('unknown delivery days → the generic delivery line; 1 day is within 24 hours', () => {
    expect(formatWhatsAppPick({ ...detail, leadDays: null }, 'en', O).body).toContain(
      '🚚 Delivered to your door; we confirm the time at checkout',
    );
    expect(formatWhatsAppPick({ ...detail, leadDays: 1 }, 'en', O).body).toContain(
      'Delivery within 24 hours\n',
    );
  });

  it.each([
    ['hi', 'देखें और ऑर्डर करें', 'आपकी बचत ₹60.50 (13%)', 'एमआरपी ₹450'],
    ['hinglish', 'Dekhein & order', 'Aapki bachat ₹60.50 (13%)', 'MRP ₹450'],
  ] as const)('%s: button, saving and MRP lines from the locale files', (style, label, save, mrp) => {
    const out = formatWhatsAppPick({ ...detail, locale: style === 'hi' ? 'hi' : 'en' }, style, O);
    expect(out.button.label).toBe(label);
    expect(out.body).toContain(save);
    expect(out.body).toContain(mrp);
    expect(out.button.url).toBe(
      tagBotUrl(`${O}${style === 'hi' ? '/hi' : ''}/shop/hp-racer-synth-10w-30`, 'product'),
    );
  });

  it('WhatsApp limits: body ≤ 1,024, button ≤ 20, header text ≤ 60, in every language', () => {
    const huge = { ...detail, madeFor: 'x '.repeat(400), spec: 'y '.repeat(300) };
    for (const style of ['en', 'hi', 'hinglish'] as const) {
      const out = formatWhatsAppPick({ ...huge, locale: style === 'hi' ? 'hi' : 'en' }, style, O, {
        intro: 'z '.repeat(900),
      });
      expect(Array.from(out.body).length).toBeLessThanOrEqual(1024);
      expect(Array.from(out.button.label).length).toBeLessThanOrEqual(20);
    }
  });

  it('a model sentence replaces the stock intro; catalogue text is neutralised', () => {
    const body = formatWhatsAppPick({ ...detail, name: 'see cheap-parts.xyz' }, 'en', O, {
      intro: 'Yes, this fits your Activa.',
    }).body;
    expect(body.startsWith('Yes, this fits your Activa.')).toBe(true);
    expect(body).not.toMatch(/[.@][a-z]/u);
  });
});

describe('the message sent to Meta', () => {
  it('cta_url with an image header carries the link; with a text header the text; limits enforced again', () => {
    const card = formatWhatsAppPick(detail, 'en', O, { photoUrl: PHOTO });
    const msg = whatsAppMessage(card.body, card.button) as {
      type: string;
      interactive: Record<string, unknown>;
    };
    expect(msg.type).toBe('interactive');
    expect(msg.interactive).toEqual({
      type: 'cta_url',
      header: { type: 'image', image: { link: PHOTO } },
      body: { text: card.body },
      action: {
        name: 'cta_url',
        parameters: {
          display_text: 'View & order',
          url: tagBotUrl(`${O}/shop/hp-racer-synth-10w-30`, 'product'),
        },
      },
    });
    const text = whatsAppMessage('b', { label: 'Open', url: O, header: { text: 'h'.repeat(90) } }) as {
      interactive: { header: { type: string; text: string } };
    };
    expect(text.interactive.header.type).toBe('text');
    expect(Array.from(text.interactive.header.text).length).toBeLessThanOrEqual(60);
    const plainButton = whatsAppMessage('b', { label: 'Open', url: O }) as {
      interactive: Record<string, unknown>;
    };
    expect(plainButton.interactive).not.toHaveProperty('header');
  });

  it('a photo address that is not https is dropped from the payload', () => {
    const msg = whatsAppMessage('b', {
      label: 'Open',
      url: O,
      header: { image: 'http://x.example/a.jpg' },
    }) as {
      interactive: Record<string, unknown>;
    };
    expect(msg.interactive).not.toHaveProperty('header');
  });
});

describe('the photo Meta fetches', () => {
  it('is our JPEG route at 640 px (Meta takes JPEG/PNG only; the stored copies are WebP)', () => {
    expect(waPhotoUrl(detail.photoId, 'https://api.mechdost.com/')).toBe(PHOTO);
  });
  it('no photo or no public API address → null (text header)', () => {
    expect(waPhotoUrl(null, 'https://api.mechdost.com')).toBeNull();
    expect(waPhotoUrl(detail.photoId, null)).toBeNull();
    expect(waPhotoUrl(detail.photoId, 'http://localhost:4000')).toBeNull();
  });
});

describe('pack text', () => {
  it.each([
    [{ qty: 1000, unit: 'ml' }, '1 L'],
    [{ qty: 3500, unit: 'ml' }, '3.5 L'],
    [{ qty: 500, unit: 'ml' }, '500 ml'],
    [{ qty: 2000, unit: 'g' }, '2 kg'],
    [{ qty: 4, unit: 'piece' }, '4 pcs'],
    [{ qty: 1, unit: 'piece' }, '1 pc'],
    [{ qty: 5, unit: 'm' }, '5 m'],
    [null, null],
  ] as const)('%j → %s', (q, text) => {
    expect(formatPack(q)).toBe(text);
  });
});

describe('list rows and list message', () => {
  const card = (slug: string, title: string, subtitle: string | null): AssistantCard => ({
    kind: 'product',
    title,
    subtitle,
    href: `/shop/${slug}`,
  });
  it('title ≤ 24 cut at a word, description "₹price · pack · grade" ≤ 72', () => {
    const rows = productListRows([
      card('hp-racer-synth-10w-30', 'HP Racer Synth 10W-30', '₹389.50 · 1 L · 10W-30'),
      card('long', 'HP Milcy Turbo Plus Gold Edition 15W-40', '₹1,200 · 3.5 L · 15W-40'),
    ]);
    expect(rows[0]).toEqual({
      id: 'p:hp-racer-synth-10w-30',
      title: 'HP Racer Synth 10W-30',
      description: '₹389.50 · 1 L · 10W-30',
    });
    expect(rows[1]?.title).toBe('HP Milcy Turbo Plus…');
    expect(rows[1]?.description).toBe('HP Milcy Turbo Plus Gold Edition 15W-40 · ₹1,200 · 3.5 L · 15W-40');
    for (const r of rows) {
      expect(Array.from(r.title).length).toBeLessThanOrEqual(24);
      expect(Array.from(r.description).length).toBeLessThanOrEqual(72);
    }
  });

  it('the section is named by the category; the body invites with count, brand and category', () => {
    const cards = [card('a', 'A', '₹1'), card('b', 'B', '₹2'), card('c', 'C', '₹3')];
    const out = buildWhatsAppReply(
      { reply: '', links: [], cards, faqLink: null, listBrand: 'hp', listCategory: 'lubricants' },
      'en',
      O,
    );
    const list = out.extra as WhatsAppListMessage;
    expect(list.section).toBe('Lubricants');
    expect(out.body).toBe(
      'Here are the 3 HP lubricants we have — tap "View products" to see prices and order.',
    );
    const hi = buildWhatsAppReply(
      { reply: '', links: [], cards, faqLink: null, listBrand: 'hp', listCategory: 'lubricants' },
      'hi',
      O,
    );
    expect((hi.extra as WhatsAppListMessage).section).toBe('लुब्रिकेंट');
    const unknown = buildWhatsAppReply({ reply: '', links: [], cards, faqLink: null }, 'en', O);
    expect((unknown.extra as WhatsAppListMessage).section).toBe('Matching products');
  });
});
