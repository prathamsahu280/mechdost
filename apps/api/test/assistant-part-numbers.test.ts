import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { partNumberCandidates, personalIdTokens, stripPersonalIds } from '../src/assistant/part-numbers';
import { productQueryOf, scrubQuery, withDeliveryAnswer } from '../src/assistant/answer';

const nums = (t: string) => partNumberCandidates(t).numbers;

describe('part number candidates in a message (founder 2026-12-15, Phase 1 A1)', () => {
  it('finds all-digit part numbers such as a bearing', () => {
    expect(nums('6203')).toEqual(['6203']);
    expect(nums('bearing 6203 ka rate')).toEqual(['6203']);
    expect(nums('बेयरिंग ६२०३ चाहिए')).toEqual(['6203']);
    expect(nums('6205-2RS')).toEqual(['62052RS']);
  });

  it('finds a letter + digit code or SKU inside a sentence', () => {
    const c = partNumberCandidates('bhai EXD-123 ka rate?');
    expect(c.numbers).toEqual(['EXD123']);
    expect(c.skus).toEqual(['EXD-123']);
    expect(nums('price of MF40B20L please')).toEqual(['MF40B20L']);
    expect(nums('XLTZ4A kitne ka hai')).toEqual(['XLTZ4A']);
  });

  it('accepts a year-like or six-digit number only after a part word', () => {
    expect(nums('bearing 2007')).toEqual(['2007']);
    expect(nums('part number 608622')).toEqual(['608622']);
  });

  it.each([
    ['a PIN code', '492001'],
    ['a PIN code with its word', 'pin 492001 delivery?'],
    ['a PIN code in Hindi', 'पिन कोड 492001'],
    ['a phone number', '7978776551'],
    ['a phone number with country code', 'call +91 79787 76551'],
    ['a price with the rupee sign', '₹1500'],
    ['a price in rupees', '1500 rupees'],
    ['a price with Rs', 'Rs. 2500 tak'],
    ['a budget', 'under 2000 mein batao'],
    ['a year', 'Swift 2019'],
    ['an order code', 'MD-RPR-2026-ABC123 kahan hai'],
    ['a service code', 'SR-RPR-2026-ABC123'],
    ['a ticket code', 'REQ-RPR-2026-ABC123'],
    ['a radial tyre size', '175/65 R14'],
    ['a bike tyre size', '90/90-12 tyre'],
    ['an oil grade', '10W-30 engine oil'],
    ['an oil grade without a dash', '20W40 1L'],
    ['a battery capacity', '35Ah battery'],
    ['a voltage', '12V'],
    ['a pack size', '900ml'],
    ['a vehicle class word', '4wheeler ka tyre'],
    ['a spaced phone number', '79787 76551'],
    ['a dashed phone number', '79787-76551 call'],
    ['a phone with +91 and spaces', '+91 79787 76551'],
    ['a phone with a zero', '07978776551'],
    ['a phone split in groups of two', '97 8776 5512'],
    ['an Aadhaar-style number', '1234 5678 9012'],
    ['an Aadhaar-style number unspaced', '123456789012'],
    ['a vehicle registration', 'CG04AB1234'],
    ['a spaced vehicle registration', 'CG 04 AB 1234'],
    ['a dashed vehicle registration', 'my car CG-04-AB-1234 battery'],
    ['a BH-series registration', '22BH1234AA'],
    ['a GSTIN', '22AAAAA0000A1Z5'],
    ['a GSTIN in a sentence', 'my gst is 22AAAAA0000A1Z5 ok'],
    ['an email', 'rahul.sharma1990@gmail.com'],
    ['a UPI id', 'rahul1234@okaxis'],
    ['a UPI id with a phone', '9876543210@ybl'],
    ['a PAN', 'ABCDE1234F'],
    ['a PAN in a sentence', 'my pan is ABCDE1234F ok'],
    ['an IFSC', 'SBIN0001234'],
    ['an IFSC in a sentence', 'ifsc HDFC0004567 bhejo'],
    ['a driving licence', 'CG04 20110012345'],
    ['a dashed driving licence', 'CG-04-2011-0012345'],
    ['a phone glued to letters', 'tel9876543210'],
    ['a phone glued after letters and +91', 'call+919876543210 now'],
  ])('does not mistake %s for a part number', (_name, text) => {
    expect(partNumberCandidates(text)).toEqual({ numbers: [], skus: [] });
  });

  it('keeps a part number next to other numbers it must ignore', () => {
    expect(nums('6203 bearing, pin 492001, under 500')).toEqual(['6203']);
    expect(nums('Swift 2019 EXD-123')).toEqual(['EXD123']);
  });

  it('is bounded', () => {
    const many = Array.from({ length: 30 }, (_, i) => `AB${String(1000 + i)}`).join(' ');
    expect(partNumberCandidates(many).numbers.length).toBeLessThanOrEqual(4);
    expect(partNumberCandidates('x'.repeat(5000)).numbers).toEqual([]);
  });
});

describe('real part numbers and SKUs are never blocked by the personal-id patterns (security review 2026-12-15)', () => {
  const demo = JSON.parse(
    readFileSync(new URL('../../../packages/db/seed/raipur-demo.json', import.meta.url), 'utf8'),
  ) as unknown;
  const skus: string[] = [];
  const walk = (o: unknown): void => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object')
      for (const [k, v] of Object.entries(o)) {
        if (k.toLowerCase() === 'sku' && typeof v === 'string') skus.push(v);
        else walk(v);
      }
  };
  walk(demo);

  it('reads the seed catalogue SKUs', () => {
    expect(skus.length).toBeGreaterThan(20);
  });
  it.each(skus)('seed SKU %s is untouched', (sku) => {
    expect(stripPersonalIds(sku).trim()).toBe(sku);
  });
  it.each([
    'XLTZ4A',
    'XLTZ5',
    'MF40B20L',
    '40B20L',
    '55D23L',
    'ML38B20L',
    'DIN55',
    'NS40ZL',
    '04465-0K290',
    '6203-2RS',
    '6205ZZ',
    '90/90-17',
    'EXD-123',
    'HPL-MILCY-10W30-1L',
    'AMR-PRT-88',
    'BRG-6301-2RS',
    'PD-5000-25',
    'GP-1234',
  ])('catalogue-style code %s still passes', (code) => {
    expect(stripPersonalIds(code).trim()).toBe(code);
  });
});

describe('codes that look like a personal id are offered to the catalogue first (review 2026-12-15)', () => {
  it.each([
    ['EXIDE1234A price', 'EXIDE1234A'],
    ['TATA0GREEN1 battery', 'TATA0GREEN1'],
    ['EXD1234567890', 'EXD1234567890'],
    ['tyre 928-405-70-20', '928-405-70-20'],
  ])('"%s" gives the token %s to look up exactly', (text, token) => {
    expect(personalIdTokens(text)).toContain(token);
  });
  it('is still stripped when it is not a catalogue code', () => {
    expect(partNumberCandidates('EXIDE1234A').numbers).toEqual([]);
  });
  it('a phone number on its own is never offered, nor an e-mail, nor a UPI id', () => {
    expect(personalIdTokens('9876543210')).toEqual([]);
    expect(personalIdTokens('call +91 98765 43210')).toEqual([]);
    expect(personalIdTokens('rahul@gmail.com')).toEqual([]);
    expect(personalIdTokens('rahul1234@okaxis')).toEqual([]);
    expect(personalIdTokens('hello there')).toEqual([]);
  });
  it.each([
    '123456789012',
    '1234 5678 9012',
    '9198 7654 3210',
    'tel:+919876543210',
    'tel:9876543210',
    'wa.me/919876543210',
    'https://wa.me/919876543210?text=hi',
    'ph9876543210',
    'mob:98765-43210',
    'WhatsApp919876543210',
  ])(
    'a phone or an Aadhaar-style run "%s" is never offered, never a part number (review 2026-12-16)',
    (text) => {
      expect(personalIdTokens(text)).toEqual([]);
      expect(partNumberCandidates(text).numbers).toEqual([]);
      expect(stripPersonalIds(text)).not.toMatch(/\d{4}/u);
    },
  );
  it('at most three tokens, so a message cannot make many lookups', () => {
    expect(
      personalIdTokens('ABCDE1234F ABCDE1235F ABCDE1236F ABCDE1237F ABCDE1238F').length,
    ).toBeLessThanOrEqual(3);
  });
});

describe('the search query never carries a phone or personal number (review 2026-12-16, F3)', () => {
  it.each([
    'bearing 6203 mera no.9876543210',
    'bearing 6203 call 9876-5432-10',
    'bearing 6203 ph 98765 43210',
    'bearing 6203 +91 98765 43210',
    'bearing 6203 whatsapp 919876543210',
    'bearing 6203 mob:9876543210 please',
    'bearing 6203 my aadhaar 1234 5678 9012',
    'bearing 6203 rahul@gmail.com',
  ])('"%s"', (text) => {
    const q = productQueryOf(text, []) ?? '';
    expect(q).toMatch(/6203/u);
    expect(q).not.toMatch(/\d{4}[\s-]?\d{2,}[\s-]?\d{2,}|\d{10}|@|98765|9876/u);
  });
});

describe('personal numbers with their introducing words are never offered (review 2026-12-16)', () => {
  it.each(['no.9876543210', 'num:9876543210', '9876-5432-10', 'mob.9876543210', 'ph:98765-43210'])(
    '"%s"',
    (text) => {
      expect(personalIdTokens(text)).toEqual([]);
    },
  );
  it('words like "contact" stay when no number follows: "contact cleaner" is still searchable', () => {
    expect(scrubQuery('contact cleaner')).toBe('contact cleaner');
    expect(scrubQuery('bearing 6203 contact 9876543210')).not.toMatch(/9876|contact/u);
  });
});

describe('the delivery answer replaces only the delivery phrase, never a price (review 2026-12-16, F2)', () => {
  const answer = 'We deliver to 560001 by courier.';
  it.each([
    ['Exide 35Ah Rs 4321 delivered in 2 days.', /Rs 4321/u, /2 days/u],
    ['Exide 35Ah ₹4,321 arrives in 3 days, and it fits the Swift.', /₹4,321.*fits the Swift/u, /3 days/u],
    ['Exide 35Ah Rs 4321 aayega 2 din mein.', /Rs 4321/u, /2 din/u],
  ])('%s', (text, keeps, drops) => {
    const out = withDeliveryAnswer(text, answer, '560001');
    expect(out).toMatch(keeps);
    expect(out).not.toMatch(drops);
    expect(out).toContain(answer);
  });
  it('a delivery sentence with no price is replaced whole', () => {
    expect(
      withDeliveryAnswer('Fits the Activa. It arrives in 2 days. Anything else?', answer, '560001'),
    ).toBe(`Fits the Activa. ${answer} Anything else?`);
  });
});

describe('a cut delivery phrase leaves no dangling words next to a price (review 2026-12-16)', () => {
  const answer = 'We deliver to 560001 by courier.';
  it.each([
    'Exide 35Ah Rs 4321 with free delivery in 2 days. Yes, it fits.',
    'Exide 35Ah Rs 4321 with delivery in 2 days. Yes, it fits.',
    'Exide 35Ah Rs 4321 and free home delivery within 3 days. Yes, it fits.',
  ])('%s', (text) => {
    const out = withDeliveryAnswer(text, answer, '560001');
    expect(out).toMatch(/Rs 4321/u);
    expect(out).not.toMatch(/\b(?:with|free|and|home)\s*[.,]/iu);
    expect(out).not.toMatch(/\b(?:with|free|and)\s+We\b/iu);
    expect(out).toContain('Yes, it fits.');
    expect(out).toContain(answer);
  });
  it('a kept clause that starts in lower case is capitalised', () => {
    const out = withDeliveryAnswer(
      'delivered in 2 days; exide 35Ah costs Rs 4321 and fits.',
      answer,
      '560001',
    );
    expect(out).toMatch(/(?:^|\. )Exide 35Ah costs Rs 4321/u);
  });
});

describe('a phone next to a part number: only the phone goes (review 2026-12-16)', () => {
  it.each([
    'bearing 6203 98765 43210',
    'bearing 6203 9876543210',
    'bearing 6203 +91 98765 43210',
    '9876543210 bearing 6203',
  ])('"%s" keeps 6203', (text) => {
    expect(partNumberCandidates(text).numbers).toContain('6203');
    const q = productQueryOf(text, []) ?? '';
    expect(q).toMatch(/6203/u);
    expect(q).not.toMatch(/98765|9876|43210/u);
  });
});
