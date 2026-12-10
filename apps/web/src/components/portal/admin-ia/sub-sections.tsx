'use client';

import { useTranslations } from 'next-intl';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { AdminSection } from '@/lib/sections';

/**
 * Sub-sections of a section (admin IA proposal 2026-12-10). Every admin page already has parts (queues, panels, forms
 * with headings) but no way to reach them but scrolling: Notifications is one 17,000 px page, Partners hides the
 * partner list below three forms. This reads the section's existing blocks from the page and offers them as one
 * consistent sub-navigation: tab-style (one part at a time, nothing removed, nothing invented) for the sections in
 * `TAB_SECTIONS`, a "jump to" list for the others. A real build passes the parts as props instead of reading the DOM.
 */
export interface SubItem {
  id: string;
  label: string;
  /** Count in the heading ("Needs routing 3"), when it has one. */
  count: number | null;
  els: HTMLElement[];
}

/** Sections whose parts are shown one at a time. */
const TAB_SECTIONS: readonly AdminSection[] = [
  'orders',
  'services',
  'partners',
  'notifications',
  'coins',
  'customers',
];

/** Sections that already have their own sub-navigation (settings categories, the roadside tabs) or are a home screen. */
const NO_SUB_NAV: readonly AdminSection[] = ['overview', 'settings', 'roadside'];

const TRAILING_COUNT = /\s*\(?(\d+)\)?\s*$/;

function headingOf(block: HTMLElement): HTMLElement | null {
  return block.querySelector<HTMLElement>('h2, h3');
}

/** Blocks of the section: the children of the page after the header, descending through plain wrappers. */
function blocksOf(root: HTMLElement): HTMLElement[] {
  let blocks = [...root.children].slice(1) as HTMLElement[];
  for (let i = 0; i < 3 && blocks.length === 1 && blocks[0] && !headingDirect(blocks[0]); i += 1) {
    const only = blocks[0];
    if (only.children.length < 2 && only.children.length !== 1) break;
    blocks = [...only.children] as HTMLElement[];
  }
  return blocks;
}

function headingDirect(el: HTMLElement): boolean {
  return [...el.children].some((c) => /^H[2-4]$/.test(c.tagName));
}

export function scanSubSections(root: HTMLElement, mainLabel: string): SubItem[] {
  const items: SubItem[] = [];
  const blocks = blocksOf(root);
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    if (!block) continue;
    if (block.getAttribute('role') === 'tablist') {
      const panel = blocks[i + 1];
      const label = mainLabel;
      items.push({
        id: `p${String(i)}`,
        label,
        count: null,
        els: panel?.getAttribute('role') === 'tabpanel' ? [block, panel] : [block],
      });
      if (panel?.getAttribute('role') === 'tabpanel') i += 1;
      continue;
    }
    const heading = headingOf(block);
    if (heading && !block.closest('dialog')) {
      const raw = heading.textContent.trim();
      const m = TRAILING_COUNT.exec(raw);
      // A heading that is only a number is not a label.
      const label = raw.replace(TRAILING_COUNT, '').trim() || raw;
      items.push({ id: `p${String(i)}`, label, count: m ? Number(m[1]) : null, els: [block] });
    } else if (items.length === 0 && block.querySelector('form, ul, ol, fieldset, table')) {
      // The page's main body without its own heading (Home layout, Site content): named like the section.
      items.push({ id: `p${String(i)}`, label: mainLabel, count: null, els: [block] });
    }
  }
  return items;
}

interface SubState {
  items: readonly SubItem[];
  active: string | null;
  tabMode: boolean;
  select: (id: string) => void;
}

const SubContext = createContext<SubState>({
  items: [],
  active: null,
  tabMode: false,
  select: () => undefined,
});
export const useSubSections = () => useContext(SubContext);

/** Provides the section's parts to the header (tabs) and the rail (Option B); owns the show/hide of the parts. */
export function SubSectionsProvider({
  section,
  scope,
  children,
}: {
  section: AdminSection;
  scope: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const t = useTranslations('portal');
  const mainLabel = t(`nav_${section}`);
  const tabMode = TAB_SECTIONS.includes(section);
  const [items, setItems] = useState<readonly SubItem[]>([]);
  const [chosen, setChosen] = useState<{ section: AdminSection; id: string } | null>(null);
  const signature = useRef('');

  useEffect(() => {
    const host = scope.current;
    if (!host) return;
    let frame = 0;
    const scan = () => {
      frame = 0;
      const root = host.querySelector<HTMLElement>('[data-portal-section]');
      if (!root) return;
      const next = NO_SUB_NAV.includes(section) ? [] : scanSubSections(root, mainLabel);
      const sig = next.map((i) => `${i.id}:${i.label}:${String(i.count)}`).join('|');
      if (sig === signature.current) {
        // New elements may have mounted inside the same blocks: refresh the element references quietly.
        return;
      }
      signature.current = sig;
      setItems(next);
    };
    const observer = new MutationObserver(() => {
      if (frame === 0) frame = requestAnimationFrame(scan);
    });
    observer.observe(host, { childList: true, subtree: true });
    signature.current = '';
    setItems([]);
    scan();
    return () => {
      observer.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [scope, section, mainLabel]);

  const own = chosen?.section === section ? chosen.id : null;
  const firstBusy =
    items.find((i) => (i.count ?? 0) > 0)?.id ??
    items.find((i) => i.els[0]?.getAttribute('role') === 'tablist')?.id;
  const active =
    items.length < 2 ? null : (items.find((i) => i.id === own)?.id ?? firstBusy ?? items[0]?.id ?? null);

  // Show one part at a time (tab sections). `display: none` inline: a part with `flex` or `grid` ignores `hidden`.
  useEffect(() => {
    if (!tabMode || active === null) return;
    for (const item of items) for (const el of item.els) el.style.display = item.id === active ? '' : 'none';
    return () => {
      for (const item of items) for (const el of item.els) el.style.display = '';
    };
  }, [items, active, tabMode]);

  const select = useCallback(
    (id: string) => {
      setChosen({ section, id });
      if (!tabMode) {
        const el = items.find((i) => i.id === id)?.els[0];
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [items, section, tabMode],
  );

  const value = useMemo<SubState>(
    () => ({ items, active, tabMode, select }),
    [items, active, tabMode, select],
  );
  return <SubContext.Provider value={value}>{children}</SubContext.Provider>;
}
