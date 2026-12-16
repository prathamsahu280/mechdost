'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Briefcase,
  BriefcaseBusiness,
  Wrench,
  Car,
  IdCard,
  CircleUserRound,
  Globe,
  Heart,
  LayoutDashboard,
  LogOut,
  Moon,
  Package,
  Undo2,
  UserRound,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { homeFor, type DemoRole } from '@/demo/session-state';
import { switchLocalePath, type SiteLocale } from '@/lib/locale-path';
import { useMechanicRoadsideOn } from '@/lib/use-mechanic-roadside';
import { ACCOUNT_SECTIONS, ADMIN_SECTIONS } from '@/lib/sections';
import { growOrigin } from '@/lib/menu-grow';
import { motionOn } from '@/lib/motion';
import { toggleTheme, useTheme } from '@/lib/theme-client';
import { useStaffSessionExpired } from '@/lib/auth/staff-session';
import { loadMechanicCard, type MechanicCard } from '@/lib/mechanic-counter';
import type { AccountMenuCopy } from './account-menu';

/**
 * The account menu behind the header avatar (v4, decision 2026-11-23). Loaded on the first open (lazy chunk, spec 16).
 * WAI-ARIA menu button pattern: focus moves to the first item on open; ↑ ↓ Home End move (wrapping), a letter jumps to
 * the next item starting with it, Escape closes and gives focus back to the avatar, Tab or a tap outside closes. The
 * dark-mode row is a `menuitemcheckbox`; Sign out is the last row, in the error colour.
 *
 * Motion (pick 6B, founder 2026-12-04; admin switch `motion.account_menu_grow`): opened by a tap or click it grows from
 * the avatar (scale 0.95 → 1 and a fade, 180 ms, CSS `@starting-style` in globals.css `.acct-menu`); a tap outside, a
 * choice or the avatar closes it in 130 ms while it is already inert, `aria-expanded` and focus change at once.
 * Opened or closed from the keyboard, the switch off or reduced motion: it appears and goes at once, as before.
 */
const SAVED_AVAILABLE = ACCOUNT_SECTIONS.includes('wishlist');
/** Admin → My account exists with real sign-in only (founder 2026-12-08). */
const MY_ACCOUNT_AVAILABLE = ADMIN_SECTIONS.includes('account');
const ROW =
  'press group flex min-h-11 w-full items-center gap-[12px] rounded-[9px] px-2.5 text-left text-sm font-medium hover:bg-pill focus-visible:bg-pill';

function Row({
  icon: Icon,
  children,
  hint,
  danger = false,
}: {
  icon: LucideIcon;
  children: ReactNode;
  hint?: ReactNode;
  danger?: boolean;
}) {
  return (
    <>
      <Icon aria-hidden="true" className={`size-[18px] shrink-0 ${danger ? 'text-error' : 'text-muted'}`} />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint}
    </>
  );
}

export default function AccountMenuPanel({
  open,
  name,
  phone,
  role,
  networkMember,
  mechanicMode = false,
  initial,
  prefix,
  copy,
  trigger,
  onClose,
  onSignOut,
}: {
  /** Shown or not. The panel stays mounted after its first load so it can play its own close. */
  open: boolean;
  name: string;
  phone: string;
  role: DemoRole;
  /** Holds the Mechanic Network `mechanic` grant (an approved mechanic who joined), whatever the landing role. */
  networkMember: boolean;
  /**
   * Mechanic mode (founder 2026-12-08, PROPOSED; spec 23 § 4c): the switch is on and this is an approved mechanic or a
   * member. The menu then leads with उस्ताद अड्डा, My card and Jobs (not the public /mechanics page) and the head shows
   * their level.
   */
  mechanicMode?: boolean;
  initial: string | null;
  prefix: string;
  copy: AccountMenuCopy;
  /** The avatar button that opens the menu: a press on it is not "outside" (its own click closes the menu). */
  trigger: RefObject<HTMLElement | null>;
  /** `refocus`: give focus back to the avatar (Escape, a choice), not when the person moved on by Tab or a tap. */
  onClose: (refocus: boolean) => void;
  onSignOut: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const theme = useTheme();
  const roadsideOn = useMechanicRoadsideOn();
  const locale: SiteLocale = pathname === '/hi' || pathname.startsWith('/hi/') ? 'hi' : 'en';
  const target: SiteLocale = locale === 'hi' ? 'en' : 'hi';
  const languageHref = switchLocalePath(pathname, target);
  const staffExpired = useStaffSessionExpired();
  const isCustomer = role === 'customer' && !staffExpired;
  const [card, setCard] = useState<MechanicCard | null>(null);
  useEffect(() => {
    if (!mechanicMode) return undefined;
    let live = true;
    void loadMechanicCard(locale).then((c) => {
      if (live) setCard(c);
    });
    return () => {
      live = false;
    };
  }, [mechanicMode, locale]);

  const items = (): HTMLElement[] =>
    menu.current ? [...menu.current.querySelectorAll<HTMLElement>('[role^="menuitem"]')] : [];

  // Shown, or still playing its close. Derived from `open` during render: opening shows it in the same commit.
  const [present, setPresent] = useState(open);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setPresent(true);
  }
  /** The next close came from the keyboard (Escape, Tab): no motion (rule 18). */
  const quickClose = useRef(false);

  // Before paint: grow from the avatar or appear at once; on close play the short exit, then unmount.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const avatar = trigger.current;
    if (open) {
      el.removeAttribute('data-leaving');
      el.inert = false;
      const grow = motionOn('accountMenuGrow') && !avatar?.matches(':focus-visible');
      el.toggleAttribute('data-grow', grow);
      if (grow && avatar) el.style.transformOrigin = growOrigin(avatar, el);
      return undefined;
    }
    const keyboard = quickClose.current || avatar?.matches(':focus-visible') === true;
    quickClose.current = false;
    if (!el.hasAttribute('data-grow') || keyboard || !motionOn('accountMenuGrow')) {
      setPresent(false);
      return undefined;
    }
    el.inert = true;
    el.setAttribute('data-leaving', '');
    const done = (e?: Event) => {
      if (e && e.target !== el) return; // a row's own transition (the dark-mode knob) bubbles up too
      setPresent(false);
    };
    const timer = window.setTimeout(done, 200); // the exit is 130 ms; a missed transitionend still ends it
    el.addEventListener('transitionend', done);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener('transitionend', done);
    };
  }, [open, present, trigger]);

  // Warm the sign-out code while the menu is open, so a tap on Sign out acts at once (bug 2026-11-23).
  useEffect(() => {
    if (open) void import('@/lib/auth/sign-out');
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    items()[0]?.focus();
    // Bug 2026-11-28: a second press on the avatar re-opened the menu (this closed it, then the click toggled it open).
    const onPointer = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || trigger.current?.contains(e.target)) return;
      if (root.current && !root.current.contains(e.target)) onClose(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, onClose, trigger]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    const focusAt = (i: number) => {
      list[(i + list.length) % list.length]?.focus();
    };
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        focusAt(at + 1);
        return;
      case 'ArrowUp':
        e.preventDefault();
        focusAt(at < 0 ? -1 : at - 1);
        return;
      case 'Home':
        e.preventDefault();
        focusAt(0);
        return;
      case 'End':
        e.preventDefault();
        focusAt(-1);
        return;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        quickClose.current = true;
        onClose(true);
        return;
      case 'Tab':
        quickClose.current = true;
        onClose(false);
        return;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const letter = e.key.toLowerCase();
          const ordered = [...list.slice(at + 1), ...list.slice(0, at + 1)];
          ordered.find((el) => el.textContent.trim().toLowerCase().startsWith(letter))?.focus();
        }
    }
  }

  if (!present) return null;
  return (
    <div
      ref={root}
      className="acct-menu absolute z-[45] min-w-[260px] rounded-2xl bg-surface p-2 shadow-float max-sm:inset-x-0 max-sm:top-full max-sm:mt-2.5 sm:top-full sm:right-0 sm:mt-2.5 sm:w-[270px]"
    >
      <div className="mb-1.5 flex items-center gap-3 border-b border-line px-2.5 pt-2.5 pb-3">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-linear-to-br from-navy-sidebar-active to-navy font-heading text-sm font-extrabold text-white"
        >
          {initial ?? <UserRound className="size-5" />}
        </span>
        <div className="min-w-0" data-user-content>
          <b className="block truncate font-heading text-[15px] font-extrabold text-ink">{name}</b>
          <small className="block truncate text-[13px] text-muted">{phone ? `+91 ${phone}` : ''}</small>
          {mechanicMode && card ? (
            <small className="mt-0.5 block truncate text-[13px] font-bold text-accent-soft-text tabular-nums">
              {copy.mxLevel
                .replace('{level}', copy.mxLevels[card.level] ?? '')
                .replace(
                  '{hunar}',
                  new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN').format(card.hunar),
                )}
            </small>
          ) : null}
        </div>
      </div>
      <div ref={menu} role="menu" aria-label={copy.account} onKeyDown={onKeyDown}>
        {mechanicMode ? (
          <>
            <MenuLink href={`${prefix}/ustaad`} track="menu_network" icon={UsersRound} onClose={onClose}>
              {copy.mechanics}
            </MenuLink>
            <MenuLink href={`${prefix}/ustaad/me`} track="menu_my_card" icon={IdCard} onClose={onClose}>
              {copy.mxMyCard}
            </MenuLink>
            <MenuLink
              href={`${prefix}/ustaad/jobs`}
              track="menu_jobs"
              icon={BriefcaseBusiness}
              onClose={onClose}
            >
              {copy.mxJobs}
            </MenuLink>
            {roadsideOn ? (
              <MenuLink
                href={`${prefix}/partner/mechanic`}
                track="menu_roadside_jobs"
                icon={Wrench}
                onClose={onClose}
              >
                {copy.mxRoadside}
              </MenuLink>
            ) : null}
            <div role="separator" className="mx-1 my-1.5 h-px bg-line" />
          </>
        ) : null}
        {isCustomer ? (
          <>
            <MenuLink
              href={`${prefix}/account/profile`}
              track="menu_profile"
              icon={UserRound}
              onClose={onClose}
            >
              {copy.profile}
            </MenuLink>
            <MenuLink href={`${prefix}/account/orders`} track="menu_orders" icon={Package} onClose={onClose}>
              {copy.orders}
            </MenuLink>
            <MenuLink href={`${prefix}/account/refunds`} track="menu_refunds" icon={Undo2} onClose={onClose}>
              {copy.refunds}
            </MenuLink>
            <MenuLink href={`${prefix}/garage`} track="menu_garage" icon={Car} onClose={onClose}>
              {copy.garage}
            </MenuLink>
            {/* Saved products exist with real sign-in only; in the demo the page is a 404 and its prefetch loops. */}
            {SAVED_AVAILABLE ? (
              <MenuLink href={`${prefix}/account/wishlist`} track="menu_saved" icon={Heart} onClose={onClose}>
                {copy.saved}
              </MenuLink>
            ) : null}
          </>
        ) : staffExpired ? (
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-track="menu_staff_resignin"
            onClick={() => {
              onClose(false);
              void import('@/lib/auth/sign-out').then((m) => m.signOutEverywhere(pathname));
            }}
            className={`${ROW} text-ink`}
          >
            <Row icon={LayoutDashboard}>{copy.staffExpired}</Row>
          </button>
        ) : (
          <>
            <MenuLink
              href={`${prefix}${homeFor(role)}`}
              track="menu_portal"
              icon={role === 'admin' ? LayoutDashboard : Briefcase}
              onClose={onClose}
            >
              {copy.portal}
            </MenuLink>
            {/* Their own saved products (the heart in the shop saves for them too; founder 2026-12-15). Real sign-in only. */}
            {SAVED_AVAILABLE ? (
              <MenuLink href={`${prefix}/account/wishlist`} track="menu_saved" icon={Heart} onClose={onClose}>
                {copy.saved}
              </MenuLink>
            ) : null}
            {/* Staff profile, password and devices (founder 2026-12-08: "how do i even open the profile section if im
                admin?"). Only with a live staff session: an ended one offers "Sign in again" above instead. */}
            {role === 'admin' && MY_ACCOUNT_AVAILABLE ? (
              <MenuLink
                href={`${prefix}/admin/account`}
                track="menu_my_account"
                icon={CircleUserRound}
                onClose={onClose}
              >
                {copy.myAccount}
              </MenuLink>
            ) : null}
          </>
        )}
        {/* The Mechanic Network for customers (who may be mechanics) and staff (founder 2026-11-30: "there should be
            option so the mechanics can atleast find the mechanic network easily"); never for a workshop account
            (founder 2026-12-06), unless it is also an approved mechanic (`networkMember`, Q-USTAAD-WS-1). */}
        {!mechanicMode && (isCustomer || networkMember || (role === 'admin' && !staffExpired)) ? (
          <MenuLink href={`${prefix}/mechanics`} track="menu_mechanics" icon={UsersRound} onClose={onClose}>
            {copy.mechanics}
          </MenuLink>
        ) : null}
        <div role="separator" className="mx-1 my-1.5 h-px bg-line" />
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={theme === null ? undefined : theme === 'dark'}
          tabIndex={-1}
          data-track="menu_dark_mode"
          onClick={toggleTheme}
          className={`${ROW} text-ink`}
        >
          <Row
            icon={Moon}
            hint={
              <span
                aria-hidden="true"
                className="relative ml-auto h-5 w-9 shrink-0 rounded-full bg-input-border transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform group-aria-checked:bg-accent-button group-aria-checked:after:translate-x-4"
              />
            }
          >
            {copy.dark}
          </Row>
        </button>
        <a
          role="menuitem"
          tabIndex={-1}
          href={languageHref}
          lang={target}
          hrefLang={target}
          data-track={`language_${target}`}
          onClick={(e) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            // A full page load on purpose (see language-switcher.tsx): the locale cookie only updates on a document request.
            e.preventDefault();
            window.location.assign(languageHref + window.location.search + window.location.hash);
          }}
          className={`${ROW} text-ink`}
        >
          <Row icon={Globe}>{copy.language}</Row>
        </a>
        <div role="separator" className="mx-1 my-1.5 h-px bg-line" />
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          data-track="header_sign_out"
          onClick={() => {
            // Hide the page at once (bug 2026-11-23); the sign-out then loads the home page fresh.
            document.documentElement.setAttribute('data-signing-out', '');
            onSignOut();
            void import('@/lib/auth/sign-out').then((m) => m.signOutEverywhere());
          }}
          className={`${ROW} text-error`}
        >
          <Row icon={LogOut} danger>
            {copy.signOut}
          </Row>
        </button>
      </div>
    </div>
  );
}

function MenuLink({
  href,
  track,
  icon,
  onClose,
  children,
}: {
  href: string;
  track: string;
  icon: LucideIcon;
  onClose: (refocus: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      role="menuitem"
      tabIndex={-1}
      data-track={track}
      onClick={() => {
        onClose(false);
      }}
      className={`${ROW} text-ink`}
    >
      <Row icon={icon}>{children}</Row>
    </Link>
  );
}
