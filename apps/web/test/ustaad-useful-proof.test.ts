import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

/**
 * Founder 2026-11-30 (approved prototype): "Ramesh and 17 others found it kaam ka" under a post, with up to three faces.
 * The names come from the API's `usefulBy` (blocked, muted, left and the viewer already left out, db test
 * "usefulBy: …"); the total is `counts.useful`; nothing is shown when nobody else can be named.
 */
const card = readFileSync(
  join(__dirname, '..', 'src', 'components', 'ustaad', 'feed', 'post-card.tsx'),
  'utf8',
);

describe('Kaam ka social proof line', () => {
  it('reads naturally for 0, 1 and many others in English and Hindi', () => {
    const e = createTranslator({ locale: 'en', messages: en, namespace: 'ustaad.feed' });
    expect(e('usefulProof', { name: 'Ramesh', others: 0 })).toBe('Ramesh found it kaam ka');
    expect(e('usefulProof', { name: 'Ramesh', others: 1 })).toBe('Ramesh and 1 other found it kaam ka');
    expect(e('usefulProof', { name: 'Ramesh', others: 17 })).toBe('Ramesh and 17 others found it kaam ka');
    const h = createTranslator({ locale: 'hi', messages: hi, namespace: 'ustaad.feed' });
    expect(h('usefulProof', { name: 'रमेश', others: 17 })).toBe('रमेश और 17 और सदस्यों को यह काम का लगा');
  });

  it('only renders with a named member, counts the rest from counts.useful, and shows at most the API faces', () => {
    expect(card).toContain('post.usefulBy.length > 0 && post.counts.useful > 0');
    expect(card).toContain('others: Math.max(0, post.counts.useful - 1)');
    expect(card).toMatch(/post\.usefulBy\.map\(\(u, i\) =>/);
  });
});
