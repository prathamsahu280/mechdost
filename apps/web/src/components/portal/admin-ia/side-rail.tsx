'use client';

import {
  Activity,
  ChartPie,
  Cog,
  Home,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Store,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { track } from '@/lib/analytics';
import { PortalNavLink } from '../portal-nav-link';
import type { GroupId } from './trees';

/** The folded side menu (spec 08 "The side menu folds", founder 2026-12-26): one button, Home and one icon per group. */
const GROUP_ICON: Record<GroupId, LucideIcon> = {
  b_home: Home,
  b_operate: Activity,
  b_people: Users,
  b_catalogue: Package,
  b_storefront: Store,
  b_money: ChartPie,
  b_system: Cog,
};

const cell =
  'press relative grid size-11 place-items-center rounded-button focus-visible:outline-3 focus-visible:outline-focus';
const colour = (on: boolean) => (on ? 'bg-accent-soft text-accent-soft-text' : 'text-ink hover:bg-pill');

/**
 * The name beside an icon, on pointer and on keyboard focus; Escape puts it away (WCAG 1.4.13). The button carries the same
 * name itself, so a reader is not told twice.
 */
export function Tipped({ text, children }: { text: string; children: ReactNode }) {
  const [hidden, setHidden] = useState(false);
  const back = () => {
    setHidden(false);
  };
  return (
    <span
      className="group/tip relative flex justify-center"
      onMouseLeave={back}
      onBlur={back}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setHidden(true);
      }}
    >
      {children}
      {hidden ? null : (
        <span
          aria-hidden="true"
          data-rail-tip
          className="invisible absolute top-1/2 left-full z-40 -translate-y-1/2 pl-2 group-hover/tip:visible group-has-[:focus-visible]/tip:visible group-has-[[aria-expanded=true][aria-haspopup]]/tip:invisible"
        >
          <span className="block rounded-tile border border-line-card bg-surface px-2.5 py-1.5 text-xs font-bold whitespace-nowrap text-ink shadow-float">
            {text}
          </span>
        </span>
      )}
    </span>
  );
}

/** The one button that folds and opens the side menu: the same element in both, so the focus stays on it. */
export function FoldButton({
  folded,
  controls,
  onToggle,
}: {
  folded: boolean;
  controls: string;
  onToggle: () => void;
}) {
  const s = useTranslations('adminShell');
  const Icon = folded ? PanelLeftOpen : PanelLeftClose;
  const tip = s(folded ? 'sideOpen' : 'sideFold');
  return (
    <div className={folded ? 'mb-1' : 'absolute top-0 right-0 z-10'}>
      <Tipped text={tip}>
        <button
          type="button"
          data-side-fold
          aria-label={s('sideMenu')}
          aria-expanded={!folded}
          aria-controls={controls}
          aria-keyshortcuts="Control+B Meta+B"
          onClick={onToggle}
          className={`press grid place-items-center rounded-button text-muted hover:bg-pill hover:text-ink focus-visible:outline-3 focus-visible:outline-focus ${
            folded ? 'size-11' : 'size-11 pointer-fine:size-8'
          }`}
        >
          <Icon aria-hidden="true" className="size-[18px]" strokeWidth={1.9} />
        </button>
      </Tipped>
    </div>
  );
}

export interface RailGroup {
  id: GroupId;
  label: string;
  /** What waits in the group, all its sections together. */
  count: number;
  /** The open page is one of this group's. */
  current: boolean;
  /** The group's entries, as the open tree lists them. */
  entries: ReactNode;
}

/**
 * Home and the groups as icons. A group's entries open in a small panel beside the rail: one at a time, the focus goes in,
 * and it closes by choosing, Escape (the focus comes back), pressing outside or tabbing out.
 */
export function SideRail({
  home,
  groups,
}: {
  home: { href: string; current: boolean } | null;
  groups: readonly RailGroup[];
}) {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const id = useId();
  const [open, setOpen] = useState<GroupId | null>(null);
  const [place, setPlace] = useState<CSSProperties>({});
  const list = useRef<HTMLUListElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<GroupId, HTMLButtonElement>());

  useLayoutEffect(() => {
    const button = open ? buttons.current.get(open) : undefined;
    const box = panel.current;
    if (!button || !box) return;
    const at = button.getBoundingClientRect();
    // Beside its icon, moved up when it would run out of the window.
    setPlace({
      left: at.right + 8,
      top: Math.max(60, Math.min(at.top, window.innerHeight - box.offsetHeight - 8)),
    });
    (box.querySelector<HTMLElement>('[aria-current]') ?? box.querySelector<HTMLElement>('a, button'))?.focus({
      preventScroll: true,
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const within = list.current?.querySelector(`[data-rail-group="${open}"]`);
      if (e.target instanceof Node && !within?.contains(e.target)) setOpen(null);
    };
    const gone = () => {
      setOpen(null);
    };
    document.addEventListener('pointerdown', away);
    window.addEventListener('resize', gone);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('resize', gone);
    };
  }, [open]);

  const close = (group: GroupId) => {
    setOpen(null);
    buttons.current.get(group)?.focus();
  };

  return (
    <nav aria-label={t('navLabel')} data-side-rail>
      <ul ref={list} className="space-y-1">
        {home ? (
          <li>
            <Tipped text={s('home')}>
              <PortalNavLink
                prefetch={false}
                href={home.href}
                aria-label={s('home')}
                aria-current={home.current ? 'page' : undefined}
                className={`${cell} ${colour(home.current)}`}
              >
                <Home aria-hidden="true" className="size-5" strokeWidth={1.9} />
              </PortalNavLink>
            </Tipped>
          </li>
        ) : null}
        {groups.map((g) => {
          const Icon = GROUP_ICON[g.id];
          const isOpen = open === g.id;
          return (
            <li
              key={g.id}
              data-rail-group={g.id}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && isOpen) {
                  e.preventDefault();
                  close(g.id);
                }
              }}
              onBlur={(e) => {
                const to = e.relatedTarget;
                if (isOpen && to instanceof Node && !e.currentTarget.contains(to)) setOpen(null);
              }}
            >
              <Tipped text={g.label}>
                <button
                  ref={(el) => {
                    if (el) buttons.current.set(g.id, el);
                    else buttons.current.delete(g.id);
                  }}
                  type="button"
                  aria-haspopup="true"
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? `${id}-${g.id}` : undefined}
                  aria-label={g.count > 0 ? `${g.label}, ${String(g.count)} ${s('waiting')}` : g.label}
                  data-current={g.current ? true : undefined}
                  onClick={() => {
                    if (!isOpen) track('click', { id: `admin_rail_${g.id}`, path: window.location.pathname });
                    setOpen(isOpen ? null : g.id);
                  }}
                  className={`${cell} ${colour(g.current)} ${isOpen && !g.current ? 'bg-pill' : ''}`}
                >
                  <Icon aria-hidden="true" className="size-5" strokeWidth={1.9} />
                  {g.count > 0 ? (
                    <span
                      aria-hidden="true"
                      className="absolute -top-0.5 -right-0.5 rounded-pill bg-warning-bg px-1 text-[10px] leading-4 font-bold text-warning tabular-nums"
                    >
                      {g.count > 99 ? '99+' : g.count}
                    </span>
                  ) : null}
                </button>
              </Tipped>
              {isOpen ? (
                <div
                  ref={panel}
                  id={`${id}-${g.id}`}
                  role="group"
                  aria-label={g.label}
                  data-rail-panel
                  style={place}
                  // Choosing closes it: a section or a part of the page (their own handlers have run by now).
                  onClick={(e) => {
                    if (e.target instanceof Element && e.target.closest('a, button')) close(g.id);
                  }}
                  className="fixed z-40 max-h-[calc(100dvh-68px)] w-64 overflow-y-auto overscroll-contain rounded-tile border border-line-card bg-surface p-2 shadow-float transition-opacity duration-150 motion-reduce:transition-none starting:opacity-0"
                >
                  <p aria-hidden="true" className="px-2 pb-1 text-xs font-bold text-muted">
                    {g.label}
                  </p>
                  <ul className="space-y-0.5">{g.entries}</ul>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
