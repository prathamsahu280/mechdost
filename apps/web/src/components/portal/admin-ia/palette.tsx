'use client';

import { Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { SETTINGS_CATEGORIES, matchesQuery } from '@/lib/admin-settings-registry';
import type { AdminSection } from '@/lib/sections';
import { SECTION_ICON } from '../admin-console';
import { groupLabel, ui } from './copy';
import { DialogSheet } from './dialog-sheet';
import { groupOf, type IaGroup } from './trees';

interface Entry {
  key: string;
  label: string;
  hint: string;
  href: string;
  section: AdminSection;
}

/**
 * Command palette (Ctrl/Cmd + K, or the search field in the top bar): jump to any admin section or any settings
 * category by typing. It only navigates; the existing header search (pages, features, single settings) keeps working
 * for the storefront. Closable with Esc, the backdrop, or choosing an entry.
 */
export function Palette({
  open,
  onClose,
  sections,
  tree,
}: {
  open: boolean;
  onClose: () => void;
  sections: readonly AdminSection[];
  tree: readonly IaGroup[];
}) {
  const t = useTranslations('portal');
  const s = useTranslations('adminSettings');
  const locale = useLocale();
  const router = useRouter();
  const prefix = locale === 'hi' ? '/hi' : '';
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);

  const entries = useMemo<Entry[]>(() => {
    const pages = sections.map((sec) => ({
      key: sec,
      label: t(`nav_${sec}`),
      hint: groupLabel(groupOf(tree, sec)?.id ?? '', locale),
      href: `${prefix}/admin${sec === 'overview' ? '' : `/${sec}`}`,
      section: sec,
    }));
    const settings = sections.includes('settings')
      ? SETTINGS_CATEGORIES.map((c) => ({
          key: `settings-${c.id}`,
          label: s(`cat_${c.id}`),
          hint: ui('settingsJump', locale),
          href: `${prefix}/admin/settings?cat=${c.id}`,
          section: 'settings' as const,
        }))
      : [];
    return [...pages, ...settings];
  }, [sections, tree, t, s, locale, prefix]);

  const shown = entries.filter((e) => matchesQuery(`${e.label} ${e.hint}`, query)).slice(0, 12);

  useEffect(() => {
    if (open) {
      setQuery('');
      setIndex(0);
    }
  }, [open]);

  function go(e: Entry | undefined) {
    if (!e) return;
    onClose();
    router.push(e.href);
  }

  return (
    <DialogSheet
      open={open}
      onClose={onClose}
      label={ui('search', locale)}
      closeLabel={ui('close', locale)}
      side="top"
    >
      <div className="flex items-center gap-3 border-b border-line-card px-4">
        <Search aria-hidden="true" className="size-5 shrink-0 text-muted" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="ia-palette-list"
          aria-activedescendant={shown[index] ? `ia-pal-${shown[index].key}` : undefined}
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
          placeholder={ui('search', locale)}
          aria-label={ui('search', locale)}
          className="min-h-14 w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
        />
      </div>
      <ul
        id="ia-palette-list"
        role="listbox"
        aria-label={ui('quick', locale)}
        className="max-h-[50vh] overflow-y-auto p-2"
      >
        {shown.length === 0 ? (
          <li className="px-3 py-4 text-sm text-muted">{ui('noResults', locale)}</li>
        ) : null}
        {shown.map((e, i) => {
          const Icon = SECTION_ICON[e.section];
          return (
            <li
              key={e.key}
              id={`ia-pal-${e.key}`}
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
