import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LocalityList } from '@mechdost/shared/geo-api';
import { isAreaQuery, latinKey, localityQueryKeys } from '@mechdost/shared/locality';
import { AREA_TEXT_MAX, moveHighlight, optionParts, readPinField } from '@/lib/geo/area-input';

/** The PIN-or-area field (decision 2026-12-13): numbers behave as before, letters search by area name. */
describe('what a keystroke means', () => {
  it('digits stay a PIN exactly as before: non-digits dropped, six at most', () => {
    expect(readPinField('492014', true)).toEqual({ mode: 'pin', pin: '492014' });
    expect(readPinField('4920145678', true)).toEqual({ mode: 'pin', pin: '492014' });
    expect(readPinField('', true)).toEqual({ mode: 'pin', pin: '' });
    expect(readPinField('49 20', true)).toEqual({ mode: 'pin', pin: '4920' });
  });

  it('a letter makes it an area name, English or Hindi, capped at 40', () => {
    expect(readPinField('mowa', true)).toEqual({ mode: 'area', text: 'mowa' });
    expect(readPinField('मोवा', true)).toEqual({ mode: 'area', text: 'मोवा' });
    expect(readPinField('a'.repeat(80), true)).toEqual({ mode: 'area', text: 'a'.repeat(AREA_TEXT_MAX) });
  });

  it('without an API (browser demo) letters are dropped as before', () => {
    expect(readPinField('mowa492', false)).toEqual({ mode: 'pin', pin: '492' });
  });

  it('shared folding: "Mova" and "Mowa" meet; one letter is too short to search', () => {
    expect(latinKey('Mowa')).toBe(latinKey('mova'));
    expect(localityQueryKeys('m')).toBeNull();
    expect(localityQueryKeys('mo')?.key).toBe('mo');
    expect(isAreaQuery('492')).toBe(false);
  });
});

describe('keyboard highlight', () => {
  it('moves down and up and wraps around', () => {
    expect(moveHighlight(-1, 'ArrowDown', 3)).toBe(0);
    expect(moveHighlight(2, 'ArrowDown', 3)).toBe(0);
    expect(moveHighlight(-1, 'ArrowUp', 3)).toBe(2);
    expect(moveHighlight(0, 'ArrowUp', 3)).toBe(2);
    expect(moveHighlight(1, 'ArrowUp', 3)).toBe(0);
    expect(moveHighlight(0, 'ArrowDown', 0)).toBe(-1);
  });
});

describe('how a suggestion reads', () => {
  it('"Mowa · 492014 (Saddu)": the place is dropped when it repeats the name', () => {
    expect(optionParts({ name: 'Mowa', pincode: '492014', place: 'Saddu' })).toEqual({
      name: 'Mowa',
      pin: '492014',
      place: 'Saddu',
    });
    expect(optionParts({ name: 'Saddu', pincode: '492014', place: 'Saddu' }).place).toBeNull();
    expect(optionParts({ name: 'Kota', pincode: '492013', place: null }).place).toBeNull();
  });

  it('the answer schema accepts the API shape and refuses a bad kind', () => {
    const ok = {
      results: [
        {
          id: 'x',
          name: 'Mowa',
          pincode: '492014',
          place: 'Saddu',
          district: null,
          kind: 'alias',
          delivery: 'local',
          roadside: true,
        },
      ],
    };
    expect(LocalityList.safeParse(ok).success).toBe(true);
    expect(LocalityList.safeParse({ results: [{ ...ok.results[0], kind: 'street' }] }).success).toBe(false);
  });
});

describe('English and Hindi strings', () => {
  const load = (l: string) =>
    JSON.parse(
      readFileSync(
        fileURLToPath(new URL(`../../../packages/shared/src/i18n/${l}.json`, import.meta.url)),
        'utf8',
      ),
    ) as { areaSearch: Record<string, string> };
  it('every key exists in both languages, Hindi has Devanagari, placeholders match, no ticks', () => {
    const en = load('en').areaSearch;
    const hi = load('hi').areaSearch;
    expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort());
    for (const k of Object.keys(en)) {
      if (k !== 'option' && k !== 'optionPlace') expect(hi[k]).toMatch(/[\u0900-\u097F]/);
      expect([...(hi[k] ?? '').matchAll(/\{(\w+)/g)].map((m) => m[1]).sort()).toEqual(
        [...(en[k] ?? '').matchAll(/\{(\w+)/g)].map((m) => m[1]).sort(),
      );
      expect(`${en[k] ?? ''}${hi[k] ?? ''}`).not.toMatch(/[✓✔☑]/);
    }
  });
});

describe('pages that carry the PIN field also carry its strings', () => {
  // Bug found by the API-mode build (2026-12-13): pages pick their message namespaces, and MISSING_MESSAGE areaSearch
  // appeared on every page that has the address form. Any page listing `addressForm` must list `areaSearch` too.
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : [],
    );
  it('every page or layout with addressForm, finder (workshop finder) or the roadside request lists areaSearch', () => {
    const root = fileURLToPath(new URL('../src/app', import.meta.url));
    const missing = walk(root).filter((f) => {
      const src = readFileSync(f, 'utf8');
      const needs =
        src.includes("'addressForm'") || src.includes('<RoadsideRequest') || src.includes('<WorkshopFinder');
      return needs && !src.includes("'areaSearch'");
    });
    expect(missing).toEqual([]);
  });
});

describe('a picked area never locks the PIN (founder 2026-12-13)', () => {
  const src = readFileSync(
    fileURLToPath(new URL('../src/components/ui/pin-area-input.tsx', import.meta.url)),
    'utf8',
  );
  const changeFn = src.slice(src.indexOf('function change('), src.indexOf('function pick('));
  const pinBranch = changeFn.slice(0, changeFn.indexOf("if (next.mode === 'pin')") + 200);

  it('picking an area keeps its name shown under the field', () => {
    expect(src).toContain('setArea(hit.name)');
    expect(src).toContain("t('areaKept', { name: area })");
  });

  it('typing new PIN digits after a pick keeps the area name; only a new area name replaces it', () => {
    const digits = pinBranch.slice(
      pinBranch.indexOf("if (next.mode === 'pin')"),
      pinBranch.indexOf('return;') + 7,
    );
    expect(digits).not.toContain('setArea');
    expect(changeFn.slice(changeFn.indexOf('setTextKeys(true)'))).toContain('setArea(null)');
  });

  it('the PIN input itself is never read-only or disabled', () => {
    expect(src).not.toMatch(/\breadOnly\b/);
    expect(src).not.toMatch(/\bdisabled=/);
  });
});

describe('the keyboard (T) button stays inside the field (founder 2026-12-21: "goes off the input box")', () => {
  const src = readFileSync(
    join(fileURLToPath(new URL('.', import.meta.url)), '../src/components/ui/pin-area-input.tsx'),
    'utf8',
  );
  it('the button is centred on a box that holds only the input and itself, not the area line below', () => {
    const box = src.indexOf('<div className="relative flex">\n        <input');
    const button = src.indexOf('<Type aria-hidden');
    const close = src.indexOf('</div>', button);
    const areaLine = src.indexOf('data-pin-area');
    expect(box).toBeGreaterThan(-1);
    expect(button).toBeGreaterThan(box);
    expect(areaLine).toBeGreaterThan(close);
  });
});
