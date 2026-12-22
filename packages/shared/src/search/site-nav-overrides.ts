/**
 * Admin control over the header search's "Pages" results (hard rule 8; founder 2026-12-02). One whole-site document,
 * stored as the `settings` row `site.search_destinations` (repo `site-config.ts`), edited in Admin → Layout:
 * - `entries[id]`: a built-in destination hidden, retitled (English and/or Hindi) or given extra keywords;
 * - `custom[]`: up to 20 more destinations, each an internal path with both titles (hard rule 10) and keywords.
 * An empty document means the code registry (`site-nav.ts`) as it is. Cleaned on save and read again leniently on
 * every read, so a malformed row can never break the header. Pure, no Zod (the web reads it in Server Components and
 * the lazy palette chunk applies it).
 */
import {
  SITE_DESTINATIONS,
  adminSectionOf,
  isSafeInternalHref,
  normalizeNavText,
  type NavCandidate,
} from './site-nav';

export interface SearchNavEntryOverride {
  hidden?: boolean;
  titleEn?: string;
  titleHi?: string;
  keywords?: string[];
}

export interface SearchNavCustom {
  id: string;
  href: string;
  titleEn: string;
  titleHi: string;
  keywords: string[];
  hidden?: boolean;
}

export interface SearchNavOverrides {
  entries: Record<string, SearchNavEntryOverride>;
  custom: SearchNavCustom[];
}

export const EMPTY_SEARCH_NAV: SearchNavOverrides = { entries: {}, custom: [] };
export const SEARCH_NAV_TITLE_MAX = 60;
export const SEARCH_NAV_KEYWORD_MAX = 80;
export const SEARCH_NAV_KEYWORDS_MAX = 40;
export const SEARCH_NAV_CUSTOM_MAX = 20;
const CUSTOM_ID = /^[a-z][a-z0-9_]{1,30}$/u;

export type SearchNavProblem =
  'shape' | 'too_many' | 'custom_id' | 'custom_duplicate' | 'custom_href' | 'custom_title';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Plain one-line text: control and format characters dropped, spaces collapsed, trimmed; '' when too long. */
function cleanTitle(v: unknown): string {
  if (typeof v !== 'string') return '';
  const t = v
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  return Array.from(t).length > SEARCH_NAV_TITLE_MAX ? '' : t;
}

function cleanKeywords(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const k of v) {
    if (typeof k !== 'string') continue;
    const n = normalizeNavText(k);
    if (n === '' || Array.from(n).length > SEARCH_NAV_KEYWORD_MAX || out.includes(n)) continue;
    out.push(n);
    if (out.length === SEARCH_NAV_KEYWORDS_MAX) break;
  }
  return out;
}

const BUILT_IN = new Set(SITE_DESTINATIONS.map((d) => d.id));

/** Validate an admin document. Unknown built-in ids are dropped (a destination removed from the code). */
export function cleanSearchNavOverrides(
  raw: unknown,
): { ok: true; value: SearchNavOverrides } | { ok: false; problem: SearchNavProblem } {
  if (!isRecord(raw)) return { ok: false, problem: 'shape' };
  const entriesIn = raw.entries ?? {};
  const customIn = raw.custom ?? [];
  if (!isRecord(entriesIn) || !Array.isArray(customIn)) return { ok: false, problem: 'shape' };
  if (customIn.length > SEARCH_NAV_CUSTOM_MAX) return { ok: false, problem: 'too_many' };

  const entries: Record<string, SearchNavEntryOverride> = {};
  for (const [id, v] of Object.entries(entriesIn)) {
    if (!BUILT_IN.has(id) || !isRecord(v)) continue;
    const e: SearchNavEntryOverride = {};
    if (v.hidden === true || v.hidden === false) e.hidden = v.hidden;
    const en = cleanTitle(v.titleEn);
    const hi = cleanTitle(v.titleHi);
    if (en) e.titleEn = en;
    if (hi) e.titleHi = hi;
    const kw = cleanKeywords(v.keywords);
    if (kw.length) e.keywords = kw;
    if (Object.keys(e).length) entries[id] = e;
  }

  const custom: SearchNavCustom[] = [];
  for (const c of customIn) {
    if (!isRecord(c)) return { ok: false, problem: 'shape' };
    const id = typeof c.id === 'string' ? c.id : '';
    if (!CUSTOM_ID.test(id)) return { ok: false, problem: 'custom_id' };
    if (custom.some((x) => x.id === id)) return { ok: false, problem: 'custom_duplicate' };
    const href = typeof c.href === 'string' ? c.href.trim() : '';
    if (!isSafeInternalHref(href)) return { ok: false, problem: 'custom_href' };
    const titleEn = cleanTitle(c.titleEn);
    const titleHi = cleanTitle(c.titleHi);
    if (!titleEn || !titleHi) return { ok: false, problem: 'custom_title' };
    custom.push({
      id,
      href,
      titleEn,
      titleHi,
      keywords: cleanKeywords(c.keywords),
      ...(c.hidden === true ? { hidden: true } : {}),
    });
  }
  return { ok: true, value: { entries, custom } };
}

/** Lenient read of a stored document: anything that no longer validates is the empty document (the defaults). */
export function readSearchNavOverrides(raw: unknown): SearchNavOverrides {
  const r = cleanSearchNavOverrides(raw);
  return r.ok ? r.value : EMPTY_SEARCH_NAV;
}

/** Whether a link opens the staff console, in either language. */
const inConsole = (href: string): boolean => adminSectionOf(href.replace(/^\/hi(?=\/)/u, '')) !== null;

/**
 * One half of the document (founder 2026-12-22, the console does not exist for non-staff): `site` goes into the HTML of
 * every public page, `console` (retitled or hidden console pages, own links into it) only into the staff answer.
 */
export function searchNavPart(overrides: SearchNavOverrides, part: 'site' | 'console'): SearchNavOverrides {
  const wanted = part === 'console';
  const consoleIds = new Set(SITE_DESTINATIONS.filter((d) => inConsole(d.href)).map((d) => d.id));
  return {
    entries: Object.fromEntries(
      Object.entries(overrides.entries).filter(([id]) => consoleIds.has(id) === wanted),
    ),
    custom: overrides.custom.filter((c) => inConsole(c.href) === wanted),
  };
}

/** The id a custom destination carries in the palette and in analytics (never clashes with a built-in id). */
export const customNavId = (id: string): string => `custom_${id}`;

/**
 * The built-in candidates (titles already in the page's language) with the admin's document applied: hidden rows
 * dropped, titles replaced for this language, keywords added, custom rows appended.
 */
export function applySearchNavOverrides(
  candidates: readonly NavCandidate[],
  overrides: SearchNavOverrides,
  locale: string,
): NavCandidate[] {
  const hi = locale === 'hi';
  const out: NavCandidate[] = [];
  for (const c of candidates) {
    const o = overrides.entries[c.id];
    if (o?.hidden) continue;
    const title = (hi ? o?.titleHi : o?.titleEn) ?? c.title;
    out.push({ ...c, title, keywords: o?.keywords ? [...c.keywords, ...o.keywords] : c.keywords });
  }
  for (const c of overrides.custom) {
    if (c.hidden) continue;
    out.push({
      id: customNavId(c.id),
      href: c.href,
      title: hi ? c.titleHi : c.titleEn,
      // Both titles find it in either language.
      keywords: [...c.keywords, c.titleEn, c.titleHi],
    });
  }
  return out;
}
