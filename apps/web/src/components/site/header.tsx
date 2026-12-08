import { Package, Search, ShoppingCart, Star, UserRound, Wrench } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { CATEGORY_KEYS, CATEGORY_SLUGS } from '@/demo/categories';
import { LocalLink } from '../ui/local-link';
import { AccountMenu, type AccountMenuCopy } from '../auth/account-menu';
import { Bell } from '../notices/bell';
import type { BellCopy } from '../notices/bell-copy';
import { CartPill } from '../commerce/cart-pill';
import { MechanicChip, type MechanicChipCopy } from './mechanic-chip';
import { NavLinks, type NavItem } from './nav-links';
import type { SearchData } from './search-data';
import { SearchTrigger } from './search-trigger';
import { SiteText } from './site-overrides';
import { StaffPhoneHidden } from './footer-gate';
import { EMPTY_SEARCH_NAV, type SearchNavOverrides } from '@mechdost/shared/site-nav-overrides';
import { AUTH_MODE } from '@/lib/auth/mode';
import { DATA_MODE, QUOTES_AVAILABLE } from '@/lib/data-mode';
import { localePath } from '@/lib/locale-path';
import { ACCOUNT_SECTIONS, ADMIN_SECTIONS } from '@/lib/sections';
import { isSiteDestinationId } from '@mechdost/shared/site-nav';
import { availableNavDestinations } from '@/lib/site-nav-available';

/** "Go to" shortcuts in the empty search palette, in this order, where the build offers them (founder 2026-12-02). */
const SEARCH_SHORTCUTS = [
  'mechanic_network',
  'my_garage',
  'roadside',
  'workshops',
  'track_order',
  'offers',
  'bulk_quote',
  'help',
] as const;
type ShortcutId = (typeof SEARCH_SHORTCUTS)[number];
const SHORTCUT_SUBTITLE: ReadonlySet<string> = new Set<string>(SEARCH_SHORTCUTS);
const isShortcut = (id: string): id is ShortcutId => SHORTCUT_SUBTITLE.has(id);
/** The search palette's "Shop by category" row (design A, founder 2026-12-03). */
const SEARCH_CATEGORIES = [
  'batteries',
  'tyres',
  'lubricants',
  'filters',
  'spareParts',
  'accessories',
] as const;

/** Brand SVGs (traced from the supplied logo, Q172): navy + orange for light, white + orange for dark. */
export const BRAND_LOGO = {
  light: '/brand/mechdost-logo.svg',
  dark: '/brand/mechdost-logo-dark.svg',
} as const;
/** The logo's intrinsic ratio (viewBox 1087.2 x 196.7); width and height reserve the space, so CLS stays 0. */
export const BRAND_LOGO_SIZE = { width: 160, height: 29 } as const;
/** The square mark (viewBox 223.4 x 196.7) for tight headers (the Ustaad header under 480 px). */
export const BRAND_MARK = {
  light: '/brand/mechdost-mark.svg',
  dark: '/brand/mechdost-mark-dark.svg',
} as const;
export const BRAND_MARK_SIZE = { width: 27, height: 24 } as const;

/**
 * Brand logo (light and dark artwork swapped by CSS, no JS). The hidden image is `display:none`, so the browser never
 * fetches it. `header` is 26 px tall on phones and 30 px from 640 px (v4, decision 2026-11-23); `footer` is 26 px.
 * `max-w-full` + a shrinkable link: when the buttons next to it need the room, the logo gives way instead of the page
 * scrolling sideways (audit 2026-11-16). From 1024 px the header logo keeps its full size (founder 2026-12-03: "we don't
 * need the logo to be so small"); the nav gives way instead (its icons hide between 1440 and 1599 px, where labels show). Plain <img>: a vector logo gains nothing from next/image (unoptimized) and
 * next/image would add ~6 KB of client JS to every page without another image (budget incident 2026-11-16).
 */
export function BrandMark({ variant = 'header' }: { variant?: 'header' | 'footer' }) {
  const t = useTranslations('common');
  const size = variant === 'header' ? 'h-[26px] sm:h-[30px]' : 'h-[26px]';
  return (
    <LocalLink
      href="/"
      className={`group inline-flex min-h-11 min-w-0 shrink items-center ${variant === 'header' ? 'nav:shrink-0' : ''}`}
      data-track="brand_home"
    >
      <img
        src={BRAND_LOGO.light}
        alt={t('brand')}
        {...BRAND_LOGO_SIZE}
        decoding="async"
        loading="lazy"
        className={`brand-logo-light ${size} w-auto max-w-full`}
      />
      <img
        src={BRAND_LOGO.dark}
        alt={t('brand')}
        {...BRAND_LOGO_SIZE}
        decoding="async"
        loading="lazy"
        className={`brand-logo-dark ${size} w-auto max-w-full`}
      />
    </LocalLink>
  );
}

export function AnnouncementBar({ region }: { region: string }) {
  const t = useTranslations('announcement');
  const locale = useLocale();
  return (
    // A labelled landmark, so every piece of page content sits in one (axe `region`). Hidden on phones on staff and
    // partner pages (founder 2026-11-30: less chrome before the console).
    <StaffPhoneHidden>
      <aside
        aria-label={t('label')}
        data-site-chrome
        className="bg-navy px-[5%] py-2.5 text-center text-white"
      >
        <p className="eyebrow flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] tracking-[1px] tab:text-[10px] tab:tracking-[1.8px]">
          <span className="font-extrabold">{t('brand')}</span>
          <span className="inline-flex items-center gap-2">
            <Package aria-hidden="true" className="size-4 tracking-normal" />
            <SiteText k="announcement.orders" locale={locale} fallback={t('orders')} />
          </span>
          <span className="inline-flex items-center gap-2">
            <Wrench aria-hidden="true" className="size-4 tracking-normal" />
            <SiteText k="announcement.workshops" locale={locale} fallback={t('workshops', { region })} />
          </span>
        </p>
      </aside>
    </StaffPhoneHidden>
  );
}

/** Search palette strings and links (the lazy chunk gets them as props: no i18n runtime in the browser). */
function useSearchData(locale: string, roadside: boolean, overrides: SearchNavOverrides): SearchData {
  const c = useTranslations('chrome');
  const s = useTranslations('siteSearch');
  const cat = useTranslations('categories');
  // Site navigation (founder 2026-12-02): the destinations this build and city offer, titled here (locale files);
  // the registry's keywords and the matcher load with the palette.
  const pages = availableNavDestinations({
    api: DATA_MODE === 'api',
    quotes: QUOTES_AVAILABLE,
    roadside,
    realAuth: AUTH_MODE === 'firebase',
    accountSections: ACCOUNT_SECTIONS,
  }).flatMap((d) => {
    if (!isSiteDestinationId(d.id)) return [];
    return [
      {
        id: d.id,
        title: s(`dest_${d.id}`),
        ...(isShortcut(d.id) ? { subtitle: s(`sub_${d.id}`) } : {}),
      },
    ];
  });
  // Admin console sections, titled as in the admin nav; the palette shows each only to staff whose permissions open
  // it (`SECTION_ACCESS`, the shared table the admin nav uses).
  const portal = useTranslations('portal');
  const adminPages = ADMIN_SECTIONS.filter((section) => section !== 'overview').map((section) => ({
    id: `admin_${section}`,
    title: portal(`nav_${section}`),
    section,
  }));
  const offered = new Set<string>(pages.map((p) => p.id));
  return {
    locale,
    prefix: locale === 'hi' ? '/hi' : '',
    api: DATA_MODE === 'api',
    copy: {
      title: c('searchTitle'),
      placeholder: c('searchPlaceholder'),
      close: c('searchClose'),
      popular: c('searchPopular'),
      categories: c('searchCategories'),
      suggestions: c('searchSuggestions'),
      count: c('searchCount', { count: '{count}' }),
      searchFor: s('searchFor', { query: '{query}' }),
      sizeAvailable: c('searchSizeAvailable', { size: '{size}' }),
      esc: c('searchEsc'),
      hint: c('searchHint'),
      section: {
        pages: s('sectionPages'),
        categories: s('sectionCategories'),
        brands: s('sectionBrands'),
        products: s('sectionProducts'),
        recent: s('sectionRecent'),
        shortcuts: s('sectionShortcuts'),
      },
      clearRecent: s('clearRecent'),
      clearRecentLabel: s('clearRecentLabel'),
      noResults: s('noResults', { query: '{query}' }),
      noResultsAction: s('noResultsAction'),
      hintMove: s('hintMove'),
      hintOpen: s('hintOpen'),
      hintClose: s('hintClose'),
      enterKey: s('enterKey'),
      askAssistant: s('askAssistant', { query: '{query}' }),
      shopByCategory: s('shopByCategory'),
      previewProduct: s('previewProduct'),
      previewOpen: s('previewOpen'),
      previewSearch: s('previewSearch'),
      previewSearchBody: s('previewSearchBody'),
      previewAskTitle: s('previewAskTitle'),
      previewAsk: s('previewAsk'),
      previewAskBody: s('previewAskBody', { query: '{query}' }),
      priceFrom: s('priceFrom', { price: '{price}' }),
      signInToOpen: s('signInToOpen'),
    },
    pages: [...pages, ...adminPages],
    overrides,
    askAssistant: true,
    shortcuts: SEARCH_SHORTCUTS.filter((id) => offered.has(id)).slice(0, 6),
    popular: [c('popular1'), c('popular2'), c('popular3'), c('popular4'), c('popular5')],
    categories: SEARCH_CATEGORIES.map((key) => ({
      key,
      label: cat(key),
      href: localePath(`/shop?category=${CATEGORY_SLUGS[key]}`, locale),
    })),
    categoryLabels: Object.fromEntries(CATEGORY_KEYS.map((key) => [key, cat(key)])),
  };
}

/**
 * Floating glass header (v4, user-approved design 2026-11-23, `docs/design-system.md` "Site chrome"): the logo, a
 * segmented nav (≥1024px) with a white chip and a small orange "tread" under the current page, the search pill, the
 * bell, the account avatar (menu) and the navy cart button. Under 1024px it is a compact bar (logo, search icon, bell,
 * cart, avatar); the search icon opens the palette as a full-screen sheet (founder 2026-12-02), and the bottom dock
 * carries the tabs. The bar shrinks a little while the page
 * scrolls (CSS scroll-driven animation, none under reduced motion). The outer box keeps a fixed height, so the page
 * never reflows when the bar shrinks.
 */
export function Header({
  navItems,
  roadside = false,
  searchNav = EMPTY_SEARCH_NAV,
}: {
  navItems: readonly NavItem[];
  /** Roadside help is on in this city: the search palette may suggest it (spec 22). */
  roadside?: boolean;
  /** The admin's changes to the search palette's pages (founder 2026-12-02); empty = the built-in list. */
  searchNav?: SearchNavOverrides;
}) {
  const t = useTranslations('nav');
  const auth = useTranslations('auth');
  const bell = useTranslations('bell');
  const c = useTranslations('chrome');
  const lang = useTranslations('language');
  const theme = useTranslations('theme');
  const card = useTranslations('ustaad.card');
  const locale = useLocale();
  const levelNames = Object.fromEntries(
    (['apprentice', 'ustaad_pending', 'naya', 'pakka', 'bada', 'master'] as const).map((l) => [
      l,
      card(`level_${l}`),
    ]),
  );
  const chipCopy: MechanicChipCopy = {
    full: c('mxChip', { level: '{level}', hunar: '{hunar}' }),
    label: c('mxChipLabel', { level: '{level}', hunar: '{hunar}' }),
    join: c('mxChipJoin'),
    joinShort: c('mxChipJoinShort'),
    levels: levelNames,
  };
  const prefix = locale === 'hi' ? '/hi' : '';
  // The bell's strings travel as props (no i18n runtime in the browser); `{count}` is filled in there.
  const bellCopy: BellCopy = {
    label: bell('label'),
    labelUnread: bell('labelUnread', { count: '{count}' }),
    liveOne: bell('liveOne'),
    liveOther: bell('liveOther', { count: '{count}' }),
    more: bell('more'),
    seeAll: bell('seeAll'),
    markAllRead: bell('markAllRead'),
    loading: bell('loading'),
    loadError: bell('loadError'),
    retry: bell('retry'),
    unread: bell('unread'),
    done: bell('done'),
    emptyTitle: bell('emptyTitle'),
    emptyBody: bell('emptyBody'),
    emptyActionShop: bell('emptyActionShop'),
    emptyActionPortal: bell('emptyActionPortal'),
    close: bell('close'),
    priorityUrgent: bell('priorityUrgent'),
    priorityAction: bell('priorityAction'),
    priorityInfo: bell('priorityInfo'),
    prioritySuccess: bell('prioritySuccess'),
    removeNamed: bell('removeNamed', { title: '{title}' }),
    clearRead: bell('clearRead'),
    clearedToast: bell('clearedToast', { count: '{count}' }),
    removedToast: bell('removedToast'),
    undo: bell('undo'),
    undoFailed: bell('undoFailed'),
    removeFailed: bell('removeFailed'),
    dismissToast: bell('dismissToast'),
  };
  const accountCopy: AccountMenuCopy = {
    signIn: auth('signIn'),
    account: c('accountMenu'),
    profile: c('menuProfile'),
    orders: c('menuOrders'),
    refunds: c('menuRefunds'),
    garage: c('menuGarage'),
    saved: c('menuSaved'),
    portal: c('menuPortal'),
    myAccount: c('menuMyAccount'),
    staffExpired: c('menuStaffExpired'),
    mechanics: c('menuMechanics'),
    mxMyCard: c('menuMyCard'),
    mxJobs: c('menuJobs'),
    mxLevel: c('mxChip', { level: '{level}', hunar: '{hunar}' }),
    mxLevels: levelNames,
    dark: theme('toggle'),
    language: lang('switch'),
    signOut: auth('signOut'),
    signedOut: auth('signedOutStatus'),
  };
  const searchIcon = <Search aria-hidden="true" size={18} strokeWidth={1.9} />;
  return (
    <>
      <header
        data-site-chrome
        className="sticky top-0 z-30 h-[66px] px-2.5 pt-2.5 tab:px-5 nav:h-[78px] nav:pt-3.5"
      >
        <div className="header-bar relative mx-auto flex h-14 max-w-[1320px] items-center gap-2 rounded-[18px] bg-surface/80 pr-1.5 pl-3 shadow-float backdrop-blur-[14px] backdrop-saturate-150 nav:h-16 nav:gap-4 nav:rounded-[18px] nav:pr-2.5 nav:pl-4">
          <BrandMark />
          <NavLinks label={t('label')} items={navItems} />
          <div className="ml-auto flex items-center gap-1 nav:ml-0">
            <SearchTrigger
              variant="bar"
              data={useSearchData(locale, roadside, searchNav)}
              label={c('searchOpenLabel')}
              text={c('searchTrigger')}
              hint="/"
              icon={searchIcon}
            />
            <SearchTrigger
              variant="phone"
              label={c('searchOpenLabel')}
              text={c('searchPhone')}
              icon={searchIcon}
            />
            <Bell copy={bellCopy} locale={locale} />
            {/* Mechanic mode (founder 2026-12-08, PROPOSED): the level chip; its slot exists only for a mechanic. */}
            <div className="mx-only order-2 hidden min-w-[68px] min-[360px]:flex nav:order-none nav:min-w-[150px]">
              <MechanicChip
                locale={locale}
                copy={chipCopy}
                star={<Star aria-hidden="true" size={16} strokeWidth={2.2} />}
              />
            </div>
            <div className="order-2 empty:hidden nav:order-none">
              <AccountMenu
                prefix={prefix}
                copy={accountCopy}
                signInIcon={<UserRound aria-hidden="true" size={18} strokeWidth={1.9} />}
              />
            </div>
            <div className="order-1 empty:hidden nav:order-none">
              <CartPill
                href={localePath('/cart', locale)}
                label={t('cart')}
                icon={<ShoppingCart aria-hidden="true" size={18} strokeWidth={1.9} />}
                countText={{ zero: t('cartCountZero'), one: t('cartCountOne'), other: t('cartCountOther') }}
              />
            </div>
          </div>
        </div>
      </header>
    </>
  );
}
