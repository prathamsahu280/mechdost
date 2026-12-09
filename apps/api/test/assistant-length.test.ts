import { describe, expect, it } from 'vitest';
import { assistantMaxTokens, trimToSentence } from '../src/assistant/engine';

/**
 * Live 2026-12-02: "मेरी बाइक की बैटरी कौन सी लगेगी? Honda Activa 6G" ended `truncated` and went to the WhatsApp
 * hand-off. Devanagari costs ~2.5× the tokens of English for the same sentence, so one 400-token ceiling cut Hindi
 * answers; a cut answer that has whole sentences is kept (trimmed) instead of handing off.
 */
describe('assistant answer length', () => {
  it('gives Hindi and Hinglish room for the same answer length as English (and for thinking, 2026-12-09)', () => {
    expect(assistantMaxTokens('en')).toBe(1200);
    expect(assistantMaxTokens('hinglish')).toBe(1500);
    expect(assistantMaxTokens('hi')).toBe(2400);
  });

  it('trims a cut-off answer to its last whole sentence (Hindi danda or Latin full stop)', () => {
    expect(trimToSentence('आपकी Activa के लिए Exide बैटरी सही है। कीमत ₹1,450 है। ऑर्डर करने के लि')).toBe(
      'आपकी Activa के लिए Exide बैटरी सही है। कीमत ₹1,450 है।',
    );
    expect(trimToSentence('Use 10W-30. It suits the Activa. You can also tr')).toBe(
      'Use 10W-30. It suits the Activa.',
    );
    expect(trimToSentence('Ye oil sahi hai! Price PIN se')).toBe('Ye oil sahi hai!');
  });

  it('gives nothing back when no whole sentence survived (then it hands off)', () => {
    expect(trimToSentence('आपकी Activa के लिए Exide बै')).toBe('');
    expect(trimToSentence('')).toBe('');
  });
});
