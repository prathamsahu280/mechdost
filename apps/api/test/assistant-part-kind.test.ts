import { describe, expect, it } from 'vitest';
import { guessPartKind, normaliseSpoken, termOf } from '../src/assistant/part-kind';

describe('what kind of part a code usually is (a guess, never a fitment)', () => {
  it.each([
    ['6203', 'bearing'],
    ['6205-2RS', 'bearing'],
    ['bearing 6302 ZZ', 'bearing'],
    ['6004 2RS', 'bearing'],
    ['6203ZZ', 'bearing'],
    ['10W-30', 'oil_grade'],
    ['20W40 engine', 'oil_grade'],
    ['5w30', 'oil_grade'],
    ['90/90-17', 'tyre_size'],
    ['185/65 R15', 'tyre_size'],
    ['185/65R15', 'tyre_size'],
    ['40B20L', 'battery'],
    ['55D23L', 'battery'],
    ['DIN55', 'battery'],
    ['XLTZ5', 'battery'],
    ['ETZ4', 'battery'],
    ['NS40', 'battery'],
  ])('%s is a %s', (text, kind) => {
    expect(guessPartKind(text)?.kind).toBe(kind);
  });

  it('names the category to search and the question that narrows most', () => {
    expect(guessPartKind('6203')).toMatchObject({ category: 'bearings', question: 'bearing' });
    expect(guessPartKind('10W-30')).toMatchObject({ category: 'lubricants', question: 'oil' });
    expect(guessPartKind('185/65 R15')).toMatchObject({ category: 'tyres', question: 'tyre' });
    expect(guessPartKind('40B20L')).toMatchObject({ category: 'batteries', question: 'battery' });
  });

  it.each(['492001', '7978776551', '2019', 'hello', 'MD-RPR-2026-ABC123', '6999', '12345', 'Swift 2019', ''])(
    'no guess for "%s"',
    (text) => {
      expect(guessPartKind(text)).toBeNull();
    },
  );

  it('reads Devanagari digits', () => {
    expect(guessPartKind('६२०३')?.kind).toBe('bearing');
  });
});

describe('spoken and mistyped words', () => {
  it.each([
    ['eksaid betri', 'exide battery'],
    ['breakpad chahiye', 'brake pad chahiye'],
    ['exaid battary 35ah', 'exide battery 35ah'],
    ['moblil 4t', 'mobil 4t'],
    ['bettery', 'battery'],
    ['brek pad', 'brake pad'],
  ])('%s -> %s', (said, written) => {
    expect(normaliseSpoken(said)).toBe(written);
  });
  it('leaves normal words alone', () => {
    expect(normaliseSpoken('engine oil for my bike')).toBe('engine oil for my bike');
  });
});

describe('the term of a missed search (codes only, no free text)', () => {
  it('is the normalised part number, else a short slug of safe words, else null', () => {
    expect(termOf('bhai EXD-123 ka rate?')).toBe('EXD123');
    expect(termOf('6205-2RS')).toBe('62052RS');
    expect(termOf('xyz abc')).toBe('xyz-abc');
    expect(termOf('मेरा नाम राहुल है')).toBeNull();
    expect(termOf('9876543210 call me')).toBeNull();
  });
});
