'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { FeedTab, PostView } from '@mechdost/shared/ustaad/dto/feed';
import type { MyReactionType } from '@mechdost/shared/ustaad/dto/mine';
import type { ServedPromotion } from '@mechdost/shared/ustaad/dto/promotions';
import { PROMOTION_HIDE_REASONS } from '@mechdost/shared/ustaad/codes';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { feedExpired } from '@/lib/ustaad/feed-format';
import {
  leavesReactionList,
  reactionOfList,
  removeItem,
  restoreItem,
  type Removed,
} from '@/lib/ustaad/list-removal';
import { FRESH_POLL_MS, recallScroll, rememberScroll, shouldPollFresh } from '@/lib/ustaad/home-feed';
import { HOME_REFRESH_EVENT } from '@/lib/ustaad/home-live';
import { FEED_KEY_PREFIX, forgetSocialFeeds } from '@/lib/ustaad/social-cache';
import { releaseFeedHeight, useHomeTab } from '@/lib/ustaad/home-tab';
import type { ApiResult } from '@/lib/orders-api';
import type { SocialClient } from '@/lib/ustaad/social-client';
import { btnPrimary, btnQuiet, card, LoadFailed, LoadingBlock, SampleNote, type Loaded } from '../common';
import { UstaadIcon } from '../shell/icons';
import { PostCard, type PostGone } from './post-card';
import { useSocial, useSocialAction, useSocialError } from './social-common';

/**
 * MechDost's own promotion in the feed (spec 23 § 15, SR-41): the locked label "Sponsored / प्रायोजित" is the card's
 * first line, the link is a MechDost page (built on the server), and "Hide this" asks why (reason codes). The
 * impression is counted once when the card is shown.
 */
function PromoCard({ promo, onHidden }: { promo: ServedPromotion; onHidden: () => void }) {
  const reasons = useRef<HTMLFieldSetElement>(null);
  const t = useTranslations('ustaad.feed');
  const locale = useLocale();
  const client = useSocialAction();
  const [asking, setAsking] = useState(false);
  const seen = useRef(false);
  useEffect(() => {
    if (asking) reasons.current?.querySelector('button')?.focus();
  }, [asking]);
  useEffect(() => {
    if (seen.current) return;
    seen.current = true;
    track('ustaad_promo_impression', { promo: promo.id, slot: 'feed' });
  }, [promo.id]);
  const hi = locale === 'hi';
  async function hide(reason: (typeof PROMOTION_HIDE_REASONS)[number]) {
    const r = await (await client()).promoHide(promo.id, reason);
    if (r.ok) {
      track('ustaad_promo_hidden', { reason });
      onHidden();
    }
  }
  return (
    <aside aria-label={hi ? promo.label.hi : promo.label.en} className={`${card} grid gap-3`}>
      <p className="text-xs font-extrabold text-warning">{hi ? promo.label.hi : promo.label.en}</p>
      <p className="font-heading text-lg font-extrabold text-ink">{hi ? promo.titleHi : promo.titleEn}</p>
      <p className="text-[15px] leading-relaxed text-muted">{hi ? promo.bodyHi : promo.bodyEn}</p>
      {asking ? (
        <fieldset ref={reasons} className="grid gap-2">
          <legend className="text-[15px] font-bold text-ink">{t('promoWhy')}</legend>
          <div className="flex flex-wrap gap-2">
            {PROMOTION_HIDE_REASONS.map((r) => (
              <button key={r} type="button" className={btnQuiet} onClick={() => void hide(r)}>
                {t(`promoReason_${r}`)}
              </button>
            ))}
          </div>
        </fieldset>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Link
            href={localePath(promo.href, locale)}
            onClick={() => {
              track('ustaad_promo_click', { promo: promo.id });
              void client().then((c) => c.promoClick(promo.id));
            }}
            className={btnPrimary}
          >
            {t('promoOpen')}
          </Link>
          <button
            type="button"
            className={btnQuiet}
            onClick={() => {
              setAsking(true);
            }}
          >
            {t('promoHide')}
          </button>
        </div>
      )}
    </aside>
  );
}

export interface ListPage {
  items: PostView[];
  nextCursor: string | null;
}

/**
 * A list of post cards with "Show more" (keyset or snapshot cursor), used by Home (For you / Following), Saved, a
 * tag page and a profile. Removing a card (hide, mute, block, delete) drops it — and, for mute and block, every other
 * card by the same member — and says so in the live region. On Home's For you tab an expired snapshot (410) starts
 * the list again from the top without an error.
 *
 * `lastSeen` (Home's tabs, founder 2026-12-15): a key seen before in this visit shows its last answer at once and
 * refreshes behind it; a first visit keeps the previous list on screen (dimmed, `aria-busy`, not clickable) until the
 * new one is ready. Never a skeleton in between. `refreshToken`: a change reloads the list quietly (pull to refresh,
 * "See new posts"), keeping the old cards until the new ones arrive.
 */
export function PostList({
  load,
  listKey,
  lastSeen = false,
  refreshToken = 0,
  ...rest
}: {
  load: (c: SocialClient, cursor: string | null) => Promise<ApiResult<ListPage>>;
  listKey: string;
  lastSeen?: boolean;
  refreshToken?: number;
  empty: React.ReactNode;
  promo?: boolean;
  first?: boolean;
  /**
   * Me → Liked / Kaam ka: taking the reaction off makes the card leave this list at once (short collapse, none with
   * reduced motion), with an Undo that repeats the reaction through the same API; a refused call puts the card back.
   */
  reactionList?: MyReactionType;
}) {
  const labels = useTranslations('ustaad.labels');
  const { loaded, shownKey, pending, reload, refresh, sample } = useSocial((c) => load(c, null), listKey, {
    keep: lastSeen,
    hold: lastSeen,
  });
  const lastToken = useRef(refreshToken);
  useEffect(() => {
    if (lastToken.current === refreshToken) return;
    lastToken.current = refreshToken;
    refresh();
  }, [refreshToken, refresh]);
  return (
    <div
      aria-busy={pending ? 'true' : undefined}
      inert={pending}
      className={
        pending ? 'opacity-60 transition-opacity duration-150 motion-reduce:transition-none' : undefined
      }
    >
      {/* Mounted before the text arrives, so the wait is announced (learning L-B2). */}
      <p role="status" className="sr-only">
        {pending ? labels('loading') : ''}
      </p>
      <PostListBody key={shownKey} load={load} loaded={loaded} reload={reload} sample={sample} {...rest} />
    </div>
  );
}

function PostListBody({
  load,
  loaded,
  reload,
  sample,
  empty,
  promo = false,
  first = false,
  reactionList,
}: {
  load: (c: SocialClient, cursor: string | null) => Promise<ApiResult<ListPage>>;
  loaded: Loaded<ListPage>;
  reload: () => void;
  sample: boolean;
  empty: React.ReactNode;
  promo?: boolean;
  first?: boolean;
  reactionList?: MyReactionType;
}) {
  const t = useTranslations('ustaad.feed');
  const client = useSocialAction();
  const errorText = useSocialError('feed');
  // The body is keyed by the list it shows, so its first render already has that list's cards (no frame of another).
  const [items, setItems] = useState<PostView[]>(() => (loaded.state === 'ok' ? loaded.data.items : []));
  const [cursor, setCursor] = useState<string | null>(() =>
    loaded.state === 'ok' ? loaded.data.nextCursor : null,
  );
  const [more, setMore] = useState(false);
  const [status, setStatus] = useState('');
  const [ad, setAd] = useState<ServedPromotion | null>(null);
  // The promotion's place is fixed when it first shows, so loading more posts never moves (and remounts) the card.
  const [adSlot, setAdSlot] = useState(0);
  const firstCount = items.length;
  useEffect(() => {
    if (ad && adSlot === 0 && firstCount > 0) setAdSlot(Math.min(ad.afterPosts, firstCount));
  }, [ad, adSlot, firstCount]);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  /** Cards that left this list because their reaction was taken off, with where they were (for Undo and rollback). */
  const removedRef = useRef(new Map<string, Removed<PostView>>());
  const timers = useRef(new Map<string, number>());
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [undo, setUndo] = useState<string | null>(null);
  useEffect(() => {
    const open = timers.current;
    return () => {
      open.forEach((id) => {
        window.clearTimeout(id);
      });
    };
  }, []);
  useEffect(() => {
    if (undo) undoRef.current?.focus();
  }, [undo]);
  /** A removed card takes the focus with it: put it on the status line that says what happened. */
  const focusStatus = () => {
    window.setTimeout(() => statusRef.current?.focus(), 150);
  };
  useEffect(() => {
    if (loaded.state === 'error' && feedExpired({ ok: false, status: loaded.status, code: loaded.code })) {
      reload();
      return;
    }
    if (loaded.state !== 'ok') return;
    setItems(loaded.data.items);
    setCursor(loaded.data.nextCursor);
  }, [loaded]);
  useEffect(() => {
    if (!promo) return;
    let live = true;
    void client()
      .then((c) => c.promotion('feed'))
      .then((r) => {
        if (live && r.ok) setAd(r.data);
      });
    return () => {
      live = false;
    };
  }, [promo, client]);

  async function loadMore() {
    if (!cursor || more) return;
    setMore(true);
    const r = await load(await client(), cursor);
    setMore(false);
    if (feedExpired(r)) {
      reload();
      return;
    }
    if (!r.ok) {
      setStatus(errorText(r.code));
      return;
    }
    setItems((xs) => [...xs, ...r.data.items.filter((p) => !xs.some((x) => x.id === p.id))]);
    setCursor(r.data.nextCursor);
  }

  /** A card's reaction changed. On a reactions list, taking it off removes the card; a rollback or Undo puts it back. */
  function changed(next: PostView) {
    if (!reactionList) {
      setItems((xs) => xs.map((x) => (x.id === next.id ? next : x)));
      return;
    }
    const leave = leavesReactionList(reactionList, next);
    const was = removedRef.current.get(next.id);
    if (leave && !was) {
      const hit = removeItem(items, next.id);
      if (!hit) return;
      removedRef.current.set(next.id, hit.removed);
      setLeaving((l) => new Set(l).add(next.id));
      setUndo(next.id);
      setStatus(t(reactionList === 'like' ? 'reaction_unlikedDone' : 'reaction_unusefulDone'));
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      timers.current.set(
        next.id,
        window.setTimeout(
          () => {
            timers.current.delete(next.id);
            setItems((xs) => xs.filter((x) => x.id !== next.id));
            setLeaving((l) => {
              const n = new Set(l);
              n.delete(next.id);
              return n;
            });
          },
          reduce ? 0 : 200,
        ),
      );
      return;
    }
    if (!leave && was) {
      // The API refused (the card rolls its own change back): the card comes back, with a message.
      removedRef.current.delete(next.id);
      const timer = timers.current.get(next.id);
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timers.current.delete(next.id);
        setLeaving((l) => {
          const n = new Set(l);
          n.delete(next.id);
          return n;
        });
        setItems((xs) => xs.map((x) => (x.id === next.id ? next : x)));
      } else setItems((xs) => restoreItem(xs, { ...was, item: next }));
      setUndo(null);
      setStatus(t('reaction_removeFailed'));
      focusStatus();
      return;
    }
    setItems((xs) => xs.map((x) => (x.id === next.id ? next : x)));
  }

  /** Undo: repeat the reaction through the same API; the card returns only when the server says yes. */
  async function undoRemoval() {
    const id = undo;
    const was = id ? removedRef.current.get(id) : undefined;
    if (!id || !was || !reactionList) return;
    const c = await client();
    const r = reactionOfList(reactionList) === 'like' ? await c.like(id, true) : await c.useful(id, true);
    if (!r.ok) {
      setStatus(t('reaction_restoreFailed'));
      focusStatus();
      return;
    }
    removedRef.current.delete(id);
    setUndo(null);
    setItems((xs) => restoreItem(xs, was));
    setStatus(t('reaction_restoredDone'));
    focusStatus();
  }

  function gone(id: string, why: PostGone, authorId: string) {
    // A remembered tab shows at once: it must not bring back what was just removed, muted or blocked.
    forgetSocialFeeds();
    setItems((xs) =>
      xs.filter((p) => p.id !== id && !((why === 'muted' || why === 'blocked') && p.author.id === authorId)),
    );
    setStatus(
      why === 'hidden'
        ? t('hiddenDone')
        : why === 'deleted'
          ? t('deleteDone')
          : why === 'muted'
            ? t('muteDone')
            : t('blockDone'),
    );
    focusStatus();
  }

  if (loaded.state === 'loading') return <LoadingBlock />;
  if (loaded.state === 'error')
    return feedExpired({ ok: false, status: loaded.status, code: loaded.code }) ? (
      <LoadingBlock />
    ) : (
      <LoadFailed message={errorText(loaded.code)} onRetry={reload} />
    );
  return (
    <div className="grid gap-4">
      <SampleNote show={sample} />
      <p
        ref={statusRef}
        tabIndex={-1}
        role="status"
        className="text-sm font-bold text-ink empty:sr-only focus-visible:outline-3 focus-visible:outline-focus"
      >
        {status}
      </p>
      {undo ? (
        <button
          ref={undoRef}
          type="button"
          className={`${btnQuiet} justify-self-start`}
          data-track="ustaad_reactions_undo"
          onClick={() => void undoRemoval()}
        >
          {t('reaction_undo')}
        </button>
      ) : null}
      {items.length === 0 ? empty : null}
      <ul className="grid gap-3">
        {items.map((p, i) => (
          <li
            key={p.id}
            className={`grid gap-3 ${leaving.has(p.id) ? 'pointer-events-none scale-95 opacity-0 transition-all duration-200 motion-reduce:transition-none' : ''}`}
            aria-hidden={leaving.has(p.id) ? true : undefined}
          >
            <PostCard post={p} eager={first && i === 0} onChange={changed} onGone={gone} />
            {/* After `afterPosts` cards (admin setting `ustaad.promo.every_n`, ≥ 8), or after the last card of a shorter page. */}
            {ad && i === adSlot - 1 ? (
              <PromoCard
                promo={ad}
                onHidden={() => {
                  setAd(null);
                  setStatus(t('promoHidden'));
                  focusStatus();
                }}
              />
            ) : null}
          </li>
        ))}
      </ul>
      {cursor ? (
        <button
          type="button"
          className={`${btnQuiet} justify-self-center`}
          aria-disabled={more}
          onClick={() => void loadMore()}
        >
          {t('loadMore')}
        </button>
      ) : items.length > 0 ? (
        <p className="text-center text-sm text-muted">{t('feedEnd')}</p>
      ) : null}
    </div>
  );
}

/**
 * The empty "For you" feed invites the first post (founder 2026-12-08). The reward line is shown only when the server
 * says this member's first post earns Hunar Points now (`firstPostReward`, the admin setting), so the promise is true.
 */
function FirstPostInvite() {
  const t = useTranslations('ustaad.feed');
  const locale = useLocale();
  const client = useSocialAction();
  const [reward, setReward] = useState(0);
  useEffect(() => {
    let live = true;
    void client().then(async (c) => {
      const r = await c.composeLimits();
      if (live && r.ok) setReward(r.data.firstPostReward);
    });
    return () => {
      live = false;
    };
  }, [client]);
  return (
    <div className={`${card} grid justify-items-center gap-2 text-center`}>
      <p className="font-heading text-lg font-extrabold text-ink">{t('emptyTitle')}</p>
      <p className="max-w-sm text-[15px] text-muted">
        {reward > 0 ? t('emptyBodyReward', { points: reward }) : t('emptyBody')}
      </p>
      <Link href={localePath('/ustaad/create', locale)} className={`${btnPrimary} mt-2`}>
        {t('emptyCta')}
      </Link>
    </div>
  );
}

/**
 * Home's feed for the tab the address names (`HomeTabs` switches it in place; Back and shared links keep the tab). Both
 * tabs share one list: a tab seen before shows its last answer at once, a first visit keeps the old list until the
 * new one is ready (`PostList lastSeen`), and nothing around the list moves.
 */
export function HomeFeed() {
  const tab = useHomeTab();
  const t = useTranslations('ustaad.feed');
  const locale = useLocale();
  const viewed = useRef<string | null>(null);
  useEffect(() => {
    if (viewed.current === tab) return;
    viewed.current = tab;
    track('ustaad_feed_viewed', { tab });
  }, [tab]);
  const empty =
    tab === 'following' ? (
      <div className={`${card} grid justify-items-center gap-3 text-center`}>
        <p className="text-[15px] text-muted">{t('followingEmpty')}</p>
        <Link href={localePath('/ustaad/discover', locale)} className={btnPrimary}>
          <UstaadIcon name="discover" />
          {t('findUstaads')}
        </Link>
      </div>
    ) : (
      <FirstPostInvite />
    );
  const fresh = useFreshPosts(tab);
  useTabScrollMemory(tab);
  useEffect(() => {
    // The page was kept as tall as the old list for the switch; let go once that moves nothing.
    window.addEventListener('scroll', releaseFeedHeight, { passive: true });
    return () => {
      window.removeEventListener('scroll', releaseFeedHeight);
    };
  }, []);
  const list = useRef<HTMLDivElement>(null);
  return (
    <>
      <NewPostsPill
        count={fresh.count}
        onShow={() => {
          fresh.show();
          // The pill unmounts: focus goes to the reloading list, never to the page body (WCAG 2.4.3).
          list.current?.focus({ preventScroll: true });
        }}
      />
      <div ref={list} tabIndex={-1} className="outline-none" data-feed-list="">
        <PostList
          listKey={`${FEED_KEY_PREFIX}${tab}`}
          lastSeen
          refreshToken={fresh.generation}
          load={(c, cursor) => c.feed(tab, cursor)}
          empty={empty}
          promo={tab === 'for_you'}
          first
        />
      </div>
    </>
  );
}

/**
 * "See new posts" (UI upgrade U1, design § 3.1; closes SIM-F4 "an open Home never refreshes"): every 90 s while the
 * page is visible and data saver is off, ask how many feed posts arrived since this list was loaded. A tap scrolls to
 * the top and loads page 1 again (a new snapshot). The pill floats (fixed), so nothing in the page moves.
 */
function useFreshPosts(tab: FeedTab) {
  const client = useSocialAction();
  const [count, setCount] = useState(0);
  const [generation, setGeneration] = useState(0);
  const since = useRef(new Date().toISOString());
  useEffect(() => {
    since.current = new Date().toISOString();
    setCount(0);
    const saveData =
      (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    let live = true;
    const check = async () => {
      if (!shouldPollFresh({ hidden: document.hidden, saveData })) return;
      const r = await (await client()).fresh(tab, since.current);
      if (live && r.ok) setCount(r.data.count);
    };
    const id = window.setInterval(() => void check().catch(() => undefined), FRESH_POLL_MS);
    // Pull to refresh on Home (redesign 2026-11-30) reloads page 1 in place, like the chip.
    const pulled = () => {
      setGeneration((g) => g + 1);
    };
    window.addEventListener(HOME_REFRESH_EVENT, pulled);
    return () => {
      live = false;
      window.clearInterval(id);
      window.removeEventListener(HOME_REFRESH_EVENT, pulled);
    };
  }, [tab, generation, client]);
  const show = () => {
    track('ustaad_feed_new_pill_tapped', {});
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    setGeneration((g) => g + 1);
  };
  return { count, generation, show };
}

function NewPostsPill({ count, onShow }: { count: number; onShow: () => void }) {
  const t = useTranslations('ustaad.home');
  const shown = useRef(false);
  useEffect(() => {
    if (count > 0 && !shown.current) {
      shown.current = true;
      track('ustaad_feed_new_pill_shown', {});
    }
    if (count === 0) shown.current = false;
  }, [count]);
  return (
    <>
      {/* Mounted empty first, so the announcement is heard when the text arrives (learning L-B2). */}
      <p role="status" className="sr-only">
        {count > 0 ? t('newPostsSr') : ''}
      </p>
      {count > 0 ? (
        <div className="pointer-events-none fixed inset-x-0 top-[68px] z-30 flex justify-center">
          <button type="button" onClick={onShow} data-track="ustaad_feed_new_pill" className={NEW_POSTS_PILL}>
            <UstaadIcon name="chevronLeft" size={18} />
            {t('newPostsCount', { count })}
          </button>
        </div>
      ) : null}
    </>
  );
}

/** One class constant for the pill (the visual-language pass restyles it here). Arrow icon rotated to point up. */
const NEW_POSTS_PILL =
  'new-posts-pill u-settle press pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-pill bg-accent-button px-4 text-[14px] font-bold text-white shadow-float hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-focus [&>svg]:rotate-90';

/** Each feed tab keeps its scroll position for the session (no reload feel when switching tabs). */
function useTabScrollMemory(tab: FeedTab) {
  const previous = useRef<FeedTab | null>(null);
  useEffect(() => {
    const store = safeSession();
    if (!store) return;
    // Only a switch between the two tabs restores a place; a fresh visit to Home starts at the top.
    const switched = previous.current !== null && previous.current !== tab;
    previous.current = tab;
    const y = switched ? recallScroll(store, tab) : 0;
    let frame = 0;
    if (y > 0) {
      // Wait (≤ 3 s) until the list is tall enough, so the target is not clamped to a short loading page.
      const until = performance.now() + 3_000;
      const tryRestore = () => {
        if (document.documentElement.scrollHeight >= y + window.innerHeight) window.scrollTo({ top: y });
        else if (performance.now() < until) frame = requestAnimationFrame(tryRestore);
      };
      frame = requestAnimationFrame(tryRestore);
    }
    return () => {
      cancelAnimationFrame(frame);
      rememberScroll(store, tab, window.scrollY);
    };
  }, [tab]);
}

function safeSession(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
