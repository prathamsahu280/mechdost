/**
 * Validators for the paper reader (research how-to 2.2): registration shapes (standard and BH series, real state / UT
 * code, OCR confusions fixed only when the plain reading fails), plausible validity spans per kind, number shapes, and
 * Devanagari date digits. A failed check empties the field and lists it for the customer: the result is a draft.
 */
import { describe, expect, it } from 'vitest';
import { interpretPaperRead } from '../src/garage-ai/paper';
import {
  daysBetween,
  normaliseRegistration,
  numberPlausible,
  spanPlausible,
  STATE_UT_CODES,
} from '../src/garage-ai/paper-rules';
import type { RawPaperReadDto } from '../src/garage-ai/provider';

const NOW = new Date('2026-11-29T00:00:00Z');
const raw = (over: Partial<RawPaperReadDto> = {}): RawPaperReadDto => ({
  kind: 'insurance',
  legible: true,
  contains_aadhaar: false,
  valid_from: '2026-06-01',
  valid_until: '2027-05-31',
  issuer: 'Acme General Insurance',
  number: 'POL-1234-5678-9012-4821',
  registration: 'CG04AB1234',
  policy_type: 'package',
  fuel: 'petrol',
  confidence: { kind: 1, valid_from: 0.95, valid_until: 0.95, issuer: 0.9, number: 0.9 },
  ...over,
});
const read = (over: Partial<RawPaperReadDto>) => {
  const r = interpretPaperRead(raw(over), NOW);
  if (r.outcome === 'aadhaar_rejected' || r.outcome === 'unreadable') throw new Error('unexpected');
  return r;
};

describe('registration numbers', () => {
  it('accepts standard registrations however they are spaced or cased', () => {
    for (const printed of [
      'CG04AB1234',
      'cg 04 ab 1234',
      'CG-04-AB-1234',
      'MH12DE1433',
      'DL1CAB1234',
      'KA03 MP 1',
    ])
      expect(normaliseRegistration(printed), printed).not.toBeNull();
    expect(normaliseRegistration('cg 04 ab 1234')).toBe('CG04AB1234');
  });
  it('accepts the BH series (year, BH, four digits, two letters)', () => {
    expect(normaliseRegistration('22 BH 1234 AA')).toBe('22BH1234AA');
    expect(normaliseRegistration('23BH0001AB')).toBe('23BH0001AB');
  });
  it('refuses an unknown state code, a wrong shape and junk', () => {
    expect(normaliseRegistration('ZZ04AB1234')).toBeNull();
    expect(normaliseRegistration('CG04AB')).toBeNull();
    expect(normaliseRegistration('1234567890')).toBeNull();
    expect(normaliseRegistration('22 BH 12AA 3456')).toBeNull();
    expect(normaliseRegistration(null)).toBeNull();
    expect(normaliseRegistration('')).toBeNull();
  });
  it('fixes the usual OCR confusions only when the plain reading is not valid (O for 0, I for 1, S for 5)', () => {
    expect(normaliseRegistration('CGO4AB1234')).toBe('CG04AB1234');
    expect(normaliseRegistration('MH12DE143S')).toBe('MH12DE1435');
    expect(normaliseRegistration('CG04AB1234')).toBe('CG04AB1234'); // plain stays plain
  });
  it('lists Chhattisgarh and the union territories', () => {
    for (const c of ['CG', 'DL', 'CH', 'LA', 'LD', 'JK', 'PY', 'AN', 'DD', 'OD'])
      expect(STATE_UT_CODES.has(c)).toBe(true);
  });
  it('is returned as last four characters only, and dropped when invalid', () => {
    expect(read({ registration: 'CG04AB1234' }).suggestion.facts.registrationLast4).toBe('1234');
    expect(read({ registration: 'ZZ99XX0000' }).suggestion.facts.registrationLast4).toBeNull();
    expect(read({ registration: '22 BH 4321 XY' }).suggestion.facts.registrationLast4).toBe('21XY');
  });
});

describe('validity spans per kind', () => {
  it('insurance: a year is normal, long-term cover is for the customer to confirm', () => {
    expect(spanPlausible('insurance', '2026-06-01', '2027-05-31')).toBe(true);
    expect(spanPlausible('insurance', '2026-06-01', '2029-05-31')).toBe(false);
    expect(read({ valid_until: '2029-05-31' }).suggestion.needsReview).toContain('validUntil');
    expect(read({ valid_until: '2029-05-31' }).suggestion.validUntil).toBeNull();
    expect(read({}).suggestion.needsReview).toEqual([]);
  });
  it('PUC: three months to three years', () => {
    expect(spanPlausible('puc', '2026-06-01', '2026-09-01')).toBe(true);
    expect(spanPlausible('puc', '2026-06-01', '2029-06-01')).toBe(true);
    expect(spanPlausible('puc', '2026-06-01', '2026-06-20')).toBe(false);
    expect(spanPlausible('puc', '2026-06-01', '2031-06-01')).toBe(false);
  });
  it('driving licence: at most forty years from issue', () => {
    expect(spanPlausible('driving_licence', '2010-01-01', '2050-01-01')).toBe(true);
    expect(spanPlausible('driving_licence', '2010-01-01', '2060-01-01')).toBe(false);
  });
  it('other papers: any forward span', () => {
    expect(spanPlausible('rc', '2015-01-01', '2030-01-01')).toBe(true);
    expect(spanPlausible('rc', '2015-01-01', '2015-01-01')).toBe(false);
  });
  it('counts calendar days', () => {
    expect(daysBetween('2026-01-01', '2026-01-31')).toBe(30);
  });
});

describe('paper numbers', () => {
  it('insurance numbers are 6 to 30 letters, digits, slash or hyphen; a licence is 2 letters and 13 digits', () => {
    expect(numberPlausible('insurance', 'POL-1234-5678-9012-4821')).toBe(true);
    expect(numberPlausible('insurance', '12')).toBe(false);
    expect(numberPlausible('insurance', 'x'.repeat(40))).toBe(false);
    expect(numberPlausible('driving_licence', 'CG04 2019 0012345')).toBe(true);
    expect(numberPlausible('driving_licence', 'CG04 2019 001')).toBe(false);
    expect(numberPlausible('rc', 'anything')).toBe(true);
    expect(numberPlausible('insurance', null)).toBe(true);
  });
  it('a licence number that fails the shape is hidden and listed for the customer', () => {
    const r = read({
      kind: 'driving_licence',
      number: 'CG04 2019 001',
      valid_from: '2019-01-01',
      valid_until: '2039-01-01',
    });
    expect(r.suggestion.numberLast4).toBeNull();
    expect(r.suggestion.needsReview).toContain('numberLast4');
  });
});

describe('Devanagari date digits', () => {
  it('reads १२ as 12 before checking the date', () => {
    const r = read({ kind: 'puc', valid_from: '२०२६-०६-०१', valid_until: '२०२७-०५-३१' });
    expect(r.suggestion.validFrom).toBe('2026-06-01');
    expect(r.suggestion.validUntil).toBe('2027-05-31');
  });
});

describe('the result is a draft', () => {
  it('only ever carries last-four numbers and the suggestion flag; the API saves nothing', () => {
    const s = read({}).suggestion;
    expect(s.aiGenerated).toBe(true);
    expect(JSON.stringify(s)).not.toContain('POL-1234-5678-9012-4821');
    expect(JSON.stringify(s)).not.toContain('CG04AB1234');
  });
});
