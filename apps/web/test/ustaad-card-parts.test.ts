import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import type { MyCard } from '@mechdost/shared/ustaad/dto/verification';
import { IdMedalRow, IdStats, RankPlate, VerifiedChip } from '../src/components/ustaad/card/id-parts';
import { HelpedNote, NextLevelProgress } from '../src/components/ustaad/card/next-level';

/**
 * Behaviour of the navy ID card parts shared by Me and a member's Profile (redesign approved 2026-11-30, founder:
 * "built for mobile AND desktop"; badges "more flashy ... rewarding"). Rendered, not read as source: what a member
 * and a screen reader get from the markup.
 */
vi.mock('next/navigation', () => ({
  usePathname: () => '/ustaad/me',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

function render(node: ReactElement, locale: 'en' | 'hi' = 'en'): string {
  return renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: (locale === 'en' ? en : hi) as unknown as Record<string, unknown>,
      children: node,
    }),
  );
}

describe('RankPlate: the level as a metal plate', () => {
  it('wears the metal of the level, with the level name in words', () => {
    const chhotu = render(createElement(RankPlate, { level: 'apprentice', name: 'Chhotu' }));
    expect(chhotu).toContain('u-metal-steel');
    expect(chhotu).toContain('Chhotu');
    const master = render(createElement(RankPlate, { level: 'master', name: 'Garage Malik' }));
    expect(master).toContain('u-metal-enamel');
    expect(master).toContain('Garage Malik');
  });
  it('waiting-for-verification members stand on the Chhotu plate', () => {
    expect(render(createElement(RankPlate, { level: 'ustaad_pending', name: 'x' }))).toContain(
      'u-metal-steel',
    );
  });
  it('is plain text unless it can be opened; then a labelled button', () => {
    expect(render(createElement(RankPlate, { level: 'naya', name: 'Karigar' }))).not.toContain('<button');
    const open = render(
      createElement(RankPlate, { level: 'naya', name: 'Karigar', onOpen: vi.fn(), label: 'Open ladder' }),
    );
    expect(open).toContain('<button');
    expect(open).toContain('aria-label="Open ladder"');
    expect(open).toContain('type="button"');
  });
});

describe('VerifiedChip: the word carries the meaning', () => {
  it('says verified or not verified in words, in both languages', () => {
    expect(render(createElement(VerifiedChip, { verified: true }))).toContain('Verified by MechDost');
    expect(render(createElement(VerifiedChip, { verified: false }))).toContain('Not verified yet');
    expect(render(createElement(VerifiedChip, { verified: false }), 'hi')).not.toContain('Not verified yet');
  });
});

describe('IdStats: counts as words with numbers, inside the card', () => {
  it('is a labelled definition list, one term per stat in order', () => {
    const html = render(
      createElement(IdStats, {
        label: 'Your numbers',
        stats: [
          ['Followers', '12'],
          ['Izzat', '340'],
          ['Answers', '5'],
        ],
      }),
    );
    expect(html).toContain('<dl aria-label="Your numbers"');
    expect(html.match(/<dt>/g)).toHaveLength(3);
    expect(html.indexOf('Followers')).toBeLessThan(html.indexOf('Izzat'));
    expect(html).toContain('<dd>340</dd>');
  });
});

describe('IdMedalRow: held medals', () => {
  it('prints nothing when none are held', () => {
    expect(render(createElement(IdMedalRow, { medals: [], label: 'Medals' }))).toBe('');
  });
  it('names every medal in words for screen readers', () => {
    const html = render(
      createElement(IdMedalRow, {
        label: 'Medals',
        medals: [
          { code: 'a', icon: 'wrench', kind: 'speciality', name: 'Engine expert' },
          { code: 'b', icon: 'wrench', kind: 'fun', name: 'Night owl' },
        ],
      }),
    );
    expect(html).toContain('aria-label="Medals"');
    expect(html).toContain('<span class="sr-only">Engine expert</span>');
    expect(html).toContain('<span class="sr-only">Night owl</span>');
  });
});

describe('HelpedNote: hidden at zero, a number with its words otherwise', () => {
  it('shows nothing at zero or below', () => {
    expect(render(createElement(HelpedNote, { n: 0 }))).toBe('');
    expect(render(createElement(HelpedNote, { n: -1 }))).toBe('');
  });
  it('shows the count visually and a full sentence to screen readers', () => {
    const html = render(createElement(HelpedNote, { n: 4 }));
    expect(html).toContain('>4</b>');
    expect(html).toMatch(/aria-label="[^"]*4[^"]*"/);
  });
});

describe('NextLevelProgress: the closest rule group in plain numbers', () => {
  const ladder = [
    { level: 'naya', staffReview: false, groups: [] },
    {
      level: 'pakka',
      staffReview: true,
      groups: [
        {
          minFollowers: 25,
          minBestAnswers: 0,
          minHelpfulPct: 0,
          minVerifiedYears: 0,
          minVideos: 0,
          minRecommendations: 0,
        },
      ],
    },
  ];
  const card = (over: Partial<MyCard>) =>
    ({
      current: 'naya',
      qualifiedFollowers: 17,
      bestAnswers: 0,
      videos: 0,
      recommendations: 0,
      ladder,
      ...over,
    }) as unknown as MyCard;

  it('gives every counted rule a native progress with the numbers and how many more', () => {
    const html = render(createElement(NextLevelProgress, { card: card({}), onExplain: vi.fn() }));
    expect(html).toContain('<progress id="ustaad-next-minFollowers" value="17" max="25"');
    expect(html).toContain('17/25');
    expect(html).toContain('8 more');
    expect(html).toContain('<label for="ustaad-next-minFollowers"');
    // The bar people see is decorative; assistive tech reads the progress element.
    expect(html).toContain('class="u-bar" aria-hidden="true"');
  });
  it('never fills past the target and shows no "more" once a rule is met', () => {
    const html = render(
      createElement(NextLevelProgress, { card: card({ qualifiedFollowers: 40 }), onExplain: vi.fn() }),
    );
    expect(html).toContain('value="25" max="25"');
    expect(html).not.toContain(' more');
  });
  it('tells that staff check the last step when the level needs a review', () => {
    expect(render(createElement(NextLevelProgress, { card: card({}), onExplain: vi.fn() }))).toContain(
      en.ustaad.card.teamCheck,
    );
  });
  it('at the top level there is no progress, only the top-level words', () => {
    const html = render(
      createElement(NextLevelProgress, { card: card({ current: 'master' }), onExplain: vi.fn() }),
    );
    expect(html).not.toContain('<progress');
    expect(html).toContain(en.ustaad.card.topLevel);
  });
});
