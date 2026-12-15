'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { stripLocale } from '@/lib/locale-path';
import { useUstaadStaffReader } from '@/lib/ustaad/staff-reader-state';
import { hidesDock, ustaadTabFor, type UstaadTabKey } from './tabs';

export interface UstaadTab {
  key: UstaadTabKey;
  /** Localised href (`/hi/ustaad/…` in Hindi). */
  href: string;
  /** Canonical path (kept for the rail and tests). */
  path: string;
  label: string;
  /** Accessible name when it differs from the label ("Create a post"). */
  ariaLabel?: string;
  icon: ReactNode;
  /** The filled icon shown while the tab is current (state is never colour alone). */
  iconCurrent: ReactNode;
}

/**
 * Whether a canonical path is the page being shown, in either language: the locale prefix (`/hi`, internal `/en`) is
 * stripped first — the Hindi dock never marked its tab when only `/en` was removed (QA 2026-11-27).
 */
export function isCurrentUstaadTab(pathname: string, path: string): boolean {
  const here = stripLocale(pathname);
  if (path === '/ustaad') return here === '/ustaad';
  return here === path || here.startsWith(`${path}/`);
}

/** Rail-only entries under the five tabs (Discover, Learn, My network, Messages, Saved, My orders, My services). */
export interface UstaadRailLink {
  key: string;
  href: string;
  label: string;
  icon: ReactNode;
}

/** Shared class constants (the visual-language pass swaps colours and motion here, in one place). */
const DOCK =
  'fixed inset-x-0 bottom-0 z-40 h-[calc(64px+env(safe-area-inset-bottom))] border-t border-line bg-surface-raised pb-[env(safe-area-inset-bottom)] nav:hidden';
const DOCK_TAB =
  'relative flex h-16 flex-col items-center justify-center gap-1 px-1 text-center text-[13px] leading-tight font-bold transition-colors duration-150 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus [&:lang(hi)]:text-[14px]';
const DOCK_CURRENT = 'text-ink';
const DOCK_IDLE = 'text-muted hover:text-ink';
/** The 3 px accent bar on the current tab (accent on surface ≥ 3:1). */
const DOCK_BAR = 'block h-[3px] rounded-b-full bg-accent';
/** The track the bar slides in: one tab wide, moved by `translateX(index × 100%)` (280 ms spring, motion-safe only). */
const DOCK_BAR_SLOT =
  'pointer-events-none absolute top-0 left-0 px-3 motion-safe:transition-transform motion-safe:duration-[280ms] motion-safe:ease-spring-snappy';
/** Create rises above the dock (founder 2026-12-03: "a bit higher than the bottom bar"): a 52 px disc lifted 18 px, ringed
 * in the dock surface so it reads as one piece with the bar; the label stays on the bar's baseline. */
const CREATE_DISC =
  'relative -mt-[18px] flex size-[52px] items-center justify-center rounded-full bg-accent-button text-white shadow-float ring-4 ring-surface-raised group-hover:bg-accent-button-hover motion-safe:transition-transform motion-safe:duration-150 group-active:scale-95';
const RAIL_ITEM =
  'press flex min-h-12 items-center gap-3 rounded-button px-4 text-[15px] font-bold transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-focus';

/**
 * The network's navigation (spec 23 § 5; UI upgrade U1, design § 3.0; founder Q-UI-1): a full-width dock of five tabs
 * under 1024 px — Home · Ask · + Create · Jobs · Me — with a word under every icon (13 px, Hindi 14 px), the current
 * tab marked by a filled icon, ink text and a 3 px accent bar, and exactly one `aria-current`; a left rail above
 * 1024 px with the same tabs plus Discover, Learn, My network, Messages and Saved. Labels and icons come from the
 * server (no i18n runtime here). The dock hides while a text field has focus on phones (globals.css).
 */
/** What a staff reader never gets (Q-U-STAFF1): Create and Me in the tabs; Learn (progress is a member's own), My network,
 * Messages, Saved in the rail. */
const MEMBER_ONLY_TABS: readonly UstaadTabKey[] = ['create', 'me'];
const MEMBER_ONLY_EXTRAS: readonly string[] = ['learn', 'network', 'messages', 'saved', 'orders', 'services'];

export function UstaadNav({
  tabs: allTabs,
  extras: allExtras = [],
  label,
  back,
}: {
  tabs: readonly UstaadTab[];
  extras?: readonly UstaadRailLink[];
  label: string;
  /** "Back to MechDost" at the end of the rail (founder 2026-12-03); phones have it on the header logo and in Me. */
  back?: Omit<UstaadRailLink, 'key'>;
}) {
  const pathname = usePathname();
  const reader = useUstaadStaffReader();
  const tabs = reader ? allTabs.filter((t) => !MEMBER_ONLY_TABS.includes(t.key)) : allTabs;
  const extras = reader ? allExtras.filter((x) => !MEMBER_ONLY_EXTRAS.includes(x.key)) : allExtras;
  const currentTab = ustaadTabFor(pathname);
  const barIndex = tabs.findIndex((t) => t.key === currentTab);
  // A conversation has its own sticky composer: the dock steps aside there (rail unaffected above 1024 px).
  const dockClass = hidesDock(pathname) ? `${DOCK} hidden` : DOCK;
  return (
    <>
      <nav aria-label={label} data-ustaad-dock className={dockClass}>
        <div className="relative mx-auto h-16 max-w-xl">
          {/* M3 dock shift (visual language § 5): one bar that slides to the current tab (compositor-only). */}
          <span
            aria-hidden="true"
            className={`${DOCK_BAR_SLOT} ${barIndex < 0 ? 'opacity-0' : ''}`}
            style={{
              width: `${String(100 / tabs.length)}%`,
              transform: `translateX(${String(Math.max(barIndex, 0) * 100)}%)`,
            }}
          >
            <span className={DOCK_BAR} />
          </span>
          <ul
            className="grid h-16"
            style={{ gridTemplateColumns: `repeat(${String(tabs.length)}, minmax(0, 1fr))` }}
          >
            {tabs.map((tab) => {
              const current = currentTab === tab.key;
              const create = tab.key === 'create';
              return (
                <li key={tab.key}>
                  <Link
                    href={tab.href}
                    aria-label={create ? (tab.ariaLabel ?? tab.label) : undefined}
                    aria-current={current ? 'page' : undefined}
                    data-track={`ustaad_tab_${tab.key}`}
                    className={`group ${DOCK_TAB} ${current ? DOCK_CURRENT : DOCK_IDLE}`}
                  >
                    {create ? (
                      <span className={CREATE_DISC}>{tab.icon}</span>
                    ) : current ? (
                      tab.iconCurrent
                    ) : (
                      tab.icon
                    )}
                    <span>{tab.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
      {/* The nav sticks, not the list: a sticky child as tall as its parent never sticks, so the rail scrolled up
          under the 56 px header (UI state audit 2026-11-29: "MechDost home" over Discover and Learn). It is never
          taller than the screen below its 80 px offset and the column beside it is at least a screen tall, so the
          rail cannot be pushed up by the end of a short column (founder 2026-12-15: the menu jumped on a tab switch). */}
      <nav
        aria-label={label}
        data-ustaad-rail
        className="hidden nav:sticky nav:top-20 nav:block nav:max-h-[calc(100dvh-9rem)] nav:overflow-y-auto nav:overscroll-contain"
      >
        <ul className="grid gap-1">
          {tabs.map((tab) => {
            const current = currentTab === tab.key;
            const create = tab.key === 'create';
            return (
              <li key={tab.key}>
                <Link
                  href={tab.href}
                  aria-current={current ? 'page' : undefined}
                  data-track={`ustaad_rail_${tab.key}`}
                  className={`${RAIL_ITEM} ${
                    create
                      ? 'my-2 bg-accent-button text-white hover:bg-accent-button-hover'
                      : current
                        ? 'bg-accent-soft text-accent-soft-text'
                        : 'text-ink hover:bg-pill'
                  }`}
                >
                  {current && !create ? tab.iconCurrent : tab.icon}
                  <span>{create ? (tab.ariaLabel ?? tab.label) : tab.label}</span>
                </Link>
              </li>
            );
          })}
          {extras.length > 0 ? <li aria-hidden="true" className="my-2 border-t border-line" /> : null}
          {extras.map((x) => {
            const current = currentTab === null && isCurrentUstaadTab(pathname, `/ustaad/${x.key}`);
            return (
              <li key={x.key}>
                <Link
                  href={x.href}
                  aria-current={current ? 'page' : undefined}
                  data-track={
                    x.key === 'orders' || x.key === 'services'
                      ? `ustaad_nav_${x.key}`
                      : `ustaad_rail_${x.key}`
                  }
                  className={`${RAIL_ITEM} ${current ? 'bg-accent-soft text-accent-soft-text' : 'text-ink hover:bg-pill'}`}
                >
                  {x.icon}
                  <span>{x.label}</span>
                </Link>
              </li>
            );
          })}
          {back ? (
            <>
              <li aria-hidden="true" className="my-2 border-t border-line" />
              <li>
                <Link
                  href={back.href}
                  data-track="ustaad_back_to_site"
                  className={`${RAIL_ITEM} text-ink hover:bg-pill`}
                >
                  {back.icon}
                  <span>{back.label}</span>
                </Link>
              </li>
            </>
          ) : null}
        </ul>
      </nav>
    </>
  );
}
