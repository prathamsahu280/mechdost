import type { SearchNavOverrides } from '@mechdost/shared/site-nav-overrides';
import type { AdminSection } from '@/lib/sections';

/** What the header search panel needs from the server (strings, links, mode). Types only: no code ships with it. */
export interface SearchCopy {
  title: string;
  placeholder: string;
  close: string;
  popular: string;
  categories: string;
  suggestions: string;
  /** Contains `{count}`, filled in the browser (precompiled messages cannot be formatted there). */
  count: string;
  /** Contains `{query}`: the first row, "Search for “…”" (Enter). */
  searchFor: string;
  /** Contains `{size}`: "Size 90/90-12 available", the line under a product found by one of its sizes. */
  sizeAvailable: string;
  esc: string;
  hint: string;
  /** Section headers of the results (founder 2026-12-02: "the UI … looks a bit too messy"). */
  section: Record<'pages' | 'categories' | 'brands' | 'products' | 'recent' | 'shortcuts', string>;
  clearRecent: string;
  clearRecentLabel: string;
  /** Contains `{query}`. */
  noResults: string;
  noResultsAction: string;
  /** Desktop footer key hints: "↑↓ to move", "Enter to open", "Esc to close". */
  hintMove: string;
  hintOpen: string;
  hintClose: string;
  enterKey: string;
  /** Contains `{query}`: "Ask MechDost: “…”", the last row when nothing matched well. */
  askAssistant: string;
  /** Design A (founder 2026-12-03): the category row, "from ₹x" and the live preview's lines and buttons. */
  shopByCategory: string;
  previewProduct: string;
  previewOpen: string;
  previewSearch: string;
  previewSearchBody: string;
  previewAskTitle: string;
  previewAsk: string;
  /** Contains `{query}`. */
  previewAskBody: string;
  /** Contains `{price}`. */
  priceFrom: string;
  /** The line under an account page a guest reaches through sign in. */
  signInToOpen: string;
}

/** A built-in destination this build offers, titled in the page's language (keywords and icon: the lazy registry). */
export interface SearchPage {
  id: string;
  title: string;
  /** One quiet line under the title (only Roadside help has one: what it is). */
  subtitle?: string;
  /** An admin console section (`/admin/<section>`), shown to staff whose permissions open it. */
  section?: AdminSection;
}

export interface SearchData {
  locale: string;
  /** `''` for English, `'/hi'` for Hindi. */
  prefix: string;
  /** Real data mode asks `GET /v1/search/suggest`; the demo build runs the shared parser over the demo catalogue. */
  api: boolean;
  copy: SearchCopy;
  /** Popular searches: each opens `/shop?q=…`. */
  popular: readonly string[];
  /** Category chips: each opens `/shop?category=…`. */
  categories: readonly { key: string; label: string; href: string }[];
  /**
   * Site navigation (founder 2026-12-02, spec 02): the pages and features search can open, filtered on the server by
   * what this build and city have (roadside only where it is on, L354); role-gated portals are filtered in the
   * browser by the session's role. `overrides` is the admin's document (hidden, renamed, extra words, own links).
   */
  pages: readonly SearchPage[];
  overrides: SearchNavOverrides;
  /** The assistant is on this page (not in the portals): offer "Ask MechDost" when nothing matched well. */
  askAssistant: boolean;
  /** Ids shown as "Go to" shortcuts before anything is typed (the first ones the build has). */
  shortcuts: readonly string[];
  /** Every category's name in this language, for the demo suggestions. */
  categoryLabels: Readonly<Record<string, string>>;
}

export interface SearchPanelProps {
  data: SearchData;
  onClose: () => void;
}

/** The palette's panel; the phone icon's `aria-controls` points at it. */
export const INLINE_PANEL_ID = 'header-search-panel';

/** The palette tells the phone icon whether it is open (for its `aria-expanded`). */
export const STATE_EVENT = 'mechdost:search-state';
