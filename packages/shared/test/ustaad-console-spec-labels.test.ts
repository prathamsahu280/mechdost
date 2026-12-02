/**
 * Admin → Ustaad → Analytics shows specialities, levels and report reasons in the page's language from the console's
 * own keys (the admin bundle carries no member namespaces; founder 2026-12-02, hard rule 10).
 */
import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import hi from '../src/i18n/hi.json';
import { REPORT_REASONS, USTAAD_LEVELS, USTAAD_SPECIALITY_CODES } from '../src/ustaad/codes';

describe('console labels for analytics codes', () => {
  it('every speciality, level and report reason has an English and Hindi console label', () => {
    for (const lang of [en, hi]) {
      const c = lang.ustaad.console as Record<string, string>;
      for (const code of USTAAD_SPECIALITY_CODES) expect(c, `spec_${code}`).toHaveProperty(`spec_${code}`);
      for (const code of USTAAD_LEVELS) expect(c, `level_${code}`).toHaveProperty(`level_${code}`);
      for (const code of REPORT_REASONS) expect(c, `reason_${code}`).toHaveProperty(`reason_${code}`);
    }
  });
});
