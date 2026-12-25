'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BadgeCheck,
  Bell,
  ArrowLeft,
  ArrowRight,
  BatteryFull,
  Bike,
  Boxes,
  CalendarDays,
  ChartColumn,
  BriefcaseBusiness,
  Car,
  CircleHelp,
  ClipboardList,
  Coins,
  CornerDownLeft,
  Disc,
  Droplet,
  FileText,
  Handshake,
  Heart,
  History,
  House,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  LogIn,
  MapPin,
  MessageCircleQuestion,
  Package,
  Receipt,
  RotateCcw,
  Scale,
  Search,
  Shapes,
  Shield,
  ShoppingCart,
  Siren,
  Sparkles,
  Store,
  Tag,
  TrendingUp,
  Truck,
  UserRound,
  Users,
  Wallet,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { formatINR } from '@mechdost/shared/money';
import { scrubFreeText } from '@mechdost/shared/privacy';
import { SUGGEST_MAX, SUGGEST_QUERY_MIN, type SuggestItemDto } from '@mechdost/shared/search-api';
import { NAV_STRONG, matchDestinations, normalizeNavText, type NavIcon } from '@mechdost/shared/site-nav';
import type { CategoryKey } from '@/demo/categories';
import { useSession } from '@/demo/session-state';
import { accessOf } from '@/lib/admin-nav-permissions';
import { loginHref } from '@/lib/record-links';
import { HASH_TARGET_EVENT } from '@/lib/admin-hash-target';
import { readAdminPages, readAdminSubItems, type AdminSubItemDto } from '@/lib/admin-search-items';
import {
  EMPTY_SEARCH_NAV,
  readSearchNavOverrides,
  type SearchNavOverrides,
} from '@mechdost/shared/site-nav-overrides';
import { buildNavCandidates, buildSubCandidates } from '@/lib/site-nav-candidates';
import { track } from '@/lib/analytics';
import { suggestSearch } from '@/lib/catalogue-public-api';
import { productPhotoLoader, productPhotoSrc } from '@/lib/product-photo-loader';
import { usePortalRoute } from '@/lib/portal-path';
import { IMG_FALLBACK_ATTR } from '@/lib/picture-frame';
import { ItemPlaceholder } from '../ui/item-placeholder';
import { INLINE_PANEL_ID, type SearchPage, type SearchPanelProps } from './search-data';

/**
 * The search palette behind the header's search pill and the phone search icon (v4 2026-11-23; site navigation and the
 * cleaner layout, founder 2026-12-02). A native modal `<dialog>` (top layer: above the privacy banner and the chat
 * sheet; the page behind is inert; Esc, Back on Android, the close button or a tap on the dimmed page close it). From
 * 1024 px it is the centred palette; under it a full-screen sheet with the field on top and the safe areas kept.
 *
 * WAI-ARIA combobox (list autocomplete, manual selection) over one listbox of **groups**: the always-first "Search for
 * …" row, then Pages (the site's own pages and features: a typed registry matched here, in the browser, with synonyms,
 * Hindi and typos), Categories, Brands, Products. Strong page matches come first, weak ones after the products. Before
 * two letters: recent searches (this device only), "Go to" shortcuts, popular searches and categories. ↑ ↓ move, Enter
 * opens, the previous product rows stay until the next answer lands (no jump). Loaded only on first use (lazy chunk,
 * spec 16): every string and link arrives as a prop.
 */

const DEBOUNCE_MS = 150;
const RECENT_KEY = 'md-search-recent';
const RECENT_MAX = 5;
/** A page match this strong (the whole phrase, a title) is shown above the products. */
const STRONG_PAGE = NAV_STRONG;
/** Items inside admin pages listed under the sections (staff only). */
const SUB_MATCH_MAX = 5;
/** The "Ask MechDost" hand-over (`ASK_EVENT` of the assistant launcher; test/site-nav.test.ts keeps them equal). */
const ASSISTANT_ASK_EVENT = 'mechdost:assistant-ask';

const ICONS: Record<NavIcon, LucideIcon> = {
  users: Users,
  car: Car,
  siren: Siren,
  wrench: Wrench,
  package: Package,
  tag: Tag,
  boxes: Boxes,
  truck: Truck,
  receipt: Receipt,
  rotate: RotateCcw,
  'life-buoy': LifeBuoy,
  coins: Coins,
  wallet: Wallet,
  'map-pin': MapPin,
  heart: Heart,
  bell: Bell,
  shield: Shield,
  user: UserRound,
  'shopping-cart': ShoppingCart,
  scale: Scale,
  help: CircleHelp,
  'log-in': LogIn,
  handshake: Handshake,
  store: Store,
  bike: Bike,
  clipboard: ClipboardList,
  briefcase: BriefcaseBusiness,
  'file-text': FileText,
  home: House,
  'layout-dashboard': LayoutDashboard,
  link: Link2,
  calendar: CalendarDays,
  chart: ChartColumn,
};

type RowKind = 'all' | 'page' | 'recent' | 'popular' | 'ask' | 'tile' | SuggestItemDto['kind'];
interface Row {
  key: string;
  kind: RowKind;
  label: string;
  subtitle: string | null;
  href: string;
  icon?: LucideIcon;
  /** Destination code (pages), for `search_nav_selected`. */
  dest?: string;
  /** An item inside an admin page (its code), for `search_nav_selected.sub`. */
  sub?: string;
  /** Position inside its group (1-based), for the analytics. */
  position: number;
  photo?: SuggestItemDto['photo'];
  /** The SKU of the size the words named (a product found by its size). */
  sizeSku?: string | null;
  /** Shortcut row (before typing) rather than a match. */
  shortcut?: boolean;
  /** Products: "₹4,818" or "from ₹525". */
  price?: string | null;
}
/**
 * Design A (founder 2026-12-03, mock-up `a-spotlight.html`): one grouped list of rows (categories before typing are
 * chips from 1024 px and tiles on phones) and, from 1024 px, a live preview of the highlighted row beside it.
 */
type Layout = 'rows' | 'cats';
interface Group {
  id: string;
  label: string | null;
  rows: Row[];
  layout: Layout;
}

/** Icons of the list rows that carry none of their own. */
const ROW_ICON: Record<RowKind, LucideIcon> = {
  all: Search,
  page: Link2,
  recent: History,
  popular: TrendingUp,
  ask: MessageCircleQuestion,
  tile: Package,
  brand: BadgeCheck,
  range: Layers,
  category: Shapes,
  product: Package,
};
/** The round tiles of "Shop by category" (category keys of the header's list). */
const CATEGORY_ICONS: Readonly<Record<string, LucideIcon>> = {
  batteries: BatteryFull,
  tyres: Disc,
  lubricants: Droplet,
  filters: Shapes,
  spareParts: Package,
  accessories: Sparkles,
};

// ── Recent searches: this device only, scrubbed of phone numbers and emails, at most 5 ────────────────────────────

function readRecent(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null || !('q' in raw) || !Array.isArray(raw.q)) return [];
    return raw.q.filter((q): q is string => typeof q === 'string' && q.length > 0).slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}
function writeRecent(list: string[]): void {
  try {
    if (list.length === 0) localStorage.removeItem(RECENT_KEY);
    else localStorage.setItem(RECENT_KEY, JSON.stringify({ v: 1, q: list }));
  } catch {
    // Private mode or storage full: recent searches are a convenience only.
  }
}
function remember(list: string[], q: string): string[] {
  const clean = scrubFreeText(q).trim();
  if (Array.from(clean).length < SUGGEST_QUERY_MIN || clean.includes('#')) return list;
  return [clean, ...list.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, RECENT_MAX);
}

// ── Match highlighting ─────────────────────────────────────────────────────────────────────────────────────────────

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
function Highlight({ text, words }: { text: string; words: readonly string[] }): ReactNode {
  if (words.length === 0) return text;
  const parts = text.split(new RegExp(`(${words.map(escapeRe).join('|')})`, 'giu'));
  return parts.map((p, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded-none bg-accent-soft px-px text-accent-soft-text">
        {p}
      </mark>
    ) : (
      p
    ),
  );
}

const NO_STAFF_NAV = { pages: [], nav: EMPTY_SEARCH_NAV };

export default function HeaderSearch({ data, onClose: close }: SearchPanelProps) {
  const { copy, prefix, api, locale } = data;
  const router = useRouter();
  const session = useSession();
  // The assistant is not offered in the partner and admin portals (assistant-launcher.tsx).
  const portal = usePortalRoute();
  const askable = data.askAssistant && !portal;
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const reported = useRef('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<SuggestItemDto[]>([]);
  const [loadedFor, setLoadedFor] = useState('');
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>(readRecent);
  const typed = query.trim().slice(0, 80);
  // Close the native dialog first: while it is modal the opener is inert and could not take focus back (a11y review).
  const onClose = () => {
    dialog.current?.close();
    close();
  };
  const mouseMoved = useRef(false);
  const long = Array.from(typed).length >= SUGGEST_QUERY_MIN;
  const fresh = long && loadedFor === typed;

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    input.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    if (!long) return undefined;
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
          const label = (k: CategoryKey) => data.categoryLabels[k] ?? k;
          next = demo.demoSuggestions(typed, label, hi.PRODUCT_HI, locale).map((s) => ({
            kind: s.kind,
            label: s.label,
            slug: s.slug,
            subtitle: s.subtitle,
            photo: null,
            matchedSize: null,
            pricePaise: null,
            priceFrom: false,
          }));
        }
        if (ctl.signal.aborted) return;
        setItems(next.slice(0, SUGGEST_MAX));
        setLoadedFor(typed);
        setActive(-1);
      })();
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [typed, long, api, locale, data.categoryLabels]);

  // The pages this person may open: the build's list with the admin's changes; portals only for their own role.
  const role = session?.role ?? null;
  // Staff: the admin sections their permissions open (the same table the admin nav and the API use); null until known.
  const [access, setAccess] = useState<ReturnType<typeof accessOf>>(null);
  useEffect(() => {
    if (role !== 'admin' || !api) return undefined;
    let live = true;
    void import('@/lib/admin-api').then(async ({ adminApi }) => {
      const res = await adminApi(locale, '/me', {
        safeParse: (v: unknown) => ({ success: true as const, data: accessOf(v) }),
      });
      if (live && res.ok) setAccess(res.data);
    });
    return () => {
      live = false;
    };
  }, [role, api, locale]);

  // Staff: the console's sections, the items inside them (meters, settings, queue tabs) and the admin's own links into
  // it, one JSON fetched with the palette (never in the page's HTML, founder 2026-12-22).
  const [subItems, setSubItems] = useState<readonly AdminSubItemDto[]>([]);
  const [staffNav, setStaffNav] = useState<{ pages: SearchPage[]; nav: SearchNavOverrides }>(NO_STAFF_NAV);
  useEffect(() => {
    if (role !== 'admin') return undefined;
    const ctl = new AbortController();
    void fetch(`/api/admin-search/${locale}`, { signal: ctl.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const body: unknown = await res.json();
        setSubItems(readAdminSubItems(body));
        setStaffNav({ pages: readAdminPages(body), nav: readSearchNavOverrides(body) });
      })
      .catch(() => undefined);
    return () => {
      ctl.abort();
    };
  }, [role, locale]);

  // Who may open what (guests, signed in, partner portals, staff by permission): `lib/site-nav-candidates.ts`.
  const viewer = useMemo(
    () => ({
      role,
      permissions: api ? (access?.permissions ?? null) : ('all' as const),
      allCities: access?.allCities,
    }),
    [role, api, access],
  );
  const built = useMemo(
    () =>
      buildNavCandidates(
        [...data.pages, ...staffNav.pages],
        {
          entries: { ...data.overrides.entries, ...staffNav.nav.entries },
          custom: [...data.overrides.custom, ...staffNav.nav.custom],
        },
        locale,
        viewer,
      ),
    [data.pages, data.overrides, staffNav, locale, viewer],
  );
  const subCandidates = useMemo(() => buildSubCandidates(subItems, built, viewer), [subItems, built, viewer]);
  const destinations = useMemo(
    () =>
      built.map((c) => ({
        ...c,
        subtitle: c.viaSignIn ? copy.signInToOpen : c.subtitle,
        icon: ICONS[c.icon],
      })),
    [built, copy.signInToOpen],
  );
  const byId = useMemo(() => new Map(destinations.map((d) => [d.id, d])), [destinations]);

  const shopHref = (q: string) => `${prefix}/shop?q=${encodeURIComponent(q)}`;
  const hrefFor = (item: SuggestItemDto) =>
    item.kind === 'product'
      ? `${prefix}/shop/${item.slug}${item.matchedSize ? `?size=${encodeURIComponent(item.matchedSize.sku)}` : ''}`
      : item.kind === 'category'
        ? `${prefix}/shop?category=${encodeURIComponent(item.slug)}`
        : shopHref(item.label);
  const pageHref = (href: string) => (href === '/' ? prefix || '/' : `${prefix}${href}`);
  const destHref = (d: { href: string; viaSignIn: boolean }) =>
    d.viaSignIn ? loginHref(prefix, pageHref(d.href)) : pageHref(d.href);

  const pageMatches = long ? matchDestinations(typed, destinations) : [];
  const subMatches =
    long && subCandidates.length > 0 ? matchDestinations(typed, subCandidates, SUB_MATCH_MAX) : [];
  const subById = new Map(subCandidates.map((c) => [c.id, c]));
  const words = long
    ? normalizeNavText(typed)
        .split(' ')
        .filter((w) => Array.from(w).length >= 2)
        .slice(0, 6)
    : [];

  const groups: Group[] = [];
  if (long) {
    groups.push({
      id: 'all',
      label: null,
      layout: 'rows',
      rows: [
        {
          key: 'all',
          kind: 'all',
          label: copy.searchFor.replace('{query}', typed),
          subtitle: null,
          href: shopHref(typed),
          position: 1,
        },
      ],
    });
    const pages: Group = {
      id: 'pages',
      label: copy.section.pages,
      layout: 'rows',
      rows: pageMatches.flatMap((m, i) => {
        const d = byId.get(m.id);
        return d
          ? [
              {
                key: `page:${d.id}`,
                kind: 'page' as const,
                label: d.title,
                subtitle: d.subtitle,
                href: destHref(d),
                icon: d.icon,
                dest: d.id,
                position: i + 1,
              },
            ]
          : [];
      }),
    };
    // Items inside admin pages, after the sections: "Usage and limits › Resend emails this month".
    for (const m of subMatches) {
      const c = subById.get(m.id);
      if (!c) continue;
      pages.rows.push({
        key: `page:${c.id}`,
        kind: 'page',
        label: `${c.parent} › ${c.title}`,
        subtitle: null,
        href: pageHref(c.href),
        icon: ICONS['layout-dashboard'],
        dest: c.dest,
        sub: c.sub,
        position: pages.rows.length + 1,
      });
    }
    // Previous rows stay while the next answer loads, so the list does not jump on every letter.
    const suggestion = (kinds: readonly SuggestItemDto['kind'][], id: string, label: string): Group => ({
      id,
      label,
      layout: 'rows',
      rows: items
        .filter((item) => kinds.includes(item.kind))
        .map((item, i) => ({
          key: `${item.kind}:${item.slug}`,
          kind: item.kind,
          label: item.label,
          subtitle:
            [
              item.subtitle,
              item.matchedSize ? copy.sizeAvailable.replace('{size}', item.matchedSize.label) : null,
            ]
              .filter(Boolean)
              .join(' · ') || null,
          href: hrefFor(item),
          position: i + 1,
          photo: item.photo,
          sizeSku: item.matchedSize?.sku ?? null,
          price:
            item.pricePaise === null
              ? null
              : item.priceFrom
                ? copy.priceFrom.replace('{price}', formatINR(item.pricePaise))
                : formatINR(item.pricePaise),
        })),
    });
    const strong = Math.max(pageMatches[0]?.score ?? 0, subMatches[0]?.score ?? 0) >= STRONG_PAGE;
    // A strong page match ("ustaad", "where is my order") comes before the products; a weak one after them.
    const catalogue = [
      suggestion(['product'], 'products', copy.section.products),
      suggestion(['category'], 'categories', copy.section.categories),
      suggestion(['brand', 'range'], 'brands', copy.section.brands),
    ];
    groups.push(...(strong ? [pages, ...catalogue] : [...catalogue, pages]));
    // Nothing matched well (no strong page, no product yet): offer the assistant with the words (founder 2026-12-02).
    if (askable && fresh && !strong && items.length === 0)
      groups.push({
        id: 'ask',
        label: null,
        layout: 'rows',
        rows: [
          {
            key: 'ask',
            kind: 'ask',
            label: copy.askAssistant.replace('{query}', typed),
            subtitle: null,
            href: '',
            icon: MessageCircleQuestion,
            dest: 'ask_assistant',
            position: 1,
          },
        ],
      });
  } else {
    groups.push({
      id: 'recent',
      label: copy.section.recent,
      layout: 'rows',
      rows: recent.map((q, i) => ({
        key: `recent:${q}`,
        kind: 'recent' as const,
        label: q,
        subtitle: null,
        href: shopHref(q),
        icon: History,
        position: i + 1,
      })),
    });
    groups.push({
      id: 'shortcuts',
      label: copy.section.shortcuts,
      layout: 'rows',
      rows: data.shortcuts.flatMap((id, i) => {
        const d = byId.get(id);
        return d
          ? [
              {
                key: `page:${d.id}`,
                kind: 'page' as const,
                label: d.title,
                subtitle: d.subtitle,
                href: destHref(d),
                icon: d.icon,
                dest: d.id,
                position: i + 1,
                shortcut: true,
              },
            ]
          : [];
      }),
    });
    groups.push({
      id: 'cats',
      label: copy.shopByCategory,
      layout: 'cats',
      rows: data.categories.map((c, i) => ({
        key: `tile:${c.key}`,
        kind: 'tile' as const,
        label: c.label,
        subtitle: null,
        href: c.href,
        icon: CATEGORY_ICONS[c.key] ?? Package,
        position: i + 1,
      })),
    });
  }
  const shown = groups.filter((g) => g.rows.length > 0);
  const rows = shown.flatMap((g) => g.rows);
  const indexOf = new Map(rows.map((r, i) => [r.key, i]));
  const empty = fresh && items.length === 0 && pageMatches.length === 0;

  // A search that found nothing at all (no product, no page) is counted once, after the answer (spec 12).
  useEffect(() => {
    if (!empty || reported.current === typed) return;
    reported.current = typed;
    track('search_zero_results', { query: typed, source: 'header', had_suggestion: false });
  }, [empty, typed]);

  const optionId = (i: number) => `${listId}-opt-${String(i)}`;
  const activeId = active >= 0 && active < rows.length ? optionId(active) : undefined;

  // Arrow keys move the highlight: keep it on screen (78vh palette, phone sheet with the keyboard up).
  useEffect(() => {
    if (activeId === undefined || mouseMoved.current) {
      mouseMoved.current = false;
      return;
    }
    document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function go(href: string) {
    onClose();
    router.push(href);
    // Same page, other anchor ("Usage" open, another meter picked): the router fires no hashchange, so say so.
    const hash = href.indexOf('#');
    if (hash >= 0)
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent(HASH_TARGET_EVENT, { detail: href.slice(hash + 1) }));
      }, 0);
  }

  function searchTyped(q: string, source: string) {
    track('search', { query: q, source });
    const next = remember(recent, q);
    writeRecent(next);
    go(shopHref(q));
  }

  function choose(i: number) {
    const row = rows[i];
    if (!row) return;
    if (row.kind === 'all') {
      searchTyped(typed, 'header');
      return;
    }
    if (row.kind === 'recent') {
      searchTyped(row.label, 'header_recent');
      return;
    }
    if (row.kind === 'popular') {
      searchTyped(row.label, 'header');
      return;
    }
    if (row.kind === 'tile') {
      track('click', { id: 'header_search_category', path: window.location.pathname });
      go(row.href);
      return;
    }
    if (row.kind === 'ask') {
      track('search_nav_selected', {
        dest: 'ask_assistant',
        position: 1,
        from: 'query',
        query_length: Math.min(Array.from(typed).length, 80),
      });
      onClose();
      window.dispatchEvent(new CustomEvent(ASSISTANT_ASK_EVENT, { detail: typed }));
      return;
    }
    if (row.kind === 'page' && row.dest) {
      track('search_nav_selected', {
        dest: row.dest,
        position: Math.min(row.position, 20),
        from: row.shortcut ? 'shortcut' : 'query',
        query_length: Math.min(Array.from(typed).length, 80),
        ...(row.sub ? { sub: row.sub } : {}),
      });
      // Roadside keeps its own click id from spec 22 (one series for the promotion).
      if (row.dest === 'roadside')
        track('click', { id: 'header_search_roadside', path: window.location.pathname });
    } else if (
      row.kind === 'brand' ||
      row.kind === 'range' ||
      row.kind === 'category' ||
      row.kind === 'product'
    ) {
      track('search_suggestion_selected', {
        kind: row.kind,
        position: Math.min(Math.max(row.position, 1), 8),
      });
      if (row.kind === 'product' && row.sizeSku)
        track('search_size_match_clicked', {
          slug: row.key.slice('product:'.length),
          sku: row.sizeSku,
          source: 'suggest',
        });
    }
    go(row.href);
  }

  function onInputKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return; // Hindi / transliteration input: Enter commits the word, not a search
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (rows.length === 0) return;
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a < 0 ? (step === 1 ? 0 : rows.length - 1) : (a + step + rows.length) % rows.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0) choose(active);
      else if (typed) searchTyped(typed, 'header');
    }
  }

  function onDialogKey(e: KeyboardEvent<HTMLDialogElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  }

  const headerClass = 'flex items-center px-3 pt-3.5 pb-1.5 text-[13px] font-bold text-muted';

  function optionProps(row: Row) {
    const i = indexOf.get(row.key) ?? -1;
    return {
      on: i === active,
      props: {
        id: optionId(i),
        role: 'option' as const,
        'aria-selected': i === active,
        'data-row-kind': row.kind,
        onMouseDown: (e: ReactMouseEvent) => {
          e.preventDefault(); // keep focus in the field
        },
        onClick: () => {
          choose(i);
        },
        onMouseMove: () => {
          if (i === active) return;
          mouseMoved.current = true;
          setActive(i);
        },
      },
    };
  }

  function label(row: Row) {
    return row.kind === 'all' || row.kind === 'recent' ? (
      row.label
    ) : (
      <Highlight text={row.label} words={words} />
    );
  }

  function thumb(photo: NonNullable<Row['photo']>, cls: string, px: number) {
    return (
      <span className={`relative block shrink-0 overflow-hidden bg-white ring-1 ring-line ${cls}`}>
        <img
          src={productPhotoLoader({ src: productPhotoSrc(photo), width: px })}
          alt=""
          width={px}
          height={px}
          loading="lazy"
          decoding="async"
          className="size-full object-contain"
          {...{ [IMG_FALLBACK_ATTR]: '' }}
        />
        <ItemPlaceholder kind="part" size="thumb" fallback />
      </span>
    );
  }

  function renderRow(row: Row) {
    const { on, props } = optionProps(row);
    const Icon = row.icon ?? ROW_ICON[row.kind];
    const accent = row.kind === 'page' || row.kind === 'ask';
    return (
      <li
        key={row.key}
        {...props}
        className={`relative flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 text-ink transition-colors duration-150 ${
          on
            ? 'bg-pill before:absolute before:inset-y-3 before:left-0 before:w-[3px] before:rounded-full before:bg-accent'
            : ''
        }`}
      >
        {row.kind === 'product' ? (
          row.photo ? (
            thumb(row.photo, 'size-10 rounded-inset', 96)
          ) : (
            <span className="block size-10 shrink-0">
              <ItemPlaceholder kind="part" size="thumb" />
            </span>
          )
        ) : (
          <span
            className={`grid size-10 shrink-0 place-items-center rounded-xl ${
              accent ? 'bg-accent-soft text-accent-soft-text' : 'bg-pill text-ink'
            }`}
          >
            <Icon aria-hidden="true" className="size-5" strokeWidth={1.9} />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold">{label(row)}</span>
          {row.subtitle ? (
            <span className="mt-0.5 block truncate text-[13px] text-muted">{row.subtitle}</span>
          ) : null}
        </span>
        {row.price ? (
          <span className="shrink-0 font-heading text-sm font-extrabold text-ink">{row.price}</span>
        ) : null}
        <CornerDownLeft
          aria-hidden="true"
          className={`hidden size-4 shrink-0 text-muted transition-opacity duration-150 nav:block ${on ? 'opacity-100' : 'opacity-0'}`}
        />
      </li>
    );
  }

  /** "Shop by category": chips from 1024 px, round-cornered tiles on phones. */
  function renderCat(row: Row) {
    const { on, props } = optionProps(row);
    const Icon = row.icon ?? Package;
    return (
      <li
        key={row.key}
        {...props}
        className={`flex min-h-11 cursor-pointer flex-col items-center gap-2 rounded-[18px] bg-pill px-2.5 py-3.5 text-center text-[13px] font-bold text-ink nav:flex-row nav:rounded-pill nav:px-3.5 nav:py-0 nav:text-sm nav:font-semibold ${
          on ? 'ring-2 ring-accent' : ''
        }`}
      >
        <span className="grid size-11 place-items-center rounded-inset bg-surface text-accent nav:size-auto nav:bg-transparent nav:text-muted">
          <Icon aria-hidden="true" className="size-[22px] nav:size-4" strokeWidth={1.9} />
        </span>
        {row.label}
      </li>
    );
  }

  function renderGroup(g: Group) {
    const headId = `${listId}-${g.id}`;
    const render = g.layout === 'cats' ? renderCat : renderRow;
    if (g.label === null)
      return (
        <ul key={g.id} role="presentation" className="pt-1">
          {g.rows.map(render)}
        </ul>
      );
    return (
      <ul
        key={g.id}
        role="group"
        aria-labelledby={headId}
        className={
          g.layout === 'cats' ? 'grid grid-cols-3 gap-3 px-1 nav:flex nav:flex-wrap nav:gap-2' : undefined
        }
      >
        <li
          id={headId}
          role="presentation"
          className={`${headerClass} col-span-full w-full ${g.id === 'recent' ? 'min-h-11 pr-24' : ''}`}
        >
          {g.label}
        </li>
        {g.rows.map(render)}
      </ul>
    );
  }

  // The live preview (from 1024 px) shows what Enter would open: the highlighted row, else the first.
  const previewRow = rows[active] ?? rows[0];
  function preview(row: Row | undefined): ReactNode {
    if (!row) return null;
    const cta = (text: string) => (
      <button
        type="button"
        tabIndex={-1}
        onMouseDown={(e) => {
          e.preventDefault();
        }}
        onClick={() => {
          choose(indexOf.get(row.key) ?? -1);
        }}
        className="press mt-auto inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-button bg-accent-button text-[15px] font-bold text-white hover:bg-accent-button-hover"
      >
        {text}
        <ArrowRight aria-hidden="true" className="size-4" />
      </button>
    );
    const big = (Icon: LucideIcon) => (
      <span className="grid size-[72px] place-items-center rounded-hero bg-accent-soft text-accent-soft-text">
        <Icon aria-hidden="true" className="size-[34px]" strokeWidth={1.8} />
      </span>
    );
    if (row.kind === 'product')
      return (
        <>
          {row.photo ? (
            thumb(row.photo, 'aspect-square w-full rounded-[18px]', 320)
          ) : (
            <span className="block aspect-square w-full overflow-hidden rounded-[18px]">
              <ItemPlaceholder kind="part" size="card" className="h-full" />
            </span>
          )}
          <span>
            <span className="block font-heading text-lg leading-snug font-extrabold text-ink">
              {row.label}
            </span>
            {row.subtitle ? <span className="mt-1 block text-sm text-muted">{row.subtitle}</span> : null}
          </span>
          {row.price ? (
            <span className="font-heading text-[22px] font-extrabold text-ink">{row.price}</span>
          ) : null}
          {cta(copy.previewProduct)}
        </>
      );
    if (row.kind === 'all' || row.kind === 'recent')
      return (
        <>
          {big(Search)}
          <span className="block font-heading text-lg font-extrabold text-ink">
            {copy.searchFor.replace('{query}', row.kind === 'all' ? typed : row.label)}
          </span>
          <span className="block text-sm leading-relaxed text-muted">{copy.previewSearchBody}</span>
          {cta(copy.previewSearch)}
        </>
      );
    if (row.kind === 'ask')
      return (
        <>
          {big(MessageCircleQuestion)}
          <span className="block font-heading text-lg font-extrabold text-ink">{copy.previewAskTitle}</span>
          <span className="block text-sm leading-relaxed text-muted">
            {copy.previewAskBody.replace('{query}', typed)}
          </span>
          {cta(copy.previewAsk)}
        </>
      );
    return (
      <>
        {big(row.icon ?? ROW_ICON[row.kind])}
        <span className="block font-heading text-lg font-extrabold text-ink">{row.label}</span>
        {row.subtitle ? (
          <span className="block text-sm leading-relaxed text-muted">{row.subtitle}</span>
        ) : null}
        {cta(copy.previewOpen)}
      </>
    );
  }

  const panel = (
    <div
      id={INLINE_PANEL_ID}
      className="search-pop flex h-full w-full flex-col overflow-hidden bg-surface nav:mt-[min(6rem,8dvh)] nav:h-auto nav:max-h-[calc(100dvh-min(12rem,16dvh))] nav:w-[min(880px,calc(100%-32px))] nav:rounded-3xl nav:shadow-dialog"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 pt-[calc(env(safe-area-inset-top)+10px)] pb-3 nav:h-[76px] nav:gap-4 nav:px-6 nav:pt-0 nav:pb-0">
        <button
          type="button"
          aria-label={copy.close}
          data-track="header_search_close"
          onClick={onClose}
          className="press grid size-12 shrink-0 place-items-center rounded-xl text-ink hover:bg-pill nav:hidden"
        >
          <ArrowLeft aria-hidden="true" className="size-6" />
        </button>
        <div
          data-focus-host
          className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-2xl border border-transparent bg-pill px-3.5 focus-within:border-focus-field nav:h-auto nav:gap-4 nav:rounded-none nav:border-0 nav:bg-transparent nav:px-0 nav:shadow-[inset_0_-2px_0_transparent] nav:focus-within:shadow-[inset_0_-2px_0_var(--color-focus-field)]"
        >
          <Search
            aria-hidden="true"
            className="size-5 shrink-0 text-ink nav:size-[26px] nav:text-accent"
            strokeWidth={2.2}
          />
          <input
            ref={input}
            type="search"
            role="combobox"
            aria-expanded={rows.length > 0}
            aria-controls={rows.length > 0 ? listId : undefined}
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            aria-label={copy.title}
            autoComplete="off"
            enterKeyHint="search"
            maxLength={80}
            placeholder={copy.placeholder}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(-1);
            }}
            onKeyDown={onInputKey}
            className="h-12 min-w-0 flex-1 appearance-none rounded-lg border-0 bg-transparent px-1 font-heading text-[17px] font-semibold text-ink placeholder:font-medium placeholder:text-muted nav:h-11 nav:text-2xl nav:tracking-[-0.01em] [&::-webkit-search-cancel-button]:hidden"
          />
        </div>
        <kbd
          aria-hidden="true"
          lang="en"
          className="hidden rounded-lg bg-pill px-2 py-1 font-sans text-[11px] font-bold text-muted nav:inline"
        >
          {copy.esc}
        </kbd>
        <button
          type="button"
          aria-label={copy.close}
          data-track="header_search_close"
          onClick={onClose}
          className="press hidden size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-pill hover:text-ink nav:grid"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>

      <p role="status" className="sr-only">
        {fresh ? copy.count.replace('{count}', String(items.length + pageMatches.length)) : ''}
      </p>

      {/* 520 px on tall screens; on a short window (a laptop at 100 % with Windows scaling, founder 2026-12-10: "this is
          getting cutoff") the lists shrink and scroll inside the palette instead of the palette being clipped. */}
      <div className="flex min-h-0 flex-1 nav:h-[520px] nav:flex-initial">
        <div
          // A list that scrolls inside the palette on a short window must be reachable from the keyboard (axe
          // scrollable-region-focusable): a named group with one tab stop; arrows still move the active option.
          role="group"
          aria-label={copy.title}
          tabIndex={0}
          className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-[max(1rem,env(safe-area-inset-bottom))] nav:px-3 nav:pb-3.5"
        >
          {!long && recent.length > 0 ? (
            <button
              type="button"
              aria-label={copy.clearRecentLabel}
              data-track="header_search_recent_clear"
              onClick={() => {
                setRecent([]);
                writeRecent([]);
                setActive(-1);
                input.current?.focus();
              }}
              className="press absolute top-1.5 right-3 z-10 inline-flex min-h-11 items-center rounded-xl px-3 text-[13px] font-bold text-accent-soft-text hover:bg-pill"
            >
              {copy.clearRecent}
            </button>
          ) : null}
          {empty ? (
            <div className="px-3 pt-6 pb-2">
              <p className="font-heading text-xl font-extrabold text-ink">
                {copy.noResults.replace('{query}', typed)}
              </p>
              <p className="mt-1.5 text-sm text-muted">{copy.hint}</p>
            </div>
          ) : null}
          {rows.length > 0 ? (
            <div
              id={listId}
              role="listbox"
              aria-label={copy.suggestions}
              aria-busy={long && !fresh}
              className="pt-1"
            >
              {shown.map(renderGroup)}
            </div>
          ) : null}
          {empty ? (
            <Link
              prefetch={false}
              data-prefetch="intent"
              href={`${prefix}/shop`}
              data-track="header_search_no_results_browse"
              onClick={onClose}
              className="press mx-3 mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-xl font-bold text-accent-soft-text underline-offset-4 hover:underline"
            >
              {copy.noResultsAction}
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          ) : null}
        </div>
        <aside
          aria-hidden="true"
          className="hidden w-[320px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-line bg-surface-alt p-6 nav:flex"
        >
          <div key={previewRow?.key ?? 'none'} className="search-fade flex flex-1 flex-col gap-4">
            {preview(previewRow)}
          </div>
        </aside>
      </div>

      <div
        aria-hidden="true"
        className="hidden h-12 shrink-0 items-center gap-5 border-t border-line px-6 text-[13px] text-muted nav:flex"
      >
        <span className="inline-flex items-center gap-1.5">
          <kbd lang="en" className="rounded-input bg-pill px-1.5 py-0.5 font-sans font-bold text-ink">
            ↑↓
          </kbd>
          {copy.hintMove}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded-input bg-pill px-1.5 py-0.5 font-sans font-bold text-ink">
            {copy.enterKey}
          </kbd>
          {copy.hintOpen}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd lang="en" className="rounded-input bg-pill px-1.5 py-0.5 font-sans font-bold text-ink">
            {copy.esc}
          </kbd>
          {copy.hintClose}
        </span>
      </div>
    </div>
  );

  return createPortal(
    <dialog
      ref={dialog}
      aria-label={copy.title}
      onKeyDown={onDialogKey}
      onCancel={(e) => {
        // Back on Android, or another close request: close the React way, so focus returns to the opener.
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-navy/50 backdrop:backdrop-blur-[6px] open:flex open:flex-col nav:open:items-center"
    >
      {panel}
    </dialog>,
    document.body,
  );
}
