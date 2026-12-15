import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The compact admin density shrinks card padding. The UI audit's `c-spacing` rule needs every padding on the 4 px
 * grid, so a compact value like 0.625rem (10 px) fails API-ADM-POLICIES at 390 px. Read from globals.css.
 */
const css = readFileSync(join(__dirname, '../src/app/[locale]/globals.css'), 'utf8');

describe('admin compact density padding', () => {
  it('uses only multiples of 4 px', () => {
    const rule = /\[data-ia-density='compact'\][^{]*\.p-4[^{]*\{([^}]*)\}/.exec(css);
    expect(rule).not.toBeNull();
    const rem = /padding:\s*([\d.]+)rem/.exec(rule?.[1] ?? '');
    expect(rem).not.toBeNull();
    const px = Number(rem?.[1]) * 16;
    expect(px % 4).toBe(0);
  });
});
