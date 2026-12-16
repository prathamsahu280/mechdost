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
 * Nothing is read from the page: a panel not wrapped in `Part` is simply always shown.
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
      const next = new URLSearchParams(params.toString());
      next.set('tab', id);
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router, section],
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

/** One panel of a section. Shown when it is the active part, or when the section declared fewer than two parts. */
export function Part({ id, children }: { id: string; children: ReactNode }) {
  const { active } = useContext(PartsContext);
  if (active !== null && active !== id) return null;
  return <>{children}</>;
}

/** The address of a part: `/admin/<section>?tab=<id>` (Home rows, the palette and links use it). */
export function partHref(prefix: string, section: AdminSection, tab?: string): string {
  const base = `${prefix}/admin${section === 'overview' ? '' : `/${section}`}`;
  return tab ? `${base}?tab=${tab}` : base;
}
