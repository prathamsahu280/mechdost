import { describe, expect, it } from 'vitest';
import { parseRecentVariant, resolveRecentVariant } from '../src/lib/recent-variant';

describe('recent variant switch', () => {
  it('parses only known values, case-insensitively', () => {
    expect(parseRecentVariant('A')).toBe('a');
    expect(parseRecentVariant(' b ')).toBe('b');
    expect(parseRecentVariant('current')).toBe('current');
    expect(parseRecentVariant('c')).toBeNull();
    expect(parseRecentVariant(null)).toBeNull();
  });
  it("is always today's look when the demo switch is off", () => {
    expect(resolveRecentVariant(false, 'a', 'b')).toBe('current');
  });
  it('query beats stored, stored beats default', () => {
    expect(resolveRecentVariant(true, 'b', 'a')).toBe('b');
    expect(resolveRecentVariant(true, null, 'a')).toBe('a');
    expect(resolveRecentVariant(true, 'zzz', 'zzz')).toBe('current');
  });
});
