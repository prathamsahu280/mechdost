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

describe('pre-search wiring', () => {
  const answer = readFileSync(new URL('../src/assistant/answer.ts', import.meta.url), 'utf8');
  it('runs the search tool before the model on WhatsApp product questions, bounded, and keeps its cards', () => {
    expect(answer).toMatch(/whatsapp && looksLikeProductQuery\(last\) \? productSearchWords\(last\)/);
    expect(answer).toMatch(/withDeadline\(2_500, 'assistant_presearch'/);
    expect(answer).toMatch(/allCards = r\.cards\.length > 0 \? r\.cards : \(pre\?\.cards \?\? \[\]\)/);
  });
  it('a cut-off answer with found products is the product list, never a hand-off (live 2026-12-07)', () => {
    expect(answer).toMatch(/pre\.cards\.length > 0 && r\.outcome !== 'refused'/);
    expect(answer).toMatch(/do not list the products yourself/);
  });
});
