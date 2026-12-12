import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Bug 2026-12-13 (local browser test of mechanic roadside): saving the roadside profile answered 200 but the page never
 * said "Saved." The form is keyed by the profile version, so the reload after a save re-created it and dropped its own
 * message. Rule: the save notice lives in the parent, which survives the remount.
 */
const src = readFileSync(new URL('../src/components/portal/mechanic-roadside.tsx', import.meta.url), 'utf8');
const form = src.slice(src.indexOf('function ProfileForm'));

describe('mechanic roadside profile: the save notice survives the reload', () => {
  it('the form does not keep the notice in its own state', () => {
    expect(form).not.toMatch(/useState<\{ ok: boolean; key: string \} \| null>/);
  });
  it('the parent holds the notice and passes it down', () => {
    expect(src).toMatch(/const \[notice, setNotice\] = useState/);
    expect(src).toMatch(/<ProfileForm[^>]*notice=\{notice\}[^>]*onNotice=\{setNotice\}/);
  });
});
