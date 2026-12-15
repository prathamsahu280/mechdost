'use client';

import { Heart } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Wishlist, WishlistItemDto } from '@mechdost/shared/wishlist-api';
import type { z } from 'zod';
import { track } from '@/lib/analytics';
import { productPhotoLoader } from '@/lib/product-photo-loader';
import { IMG_FALLBACK_ATTR } from '@/lib/picture-frame';
import { ItemPlaceholder } from '../ui/item-placeholder';
import { motionOn } from '@/lib/motion';
import { UndoToast } from '../notices/undo-toast';
import {
  fetchWishlist,
  setWishlisted,
  STALE_SESSION,
  useWishlistState,
  wishlistGeneration,
} from '@/lib/wishlist-store';
import { productFullName } from '@/lib/product-name';

type Item = z.infer<typeof WishlistItemDto>;
type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ok'; list: Wishlist };
/** Where keyboard focus goes after a change: another row's heart, the empty page's button, or the title. */
type Focus = { kind: 'heart'; slug: string } | { kind: 'empty' } | { kind: 'title' };

/** Newest saved first, as the API lists them; the same product keeps its place when Undo puts it back. */
const byNewest = (a: Item, b: Item) =>
  a.addedAt < b.addedAt ? 1 : a.addedAt > b.addedAt ? -1 : a.slug < b.slug ? 1 : -1;

/**
 * Account → Wishlist (design 2026-11-15 item 5; heart instead of the bin, founder 2026-12-15 version B), real sign-in
 * mode only: the products the customer saved, newest first, each linking to its page with a filled heart to remove it.
 * Names and photo descriptions come from the API in the page language.
 *
 * Removing is sent at once. The heart empties, the row slides away (it stays in the list, inert, so nothing jumps) and
 * one bar says "Removed" with Undo for 20 s (paused while hovered or focused; Escape closes). Several removals in a row
 * share the bar ("3 items removed"), and Undo brings all of them back. Undo adds each product again with its original
 * saved date (`addedAt`, API item 2026-12-15), so it returns to the same place with the same date. Removal and Undo
 * belong to the account that made them: if the signed-in account changed in between, the Undo is dropped (shared
 * devices). Empty: one next step, "Browse the shop", and the heart beats once when the last item was just removed.
 */
export function WishlistSectionApi() {
  const t = useTranslations('storefront');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [say, setSay] = useState('');
  const [problem, setProblem] = useState('');
  /** Removed and still undoable, with the store generation (= the account) they belong to. */
  const [removed, setRemoved] = useState<ReadonlyMap<string, { item: Item; gen: number }>>(new Map());
  /** Products just brought back: their heart pops once. */
  const [popped, setPopped] = useState<ReadonlyMap<string, number>>(new Map());
  const [emptied, setEmptied] = useState(false);
  const [focusReq, setFocusReq] = useState<{ n: number; to: Focus } | null>(null);
  const live = useRef(true);
  const listRef = useRef<HTMLUListElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const emptyLinkRef = useRef<HTMLAnchorElement>(null);

  const reload = useCallback(async () => {
    const res = await fetchWishlist(locale);
    if (!live.current) return;
    setLoad(res.ok ? { kind: 'ok', list: res.data } : { kind: 'error' });
  }, [locale]);
  useEffect(() => {
    live.current = true;
    void reload();
    return () => {
      live.current = false;
    };
  }, [reload]);

  // The shared list moved (the poll, a tab coming back, or the other device): show the new list.
  const { version } = useWishlistState();
  const shown = load.kind === 'ok' ? load.list.version : null;
  useEffect(() => {
    if (shown !== null && version >= 0 && version !== shown) void reload();
  }, [version, shown, reload]);

  // The rows: the saved list plus what was just removed (kept in place, collapsed, until Undo closes).
  const rows = useMemo(() => {
    if (load.kind !== 'ok') return [];
    const have = new Set(load.list.items.map((i) => i.slug));
    const back = [...removed.values()].map((r) => r.item).filter((i) => !have.has(i.slug));
    return [...load.list.items, ...back].sort(byNewest);
  }, [load, removed]);
  const visible = rows.filter((i) => !removed.has(i.slug));

  // Keyboard focus after a removal or an Undo, once the new rows are on screen.
  useEffect(() => {
    if (!focusReq) return;
    const { to } = focusReq;
    if (to.kind === 'heart')
      listRef.current?.querySelector<HTMLElement>(`[data-wl-heart="${CSS.escape(to.slug)}"]`)?.focus();
    else if (to.kind === 'empty') emptyLinkRef.current?.focus();
    else titleRef.current?.focus();
  }, [focusReq]);
  const focusOn = (to: Focus) => {
    setFocusReq((prev) => ({ n: (prev?.n ?? 0) + 1, to }));
  };

  const motion = () => motionOn('wishlistHeart');

  async function remove(item: Item) {
    const gen = wishlistGeneration();
    const index = visible.findIndex((i) => i.slug === item.slug);
    const neighbour = visible[index + 1] ?? visible[index - 1];
    setRemoved((prev) => new Map(prev).set(item.slug, { item, gen }));
    setProblem('');
    if (!neighbour) setEmptied(motion());
    focusOn(neighbour ? { kind: 'heart', slug: neighbour.slug } : { kind: 'empty' });
    const name = productFullName(item.brand, item.name);
    setSay(
      removed.size > 0
        ? t('wishlistSayRemovedMany', { count: removed.size + 1 })
        : t('wishlistSayRemoved', { name }),
    );
    const code = await setWishlisted(locale, item.slug, false);
    if (code === STALE_SESSION) {
      // Another account is signed in now: nothing is shown or said for the old one.
      setRemoved(new Map());
      return;
    }
    if (code !== null) {
      // Refused: the product comes back where it was.
      setRemoved((prev) => {
        const next = new Map(prev);
        next.delete(item.slug);
        return next;
      });
      setEmptied(false);
      setSay(t('wishlistFailed'));
      setProblem(t('wishlistFailed'));
      focusOn({ kind: 'heart', slug: item.slug });
      return;
    }
    track('wishlist_toggled', { slug: item.slug, on: false, source: 'account' });
  }

  /** The bar's time ran out, or it was closed: the rows that slid away leave the list for good. */
  const closeBar = useCallback(() => {
    setRemoved(new Map());
  }, []);

  async function undo() {
    const now = wishlistGeneration();
    const mine = [...removed.values()].filter((r) => r.gen === now).map((r) => r.item);
    const first = mine[0];
    setRemoved(new Map());
    setEmptied(false);
    if (!first) return;
    // Back at once (the row slides in); the products are added again in the background with their saved dates.
    setLoad((prev) =>
      prev.kind === 'ok'
        ? {
            kind: 'ok',
            list: {
              ...prev.list,
              items: [
                ...prev.list.items,
                ...mine.filter((m) => !prev.list.items.some((i) => i.slug === m.slug)),
              ].sort(byNewest),
            },
          }
        : prev,
    );
    if (motion())
      setPopped(
        (prev) => new Map([...prev, ...mine.map((m) => [m.slug, (prev.get(m.slug) ?? 0) + 1] as const)]),
      );
    setSay(
      mine.length === 1
        ? t('wishlistSayRestored', { name: productFullName(first.brand, first.name) })
        : t('wishlistSayRestoredMany', { count: mine.length }),
    );
    focusOn({ kind: 'heart', slug: first.slug });
    const results = await Promise.all(mine.map((m) => setWishlisted(locale, m.slug, true, m.addedAt)));
    if (results.includes(STALE_SESSION)) return;
    const failed = mine.filter((_, i) => results[i] !== null);
    mine.forEach((m, i) => {
      if (results[i] === null) track('wishlist_undo', { slug: m.slug, source: 'account' });
    });
    if (failed.length > 0) {
      // Not put back (the list is full, or the network failed): say so; the rows leave again.
      const full = results.includes('WISHLIST_FULL');
      setProblem(full ? t('wishlistFull', { max: 100 }) : t('wishlistFailed'));
      setSay(full ? t('wishlistFull', { max: 100 }) : t('wishlistFailed'));
      void reload();
    }
  }

  const toast =
    removed.size === 0
      ? null
      : removed.size === 1
        ? t('wishlistToastOne')
        : t('wishlistToastMany', { count: removed.size });

  return (
    <section aria-labelledby="wishlist-title" className="space-y-4">
      <div>
        <h2
          id="wishlist-title"
          ref={titleRef}
          tabIndex={-1}
          className="font-heading text-xl font-extrabold text-ink outline-none"
        >
          {t('wishlistTitle')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('wishlistLead', { max: 100 })}</p>
      </div>
      <p role="status" className="sr-only">
        {say}
      </p>
      {problem ? (
        <p role="alert" className="text-sm font-bold text-error">
          {problem}
        </p>
      ) : null}
      {load.kind === 'loading' ? <div className="skeleton h-48 rounded-card" aria-hidden="true" /> : null}
      {load.kind === 'error' ? (
        <div className="rounded-card border border-line-card bg-surface p-5 shadow-card">
          <p role="alert" className="text-sm font-bold text-error">
            {t('wishlistLoadFailed')}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoad({ kind: 'loading' });
              void reload();
            }}
            className="press mt-3 inline-flex min-h-11 items-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill"
          >
            {t('wishlistRetry')}
          </button>
        </div>
      ) : null}
      {load.kind === 'ok' && visible.length === 0 ? (
        <div className="wl-empty-in rounded-card border border-line-card bg-surface p-8 text-center shadow-card">
          <span className={`inline-block text-accent${emptied ? ' wl-beat' : ''}`}>
            <Heart aria-hidden="true" className="mx-auto size-8" />
          </span>
          <p className="mt-3 font-heading text-lg font-extrabold text-ink">{t('wishlistEmpty')}</p>
          <p className="mt-1 text-sm text-muted">{t('wishlistEmptyHint')}</p>
          <Link
            ref={emptyLinkRef}
            href={`${prefix}/shop`}
            className="press mt-4 inline-flex min-h-11 items-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover"
          >
            {t('wishlistBrowse')}
          </Link>
        </div>
      ) : null}
      {load.kind === 'ok' && rows.length > 0 ? (
        <>
          {visible.length > 0 ? (
            <p className="text-sm font-bold text-ink">{t('wishlistCount', { count: visible.length })}</p>
          ) : null}
          <ul ref={listRef} className="max-w-2xl">
            {rows.map((i) => {
              const gone = removed.has(i.slug);
              const name = productFullName(i.brand, i.name);
              return (
                <li key={i.slug} className="wl-slot" data-gone={gone ? '' : undefined} inert={gone}>
                  <div className="p-1.5">
                    <div className="flex items-center gap-3 rounded-card border border-line-card bg-surface p-3 shadow-card">
                      <Link
                        href={`${prefix}/shop/${i.slug}`}
                        className="shrink-0"
                        tabIndex={-1}
                        aria-hidden="true"
                      >
                        <span className="relative block size-20 overflow-hidden rounded-inset bg-white">
                          {i.photo ? (
                            <>
                              <Image
                                loader={productPhotoLoader}
                                src={i.photo.id}
                                alt=""
                                fill
                                sizes="80px"
                                className="object-contain"
                                {...{ [IMG_FALLBACK_ATTR]: '' }}
                              />
                              <ItemPlaceholder kind="part" size="thumb" fallback />
                            </>
                          ) : (
                            // The saved list carries no category: the generic part icon.
                            <ItemPlaceholder kind="part" size="thumb" />
                          )}
                        </span>
                      </Link>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-muted" data-user-content>
                          {i.brand}
                        </p>
                        <Link
                          href={`${prefix}/shop/${i.slug}`}
                          className="inline-block py-0.5 font-heading text-[15px] leading-snug font-bold text-ink hover:underline"
                          data-user-content
                        >
                          {i.name}
                        </Link>
                      </div>
                      <button
                        type="button"
                        data-wl-heart={i.slug}
                        aria-label={t('wishlistRemoveHeart', { name })}
                        onClick={() => void remove(i)}
                        className="press inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-pill"
                      >
                        <span
                          key={popped.get(i.slug) ?? 0}
                          className={`wl-heart${gone ? ' wl-drain' : ''}${popped.has(i.slug) && !gone ? ' wl-pop' : ''}`}
                        >
                          <Heart
                            aria-hidden="true"
                            className={`size-5 ${gone ? '' : 'fill-accent text-accent'}`}
                          />
                        </span>
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      {toast ? (
        <UndoToast
          message={toast}
          undoLabel={t('wishlistUndo')}
          closeLabel={t('wishlistToastClose')}
          onUndo={() => void undo()}
          onClose={closeBar}
          onDismiss={() => {
            closeBar();
            focusOn({ kind: 'title' });
          }}
        />
      ) : null}
    </section>
  );
}
