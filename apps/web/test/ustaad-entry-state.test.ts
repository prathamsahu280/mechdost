import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { ustaadEntryState } from '@/lib/ustaad/entry-state';
import { ustaadGateView } from '@/lib/ustaad/gate-view';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// Founder 2026-12-01: a signed-in person who is not a member sees the placeholder with "Apply" (no application), or
// "See verification progress" (applied, not verified yet). Nothing is guessed while the application is being looked up.
describe('ustaadEntryState', () => {
  it('signed out: the guest card (apply and sign in)', () => {
    expect(ustaadEntryState({ signedIn: false, application: 'loading' })).toBe('guest');
  });
  it('signed in, still looking the application up: checking (a skeleton, no buttons)', () => {
    expect(ustaadEntryState({ signedIn: true, application: 'loading' })).toBe('checking');
  });
  it('signed in without an application: apply', () => {
    expect(ustaadEntryState({ signedIn: true, application: null })).toBe('apply');
  });
  it('new or in review: verification progress', () => {
    for (const status of ['new', 'in_review'] as const)
      expect(ustaadEntryState({ signedIn: true, application: { status, code: 'PA-RPR-2026-ABC234' } })).toBe(
        'review',
      );
  });
  it('rejected: apply again', () => {
    expect(
      ustaadEntryState({ signedIn: true, application: { status: 'rejected', code: 'PA-RPR-2026-ABC234' } }),
    ).toBe('reapply');
  });
  it('approved but not yet a member: the way in (join)', () => {
    expect(
      ustaadEntryState({ signedIn: true, application: { status: 'approved', code: 'PA-RPR-2026-ABC234' } }),
    ).toBe('approved');
  });
  it('lookup failed: apply (the application page shows an existing application instead of a second form)', () => {
    expect(ustaadEntryState({ signedIn: true, application: 'error' })).toBe('apply');
  });
});

// The wiring: the same static frame for a signed-in non-member, with their own card; no feed data, no guest sign-in.
describe('signed-in non-member entry card', () => {
  const card = read('../src/components/ustaad/entry-card.tsx');
  it("asks only for the account's own application, never for network data", () => {
    expect(card).toMatch(/myMechanicApplication/);
    expect(card).not.toMatch(/ustaadClient|from '@\/components\/ustaad\/(feed|home|common)/);
    expect(card).not.toMatch(/ustaad_preview_sign_in|\/login/);
  });
  it('tracks every action and holds the card with a skeleton while the lookup runs', () => {
    for (const id of ['ustaad_entry_apply', 'ustaad_entry_progress', 'ustaad_entry_join'])
      expect(card).toContain(`data-track="${id}"`);
    expect(card).toMatch(/skeleton/);
    expect(card).toMatch(/min-h-12/);
  });
  it('the gate, the layout and the Home hand a signed-in non-member to the frame; other pages keep their cards', () => {
    // The rule lives in `ustaadGateView` (signed in + hidden → entry; unit-tested in ustaad-gate-view.test.ts).
    const gate = read('../src/components/ustaad/shell/ustaad-gate.tsx');
    expect(gate).toMatch(/ustaadGateView\(decision, session !== null, path\)/);
    expect(gate).toMatch(/view === 'entry'\) return entry/);
    expect(ustaadGateView('hidden', true, '/ustaad/jobs')).toBe('entry');
    expect(read('../src/app/[locale]/ustaad/page.tsx')).toMatch(/notEligible=\{/);
    expect(read('../src/app/[locale]/ustaad/layout.tsx')).toMatch(/entry=\{entry\}/);
    expect(read('../src/components/ustaad/common.tsx')).toMatch(/notEligible \?\?[\s\S]*<UstaadNotEligible/);
    // Staff whose staff session ended (founder 2026-12-02): the same placeholder, else their own sign-in-again card.
    expect(read('../src/components/ustaad/common.tsx')).toMatch(/staff_2fa[\s\S]*<StaffResignInCard/);
  });
  it('has English and Hindi copy, with no Latin words in Hindi', () => {
    const keys = [
      'checking',
      'reviewNote',
      'progress',
      'reapplyNote',
      'approvedNote',
      'join',
      'lookupFailed',
    ];
    for (const k of keys) {
      expect((en.ustaad.signedOutPreview as Record<string, string>)[k], k).toBeTruthy();
      const h = (hi.ustaad.signedOutPreview as Record<string, string>)[k];
      expect(h, k).toBeTruthy();
      expect(h, k).not.toMatch(/[A-Za-z]{3,}/);
    }
  });
});
