import { describe, expect, it } from 'vitest';
import { detectReplyStyle, detectThreadStyle } from '../src/assistant';

/** Reply language follows the customer's own words and the thread, before any spelling fix (review 2026-12-15). */
describe('short Hinglish messages with product codes are Hinglish', () => {
  it.each([
    'eksaid betri 35ah ka rate',
    '6203 ka rate',
    '6203 bearing hai?',
    '40B20L battery chahiye',
    'Swift ke liye 10W-30',
    'bhai 12N7 mil jayegi',
    'EXD-123 kitne ka hai',
    'betri 35ah chahiye',
    'moblil 4t ka daam',
    'breakpad kitne ka hai',
    'XLTZ4A ka rate batao',
  ])('%s', (text) => {
    expect(detectReplyStyle(text, 'en')).toBe('hinglish');
  });
  it.each([
    'price of 6203',
    'do you have 10W-30?',
    'bearing 6309-2RS',
    'send me the price of a 35Ah battery',
    'EXD-123',
  ])('English stays English: %s', (text) => {
    expect(detectReplyStyle(text, 'en')).toBe('en');
  });
});

describe('the thread decides when a short message has no signal of its own', () => {
  it('a code or a name after Hinglish stays Hinglish', () => {
    expect(detectThreadStyle('6203', ['bhai bearing chahiye'], 'en')).toBe('hinglish');
    expect(detectThreadStyle('Swift', ['battery ka rate batao'], 'en')).toBe('hinglish');
    expect(detectThreadStyle('492001', ['delivery kitne din mein hogi?'], 'en')).toBe('hinglish');
  });
  it('Hindi in the thread keeps a short Latin reply Hindi only for the Devanagari customer', () => {
    expect(detectThreadStyle('Swift', ['बैटरी चाहिए'], 'en')).toBe('hi');
  });
  it('a long English message after Hinglish is English', () => {
    expect(
      detectThreadStyle(
        'Please tell me the price of the Exide battery for my Swift',
        ['bhai rate batao'],
        'en',
      ),
    ).toBe('en');
  });
  it('English thread, English reply; no earlier messages, own style', () => {
    expect(detectThreadStyle('6203', ['need a bearing'], 'en')).toBe('en');
    expect(detectThreadStyle('6203 ka rate', [], 'en')).toBe('hinglish');
  });
});
