/**
 * Admin → AI usage & cost and Admin → Chatbot helpers (founder 2026-12-01): ₹ display from integer paise, the share
 * of free answers, one-phrasing-per-line parsing and the editor → `FaqEntryInput` conversion with the shared schema.
 */
import { describe, expect, it } from 'vitest';
import type { AdminFaqDto, AdminSuggestionDto } from '@mechdost/shared/assistant';
import {
  AI_PERIODS,
  editorFromFaq,
  editorFromSuggestion,
  editorToEntry,
  emptyEditor,
  entryFromFaq,
  faqMatchesSearch,
  featureRows,
  firstPhrasing,
  formatCost,
  formatMicroPaise,
  freeSharePercent,
  noteToEntry,
  parseLines,
} from '../src/lib/admin-ai-view';

const faq: AdminFaqDto = {
  id: 'f1',
  key: 'delivery-time',
  kind: 'faq',
  topic: 'delivery',
  phrasings: { en: ['how long is delivery'], hi: ['डिलीवरी कितने दिन में'], hinglish: [] },
  answer: { en: 'Two to four days.', hi: 'दो से चार दिन।', hinglish: '' },
  link: { href: '/policies/delivery', label: { en: 'Delivery policy', hi: 'डिलीवरी नीति', hinglish: '' } },
  active: true,
  source: 'seed',
  sourceRef: null,
  adminEdited: false,
  version: 3,
  updatedAt: '2026-12-01T00:00:00Z',
};

const suggestion: AdminSuggestionDto = {
  id: 's1',
  clusterKey: 'k',
  status: 'pending',
  canonicalQuestion: 'do you deliver on sunday',
  variants: { en: ['sunday delivery'], hi: [], hinglish: ['sunday ko delivery hoti hai'] },
  answer: { en: 'Yes.', hi: 'हाँ।', hinglish: '' },
  answerSource: 'model_common',
  occurrences: 7,
  avgCostMicroPaise: 1_234_567,
  consistent: true,
  downVotes: 0,
  faqId: null,
  version: 1,
  createdAt: '2026-12-01T00:00:00Z',
};

describe('money display', () => {
  it('shows paise as rupees with two decimals', () => {
    expect(formatCost(0)).toBe('₹0.00');
    expect(formatCost(5)).toBe('₹0.05');
    expect(formatCost(12_345_600)).toBe('₹1,23,456.00');
  });

  it('shows micro-paise with four decimals using integers only', () => {
    expect(formatMicroPaise(0)).toBe('₹0.0000');
    expect(formatMicroPaise(1_000_000)).toBe('₹0.0100');
    expect(formatMicroPaise(1_234_567)).toBe('₹0.0123');
    expect(formatMicroPaise(100_000_000)).toBe('₹1.0000');
    expect(formatMicroPaise(99_999_999)).toBe('₹1.0000');
  });
});

describe('share of free answers', () => {
  it('is a whole percent of all answers', () => {
    expect(freeSharePercent(3, 1)).toBe(75);
    expect(freeSharePercent(1, 2)).toBe(33);
    expect(freeSharePercent(0, 5)).toBe(0);
    expect(freeSharePercent(5, 0)).toBe(100);
  });
  it('is null while there are no answers', () => {
    expect(freeSharePercent(0, 0)).toBeNull();
  });
});

describe('feature rows', () => {
  it('lists every feature in order, with null where the period had no calls', () => {
    const rows = featureRows(['assistant', 'garage_ai'], [{ feature: 'garage_ai', calls: 2 }]);
    expect(rows.map((r) => r.feature)).toEqual(['assistant', 'garage_ai']);
    expect(rows[0]?.row).toBeNull();
    expect(rows[1]?.row?.calls).toBe(2);
    expect(AI_PERIODS).toEqual(['today', 'week', 'month']);
  });
});

describe('phrasings, one per line', () => {
  it('trims, drops blank lines and repeats', () => {
    expect(parseLines('  a b \r\n\n A B\nc d  \n')).toEqual(['a b', 'c d']);
    expect(parseLines('')).toEqual([]);
  });
});

describe('editor → entry', () => {
  it('round-trips an existing answer', () => {
    const r = editorToEntry(editorFromFaq(faq));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.entry.phrasings.en).toEqual(['how long is delivery']);
      expect(r.entry.link?.href).toBe('/policies/delivery');
      expect(r.entry.answer.hinglish).toBe('');
    }
  });

  it('turns textarea lines into phrasings and an empty link field into no link', () => {
    const e = {
      ...emptyEditor(),
      phrasings: { en: 'one\ntwo\n\none', hi: '', hinglish: '' },
      answer: { en: 'A', hi: 'ए', hinglish: '' },
    };
    const r = editorToEntry(e);
    expect(r.ok && r.entry.phrasings.en).toEqual(['one', 'two']);
    expect(r.ok && r.entry.link).toBeNull();
  });

  it('asks for the missing answer in the first language that lacks it', () => {
    const r = editorToEntry({ ...emptyEditor(), answer: { en: 'A', hi: '', hinglish: '' } });
    expect(r).toEqual({ ok: false, field: 'answer.hi', code: 'missing' });
  });

  it('refuses a link that leaves the site', () => {
    const e = editorFromFaq(faq);
    for (const href of ['https://evil.example/x', '//evil.example', 'policies/delivery']) {
      const r = editorToEntry({ ...e, linkHref: href });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe('bad_link');
    }
  });

  it('refuses an answer that is too long', () => {
    const r = editorToEntry({
      ...editorFromFaq(faq),
      answer: { en: 'x'.repeat(601), hi: 'ए', hinglish: '' },
    });
    expect(r).toEqual({ ok: false, field: 'answer.en', code: 'too_long' });
  });

  it('prefills an approval from a suggestion: question and variants become phrasings', () => {
    const e = editorFromSuggestion(suggestion);
    expect(parseLines(e.phrasings.en)).toEqual(['do you deliver on sunday', 'sunday delivery']);
    expect(parseLines(e.phrasings.hinglish)).toEqual(['sunday ko delivery hoti hai']);
    expect(e.answer.hi).toBe('हाँ।');
    expect(e.active).toBe(true);
  });

  it('builds a note from one fact and keeps it valid for the shared schema', () => {
    const r = noteToEntry('  Cash on delivery is off for orders above ₹20,000.  ', true);
    expect(r.ok && r.entry.answer.en).toBe('Cash on delivery is off for orders above ₹20,000.');
    expect(r.ok && r.entry.phrasings.en).toEqual([]);
    expect(noteToEntry('   ', true).ok).toBe(false);
  });

  it('flips only the switch when toggling an answer', () => {
    const e = entryFromFaq(faq, { active: false });
    expect(e.active).toBe(false);
    expect(e.topic).toBe('delivery');
    expect(e.answer).toEqual(faq.answer);
  });
});

describe('answer list helpers', () => {
  it('shows the first phrasing in the page language first', () => {
    expect(firstPhrasing(faq, 'en')).toBe('how long is delivery');
    expect(firstPhrasing(faq, 'hi')).toBe('डिलीवरी कितने दिन में');
    expect(firstPhrasing({ phrasings: { en: [], hi: [], hinglish: [] } }, 'en')).toBe('');
  });

  it('searches phrasings and answers, ignoring case', () => {
    expect(faqMatchesSearch(faq, 'HOW LONG')).toBe(true);
    expect(faqMatchesSearch(faq, 'चार दिन')).toBe(true);
    expect(faqMatchesSearch(faq, 'warranty')).toBe(false);
    expect(faqMatchesSearch(faq, '  ')).toBe(true);
  });
});
