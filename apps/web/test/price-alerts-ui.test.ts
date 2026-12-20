/**
 * Alert links and screens (founder 2026-12-21; spec 10 "Cart reminders and alerts"): the product page carries only a plain link (no
 * script of the ask flow, JS budget), the ask page and the Account list use the shared API helpers, and no tick marks a saved or
 * selected state (founder rule).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACCOUNT_SECTIONS } from '@/lib/sections';

const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

describe('alert links and screens', () => {
  it('the product page and the size picker only link to the ask page; neither imports the ask flow or its API client', () => {
    for (const f of ['app/[locale]/shop/[slug]/page.tsx', 'components/catalogue/size-buy-box.tsx']) {
      const code = src(f);
      expect(code, f).not.toContain('price-alerts-api');
      expect(code, f).not.toContain('alert-ask');
      expect(code, f).toContain('product_alert_drop');
    }
  });

  it('the ask page takes the product facts from the catalogue and refuses a kind it does not know', () => {
    const page = src('app/[locale]/alerts/new/page.tsx');
    expect(page).toContain('fetchCatalogueProduct');
    expect(page).toContain('ALERT_KINDS');
    expect(page).toContain('robots: { index: false }');
  });

  it('the account has an Alerts section only with real sign-in', () => {
    const real = process.env.NEXT_PUBLIC_AUTH_MODE === 'firebase';
    expect(ACCOUNT_SECTIONS.includes('alerts')).toBe(real);
  });

  it('no tick glyph in the new screens', () => {
    for (const f of ['components/alerts/alert-ask.tsx', 'components/account/alerts-section-api.tsx']) {
      const code = src(f);
      expect(code, f).not.toMatch(/[✓✔]|lucide-react'.*\b(Check|CheckCircle2?)\b/);
      expect(code, f).not.toMatch(/\bCheck(Circle2?)?\b/);
    }
  });
});
