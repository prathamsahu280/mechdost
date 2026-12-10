'use client';

import { SessionEndedNotice } from '../auth/session-ended-notice';
import {
  BadgeCheck,
  Bell,
  ChevronRight,
  Coins,
  CreditCard,
  Heart,
  House,
  LifeBuoy,
  Lock,
  MapPin,
  MessagesSquare,
  Package,
  Trash2,
  Undo2,
  UserRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useSelectedLayoutSegment } from 'next/navigation';
import { PortalNavLink } from '@/components/portal/portal-nav-link';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { useCenterCurrent } from '@/lib/use-center-current';
import { useRevealSection } from '@/lib/reveal-section';
import {
  MAX_ACCOUNT_ITEMS,
  addAddress,
  homeFor,
  removeAddress,
  setDefaultAddress,
  updateProfile,
  useSession,
  useSessionBlocked,
  type DemoAccount,
} from '@/demo/session';
import { VehicleSummary } from './vehicles-demo';
import { IconTile } from '../ui/icon-tile';
import { AddressFields, type AddressFieldKey } from '../ui/address-fields';
import { addressPartErrors, composeAddressLine } from '@mechdost/shared/address-parts';
import type { IconTone } from '@/lib/icon-tones';
import { CoinsSection } from './coins-section';
import { useTickets } from '@/demo/support';
import { SupportSection } from './support-section';
import { useHydrated } from '@/demo/store';
import { useMoreRows, type MoreRows } from '@/lib/paged-rows';
import { loadOrderPage, useOrderRows } from '@/lib/use-order-rows';
import { OrderAgain } from './order-again';
import { loadServicePage, useServiceRows } from '@/lib/use-service-rows';
import { loadQuotePage, useQuoteRows } from '@/lib/use-quote-rows';
import { DATA_MODE, SHOW_DEMO_CONTROLS } from '@/lib/data-mode';
import { AUTH_MODE } from '@/lib/auth/mode';
import { signOutEverywhere } from '@/lib/auth/sign-out';
import { useEmailStatus } from '@/lib/auth/use-email-status';
import { EmailPill, VerifyEmailCard } from './verify-email';
import { formatDate, formatPrice } from '@/lib/format';
import { loginHref } from '@/lib/record-links';
import { ACCOUNT_SECTIONS, type AccountSection } from '@/lib/sections';
import { SaveTickLabel, useSaveTick } from '../ui/save-tick';

// Real data mode: coins from the API (spec 20), loaded only when the section opens (L103: React.lazy on customer pages).
const CoinsSectionApi = lazy(() =>
  import('./coins-section-api').then((m) => ({ default: m.CoinsSectionApi })),
);
// Refunds (spec 05, 2026-11-23): the API list in real data mode, three sample refunds in the demo; both load on open.
const RefundsSectionApi = lazy(() =>
  import('./refunds-section-api').then((m) => ({ default: m.RefundsSectionApi })),
);
const RefundsSectionDemo = lazy(() =>
  import('./refunds-section').then((m) => ({ default: m.RefundsSection })),
);

// "Your savings" (decision 2026-11-26): this month / this year vs the maker's printed MRP; API or demo figures, own chunk.
const SavingsCard = lazy(() => import('./savings-card').then((m) => ({ default: m.SavingsCard })));

// Trade account pill (audience entry design 2026-11-22), real sign-in only.
const TradeBadge = lazy(() => import('./trade-badge').then((m) => ({ default: m.TradeBadge })));

// Real sign-in: addresses, vehicles and profile live on the API (design 2026-11-15); the demo keeps the browser copy.
const AddressesApi = lazy(() => import('./account-api-sections').then((m) => ({ default: m.AddressesApi })));
const WishlistApi = lazy(() =>
  import('./wishlist-section-api').then((m) => ({ default: m.WishlistSectionApi })),
);
const ProfileApi = lazy(() => import('./customer-profile').then((m) => ({ default: m.CustomerProfileApi })));
// Consents, data download and the deletion request (design 2026-11-15 item 6), real sign-in only.
const PrivacySectionApi = lazy(() =>
  import('./privacy-section-api').then((m) => ({ default: m.PrivacySectionApi })),
);
// Bell and push (spec 10, 2026-11-15), real sign-in only: the choices, and the "get updates on this device" card.
const NoticeSettings = lazy(() =>
  import('../notices/notice-prefs').then((m) => ({ default: m.NoticeSettings })),
);
// Shop staff invite (design 2026-11-15, security review): the invitee accepts or declines; real sign-in only.
const ShopInviteCard = lazy(() => import('./shop-invites-api').then((m) => ({ default: m.ShopInviteCard })));
const PushPrompt = lazy(() => import('../notices/push-card').then((m) => ({ default: m.PushPrompt })));
// Cash on delivery on request and payment options (founder ruling 2026-11-26), loaded when the section opens.
const AccountPayments = lazy(() => import('./account-payments'));
const sectionFallback = <div className="skeleton h-72 rounded-card" aria-hidden="true" />;

/** Grid columns by tile count (literal classes so Tailwind sees them). */
const STAT_COLS: Record<number, string> = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' };

/** Each account section's icon and tone (decisions 2026-12-02 "No emoji as icons"): plain in the side menu, a tinted
 * tile on the overview tiles and empty states. */
const SECTION_ICON: Record<AccountSection, { icon: LucideIcon; tone: IconTone }> = {
  overview: { icon: House, tone: 'slate' },
  orders: { icon: Package, tone: 'blue' },
  refunds: { icon: Undo2, tone: 'amber' },
  services: { icon: Wrench, tone: 'accent' },
  quotes: { icon: MessagesSquare, tone: 'teal' },
  coins: { icon: Coins, tone: 'amber' },
  payments: { icon: CreditCard, tone: 'green' },
  support: { icon: LifeBuoy, tone: 'rose' },
  addresses: { icon: MapPin, tone: 'teal' },
  wishlist: { icon: Heart, tone: 'rose' },
  notifications: { icon: Bell, tone: 'plum' },
  privacy: { icon: Lock, tone: 'slate' },
  profile: { icon: UserRound, tone: 'blue' },
};

const card = 'rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6';
const field =
  'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted';
const primary =
  'press inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover';
const quiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill';
const row =
  'flex min-h-14 items-center gap-3 rounded-tile border border-line-card bg-surface p-4 shadow-card hover:bg-pill';

function usePrefix() {
  return useLocale() === 'hi' ? '/hi' : '';
}

/** The section named by the URL under /account (the layout's child segment); `null` is the overview. */
function useAccountSection(): AccountSection {
  const segment = useSelectedLayoutSegment();
  return ACCOUNT_SECTIONS.find((s) => s === segment) ?? 'overview';
}

/**
 * Customer account frame (spec 01), rendered once by `account/layout.tsx` so it stays mounted while people move
 * between sections: the side bar, the session check and the message bundles are not rebuilt on a click (bug
 * 2026-11-16, "the page feels refreshed"). Signed-out visitors get one centred sign-in card without the "Welcome
 * back" intro (live bug 2026-11-29);
 * partners and staff are pointed to their portal; customers get the section bar around `children` (the section page).
 */
export function AccountFrame({ intro, children }: { intro: ReactNode; children: ReactNode }) {
  const section = useAccountSection();
  useRevealSection(section);
  const t = useTranslations('account');
  const auth = useTranslations('auth');
  const hydrated = useHydrated();
  const session = useSession();
  const blocked = useSessionBlocked();
  const prefix = usePrefix();

  if (!hydrated) return <div className="skeleton h-96 rounded-card" aria-hidden="true" />;

  if (!session) {
    // One calm centred card (live bug 2026-11-29, founder: the signed-out page said "Welcome back.", showed a
    // "signed out on this device" banner and empty "On this device" lists). No intro; one action. What was done on
    // this device (a guest order, a quote) still shows under it, but only the lists that have something in them.
    // min-h-96 = the loading block above, so swapping it for this card does not pull the footer up (CLS 0.125 at
    // 390 px, speed pass 2026-11-30).
    return (
      <div className="min-h-96 space-y-8">
        <section
          aria-labelledby="account-signed-out"
          className={`${card} mx-auto grid max-w-md justify-items-center gap-3 py-10 text-center`}
        >
          <SessionEndedNotice />
          <span className="grid size-12 place-items-center rounded-full bg-pill text-ink" aria-hidden="true">
            <UserRound className="size-6" />
          </span>
          <h1 id="account-signed-out" className="font-heading text-2xl font-extrabold text-ink">
            {t('signedOutTitle')}
          </h1>
          {blocked ? (
            <p role="alert" className="text-sm font-bold text-warning">
              {auth('blocked')}
            </p>
          ) : (
            <p className="text-sm text-muted tab:text-base">{t('signedOutBody')}</p>
          )}
          <Link
            href={loginHref(
              prefix,
              // The page is hydrated here: keep the query (a ticket link from an email) on the way back.
              `${prefix}/account${section === 'overview' ? '' : `/${section}`}${window.location.search}`,
            )}
            className={`${primary} mt-2 w-full max-w-xs`}
          >
            {t('signIn')}
          </Link>
          {section === 'support' ? (
            <Link href={`${prefix}/support/guest`} className="text-sm font-bold text-ink underline">
              {t('guestSupportLink')}
            </Link>
          ) : null}
        </section>
        <DeviceActivity />
      </div>
    );
  }

  if (session.role !== 'customer') {
    return (
      <>
        {intro}
        <div className={`${card} mt-8`}>
          <h2 className="font-heading text-xl font-extrabold text-ink">
            {t('partnerTitle', { role: auth(`role_${session.role}`) })}
          </h2>
          <p className="mt-1 text-sm text-muted">{t('partnerBody')}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href={`${prefix}${homeFor(session.role)}`} className={primary}>
              {t('openPortal')}
            </Link>
            <SignOutButton />
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {intro}
      <div className="mt-8 grid gap-6 nav:grid-cols-[220px_minmax(0,1fr)] nav:items-start">
        <SectionNav current={section} />
        <CustomerContext.Provider value={session}>{children}</CustomerContext.Provider>
      </div>
    </>
  );
}

/**
 * The signed-in customer, handed from the frame to the section (as `usePortalAccount` does for admin): the section
 * renders at once on a side-bar click instead of waiting for its own store subscription, which let Next.js scroll the
 * page to the top in 3 of 5 runs (e2e/no-reload-navigation.spec.ts, 2026-11-16).
 */
const CustomerContext = createContext<ReturnType<typeof useSession>>(null);

/**
 * The chosen section's content (spec 01), rendered by the section pages inside `AccountFrame`. `scroll-mt-28` keeps
 * the section's top clear of the sticky header when Next brings a section that is above the viewport into view.
 */
export function AccountSectionBody({
  section,
  savingsOverride = null,
}: {
  section: AccountSection;
  /** The admin's published "Your savings" account line for this language (null = the locale-file default). */
  savingsOverride?: string | null;
}) {
  const t = useTranslations('account');
  const session = useContext(CustomerContext);
  // Always render the section box (empty until the session is known): when a side-bar click rendered nothing at
  // first, Next.js found no element to scroll into view and jumped to the top of the page (user rule "no page may
  // feel like a reload", 2026-11-16; e2e/no-reload-navigation.spec.ts).
  if (session?.role !== 'customer') return <div data-portal-section className="min-w-0 scroll-mt-28" />;
  return (
    <div data-portal-section className="min-w-0 scroll-mt-28 space-y-6">
      {section === 'overview' && AUTH_MODE === 'firebase' ? (
        <Suspense fallback={null}>
          <ShopInviteCard />
          <PushPrompt />
        </Suspense>
      ) : null}
      {section === 'notifications' ? (
        <Suspense fallback={sectionFallback}>
          <NoticeSettings role="customer" />
        </Suspense>
      ) : null}
      {section === 'privacy' ? (
        <Suspense fallback={sectionFallback}>
          <PrivacySectionApi />
        </Suspense>
      ) : null}
      {section === 'overview' ? <Overview account={session} savingsOverride={savingsOverride} /> : null}
      {section === 'orders' ? <OrdersList /> : null}
      {section === 'refunds' ? (
        <Suspense fallback={sectionFallback}>
          {DATA_MODE === 'api' ? <RefundsSectionApi /> : <RefundsSectionDemo />}
        </Suspense>
      ) : null}
      {section === 'services' ? <ServicesList /> : null}
      {section === 'quotes' ? <QuotesList /> : null}
      {section === 'coins' ? (
        DATA_MODE === 'api' ? (
          <Suspense fallback={<div className="skeleton h-72 rounded-card" aria-hidden="true" />}>
            <CoinsSectionApi />
          </Suspense>
        ) : (
          <CoinsSection account={session} />
        )
      ) : null}
      {section === 'payments' ? (
        <Suspense fallback={sectionFallback}>
          <AccountPayments account={session} />
        </Suspense>
      ) : null}
      {section === 'support' ? (
        // useSearchParams (preset order) needs a Suspense boundary on statically built pages.
        <Suspense fallback={null}>
          <SupportSection account={session} />
        </Suspense>
      ) : null}
      {section === 'addresses' ? (
        AUTH_MODE === 'firebase' ? (
          <Suspense fallback={sectionFallback}>
            <AddressesApi defaults={{ name: session.name, phone: session.phone }} />
          </Suspense>
        ) : (
          <Addresses account={session} />
        )
      ) : null}
      {section === 'wishlist' && AUTH_MODE === 'firebase' ? (
        <Suspense fallback={sectionFallback}>
          <WishlistApi />
        </Suspense>
      ) : null}
      {section === 'profile' ? (
        AUTH_MODE === 'firebase' ? (
          <Suspense fallback={sectionFallback}>
            <ProfileApi footer={<SignOutButton />} />
          </Suspense>
        ) : (
          <Profile account={session} />
        )
      ) : null}
      {SHOW_DEMO_CONTROLS ? <p className="text-xs text-muted">{t('demoNote')}</p> : null}
    </div>
  );
}

function SectionNav({ current }: { current: AccountSection }) {
  const bar = useCenterCurrent<HTMLElement>(current);
  const t = useTranslations('account');
  const prefix = usePrefix();
  // What waits for the customer: a support reply to answer, a quote offer to decide (QA 2026-11-14, U4), a
  // workshop proposal to accept or an estimate to approve (spec 06).
  const session = useSession();
  const tickets = useTickets();
  const quotes = useQuoteRows().rows;
  const requests = useServiceRows().rows;
  const waiting: Partial<Record<AccountSection, number>> = {
    support: tickets.filter((x) => x.accountId === session?.id && x.status === 'awaiting_customer').length,
    quotes: quotes.filter((q) => q.waiting).length,
    services: requests.filter((x) => x.waiting).length,
  };
  return (
    <nav
      ref={bar}
      aria-label={t('navLabel')}
      data-scroll="sidebar"
      className="no-scrollbar -mx-[5%] min-w-0 overflow-x-auto px-[5%] nav:sticky nav:top-24 nav:mx-0 nav:max-h-[calc(100dvh-7rem)] nav:overflow-x-hidden nav:overflow-y-auto nav:p-1"
    >
      <ul className="flex gap-2 nav:flex-col nav:gap-1">
        {ACCOUNT_SECTIONS.map((s) => {
          const active = s === current;
          return (
            <li key={s}>
              <PortalNavLink
                href={`${prefix}/account${s === 'overview' ? '' : `/${s}`}`}
                aria-current={active ? 'page' : undefined}
                // `relative` keeps the badge's screen-reader text inside the link: positioned against the page, it
                // widened the page on phones (QA 2026-11-14: the support e2e clicked a moving target).
                className={`press relative flex min-h-11 items-center gap-2 rounded-pill px-4 text-sm font-bold whitespace-nowrap nav:rounded-button ${
                  active ? 'bg-accent-soft text-accent-soft-text' : 'text-ink hover:bg-pill'
                }`}
              >
                <NavIcon icon={SECTION_ICON[s].icon} />
                {t(`nav_${s}`)}
                {waiting[s] ? (
                  <span className="rounded-full bg-accent-button px-1.5 text-xs font-extrabold text-white tabular-nums">
                    <span aria-hidden="true">{waiting[s]}</span>
                    <span className="sr-only">{t('navWaiting', { count: waiting[s] })}</span>
                  </span>
                ) : null}
              </PortalNavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Overview({ account, savingsOverride }: { account: DemoAccount; savingsOverride: string | null }) {
  const t = useTranslations('account');
  const locale = useLocale();
  const prefix = usePrefix();
  const orders = useOrderRows().rows;
  const requests = useServiceRows().rows;
  const quotes = useQuoteRows().rows;
  const vehicle = account.vehicles[0];
  // Real sign-in: the email's verification state from Firebase (demo accounts count as verified).
  const { state: emailState, recheck: recheckEmail } = useEmailStatus(locale);
  const pillRef = useRef<HTMLLIElement>(null);
  const focusInCard = useRef(false);
  const lastKind = useRef(emailState.kind);
  const [emailNews, setEmailNews] = useState('');
  useEffect(() => {
    const was = lastKind.current;
    lastKind.current = emailState.kind;
    if (was !== 'unverified' || emailState.kind !== 'verified') return;
    // The card is gone. If focus was in it, put focus on the pill (its text says "verified"); otherwise say it.
    if (focusInCard.current) {
      focusInCard.current = false;
      pillRef.current?.focus();
    } else setEmailNews(t('verifyEmailDone'));
  }, [emailState.kind, t]);
  const allStats: [AccountSection, string, number][] = [
    ['orders', t('stat_orders'), orders.length],
    ['services', t('stat_services'), requests.length],
    ['quotes', t('stat_quotes'), quotes.length],
  ];
  const stats = allStats.filter(([s]) => ACCOUNT_SECTIONS.includes(s));

  return (
    <>
      <section className="blueprint overflow-hidden rounded-card p-6 text-white shadow-card tab:p-8">
        <div className="flex flex-wrap items-center gap-4">
          <span
            aria-hidden="true"
            className="grid size-14 place-items-center rounded-full bg-accent-button font-heading text-2xl font-extrabold"
          >
            {account.name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h2 className="font-heading text-2xl font-extrabold">
              {account.name ? t('hello', { name: account.name }) : t('helloNoName')}
            </h2>
            <p className="mt-0.5 text-sm text-white/80">
              {t('memberSince', { date: formatDate(account.createdAt, locale) })}
            </p>
          </div>
        </div>
        <ul className="mt-5 flex flex-wrap gap-2 text-xs font-bold">
          <li className="inline-flex items-center gap-2 rounded-pill bg-white/12 px-3 py-1.5">
            <BadgeCheck aria-hidden="true" className="size-4 shrink-0" />
            {t('phoneVerified')} · +91 {account.phone}
          </li>
          {AUTH_MODE === 'firebase' ? (
            <>
              <EmailPill state={emailState} email={account.email} pillRef={pillRef} />
              <Suspense fallback={null}>
                <TradeBadge />
              </Suspense>
            </>
          ) : (
            <li className="inline-flex items-center gap-2 rounded-pill bg-white/12 px-3 py-1.5">
              <BadgeCheck aria-hidden="true" className="size-4 shrink-0" />
              {t('emailVerified')} · {account.email}
            </li>
          )}
        </ul>
      </section>

      {/* The tiles share the row at every width: no empty slot beside three tiles (founder 2026-11-30, visual review). */}
      <ul className={`grid gap-2 tab:gap-3 ${STAT_COLS[stats.length] ?? 'grid-cols-3'}`}>
        {stats.map(([s, label, n]) => (
          <li key={s} className="min-w-0">
            <Link
              href={`${prefix}/account/${s}`}
              className={`${card} group press block h-full p-3 hover:shadow-card-hover tab:p-5`}
            >
              <IconTile glyph={SECTION_ICON[s].icon} tone={SECTION_ICON[s].tone} size="sm" />
              <span className="mt-2 block font-heading text-3xl font-extrabold text-ink tabular-nums">
                {n}
              </span>
              <span className="block text-sm text-muted">{label}</span>
            </Link>
          </li>
        ))}
      </ul>

      <Suspense fallback={<div className="skeleton h-44 rounded-card" aria-hidden="true" />}>
        <SavingsCard override={savingsOverride} />
      </Suspense>

      {vehicle ? (
        <section aria-labelledby="primary-vehicle" className={card}>
          <h2 id="primary-vehicle" className="text-sm font-bold text-muted">
            {t('primaryVehicle')}
          </h2>
          <VehicleSummary vehicle={vehicle} />
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href={`${prefix}/workshops`} className={primary}>
              {t('findWorkshop')}
            </Link>
            <Link href={`${prefix}/shop`} className={quiet}>
              {t('shopParts')}
            </Link>
          </div>
        </section>
      ) : null}

      <div
        data-consistency-exempt="dashboard panels: one shows a list, the other an empty state, so their bodies differ by content; the heading rows are aligned by ListSection"
        className="grid gap-6 nav:grid-cols-2"
      >
        <OrdersList limit={3} />
        <ServicesList limit={3} />
      </div>

      {emailState.kind === 'unverified' ? (
        <VerifyEmailCard
          email={emailState.email}
          onCheck={async () => (await recheckEmail()).kind === 'verified'}
          className={card}
          onFocusInside={(inside) => {
            focusInCard.current = inside;
          }}
        />
      ) : null}
      <p role="status" className="sr-only">
        {emailNews}
      </p>
    </>
  );
}

function ListSection({
  id,
  title,
  empty,
  section,
  next,
  more,
  children,
}: {
  id: string;
  title: string;
  empty: string | null;
  /** Whose icon the empty state shows. */
  section: AccountSection;
  next: { href: string; label: string; track: string };
  /** Full list only (no `limit`): "Show more" while the API has another page (cursor). */
  more?: { rows: MoreRows; track: string };
  children: ReactNode;
}) {
  const t = useTranslations('account');
  // Empty state = one friendly line plus its single next action (design-system UX rules). Once the list has items,
  // the same action moves to the heading row.
  return (
    <section aria-labelledby={id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id={id} className="flex min-h-11 items-center font-heading text-xl font-extrabold text-ink">
          {title}
        </h2>
        {empty ? null : (
          <Link href={next.href} data-track={next.track} className={quiet}>
            {next.label}
          </Link>
        )}
      </div>
      {empty ? (
        <div className="mt-3 flex items-center gap-4 rounded-card border border-dashed border-line-card bg-surface p-5">
          <IconTile glyph={SECTION_ICON[section].icon} tone={SECTION_ICON[section].tone} size="md" />
          <div className="min-w-0">
            <p className="text-sm text-muted">{empty}</p>
            <Link
              href={next.href}
              data-track={next.track}
              className="inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-text underline-offset-4 hover:underline"
            >
              {next.label}
              <span aria-hidden="true">&nbsp;→</span>
            </Link>
          </div>
        </div>
      ) : (
        <>
          <ul className="mt-3 space-y-2">{children}</ul>
          {more?.rows.hasMore ? (
            <div className="mt-3 text-center">
              <button
                type="button"
                data-track={more.track}
                aria-disabled={more.rows.busy ? true : undefined}
                onClick={more.rows.load}
                className={quiet}
              >
                {t('listMore')}
              </button>
              {more.rows.failed ? (
                <p role="alert" className="mt-2 text-sm text-muted">
                  {t('listMoreFailed')}
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * Orders, service requests and quotes made on this device while signed out. Renders only the lists that loaded with at
 * least one row, and nothing at all otherwise: no loading or error boxes on the signed-out page (live bug 2026-11-29).
 */
function DeviceActivity() {
  const t = useTranslations('account');
  const has = (r: { rows: readonly unknown[]; status: string }) => r.status === 'ready' && r.rows.length > 0;
  const orders = has(useOrderRows());
  const services = has(useServiceRows());
  const quotes = has(useQuoteRows());
  if (!orders && !services && !quotes) return null;
  return (
    <section aria-labelledby="device-activity">
      <h2 id="device-activity" className="font-heading text-xl font-extrabold text-ink">
        {t('deviceActivity')}
      </h2>
      <div className="mt-4 grid gap-6 nav:grid-cols-3">
        {orders ? <OrdersList limit={3} /> : null}
        {services ? <ServicesList limit={3} /> : null}
        {quotes ? <QuotesList limit={3} /> : null}
      </div>
    </section>
  );
}

function OrdersList({ limit }: { limit?: number }) {
  const t = useTranslations('account');
  const o = useTranslations('order');
  const locale = useLocale();
  const prefix = usePrefix();
  const first = useOrderRows();
  const { status } = first;
  const { rows, more } = useMoreRows(first, locale, loadOrderPage);
  const orders = limit === undefined ? rows : rows.slice(0, limit);
  return (
    <ListSection
      id={`orders-${String(limit ?? 'all')}`}
      title={t('nav_orders')}
      empty={
        status === 'loading'
          ? o('api_loading')
          : status === 'error'
            ? o('api_error')
            : orders.length === 0
              ? t('ordersEmpty')
              : null
      }
      section="orders"
      more={limit === undefined ? { rows: more, track: 'account_orders_more' } : undefined}
      next={{ href: `${prefix}/shop`, label: t('shopNow'), track: 'account_next_orders' }}
    >
      {orders.map((order) => (
        <li key={order.code} className="space-y-2">
          <Link href={`${prefix}/orders/${order.code}`} className={row}>
            <Package aria-hidden="true" className="size-5 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-ink">{order.code}</span>
              <span className="block text-xs text-muted">
                {formatDate(order.placedAt, locale)} ·{' '}
                {order.items === null ? '' : `${t('items', { count: order.items })} · `}
                {formatPrice(order.totalPaise)} · {o(order.statusKey)}
              </span>
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted" />
          </Link>
          {order.reorderable ? <OrderAgain code={order.code} source="list" /> : null}
        </li>
      ))}
    </ListSection>
  );
}

function ServicesList({ limit }: { limit?: number }) {
  const t = useTranslations('account');
  const r = useTranslations('request');
  const locale = useLocale();
  const prefix = usePrefix();
  const first = useServiceRows();
  const { status } = first;
  const { rows, more } = useMoreRows(first, locale, loadServicePage);
  const requests = limit === undefined ? rows : rows.slice(0, limit);
  return (
    <ListSection
      id={`services-${String(limit ?? 'all')}`}
      title={t('nav_services')}
      empty={
        status === 'loading'
          ? r('api_loading')
          : status === 'error'
            ? r('api_listError')
            : requests.length === 0
              ? t('servicesEmpty')
              : null
      }
      section="services"
      more={limit === undefined ? { rows: more, track: 'account_services_more' } : undefined}
      next={{ href: `${prefix}/workshops`, label: t('bookService'), track: 'account_next_services' }}
    >
      {requests.map((req) => (
        <li key={req.code}>
          <Link href={`${prefix}/service/${req.code}`} className={row}>
            <Wrench aria-hidden="true" className="size-5 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-ink">{req.code}</span>
              <span className="block text-xs text-muted">
                {req.workshop ?? r('api_workshopPending')} · {r(req.statusKey as 'stage_requested')}
              </span>
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted" />
          </Link>
        </li>
      ))}
    </ListSection>
  );
}

function QuotesList({ limit }: { limit?: number }) {
  const t = useTranslations('account');
  const q = useTranslations('quote');
  const locale = useLocale();
  const prefix = usePrefix();
  const first = useQuoteRows();
  const { status } = first;
  const { rows, more } = useMoreRows(first, locale, loadQuotePage);
  const quotes = limit === undefined ? rows : rows.slice(0, limit);
  return (
    <ListSection
      id={`quotes-${String(limit ?? 'all')}`}
      title={t('nav_quotes')}
      empty={
        status === 'loading'
          ? q('api_loading')
          : status === 'error'
            ? q('api_listError')
            : quotes.length === 0
              ? t('quotesEmpty')
              : null
      }
      section="quotes"
      more={limit === undefined ? { rows: more, track: 'account_quotes_more' } : undefined}
      next={{ href: `${prefix}/quotes/new`, label: t('newQuote'), track: 'account_next_quotes' }}
    >
      {quotes.map((quote) => (
        <li key={quote.code}>
          <Link href={`${prefix}/quotes/${quote.code}`} className={row}>
            <MessagesSquare aria-hidden="true" className="size-5 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-ink">{quote.code}</span>
              <span className="block text-xs text-muted">
                {formatDate(quote.createdAt, locale)} · {q(quote.statusKey)}
              </span>
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted" />
          </Link>
        </li>
      ))}
    </ListSection>
  );
}

function Addresses({ account }: { account: DemoAccount }) {
  const t = useTranslations('account');
  const city = useTranslations('cities');
  const [adding, setAdding] = useState(account.addresses.length === 0);
  const f = useTranslations('addressForm');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AddressFieldKey, string>>>({});
  const full = account.addresses.length >= MAX_ACCOUNT_ITEMS;

  function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    const missing = addressPartErrors({
      house: text('house'),
      street: text('street'),
      pincode: text('pincode'),
    });
    const next: Partial<Record<AddressFieldKey, string>> = {};
    if (missing.includes('house')) next.house = f('errHouse');
    if (missing.includes('street')) next.street = f('errStreet');
    if (missing.includes('pincode')) next.pincode = f('errPincode');
    setFieldErrors(next);
    if (missing.length > 0) {
      setError(t('errAddress'));
      document.getElementById(`addr-${missing[0] ?? 'house'}`)?.focus();
      return;
    }
    const ok = addAddress({
      // Empty = the default label, shown translated ("Home" / "घर"); a typed label is shown as typed.
      label: text('label').slice(0, 30),
      // The browser demo keeps one line: "house, street" (decision 2026-12-06).
      line1: composeAddressLine(text('house'), text('street')).slice(0, 200),
      landmark: text('landmark').slice(0, 100),
      pincode: text('pincode'),
    });
    if (!ok) {
      setError(t('limit', { max: MAX_ACCOUNT_ITEMS }));
      return;
    }
    setError(null);
    setAdding(false);
  }

  return (
    <section aria-labelledby="addresses-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="addresses-title" className="font-heading text-xl font-extrabold text-ink">
          {t('nav_addresses')}
        </h2>
        {!adding && !full ? (
          <button
            type="button"
            onClick={() => {
              setAdding(true);
            }}
            data-disclosure-trigger="address-add"
            className={primary}
          >
            + {t('addAddress')}
          </button>
        ) : null}
      </div>
      {account.addresses.length === 0 ? <p className="text-sm text-muted">{t('addressesEmpty')}</p> : null}
      <ul className="grid gap-3 tab:grid-cols-2">
        {account.addresses.map((a) => (
          <li key={a.id} className={card}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-heading font-extrabold text-ink">
                  <MapPin aria-hidden="true" className="size-4 shrink-0" />
                  {a.label ? <span data-user-content>{a.label}</span> : t('labelDefault')}
                  {a.isDefault ? (
                    <span className="rounded-pill bg-success-bg px-2 py-0.5 text-[11px] font-extrabold text-success">
                      {t('default')}
                    </span>
                  ) : null}
                </p>
                <p data-user-content className="mt-1 text-sm text-ink">
                  {a.line1}
                </p>
                {a.landmark ? (
                  <p data-user-content className="text-sm text-muted">
                    {a.landmark}
                  </p>
                ) : null}
                <p className="text-sm text-muted">
                  {city('raipur')} {a.pincode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  removeAddress(a.id);
                }}
                aria-label={t('remove', { name: a.label || t('labelDefault') })}
                className="press inline-flex size-11 shrink-0 items-center justify-center rounded-button text-muted hover:bg-pill"
              >
                <Trash2 aria-hidden="true" className="size-5 shrink-0" />
              </button>
            </div>
            {!a.isDefault ? (
              <button
                type="button"
                onClick={() => {
                  setDefaultAddress(a.id);
                }}
                className={`${quiet} mt-3`}
              >
                {t('makeDefault')}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {adding ? (
        <form noValidate onSubmit={onSubmit} className={`${card} space-y-4`}>
          <h3 className="font-heading text-lg font-extrabold text-ink">{t('addAddress')}</h3>
          <div className="grid gap-4 tab:grid-cols-2">
            <div>
              <label htmlFor="addr-label" className="text-sm font-bold text-ink">
                {t('label')}
              </label>
              <input
                id="addr-label"
                name="label"
                maxLength={30}
                placeholder={t('labelHint')}
                className={field}
              />
            </div>
            <div className="tab:col-span-2">
              <AddressFields
                idPrefix="addr"
                errors={fieldErrors}
                onEdit={(k) => {
                  if (fieldErrors[k]) setFieldErrors(({ [k]: _cleared, ...rest }) => rest);
                }}
              />
            </div>
          </div>
          {error ? (
            <p role="alert" className="text-sm font-bold text-error">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={primary}>
              {t('save')}
            </button>
            {account.addresses.length > 0 ? (
              <button
                type="button"
                data-panel-cancel="address-add"
                onClick={() => {
                  setAdding(false);
                  setError(null);
                }}
                className={quiet}
              >
                {t('cancel')}
              </button>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>
  );
}

function Profile({ account }: { account: DemoAccount }) {
  const t = useTranslations('account');
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  // 4A "Saved" (founder 2026-12-04): the button shows a tick for a moment (admin switch ui.save_tick_animation).
  const tick = useSaveTick();

  function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    if (text('name').length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text('email'))) {
      setStatus('error');
      return;
    }
    updateProfile({ name: text('name').slice(0, 100), email: text('email').toLowerCase().slice(0, 200) });
    setStatus('saved');
    tick.flash();
  }

  return (
    <section aria-labelledby="profile-title" className="space-y-4">
      <h2 id="profile-title" className="font-heading text-xl font-extrabold text-ink">
        {t('profileTitle')}
      </h2>
      <form noValidate onSubmit={onSubmit} className={`${card} max-w-xl space-y-4`}>
        <div>
          <label htmlFor="profile-name" className="text-sm font-bold text-ink">
            {t('name')}
          </label>
          <input
            id="profile-name"
            name="name"
            autoComplete="name"
            defaultValue={account.name}
            maxLength={100}
            className={field}
          />
        </div>
        <div>
          <label htmlFor="profile-email" className="text-sm font-bold text-ink">
            {t('email')}
          </label>
          <input
            id="profile-email"
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={account.email}
            maxLength={200}
            className={field}
          />
        </div>
        <div>
          <label htmlFor="profile-phone" className="text-sm font-bold text-ink">
            {t('phone')}
          </label>
          <input
            id="profile-phone"
            readOnly
            value={`+91 ${account.phone}`}
            className={`${field} bg-surface-alt`}
          />
          <p className="mt-1 text-xs text-muted">{t('phoneNote')}</p>
        </div>
        <p
          role="status"
          className={`text-sm font-bold ${status === 'error' ? 'text-error' : 'text-success'}`}
        >
          {status === 'saved' ? t('saved') : status === 'error' ? t('errProfile') : ''}
        </p>
        <div className="flex flex-wrap gap-3">
          <button type="submit" className={primary} {...(tick.on ? { 'data-save-state': tick.state } : {})}>
            {tick.on ? (
              <SaveTickLabel state={tick.state} savedLabel={t('saved')}>
                {t('save')}
              </SaveTickLabel>
            ) : (
              t('save')
            )}
          </button>
          <SignOutButton />
        </div>
      </form>
    </section>
  );
}

function SignOutButton() {
  const t = useTranslations('account');
  return (
    <button
      type="button"
      onClick={() => {
        void signOutEverywhere();
      }}
      data-track="account_sign_out"
      className="press inline-flex min-h-11 items-center justify-center rounded-button border border-accent-button bg-accent-soft px-5 text-sm font-bold text-accent-soft-text hover:bg-accent-button hover:text-white"
    >
      {t('signOut')}
    </button>
  );
}

/** Plain line icon of a side-menu row (utility icons stay plain lucide; tiles are for content). */
function NavIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.9} />;
}
