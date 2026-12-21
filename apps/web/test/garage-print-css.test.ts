import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Founder bug 2026-11-30: "Print / save as PDF" in My Garage gave 1 page with the record and 4 empty pages. The print
 * CSS hid the rest of the page with `visibility: hidden`, which keeps its height. The rest must be removed from layout
 * (display: none) and the record must flow, not sit absolutely positioned over the hidden page.
 */
const source = readFileSync(join(__dirname, '..', 'src', 'components', 'garage', 'garage-print.tsx'), 'utf8');
const printCss = source.slice(source.indexOf('@media print'), source.indexOf('`}</style>'));

describe('My Garage print record CSS', () => {
  it('removes everything but the record from layout instead of only hiding it', () => {
    expect(printCss).not.toMatch(/body \* \{ visibility: hidden; \}/);
    expect(printCss).toContain(
      'body *:not(:has(#garage-print)):not(#garage-print):not(#garage-print *) { display: none !important; }',
    );
  });

  it('lets the record flow on the page (no absolute positioning over a tall page)', () => {
    expect(printCss).toMatch(/#garage-print \{ display: block; position: static;/);
    expect(printCss).not.toMatch(/#garage-print \{[^}]*position: absolute/);
  });
});
