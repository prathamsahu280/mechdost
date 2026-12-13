/**
 * Founder 2026-12-10: "when i click on the wishlist heart why the fuck does it show a right tick over that" and "the
 * orange highlight thing thats there on the input boxes please remove it from everywhere".
 * Source-level guards: the heart has no tick, text fields take the neutral focus ring (visible, >= 3:1 in both themes),
 * and no field class string asks for an orange focus style.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(__dirname, '..', 'src');
const read = (rel: string) => readFileSync(join(src, rel), 'utf8');
const tokens = readFileSync(join(__dirname, '..', '..', '..', 'packages', 'ui', 'src', 'tokens.css'), 'utf8');
const globals = read('app/[locale]/globals.css').replaceAll('\r\n', '\n');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx|ts)$/.test(p) ? [p] : [];
  });
}

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

describe('wishlist heart', () => {
  const heart = read('components/catalogue/wishlist-heart.tsx');
  it('renders no save tick, check mark or overlay', () => {
    expect(heart).not.toMatch(/save-tick|SaveTick|useSaveTick|TickIcon|data-save-state|\bCheck\b/);
  });
  it('only fills the heart when saved', () => {
    expect(heart).toMatch(/fill-accent/);
  });
});

describe('text fields take a neutral focus ring', () => {
  it('the global rule removes every highlight from input, textarea, select and the text roles (founder 2026-12-10)', () => {
    const at = globals.indexOf('just remove the highlighter on the input box completely');
    expect(at).toBeGreaterThan(0);
    const rule = globals.slice(globals.lastIndexOf('html\n  :is(', at), at + 800);
    for (const sel of ['input:not(', 'textarea', 'select', "[role='combobox']", "[role='searchbox']"])
      expect(rule).toContain(sel);
    expect(rule).toMatch(/:focus-visible/);
    expect(rule).toMatch(/outline: none !important/);
  });

  it('a focused text field turns its border ink, invalid or not (2026-12-13)', () => {
    expect(globals).toMatch(/:focus-visible \{\n\s*border-color: var\(--color-focus-field\) !important;/);
  });

  it('the field ring is neutral ink with at least 3:1 on the field and page in both themes', () => {
    const light = /--color-focus-field:\s*(#[0-9a-f]{6})/i.exec(tokens)?.[1] ?? '';
    const dark =
      /:root\[data-theme='dark'\][^}]*--color-focus-field:\s*(#[0-9a-f]{6})/is.exec(tokens)?.[1] ?? '';
    expect(light).toBe('#101f34');
    expect(dark).toBe('#e8eef5');
    expect(ratio(light, '#ffffff')).toBeGreaterThanOrEqual(3);
    expect(ratio(dark, '#0a1424')).toBeGreaterThanOrEqual(3);
    expect(ratio(dark, '#101d31')).toBeGreaterThanOrEqual(3);
  });

  it('no text-field class string asks for an orange focus style', () => {
    const offenders: string[] = [];
    for (const file of files(src)) {
      const rel = file.slice(src.length + 1).replaceAll('\\', '/');
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          const fieldLike =
            line.includes('border-input-border') &&
            /w-full|rounded-input/.test(line) &&
            !/press|has-checked|<button|peer-/.test(line);
          if (
            fieldLike &&
            /(focus|focus-visible|focus-within):(outline-focus|ring-accent|border-accent)/.test(line)
          )
            offenders.push(`${rel}:${String(i + 1)}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});
