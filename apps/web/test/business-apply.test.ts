/**
 * "Apply for a trade account" and the fleet enquiry were merged into "Ask for a bulk price" (founder 2026-12-06,
 * decisions 2026-12-06). These guards keep it that way: the old `/business/apply` URL redirects (every `?kind=`, none
 * and unknown), no customer-facing link or label still offers the trade application, and the pieces staff still use
 * (admin queue labels, the trade badge and the checkout GSTIN prefill for existing trade accounts) stay wired.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import faqs from '../../../packages/db/seed/assistant-faqs.json';

const SRC = resolve(__dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
type Bag = Record<string, unknown>;
const at = (root: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Bag)[k] : undefined), root);

describe('/business/apply redirects to the bulk price request', () => {
  const page = read('app/[locale]/business/apply/page.tsx');
  it('is a server redirect, locale-aware, with no form left', () => {
    expect(page).toMatch(/from 'next\/navigation'/);
    expect(page).toMatch(/redirect\(localePath\(target, locale\)\)/);
    expect(page).not.toMatch(/notFound\(/);
    expect(page).not.toMatch(/BusinessApplyForm|'use client'/);
  });
  it('every kind (trade, fleet, none, unknown) goes to /quotes/new where bulk quotes are on', () => {
    expect(page).toMatch(/QUOTES_AVAILABLE \? '\/quotes\/new'/);
    // No kind is required: the target does not depend on a known kind when quotes are on.
    expect(page).not.toMatch(/KINDS/);
  });
  it('falls back to the business landing page for the kind, never a 404, where bulk quotes are off', () => {
    expect(page).toContain("'/business/fleets'");
    expect(page).toContain("'/business/garages'");
  });
  it('the customer application form is gone', () => {
    for (const f of ['business-apply-form', 'trade-form', 'fleet-form', 'form-parts'])
      expect(existsSync(join(SRC, 'components', 'business', `${f}.tsx`)), f).toBe(false);
    expect(read('lib/business-api.ts')).not.toMatch(/submitTradeApplication|submitFleetApplication/);
  });
});

describe('entry points say "Ask for a bulk price" and lead to /quotes/new', () => {
  it('no web source links to /business/apply except the redirect itself', () => {
    const offenders = files(SRC)
      .filter((f) => !f.replace(/\\/g, '/').endsWith('business/apply/page.tsx'))
      .filter((f) => readFileSync(f, 'utf8').includes('/business/apply'));
    expect(offenders).toEqual([]);
  });
  it('garages and fleets pages: the one primary action goes to /quotes/new, gated like the quote page', () => {
    for (const p of ['app/[locale]/business/garages/page.tsx', 'app/[locale]/business/fleets/page.tsx']) {
      const s = read(p);
      expect(s, p).toMatch(/QUOTES_AVAILABLE \? \(\s*<ApplyPanel/);
      expect(s, p).toMatch(/href="\/quotes\/new"/);
      expect((s.match(/\/quotes\/new/g) ?? []).length, p).toBe(1);
    }
  });
  it('the action labels read "Ask for a bulk price" in English and Hindi', () => {
    for (const ns of ['pages.businessGarages', 'pages.businessFleets']) {
      expect(at(en, `${ns}.action`), ns).toBe('Ask for a bulk price');
      expect(at(hi, `${ns}.action`), ns).toBe('थोक भाव पूछें');
    }
  });
  it('no customer-facing copy still offers to apply for a trade account', () => {
    const offers = /apply (now|for a trade|online)|trade accounts? for verified|talk to us about your fleet/i;
    for (const k of [
      'pages.businessGarages',
      'pages.businessFleets',
      'home.audiences',
      'seo.businessGaragesDescription',
      'seo.businessFleetsDescription',
    ])
      expect(JSON.stringify(at(en, k)), k).not.toMatch(offers);
    for (const k of ['pages.businessGarages', 'pages.businessFleets', 'seo.businessGaragesDescription'])
      expect(JSON.stringify(at(hi, k)), k).not.toMatch(/आवेदन/);
  });
  it('the bulk price note asks for the business details the trade form used to collect', () => {
    expect(at(en, 'quote.notePlaceholder')).toMatch(/Business name and type.*GSTIN/);
    expect(at(hi, 'quote.notePlaceholder')).toMatch(/व्यवसाय का नाम.*GSTIN/);
  });
  it('assistant answers link to the bulk price request, never to the old form', () => {
    const list = faqs as { key: string; link?: { href: string; label: Record<string, string> } }[];
    expect(list.filter((f) => f.link?.href.startsWith('/business/apply')).map((f) => f.key)).toEqual([]);
    for (const key of ['trade-account-garages', 'fleet-enquiry']) {
      const f = list.find((x) => x.key === key);
      expect(f?.link?.href, key).toBe('/quotes/new');
      expect(f?.link?.label.en, key).toBe('Ask for a bulk price');
      expect(f?.link?.label.hi, key).toBe('थोक भाव पूछें');
    }
  });
});

interface Messages {
  business: Record<string, string>;
}
describe('what staff still use stays wired', () => {
  it('en and hi keep the same business keys (admin queue labels), and Hindi is not the English text', () => {
    const keys = (m: Messages) => Object.keys(m.business).sort();
    expect(keys(hi as Messages)).toEqual(keys(en as Messages));
    for (const k of keys(en)) {
      const h = (hi as Messages).business[k] ?? '';
      expect(h.length, k).toBeGreaterThan(0);
      if (/[a-z]{4,}/i.test((en as Messages).business[k] ?? '') && !/^(GSTIN|MechDost Uptime)$/.test(h))
        expect(h, k).not.toBe((en as Messages).business[k]);
    }
  });
  it('every enum code of the shared lists has a label (existing applications stay readable)', async () => {
    const codes = await import('@mechdost/shared/business-codes');
    const b = (en as Messages).business;
    for (const t of codes.TRADE_BUSINESS_TYPES) expect(b[`type_${t}`], t).toBeTruthy();
    for (const s of codes.TRADE_SPEND_BANDS) expect(b[`spend_${s}`], s).toBeTruthy();
    for (const n of codes.FLEET_NEEDS) expect(b[`need_${n}`], n).toBeTruthy();
    for (const r of codes.TRADE_REVOKE_REASONS) expect(b[`admin_revoke_${r}`], r).toBeTruthy();
  });
  it('the account badge and the checkout prefill load lazily and never require the GSTIN', () => {
    expect(read('components/account/account-area.tsx')).toMatch(/trade-badge/);
    const checkout = read('components/commerce/checkout-form.tsx');
    expect(checkout).toMatch(/import\('@\/lib\/business-api'\)/);
    expect(read('components/commerce/checkout-business-fields.tsx')).toMatch(/tradeGstinNote/);
    expect(checkout).not.toMatch(/from '@\/lib\/business-api'/);
  });
});
