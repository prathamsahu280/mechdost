import { describe, expect, it } from 'vitest';
import { groundAnswer, groundSummary, groundingSet, recordsHash } from '../src/garage-ai/grounding';
import { estimateCostMicroPaise, istMonth, usageCostMicroPaise } from '../src/garage-ai/limits';
import { last4, looksLikeAadhaar, maskNumbers, validIsoDate } from '../src/garage-ai/mask';
import { interpretPaperRead } from '../src/garage-ai/paper';
import type { RawPaperReadDto } from '../src/garage-ai/provider';

const NOW = new Date('2026-11-29T00:00:00Z');
const raw = (over: Partial<RawPaperReadDto> = {}): RawPaperReadDto => ({
  kind: 'puc',
  legible: true,
  contains_aadhaar: false,
  valid_from: '2026-06-01',
  valid_until: '2027-05-31',
  issuer: null,
  number: 'PUC/CG/2026/0098765',
  registration: null,
  policy_type: null,
  fuel: 'petrol',
  confidence: { kind: 1, valid_from: 0.9, valid_until: 0.9, issuer: 0, number: 0.85 },
  ...over,
});

describe('masking in code', () => {
  it('keeps only the last four characters of a number', () => {
    expect(last4('POL-1234-5678-9012-4821')).toBe('4821');
    expect(last4('cg04 ab 1234')).toBe('1234');
    expect(last4('  ')).toBeNull();
    expect(last4(null)).toBeNull();
  });

  it('masks long numbers in free text but keeps dates, odometer and short words', () => {
    const out = maskNumbers(
      'Oil change at 24,100 km on 2026-05-01; policy POL-1234-5678-9012-4821; phone 9876543210; Honda Activa 125',
    );
    expect(out).toContain('24,100 km');
    expect(out).toContain('2026-05-01');
    expect(out).toContain('••••4821');
    expect(out).toContain('••••3210');
    expect(out).not.toContain('9876543210');
    expect(out).toContain('Honda Activa 125');
  });

  it('spots an Aadhaar-shaped number', () => {
    expect(looksLikeAadhaar('1234 5678 9012')).toBe(true);
    expect(looksLikeAadhaar('1234-5678-9012')).toBe(true);
    expect(looksLikeAadhaar('Policy 12345678')).toBe(false);
    expect(looksLikeAadhaar(null)).toBe(false);
  });

  it('accepts only real, sane dates', () => {
    expect(validIsoDate('2026-02-28', NOW)).toBe('2026-02-28');
    expect(validIsoDate('2026-02-30', NOW)).toBeNull();
    expect(validIsoDate('03-12-2026', NOW)).toBeNull();
    expect(validIsoDate('1980-01-01', NOW)).toBeNull();
    expect(validIsoDate('2099-01-01', NOW)).toBeNull();
    expect(validIsoDate(null, NOW)).toBeNull();
  });
});

describe('paper interpretation', () => {
  it('flags and empties a field below the confidence threshold', () => {
    const r = interpretPaperRead(
      raw({ confidence: { kind: 1, valid_from: 0.5, valid_until: 0.9, issuer: 0, number: 0.85 } }),
      NOW,
    );
    if (r.outcome === 'aadhaar_rejected' || r.outcome === 'unreadable') throw new Error('unexpected');
    expect(r.suggestion.validFrom).toBeNull();
    expect(r.suggestion.needsReview).toEqual(['validFrom']);
    expect(r.retryWorthwhile).toBe(false);
    expect(r.suggestion.numberLast4).toBe('8765');
  });

  it('always asks for the end date when it is missing, and suggests a retry', () => {
    const r = interpretPaperRead(raw({ valid_until: null }), NOW);
    if (r.outcome === 'aadhaar_rejected' || r.outcome === 'unreadable') throw new Error('unexpected');
    expect(r.suggestion.needsReview).toContain('validUntil');
    expect(r.retryWorthwhile).toBe(true);
  });

  it('rejects an Aadhaar photo and an unreadable one', () => {
    expect(interpretPaperRead(raw({ contains_aadhaar: true }), NOW).outcome).toBe('aadhaar_rejected');
    expect(interpretPaperRead(raw({ legible: false }), NOW).outcome).toBe('unreadable');
    expect(
      interpretPaperRead(
        raw({ kind: 'unknown', valid_from: null, valid_until: null, number: null, issuer: null }),
        NOW,
      ).outcome,
    ).toBe('unreadable');
  });

  it('clamps nonsense confidences and cuts numbers out of the issuer text', () => {
    const r = interpretPaperRead(
      raw({
        issuer: 'Acme Insurance policy AB12345544',
        confidence: { kind: 5, valid_from: -2, valid_until: Number.NaN, issuer: 1, number: 1 },
      }),
      NOW,
    );
    if (r.outcome === 'aadhaar_rejected' || r.outcome === 'unreadable') throw new Error('unexpected');
    expect(r.suggestion.issuer).toContain('••••5544');
    expect(r.suggestion.confidence).toMatchObject({ kind: 1, validFrom: 0, validUntil: 0 });
  });
});

describe('grounding', () => {
  const records = [
    { id: 'id-a', kind: 'service' as const, date: '2026-05-01', text: 'Oil change' },
    { id: 'id-b', kind: 'paper' as const, date: '2026-01-01', text: 'Insurance' },
  ];

  it('maps newest-first refs back to real ids and hashes records stably', () => {
    const set = groundingSet(records);
    expect(set.byRef.get('R1')?.id).toBe('id-a');
    expect(set.byRef.get('R2')?.id).toBe('id-b');
    expect(recordsHash(records)).toBe(recordsHash([...records].reverse()));
    expect(recordsHash(records)).not.toBe(
      recordsHash([{ ...records[0]!, text: 'Oil change 2' }, records[1]!]),
    );
  });

  it('turns an uncited or unanswerable reply into the fixed answer', () => {
    const set = groundingSet(records);
    const fixed = (r: Parameters<typeof groundAnswer>[0]) => groundAnswer(r, set, 'en').status;
    const oil = [{ record_id: 'R1', quote: 'Oil change' }];
    expect(fixed({ answerable: true, refusal: 'none', answer: 'x', citations: [] })).toBe('not_in_records');
    expect(fixed({ answerable: true, refusal: 'other', answer: 'x', citations: oil })).toBe('not_in_records');
    expect(fixed({ answerable: true, refusal: 'none', answer: '  ', citations: oil })).toBe('not_in_records');
    expect(
      fixed({
        answerable: true,
        refusal: 'none',
        answer: 'Oil changed',
        citations: [{ record_id: 'r1', quote: 'oil change' }],
      }),
    ).toBe('answered');
  });
});

describe('cost estimate', () => {
  it('prices a Haiku paper read at about 4 paise and a Sonnet retry at about 76 paise', () => {
    const haiku = usageCostMicroPaise('fast', { inputTokens: 2200, outputTokens: 400 });
    const sonnet = usageCostMicroPaise('strong', { inputTokens: 2200, outputTokens: 400 });
    expect(haiku / 1_000_000).toBeCloseTo(3.78, 1);
    expect(sonnet / 1_000_000).toBeCloseTo(75.6, 1);
  });

  it('estimates above the typical cost (over-reserves) so the monthly cap is safe', () => {
    const est = estimateCostMicroPaise({ tier: 'fast', chars: 4_000, maxOutputTokens: 600 });
    expect(est).toBeGreaterThan(usageCostMicroPaise('fast', { inputTokens: 3_000, outputTokens: 300 }));
  });

  it('counts months in India time', () => {
    expect(istMonth(new Date('2026-11-30T19:00:00Z'))).toBe('2026-12');
    expect(istMonth(new Date('2026-11-30T17:00:00Z'))).toBe('2026-11');
  });
});

describe('masking of spaced and dotted numbers (security review)', () => {
  it('masks numbers split by spaces, dots, slashes or hyphens', () => {
    expect(maskNumbers('licence CG04 2019 0012345 valid')).toBe('licence ••••2345 valid');
    expect(maskNumbers('id 1234.5678.9012 ok')).toBe('id ••••9012 ok');
    expect(maskNumbers('phone 98765 43210.')).toContain('••••3210');
    expect(maskNumbers('policy PUC/CG/2026/0098765')).toContain('••••8765');
  });

  it('keeps dates, odometer readings and unit text', () => {
    const keep = 'valid until 2026-12-03 and 2025-12-04 2026-12-03';
    expect(maskNumbers(keep)).toBe(keep);
    const keep2 = 'on 03/12/2026 and 03.12.2026 at 24,100 km, Honda Activa 125';
    expect(maskNumbers(keep2)).toBe(keep2);
    expect(maskNumbers('1234 5678 9012 kms')).toBe('••••9012 kms');
  });

  it('masks long prefixes, registrations (with and without separators) and PAN shapes', () => {
    expect(maskNumbers('no POLICY12345678 here')).toBe('no ••••5678 here');
    expect(maskNumbers('no OGXX123456789 here')).toBe('no ••••6789 here');
    expect(maskNumbers('id ABCDE1234F.')).toBe('id ••••234F.');
    expect(maskNumbers('bike MH12AB1234 ok')).toBe('bike ••••1234 ok');
    expect(maskNumbers('bike CG 04 AB 1234 ok')).toBe('bike ••••1234 ok');
    expect(maskNumbers('bike cg-04-ab-1234 ok')).toBe('bike ••••1234 ok');
    expect(maskNumbers('bike DL1CAB1234')).toBe('bike ••••1234');
    expect(maskNumbers('ref ABCDEFG-HIJ-123')).toContain('••••');
  });

  it('does not mask dates, money, odometer readings or short model names', () => {
    const keep = [
      'on 22 Dec 2026 and 22/12/2026 and 2026-12-22',
      'paid ₹28,400 and ₹1234567.89 and Rs 28400 and INR 1,28,400.50',
      'at 124,500 km in an Activa 125 and a Swift 1.2 petrol',
      'Honda Activa 125 petrol, oil change number 3',
    ];
    for (const text of keep) expect(maskNumbers(text), text).toBe(text);
  });

  it('spots dotted Aadhaar shapes', () => {
    expect(looksLikeAadhaar('1234.5678.9012')).toBe(true);
  });

  it('masks numbers in a model answer and summary output', () => {
    const set = groundingSet([{ id: 'id-a', kind: 'paper' as const, date: null, text: 'Licence on file' }]);
    const a = groundAnswer(
      {
        answerable: true,
        refusal: 'none',
        answer: 'Aadhaar 1234 5678 9012, licence CG04 2019 0012345',
        citations: [{ record_id: 'R1', quote: 'Licence on file' }],
      },
      set,
      'en',
    );
    expect(a.status).toBe('answered');
    expect(a.answer).not.toMatch(/5678|0012345/);
    const s = groundSummary(
      { sentences: [{ text: 'Number 1234.5678.9012 on file', record_ids: ['R1'] }] },
      set,
      'en',
    );
    expect(s.sentences[0]?.text).not.toContain('5678');
  });
});
