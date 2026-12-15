import { describe, expect, it } from 'vitest';
import { cardDeliveryLine, formatWhatsAppPick } from '../src/assistant/whatsapp-format';
import type { AssistantProductDetail } from '../src/assistant/tools';

const detail = (over: Partial<AssistantProductDetail> = {}): AssistantProductDetail => ({
  slug: 'exide-xplore-xltz4a',
  name: 'Exide Xplore XLTZ4A',
  brand: 'Exide',
  pricePaise: 120_000,
  mrpPaise: 140_000,
  madeFor: null,
  locale: 'en',
  deliveryKind: 'shop',
  leadDays: 2,
  ...over,
});

describe('card delivery line (founder 2026-12-15)', () => {
  it.each([
    ['en', /1-day delivery in selected Raipur PIN codes/u],
    ['hi', /चुने हुए रायपुर पिन कोड में 1 दिन/u],
    ['hinglish', /Chune hue Raipur PIN code mein 1 din/u],
  ] as const)('%s: a shop offer with no known PIN says it in words, not a flat 2 days', (style, re) => {
    const line = cardDeliveryLine(detail(), style, { oneDayAreas: true });
    expect(line).toMatch(re);
    expect(line).not.toMatch(/\b2\b|\d{6}/u);
  });

  it("with the PIN known the offer's real days are shown", () => {
    expect(
      cardDeliveryLine(detail({ leadDays: 1 }), 'en', { pincode: '492001', oneDayAreas: true }),
    ).toContain('1 day');
    expect(
      cardDeliveryLine(detail({ leadDays: 2 }), 'en', { pincode: '492010', oneDayAreas: true }),
    ).toContain('2 days');
  });

  it('a product we order in says its own range, even where 1-day delivery exists', () => {
    const p = detail({ deliveryKind: 'on_order', leadDays: null, leadDaysMin: 2, leadDaysMax: 4 });
    expect(cardDeliveryLine(p, 'en', { oneDayAreas: true })).toContain('2-4 days');
    expect(cardDeliveryLine(p, 'hi', { pincode: '492001', oneDayAreas: true })).toContain('2-4 दिन');
    expect(cardDeliveryLine(p, 'hinglish', { oneDayAreas: true })).toContain('2-4 din');
  });

  it("with no 1-day PIN codes configured the offer's own days are shown", () => {
    expect(cardDeliveryLine(detail(), 'en', { oneDayAreas: false })).toContain('2 days');
  });

  it('is the line of the whole card', () => {
    const card = formatWhatsAppPick(detail(), 'en', 'https://mechdost.com', { oneDayAreas: true });
    expect(card.body).toContain('1-day delivery in selected Raipur PIN codes');
    expect(card.body).not.toMatch(/in stock/iu);
  });
});
