/**
 * Discover autocomplete, the parts that are plain logic (founder 2026-12-01: "the discover section search for
 * mechanics should have autocomplete too"): the WAI-ARIA combobox keyboard state, the option list and the highlight.
 * No React, no network: the component in `components/ustaad/discover/suggest-box.tsx` wires them to the screen.
 */
import type { DiscoverSuggest } from '@mechdost/shared/ustaad/dto/discover';

/** Suggestions start from this many characters (the full search needs the same). */
export const SUGGEST_MIN_CHARS = 2;
/** Wait this long after the last keystroke before asking the API. */
export const SUGGEST_DEBOUNCE_MS = 200;

export type SuggestOption =
  | { kind: 'member'; key: string; member: DiscoverSuggest['members'][number] }
  | { kind: 'work'; key: string; code: DiscoverSuggest['works'][number] }
  | { kind: 'tag'; key: string; tag: DiscoverSuggest['tags'][number] }
  | { kind: 'all'; key: string };

/** Members first, then work words, then tags, and always "See all results" last (it runs the full search). */
export function buildOptions(data: DiscoverSuggest | null): SuggestOption[] {
  const out: SuggestOption[] = [];
  for (const member of data?.members ?? []) out.push({ kind: 'member', key: `m-${member.id}`, member });
  for (const code of data?.works ?? []) out.push({ kind: 'work', key: `w-${code}`, code });
  for (const tag of data?.tags ?? []) out.push({ kind: 'tag', key: `t-${tag.slug}`, tag });
  out.push({ kind: 'all', key: 'all' });
  return out;
}

export interface ComboState {
  open: boolean;
  /** Index of the highlighted option, -1 while focus is only in the text field. */
  active: number;
}
export const comboStart: ComboState = { open: false, active: -1 };

export type ComboEvent =
  | { type: 'typed'; long: boolean }
  | { type: 'down'; count: number }
  | { type: 'up'; count: number }
  | { type: 'home'; count: number }
  | { type: 'end'; count: number }
  | { type: 'hover'; index: number }
  | { type: 'results'; count: number }
  | { type: 'escape' }
  | { type: 'close' };

/**
 * The combobox keyboard model: ArrowDown opens and moves down (wraps), ArrowUp moves up (wraps), Escape closes (the
 * typed text stays), typing resets the highlight (Enter then runs the plain search), a new answer with fewer rows
 * drops a highlight that no longer exists. `count` is the number of options including "See all results".
 */
export function comboReducer(state: ComboState, e: ComboEvent): ComboState {
  switch (e.type) {
    case 'typed':
      return { open: e.long, active: -1 };
    case 'down':
      if (e.count === 0) return state;
      return { open: true, active: state.open ? (state.active + 1) % e.count : 0 };
    case 'up':
      if (e.count === 0) return state;
      return { open: true, active: state.open && state.active > 0 ? state.active - 1 : e.count - 1 };
    case 'home':
      return state.open && e.count > 0 ? { ...state, active: 0 } : state;
    case 'end':
      return state.open && e.count > 0 ? { ...state, active: e.count - 1 } : state;
    case 'hover':
      return state.open ? { ...state, active: e.index } : state;
    case 'results':
      return state.active >= e.count ? { ...state, active: -1 } : state;
    case 'escape':
    case 'close':
      return comboStart;
  }
}

/** Splits `text` around the first case-insensitive occurrence of `typed` (for the bold highlight). */
export function splitMatch(text: string, typed: string): { before: string; match: string; after: string } {
  const needle = typed.normalize('NFC').trim().toLowerCase();
  const hay = text.normalize('NFC');
  const lower = hay.toLowerCase();
  const at = needle ? lower.indexOf(needle) : -1;
  // Lower-casing can change the length of rare characters: then do not guess, show the name plain.
  if (at < 0 || lower.length !== hay.length) return { before: hay, match: '', after: '' };
  return {
    before: hay.slice(0, at),
    match: hay.slice(at, at + needle.length),
    after: hay.slice(at + needle.length),
  };
}
