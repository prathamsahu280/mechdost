import type { AdminPanelSection } from '@mechdost/shared/admin-access';
import { matchDestinations, normalizeNavText } from '@mechdost/shared/site-nav';
import { panelsFor, type AdminAccessState } from './admin-nav-permissions';
import type { AdminPlace } from './admin-place';
import { ADMIN_HOME_ID, readAdminPages, readAdminSubItems } from './admin-search-items';
import type { AdminSection } from './sections';

/**
 * The search of the admin itself (Ctrl+K, founder 2026-12-25): every screen, tab, settings category and setting this
 * person may open, from the index the shop header's search uses (`GET /api/admin-search/<locale>`), matched by the same
 * matcher. Loaded when the box opens, so the admin's own first load stays as it was.
 *
 * What is listed follows the frame's access (`sectionsFor`, `panelsFor`): a tab whose rule asks for every city is not
 * offered to staff of one city. The API stays the boundary.
 */
export interface AdminIndex {
  /** Words per screen (`overview` included). */
  words: ReadonlyMap<string, readonly string[]>;
  items: ReturnType<typeof readAdminSubItems>;
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : [];

export function readAdminIndex(body: unknown): AdminIndex {
  const words = new Map<string, readonly string[]>();
  const raw =
    typeof body === 'object' && body !== null && 'pages' in body && Array.isArray(body.pages)
      ? (body.pages as readonly unknown[])
      : [];
  const known = new Map(readAdminPages(body).map((p) => [p.id, p.section]));
  for (const page of raw) {
    if (typeof page !== 'object' || page === null || !('id' in page) || !('keywords' in page)) continue;
    const section = page.id === ADMIN_HOME_ID ? 'overview' : known.get(String(page.id));
    if (section) words.set(section, strings(page.keywords));
  }
  return { words, items: readAdminSubItems(body) };
}

export async function loadAdminIndex(locale: string): Promise<AdminIndex | null> {
  try {
    const res = await fetch(`/api/admin-search/${locale}`);
    return res.ok ? readAdminIndex(await res.json()) : null;
  } catch {
    return null;
  }
}

const kindOf = (id: string): AdminPlace['kind'] =>
  id.includes('.tab.') ? 'tab' : id.startsWith('settings.cat.') ? 'category' : 'item';

/** The screens given by the frame, with their words, then everything inside them this person may open. */
export function buildAdminPlaces(
  screens: readonly AdminPlace[],
  index: AdminIndex,
  access: AdminAccessState,
): AdminPlace[] {
  const bySection = new Map<AdminSection, AdminPlace>(screens.map((s) => [s.section, s]));
  const panels = new Map<AdminPanelSection, readonly string[]>();
  const allowed = (section: AdminPanelSection, panel: string) => {
    const list = panels.get(section) ?? panelsFor(section, access);
    panels.set(section, list);
    return list.includes(panel);
  };
  return [
    ...screens.map((s) => ({ ...s, keywords: index.words.get(s.section) ?? s.keywords })),
    ...index.items.flatMap((item): AdminPlace[] => {
      const screen = bySection.get(item.section);
      if (!screen || (item.panel && !allowed(item.panel.section, item.panel.panel))) return [];
      return [
        {
          id: item.id,
          section: item.section,
          kind: kindOf(item.id),
          title: item.title,
          parent: screen.title,
          href: item.href,
          keywords: item.keywords,
        },
      ];
    }),
  ];
}

/** An equal match is decided by what the place is: a screen, then a tab, a settings category, one single setting. */
const WEIGHT: Record<AdminPlace['kind'], number> = { screen: 6, tab: 3, category: 2, item: -12 };
/** What a title that merely contains the typed letters is worth: under every match of a word. */
const CONTAINS = 50;
/** From here on a match is sure (the word itself), and weaker ones (a word that only looks alike) are noise beside it. */
const SURE = 90;
const WEAK = 75;
export const PALETTE_MAX = 12;

/**
 * The places a query points at, best first. The words are matched like in the shop's search (Hindi, Hinglish, typing
 * mistakes, half words); the letters inside a title still find it as they did before.
 */
export function findPlaces(query: string, places: readonly AdminPlace[], limit = PALETTE_MAX): AdminPlace[] {
  const typed = normalizeNavText(query);
  if (typed === '') return [];
  const scores = new Map(
    matchDestinations(query, places, places.length, false).map((m) => [m.id, m.score] as const),
  );
  const floor = Math.max(0, ...scores.values()) >= SURE ? WEAK : 0;
  return places
    .map((place, at) => {
      const full = normalizeNavText(`${place.parent ?? ''} ${place.title}`);
      const word = scores.get(place.id) ?? 0;
      const score = word > 0 && word >= floor ? word : full.includes(typed) ? CONTAINS : 0;
      return { place, at, score: score === 0 ? 0 : score + WEIGHT[place.kind] };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .slice(0, limit)
    .map((x) => x.place);
}
