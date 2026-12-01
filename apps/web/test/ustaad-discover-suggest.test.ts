import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildOptions,
  comboReducer,
  comboStart,
  splitMatch,
  type ComboState,
} from '../src/lib/ustaad/suggest';

const member = (id: string) => ({
  id,
  handle: `h${id}`,
  displayName: `Name ${id}`,
  displayNameHi: null,
  level: 'pakka' as const,
  verified: false,
  areaLabel: 'Pandri',
  areaLabelHi: null,
  photoMediaId: null,
  topSpeciality: null,
});

describe('Discover autocomplete: options', () => {
  it('lists members, work words, tags, and always "See all results" last', () => {
    const o = buildOptions({
      members: [member('1'), member('2')],
      capped: false,
      works: ['battery'],
      tags: [{ slug: 'a', nameEn: 'A', nameHi: 'ए' }],
    });
    expect(o.map((x) => x.kind)).toEqual(['member', 'member', 'work', 'tag', 'all']);
    expect(new Set(o.map((x) => x.key)).size).toBe(o.length);
  });
  it('has only "See all results" before any answer', () => {
    expect(buildOptions(null).map((x) => x.kind)).toEqual(['all']);
  });
});

describe('Discover autocomplete: combobox keyboard (WAI-ARIA)', () => {
  const open: ComboState = { open: true, active: -1 };
  it('typing opens from two characters and resets the highlight; one character closes', () => {
    expect(comboReducer(comboStart, { type: 'typed', long: true })).toEqual(open);
    expect(comboReducer({ open: true, active: 2 }, { type: 'typed', long: true })).toEqual(open);
    expect(comboReducer({ open: true, active: 2 }, { type: 'typed', long: false })).toEqual(comboStart);
  });
  it('ArrowDown opens on the first row, then moves down and wraps', () => {
    let s = comboReducer(comboStart, { type: 'down', count: 3 });
    expect(s).toEqual({ open: true, active: 0 });
    s = comboReducer(s, { type: 'down', count: 3 });
    s = comboReducer(s, { type: 'down', count: 3 });
    expect(s.active).toBe(2);
    expect(comboReducer(s, { type: 'down', count: 3 }).active).toBe(0);
  });
  it('ArrowUp opens on the last row, then moves up and wraps', () => {
    let s = comboReducer(comboStart, { type: 'up', count: 3 });
    expect(s).toEqual({ open: true, active: 2 });
    s = comboReducer({ open: true, active: 0 }, { type: 'up', count: 3 });
    expect(s.active).toBe(2);
    expect(comboReducer({ open: true, active: 2 }, { type: 'up', count: 3 }).active).toBe(1);
  });
  it('Home and End jump while open; Escape and close empty the state', () => {
    expect(comboReducer({ open: true, active: 1 }, { type: 'home', count: 4 }).active).toBe(0);
    expect(comboReducer({ open: true, active: 1 }, { type: 'end', count: 4 }).active).toBe(3);
    expect(comboReducer({ open: true, active: 1 }, { type: 'escape' })).toEqual(comboStart);
    expect(comboReducer({ open: true, active: 1 }, { type: 'close' })).toEqual(comboStart);
  });
  it('a shorter answer drops a highlight that no longer exists; hover only works while open', () => {
    expect(comboReducer({ open: true, active: 5 }, { type: 'results', count: 3 }).active).toBe(-1);
    expect(comboReducer({ open: true, active: 1 }, { type: 'results', count: 3 }).active).toBe(1);
    expect(comboReducer(comboStart, { type: 'hover', index: 2 })).toEqual(comboStart);
    expect(comboReducer(open, { type: 'hover', index: 2 }).active).toBe(2);
  });
});

describe('Discover autocomplete: highlight', () => {
  it('marks the typed part, ignoring case, in either script', () => {
    expect(splitMatch('Suresh Sahu', 'ESH')).toEqual({ before: 'Sur', match: 'esh', after: ' Sahu' });
    expect(splitMatch('रमेश वर्मा', 'वर्')).toEqual({ before: 'रमेश ', match: 'वर्', after: 'मा' });
  });
  it('shows the name plain when the typing is not inside it (sound-alike or typo match)', () => {
    expect(splitMatch('रमेश वर्मा', 'ramesh')).toEqual({ before: 'रमेश वर्मा', match: '', after: '' });
  });
});

describe('Discover autocomplete: strings and screen wiring', () => {
  const root = resolve(__dirname, '../../..');
  const json = (l: 'en' | 'hi') =>
    JSON.parse(readFileSync(resolve(root, `packages/shared/src/i18n/${l}.json`), 'utf8')) as {
      ustaad: { discover: Record<string, string> };
    };
  it('every suggestion string exists in English and Hindi', () => {
    const keys = Object.keys(json('en').ustaad.discover).filter((k) => k.startsWith('suggest'));
    expect(keys.length).toBeGreaterThan(8);
    for (const k of keys) expect(json('hi').ustaad.discover[k], k).toBeTruthy();
  });
  it('the Discover search field is the combobox and keeps the form submit', () => {
    const view = readFileSync(
      resolve(__dirname, '../src/components/ustaad/discover/discover-view.tsx'),
      'utf8',
    );
    expect(view).toContain('SuggestInput');
    const box = readFileSync(resolve(__dirname, '../src/components/ustaad/discover/suggest-box.tsx'), 'utf8');
    for (const must of [
      'role="combobox"',
      'aria-expanded',
      'aria-controls',
      'aria-activedescendant',
      'aria-autocomplete="list"',
      'role="listbox"',
      'role="option"',
      'suggestCapped',
      'ustaad_discover_suggest_shown',
      'ustaad_discover_suggest_picked',
    ])
      expect(box, must).toContain(must);
  });
});
