'use client';

import { Menu, Moon, Search, Sun } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BrandMark } from '@/components/site/header';
import { toggleTheme, useTheme } from '@/lib/theme-client';
import type { AdminSection } from '@/lib/sections';
import { PortalSignOut } from '../portal-guard';
import { PortalNavLink } from '../portal-nav-link';
import { SECTION_ICON } from '../admin-console';
import { useCalmMarks } from './calm';
import { useBadges } from './counts';
import { groupLabel, ui as copy, type IaLocale } from './copy';
import { DialogSheet } from './dialog-sheet';
import { Palette } from './palette';
import { SubSectionsProvider, useSubSections } from './sub-sections';
import { Switcher } from './switcher';
import { TREE_A, TREE_B, groupOf, type IaGroup } from './trees';
import type { AdminUi } from './mode';

const href = (prefix: string, s: AdminSection) => `${prefix}/admin${s === 'overview' ? '' : `/${s}`}`;

function Badge({ n, locale }: { n: number | undefined; locale: IaLocale }) {
  if (!n) return null;
  return (
    <span className="ml-auto shrink-0 rounded-pill bg-warning-bg px-2 text-xs font-bold text-warning tabular-nums">
      {n}
      <span className="sr-only"> {copy('waiting', locale)}</span>
    </span>
  );
}

function NavItem({
  ui,
  s,
  current,
  badge,
  prefix,
  locale,
  onNavigate,
  children,
}: {
  ui: 'a' | 'b';
  s: AdminSection;
  current: AdminSection;
  badge: number | undefined;
  prefix: string;
  locale: IaLocale;
  onNavigate?: () => void;
  children?: ReactNode;
}) {
  const t = useTranslations('portal');
  const Icon = SECTION_ICON[s];
  const on = s === current;
  return (
    <li>
      <PortalNavLink
        href={href(prefix, s)}
        aria-current={on ? 'page' : undefined}
        onClick={onNavigate}
        className={`press flex min-h-10 items-center gap-3 rounded-button px-3 py-2 text-sm font-bold leading-snug focus-visible:outline-3 focus-visible:outline-focus ${
          on ? 'bg-accent-soft text-accent-soft-text' : 'text-ink hover:bg-pill'
        }`}
      >
        <Icon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.9} />
        <span className="min-w-0">
          {s === 'overview' ? copy(ui === 'a' ? 'todayTitle' : 'home', locale) : t(`nav_${s}`)}
        </span>
        <Badge n={badge} locale={locale} />
      </PortalNavLink>
      {on ? children : null}
    </li>
  );
}

/** Option A side bar: groups by job, a badge where work waits. */
function GroupedNav({
  tree,
  allowed,
  current,
  onNavigate,
}: {
  tree: readonly IaGroup[];
  allowed: readonly AdminSection[];
  current: AdminSection;
  onNavigate?: () => void;
}) {
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const badges = useBadges();
  return (
    <nav aria-label={useTranslations('portal')('navLabel')}>
      <ul className="space-y-4">
        {tree.map((g) => {
          const shown = g.sections.filter((s) => allowed.includes(s));
          if (shown.length === 0) return null;
          // A one-item group is its own heading (Today, Roadside, Analytics, Me): no label above it.
          const label = shown.length > 1 ? groupLabel(g.id, locale) : null;
          return (
            <li key={g.id}>
              {label ? (
                <p id={`ia-g-${g.id}`} className="px-3 pb-1 text-xs font-bold text-muted">
                  {label}
                </p>
              ) : null}
              <ul aria-labelledby={label ? `ia-g-${g.id}` : undefined} className="space-y-0.5">
                {shown.map((s) => (
                  <NavItem
                    key={s}
                    ui="a"
                    s={s}
                    current={current}
                    badge={badges[s]}
                    prefix={prefix}
                    locale={locale}
                    onNavigate={onNavigate}
                  />
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Option B: the current section lists its own parts underneath it, so three levels read as one tree. */
function SubList() {
  const { items, active, select } = useSubSections();
  const locale = useLocale();
  if (items.length < 2) return null;
  return (
    <ul
      aria-label={copy('onThisPage', locale)}
      className="mt-1 mb-1 ml-5 space-y-0.5 border-l border-line-card pl-2"
    >
      {items.map((i) => (
        <li key={i.id}>
          <button
            type="button"
            aria-current={i.id === active ? 'true' : undefined}
            onClick={() => {
              select(i.id);
            }}
            className={`press flex min-h-9 w-full items-center gap-2 rounded-button px-2 text-left text-[13px] font-bold ${
              i.id === active ? 'bg-pill text-ink' : 'text-muted hover:bg-pill hover:text-ink'
            }`}
          >
            <span className="min-w-0 flex-1">{i.label}</span>
            {i.count ? (
              <span className="rounded-pill bg-warning-bg px-1.5 text-xs text-warning tabular-nums">
                {i.count}
              </span>
            ) : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

function WorkspaceRail({
  group,
  allowed,
  current,
}: {
  group: IaGroup;
  allowed: readonly AdminSection[];
  current: AdminSection;
}) {
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const badges = useBadges();
  return (
    <nav aria-label={groupLabel(group.id, locale)}>
      <p className="px-3 pb-2 text-xs font-bold text-muted">{groupLabel(group.id, locale)}</p>
      <ul className="space-y-0.5">
        {group.sections
          .filter((s) => allowed.includes(s))
          .map((s) => (
            <NavItem key={s} ui="b" s={s} current={current} badge={badges[s]} prefix={prefix} locale={locale}>
              <SubList />
            </NavItem>
          ))}
      </ul>
    </nav>
  );
}

function ThemeButton({ locale }: { locale: IaLocale }) {
  const theme = useTheme();
  const label = locale === 'hi' ? 'थीम बदलें' : 'Switch theme';
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      className="press inline-grid size-11 place-items-center rounded-button text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
    >
      {theme === 'dark' ? (
        <Sun aria-hidden="true" className="size-5" />
      ) : (
        <Moon aria-hidden="true" className="size-5" />
      )}
    </button>
  );
}

function LangLink({ locale }: { locale: IaLocale }) {
  const path = usePathname();
  const other = locale === 'hi' ? path.replace(/^\/hi/, '') || '/' : `/hi${path}`;
  return (
    <a
      href={other}
      lang={locale === 'hi' ? 'en' : 'hi'}
      className="press inline-flex min-h-11 items-center rounded-button px-3 text-sm font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
    >
      {locale === 'hi' ? 'English' : 'हिंदी'}
    </a>
  );
}

function TopBar({
  ui,
  current,
  allowed,
  onMenu,
  onSearch,
}: {
  ui: Exclude<AdminUi, 'off'>;
  current: AdminSection;
  allowed: readonly AdminSection[];
  onMenu: () => void;
  onSearch: () => void;
}) {
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const badges = useBadges();
  const activeGroup = groupOf(TREE_B, current);
  return (
    <header className="sticky top-0 z-30 border-b border-line-card bg-surface">
      <div className="mx-auto flex h-14 max-w-[1680px] items-center gap-2 px-3 tab:px-5">
        {ui === 'a' ? (
          <button
            type="button"
            onClick={onMenu}
            aria-label={copy('menu', locale)}
            className="press inline-grid size-11 place-items-center rounded-button text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus nav:hidden"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>
        ) : null}
        <BrandMark />
        {ui === 'b' ? (
          <nav aria-label={useTranslations('portal')('navLabel')} className="ml-3 hidden min-w-0 nav:block">
            <ul className="flex items-center gap-1">
              {TREE_B.map((g) => {
                const secs = g.sections.filter((s) => allowed.includes(s));
                const first = secs[0];
                if (!first) return null;
                const on = activeGroup?.id === g.id;
                const n = g.id === 'b_home' ? 0 : secs.reduce((sum, s) => sum + (badges[s] ?? 0), 0);
                return (
                  <li key={g.id}>
                    <PortalNavLink
                      href={href(prefix, first)}
                      aria-current={on ? 'page' : undefined}
                      className={`press inline-flex min-h-10 items-center gap-2 rounded-button px-3 text-sm font-bold whitespace-nowrap focus-visible:outline-3 focus-visible:outline-focus ${
                        on ? 'bg-accent-soft text-accent-soft-text' : 'text-ink hover:bg-pill'
                      }`}
                    >
                      {groupLabel(g.id, locale)}
                      {n > 0 ? (
                        <span className="rounded-pill bg-warning-bg px-1.5 text-xs text-warning tabular-nums">
                          {n}
                          <span className="sr-only"> {copy('waiting', locale)}</span>
                        </span>
                      ) : null}
                    </PortalNavLink>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : null}
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={onSearch}
            aria-label={copy('search', locale)}
            className={`press inline-flex min-h-11 items-center gap-2 rounded-button border border-input-border px-3 text-sm text-muted hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus ${ui === 'a' ? 'tab:min-w-64' : 'min-[1700px]:min-w-64'}`}
          >
            <Search aria-hidden="true" className="size-4 shrink-0" />
            <span className={ui === 'a' ? 'hidden tab:inline' : 'hidden min-[1700px]:inline'}>
              {copy('search', locale)}
            </span>
            <kbd
              className={`ml-auto rounded bg-pill px-1.5 text-xs font-bold ${ui === 'a' ? 'hidden tab:inline' : 'hidden min-[1700px]:inline'}`}
            >
              Ctrl K
            </kbd>
          </button>
          <ThemeButton locale={locale} />
          <span className="hidden tab:inline">
            <LangLink locale={locale} />
          </span>
          <span className="hidden tab:inline">
            <PortalSignOut />
          </span>
        </div>
      </div>
    </header>
  );
}

/** Option A on phones: the five things an admin opens most from the thumb, and the rest behind Menu. */
function BottomBar({
  current,
  allowed,
  onMenu,
}: {
  current: AdminSection;
  allowed: readonly AdminSection[];
  onMenu: () => void;
}) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const badges = useBadges();
  const picks = (['overview', 'orders', 'support', 'partners'] as const).filter((s) => allowed.includes(s));
  return (
    <nav
      aria-label={t('navLabel')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line-card bg-surface pb-[env(safe-area-inset-bottom)] nav:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {picks.map((s) => {
          const Icon = SECTION_ICON[s];
          const on = s === current;
          return (
            <li key={s}>
              <PortalNavLink
                href={href(prefix, s)}
                aria-current={on ? 'page' : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-bold ${
                  on ? 'text-accent-soft-text' : 'text-muted'
                }`}
              >
                <Icon aria-hidden="true" className="size-5" strokeWidth={1.9} />
                <span className="max-w-full truncate">
                  {s === 'overview' ? groupLabel('today', locale) : t(`nav_${s}`)}
                </span>
                {badges[s] ? (
                  <span className="absolute top-1 right-3 rounded-pill bg-warning-bg px-1.5 text-[10px] text-warning tabular-nums">
                    {badges[s]}
                  </span>
                ) : null}
              </PortalNavLink>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={onMenu}
            className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-bold text-muted"
          >
            <Menu aria-hidden="true" className="size-5" />
            {copy('more', locale)}
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** Option B on phones: workspace chips, then the workspace's sections as chips (two sticky rows, no bottom bar). */
function ChipRows({ current, allowed }: { current: AdminSection; allowed: readonly AdminSection[] }) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const badges = useBadges();
  const group = groupOf(TREE_B, current);
  const chip = (on: boolean) =>
    `press inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-pill border px-4 text-sm font-bold whitespace-nowrap ${
      on ? 'border-transparent bg-accent-soft text-accent-soft-text' : 'border-input-border text-ink'
    }`;
  return (
    <div className="sticky top-14 z-20 space-y-2 border-b border-line-card bg-surface px-3 py-2 nav:hidden">
      <ul className="no-scrollbar flex gap-2 overflow-x-auto">
        {TREE_B.map((g) => {
          const first = g.sections.find((s) => allowed.includes(s));
          if (!first) return null;
          return (
            <li key={g.id}>
              <PortalNavLink
                href={href(prefix, first)}
                aria-current={g.id === group?.id ? 'page' : undefined}
                className={chip(g.id === group?.id)}
              >
                {groupLabel(g.id, locale)}
              </PortalNavLink>
            </li>
          );
        })}
      </ul>
      {group && group.id !== 'b_home' ? (
        <ul className="no-scrollbar flex gap-2 overflow-x-auto">
          {group.sections
            .filter((s) => allowed.includes(s))
            .map((s) => (
              <li key={s}>
                <PortalNavLink
                  href={href(prefix, s)}
                  aria-current={s === current ? 'page' : undefined}
                  className={chip(s === current)}
                >
                  {t(`nav_${s}`)}
                  {badges[s] ? (
                    <span className="rounded-pill bg-warning-bg px-1.5 text-xs text-warning">
                      {badges[s]}
                    </span>
                  ) : null}
                </PortalNavLink>
              </li>
            ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * The proposed admin frame (Option A or B): replaces the site header, the page title block and the side bar. The site
 * chrome is hidden by CSS under `html[data-admin-ui]` (globals.css), so nothing in the layout changes for real users.
 */
export function IaShell({
  ui,
  section,
  allowed,
  children,
}: {
  ui: Exclude<AdminUi, 'off'>;
  section: AdminSection;
  allowed: readonly AdminSection[];
  children: ReactNode;
}) {
  const locale = useLocale();
  const scope = useRef<HTMLDivElement>(null);
  useCalmMarks(scope);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const tree = ui === 'a' ? TREE_A : TREE_B;
  const group = groupOf(TREE_B, section);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const railB = ui === 'b' && group && group.id !== 'b_home';
  return (
    <div data-ia-shell={ui} className="-mx-[5%] min-h-dvh bg-bg pb-20 nav:pb-0">
      <TopBar
        ui={ui}
        current={section}
        allowed={allowed}
        onMenu={() => {
          setDrawer(true);
        }}
        onSearch={() => {
          setPalette(true);
        }}
      />
      {ui === 'b' ? <ChipRows current={section} allowed={allowed} /> : null}
      <div
        className={`mx-auto grid max-w-[1680px] gap-6 px-3 py-4 tab:px-5 tab:py-6 ${
          ui === 'a' || railB ? 'nav:grid-cols-[248px_minmax(0,1fr)]' : ''
        } nav:items-start`}
      >
        {ui === 'a' ? (
          <aside
            className="hidden nav:sticky nav:top-20 nav:block nav:max-h-[calc(100dvh-6rem)] nav:overflow-y-auto"
            data-scroll="sidebar"
          >
            <GroupedNav tree={tree} allowed={allowed} current={section} />
          </aside>
        ) : null}
        <SubSectionsProvider section={section} scope={scope}>
          {railB ? (
            <aside
              className="hidden nav:sticky nav:top-20 nav:block nav:max-h-[calc(100dvh-6rem)] nav:overflow-y-auto"
              data-scroll="sidebar"
            >
              <WorkspaceRail group={group} allowed={allowed} current={section} />
            </aside>
          ) : null}
          <div ref={scope} className="min-w-0">
            {children}
          </div>
        </SubSectionsProvider>
      </div>
      {ui === 'a' ? (
        <>
          <BottomBar
            current={section}
            allowed={allowed}
            onMenu={() => {
              setDrawer(true);
            }}
          />
          <DialogSheet
            open={drawer}
            onClose={() => {
              setDrawer(false);
            }}
            label={copy('menu', locale)}
            closeLabel={copy('close', locale)}
            side="left"
          >
            <div className="pt-2">
              <GroupedNav
                tree={tree}
                allowed={allowed}
                current={section}
                onNavigate={() => {
                  setDrawer(false);
                }}
              />
              <div className="mt-4 flex items-center justify-between border-t border-line-card pt-3">
                <LangLink locale={locale} />
                <PortalSignOut />
              </div>
            </div>
          </DialogSheet>
        </>
      ) : (
        <DialogSheet
          open={drawer}
          onClose={() => {
            setDrawer(false);
          }}
          label={copy('menu', locale)}
          closeLabel={copy('close', locale)}
          side="left"
        >
          <div className="flex items-center justify-between pt-2">
            <LangLink locale={locale} />
            <PortalSignOut />
          </div>
        </DialogSheet>
      )}
      <Palette
        open={palette}
        onClose={() => {
          setPalette(false);
        }}
        sections={allowed}
        tree={tree}
      />
      <Switcher />
    </div>
  );
}
