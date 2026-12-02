'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useImperativeHandle, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { productPhotoPath, variantForWidth } from '@mechdost/shared/product-photos';
import { SUGGEST_MAX, SUGGEST_QUERY_MIN, type SuggestItemDto } from '@mechdost/shared/search-api';
import type { CategoryKey } from '@/demo/categories';
import { suggestSearch } from '@/lib/catalogue-public-api';
import { photoSrc } from '@/lib/photo-src';
import { IMG_FALLBACK_ATTR } from '@/lib/picture-frame';
import { ItemPlaceholder } from '../ui/item-placeholder';
import { isSuggestOpen } from './suggest-open';

/**
 * Search suggestions under the shop search box (spec 02 "Smart search"). WAI-ARIA combobox (list autocomplete,
 * manual selection): the input keeps focus and owns `role="combobox"`, `aria-controls`, `aria-expanded` and
 * `aria-activedescendant` (the host sets them from `onState`); this panel renders the listbox and a polite live
 * count, and handles ↑ ↓ Enter Esc through `handle.onKeyDown`. Loaded only on the first focus (a lazy chunk,
 * budget incident 2026-11-22, spec 16): demo mode runs the shared parser over the demo catalogue, API mode asks
 * `GET /v1/search/suggest` (cached 60 s). Closable: Esc, a click or Tab away, or an empty query.
 */

export interface SuggestState {
  open: boolean;
  activeId: string | undefined;
}

export interface SuggestHandle {
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  close: () => void;
  reopen: () => void;
}

export interface ChosenSuggestion {
  kind: SuggestItemDto['kind'];
  slug: string;
  label: string;
  position: number;
  /** The SKU of the size the words named (a product found by its size), else null. */
  sizeSku: string | null;
}

const DEBOUNCE_MS = 150;

export default function SearchSuggest({
  listId,
  query,
  locale,
  api,
  onState,
  onChoose,
  handle,
}: {
  listId: string;
  query: string;
  locale: string;
  api: boolean;
  onState: (s: SuggestState) => void;
  onChoose: (item: ChosenSuggestion) => void;
  handle: Ref<SuggestHandle>;
}) {
  const t = useTranslations('catalogue');
  const cat = useTranslations('categories');
  const prefix = useId();
  const [items, setItems] = useState<SuggestItemDto[]>([]);
  const [loadedFor, setLoadedFor] = useState('');
  const [active, setActive] = useState(-1);
  // The words the list was closed at (null: not closed); see `isSuggestOpen`.
  const [closedAt, setClosedAt] = useState<string | null>(null);
  const typed = query.trim();
  const long = Array.from(typed).length >= SUGGEST_QUERY_MIN;
  const open = isSuggestOpen({ typed, long, itemCount: items.length, loadedFor, closedAt });
  const optionId = (i: number) => `${prefix}-opt-${String(i)}`;

  // New words start from the top (and open the list: `closedAt` no longer matches them).
  const [seen, setSeen] = useState(typed);
  if (seen !== typed) {
    setSeen(typed);
    setActive(-1);
    // Closed words only hold while they are the words in the box: clear the box and retype, and the list returns.
    setClosedAt((c) => (c === typed ? c : null));
  }

  useEffect(() => {
    if (!long) return;
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        let next: SuggestItemDto[] = [];
        if (api) {
          const res = await suggestSearch(typed, locale, ctl.signal);
          if (res.ok) next = res.data.items;
        } else {
          const [demo, hi] = await Promise.all([
            import('@/demo/smart-search'),
            import('@/demo/i18n/hi-products'),
          ]);
          const label = (k: CategoryKey) => cat(k);
          next = demo.demoSuggestions(typed, label, hi.PRODUCT_HI, locale).map((s) => ({
            kind: s.kind,
            label: s.label,
            slug: s.slug,
            subtitle: s.subtitle,
            matchedSize: null,
            photo: null,
            pricePaise: null,
            priceFrom: false,
          }));
        }
        if (ctl.signal.aborted) return;
        setItems(next.slice(0, SUGGEST_MAX));
        setLoadedFor(typed);
      })();
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [typed, long, api, locale, cat]);

  const activeId = open && active >= 0 ? optionId(active) : undefined;
  useEffect(() => {
    onState({ open, activeId });
  }, [open, activeId, onState]);

  const choose = (i: number) => {
    const item = items[i];
    if (!item) return;
    // The box is about to hold this label (or be emptied), so close the list for those words.
    setClosedAt(item.label.trim());
    onChoose({
      kind: item.kind,
      slug: item.slug,
      label: item.label,
      position: i + 1,
      sizeSku: item.matchedSize?.sku ?? null,
    });
  };
  const chooseRef = useRef(choose);
  useEffect(() => {
    chooseRef.current = choose;
  });

  useImperativeHandle(
    handle,
    () => ({
      close: () => {
        setClosedAt(typed);
      },
      reopen: () => {
        setClosedAt(null);
      },
      onKeyDown: (e) => {
        const count = items.length;
        if (e.key === 'Escape') {
          if (open) {
            e.preventDefault();
            e.stopPropagation();
            setClosedAt(typed);
          }
          return;
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          if (count === 0 || !long) return;
          e.preventDefault();
          if (!open) {
            setClosedAt(null);
            return;
          }
          const step = e.key === 'ArrowDown' ? 1 : -1;
          setActive((a) => (a < 0 ? (step === 1 ? 0 : count - 1) : (a + step + count) % count));
          return;
        }
        if (e.key === 'Enter' && open && active >= 0) {
          e.preventDefault();
          chooseRef.current(active);
        }
      },
    }),
    [items.length, open, active, long, typed],
  );

  const count = open ? items.length : long && loadedFor === typed ? items.length : 0;
  const kindLabel = (k: SuggestItemDto['kind']) => t(`suggestKind_${k}`);

  return (
    <>
      <p role="status" className="sr-only">
        {long && loadedFor === typed ? t('suggestCount', { count }) : ''}
      </p>
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={t('suggestLabel')}
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-[22rem] overflow-y-auto rounded-card border border-line-card bg-surface p-1 shadow-card"
        >
          {items.map((item, i) => (
            <li
              key={`${item.kind}:${item.slug}`}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault(); // keep focus in the input
              }}
              onClick={() => {
                choose(i);
              }}
              onMouseMove={() => {
                if (active !== i) setActive(i);
              }}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-input px-3 py-1.5 text-[14px] text-ink ${
                i === active ? 'bg-pill' : ''
              }`}
            >
              {item.photo ? (
                <span className="relative size-9 shrink-0 overflow-hidden rounded-inset bg-white">
                  <img
                    src={photoSrc(productPhotoPath(item.photo.path, variantForWidth(96)))}
                    alt=""
                    width={36}
                    height={36}
                    loading="lazy"
                    decoding="async"
                    className="size-9 object-contain"
                    {...{ [IMG_FALLBACK_ATTR]: '' }}
                  />
                  <ItemPlaceholder kind="part" size="thumb" fallback />
                </span>
              ) : item.kind === 'product' ? (
                // No category in a suggestion: the generic part, so product rows keep one left edge.
                <span className="block size-9 shrink-0">
                  <ItemPlaceholder kind="part" size="thumb" />
                </span>
              ) : null}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{item.label}</span>
                {item.subtitle ? (
                  <span className="block truncate text-xs text-muted">{item.subtitle}</span>
                ) : null}
                {item.matchedSize ? (
                  <span className="block truncate text-xs font-bold text-success">
                    {t('sizeAvailable', { size: item.matchedSize.label })}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-xs font-bold text-muted">{kindLabel(item.kind)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
