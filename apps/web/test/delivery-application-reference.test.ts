/**
 * Rider application reference (Q-DC-2, decision 2026-11-29): source guards for the screens (no browser here) and the
 * copy in both languages. Applying needs sign-in (decision 2026-11-29); the reference shows only to the signed-in applicant.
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
  it('signed out shows only the two buttons that return to the form; no public endpoint, no Turnstile, no typed phone', () => {
    const f = form();
    // "Create account" first, "Sign in" second (2026-12-26); the link back to the form is checked in apply-prep.test.ts.
    expect(f).toContain('<ApplyStart path="/partners/apply/delivery_agent" />');
    expect(f).not.toContain('/v1/delivery-agent-applications');
    expect(f).not.toMatch(/turnstile/i);
    expect(f).not.toContain('sendToApi');
    expect(f).not.toContain('id="agent-apply-phone"');
  });

  it('signed in posts to the account endpoint with no phone and shows the reference with a tracking link', () => {
    const f = form();
    expect(f).toContain("'/me/delivery-agent-applications'");
    const mine = f.slice(f.indexOf('async function sendMine'), f.indexOf('if (received !== null)'));
    expect(mine).not.toMatch(/phone/);
    expect(f).toContain("t('receivedBody', { code: received.code })");
    expect(f).toContain("t('trackLink')");
  });

  it('has the sign-in copy and the optional email copy in English and Hindi', () => {
    for (const l of [en, hi]) {
      const start = ns(l, 'applyStart');
      for (const k of ['lead', 'create', 'have', 'signIn'])
        expect(typeof start[k] === 'string' && start[k].length > 0, k).toBe(true);
      const a = ns(l, 'deliveryApply');
      for (const k of ['email', 'emailHint', 'errEmail', 'trackLink', 'yourPhone'])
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
