'use client';

import { Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { track } from '@/lib/analytics';
import { SETTINGS_CATEGORIES, matchesQuery } from '@/lib/admin-settings-registry';
import type { AdminSection } from '@/lib/sections';
import { SECTION_ICON } from '../admin-console';
import { DialogSheet } from './dialog-sheet';
import { PALETTE_PARTS } from './section-parts';
import { partHref } from './sub-sections';
import { ADMIN_TREE, groupOf } from './trees';

interface Entry {
  key: string;
  label: string;
  hint: string;
  href: string;
  section: AdminSection;
}

/**
 * Command palette (Ctrl/Cmd + K, or the search field in the top bar): jump to any admin section, to a named part of a
 * section (an order queue, price requests) or to any settings category by typing. It only navigates; the access table
 * already limits `sections` to what this staff member may open. Closable with Esc, the backdrop, or choosing an entry.
 */
export function Palette({
  open,
  onClose,
  sections,
}: {
  open: boolean;
  onClose: () => void;
  sections: readonly AdminSection[];
}) {
  const s = useTranslations('adminShell');
  const t = useTranslations('portal');
  const st = useTranslations('adminSettings');
  const prefix = useLocale() === 'hi' ? '/hi' : '';
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);

  const entries = useMemo<Entry[]>(() => {
    const group = (sec: AdminSection) => s(`group_${groupOf(ADMIN_TREE, sec)?.id ?? 'b_home'}`);
    const pages = sections.map((sec) => ({
      key: sec,
      label: t(`nav_${sec}`),
      hint: group(sec),
      href: partHref(prefix, sec),
      section: sec,
    }));
    const parts = PALETTE_PARTS.filter((p) => sections.includes(p.section)).map((p) => ({
      key: `${p.section}-${p.tab}`,
      label: `${t(`nav_${p.section}`)} · ${t(p.labelKey)}`,
      hint: group(p.section),
      href: partHref(prefix, p.section, p.tab),
      section: p.section,
    }));
    const settings = sections.includes('settings')
      ? SETTINGS_CATEGORIES.map((c) => ({
          key: `settings-${c.id}`,
          label: st(`cat_${c.id}`),
          hint: s('settingsJump'),
          href: `${prefix}/admin/settings?cat=${c.id}`,
          section: 'settings' as const,
        }))
      : [];
    return [...pages, ...parts, ...settings];
  }, [sections, s, t, st, prefix]);

  const shown = entries.filter((e) => matchesQuery(`${e.label} ${e.hint}`, query)).slice(0, 12);

  useEffect(() => {
    document.getElementById(`admin-pal-${shown[index]?.key ?? ''}`)?.scrollIntoView({ block: 'nearest' });
  }, [index, shown]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setIndex(0);
    }
  }, [open]);

  function go(e: Entry | undefined) {
    if (!e) return;
    track('click', { id: 'admin_palette_go', path: window.location.pathname });
    onClose();
    router.push(e.href);
  }

  return (
    <DialogSheet open={open} onClose={onClose} label={s('search')} closeLabel={s('close')} side="top">
      <div className="flex items-center gap-3 border-b border-line-card px-4">
        <Search aria-hidden="true" className="size-5 shrink-0 text-muted" />
        <input
          autoFocus
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={shown.length > 0}
          aria-controls="admin-palette-list"
          aria-activedescendant={shown[index] ? `admin-pal-${shown[index].key}` : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, Math.max(shown.length - 1, 0)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              go(shown[index]);
            }
          }}
          placeholder={s('search')}
          aria-label={s('search')}
          className="min-h-14 w-full bg-transparent text-[15px] text-ink outline-none focus-visible:outline-0 placeholder:text-muted"
        />
      </div>
      <p role="status" className={shown.length === 0 ? 'px-5 py-4 text-sm text-muted' : 'sr-only'}>
        {shown.length === 0 ? s('noResults') : s('resultsCount', { count: shown.length })}
      </p>
      <ul
        id="admin-palette-list"
        role="listbox"
        aria-label={s('quick')}
        className="max-h-[50vh] overflow-y-auto p-2"
      >
        {shown.map((e, i) => {
          const Icon = SECTION_ICON[e.section];
          return (
            <li
              key={e.key}
              id={`admin-pal-${e.key}`}
              role="option"
              aria-selected={i === index}
              onMouseEnter={() => {
                setIndex(i);
              }}
              onClick={() => {
                go(e);
              }}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-button px-3 text-sm font-bold ${
                i === index ? 'bg-accent-soft text-accent-soft-text' : 'text-ink'
              }`}
            >
              <Icon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.9} />
              <span className="min-w-0 flex-1">{e.label}</span>
              <span className="text-xs font-normal text-muted">{e.hint}</span>
            </li>
          );
        })}
      </ul>
    </DialogSheet>
  );
}
