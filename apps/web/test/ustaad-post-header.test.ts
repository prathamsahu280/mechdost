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

describe('Home feed like the approved prototype', () => {
  const page = readFileSync(join(__dirname, '..', 'src', 'app', '[locale]', 'ustaad', 'page.tsx'), 'utf8');
  it('a plain poll carries a "Poll" kind tag (templates keep theirs)', () => {
    expect(card).toContain("!post.template && post.kind === 'poll' ?");
    expect(card).toContain("{t('kindPoll')}");
  });
  it('the For you / Following switch shares the heading row and wraps on narrow phones', () => {
    const row = page.slice(
      page.indexOf('<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">'),
    );
    expect(row.indexOf('id="ustaad-feed"')).toBeGreaterThan(0);
    // The switch is the `HomeTabs` client component (it swaps the feed in place); it still sits after the heading, in the row.
    expect(row.indexOf('<HomeTabs')).toBeGreaterThan(row.indexOf('id="ustaad-feed"'));
  });
});
