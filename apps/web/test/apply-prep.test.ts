import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APPLY_PREP } from '@/components/partners/apply-prep';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

describe('"what you will need / what happens next" above the sign-in button (founder 2026-12-18)', () => {
  it.each([
    ['en', en],
    ['hi', hi],
  ] as const)('every line exists in %s, and nothing extra', (_l, messages) => {
    const copy = messages.applyPrep as Record<string, string>;
    expect(copy.needTitle).toBeTruthy();
    expect(copy.nextTitle).toBeTruthy();
    for (const [kind, n] of Object.entries(APPLY_PREP))
      for (const part of ['need', 'next'] as const) {
        for (let i = 1; i <= n[part]; i += 1)
          expect(copy[`${kind}_${part}_${String(i)}`], `${kind} ${part} ${String(i)}`).toBeTruthy();
        expect(copy[`${kind}_${part}_${String(n[part] + 1)}`]).toBeUndefined();
      }
  });

  it('the three signed-out starts show it above the buttons, and the pages load the copy', () => {
    for (const [file, kind] of [
      ['src/components/partners/mechanic-application-form.tsx', 'mechanic'],
      ['src/components/partners/workshop-apply-api.tsx', 'garage'],
      ['src/components/delivery/agent-apply-form.tsx', 'delivery_agent'],
    ] as const) {
      const src = readFileSync(file, 'utf8');
      expect(src, file).toContain(`<ApplyPrep kind="${kind}" />`);
      expect(src.indexOf('<ApplyPrep'), file).toBeLessThan(src.indexOf('<ApplyStart path="/partners/apply/'));
      expect(src, file).toContain(`<ApplyStart path="/partners/apply/${kind}" />`);
      expect(src, file).not.toContain('?next=');
    }
    const page = readFileSync('src/app/[locale]/partners/apply/[kind]/page.tsx', 'utf8');
    expect(page.match(/'applyPrep'/g)).toHaveLength(2);
    expect(page.match(/'applyStart'/g)).toHaveLength(2);
    // A new person has no password: the account comes first, "Sign in" second (two invited mechanics, 26 December 2026).
    const start = readFileSync('src/components/partners/apply-start.tsx', 'utf8');
    expect(start.indexOf('mode=signup&${next}')).toBeGreaterThan(0);
    expect(start.indexOf('mode=signup&${next}')).toBeLessThan(start.indexOf('`${login}?${next}`'));
  });
});
