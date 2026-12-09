import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { workshopApplyViaSupport, workshopSupportLinks } from '@/lib/workshop-apply';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

describe('workshop application in real mode (audit 2026-12-09, C2 / Q111)', () => {
  it('real accounts get the support hand-off, never the browser-only demo form', () => {
    expect(workshopApplyViaSupport('garage', 'firebase')).toBe(true);
    expect(workshopApplyViaSupport('garage', 'demo')).toBe(false);
    expect(workshopApplyViaSupport('mechanic', 'demo')).toBe(false);
    expect(workshopApplyViaSupport('seller', 'firebase')).toBe(false);
  });

  it('links come from the shared contact facts, with a drafted WhatsApp message', () => {
    const l = workshopSupportLinks('Register my garage');
    expect(l.tel).toBe('tel:+917978776551');
    expect(l.whatsapp).toBe('https://wa.me/917978776551?text=Register%20my%20garage');
  });

  it('the form shows the hand-off in real mode, and has copy in both languages', () => {
    const src = readFileSync('src/components/partners/application-form.tsx', 'utf8');
    expect(src).toContain('workshopApplyViaSupport(kind, AUTH_MODE)');
    for (const k of [
      'garageSupportTitle',
      'garageSupportBody',
      'garageSupportWhatsapp',
      'garageSupportCall',
    ]) {
      expect((en.apply as Record<string, string>)[k]).toBeTruthy();
      expect((hi.apply as Record<string, string>)[k]).toBeTruthy();
    }
  });
});
