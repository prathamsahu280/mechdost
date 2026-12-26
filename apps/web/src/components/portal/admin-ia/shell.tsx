'use client';

import { ChevronDown, ChevronRight, Menu, Moon, Search, Sun } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense, useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { Bell } from '@/components/notices/bell';
import { bellCopyOf } from '@/components/notices/bell-copy';
import { BrandMark } from '@/components/site/header';
import { track } from '@/lib/analytics';
import { toggleTheme, useTheme } from '@/lib/theme-client';
import { bindAdminPerson } from '@/lib/admin-person';
import { rememberScreen } from '@/lib/admin-recent';
import type { AdminSection } from '@/lib/sections';
import { SECTION_ICON } from '../admin-console';
import { PortalSignOut, usePortalAccount } from '../portal-guard';
import { PortalNavLink } from '../portal-nav-link';
import { useCalmMarks, useDensityMark } from './calm';
import { DialogSheet } from './dialog-sheet';
import { Palette } from './palette';
import { useFoldToggle, useFolded } from './side-fold';
import { FoldButton, SideRail } from './side-rail';
import { QueuesProvider, useBadges } from './queues';
import { SubSectionsProvider, partHref, useSubSections } from './sub-sections';
import { ADMIN_TREE, groupOf } from './trees';

/**
 * The admin frame (spec 08 "Admin shell", founder 2026-12-13): a top bar (logo, search, notifications, theme, language, sign out), ONE
 * side tree that always shows Home and all workspaces as collapsible groups with counts, a sticky section header and the
 * section. Phones get a bottom bar (Home, Order routing, Support, Search, More) and the same tree in a drawer. The site
 * chrome around the admin is hidden by CSS under `html[data-admin-ui]` (globals.css).
 */
export function AdminShell({
  section,
  allowed,
  children,
}: {
  section: AdminSection;
  allowed: readonly AdminSection[];
  children: ReactNode;
}) {
  return (
    <QueuesProvider feed={section === 'overview'}>
      <Suspense fallback={<div className="skeleton h-64 rounded-card" aria-hidden="true" />}>
        <ShellBody section={section} allowed={allowed}>
          {children}
        </ShellBody>
      </Suspense>
    </QueuesProvider>
  );
}

function ShellBody({
  section,
  allowed,
  children,
}: {
  section: AdminSection;
  allowed: readonly AdminSection[];
  children: ReactNode;
}) {
  const s = useTranslations('adminShell');
  const scope = useRef<HTMLDivElement>(null);
  // Said while drawing: what stands inside reads it in its own first effect.
  bindAdminPerson(usePortalAccount()?.id ?? null);
  useCalmMarks(scope);
  useDensityMark();
  const folded = useFolded();
  const toggleFold = useFoldToggle();
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);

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

  // The search offers the screens opened last on this device (codes only, `lib/admin-recent.ts`).
  const mayOpen = allowed.includes(section);
  useEffect(() => {
    if (mayOpen) rememberScreen(section);
  }, [section, mayOpen]);

  const openPalette = () => {
    track('click', { id: 'admin_palette_open', path: window.location.pathname });
    setPalette(true);
  };

  // The sections render per request (the staff hint, 2026-12-22), so Next no longer fetches them ahead on sight: the
  // whole page is fetched as the pointer, finger or focus reaches its link, and the click is still immediate.
  const router = useRouter();
  const warmed = useRef(new Set<string>());
  const warm = (e: SyntheticEvent) => {
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href*="/admin"]') : null;
    const href = a?.getAttribute('href');
    if (!href?.startsWith('/') || warmed.current.has(href)) return;
    warmed.current.add(href);
    router.prefetch(href, { kind: PrefetchKind.FULL });
  };

  // A flex column whose grid fills the window height: the side rail's column then reaches the page end on short
  // pages too (audit rule end-rail).
  return (
    <div
      data-admin-shell
      onPointerOver={warm}
      onFocus={warm}
      onTouchStart={warm}
      className="-mx-[5%] flex min-h-dvh flex-col bg-bg pb-20 nav:pb-0"
    >
      <TopBar
        onMenu={() => {
          setDrawer(true);
        }}
        onSearch={openPalette}
      />
      <SubSectionsProvider section={section}>
        <div
          className={`mx-auto grid w-full max-w-[1680px] flex-1 content-start gap-6 px-3 py-4 tab:px-5 tab:py-6 nav:pt-1 nav:items-start ${
            folded ? 'nav:grid-cols-[44px_minmax(0,1fr)]' : 'nav:grid-cols-[264px_minmax(0,1fr)]'
          }`}
        >
          {/* Folded it does not scroll: its eight icons stand in any window, and the names beside them are not cut off. */}
          <aside
            className={`hidden nav:sticky nav:top-[3.75rem] nav:z-[25] nav:block ${
              folded ? '' : 'nav:max-h-[calc(100dvh-4.25rem)] nav:overflow-y-auto'
            }`}
            data-scroll="sidebar"
          >
            <div className="relative">
              <FoldButton folded={folded} controls={SIDE_MENU_ID} onToggle={toggleFold} />
              <div
                id={SIDE_MENU_ID}
                // The button stands at the right end of the first row, so it costs no height.
                className={folded ? undefined : '[&>nav>ul>li:first-child>:first-child]:mr-10'}
              >
                {folded ? (
                  <RailNav allowed={allowed} current={section} />
                ) : (
                  <TreeNav allowed={allowed} current={section} />
                )}
              </div>
            </div>
          </aside>
          <div ref={scope} className="min-w-0">
            {children}
          </div>
        </div>
        <BottomBar
          current={section}
          allowed={allowed}
          onSearch={openPalette}
          onMenu={() => {
            setDrawer(true);
          }}
        />
        <DialogSheet
          open={drawer}
          onClose={() => {
            setDrawer(false);
          }}
          label={s('menu')}
          closeLabel={s('close')}
          side="left"
        >
          <div className="pt-2">
            <TreeNav
              allowed={allowed}
              current={section}
              onNavigate={() => {
                setDrawer(false);
              }}
            />
            <div className="mt-4 flex items-center justify-between border-t border-line-card pt-3">
              <LangLink />
              <NotificationsLink />
              <PortalSignOut />
            </div>
          </div>
        </DialogSheet>
      </SubSectionsProvider>
      <Palette
        open={palette}
        onClose={() => {
          setPalette(false);
        }}
        sections={allowed}
        current={section}
      />
    </div>
  );
}

const SIDE_MENU_ID = 'admin-side-menu';

/** The tree as a rail: the same groups, counts and entries, one icon per group. */
function RailNav({ allowed, current }: { allowed: readonly AdminSection[]; current: AdminSection }) {
  const s = useTranslations('adminShell');
  const prefix = useLocale() === 'hi' ? '/hi' : '';
  const badges = useBadges();
  return (
    <SideRail
      home={
        allowed.includes('overview')
          ? { href: partHref(prefix, 'overview'), current: current === 'overview' }
          : null
      }
      groups={ADMIN_TREE.filter((g) => g.id !== 'b_home').flatMap((g) => {
        const secs = g.sections.filter((x) => allowed.includes(x));
        if (secs.length === 0) return [];
        return {
          id: g.id,
          label: s(`group_${g.id}`),
          count: secs.reduce((sum, x) => sum + (badges[x] ?? 0), 0),
          current: secs.includes(current),
          // Sections only: with the seven parts of Order routing the panel grew over the header (audit 2026-12-26).
          entries: secs.map((x) => (
            <SectionLink key={x} section={x} current={current} badge={badges[x]} parts={false} />
          )),
        };
      })}
    />
  );
}

function Badge({ n }: { n: number | undefined }) {
  const s = useTranslations('adminShell');
  if (!n) return null;
  return (
    <span className="ml-auto shrink-0 rounded-pill bg-warning-bg px-2 text-xs font-bold text-warning tabular-nums">
      {n}
      <span className="sr-only"> {s('waiting')}</span>
    </span>
  );
}

/** The current section's parts, nested under it in the tree. Selected = fill, never a tick. */
function PartList() {
  const { items, active, select } = useSubSections();
  const s = useTranslations('adminShell');
  if (items.length < 2) return null;
  return (
    <ul aria-label={s('onThisPage')} className="mt-1 mb-1 ml-5 space-y-0.5 border-l border-line-card pl-2">
      {items.map((i) => (
        <li key={i.id}>
          <button
            type="button"
            aria-current={i.id === active ? 'true' : undefined}
            onClick={() => {
              select(i.id);
            }}
            className={`press flex min-h-11 w-full items-center gap-2 rounded-button px-2 text-left text-[13px] leading-5 font-bold nav:pointer-fine:min-h-8 focus-visible:outline-3 focus-visible:outline-focus ${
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

function SectionLink({
  section,
  current,
  badge,
  onNavigate,
  parts = true,
}: {
  section: AdminSection;
  current: AdminSection;
  badge: number | undefined;
  onNavigate?: () => void;
  /** The open section's parts under it: in the tree, not in the rail's panel (its header names them there). */
  parts?: boolean;
}) {
  const t = useTranslations('portal');
  const prefix = useLocale() === 'hi' ? '/hi' : '';
  const Icon = SECTION_ICON[section];
  const on = section === current;
  return (
    <li>
      <PortalNavLink
        prefetch={false}
        href={partHref(prefix, section)}
        aria-current={on ? 'page' : undefined}
        onClick={onNavigate}
        className={`press flex min-h-11 items-center gap-3 rounded-button px-3 py-2 text-sm leading-snug font-bold nav:pointer-fine:min-h-8 nav:pointer-fine:py-1 focus-visible:outline-3 focus-visible:outline-focus ${
          on ? 'bg-accent-soft text-accent-soft-text' : 'text-ink hover:bg-pill'
        }`}
      >
        <Icon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.9} />
        <span className="min-w-0">{t(`nav_${section}`)}</span>
        <Badge n={badge} />
      </PortalNavLink>
      {on && parts ? <PartList /> : null}
    </li>
  );
}

/**
 * Rows are 44 px for a finger and 32 px for a mouse: Home, six workspaces and one open group of seven stand in a window 575 px high
 * without a scrollbar of their own (founder 2026-12-25). A section that lists its parts here is longer; then the open one is brought
 * into view.
 *
 * The side tree: Home, then ALL workspaces as collapsible groups with their waiting counts, each listing its sections
 * with badges; the current section lists its own parts. The current workspace starts open; any other section is two
 * clicks away (open the group, pick the section) from any page, with no trip to the top of the page.
 */
function TreeNav({
  allowed,
  current,
  onNavigate,
}: {
  allowed: readonly AdminSection[];
  current: AdminSection;
  onNavigate?: () => void;
}) {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const prefix = useLocale() === 'hi' ? '/hi' : '';
  const badges = useBadges();
  const currentGroup = groupOf(ADMIN_TREE, current)?.id;
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(currentGroup ? [currentGroup] : []));
  useEffect(() => {
    if (currentGroup) setOpen((prev) => (prev.has(currentGroup) ? prev : new Set([...prev, currentGroup])));
  }, [currentGroup]);
  const HomeIcon = SECTION_ICON.overview;
  const tree = useRef<HTMLElement>(null);
  const parts = useSubSections().items.length;
  useEffect(() => {
    // The column scrolls by itself, never the page: the open section (and its parts) stays in sight in a low window.
    const box = tree.current?.closest<HTMLElement>('[data-scroll="sidebar"]');
    const on = tree.current?.querySelector<HTMLElement>('[aria-current="page"]')?.closest('li');
    if (!box || !on || box.scrollHeight <= box.clientHeight) return;
    const top = on.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop || top + on.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = Math.max(0, Math.min(top - 8, top + on.offsetHeight - box.clientHeight));
  }, [current, parts]);
  return (
    <nav ref={tree} aria-label={t('navLabel')}>
      <ul className="space-y-1">
        {allowed.includes('overview') ? (
          <li>
            <PortalNavLink
              prefetch={false}
              href={partHref(prefix, 'overview')}
              aria-current={current === 'overview' ? 'page' : undefined}
              onClick={onNavigate}
              className={`press flex min-h-11 items-center gap-3 rounded-button px-3 text-sm font-bold nav:pointer-fine:min-h-8 focus-visible:outline-3 focus-visible:outline-focus ${
                current === 'overview' ? 'bg-accent-soft text-accent-soft-text' : 'text-ink hover:bg-pill'
              }`}
            >
              <HomeIcon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.9} />
              {s('home')}
            </PortalNavLink>
          </li>
        ) : null}
        {ADMIN_TREE.filter((g) => g.id !== 'b_home').map((g) => {
          const secs = g.sections.filter((x) => allowed.includes(x));
          if (secs.length === 0) return null;
          const isOpen = open.has(g.id);
          const n = secs.reduce((sum, x) => sum + (badges[x] ?? 0), 0);
          return (
            <li key={g.id}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`admin-tree-${g.id}`}
                onClick={() => {
                  track('click', {
                    id: `admin_tree_${g.id}_${isOpen ? 'close' : 'open'}`,
                    path: window.location.pathname,
                  });
                  setOpen((prev) => {
                    const next = new Set(prev);
                    if (next.has(g.id)) next.delete(g.id);
                    else next.add(g.id);
                    return next;
                  });
                }}
                data-consistency-exempt="side-tree group row: a list row with a chevron, not a call-to-action button"
                className={`press flex min-h-11 w-full items-center gap-2 rounded-button px-3 text-left text-sm font-bold nav:pointer-fine:min-h-8 focus-visible:outline-3 focus-visible:outline-focus ${
                  g.id === currentGroup ? 'bg-pill text-ink' : 'text-ink hover:bg-pill'
                }`}
              >
                {isOpen ? (
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted" />
                ) : (
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted" />
                )}
                <span className="min-w-0 flex-1">{s(`group_${g.id}`)}</span>
                {n > 0 ? (
                  <span className="shrink-0 rounded-pill bg-warning-bg px-2 text-xs font-bold text-warning tabular-nums">
                    {n}
                    <span className="sr-only"> {s('waiting')}</span>
                  </span>
                ) : null}
              </button>
              {isOpen ? (
                <ul
                  id={`admin-tree-${g.id}`}
                  className="mt-0.5 mb-1 ml-3 space-y-0.5 border-l border-line-card pl-2"
                >
                  {secs.map((x) => (
                    <SectionLink
                      key={x}
                      section={x}
                      current={current}
                      badge={badges[x]}
                      onNavigate={onNavigate}
                    />
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function ThemeButton() {
  const s = useTranslations('adminShell');
  const theme = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={s('theme')}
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

/** The site header (and its bell) is hidden in the admin, so staff get the same bell here (missed in the 2026-12-16 release). */
function AdminBell() {
  return <Bell copy={bellCopyOf(useTranslations('bell'))} locale={useLocale()} />;
}

/** In the drawer: the bell has no room in the top bar of phones under 380 px. */
function NotificationsLink() {
  const locale = useLocale();
  return (
    <Link
      href={locale === 'hi' ? '/hi/notifications' : '/notifications'}
      className="press inline-flex min-h-11 items-center rounded-button px-3 text-sm font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
    >
      {useTranslations('bell')('label')}
    </Link>
  );
}

function LangLink() {
  const locale = useLocale();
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

function TopBar({ onMenu, onSearch }: { onMenu: () => void; onSearch: () => void }) {
  const s = useTranslations('adminShell');
  return (
    <header className="sticky top-0 z-30 border-b border-line-card bg-surface">
      <div className="mx-auto flex h-14 max-w-[1680px] items-center gap-2 px-3 tab:px-5">
        <button
          type="button"
          onClick={onMenu}
          aria-label={s('menu')}
          className="press inline-grid size-11 place-items-center rounded-button text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus nav:hidden"
        >
          <Menu aria-hidden="true" className="size-5" />
        </button>
        <BrandMark />
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={onSearch}
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K Meta+K"
            className="press inline-flex min-h-11 items-center gap-2 rounded-input border border-input-border px-3 text-sm text-muted hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus tab:min-w-64"
          >
            <Search aria-hidden="true" className="size-4 shrink-0" />
            <span className="sr-only tab:not-sr-only">{s('search')}</span>
            <kbd className="ml-auto hidden rounded-button bg-pill px-1.5 text-xs font-bold tab:inline">
              Ctrl K
            </kbd>
          </button>
          <AdminBell />
          <ThemeButton />
          <span className="hidden tab:inline">
            <LangLink />
          </span>
          <span className="hidden tab:inline">
            <PortalSignOut />
          </span>
        </div>
      </div>
    </header>
  );
}

/** Phones: Home, the two most used sections, Search, More (the drawer holds the whole tree). */
function BottomBar({
  current,
  allowed,
  onMenu,
  onSearch,
}: {
  current: AdminSection;
  allowed: readonly AdminSection[];
  onMenu: () => void;
  onSearch: () => void;
}) {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const prefix = useLocale() === 'hi' ? '/hi' : '';
  const badges = useBadges();
  const picks = (['overview', 'orders', 'support'] as const).filter((x) => allowed.includes(x));
  return (
    <nav
      aria-label={t('navLabel')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line-card bg-surface pb-[env(safe-area-inset-bottom)] nav:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {picks.map((x) => {
          const Icon = SECTION_ICON[x];
          const on = x === current;
          return (
            <li key={x}>
              <PortalNavLink
                prefetch={false}
                href={partHref(prefix, x)}
                aria-current={on ? 'page' : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-[11px] font-bold focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-focus ${
                  on ? 'text-accent-soft-text' : 'text-muted'
                }`}
              >
                <Icon aria-hidden="true" className="size-5" strokeWidth={1.9} />
                <span className="max-w-full truncate">{x === 'overview' ? s('home') : t(`nav_${x}`)}</span>
                {badges[x] ? (
                  <span className="absolute top-1 right-3 rounded-pill bg-warning-bg px-1.5 text-[10px] text-warning tabular-nums">
                    {badges[x]}
                    <span className="sr-only"> {s('waiting')}</span>
                  </span>
                ) : null}
              </PortalNavLink>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={onSearch}
            className="flex min-h-14 w-full flex-col items-center justify-center gap-1 text-[11px] font-bold text-muted focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-focus"
          >
            <Search aria-hidden="true" className="size-5" />
            {s('searchShort')}
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={onMenu}
            className="flex min-h-14 w-full flex-col items-center justify-center gap-1 text-[11px] font-bold text-muted focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-focus"
          >
            <Menu aria-hidden="true" className="size-5" />
            {s('more')}
          </button>
        </li>
      </ul>
    </nav>
  );
}
