import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { LADDER_UNLOCKS } from '@mechdost/shared/ustaad/ladder';
import { unlockState } from '../src/lib/ustaad/card';
import { sectionOfKey } from '../src/lib/admin-ustaad-view';

/** Five-level ladder (founder 2026-12-08): what the level sheet says about each unlock, in both languages. */
describe('unlockState', () => {
  it('open at or above the level and verified; locked below or unverified; soon while switched off', () => {
    expect(unlockState({ current: 'bada', verified: true, level: 'bada', on: true })).toBe('open');
    expect(unlockState({ current: 'master', verified: true, level: 'naya', on: true })).toBe('open');
    expect(unlockState({ current: 'pakka', verified: true, level: 'bada', on: true })).toBe('locked');
    expect(unlockState({ current: 'naya', verified: false, level: 'naya', on: true })).toBe('locked');
    expect(unlockState({ current: 'ustaad_pending', verified: false, level: 'naya', on: true })).toBe(
      'locked',
    );
    expect(unlockState({ current: 'apprentice', verified: false, level: 'apprentice', on: true })).toBe(
      'open',
    );
    expect(unlockState({ current: 'master', verified: true, level: 'bada', on: false })).toBe('soon');
  });
});

describe('ladder copy', () => {
  it('every unlock and the five level names exist in English and Hindi', () => {
    for (const u of LADDER_UNLOCKS) {
      expect(en.ustaad.card[`unlock_${u}`]).toBeTypeOf('string');
      expect(hi.ustaad.card[`unlock_${u}`]).toBeTypeOf('string');
    }
    expect(en.ustaad.card.level_naya).toBe('Karigar');
    expect(hi.ustaad.card.level_master).toBe('गैराज मालिक');
    expect(en.ustaad.card.emblem_master).toBe('Garage Malik');
    expect(hi.ustaad.workshop.title).toBeTypeOf('string');
  });

  it('the unlock settings sit in Admin → Mechanic Network → Levels', () => {
    expect(sectionOfKey('ustaad.perks.credit_min_level')).toBe('levels');
    expect(sectionOfKey('ustaad.perks.member_jobs_enabled')).toBe('levels');
  });
});
