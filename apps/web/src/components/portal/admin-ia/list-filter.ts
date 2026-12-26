/** Pure helpers for the list filter bar (admin IA proposal): which rows to hide for a typed text. */

/** localStorage key prefix of the saved chip flags (`<prefix><pageKey>`); sign-out removes every key with it. */
export const FILTER_STORAGE_PREFIX = 'md-admin-filters:';

/**
 * What is saved for a list: the chip flags only, one staff member's preference. The typed search is never saved: it can
 * be a customer's name or an id, and a shared device must not keep it (security review 2026-12-15).
 */
export function storedFilters(state: { flags: readonly string[] }): string {
  return JSON.stringify({ flags: state.flags });
}

/** Reads a saved value: only allowed flags; a `query` in an old value is ignored. */
export function parseStoredFilters(
  raw: string | null,
  allowed: readonly string[],
): { query: string; flags: string[] } {
  const empty = { query: '', flags: [] as string[] };
  if (!raw) return empty;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return empty;
    const flags = (v as { flags?: unknown }).flags;
    return {
      query: '',
      flags: Array.isArray(flags)
        ? flags.filter((f): f is string => typeof f === 'string' && allowed.includes(f))
        : [],
    };
  } catch {
    return empty;
  }
}
export function matchesFilter(text: string, query: string): boolean {
  const words = query.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = text.normalize('NFC').toLowerCase();
  return words.every((w) => hay.includes(w));
}

/**
 * The outermost list rows of the section (cards, table rows, templates), not the rows inside a card. Nothing inside
 * `data-list-whole`: a report whose rows and notes are read together, where cutting after eight would hide numbers. Nothing in a
 * `hidden` box either: the Mechanic Network keeps its settings mounted there, and their rows are not on the page.
 */
export function listRows(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('li')].filter(
    (li) =>
      !li.parentElement?.closest('li') &&
      !li.closest('nav, header, dialog, [role=tablist], [role=listbox], [data-list-whole], [hidden]') &&
      !hiddenByPanel(li),
  );
}

/** A row inside a part (tab) that is not the shown one. Rows the filter hid itself carry `data-ia-filtered`. */
function hiddenByPanel(el: HTMLElement): boolean {
  for (let n: HTMLElement | null = el.parentElement; n; n = n.parentElement) {
    if (n.style.display === 'none') return true;
    if (n.hasAttribute('data-portal-section')) return false;
  }
  return false;
}

/** Rows of 44 px and more that stand under the header in a window 575 px high: a longer list gets the interim filter row. */
export const LIST_FITS = 8;

/** The interim filter row stands over a list that is longer than the window shows, and stays while something is typed. */
export const filterBarStands = (rows: number, query: string): boolean => rows > LIST_FITS || query !== '';

/**
 * Sections that carry their own real filter bar, table and side panel (spec 08 "Admin shell"): the interim DOM
 * text-filter row (search, "Show all") is not rendered for them. Refunds and Support use the API screens only (real sign-in). A section with
 * several parts (`?tab=`) drops the layer only on the part that carries the list; with fewer than two parts the part is
 * `null` and the list is the page.
 */
export function hasOwnListFilters(section: string, signedIn: boolean, part: string | null): boolean {
  if (['refunds', 'support', 'orders', 'services'].includes(section)) return signedIn;
  if (section === 'roadside') return part !== 'settings';
  if (section === 'partners') return signedIn && (part === null || part === 'list');
  if (section === 'catalogue') return signedIn && (part === null || part === 'products');
  if (section === 'coins') return signedIn;
  if (section === 'customers') return signedIn && part !== 'cod';
  return false;
}

/**
 * Screens that show a report, a form or an editor: nothing there is a list a person would filter by "name, code or
 * phone", and cutting after eight rows hid numbers, settings and the sections of a page (founder 2026-12-25; the Mechanic
 * Network's settings said "Show all (16)", and a meter the search jumped to was not on the page). `true` = the whole
 * screen, otherwise its parts.
 */
const NO_LIST: Readonly<Partial<Record<string, true | readonly (string | null)[]>>> = {
  analytics: true,
  usage: true,
  ai_cost: true,
  exports: true,
  account: true,
  settings: true,
  // Its own form asks the server (who, what, when, which record): a second box over the loaded rows found less than it says.
  audit: true,
  // Without tabs (the demo store) the screen is the home form itself.
  layout: ['home', null],
  content: ['policies'],
  partners: ['agreement'],
  roadside: ['settings'],
};

/** The Mechanic Network's console: its places are cards, forms and figures, but for two plain lists. */
const NETWORK_LISTS: readonly (string | null)[] = ['names', 'audit'];

/** `part` is the open tab; in the Mechanic Network the place of its console (`?section=`). */
export function hasListToFilter(section: string, part: string | null): boolean {
  if (section === 'ustaad') return NETWORK_LISTS.includes(part);
  const none = NO_LIST[section];
  return none === undefined || (none !== true && !none.includes(part));
}
