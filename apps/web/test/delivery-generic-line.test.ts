/** The product page's general delivery line steps aside while the delivery check shows an answer (review 2026-12-21). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { QUOTE_MEMO_MS, showsAnswer } from '../src/lib/delivery/text';

const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

describe('the general delivery line and the delivery check', () => {
  it('an answer on screen hides the general line; editing, waiting and errors do not', () => {
    expect(showsAnswer('ok', false)).toBe(true);
    expect(showsAnswer('unavailable', false)).toBe(true);
    expect(showsAnswer('not_serviceable', false)).toBe(true);
    expect(showsAnswer('ok', true)).toBe(false);
    expect(showsAnswer(null, false)).toBe(false);
    expect(showsAnswer('error', false)).toBe(false);
  });

  it('both generic lines carry the marker, the panel sets the flag, and the stylesheet joins them with no JS', () => {
    expect(read('app/[locale]/shop/[slug]/page.tsx')).toMatch(/<li data-delivery-generic /);
    expect(read('components/catalogue/size-buy-box.tsx')).toMatch(/<li data-delivery-generic /);
    expect(read('components/delivery/delivery-panel.tsx')).toContain('data-delivery-answered=');
    expect(read('app/[locale]/globals.css')).toMatch(
      /body:has\(\[data-delivery-answered\]\) \[data-delivery-generic\]\s*\{\s*display: none;/,
    );
  });

  it('a remembered PIN asks for the quote only when the row is in view, and answers are kept for a minute', () => {
    const check = read('components/delivery/delivery-check.tsx');
    expect(check).toContain('IntersectionObserver');
    expect(check).not.toMatch(/useEffect\(\(\) => \{\s*if \(readPin\(\)\) load\(true\);/);
    expect(QUOTE_MEMO_MS).toBe(60_000);
    expect(read('components/delivery/delivery-panel.tsx')).toContain('sessionStorage');
  });
});
