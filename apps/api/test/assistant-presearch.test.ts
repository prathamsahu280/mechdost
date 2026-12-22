import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { looksLikeProductQuery } from '../src/assistant/presearch';

/**
 * Founder 2026-12-07: product questions on WhatsApp took ~7 s (the model asked for a search, then answered). A product
 * question now runs the catalogue search first and hands the results to the model in one round.
 */
describe('product question detector', () => {
  it.each([
    'exide battery for activa',
    'Just give me a list of lubricants from servo',
    'tyres for splendor',
    'engine oil for my swift',
    'Do you have Exide z4 battery',
    'बैटरी चाहिए',
    'mrf tyre price',
  ])('"%s" is a product question', (q) => {
    expect(looksLikeProductQuery(q)).toBe(true);
  });
  it.each(['hi', 'how do I book a workshop', 'where is my order', 'what is mechanic network', 'agent'])(
    '"%s" is not',
    (q) => {
      expect(looksLikeProductQuery(q)).toBe(false);
    },
  );
});

describe('part words and part numbers (founder 2026-12-15, Phase 1 A1-A2)', () => {
  it.each([
    'bearing 6203',
    'bhai brake pad chahiye',
    'clutch plate ka rate',
    'fan belt price',
    'baring ka bhav',
    'ब्रेक पैड चाहिए',
    'बेयरिंग ६२०३',
    'क्लच प्लेट',
    'बेल्ट कितने का है',
    '6203',
    'bhai EXD-123 ka rate?',
    'MF40B20L',
  ])('"%s" runs the catalogue search first', (q) => {
    expect(looksLikeProductQuery(q)).toBe(true);
  });
  it.each([
    '492001',
    'kitne din mein aayega 492001',
    'MD-RPR-2026-ABC123 kahan hai',
    '7978776551',
    'mera order kab aayega',
    'delivery 1 din mein hogi?',
  ])('"%s" does not', (q) => {
    expect(looksLikeProductQuery(q)).toBe(false);
  });
});

describe('pre-search wiring', () => {
  const answer = readFileSync(new URL('../src/assistant/answer.ts', import.meta.url), 'utf8');
  it('runs the search tool before the model on product questions (WhatsApp and the website chat, 2026-12-16), bounded, and keeps its cards', () => {
    expect(answer).toMatch(/const initialQuery = productQueryOf\(last, input\.turns\)/);
    expect(answer).toMatch(/productSearchWords\(last\) \|\| last\.slice\(0, 120\)/);
    expect(answer).toMatch(/withDeadline\(2_500, 'assistant_presearch'/);
    expect(answer).toMatch(/r\.cards\.length > 0\s*\? r\.cards\s*: \(pre\?\.cards \?\? \[\]\)/);
  });
  it('a cut-off answer with found products is the product list, never a hand-off (live 2026-12-07)', () => {
    expect(answer).toMatch(/productCards\.length > 0 && r\.outcome !== 'refused'/);
    expect(answer).toMatch(/do not list the products yourself/);
  });
});
