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
const choices = read('../src/components/ustaad/card/my-choices.tsx');

/**
 * The card parts (rank plate, verified chip, stats, medals, next-level progress, helped note) are rendered and checked in
 * `ustaad-card-parts.test.ts`. What stays here is wiring of the two screens that has no DOM harness yet.
 */
describe('the navy ID card on Me and Profile', () => {
  it('both screens use the shared card parts', () => {
    for (const s of [me, profile]) {
      expect(s).toContain('<RankPlate');
      expect(s).toContain('<VerifiedChip');
      expect(s).toContain('<IdStats');
    }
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
  it('Follow is a toggle button and Connect sits in the more sheet', () => {
    expect(profile).toContain('aria-pressed={rel.following}');
    expect(profile).toContain('{connectRow}');
  });

  it('Posts and About are real tabs (roles, selected state, arrow keys)', () => {
    expect(profile).toContain('role="tablist"');
    expect(profile).toContain('role="tab"');
    expect(profile).toContain('aria-selected={tab === key}');
    expect(profile).toContain("e.key !== 'ArrowRight'");
    expect(profile).toContain('role="tabpanel"');
  });
});

describe('My choices', () => {
  it('is a segmented control of real radios and switches that are real checkboxes', () => {
    expect(choices).toContain('type="radio"');
    expect(choices).toContain('role="switch"');
    expect(choices).toContain('type="checkbox"');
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
