import { describe, expect, it } from 'vitest';
import type { AssistantCard } from '@mechdost/shared/assistant';
import { buildWhatsAppReply, formatWhatsAppPick, productListRows } from '../src/assistant/whatsapp-format';
import { createWhatsAppTextSender, type WhatsAppListMessage } from '../src/notify/whatsapp';

/**
 * Founder 2026-12-07: products the assistant found come as a WhatsApp list message ("View products", up to 10 rows);
 * a tapped row comes back as `list_reply` and is answered with that product and a link button. No Meta call here.
 */
const O = 'https://mechdost.com';
const card = (slug: string, title: string, subtitle: string | null = '₹4,999'): AssistantCard => ({
  kind: 'product',
  title,
  subtitle,
  href: `/shop/${slug}`,
});
const answer = (cards: AssistantCard[], reply = 'Here are batteries for the Swift.') => ({
  reply,
  links: [],
  cards,
  faqLink: null,
});

describe('WhatsApp product list rows', () => {
  it('one row per product card: our "p:<slug>" id, title ≤ 24, description ≤ 72', () => {
    const rows = productListRows([
      card('exide-mileage-mlm42', 'Exide Mileage MLM42'),
      card('amaron-pro-din-74-long-name', 'Amaron Pro DIN 74 Long Life Battery 12V 74Ah', '₹9,450'),
    ]);
    expect(rows).toEqual([
      { id: 'p:exide-mileage-mlm42', title: 'Exide Mileage MLM42', description: '₹4,999' },
      {
        id: 'p:amaron-pro-din-74-long-name',
        title: 'Amaron Pro DIN 74 Long…',
        description: 'Amaron Pro DIN 74 Long Life Battery 12V 74Ah · ₹9,450',
      },
    ]);
    for (const r of rows) {
      expect(Array.from(r.title).length).toBeLessThanOrEqual(24);
      expect(Array.from(r.description).length).toBeLessThanOrEqual(72);
      expect(r.id.length).toBeLessThanOrEqual(200);
    }
  });

  it('Hindi cards (/hi/shop/…) keep the same id; workshop cards and foreign paths are not rows', () => {
    const rows = productListRows([
      { kind: 'product', title: 'Exide बैटरी', subtitle: null, href: '/hi/shop/exide-mlm42' },
      { kind: 'workshop', title: 'Garage', subtitle: null, href: '/workshops/garage' },
      { kind: 'product', title: 'Evil', subtitle: null, href: '//evil.example/shop/x' },
      { kind: 'product', title: 'Bad', subtitle: null, href: '/shop/../admin' },
    ]);
    expect(rows).toEqual([{ id: 'p:exide-mlm42', title: 'Exide बैटरी', description: '' }]);
  });

  it('partner text in rows is neutralised (no tappable addresses), at most 10 rows', () => {
    const many = Array.from({ length: 14 }, (_, i) => card(`p-${String(i)}`, `Battery ${String(i)}`));
    expect(productListRows(many)).toHaveLength(10);
    const [row] = productListRows([card('x', 'Buy at cheap-parts.xyz now', 'mail deals@evil.example')]);
    expect(row?.title).not.toMatch(/\.[a-z]/u);
    expect(row?.description).not.toMatch(/[.@][a-z]/u);
    expect(row?.description).not.toContain('evil.example');
  });
});

describe('WhatsApp reply with products', () => {
  it('two or more product cards → a list message; the body leaves the card lines to the list', () => {
    const out = buildWhatsAppReply(answer([card('exide-a', 'Exide A'), card('exide-b', 'Exide B')]), 'en', O);
    expect(out.kind).toBe('list');
    expect(out.preview).toBe(false);
    expect(out.body).toBe('Here are batteries for the Swift.');
    const list = out.extra as WhatsAppListMessage;
    expect(list.button).toBe('View products');
    expect(list.section).toBe('Matching products');
    expect(list.rows.map((r) => r.id)).toEqual(['p:exide-a', 'p:exide-b']);
  });

  it('list labels follow the style (Hindi, Hinglish) and fit WhatsApp limits', () => {
    for (const style of ['en', 'hi', 'hinglish'] as const) {
      const out = buildWhatsAppReply(answer([card('a', 'A'), card('b', 'B')]), style, O);
      const list = out.extra as WhatsAppListMessage;
      expect(Array.from(list.button).length).toBeLessThanOrEqual(20);
      expect(Array.from(list.section).length).toBeLessThanOrEqual(24);
    }
    const hi = buildWhatsAppReply(answer([card('a', 'A'), card('b', 'B')]), 'hi', O)
      .extra as WhatsAppListMessage;
    expect(hi.button).toMatch(/[ऀ-ॿ]/u);
  });

  it('a body over 1,024 characters falls back to plain text with the products as lines (first one previewed)', () => {
    const out = buildWhatsAppReply(answer([card('a', 'A'), card('b', 'B')], 'x '.repeat(600)), 'en', O);
    expect(out.kind).toBe('text');
    expect(out.extra).toBeUndefined();
    expect(out.preview).toBe(true);
    expect(out.body).toContain(`${O}/shop/a`);
    expect(out.body).toContain(`${O}/shop/b`);
  });

  it('one product card → a "View product" button to its page; no preview, no address in the text (founder 2026-12-08)', () => {
    const out = buildWhatsAppReply(answer([card('exide-a', 'Exide A')]), 'en', O);
    expect(out.kind).toBe('text');
    expect(out.preview).toBe(false);
    expect(out.extra).toEqual({ label: 'View product', url: `${O}/shop/exide-a` });
    expect(out.body).not.toMatch(/https?:\/\//u);
    expect(out.body).toContain('Exide A (₹4,999)');
  });

  it.each([
    ['hi', 'प्रोडक्ट खोलें', '/hi/shop/exide-a'],
    ['hinglish', 'Product dekhein', '/shop/exide-a'],
  ] as const)('one product in style %s → the button label from the locale files', (style, label, path) => {
    const out = buildWhatsAppReply(
      { reply: 'x', links: [], cards: [{ ...card('exide-a', 'Exide A'), href: path }], faqLink: null },
      style,
      O,
    );
    expect(out.extra).toEqual({ label, url: `${O}${path}` });
  });

  it('one product: a model-written product address never reaches the text', () => {
    const out = buildWhatsAppReply(
      answer([card('exide-a', 'Exide A')], 'Exide A fits. See https://mechdost.com/shop/exide-a'),
      'en',
      O,
    );
    expect(out.body).not.toMatch(/mechdost\.com|https?:/u);
  });

  it('no products and a category page link → that category as the button ("See all lubricants")', () => {
    const out = buildWhatsAppReply(
      {
        reply: "I couldn't find HP lubricants in stock right now.",
        links: [
          {
            id: 'category_lubricants',
            href: '/shop?category=lubricants',
            label: 'Lubricants',
            start: null,
            open: true,
            action: 'See all lubricants',
          },
        ],
        cards: [],
        faqLink: null,
      },
      'en',
      O,
    );
    expect(out.extra).toEqual({ label: 'See all lubricants', url: `${O}/shop?category=lubricants` });
    expect(out.body).not.toMatch(/https?:/u);
  });

  it('a page-only answer → the page link button, no preview', () => {
    const out = buildWhatsAppReply(
      {
        reply: 'Use Find workshops to book.',
        links: [
          {
            id: 'workshops',
            href: '/workshops',
            label: 'Find workshops',
            start: 4,
            open: false,
            action: null,
          },
        ],
        cards: [],
        faqLink: null,
      },
      'en',
      O,
    );
    expect(out.preview).toBe(false);
    expect(out.extra).toEqual({ label: 'Find workshops', url: `${O}/workshops` });
  });
});

describe('WhatsApp product pick reply', () => {
  const detail = {
    slug: 'exide-mileage-mlm42',
    name: 'Mileage MLM42',
    brand: 'Exide',
    priceRupees: 4999,
    madeFor: 'Maruti Swift, Hyundai i20',
    locale: 'en' as const,
  };

  it('name, price and "Made for", with a link button to the product page', () => {
    const out = formatWhatsAppPick(detail, 'en', O);
    expect(out.body).toBe('*Exide Mileage MLM42*\nPrice: ₹4,999\nMade for Maruti Swift, Hyundai i20');
    expect(out.button).toEqual({ label: 'View product', url: `${O}/shop/exide-mileage-mlm42` });
  });

  it('no price line when it cannot be bought now; Hindi page and words for Hindi', () => {
    const out = formatWhatsAppPick({ ...detail, priceRupees: null, madeFor: null, locale: 'hi' }, 'hi', O);
    expect(out.body).toBe('*Exide Mileage MLM42*');
    expect(out.button.url).toBe(`${O}/hi/shop/exide-mileage-mlm42`);
    expect(out.button.label).toMatch(/[ऀ-ॿ]/u);
    expect(formatWhatsAppPick({ ...detail, locale: 'hi' }, 'hi', O).body).toContain('के लिए');
  });

  it('catalogue text is neutralised', () => {
    const out = formatWhatsAppPick({ ...detail, name: 'see cheap-parts.xyz', madeFor: 'a@b.co' }, 'en', O);
    expect(out.body).not.toMatch(/[.@][a-z]/u);
  });
});

describe('WhatsApp sender with a product list', () => {
  const capture = () => {
    const sent: Record<string, unknown>[] = [];
    const fetchImpl = ((_u: string, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string) as Record<string, unknown>);
      return Promise.resolve(
        new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 }),
      );
    }) as unknown as typeof fetch;
    return {
      sent,
      send: createWhatsAppTextSender(
        { phoneNumberId: '1', accessToken: 't', apiVersion: 'v23.0' },
        { fetchImpl },
      ),
    };
  };
  const list: WhatsAppListMessage = {
    button: 'View products',
    section: 'Matching products',
    rows: [
      { id: 'p:a', title: 'Exide A', description: '₹4,999' },
      { id: 'p:b', title: 'Exide B', description: '' },
    ],
  };

  it('posts an interactive list: button, one section, rows (empty descriptions left out)', async () => {
    const { sent, send } = capture();
    await send('+919876543210', 'Here you go', list);
    expect(sent[0]).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '919876543210',
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: 'Here you go' },
        action: {
          button: 'View products',
          sections: [
            {
              title: 'Matching products',
              rows: [
                { id: 'p:a', title: 'Exide A', description: '₹4,999' },
                { id: 'p:b', title: 'Exide B' },
              ],
            },
          ],
        },
      },
    });
  });

  it('enforces WhatsApp limits itself: 10 rows, title 24, description 72, id 200, button 20, section 24', async () => {
    const { sent, send } = capture();
    await send('+919876543210', 'Hi', {
      button: 'View all the products now',
      section: 'A section title far too long',
      rows: Array.from({ length: 12 }, (_, i) => ({
        id: `p:${'a'.repeat(250)}${String(i)}`,
        title: 'T'.repeat(40),
        description: 'D'.repeat(100),
      })),
    });
    const action = (
      sent[0]?.interactive as {
        action: {
          button: string;
          sections: { title: string; rows: { id: string; title: string; description: string }[] }[];
        };
      }
    ).action;
    expect(action.button.length).toBeLessThanOrEqual(20);
    expect(action.sections[0]?.title.length).toBeLessThanOrEqual(24);
    const rows = action.sections[0]?.rows ?? [];
    expect(rows).toHaveLength(10);
    for (const r of rows) {
      expect(r.id.length).toBeLessThanOrEqual(200);
      expect(r.title.length).toBeLessThanOrEqual(24);
      expect(r.description.length).toBeLessThanOrEqual(72);
    }
  });

  it('a body over 1,024 characters goes as plain text with the rows as lines', async () => {
    const { sent, send } = capture();
    await send('+919876543210', 'x'.repeat(1100), list);
    expect(sent[0]).toMatchObject({ type: 'text' });
    const text = (sent[0]?.text as { body: string }).body;
    expect(text).toContain('• Exide A (₹4,999)');
    expect(text).toContain('• Exide B');
  });
});
