'use client';

import {
  AUTO_PAGES_PER_RUN,
  loadingProfile,
  readDeviceSignals,
  shouldAutoLoad,
  type LoadingProfile,
} from '@/lib/catalogue/auto-load';
import { appendFresh, withPages } from '@/lib/catalogue/load-more';
import { CATEGORY_KEY_KIND } from '@/lib/picture-frame';
import { MessageCircle } from 'lucide-react';
import { KindTile } from '../ui/kind-tile';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  startTransition,
  useTransition,
  type ComponentType,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
} from 'react';
import type { ListingQuery } from '@/app/[locale]/shop/actions';
import type { ChosenSuggestion, SuggestHandle, SuggestState } from './search-suggest';
import type { smartSearchProducts } from '@/demo/smart-search';
import { DATA_MODE } from '@/lib/data-mode';
import type { ProductHi } from '@/demo/i18n/hi-products';
import type * as DemoCatalogueModule from '@/demo/catalogue';
import type { SortKey } from '@/demo/catalogue';
import { CATEGORY_SLUGS, SHOP_CATEGORY_KEYS, categoryFromSlug } from '@/demo/categories';
import { track } from '@/lib/analytics';
import { NO_REFINE, refineCount, shopUrl, type ShopState } from '@/lib/catalogue/shop-state';
import { useWhatsappLink } from '@/components/site/contact-provider';
import { parseSegmentParam, type VehicleSegment } from '@mechdost/shared/vehicle-segments';
import { activeDemoSegments, useDemoSegments } from '@/demo/segments';
import { SegmentChips, type SegmentChip } from './segment-chips';

const SORTS: SortKey[] = ['popular', 'price_asc', 'price_desc'];

type State = ShopState;
type DemoCatalogue = typeof DemoCatalogueModule;
const urlFor = shopUrl;

/**
 * The filters of a server listing, in the shape the URL helpers use. `known` is the state the server rendered: it
 * names a sub-category slug and its parent (the browser cannot look them up).
 */
function listingState(q: ListingQuery, known: State): State {
  const sub = q.category !== null && q.category === known.sub?.slug ? known.sub : undefined;
  return {
    query: q.q,
    category: sub ? known.category : categoryFromSlug(q.category ?? undefined),
    sub,
    sort: q.sort === 'price_asc' || q.sort === 'price_desc' ? q.sort : 'popular',
    segments: q.segments,
    refine: q.refine,
  };
}

function readUrl(known: State): State {
  return stateFrom(new URLSearchParams(window.location.search), known);
}

function stateFrom(p: Pick<URLSearchParams, 'get'>, known: State): State {
  const sort = p.get('sort');
  const slug = p.get('category') ?? undefined;
  const sub = slug !== undefined && slug === known.sub?.slug ? known.sub : undefined;
  return {
    query: (p.get('q') ?? '').trim().slice(0, 120),
    category: sub ? known.category : categoryFromSlug(slug),
    sub,
    sort: SORTS.find((s) => s === sort) ?? 'popular',
    segments: parseSegmentParam(p.get('segment')),
    // The refine filters come with the server render (`initial`); the browser never parses them (JS budget).
    refine: known.refine,
  };
}

/**
 * Instant catalogue filtering (user, 2026-11-01: switching categories must not reload or jump to the top).
 * Product cards are rendered on the server once and passed in; this island only filters and orders them,
 * keeps the URL in sync with `history.pushState` (shareable, Back works) and never scrolls.
 * Without JavaScript the same form and links still work as normal GET navigations.
 *
 * Data mode `api` (`server` set): the server already filtered, so changing a filter navigates (the URL is the
 * query; `scroll: false`, focus stays on the control) and the page re-renders with the API's results; "Load
 * more" appends the next page from a server function, moves focus to the first new card and announces it.
 */
export interface ServerListing {
  /** The query the server rendered; "Load more" continues exactly this list (never the on-screen state). */
  query: ListingQuery;
  /** Pages already rendered by the server (`?pages=N`). */
  pages: number;
  slugs: string[];
  nextCursor: string | null;
  /** The closest name when the search found nothing (spec 02 "Smart search"); null otherwise. */
  didYouMean: string | null;
  /** The segment chips with counts for this search and category (design 2026-11-25), in the admin's order. */
  segmentFacets: SegmentChip[];
  loadMore: (
    query: ListingQuery,
    cursor: string,
  ) => Promise<{ cards: { slug: string; node: ReactNode }[]; nextCursor: string | null }>;
}

/**
 * Demo data mode: the first results, worked out on the server with the same plain search the browser runs (no Hindi
 * overlay, no smart matcher). The browser loads the demo catalogue after the page (JS budget, spec 16, incident
 * 2026-12-03) and filters from then on; until it arrives these results stand.
 */
export interface DemoListing {
  slugs: string[];
  /** Products per segment in the unsegmented results (what the chip counts are made of). */
  segmentCounts: Partial<Record<VehicleSegment, number>>;
}

/** What the lazy suggestion panel takes (its own file exports the full types). */
interface SuggestProps {
  listId: string;
  query: string;
  locale: string;
  api: boolean;
  onState: (s: SuggestState) => void;
  onChoose: (item: ChosenSuggestion) => void;
  handle: Ref<SuggestHandle>;
}

export function ShopBrowser({
  basePath,
  initial,
  cards,
  sourcingMessage,
  whatsappNote,
  server,
  demoFirst,
  roadside,
  roadsideNow,
  emptyExtra,
  filters,
}: {
  basePath: string;
  initial: State;
  cards: Record<string, ReactNode>;
  sourcingMessage: string;
  whatsappNote: string;
  server?: ServerListing;
  /** Demo data mode: the server's first results (see `DemoListing`). */
  demoFirst?: DemoListing;
  /** The roadside card (server-rendered), only passed where the city has roadside on; shown for breakdown searches. */
  roadside?: ReactNode;
  /** Whether the server render's own search already means "stuck on the road" (the intent words load only on a new search). */
  roadsideNow?: boolean;
  /** The refine filters row (sheet button, applied chips, "Clear all"), server-rendered; API data mode only. */
  filters?: ReactNode;
  /** Shown under "nothing found" (personalisation phase 2: the lazy recently viewed list, server-passed). */
  emptyExtra?: ReactNode;
}) {
  const whatsappLink = useWhatsappLink();
  const c = useTranslations('catalogue');
  const cat = useTranslations('categories');
  const shop = useTranslations('pages.shop');
  const product = useTranslations('product');
  const locale = useLocale();
  const [state, setState] = useState<State>(initial);
  const [draft, setDraft] = useState(initial.query);
  // The roadside word list is a lazy chunk (spec 16 budget): the server says whether the first search matches, and a
  // later search asks the chunk.
  const [intent, setIntent] = useState({ query: initial.query, hit: roadsideNow === true });
  useEffect(() => {
    if (!roadside || state.query === intent.query) return;
    let live = true;
    void import('@mechdost/shared/roadside-intent').then((m) => {
      if (live) setIntent({ query: state.query, hit: m.matchesRoadsideIntent(state.query) });
    });
    return () => {
      live = false;
    };
  }, [roadside, state.query, intent.query]);
  // A new server render with other filters (header link, Back, a shared URL) resets the controls to match.
  const initialKey = shopUrl('', initial);
  const [shownKey, setShownKey] = useState(initialKey);
  if (shownKey !== initialKey) {
    setShownKey(initialKey);
    setState(initial);
    setDraft(initial.query);
  }
  // Demo mode filters in the browser, so the URL is the source of truth: a header link to /shop or Back to a
  // filtered URL resets the controls even though the server's `initial` did not change (review B13).
  const params = useSearchParams();
  const urlKey = params.toString();
  const [shownUrl, setShownUrl] = useState(urlKey);
  if (!server && shownUrl !== urlKey) {
    setShownUrl(urlKey);
    const fromUrl = stateFrom(params, initial);
    setState(fromUrl);
    setDraft(fromUrl.query);
  }
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  // Cards appended by "Load more", tied to the listing they belong to (a new search starts empty).
  const listingKey = server ? `${server.slugs.join(',')}|${server.nextCursor ?? ''}` : '';
  const [more, setMore] = useState<{
    key: string;
    cards: { slug: string; node: ReactNode }[];
    nextCursor: string | null;
    pages: number;
  } | null>(null);
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [announcement, setAnnouncement] = useState('');
  const firstNew = useRef<HTMLLIElement>(null);
  const [focusSlug, setFocusSlug] = useState<string | null>(null);
  // Seamless loading (founder 2026-12-20): pages fetched without a click in this run (reset by a click or a new
  // listing), whether the browser can watch the sentinel, and whether it is within the margin.
  const [auto, setAuto] = useState<{ key: string; n: number }>({ key: '', n: 0 });
  const [canObserve, setCanObserve] = useState(false);
  const [near, setNear] = useState(false);
  // Adaptive loading: read once per visit from the network and the device (null until the browser has run).
  const profile = useRef<LoadingProfile | null>(null);
  const [perRun, setPerRun] = useState(AUTO_PAGES_PER_RUN);
  const sentinel = useRef<HTMLDivElement>(null);
  const appended = more?.key === listingKey ? more : null;
  // Read after an await: the values of the render that is current then, not of the one that started it.
  const latest = useRef({ listingKey, navigating });
  useEffect(() => {
    latest.current = { listingKey, navigating };
  });
  const nextCursor = appended ? appended.nextCursor : (server?.nextCursor ?? null);
  const autoN = auto.key === listingKey ? auto.n : 0;
  const autoActive = canObserve && autoN < perRun && loadState !== 'failed';

  useEffect(() => {
    const el = sentinel.current;
    if (!server || !nextCursor || typeof IntersectionObserver === 'undefined') return;
    profile.current ??= loadingProfile(readDeviceSignals());
    const p = profile.current;
    if (!p.auto) return;
    setPerRun(p.pagesPerRun);
    setCanObserve(true);
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        if (last) setNear(last.isIntersecting);
      },
      { rootMargin: p.margin },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      // A new page or listing moves the sentinel: forget the old "near" until this observer reports (review
      // 2026-12-20: a stale true fetched up to three pages back to back without scrolling).
      setNear(false);
    };
  }, [server, nextCursor]);

  useEffect(() => {
    if (
      shouldAutoLoad({
        hasNext: nextCursor !== null,
        sentinelNear: near,
        loadState,
        navigating,
        autoPagesInRun: autoN,
        pagesPerRun: perRun,
      })
    ) {
      setAuto({ key: listingKey, n: autoN + 1 });
      void loadMore(true);
    }
    // loadMore reads the current render's values; the rule's inputs are the dependencies.
  }, [near, nextCursor, loadState, navigating, autoN, listingKey, perRun]);

  // Back keeps your place (personalisation phase 2): a chunk loaded after mount saves and restores the scroll.
  useEffect(() => {
    let stop: (() => void) | undefined;
    let live = true;
    void import('@/lib/list-place-runtime').then((m) => {
      if (live) stop = m.watchListPlace();
    });
    return () => {
      live = false;
      stop?.();
    };
  }, []);

  // The Hindi product text for the demo's in-browser search is its own chunk, fetched right after the page loads
  // (not part of the first load, spec 16 incident 2026-11-22); until it arrives only the English text matches.
  const [hiText, setHiText] = useState<Readonly<Record<string, ProductHi>>>();
  // The smart matcher (query understanding, synonyms, ranking: spec 02 "Smart search") is a lazy chunk too; until it
  // arrives the plain word match answers.
  const [smart, setSmart] = useState<typeof smartSearchProducts>();
  // The demo catalogue itself is a chunk fetched after the page too; until it arrives the server's first results
  // (`demoFirst`) stand.
  const [catalogue, setCatalogue] = useState<DemoCatalogue>();
  useEffect(() => {
    if (server) return;
    let live = true;
    void import('@/demo/catalogue').then((m) => {
      if (live) setCatalogue(m);
    });
    void import('@/demo/i18n/hi-products').then((m) => {
      if (live) setHiText(m.PRODUCT_HI);
    });
    void import('@/demo/smart-search').then((m) => {
      if (live) setSmart(() => m.smartSearchProducts);
    });
    return () => {
      live = false;
    };
  }, [server]);
  // The demo's matches without the segment filter (what the chip counts are made of), then with it.
  const demoPool = useMemo(
    () =>
      catalogue
        ? (smart && state.query ? smart : catalogue.searchProducts)({
            query: state.query,
            category: state.category,
            sort: state.sort,
            categoryLabel: (k) => cat(k),
            hi: hiText,
          })
        : null,
    [catalogue, state.query, state.category, state.sort, cat, hiText, smart],
  );
  const demoResults = useMemo(() => {
    if (!catalogue || !demoPool) return (demoFirst?.slugs ?? []).map((slug) => ({ slug }));
    return state.segments.length === 0
      ? demoPool
      : demoPool.filter((p) => catalogue.demoSegmentsOf(p).some((x) => state.segments.includes(x)));
  }, [catalogue, demoPool, demoFirst, state.segments]);
  const demoSegmentRows = useDemoSegments();
  const segmentChips: readonly SegmentChip[] = server
    ? server.segmentFacets
    : activeDemoSegments(demoSegmentRows).map((row) => ({
        code: row.code,
        name: locale === 'hi' ? row.nameHi : row.nameEn,
        count:
          catalogue && demoPool
            ? demoPool.filter((p) => catalogue.demoSegmentsOf(p).includes(row.code)).length
            : (demoFirst?.segmentCounts[row.code] ?? 0),
      }));
  const results: { slug: string }[] = server ? server.slugs.map((slug) => ({ slug })) : demoResults;
  const shownCount = results.length + (appended?.cards.length ?? 0);

  // After "Load more", bring the first new card to the top of the screen (below the sticky header, `scroll-padding-top`)
  // and focus it. Leaving the scroll to the browser let scroll anchoring pin the button and footer in place while the new
  // cards appeared above, out of sight (user 2026-11-23: "takes me to the footer and leaves me there"). Layout effect:
  // runs before paint, so there is no jump after the cards show.
  useLayoutEffect(() => {
    const card = firstNew.current;
    if (!focusSlug || !card) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    card.focus({ preventScroll: true });
  }, [focusSlug]);

  // Back/forward restore the filters without a reload.
  useEffect(() => {
    const onPop = () => {
      const next = readUrl(initial);
      setState(next);
      setDraft(next.query);
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
    };
  }, [initial]);

  // Suggestions while typing (spec 02 "Smart search"): the panel is a lazy chunk fetched on the first focus.
  const listId = useId();
  const [Suggest, setSuggest] = useState<ComponentType<SuggestProps> | null>(null);
  const [suggestState, setSuggestState] = useState<SuggestState>({ open: false, activeId: undefined });
  const suggestHandle = useRef<SuggestHandle>(null);
  const armSuggest = () => {
    if (Suggest) {
      suggestHandle.current?.reopen();
      return;
    }
    void import('./search-suggest').then((m) => {
      setSuggest(() => m.default);
    });
  };
  const onSuggestState = useCallback((s: SuggestState) => {
    setSuggestState((prev) => (prev.open === s.open && prev.activeId === s.activeId ? prev : s));
  }, []);

  // Nothing found: "did you mean" (the API sends it; the demo works it out here) and the zero-result event.
  const zero = shownCount === 0 && state.query !== '';
  const [demoMean, setDemoMean] = useState<{ query: string; text: string | null } | null>(null);
  useEffect(() => {
    if (!zero) return;
    if (server) {
      track('search_zero_results', {
        query: state.query,
        source: 'shop',
        had_suggestion: server.didYouMean !== null,
      });
      return;
    }
    let live = true;
    void import('@/demo/smart-search').then((m) => {
      if (!live) return;
      const text = m.demoDidYouMean(state.query, (k) => cat(k));
      setDemoMean({ query: state.query, text });
      track('search_zero_results', { query: state.query, source: 'shop', had_suggestion: text !== null });
    });
    return () => {
      live = false;
    };
  }, [zero, state.query, server, cat]);
  const didYouMean = server ? server.didYouMean : demoMean?.query === state.query ? demoMean.text : null;

  function chooseSuggestion(item: ChosenSuggestion) {
    track('search_suggestion_selected', { kind: item.kind, position: item.position });
    if (item.kind === 'product') {
      if (item.sizeSku)
        track('search_size_match_clicked', { slug: item.slug, sku: item.sizeSku, source: 'suggest' });
      router.push(
        `${basePath}/${item.slug}${item.sizeSku ? `?size=${encodeURIComponent(item.sizeSku)}` : ''}`,
      );
      return;
    }
    const category = item.kind === 'category' ? categoryFromSlug(item.slug) : undefined;
    // A sub-category suggestion filters to it (the server then names its parent); other words become the search.
    const sub =
      item.kind === 'category' && !category && server ? { slug: item.slug, name: item.label } : undefined;
    const query = category || sub ? '' : item.label;
    setDraft(query);
    apply({
      ...state,
      query,
      category: sub ? undefined : (category ?? state.category),
      sub: sub ?? (category ? undefined : state.sub),
    });
  }

  function apply(next: State) {
    setState(next);
    if (server) {
      startNavigation(() => {
        router.push(urlFor(basePath, next), { scroll: false });
      });
      return;
    }
    window.history.pushState(null, '', urlFor(basePath, next));
  }

  async function loadMore(automatic = false) {
    if (!server || !nextCursor || loadState === 'loading' || navigating) return;
    if (!automatic) setAuto({ key: listingKey, n: 0 });
    setLoadState('loading');
    setAnnouncement('');
    const startedFor = listingKey;
    try {
      const page = await server.loadMore(server.query, nextCursor);
      // A filter or sort chosen while this page was loading wins: drop the late result (review B16).
      if (latest.current.listingKey !== startedFor || latest.current.navigating) {
        setLoadState('idle');
        return;
      }
      const fresh = appendFresh(server.slugs, appended?.cards ?? [], page.cards);
      const pages = (appended?.pages ?? server.pages) + 1;
      // A transition: the new cards are server-rendered and can contain a client part whose code is not loaded yet.
      // Outside a transition React then shows the route's loading screen until it arrives, so the list collapsed to
      // "Loading…" and the page jumped to the footer (user's screen recording 2026-11-23). In a transition the current
      // page stays on screen until the new cards are ready.
      startTransition(() => {
        setMore({
          key: listingKey,
          cards: [...(appended?.cards ?? []), ...fresh],
          nextCursor: page.nextCursor,
          pages,
        });
        // Focus never jumps for pages that arrive on their own.
        setFocusSlug(automatic ? null : (fresh[0]?.slug ?? null));
      });
      // Only the address changes (shareable; a fresh load of it renders the N pages once): the cards are already
      // here, so no server re-render of the whole list (370 KB at 5 pages, measured 2026-11-22). Built from the
      // listing this page belongs to, never from whatever the address bar shows now.
      window.history.replaceState(
        window.history.state,
        '',
        withPages(urlFor(basePath, listingState(server.query, initial)), pages),
      );
      setLoadState('idle');
      setAnnouncement(c('loadedMore', { count: fresh.length }));
      track('click', {
        id: automatic ? 'shop_load_more_auto' : 'shop_load_more',
        path: window.location.pathname,
      });
    } catch {
      setLoadState('failed');
      setAnnouncement(c('loadMoreFailed'));
    }
  }

  function setSegments(next: readonly VehicleSegment[]) {
    track('shop_segment_filtered', { segments: [...next], count: next.length });
    apply({ ...state, segments: next });
  }

  function onSearch(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    suggestHandle.current?.close();
    const query = draft.trim().slice(0, 120);
    if (query) track('search', { query, source: 'shop' });
    apply({ ...state, query });
  }

  const chip = (active: boolean) =>
    `group press inline-flex min-h-10 items-center gap-2 rounded-pill border px-4 text-[13px] font-bold whitespace-nowrap transition-colors duration-[var(--duration-base)] ${
      active
        ? 'border-accent-soft bg-accent-soft text-accent-soft-text'
        : 'border-line-card bg-surface text-ink hover:bg-pill'
    }`;
  // The chosen chip opening in view and the fields' scroll margin are rules in globals.css (`.scroll-fade-x`,
  // `form[role='search']`), not classes here: no bytes in the page's JS (audit 2026-12-02, JS budget).
  const field =
    'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted';
  const filtered =
    state.query !== '' ||
    state.category !== undefined ||
    state.sub !== undefined ||
    state.sort !== 'popular' ||
    state.segments.length > 0 ||
    refineCount(state.refine) > 0;

  return (
    <div>
      <form
        role="search"
        action={basePath}
        method="get"
        onSubmit={onSearch}
        className="mt-8 grid gap-3 rounded-card border border-line-card bg-surface p-4 shadow-card tab:grid-cols-[1fr_1fr_auto] tab:items-end nav:grid-cols-[1fr_220px_200px_auto]"
      >
        <div className="tab:col-span-3 nav:col-span-1">
          <label htmlFor="shop-q" className="text-xs font-bold text-muted">
            {c('searchLabel')}
          </label>
          <div className="relative">
            <input
              id="shop-q"
              name="q"
              type="search"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={suggestState.open}
              aria-controls={suggestState.open ? listId : undefined}
              aria-activedescendant={suggestState.activeId}
              autoComplete="off"
              value={draft}
              maxLength={120}
              placeholder={c('searchPlaceholder')}
              onFocus={armSuggest}
              onKeyDown={(e) => {
                suggestHandle.current?.onKeyDown(e);
              }}
              onBlur={() => {
                suggestHandle.current?.close();
              }}
              onChange={(e) => {
                setDraft(e.target.value);
              }}
              className={field}
            />
            {Suggest ? (
              <Suggest
                listId={listId}
                query={draft}
                locale={locale}
                api={DATA_MODE === 'api'}
                onState={onSuggestState}
                onChoose={chooseSuggestion}
                handle={suggestHandle}
              />
            ) : null}
          </div>
        </div>
        <div>
          <label htmlFor="shop-category" className="text-xs font-bold text-muted">
            {c('categoryLabel')}
          </label>
          <select
            id="shop-category"
            name="category"
            value={state.category ? CATEGORY_SLUGS[state.category] : ''}
            onChange={(e) => {
              apply({ ...state, category: categoryFromSlug(e.target.value), sub: undefined });
            }}
            className={field}
          >
            <option value="">{cat('all')}</option>
            {SHOP_CATEGORY_KEYS.map((k) => (
              <option key={k} value={CATEGORY_SLUGS[k]}>
                {cat(k)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="shop-sort" className="text-xs font-bold text-muted">
            {c('sortLabel')}
          </label>
          <select
            id="shop-sort"
            name="sort"
            value={state.sort}
            onChange={(e) => {
              apply({ ...state, sort: SORTS.find((s) => s === e.target.value) ?? 'popular' });
            }}
            className={field}
          >
            <option value="popular">{c('sortPopular')}</option>
            <option value="price_asc">{c('sortPriceAsc')}</option>
            <option value="price_desc">{c('sortPriceDesc')}</option>
          </select>
        </div>
        <button
          type="submit"
          // Phones: a left-aligned button, so the floating "Ask MechDost" button never sits on it when the page opens
          // (founder 2026-12-03, Q-LAUNCH-1 B: nothing interactive under it at the top and at the end of a page).
          className="press min-h-11 rounded-button bg-accent-button px-3 text-sm font-bold text-white hover:bg-accent-button-hover max-tab:justify-self-start"
        >
          {c('searchSubmit')}
        </button>
      </form>

      {/* Edge fade: a cut-off chip reads as "more this way" (audit 2026-12-02, `.scroll-fade-x` in globals.css). */}
      <nav
        aria-label={c('categoryLabel')}
        className="no-scrollbar scroll-fade-x -mx-[5%] mt-5 overflow-x-auto px-[5%] pb-2"
      >
        <ul className="flex gap-2">
          {[undefined, ...SHOP_CATEGORY_KEYS].map((k) => {
            const active = state.category === k;
            const next = { ...state, category: k, sub: undefined };
            return (
              <li key={k ?? 'all'}>
                <a
                  href={urlFor(basePath, next)}
                  aria-current={active ? 'page' : undefined}
                  data-track={`shop_category_${k ? CATEGORY_SLUGS[k] : 'all'}`}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // allow new-tab
                    e.preventDefault();
                    apply(next);
                  }}
                  className={chip(active)}
                >
                  <KindTile kind={k ? CATEGORY_KEY_KIND[k] : 'all'} size="xs" className="-ml-2" />
                  {k ? cat(k) : cat('all')}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>

      <SegmentChips
        chips={segmentChips}
        selected={state.segments}
        onToggle={(code) => {
          setSegments(
            state.segments.includes(code)
              ? state.segments.filter((x) => x !== code)
              : [...state.segments, code],
          );
        }}
        onClear={() => {
          setSegments([]);
        }}
      />

      {filters}

      {/* A search that means "stuck on the road" shows the roadside card above the results (spec 22, 2026-11-24). */}
      {roadside && intent.query === state.query && intent.hit ? <div className="mt-6">{roadside}</div> : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm font-bold text-ink">
          {state.query ? `${shop('searchedFor', { query: state.query })} ` : ''}
          {nextCursor ? c('resultsShown', { count: shownCount }) : c('results', { count: shownCount })}
        </p>
        {state.sub ? (
          <button
            type="button"
            data-track="shop_sub_category_remove"
            aria-label={c('removeSub', { name: state.sub.name })}
            onClick={() => {
              apply({ ...state, sub: undefined });
            }}
            className={chip(true)}
          >
            {state.sub.name}
            <span aria-hidden="true">×</span>
          </button>
        ) : null}
        {filtered ? (
          <button
            type="button"
            onClick={() => {
              setDraft('');
              apply({
                query: '',
                category: undefined,
                sub: undefined,
                sort: 'popular',
                segments: [],
                refine: NO_REFINE,
              });
            }}
            className="min-h-10 text-sm font-bold text-accent-soft-text underline-offset-4 hover:underline"
          >
            {c('clear')}
          </button>
        ) : null}
      </div>

      {shownCount > 0 ? (
        <>
          <ul
            aria-busy={navigating || loadState === 'loading' || undefined}
            className="card-grid mt-5 grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 tab:grid-cols-3 nav:grid-cols-4"
          >
            {[...results.map((p) => ({ slug: p.slug, node: cards[p.slug] })), ...(appended?.cards ?? [])].map(
              (card) => (
                <li
                  key={card.slug}
                  ref={card.slug === focusSlug ? firstNew : undefined}
                  tabIndex={card.slug === focusSlug ? -1 : undefined}
                  className="animate-page-in scroll-mt-[12px]"
                >
                  {card.node}
                </li>
              ),
            )}
            {loadState === 'loading'
              ? [0, 1, 2, 3].map((n) => (
                  <li
                    key={`skeleton-${n}`}
                    aria-hidden="true"
                    data-slot="card-skeleton"
                    style={{ display: 'block' }}
                    className="min-h-[26rem]"
                  >
                    <div className="h-full rounded-card border border-line-card bg-surface p-3 shadow-card motion-safe:animate-pulse">
                      <div className="aspect-[4/3] rounded-inset bg-surface-alt" />
                      <div className="mt-4 h-3 w-1/3 rounded-lg bg-surface-alt" />
                      <div className="mt-3 h-4 w-4/5 rounded-lg bg-surface-alt" />
                      <div className="mt-6 h-6 w-1/2 rounded-lg bg-surface-alt" />
                    </div>
                  </li>
                ))
              : null}
          </ul>
          {server && nextCursor ? <div ref={sentinel} aria-hidden="true" className="h-px" /> : null}
          {server ? (
            // min-h-11: the space of the Load more link stays when auto-loading hides it after hydration (no shift).
            <div className="mt-6 flex min-h-11 flex-col items-center gap-2">
              <p role="status" className="sr-only">
                {announcement}
              </p>
              {loadState === 'failed' ? (
                <p className="text-sm font-bold text-error">{c('loadMoreFailed')}</p>
              ) : null}
              {!nextCursor && appended ? (
                <p className="text-sm text-muted">{c('endOfList', { count: shownCount })}</p>
              ) : null}
              {nextCursor ? (
                // A real link to the next `?pages=N` (search engines follow it to every product; it also opens in
                // a new tab); a plain click loads the next page in place (decisions 2026-11-30 "Shop crawl path").
                <a
                  href={withPages(
                    urlFor(basePath, listingState(server.query, initial)),
                    (appended?.pages ?? server.pages) + 1,
                  )}
                  aria-disabled={loadState === 'loading' || navigating || undefined}
                  aria-busy={loadState === 'loading' || undefined}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    void loadMore();
                  }}
                  className={`${autoActive ? 'sr-only focus:not-sr-only ' : ''}press inline-flex min-h-11 items-center rounded-button border border-input-border bg-surface px-5 text-sm font-bold text-ink hover:bg-pill aria-disabled:cursor-wait aria-disabled:opacity-70`}
                >
                  {loadState === 'loading' ? c('loadingMore') : c('loadMore')}
                </a>
              ) : null}
            </div>
          ) : null}
        </>
      ) : (
        <div className="mt-6 rounded-card border border-line-card bg-surface p-7 shadow-card">
          <p className="max-w-2xl text-[15px] text-muted">
            {state.query ? product('noMatch', { query: state.query }) : shop('empty')}
          </p>
          {state.query && didYouMean ? (
            <p className="mt-3 text-[15px] text-ink">
              <button
                type="button"
                data-track="shop_did_you_mean"
                onClick={() => {
                  setDraft(didYouMean);
                  apply({ ...state, query: didYouMean });
                }}
                className="min-h-11 font-bold text-accent-soft-text underline underline-offset-4"
              >
                {c('didYouMean', { suggestion: didYouMean })}
              </button>
            </p>
          ) : null}
          <a
            href={whatsappLink(state.query ? `${sourcingMessage} ${state.query}` : sourcingMessage)}
            target="_blank"
            rel="noopener noreferrer"
            data-track="shop_empty_whatsapp"
            className="press mt-5 inline-flex min-h-11 items-center gap-2 rounded-button bg-whatsapp px-5 text-sm font-bold text-white"
          >
            <MessageCircle aria-hidden="true" className="size-4 shrink-0" />
            {shop('emptyAction')}
            <span className="sr-only"> ({whatsappNote})</span>
          </a>
          {emptyExtra}
        </div>
      )}
    </div>
  );
}
