import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Approved prototype 2026-11-30: the post header is the name alone on the first line, then the rank plate, the verified
 * tick and "5 h · Golbazar" on the second. The tick and the area are the same public facts as the member card (the
 * API's post author `verified`, `areaLabel`); the tick has a spoken name.
 */
const card = readFileSync(
  join(__dirname, '..', 'src', 'components', 'ustaad', 'feed', 'post-card.tsx'),
  'utf8',
);

describe('post header like the approved prototype', () => {
  it('rank plate, verified tick and time · area share the second line', () => {
    const second = card.slice(card.indexOf('<p className="mt-0.5 flex flex-wrap items-center gap-x-2'));
    const end = second.indexOf('</p>');
    expect(second.indexOf('<PehchaanTag')).toBeLessThan(end);
    expect(second.indexOf('post.author.verified ?')).toBeLessThan(end);
    expect(second.indexOf('<time dateTime={post.createdAt}>')).toBeLessThan(end);
    expect(second.indexOf('authorArea ?')).toBeLessThan(end);
  });
  it('the verified tick is named for screen readers', () => {
    expect(card).toMatch(/<BadgeCheck\s+aria-label=\{t\('authorVerified'\)\}\s+role="img"/);
  });
});
