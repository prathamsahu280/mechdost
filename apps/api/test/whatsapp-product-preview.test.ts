import { tagBotUrl } from '@mechdost/shared/utm';
import { describe, expect, it } from 'vitest';
import { formatWhatsAppReply, productPreviewHref } from '../src/assistant/whatsapp-format';
import { productCardTitle } from '../src/assistant/tools';
import { WHATSAPP_CHANNEL_RULE } from '../src/assistant/user-context';
import { createWhatsAppTextSender } from '../src/notify/whatsapp';

/** Founder 2026-12-07 (WhatsApp screenshot): product answers show the product's link preview card; no "Exide Exide". */
const O = 'https://mechdost.com';

describe('product cards', () => {
  it('do not repeat the brand when the name already starts with it', () => {
    expect(productCardTitle('Exide', 'Exide Xplore XLTZ4A')).toBe('Exide Xplore XLTZ4A');
    expect(productCardTitle('Servo', '4T Xtra 20W-40')).toBe('Servo 4T Xtra 20W-40');
  });
});

describe('product link preview', () => {
  const r = {
    reply: 'Yes, see Find workshops for fitting.',
    links: [
      { id: 'workshops', href: '/workshops', label: 'Find workshops', start: 9, open: false, action: null },
    ],
    cards: [
      {
        kind: 'product' as const,
        title: 'Exide Xplore XLTZ4A',
        subtitle: '₹770',
        href: '/shop/exide-xplore-xltz4a',
      },
    ],
    faqLink: null,
  };
  it('a reply with a product card previews that product: its address is the first one in the text', () => {
    expect(productPreviewHref(r)).toBe('/shop/exide-xplore-xltz4a');
    const body = formatWhatsAppReply(r, O, undefined, { previewHref: '/shop/exide-xplore-xltz4a' });
    const first = /https:\/\/\S+/u.exec(body)?.[0];
    expect(first).toBe(tagBotUrl(`${O}/shop/exide-xplore-xltz4a`, 'product'));
  });
  it('no product card, no preview', () => {
    expect(productPreviewHref({ ...r, cards: [] })).toBeNull();
  });
  it('the sender turns the preview on when asked', async () => {
    const sent: { text?: { preview_url: boolean } }[] = [];
    const fetchImpl = ((_u: string, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string) as { text?: { preview_url: boolean } });
      return Promise.resolve(
        new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 }),
      );
    }) as unknown as typeof fetch;
    const send = createWhatsAppTextSender(
      { phoneNumberId: '1', accessToken: 't', apiVersion: 'v23.0' },
      { fetchImpl },
    );
    await send('+919876543210', `See ${O}/shop/x`, undefined, true);
    expect(sent[0]?.text?.preview_url).toBe(true);
  });
});

describe('WhatsApp channel rule', () => {
  it('never sends people on WhatsApp to the support number', () => {
    expect(WHATSAPP_CHANNEL_RULE).toMatch(/never give the MechDost phone number/iu);
  });
  it('does not hand off when no exact product match was found, and asks at most one question', () => {
    expect(WHATSAPP_CHANNEL_RULE).toMatch(/Never hand off because no exact match was found/u);
    expect(WHATSAPP_CHANNEL_RULE).toMatch(/at most one short question/u);
  });
});
