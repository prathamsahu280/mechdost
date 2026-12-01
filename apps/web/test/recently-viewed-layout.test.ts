/**
 * Source guard (state audit 2026-12-01): the "Recently viewed" strip also sits in narrow columns, so its columns must
 * follow the container (auto-fill with a minimum card width), never viewport breakpoints, which gave four cards of
 * 50 px whose links overlapped the neighbours' prices.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const source = readFileSync(
  fileURLToPath(new URL('../src/components/personalisation/recently-viewed.tsx', import.meta.url)),
  'utf8',
);

describe('Recently viewed card grid', () => {
  it('uses container-based columns with a minimum card width', () => {
    expect(source).toContain('grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))]');
  });
  it('has no viewport-breakpoint column counts', () => {
    expect(source).not.toMatch(/(?:min-\[\d+px\]|nav|sm|md|lg|xl):grid-cols-/);
  });
  it('lets grid items shrink', () => {
    expect(source).toMatch(/<li key=\{c\.slug\} className="min-w-0">/);
  });
});
