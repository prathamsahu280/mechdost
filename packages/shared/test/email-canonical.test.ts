import { describe, expect, it } from 'vitest';
import { canonicalEmail } from '../src/email-canonical';

describe('canonicalEmail (one key per mailbox, for rate limits)', () => {
  it('trims and lowercases', () => {
    expect(canonicalEmail('  Asha@Example.COM ')).toBe('asha@example.com');
  });
  it('strips +tags everywhere', () => {
    expect(canonicalEmail('asha+rider@example.com')).toBe('asha@example.com');
  });
  it('gmail and googlemail: no +tag, no dots, one domain', () => {
    expect(canonicalEmail('A.s.h.a+x@googlemail.com')).toBe('asha@gmail.com');
    expect(canonicalEmail('asha@gmail.com')).toBe('asha@gmail.com');
  });
  it('keeps dots on other domains', () => {
    expect(canonicalEmail('a.sha@example.com')).toBe('a.sha@example.com');
  });
  it('returns a string for odd input without throwing', () => {
    expect(canonicalEmail('no-at-sign')).toBe('no-at-sign');
    expect(canonicalEmail('+@gmail.com')).toBe('+@gmail.com');
  });
});
