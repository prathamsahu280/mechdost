'use client';

import { ChevronRight, Search, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { HASH_TARGET_EVENT } from '@/lib/admin-hash-target';
import type { AdminIndex, buildAdminPlaces, findPlaces } from '@/lib/admin-palette-search';
import type { AdminPlace } from '@/lib/admin-place';
import { readAdminRecent, rememberPlace } from '@/lib/admin-recent';
import { matchesQuery } from '@/lib/admin-settings-registry';
import { track } from '@/lib/analytics';
import type { AdminSection } from '@/lib/sections';
import { useAdminAccess } from '@/lib/use-admin-permissions';
import { SECTION_ICON } from '../admin-console';
import { DialogSheet } from './dialog-sheet';
import { partHref } from './sub-sections';
import { ADMIN_TREE, groupOf, treeSections } from './trees';

/** The matcher and the index of every place, loaded once per language when the box first opens. */
interface Finder {
  build: typeof buildAdminPlaces;
  find: typeof findPlaces;
  index: AdminIndex;
}
const finders = new Map<string, Finder>();

/** A search that waits longer than this for its index goes on with the names of the screens. */
const INDEX_WAIT_MS = 3_000;

async function readFinder(locale: string): Promise<Finder | null> {
  try {
    const m = await import('@/lib/admin-palette-search');
    const index = await m.loadAdminIndex(locale);
    if (!index) return null;
    const finder = { build: m.buildAdminPlaces, find: m.findPlaces, index };
    finders.set(locale, finder);
    return finder;
  } catch {
    return null;
  }
}

/**
 * Null while it loads. `missing` = it could not be read, or takes too long: the box then finds the screens by their names, and
 * stays with that until it is opened again. An index that comes late is kept for the next time; it moves no row now.
 */
function useFinder(locale: string, open: boolean): Finder | 'missing' | null {
  const [finder, setFinder] = useState<Finder | 'missing' | null>(finders.get(locale) ?? null);
  useEffect(() => {
    if (!open) return;
    const ready = finders.get(locale);
    if (ready) {
      setFinder(ready);
      return;
    }
    setFinder(null);
    let waiting = true;
    const settle = (next: Finder | null) => {
      if (!waiting) return;
      waiting = false;
      window.clearTimeout(timer);
      setFinder(next ?? 'missing');
    };
    const timer = window.setTimeout(() => {
      settle(null);
    }, INDEX_WAIT_MS);
    void readFinder(locale).then(settle);
    return () => {
      waiting = false;
      window.clearTimeout(timer);
    };
  }, [open, locale]);
  return finder;
}

type From = 'recent' | 'screens' | 'results';
interface Group {
  from: From;
  /** Shown over the group; results have none (the box says what they are). */
  label: string | null;
  places: readonly AdminPlace[];
}

/**
 * The search of the admin (Ctrl/Cmd + K, or the field in the top bar; founder 2026-12-25): type what you look for in
 * English, Hinglish or Hindi and open the screen, the tab or the setting. Empty, it offers the screens this person opened
 * last on this device, then every screen in the order of the menu. It only navigates, and lists only what this person may
 * open. The list is drawn once it is final: a row never moves under somebody who already presses Enter, and an Enter on typed
 * words that comes before the list is kept for it (typing on or closing drops it). When the index cannot be read, every screen
 * is still found by its name. Closable with Esc, the backdrop, or choosing a place. What is typed is neither kept nor sent.
 */
export function Palette({
  open,
  onClose,
  sections,
  current,
}: {
  open: boolean;
  onClose: () => void;
  sections: readonly AdminSection[];
  /** The screen on display: not offered as "opened last". */
  current: AdminSection;
}) {
  const s = useTranslations('adminShell');
  const t = useTranslations('portal');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const router = useRouter();
  const access = useAdminAccess();
  const loaded = useFinder(locale, open);
  const finder = loaded === 'missing' ? null : loaded;
  // Also while it is not known what this person may open: their tabs would come into the list later.
  const waiting = loaded === null || access.status === 'loading';
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [recent, setRecent] = useState<readonly string[]>([]);
  /** Enter was pressed on typed words before the list was there: the first result opens as soon as it is. */
  const [enterWaits, setEnterWaits] = useState(false);

  const screens = useMemo<AdminPlace[]>(
    () =>
      treeSections(ADMIN_TREE)
        .filter((sec) => sections.includes(sec))
        .map((sec) => ({
          id: sec,
          section: sec,
          kind: 'screen',
          title: t(`nav_${sec}`),
          parent: null,
          href: partHref('', sec),
          keywords: [],
        })),
    [sections, t],
  );
  const places = useMemo(
    () => (open && finder ? finder.build(screens, finder.index, access) : screens),
    [open, finder, screens, access],
  );

  const groups = useMemo<Group[]>(() => {
    if (waiting) return [];
    if (query.trim() !== '')
      return [
        {
          from: 'results',
          label: null,
          places: finder ? finder.find(query, places) : screens.filter((p) => matchesQuery(p.title, query)),
        },
      ];
    const byId = new Map(places.map((p) => [p.id, p]));
    const last = recent.flatMap((id) => (id === current ? [] : (byId.get(id) ?? [])));
    return [
      { from: 'recent' as const, label: s('searchRecent'), places: last },
      { from: 'screens' as const, label: s('searchScreens'), places: screens },
    ].filter((g) => g.places.length > 0);
  }, [waiting, query, finder, places, screens, recent, current, s]);
  const shown = groups.flatMap((g) => g.places.map((place) => ({ place, from: g.from })));
  /** Where a group's first row stands in the whole list (arrow keys walk through all groups). */
  const startOf = (from: From) => shown.findIndex((row) => row.from === from);
  /** By the place, not by its position: a new first result is then a new active option for a screen reader. */
  const optionId = (row: (typeof shown)[number]) => `admin-pal-${row.from}-${row.place.id}`;
  const active = shown[index];
  const nothing = !waiting && shown.length === 0;
  const activeId = active ? optionId(active) : undefined;

  useEffect(() => {
    if (open && activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId, open]);

  // How many were found, said once the typing pauses, and only for a search.
  const [said, setSaid] = useState('');
  const count = waiting || query.trim() === '' ? '' : s('resultsCount', { count: shown.length });
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSaid(count);
    }, 500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [count]);

  useEffect(() => {
    setEnterWaits(false);
    if (open) {
      setQuery('');
      setIndex(0);
      setRecent(readAdminRecent());
    }
  }, [open]);

  function go(row: (typeof shown)[number] | undefined) {
    if (!row) return;
    const { place, from } = row;
    track('admin_palette_go', { dest: place.id, from });
    if (place.id !== 'overview') rememberPlace(place.id);
    onClose();
    router.push(`${prefix}${place.href}`);
    // The same screen, another item on it: the router tells nobody about a new `#anchor`, so say it here.
    const hash = place.href.indexOf('#');
    if (hash >= 0)
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent(HASH_TARGET_EVENT, { detail: place.href.slice(hash + 1) }));
      }, 0);
  }

  useEffect(() => {
    if (!open || waiting || !enterWaits) return;
    setEnterWaits(false);
    go(active);
  });

  return (
    <DialogSheet open={open} onClose={onClose} label={s('search')} closeLabel={s('close')} side="top">
      <div className="flex items-center gap-3 border-b border-line-card px-4">
        <Search aria-hidden="true" className="size-5 shrink-0 text-muted" />
        <input
          autoFocus
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-autocomplete="list"
          aria-expanded={shown.length > 0}
          aria-controls="admin-palette-list"
          aria-activedescendant={activeId}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
            setEnterWaits(false);
          }}
          onKeyDown={(e) => {
            // The Hindi keyboard is still putting a letter together: its Enter and arrows are its own.
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, Math.max(shown.length - 1, 0)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (waiting) setEnterWaits(query.trim() !== '');
              else go(active);
            }
          }}
          placeholder={s('search')}
          aria-label={s('search')}
          className="min-h-14 w-full bg-transparent text-[15px] text-ink outline-none focus-visible:outline-0 placeholder:text-muted"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label={s('close')}
          className="press -mr-2 inline-grid size-11 shrink-0 place-items-center rounded-button text-muted hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      {nothing ? <p className="px-5 py-4 text-sm text-muted">{s('noResults')}</p> : null}
      <p role="status" className="sr-only">
        {nothing ? s('noResults') : said}
      </p>
      {waiting ? (
        <div className="space-y-2 p-4" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton h-9 rounded-button" />
          ))}
        </div>
      ) : null}
      <div
        id="admin-palette-list"
        role="listbox"
        aria-label={s('quick')}
        // Chrome puts a scrolling box into the Tab order; the arrow keys of the field walk this list.
        tabIndex={-1}
        aria-busy={waiting || undefined}
        className={`max-h-[56vh] overflow-y-auto overscroll-contain ${waiting || nothing ? '' : 'p-2'}`}
      >
        {groups.map((g) => (
          <div
            key={g.from}
            {...(g.label === null
              ? { role: 'presentation' }
              : { role: 'group', 'aria-labelledby': `admin-pal-g-${g.from}` })}
          >
            {g.label === null ? null : (
              <p
                id={`admin-pal-g-${g.from}`}
                role="presentation"
                className="px-3 pt-2 pb-1 text-xs font-bold text-muted"
              >
                {g.label}
              </p>
            )}
            {g.places.map((place, nth) => {
              const i = startOf(g.from) + nth;
              const on = i === index;
              const Icon = SECTION_ICON[place.section];
              return (
                <div
                  key={place.id}
                  id={optionId({ place, from: g.from })}
                  role="option"
                  aria-selected={on}
                  data-place={place.id}
                  onMouseMove={() => {
                    setIndex(i);
                  }}
                  onClick={() => {
                    go(shown[i]);
                  }}
                  className={`relative flex min-h-11 cursor-pointer items-center gap-3 rounded-button px-3 py-1.5 text-sm ${
                    on
                      ? 'bg-accent-soft text-accent-soft-text before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-accent-button forced-colors:outline-2 forced-colors:-outline-offset-2'
                      : 'text-ink'
                  }`}
                >
                  <Icon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.9} />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    {place.parent === null ? null : (
                      <>
                        {place.parent}
                        <span className="sr-only">, </span>
                        <ChevronRight aria-hidden="true" className="mx-0.5 inline size-4 align-[-0.2em]" />
                      </>
                    )}
                    <span className="font-bold">{place.title}</span>
                  </span>
                  {place.id === 'overview' ? null : (
                    <span className="hidden shrink-0 text-xs text-muted tab:inline">
                      {s(`group_${groupOf(ADMIN_TREE, place.section)?.id ?? 'b_home'}`)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </DialogSheet>
  );
}
