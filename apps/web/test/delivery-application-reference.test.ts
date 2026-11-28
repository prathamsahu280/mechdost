/**
 * Rider application reference (Q-DC-2, decision 2026-11-29): source guards for the screens (no browser here) and the
 * copy in both languages. A signed-out screen never shows the reference (security review DC-F1); a signed-in one does.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

const src = (p: string) => readFileSync(p, 'utf8');
const form = () => src('src/components/delivery/agent-apply-form.tsx');
type Bag = Record<string, string | Record<string, string>>;
const ns = (l: unknown, k: string) => (l as Record<string, Bag>)[k]!;

describe('apply form', () => {
  it('signed out the answer never carries a reference; signed in uses the account endpoint with no phone', () => {
    const f = form();
    // The public path returns code: null whatever the API says.
    expect(f).toContain('return { code: null, emailed: input.email !== undefined, tracked: false };');
    expect(f).toContain("'/me/delivery-agent-applications'");
    const mine = f.slice(f.indexOf('async function sendMine'), f.indexOf('async function sendToApi'));
    expect(mine).not.toMatch(/phone/);
  });

  it('asks for an optional email and says where the reference went', () => {
    const f = form();
    expect(f).toContain("t('receivedBodyEmail')");
    expect(f).toContain("t('receivedBodyNoCode')");
    expect(f).toContain("t('trackLink')");
    for (const l of [en, hi]) {
      const a = ns(l, 'deliveryApply');
      for (const k of ['email', 'emailHint', 'errEmail', 'receivedBodyEmail', 'trackLink'])
        expect(typeof a[k] === 'string' && a[k].length > 0, k).toBe(true);
    }
    expect(ns(en, 'deliveryApply').receivedTitle).toBe('Application received');
  });
});

describe('track my application', () => {
  it('lists through the signed-in endpoint, has a sign-in prompt, and tracks one event without personal data', () => {
    const c = src('src/components/delivery/agent-application-status.tsx');
    expect(c).toContain("'/me/delivery-agent-applications'");
    expect(c).toContain("track('delivery_application_status_opened', { count: rows.length })");
    expect(c).toContain('/login?next=');
  });

  it('every status stage and label exists in English and Hindi', () => {
    for (const l of [en, hi]) {
      const b = ns(l, 'deliveryApplication');
      for (const k of ['new', 'in_review', 'approved', 'rejected'])
        expect(typeof b[`status_${k}`], k).toBe('string');
      for (const k of ['title', 'lead', 'signIn', 'empty', 'reference', 'loadError', 'appliedOn'])
        expect(typeof b[k], k).toBe('string');
    }
  });
});
