import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * WCAG 2.5.3 on /garage (demo state audit 2026-11-29, axe label-content-name-mismatch on 14 rows): a control whose
 * visible text is not a word of its aria-label. The spend bars show one letter of the month, so they take their name
 * from hidden text instead of an aria-label.
 */
const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

describe('garage control names', () => {
  it('spend month bars have no aria-label; the visible letter is hidden and the full name is sr-only text', () => {
    const ledger = src('components/garage/g-ledger.tsx');
    const bars = ledger.slice(ledger.indexOf('g-bars'), ledger.indexOf('g-split'));
    expect(bars).not.toMatch(/aria-label=/);
    expect(bars).toMatch(/<span aria-hidden="true">\{monthName\(m\)\.slice\(0, 1\)\}<\/span>/);
    expect(bars).toMatch(/className="sr-only"/);
  });
});
