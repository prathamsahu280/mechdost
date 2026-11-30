import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(join(__dirname, '..', 'src', 'components', 'account', 'account-area.tsx'), 'utf8');

// Speed pass 2026-11-30: the 384 px loading block was swapped for a shorter signed-out card, pulling the footer up
// (CLS 0.125 at 390 px, 0.073 at 1440). The signed-out view reserves at least the loading block's height.
describe('signed-out account does not shift the footer', () => {
  it('loading block and signed-out view share the same minimum height', () => {
    expect(src).toMatch(/skeleton h-96/);
    expect(src).toMatch(/<div className="min-h-96 space-y-8">/);
  });
});
