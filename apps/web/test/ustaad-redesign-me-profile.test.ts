import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

/**
 * Mechanic Network redesign, Me and Profile (founder approved 2026-11-30, docs/design/ustaad-2026-11-30 § Me,
 * § Profile; founder: "built for mobile AND desktop"; badges "more flashy … rewarding").
 */
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const profile = read('../src/components/ustaad/feed/profile-screen.tsx');
const me = read('../src/components/ustaad/card/my-card.tsx');
const parts = read('../src/components/ustaad/card/id-parts.tsx');
const next = read('../src/components/ustaad/card/next-level.tsx');
const choices = read('../src/components/ustaad/card/my-choices.tsx');
const css = read('../src/app/[locale]/ustaad/ustaad-id.css');

describe('the navy ID card on Me and Profile', () => {
  it('both screens use the shared card parts (metal rank plate, verified chip, stats inside the card)', () => {
    for (const s of [me, profile]) {
      expect(s).toContain('className="u-id"');
      expect(s).toContain('<RankPlate');
      expect(s).toContain('<VerifiedChip');
      expect(s).toContain('<IdStats');
    }
    // The rank plate wears the emblem metal of the level (Chhotu steel … Master enamel).
    expect(parts).toContain('u-rank u-metal-${e.metal}');
    expect(parts).toContain('emblemOf(level)');
  });

  it('the profile card shows Izzat and the held medals from the server, never a phone or garage', () => {
    expect(profile).toContain("[c('stat_izzat'), nf.format(p.izzat)]");
    expect(profile).toContain('<IdMedalRow');
    expect(profile).toContain('p.medals.map');
    expect(profile).not.toMatch(/.garageName|.phoneb/);
  });

  it('Me keeps one primary action on the card and the Izzat note under it; no separate stat row', () => {
    expect(me).not.toContain('function StatRow');
    expect(me).toContain("t('izzatNote')");
    expect(me).toContain("t('sendCard')");
  });
});

describe('Profile actions and sections', () => {
  it('one row Follow, Message, more; Connect sits in the more sheet', () => {
    expect(profile).toContain('className="u-actions"');
    expect(profile).toContain('aria-pressed={rel.following}');
    expect(profile).toContain('{connectRow}');
    expect(profile).not.toContain('col-span-3');
    expect(css).toMatch(/\.u-actions \{[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\) 48px/);
  });

  it('Posts and About are real tabs (roles, selected state, arrow keys)', () => {
    expect(profile).toContain('role="tablist"');
    expect(profile).toContain('role="tab"');
    expect(profile).toContain('aria-selected={tab === key}');
    expect(profile).toContain("e.key !== 'ArrowRight'");
    expect(profile).toContain('role="tabpanel"');
  });

  it('two columns from 1024 px on both screens', () => {
    expect(profile).toContain('min-[1024px]:grid-cols-[minmax(0,360px)_minmax(0,1fr)]');
    expect(me).toContain('min-[1024px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]');
  });
});

describe('progress and choices', () => {
  it('next-level meters fill once (transform) and keep a native progress for assistive tech', () => {
    expect(next).toContain('<progress id={id}');
    expect(next).toContain('className="sr-only"');
    expect(next).toContain('className="u-bar" aria-hidden="true"');
    expect(css).toMatch(/\.u-bar > i \{[^}]*transform: scaleX\(var\(--p, 0\)\)/);
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });

  it('the emblem ladder sits inside the next-level panel', () => {
    expect(me).toContain('emblems={<EmblemLadder card={card} inline />}');
  });

  it('My choices: a segmented control of real radios and switches that are real checkboxes', () => {
    expect(choices).toContain('className="u-seg"');
    expect(choices).toContain('type="radio"');
    expect(choices).toContain('role="switch"');
    expect(choices).toContain('type="checkbox"');
  });

  it('the helped count is a big number with its words, hidden at zero', () => {
    expect(next).toContain('className="u-helped"');
    expect(next).toContain('if (n <= 0) return null;');
  });
});

describe('copy in English and Hindi', () => {
  const keys = {
    card: ['statsLabel', 'helpedNoun'],
    media: ['consentVoiceShort', 'consentVoiceHint', 'consentCorrectionShort', 'consentCorrectionHint'],
    social: ['profileTabs', 'tabAbout', 'aboutArea', 'aboutAnswers', 'aboutAnswersLine'],
  } as const;
  it('every new string exists in both languages', () => {
    for (const bundle of [en, hi]) {
      const u = bundle.ustaad as unknown as Record<string, Record<string, string>>;
      for (const [ns, list] of Object.entries(keys))
        for (const k of list) expect(u[ns]?.[k], `${ns}.${k}`).toBeTruthy();
    }
    expect(hi.ustaad.social.tabAbout).toMatch(/[ऀ-ॿ]/);
  });
});
