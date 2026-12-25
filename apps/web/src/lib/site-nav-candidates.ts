import {
  ADMIN_SECTION_PHRASES,
  SITE_DESTINATIONS,
  adminSectionOf,
  canSeeDestination,
  destinationAudience,
  type NavCandidate,
  type NavIcon,
  type NavRole,
} from '@mechdost/shared/site-nav';
import { applySearchNavOverrides, type SearchNavOverrides } from '@mechdost/shared/site-nav-overrides';
import { ADMIN_PANEL_ACCESS, meets, type AdminRules } from '@mechdost/shared/admin-access';
import type { SearchPage } from '@/components/site/search-data';
import type { AdminSubItem } from './admin-search-index';
import { SECTION_ACCESS } from './admin-nav-permissions';

/**
 * Which pages the header search may offer this person, and how (founder 2026-12-02: "the search needs to be role aware
 * too"). Pure, so every role is unit-tested (`test/site-nav-candidates.test.ts`); used only by the lazy palette.
 * - guests: public pages, sign in, every application; account pages are offered **through sign in** (the row opens
 *   `/login?next=…`), so "where is my order" still leads somewhere (Q-SEARCH-4);
 * - signed in: account pages, the bell, application status; never sign in;
 * - shop / workshop / delivery partners: their own portal pages only;
 * - staff: the admin sections one of their permissions opens (`SECTION_ACCESS`, the shared table the API tests hold equal to the guards),
 *   checked on the final path, so an admin-added link into `/admin/…` obeys it too. `permissions` is `'all'` in the
 *   demo build (no API), `null` while unknown (no admin section is offered then).
 * The API remains the boundary; this only decides what is listed.
 */
export interface NavViewer {
  role: NavRole | null;
  permissions: readonly string[] | 'all' | null;
  /** The permissions held for every city; left out by an older API (then each one counts, and the API refuses). */
  allCities?: readonly string[] | undefined;
}

export interface BuiltCandidate extends NavCandidate {
  subtitle: string | null;
  icon: NavIcon;
  /** A guest reaches this page through sign in. */
  viaSignIn: boolean;
}

const BY_ID = new Map(SITE_DESTINATIONS.map((d) => [d.id, d]));

/** The shared table's rules for this person, "every city" included: a tab they may not open would show another one. */
function allowed(rules: AdminRules, { permissions, allCities }: NavViewer): boolean {
  if (rules === null || permissions === 'all') return true;
  return permissions !== null && meets(rules, { permissions, allCities: allCities ?? permissions });
}

function sectionAllowed(section: string, viewer: NavViewer): boolean {
  if (!(section in SECTION_ACCESS)) return false;
  // The one shared table (audit batch B): a section opens when any of its rules is met.
  return allowed(SECTION_ACCESS[section as keyof typeof SECTION_ACCESS], viewer);
}

export function buildNavCandidates(
  pages: readonly SearchPage[],
  overrides: SearchNavOverrides,
  locale: string,
  viewer: NavViewer,
): BuiltCandidate[] {
  const base: NavCandidate[] = pages.flatMap((p) => {
    if (p.section)
      return [
        {
          id: p.id,
          href: `/admin/${p.section}`,
          title: p.title,
          keywords: ADMIN_SECTION_PHRASES[p.section] ?? [p.section.replace(/_/gu, ' ')],
        },
      ];
    const d = BY_ID.get(p.id);
    return d ? [{ id: d.id, href: d.href, title: p.title, keywords: d.keywords }] : [];
  });
  const subtitle = new Map(pages.map((p) => [p.id, p.subtitle ?? null]));
  return applySearchNavOverrides(base, overrides, locale).flatMap((c): BuiltCandidate[] => {
    const section = adminSectionOf(c.href);
    let viaSignIn = false;
    if (section !== null) {
      if (viewer.role !== 'admin' || !sectionAllowed(section, viewer)) return [];
    } else if (!canSeeDestination(c.href, viewer.role)) {
      if (viewer.role !== null || destinationAudience(c.href) !== 'signedIn') return [];
      viaSignIn = true;
    }
    const icon = BY_ID.get(c.id)?.icon ?? (section !== null ? 'layout-dashboard' : 'link');
    return [{ ...c, subtitle: subtitle.get(c.id) ?? null, icon, viaSignIn }];
  });
}

/** An item inside an admin page, offered under its section (founder 2026-12-06). */
export interface SubCandidate extends NavCandidate {
  /** The section's title as offered (the admin's rename applies): the row reads "Section › Item". */
  parent: string;
  /** The section's destination id (`admin_<section>`), for `search_nav_selected.dest`. */
  dest: string;
  /** The item's code, for `search_nav_selected.sub`. */
  sub: string;
}

function panelAllowed(panel: AdminSubItem['panel'], viewer: NavViewer): boolean {
  if (!panel) return true;
  const rules = (ADMIN_PANEL_ACCESS[panel.section] as Record<string, AdminRules | undefined>)[panel.panel];
  return viewer.permissions === 'all' || (rules !== undefined && allowed(rules, viewer));
}

/**
 * The sub-items this person may open: only under a built-in admin section that survived `buildNavCandidates` (so the
 * section's permission, the build's section list and the admin's hide/rename all apply), and for a tab with its own
 * rule, that rule too. Staff only, like the sections.
 */
export function buildSubCandidates(
  items: readonly AdminSubItem[],
  sections: readonly BuiltCandidate[],
  viewer: NavViewer,
): SubCandidate[] {
  if (viewer.role !== 'admin') return [];
  const parents = new Map(
    sections.flatMap((c) => {
      const section = c.id.startsWith('admin_') ? adminSectionOf(c.href) : null;
      return section === null ? [] : [[section, c] as const];
    }),
  );
  return items.flatMap((item): SubCandidate[] => {
    const parent = parents.get(item.section);
    if (!parent || !panelAllowed(item.panel, viewer)) return [];
    return [
      {
        id: `sub:${item.id}`,
        href: item.href,
        title: item.title,
        keywords: item.keywords,
        parent: parent.title,
        dest: parent.id,
        sub: item.id,
      },
    ];
  });
}
