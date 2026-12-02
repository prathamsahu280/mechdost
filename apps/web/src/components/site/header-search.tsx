'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BadgeCheck,
  Bell,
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
  Store,
  Tag,
  Truck,
  UserRound,
  Users,
  Wallet,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { productPhotoPath, variantForWidth } from '@mechdost/shared/product-photos';
import { scrubFreeText } from '@mechdost/shared/privacy';
import { SUGGEST_MAX, SUGGEST_QUERY_MIN, type SuggestItemDto } from '@mechdost/shared/search-api';
import {
  SITE_DESTINATIONS,
  canSeeDestination,
  matchDestinations,
  normalizeNavText,
  type NavCandidate,
  type NavIcon,
  ADMIN_SECTION_PHRASES,
  NAV_STRONG,
  adminSectionOf,
} from '@mechdost/shared/site-nav';
import { applySearchNavOverrides } from '@mechdost/shared/site-nav-overrides';
import type { CategoryKey } from '@/demo/categories';
import { useSession } from '@/demo/session-state';
import { SECTION_PERMISSIONS, permissionsOf } from '@/lib/admin-nav-permissions';
import { track } from '@/lib/analytics';
import { suggestSearch } from '@/lib/catalogue-public-api';
import { photoSrc } from '@/lib/photo-src';
import { isPortalPath } from '@/lib/portal-path';
import { IMG_FALLBACK_ATTR } from '@/lib/picture-frame';
import { ItemPlaceholder } from '../ui/item-placeholder';
import { INLINE_PANEL_ID, type SearchPanelProps } from './search-data';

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
const BY_ID = new Map(SITE_DESTINATIONS.map((d) => [d.id, d]));

type RowKind = 'all' | 'page' | 'recent' | 'ask' | SuggestItemDto['kind'];
interface Row {
  key: string;
  kind: RowKind;
  label: string;
  subtitle: string | null;
  href: string;
  icon?: LucideIcon;
  /** Destination code (pages), for `search_nav_selected`. */
  dest?: string;
  /** Position inside its group (1-based), for the analytics. */
  position: number;
  photo?: SuggestItemDto['photo'];
  /** The SKU of the size the words named (a product found by its size). */
  sizeSku?: string | null;
  /** Shortcut row (before typing) rather than a match. */
  shortcut?: boolean;
}
interface Group {
  id: string;
  label: string | null;
  rows: Row[];
}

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
      <mark key={i} className="rounded-[3px] bg-accent-soft px-px text-accent-soft-text">
        {p}
      </mark>
    ) : (
      p
    ),
  );
}

export default function HeaderSearch({ data, onClose: close }: SearchPanelProps) {
  const { copy, prefix, api, locale } = data;
  const router = useRouter();
  const session = useSession();
  // The assistant is not offered in the partner and admin portals (assistant-launcher.tsx).
  const askable = data.askAssistant && !isPortalPath(usePathname());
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
  const [permissions, setPermissions] = useState<string[] | null>(null);
  useEffect(() => {
    if (role !== 'admin' || !api) return undefined;
    let live = true;
    void import('@/lib/admin-api').then(async ({ adminApi }) => {
      const res = await adminApi(locale, '/me', {
        safeParse: (v: unknown) => ({ success: true as const, data: permissionsOf(v) }),
      });
      if (live && res.ok) setPermissions(res.data);
    });
    return () => {
      live = false;
    };
  }, [role, api, locale]);

  const destinations = useMemo(() => {
    const base: NavCandidate[] = data.pages.flatMap((p) => {
      if (p.section) {
        // An admin section: shown only when one of the person's permissions opens it (never while unknown).
        const need = SECTION_PERMISSIONS[p.section];
        const allowed = need === null || (permissions !== null && need.some((x) => permissions.includes(x)));
        if (!allowed || (permissions === null && api)) return [];
        return [
          {
            id: p.id,
            href: `/admin/${p.section}`,
            title: p.title,
            keywords: ADMIN_SECTION_PHRASES[p.section] ?? [p.section.replace(/_/gu, ' ')],
          },
        ];
      }
      const d = BY_ID.get(p.id);
      return d ? [{ id: d.id, href: d.href, title: p.title, keywords: d.keywords }] : [];
    });
    const subtitle = new Map(data.pages.map((p) => [p.id, p.subtitle ?? null]));
    // Who may open what is read from the path (guests: public pages and sign in; signed in: account pages;
    // partners: their own portal; staff: admin sections allowed above). The API stays the boundary.
    return applySearchNavOverrides(base, data.overrides, locale)
      .filter((c) => canSeeDestination(c.href, role))
      .map((c) => ({
        ...c,
        subtitle: subtitle.get(c.id) ?? null,
        icon: ICONS[BY_ID.get(c.id)?.icon ?? (adminSectionOf(c.href) ? 'layout-dashboard' : 'link')],
      }));
  }, [data.pages, data.overrides, locale, role, permissions, api]);
  const byId = useMemo(() => new Map(destinations.map((d) => [d.id, d])), [destinations]);

  const shopHref = (q: string) => `${prefix}/shop?q=${encodeURIComponent(q)}`;
  const hrefFor = (item: SuggestItemDto) =>
    item.kind === 'product'
      ? `${prefix}/shop/${item.slug}${item.matchedSize ? `?size=${encodeURIComponent(item.matchedSize.sku)}` : ''}`
      : item.kind === 'category'
        ? `${prefix}/shop?category=${encodeURIComponent(item.slug)}`
        : shopHref(item.label);
  const pageHref = (href: string) => (href === '/' ? prefix || '/' : `${prefix}${href}`);

  const pageMatches = long ? matchDestinations(typed, destinations) : [];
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
      rows: pageMatches.flatMap((m, i) => {
        const d = byId.get(m.id);
        return d
          ? [
              {
                key: `page:${d.id}`,
                kind: 'page' as const,
                label: d.title,
                subtitle: d.subtitle,
                href: pageHref(d.href),
                icon: d.icon,
                dest: d.id,
                position: i + 1,
              },
            ]
          : [];
      }),
    };
    // Previous rows stay while the next answer loads, so the list does not jump on every letter.
    const suggestion = (kinds: readonly SuggestItemDto['kind'][], id: string, label: string): Group => ({
      id,
      label,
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
        })),
    });
    const strong = (pageMatches[0]?.score ?? 0) >= STRONG_PAGE;
    const catalogue = [
      suggestion(['category'], 'categories', copy.section.categories),
      suggestion(['brand', 'range'], 'brands', copy.section.brands),
      suggestion(['product'], 'products', copy.section.products),
    ];
    groups.push(...(strong ? [pages, ...catalogue] : [...catalogue, pages]));
    // Nothing matched well (no strong page, no product yet): offer the assistant with the words (founder 2026-12-02).
    if (askable && fresh && !strong && items.length === 0)
      groups.push({
        id: 'ask',
        label: null,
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
      rows: data.shortcuts.flatMap((id, i) => {
        const d = byId.get(id);
        return d
          ? [
              {
                key: `page:${d.id}`,
                kind: 'page' as const,
                label: d.title,
                subtitle: null,
                href: pageHref(d.href),
                icon: d.icon,
                dest: d.id,
                position: i + 1,
                shortcut: true,
              },
            ]
          : [];
      }),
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
      });
      // Roadside keeps its own click id from spec 22 (one series for the promotion).
      if (row.dest === 'roadside')
        track('click', { id: 'header_search_roadside', path: window.location.pathname });
    } else if (row.kind !== 'page') {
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

  const chip =
    'press m-1 inline-flex min-h-11 items-center gap-2 rounded-pill bg-pill px-3.5 text-[13px] font-semibold text-ink hover:bg-line';
  const headerClass = 'px-3 pt-3 pb-1 text-[12px] font-bold text-muted';

  function renderRow(row: Row) {
    const i = indexOf.get(row.key) ?? -1;
    const on = i === active;
    const Icon = row.icon;
    return (
      <li
        key={row.key}
        id={optionId(i)}
        role="option"
        aria-selected={on}
        data-row-kind={row.kind}
        onMouseDown={(e) => {
          e.preventDefault(); // keep focus in the field
        }}
        onClick={() => {
          choose(i);
        }}
        onMouseMove={() => {
          if (on) return;
          mouseMoved.current = true;
          setActive(i);
        }}
        className={`relative flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5 text-sm text-ink ${
          on
            ? 'bg-pill before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-accent'
            : ''
        }`}
      >
        {row.kind === 'all' ? (
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-soft-text">
            <Search aria-hidden="true" className="size-[18px]" />
          </span>
        ) : row.kind === 'product' ? (
          row.photo ? (
            <span className="relative size-9 shrink-0 overflow-hidden rounded-inset bg-white">
              <img
                src={photoSrc(productPhotoPath(row.photo.path, variantForWidth(96)))}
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
          ) : (
            <span className="block size-9 shrink-0">
              <ItemPlaceholder kind="part" size="thumb" />
            </span>
          )
        ) : (
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-pill text-muted">
            {Icon ? (
              <Icon aria-hidden="true" className="size-[18px]" strokeWidth={1.9} />
            ) : row.kind === 'category' ? (
              <Shapes aria-hidden="true" className="size-[18px]" strokeWidth={1.9} />
            ) : row.kind === 'range' ? (
              <Layers aria-hidden="true" className="size-[18px]" strokeWidth={1.9} />
            ) : (
              <BadgeCheck aria-hidden="true" className="size-[18px]" strokeWidth={1.9} />
            )}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${row.kind === 'all' ? 'font-semibold' : 'font-bold'}`}>
            {row.kind === 'all' || row.kind === 'recent' ? (
              row.label
            ) : (
              <Highlight text={row.label} words={words} />
            )}
          </span>
          {row.subtitle ? <span className="block truncate text-xs text-muted">{row.subtitle}</span> : null}
        </span>
        {on ? (
          <CornerDownLeft aria-hidden="true" className="hidden size-4 shrink-0 text-muted nav:block" />
        ) : null}
      </li>
    );
  }

  const panel = (
    <div
      id={INLINE_PANEL_ID}
      className="flex h-full w-full flex-col overflow-hidden bg-surface pt-[env(safe-area-inset-top)] nav:h-auto nav:max-h-[78vh] nav:w-[min(640px,100%)] nav:rounded-[18px] nav:pt-0 nav:shadow-dialog"
    >
      <div className="flex h-14 shrink-0 items-center gap-2 border-b-2 border-line pr-1 pl-3 focus-within:border-accent nav:h-16 nav:pr-2 nav:pl-4">
        <Search aria-hidden="true" className="size-5 shrink-0 text-muted" />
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
          className="h-12 min-w-0 flex-1 appearance-none rounded-lg border-0 bg-transparent px-1 text-base font-semibold text-ink placeholder:text-muted focus-visible:outline-none nav:h-11 [&::-webkit-search-cancel-button]:hidden"
        />
        <kbd
          aria-hidden="true"
          lang="en"
          className="hidden rounded-lg bg-pill px-1.5 py-0.5 font-sans text-[11px] font-bold text-muted nav:inline"
        >
          {copy.esc}
        </kbd>
        <button
          type="button"
          aria-label={copy.close}
          data-track="header_search_close"
          onClick={onClose}
          className="press grid size-12 shrink-0 place-items-center rounded-xl text-muted hover:bg-pill hover:text-ink nav:size-11"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>

      <p role="status" className="sr-only">
        {fresh ? copy.count.replace('{count}', String(items.length + pageMatches.length)) : ''}
      </p>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] nav:pb-2">
        <div className="relative">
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
              className="press absolute top-1 right-1 z-10 inline-flex min-h-11 items-center rounded-xl px-3 text-[13px] font-semibold text-muted hover:bg-pill hover:text-ink"
            >
              {copy.clearRecent}
            </button>
          ) : null}
          {rows.length > 0 ? (
            <div id={listId} role="listbox" aria-label={copy.suggestions} aria-busy={long && !fresh}>
              {shown.map((g) =>
                g.label === null ? (
                  <ul key={g.id} role="presentation" className="pt-2">
                    {g.rows.map(renderRow)}
                  </ul>
                ) : (
                  <ul
                    key={g.id}
                    role="group"
                    aria-labelledby={`${listId}-${g.id}`}
                    // "Go to" shortcuts sit two to a row from 1024 px, so the empty palette fits without scrolling.
                    className={g.id === 'shortcuts' ? 'nav:grid nav:grid-cols-2 nav:gap-x-1' : undefined}
                  >
                    <li
                      id={`${listId}-${g.id}`}
                      role="presentation"
                      // The Recent header is as tall as the Clear button beside it: the button never covers a row.
                      className={
                        g.id === 'recent'
                          ? `${headerClass} flex min-h-12 items-end pr-24`
                          : `${headerClass} nav:col-span-2`
                      }
                    >
                      {g.label}
                    </li>
                    {g.rows.map(renderRow)}
                  </ul>
                ),
              )}
            </div>
          ) : null}
        </div>

        {empty ? (
          <div className="px-3 py-4 text-sm text-muted">
            <p>{copy.noResults.replace('{query}', typed)}</p>
            <Link
              href={`${prefix}/shop`}
              data-track="header_search_no_results_browse"
              onClick={onClose}
              className="press mt-2 inline-flex min-h-11 items-center rounded-xl font-bold text-accent-soft-text underline-offset-4 hover:underline"
            >
              {copy.noResultsAction}
            </Link>
          </div>
        ) : null}

        {long ? null : (
          <>
            <section>
              <h2 id={`${listId}-popular`} className={headerClass}>
                {copy.popular}
              </h2>
              <ul className="flex flex-wrap px-1">
                {data.popular.map((text) => (
                  <li key={text}>
                    <Link
                      href={shopHref(text)}
                      data-track="header_search_popular"
                      onClick={() => {
                        track('search', { query: text, source: 'header' });
                        onClose();
                      }}
                      className={chip}
                    >
                      {text}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h2 id={`${listId}-categories`} className={headerClass}>
                {copy.categories}
              </h2>
              <ul className="flex flex-wrap px-1">
                {data.categories.map((c) => (
                  <li key={c.href}>
                    <Link
                      href={c.href}
                      data-track="header_search_category"
                      onClick={onClose}
                      className={chip}
                    >
                      {c.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <p className="px-3 pt-3 pb-2 text-xs text-muted">{copy.hint}</p>
          </>
        )}
      </div>

      <div
        aria-hidden="true"
        className="hidden shrink-0 items-center gap-4 border-t border-line px-4 py-2.5 text-xs text-muted nav:flex"
      >
        <span className="inline-flex items-center gap-1.5">
          <kbd lang="en" className="rounded-md bg-pill px-1.5 py-0.5 font-sans font-bold">
            ↑↓
          </kbd>
          {copy.hintMove}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded-md bg-pill px-1.5 py-0.5 font-sans font-bold">{copy.enterKey}</kbd>
          {copy.hintOpen}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd lang="en" className="rounded-md bg-pill px-1.5 py-0.5 font-sans font-bold">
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
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-navy/45 backdrop:backdrop-blur-[3px] open:flex open:items-stretch nav:open:items-start nav:open:justify-center nav:px-3 nav:pt-[10vh]"
    >
      {panel}
    </dialog>,
    document.body,
  );
}
