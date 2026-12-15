'use client';

import { Heart } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useSession } from '@/demo/session-state';
import { track } from '@/lib/analytics';
import { signal } from '@/lib/compare/signal';
import { motionOn } from '@/lib/motion';
import { ensureWishlist, STALE_SESSION, toggleWishlisted, useWishlistState } from '@/lib/wishlist-store';

export interface WishlistLabels {
  /** "Save {name} to your wishlist" / "Remove {name} from your wishlist" (names include the product). */
  add: string;
  remove: string;
  saved: string;
  removed: string;
  full: string;
  failed: string;
  signIn: string;
  /** Page button text. */
  pageSave: string;
  pageSaved: string;
}

/**
 * The wishlist heart on a product card and on the product page (design 2026-11-15 item 5), the real chunk behind
 * `wishlist-lazy.tsx` (nothing eager imports this file). A toggle button: pressed means saved. Signed out, a press asks
 * the shopper to sign in and brings them back to this page. The list is read once per page load and only when someone
 * is signed in, so a signed-out visit makes no request. Results are read out by the shared live region; problems show
 * as the compare tray's notice (no layout shift on the card).
 *
 * Founder 2026-12-15 ("pop with ring"): a press that saves a product bounces the heart as it fills and fades out one
 * ring; removing shows nothing, and a heart that is already saved when the page loads never animates. The heart
 * changes at once (the store updates before the server answers and puts it back if the save is refused). Transform and
 * opacity only (`small-touches.css`), no tick; admin switch `catalogue.wishlist_heart_animation`, none under reduced
 * motion.
 */
export default function WishlistHeart({
  slug,
  labels,
  source,
}: {
  slug: string;
  labels: WishlistLabels;
  source: 'card' | 'page';
}) {
  // From the path, not next-intl: the heart also sits on cards outside the shop's intl provider (the home page), where
  // useLocale() throws while prerendering (real-sign-in build 2026-11-15).
  const pathname = usePathname();
  const locale = pathname === '/hi' || pathname.startsWith('/hi/') ? 'hi' : 'en';
  const router = useRouter();
  const signedIn = useSession() !== null;
  const { ready, slugs } = useWishlistState();
  const on = slugs.has(slug);
  // Counts the presses that saved the product; each one remounts the heart so the pop starts again.
  const [pops, setPops] = useState(0);

  useEffect(() => {
    if (signedIn) void ensureWishlist(locale);
  }, [signedIn, locale]);

  async function press(origin: HTMLElement) {
    if (!signedIn) {
      track('wishlist_sign_in_prompted', { slug });
      const prefix = locale === 'hi' ? '/hi' : '';
      const here = `${window.location.pathname}${window.location.search}`;
      router.push(`${prefix}/login?next=${encodeURIComponent(here)}`);
      return;
    }
    // The store decides on or off when the press is applied (two quick presses flip on, then off) and tells the heart
    // at once, before the server answers: the pop belongs to the press that saves.
    const { code, on: next } = await toggleWishlisted(locale, slug, (nowOn) => {
      if (nowOn && motionOn('wishlistHeart')) setPops((n) => n + 1);
    });
    if (code === null) {
      track('wishlist_toggled', { slug, on: next, source });
      signal({ say: next ? labels.saved : labels.removed });
      return;
    }
    // The account changed while this was on its way: the new person is told nothing.
    if (code === STALE_SESSION) return;
    signal({
      ask: 'notice',
      text: code === 'WISHLIST_FULL' ? labels.full : code === 'AUTH_REQUIRED' ? labels.signIn : labels.failed,
      origin,
    });
  }

  const label = on ? labels.remove : labels.add;
  const busy = signedIn && !ready;
  // Founder 2026-12-10: the heart only fills; no tick or check overlay.
  const heart = (
    <span key={pops} className={`wl-heart${pops > 0 && on ? ' wl-pop' : ''}`}>
      <Heart aria-hidden="true" className={`size-5 ${on ? 'fill-accent text-accent' : ''}`} />
      {pops > 0 && on ? <span aria-hidden="true" className="wl-ring" /> : null}
    </span>
  );
  if (source === 'page')
    return (
      <button
        type="button"
        aria-pressed={on}
        aria-busy={busy}
        aria-label={label}
        onClick={(e) => void press(e.currentTarget)}
        className="press inline-flex min-h-11 items-center gap-2 rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill"
      >
        {heart}
        {on ? labels.pageSaved : labels.pageSave}
      </button>
    );
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-busy={busy}
      aria-label={label}
      onClick={(e) => void press(e.currentTarget)}
      className="press inline-flex size-11 shrink-0 items-center justify-center rounded-pill border border-line-card bg-surface text-ink hover:bg-pill"
    >
      {heart}
    </button>
  );
}
