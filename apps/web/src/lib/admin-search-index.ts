import type { AdminPanelSection } from '@mechdost/shared/admin-access';
import { OPS_MONITORS, OPS_MONITOR_CODES } from '@mechdost/shared/ops-alerts';
import { SETTING_KEYS } from '@mechdost/shared/settings';
import { USAGE_METRICS, USAGE_METRIC_CODES } from '@mechdost/shared/usage';
import { adminAnchor } from './admin-anchors';
import { ADMIN_CATEGORY_WORDS, ADMIN_SECTION_WORDS, ADMIN_TAB_PLACES } from './admin-search-places';
import { SETTING_LABEL } from './admin-setting-labels';
import { SETTINGS_CATEGORY_IDS, categoryOfKey } from './admin-settings-registry';
import type { AdminSection } from './sections';

/**
 * Items INSIDE admin pages for the header search (founder 2026-12-06: "under usage and limits there's 'Resend emails
 * this month' — if I search that it doesn't work"). Generated from the registries, so a new meter, monitor, setting or
 * tab is found without touching this file: Usage & limits (every `OPS_MONITORS` check and `USAGE_METRICS` meter),
 * Settings (every category and, with the API, every operational setting) and every tab of every screen, the sections of
 * the Mechanic Network console included (`ADMIN_TAB_PLACES`, founder 2026-12-25). Titles come from the locale files (hard rule 10); the other language's title is a
 * keyword, so an English name still finds the item on `/hi`.
 *
 * Server only (the route `app/api/admin-search/[locale]`): the browser fetches the finished list with the palette, so
 * none of this code nor the locale files reach the header's JS (spec 16). Who may see an item is decided in the
 * palette by its section (and panel) with the same table as the admin nav (`lib/site-nav-candidates.ts`).
 */
export interface AdminSubItem {
  /** Stable code (analytics `search_nav_selected.sub`): letters, digits, `_ . : -`, at most 80. */
  id: string;
  section: AdminSection;
  /** A tab or card of the section with its own permission rule (`ADMIN_PANEL_ACCESS`). */
  panel?: { section: AdminPanelSection; panel: string };
  /** `/admin/<section>[?…]#<anchor>` (no locale prefix). */
  href: string;
  title: string;
  keywords: string[];
}

export type Messages = Readonly<Record<string, unknown>>;

function text(messages: Messages, path: string): string | null {
  let node: unknown = messages;
  for (const part of path.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) return null;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' && node.trim() !== '' ? node : null;
}

/**
 * Every sub-item, titled in `own` (the page's language) with `other`'s title as a keyword. Items whose title is
 * missing in `own` are left out (the locale test keeps both files complete). `apiSettings`: the settings list exists
 * only with real sign-in (the demo screen has its own fields and ids).
 */
export function buildAdminSubItems(
  own: Messages,
  other: Messages,
  opts: { apiSettings: boolean },
): AdminSubItem[] {
  const out: AdminSubItem[] = [];
  const add = (
    item: Omit<AdminSubItem, 'title' | 'keywords'>,
    key: string,
    extra: readonly (string | null)[] = [],
    titleOf: (m: Messages) => string | null = (m) => text(m, key),
  ) => {
    const title = titleOf(own);
    if (title === null) return;
    const keywords = [titleOf(other), ...extra].filter((k): k is string => k !== null && k !== title);
    out.push({ ...item, title, keywords });
  };
  const both = (key: string) => [text(own, key), text(other, key)];

  // Usage & limits: the alert checks (System health) and the provider meters.
  for (const code of OPS_MONITOR_CODES)
    add(
      { id: `usage.ops.${code}`, section: 'usage', href: `/admin/usage#${adminAnchor.opsMonitor(code)}` },
      `opsHealth.m_${code}`,
      both(`opsHealth.group_${OPS_MONITORS[code].group}`),
    );
  for (const code of USAGE_METRIC_CODES) {
    const provider = `adminUsage.provider_${USAGE_METRICS[code].provider}`;
    // Two meters are called "Files": the provider names the meter ("Resend (emails) · Emails sent this month").
    const titleOf = (m: Messages) => {
      const metric = text(m, `adminUsage.metric_${code}`);
      const by = text(m, provider);
      return metric === null || by === null ? null : `${by} · ${metric}`;
    };
    add(
      { id: `usage.metric.${code}`, section: 'usage', href: `/admin/usage#${adminAnchor.usageMetric(code)}` },
      '',
      both(`adminUsage.metric_${code}`),
      titleOf,
    );
  }

  // Settings: the categories (the screen's `?cat=` deep link) and every operational setting.
  for (const id of SETTINGS_CATEGORY_IDS)
    add(
      { id: `settings.cat.${id}`, section: 'settings', href: `/admin/settings?cat=${id}` },
      `adminSettings.cat_${id}`,
      [...both(`adminSettings.cat_${id}_help`), ...(ADMIN_CATEGORY_WORDS[id] ?? [])],
    );
  if (opts.apiSettings)
    for (const key of SETTING_KEYS) {
      const category = categoryOfKey(key);
      add(
        {
          id: `settings.key.${key}`,
          section: 'settings',
          href: `/admin/settings?cat=${category}#${adminAnchor.setting(key)}`,
        },
        `portal.${SETTING_LABEL[key]}`,
        [...both(`adminSettings.cat_${category}`), key.replace(/[._]/gu, ' ')],
      );
    }

  // Every tab of every screen, with its own permission rule where it has one. The demo has only the two queues it shows.
  for (const p of ADMIN_TAB_PLACES) {
    if (p.isScreen || (!opts.apiSettings && p.section !== 'delivery' && p.section !== 'roadside')) continue;
    add(
      {
        id: adminTabId(p.section, p.tab),
        section: p.section,
        ...(p.panel ? { panel: p.panel } : {}),
        href: `/admin/${p.section}?${p.query ?? `tab=${p.tab}`}`,
      },
      p.title,
      [
        ...p.words,
        // "Refunds overdue": the screen's name with the tab's, in both languages.
        ...[own, other].map((m) => {
          const screen = text(m, `portal.nav_${p.section}`);
          const title = text(m, p.title);
          return screen === null || title === null ? null : `${screen} ${title}`;
        }),
      ],
    );
  }
  return out;
}

/** The stable code of a tab in the index, the recent list and `admin_palette_go`. */
export const adminTabId = (section: AdminSection, tab: string) => `${section}.tab.${tab}`;

/**
 * The words of a screen itself: its name in the other language and its own words. Not the shop header's phrases
 * (`ADMIN_SECTION_PHRASES`): that search had no tabs, so "policy" and "suspend shop" stand there for the whole screen.
 */
export function adminSectionWords(section: AdminSection, other: Messages): string[] {
  const name = text(other, `portal.nav_${section}`);
  return [
    ...(name === null ? [] : [name]),
    ...ADMIN_SECTION_WORDS[section],
    ...ADMIN_TAB_PLACES.flatMap((p) => (p.isScreen && p.section === section ? p.words : [])),
  ];
}
