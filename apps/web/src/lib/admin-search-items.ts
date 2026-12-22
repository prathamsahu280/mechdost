import { adminSectionOf, isSafeInternalHref } from '@mechdost/shared/site-nav';
import { ADMIN_PANEL_ACCESS, type AdminPanelSection } from '@mechdost/shared/admin-access';
import type { AdminSubItem } from './admin-search-index';
import { ALL_ADMIN_SECTIONS } from './sections';
import type { SearchPage } from '@/components/site/search-data';

/** What `GET /api/admin-search/<locale>` answers, per item (`lib/admin-search-index.ts`). */
export type AdminSubItemDto = AdminSubItem;

/** The console's own first page in the site registry (`SITE_DESTINATIONS`). */
export const ADMIN_HOME_ID = 'admin_console';

const MAX_ITEMS = 1000;
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/u;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isPanelSection = (s: unknown): s is AdminPanelSection =>
  typeof s === 'string' && Object.hasOwn(ADMIN_PANEL_ACCESS, s);

function item(v: unknown): AdminSubItemDto[] {
  if (!isRecord(v)) return [];
  const { id, section, href, title, keywords, panel } = v;
  const known = ALL_ADMIN_SECTIONS.find((s) => s === section);
  if (typeof id !== 'string' || !ID.test(id) || known === undefined) return [];
  if (typeof href !== 'string' || adminSectionOf(href) !== known || !isSafeInternalHref(href)) return [];
  if (typeof title !== 'string' || title === '') return [];
  const words = Array.isArray(keywords) ? keywords.filter((k): k is string => typeof k === 'string') : [];
  const out: AdminSubItemDto = { id, section: known, href, title, keywords: words };
  if (panel !== undefined) {
    if (!isRecord(panel) || !isPanelSection(panel.section) || typeof panel.panel !== 'string') return [];
    out.panel = { section: panel.section, panel: panel.panel };
  }
  return [out];
}

/**
 * The static index, checked by hand (the palette's chunk carries no Zod): anything malformed is dropped, never
 * trusted, and a link must stay inside its own admin section.
 */
export function readAdminSubItems(body: unknown): AdminSubItemDto[] {
  if (!isRecord(body) || !Array.isArray(body.items)) return [];
  return body.items.slice(0, MAX_ITEMS).flatMap(item);
}

/** The console's sections for staff, from the same answer; a section this build does not know is dropped. */
export function readAdminPages(body: unknown): SearchPage[] {
  if (!isRecord(body) || !Array.isArray(body.pages)) return [];
  return body.pages.slice(0, MAX_ITEMS).flatMap((v: unknown): SearchPage[] => {
    if (!isRecord(v) || typeof v.title !== 'string' || v.title === '') return [];
    if (v.id === ADMIN_HOME_ID) return [{ id: ADMIN_HOME_ID, title: v.title }];
    const section = ALL_ADMIN_SECTIONS.find((s) => s === v.section);
    return section ? [{ id: `admin_${section}`, title: v.title, section }] : [];
  });
}
