'use client';

import Link from 'next/link';
import { INTENT } from '@/lib/intent-link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { useCart, useHydrated } from '@/demo/cart-store';
import { afterLanding, badgeMotion } from '@/lib/cart-motion';
import { cartUnitCount } from '@/lib/cart-count';
import { motionOn } from '@/lib/motion';
import { usePortalRoute } from '@/lib/portal-path';

/**
 * Header cart pill with a live count. `countText` holds server-translated variants for 0, 1 and many
 * (`#` is replaced) so no i18n runtime ships with the header. Fixed width digits keep the pill from shifting.
 */
export function CartPill({
  href,
  label,
  icon,
  countText,
}: {
  href: string;
  label: string;
  /** The cart icon, rendered by the server (no icon code in the browser bundle). */
  icon: ReactNode;
  countText: { zero: string; one: string; other: string };
}) {
  const lines = useCart();
  const pathname = usePathname();
  const portal = usePortalRoute();
  const locale = pathname === '/hi' || pathname.startsWith('/hi/') ? 'hi' : 'en';
  const onCartPage = /\/(cart|checkout)(\/|$)/.test(pathname);
  const count = cartUnitCount(lines);
  const badge = useBadgeMotion(count);
  const sr = (count === 0 ? countText.zero : count === 1 ? countText.one : countText.other).replace(
    '#',
    String(count),
  );
  // Partners and staff at work in a portal are not shopping (QA 2026-11-14, U16); the storefront keeps the cart.
  if (portal) return null;
  return (
    <>
      <CartSync locale={locale} onCartPage={onCartPage} />
      <Link
        {...INTENT}
        href={href}
        data-track="header_cart"
        // Where an added product's picture lands (lib/cart-fly.ts, decision 2026-12-05).
        data-cart-target
        title={label}
        // v4 (decision 2026-11-23): a quiet icon button on phones, the navy cart button (accent in dark mode) from 640 px.
        className="press relative inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-ink hover:bg-pill sm:size-auto sm:h-10 sm:gap-3 sm:bg-cart sm:pr-2 sm:pl-3.5 sm:text-[14px] sm:font-bold sm:text-white sm:shadow-[0_8px_18px_-8px_rgb(16_31_52/0.7)] sm:hover:bg-cart sm:hover:brightness-110"
      >
        <span aria-hidden="true" className="flex">
          {icon}
        </span>
        <span className="sr-only sm:not-sr-only">{label}</span>
        <span
          ref={badge}
          aria-hidden="true"
          data-cart-badge
          // Fixed box (user 2026-11-22: "the top bar keeps moving with the cart items"): the same size for 0, 1, 12 or
          // 99+, so the header never reflows when the count changes. On phones it is a small badge on the icon.
          className={`grid size-[18px] place-items-center rounded-full bg-cart-badge text-[10px] font-extrabold text-cart-badge-text tabular-nums max-sm:absolute max-sm:top-0 max-sm:right-0 sm:size-6 sm:rounded-lg sm:text-xs ${
            count > 0 ? '' : 'max-sm:invisible'
          }`}
        >
          {count > 99 ? '99+' : count}
        </span>
        <span className="sr-only">, {sr}</span>
      </Link>
    </>
  );
}

/** Spring for the pop (`--ease-spring-snappy`, tokens.css) and the soft ease-out for the bump (`--ease-out-soft`). */
const SPRING_FALLBACK = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
const EASE_OUT_SOFT = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * Cart count change (founder pick 2B, decision 2026-12-05): the badge pops in at 0 → n (0.6 → 1 with a fade, spring)
 * and bumps to 1.15 on every later change (220 ms, `--duration-base`); nothing at → 0. Only changes after hydration
 * count, so loading a page with a stored cart never pops. A photo in the air (add-to-cart flight) holds the pop until
 * it lands. Off under reduced motion and with the motion switch `cartCountBump` (read at the change).
 */
function useBadgeMotion(count: number) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);
  const hydrated = useHydrated();
  useEffect(() => {
    if (!hydrated) return undefined;
    const prev = shown.current;
    shown.current = count;
    const kind = prev === null ? null : badgeMotion(prev, count);
    const el = ref.current;
    if (!kind || !el || !motionOn('cartCountBump')) return undefined;
    const play = () => {
      if (kind === 'pop') {
        const spring =
          getComputedStyle(el).getPropertyValue('--ease-spring-snappy').trim() || SPRING_FALLBACK;
        el.animate(
          [
            { transform: 'scale(0.6)', opacity: 0 },
            { transform: 'scale(1)', opacity: 1 },
          ],
          { duration: 220, easing: spring },
        );
      } else {
        el.animate(
          [{ transform: 'scale(1)' }, { transform: 'scale(1.15)', offset: 0.4 }, { transform: 'scale(1)' }],
          { duration: 220, easing: EASE_OUT_SOFT },
        );
      }
    };
    // With a photo in the air, the pop waits for it to land (or to be dropped: then at once).
    return afterLanding(play);
  }, [count, hydrated]);
  return ref;
}

interface SyncProps {
  locale: 'en' | 'hi';
  onCartPage: boolean;
}

/**
 * Real sign-in mode only: fetches the sync after the page loads (`import()` in an effect, not `next/dynamic`, so nothing
 * rides in the header's first load — spec 16 budget incident, guard `test/cart-pill-lazy.test.ts`).
 */
function RealCartSync(props: SyncProps) {
  const [Mount, setMount] = useState<ComponentType<SyncProps> | null>(null);
  useEffect(() => {
    let live = true;
    void import('./cart-sync-mount').then((m) => {
      if (live) setMount(() => m.default);
    });
    return () => {
      live = false;
    };
  }, []);
  return Mount ? <Mount {...props} /> : null;
}

function NoCartSync() {
  return null;
}

/** Chosen at build time: the demo build drops the sync entirely. */
// The env value is inlined here (not the imported AUTH_MODE): the minifier folds a literal only inside one module.
const CartSync = process.env.NEXT_PUBLIC_AUTH_MODE === 'firebase' ? RealCartSync : NoCartSync;
