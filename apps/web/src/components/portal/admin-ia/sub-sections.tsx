'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { track } from '@/lib/analytics';
import type { AdminSection } from '@/lib/sections';

/**
 * Parts of a section (spec 08 "Admin shell"): a section that has several panels declares them in code with
 * `useSectionParts` and wraps each panel in `<Part id>`. The shell shows the declared parts as one tab row in the
 * sticky header and as the nested list under the section in the side tree; one part shows at a time. The chosen part
 * lives in the address (`?tab=<id>`), so a Home row, the command palette or a shared link opens the right one.
 * Nothing is read from the page: a panel not wrapped in `Part` is simply always shown, and one in a `Part` needs its section
 * to declare it.
 */
export interface PartInfo {
  /** Stable code used in `?tab=` (never translated). */
  id: string;
  label: string;
  /** Count shown on the tab ("Needs routing 3"); omit when the part has none or it is still loading. */
  count?: number | null;
}

interface PartsState {
  items: readonly PartInfo[];
  active: string | null;
  select: (id: string) => void;
  /** Used by the section: register its parts (replaces the previous list). */
  register: (parts: readonly PartInfo[], preferred: string | null) => void;
  clear: () => void;
}

const NONE: PartsState = {
  items: [],
  active: null,
  select: () => undefined,
  register: () => undefined,
  clear: () => undefined,
};
const PartsContext = createContext<PartsState>(NONE);

export const useSubSections = () => useContext(PartsContext);

/** Provided by the shell, once, around the side tree, the header and the section. */
export function SubSectionsProvider({ section, children }: { section: AdminSection; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [items, setItems] = useState<readonly PartInfo[]>([]);
  const [preferred, setPreferred] = useState<string | null>(null);
  const wanted = params.get('tab');
  const active =
    items.length < 2
      ? null
      : (items.find((i) => i.id === wanted)?.id ??
        items.find((i) => i.id === preferred)?.id ??
        items[0]?.id ??
        null);

  const register = useCallback((parts: readonly PartInfo[], pref: string | null) => {
    setItems((prev) =>
      prev.length === parts.length && prev.every((p, i) => same(p, parts[i])) ? prev : parts,
    );
    setPreferred(pref);
  }, []);
  const clear = useCallback(() => {
    setItems([]);
    setPreferred(null);
  }, []);

  const select = useCallback(
    (id: string) => {
      track('click', { id: `admin_part_${section}_${id}`, path: pathname });
      // The part that is open already is no step to come back from.
      if (id === active) return;
      const next = new URLSearchParams(params.toString());
      next.set('tab', id);
      // A step of its own: Back returns to the part before, not to the screen before (review 2026-12-25).
      router.push(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [active, params, pathname, router, section],
  );

  const value = useMemo<PartsState>(
    () => ({ items, active, select, register, clear }),
    [items, active, select, register, clear],
  );
  return <PartsContext.Provider value={value}>{children}</PartsContext.Provider>;
}

function same(a: PartInfo, b: PartInfo | undefined): boolean {
  return a.id === b?.id && a.label === b.label && (a.count ?? null) === (b.count ?? null);
}

/**
 * A section declares its parts. `preferred` is the part to open when the address names none (for example the first
 * queue that has work in it); the section passes `null` to open the first.
 */
export function useSectionParts(parts: readonly PartInfo[], preferred: string | null = null) {
  const { register, clear } = useContext(PartsContext);
  const signature = parts.map((p) => `${p.id}|${p.label}|${String(p.count ?? '')}`).join(';');
  useEffect(() => {
    register(parts, preferred);
    // `signature` stands for `parts`: a new array with the same content must not re-register.
  }, [signature, preferred, register]);
  useEffect(() => clear, [clear]);
}

/**
 * One panel of a section: on screen when it is the open part. Until the section has declared its parts nothing is: for a
 * moment every panel stood there, and each asked the API for its list (Partners seven, Catalogue six), which is how thirty
 * screens became too many requests (founder 2026-12-25; spec 13 "Staff reading the admin").
 */
export function Part({ id, children }: { id: string; children: ReactNode }) {
  const { items, active } = useContext(PartsContext);
  return partShown(id, items, active) ? <>{children}</> : null;
}

/** `active` is null with fewer than two parts: a single one is the section. */
export function partShown(id: string, items: readonly PartInfo[], active: string | null): boolean {
  return items.length > 0 && (active ?? items[0]?.id) === id;
}

function addressWith(name: string, value: string | null): string {
  const next = new URLSearchParams(window.location.search);
  if (value === null) next.delete(name);
  else next.set(name, value);
  const query = next.toString();
  return `${window.location.pathname}${query ? `?${query}` : ''}`;
}

/**
 * One parameter of the address changes without asking the server for the page again: Next keeps `useSearchParams` in
 * step with `history.replaceState`, as long as the call does not hand it Next's own state object. `null` takes it out.
 * The address only follows what is on the page (the dates, an opened record); for a step somebody takes: `pushParam`.
 */
export function replaceParam(name: string, value: string | null): void {
  window.history.replaceState(null, '', addressWith(name, value));
}

/** The same as a step of its own, for a tab somebody presses: Back returns to the tab before it (review 2026-12-25). */
export function pushParam(name: string, value: string): void {
  window.history.pushState(null, '', addressWith(name, value));
}

/**
 * A screen's own row of tabs (Delivery, Quotes, Reviews, Analytics ...) with an address, like the shell's parts:
 * `/admin/<section>?tab=<id>`. The tab the address names wins as long as this person has it; without one the screen
 * opens on `preferred`, else on its first tab. `null` = no tab yet (the access is still loading). `param` = another name in the
 * address, for a row of tabs inside a part (`?tab=cod&view=approved`).
 */
export function useTabParam<T extends string>(
  tabs: readonly T[],
  preferred: T | null = null,
  param: 'tab' | 'view' = 'tab',
): [tab: T | null, open: (tab: T) => void] {
  const wanted = useSearchParams().get(param);
  const tab = tabFrom(tabs, wanted, preferred);
  const open = useCallback(
    (next: T) => {
      if (next !== tab) pushParam(param, next);
    },
    [param, tab],
  );
  return [tab, open];
}

export function tabFrom<T extends string>(
  tabs: readonly T[],
  wanted: string | null,
  preferred: T | null = null,
): T | null {
  return tabs.find((t) => t === wanted) ?? tabs.find((t) => t === preferred) ?? tabs[0] ?? null;
}

/**
 * The address of a part: `/admin/<section>?tab=<id>` (Home rows, the palette and links use it). The Mechanic Network's
 * console names its own places with `?section=`.
 */
export function partHref(prefix: string, section: AdminSection, tab?: string): string {
  const base = `${prefix}/admin${section === 'overview' ? '' : `/${section}`}`;
  return tab ? `${base}?${section === 'ustaad' ? 'section' : 'tab'}=${tab}` : base;
}
