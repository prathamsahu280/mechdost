'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Pause, Play } from 'lucide-react';
import {
  RECO_ALGOS,
  RECO_SURFACES,
  type RecoAlgo,
  type RecoSurface,
} from '@mechdost/shared/recommendation-limits';
import { RECENT_SHOW, type RecentEntry } from '@mechdost/shared/recently-viewed';
import { recentCards } from '@/app/[locale]/recent-actions';
import { useSession } from '@/demo/session-state';
import { DRIFT_RESUME_AFTER_MS, nextDrift, shouldDrift } from '@/lib/recent-drift';
import type { Locale } from '@/i18n/routing';
import { track } from '@/lib/analytics';
import { impressionGroups } from '@/lib/reco-impressions';
import {
  browserStorage,
  isRecentOff,
  loadRecent,
  rememberView,
  saveRecent,
  setRecentOff,
} from '@/lib/recently-viewed-store';

export interface RecentLabels {
  title: string;
  clear: string;
  clearName: string;
  cleared: string;
  switch: string;
  switchHelp: string;
  pause: string;
  play: string;
}

export interface RecentlyViewedProps {
  surface: RecoSurface;
  locale: Locale;
  labels: RecentLabels;
  /** The product page's own product: recorded as viewed and left out of the list. */
  currentSlug?: string;
  /** Show at most this many products (default: the newest `RECENT_SHOW`; the account page shows the whole list). */
  limit?: number;
  /** Show the list only from this many products (home: 2). */
  minItems?: number;
  /** Account: the "Remember products I view on this device" switch. */
  showSwitch?: boolean;
  /** Render nothing for a signed-out visitor (the account page shows its sign-in form then). */
  signedInOnly?: boolean;
}

const REAL_SIGN_IN = process.env.NEXT_PUBLIC_AUTH_MODE === 'firebase';
const isSurface = (v: string | undefined): v is RecoSurface =>
  (RECO_SURFACES as readonly string[]).includes(v ?? '');
const isAlgo = (v: string | undefined): v is RecoAlgo => (RECO_ALGOS as readonly string[]).includes(v ?? '');

/** The products a suggestion section lists, once each, in order (a card links its picture and its name). */
function slugsIn(section: Element): string[] {
  const out: string[] = [];
  for (const el of section.querySelectorAll<HTMLElement>('[data-reco-slug]')) {
    const slug = el.dataset.recoSlug ?? '';
    if (!out.includes(slug)) out.push(slug);
  }
  return out;
}

/**
 * Impressions and clicks of every suggestion section on the page (spec 12 "Suggestions"): the server-rendered
 * "Similar options" / "Goes well with" sections and this list carry `data-reco-surface` and `data-reco-algo`; a section
 * half in view once counts one impression, a click on a product link counts with its place. Lives in this lazy chunk
 * so no page pays for it in its first load.
 */
function useSuggestionTracking(rescan: unknown): void {
  const seen = useRef(new WeakSet<Element>());
  useEffect(() => {
    function onClick(e: MouseEvent) {
      // Opening a product (or the fitting link) counts; an add-to-cart button inside a card does not.
      const anchor = e.target instanceof Element ? e.target.closest('a[href]') : null;
      const link = anchor?.closest<HTMLElement>('[data-reco-slug]') ?? null;
      const section = link?.closest<HTMLElement>('[data-reco-surface]');
      if (!link || !section) return;
      const surface = section.dataset.recoSurface;
      const algo = link.dataset.recoAlgo ?? section.dataset.recoAlgo;
      if (!isSurface(surface) || !isAlgo(algo)) return;
      const slug = link.dataset.recoSlug ?? '';
      track('reco_click', {
        surface,
        algo,
        slug: slug === '' ? null : slug,
        position: Math.min(20, slugsIn(section).indexOf(slug) + 1 || 1),
      });
    }
    document.addEventListener('click', onClick, { capture: true });
    return () => {
      document.removeEventListener('click', onClick, { capture: true });
    };
  }, []);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          io.unobserve(entry.target);
          const el = entry.target as HTMLElement;
          const surface = el.dataset.recoSurface;
          if (!isSurface(surface)) continue;
          // "Goes well with" has no section algorithm: each item counts under its own (rule, copurchase, fitting).
          const items = [...el.querySelectorAll<HTMLElement>('[data-reco-slug]')].map((i) => ({
            slug: i.dataset.recoSlug ?? '',
            algo: i.dataset.recoAlgo,
          }));
          for (const { algo, count } of impressionGroups(el.dataset.recoAlgo, items))
            track('reco_impression', { surface, algo, count });
        }
      },
      { threshold: 0.5 },
    );
    for (const el of document.querySelectorAll('[data-reco-surface]')) {
      if (seen.current.has(el)) continue;
      seen.current.add(el);
      io.observe(el);
    }
    return () => {
      io.disconnect();
    };
  }, [rescan]);
}

/**
 * "Recently viewed" (shopping personalisation phase 2, design 2026-11-25): the last products this shopper opened,
 * newest first. Guests and accounts without the personalisation consent keep the list in this browser only; with the
 * consent (real sign-in) the list is also kept in the account and merged across devices. The cards are rendered on the
 * server (`recentCards`); this chunk only keeps the slugs. "Clear" empties it here and in the account; on the account
 * page a switch turns remembering off on this device. Nothing to show renders nothing (no heading, no empty box).
 */
export default function RecentlyViewed({
  surface,
  locale,
  labels,
  currentSlug,
  limit = RECENT_SHOW,
  minItems = 1,
  showSwitch = false,
  signedInOnly = false,
}: RecentlyViewedProps) {
  const signedIn = useSession() !== null;
  const [list, setList] = useState<RecentEntry[] | null>(null);
  const [cards, setCards] = useState<{ slug: string; node: ReactNode }[]>([]);
  const [off, setOff] = useState(false);
  const railRef = useRef<HTMLUListElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  // Auto-drift only where a mouse hovers (founder 2026-12-13, NN/g + Smashing: no auto-advance on touch); phones keep peek + swipe.
  const [fine, setFine] = useState(false);
  const pauseRef = useRef<HTMLButtonElement>(null);
  const clearRef = useRef<HTMLButtonElement>(null);
  const pauseHadFocus = useRef(false);
  const [said, setSaid] = useState('');
  // After "Clear" the section stays (heading + status) so focus has somewhere to land.
  const [cleared, setCleared] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const switchRef = useRef<HTMLInputElement>(null);
  const id = useId();

  // Record this product page's view and read the device list; signed in (real sign-in), merge with the account's.
  useEffect(() => {
    const storage = browserStorage();
    setOff(isRecentOff(storage));
    const local = currentSlug ? rememberView(storage, currentSlug) : loadRecent(storage);
    setList(local);
    if (!REAL_SIGN_IN || !signedIn || isRecentOff(storage)) return;
    let live = true;
    void import('@/lib/recently-viewed-sync')
      .then((m) => m.syncRecent(locale, local, currentSlug ?? null))
      .then((merged) => {
        if (!live || !merged) return;
        saveRecent(storage, merged);
        setList(merged);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [currentSlug, signedIn, locale]);

  // Cards for the products to show (never the page's own product).
  const shown = (list ?? [])
    .filter((e) => e.slug !== currentSlug)
    .map((e) => e.slug)
    .slice(0, limit);
  const key = shown.join(',');
  useEffect(() => {
    if (!key) {
      setCards([]);
      return;
    }
    let live = true;
    recentCards(locale, key.split(','))
      .then((res) => {
        if (live) setCards(res);
      })
      .catch(() => {
        if (live) setCards([]);
      });
    return () => {
      live = false;
    };
  }, [key, locale]);

  // a11y review 2026-11-26 (live regions): after Clear, focus first (the switch on the account page, else the heading),
  // then the polite "cleared" message a moment later so the focus announcement does not swallow it; the message is
  // emptied after a few seconds so a later Clear is announced again.
  useEffect(() => {
    if (!cleared) return;
    (showSwitch ? switchRef.current : headingRef.current)?.focus();
    const say = window.setTimeout(() => {
      setSaid(labels.cleared);
    }, 200);
    const hush = window.setTimeout(() => {
      setSaid('');
    }, 5000);
    return () => {
      window.clearTimeout(say);
      window.clearTimeout(hush);
    };
  }, [cleared, showSwitch, labels.cleared]);
  // A refilled list (the sign-in merge) ends the "just cleared" state, so a later Clear focuses and speaks again.
  useEffect(() => {
    if (cards.length > 0) setCleared(false);
  }, [cards.length]);

  // The row's gentle drift (founder 2026-12-13). Rules live in `lib/recent-drift.ts`; this effect only measures the
  // row, watches the shopper (hover, focus, touch, wheel, scroll), and moves it while every rule allows. It never
  // moves focus, and it runs its frame loop only while the row is on screen.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => {
      setReduced(mq.matches);
      setFine(pointer.matches);
    };
    sync();
    mq.addEventListener('change', sync);
    pointer.addEventListener('change', sync);
    return () => {
      mq.removeEventListener('change', sync);
      pointer.removeEventListener('change', sync);
    };
  }, []);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const flags = { hovered: false, focusWithin: false, pressing: false, inView: false };
    let lastTouch = -Infinity;
    const born = performance.now();
    let pos = rail.scrollLeft;
    let holdUntil = 0;
    let atEnd = false;
    let raf = 0;
    let last = 0;
    const idle = () => performance.now() - lastTouch;
    const touch = () => {
      lastTouch = performance.now();
      rail.style.scrollSnapType = '';
    };
    const measure = () => {
      setOverflows(rail.scrollWidth > rail.clientWidth + 2);
    };
    const frame = (now: number) => {
      raf = 0;
      const dt = last === 0 ? 16 : now - last;
      last = now;
      const maxLeft = rail.scrollWidth - rail.clientWidth;
      const go =
        now >= holdUntil &&
        shouldDrift({
          overflows: maxLeft > 2,
          reducedMotion: reduced,
          finePointer: fine,
          paused,
          ...flags,
          tabVisible: !document.hidden,
          idleMs: idle(),
        });
      if (go) {
        rail.style.scrollSnapType = 'none';
        if (atEnd) {
          // Rested at the end: glide back to the start (only here, so every pause rule still applies).
          atEnd = false;
          pos = 0;
          holdUntil = now + 1500;
          rail.style.scrollSnapType = '';
          rail.scrollTo({ left: 0, behavior: 'smooth' });
        } else {
          const step = nextDrift(pos, maxLeft, dt);
          pos = step.left;
          rail.scrollLeft = pos;
          if (step.atEnd) {
            atEnd = true;
            holdUntil = now + 2500;
          }
        }
      } else if (rail.style.scrollSnapType === 'none') {
        rail.style.scrollSnapType = '';
      }
      if (flags.inView && fine && !reduced && !paused) raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (raf === 0 && flags.inView && fine && !reduced && !paused) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    };
    const onScroll = () => {
      // A scroll the drift did not make is the shopper's: follow it and wait before drifting again.
      // (The first moments are the browser settling the row on its first snap point, not the shopper.)
      // The glide back to the start is ours too (`holdUntil`); anything else that moved the row is the shopper's.
      if (
        performance.now() - born > 1500 &&
        performance.now() >= holdUntil &&
        Math.abs(rail.scrollLeft - pos) > 2
      ) {
        pos = rail.scrollLeft;
        touch();
      }
    };
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') flags.hovered = true;
    };
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') {
        flags.hovered = false;
        touch();
      }
    };
    const onDown = () => {
      flags.pressing = true;
      touch();
    };
    const onUp = () => {
      flags.pressing = false;
      touch();
    };
    const onFocusIn = () => {
      flags.focusWithin = true;
      pos = rail.scrollLeft;
      touch();
    };
    const onFocusOut = (e: FocusEvent) => {
      if (!(e.relatedTarget instanceof Node) || !rail.contains(e.relatedTarget)) {
        flags.focusWithin = false;
        touch();
      }
    };
    const io = new IntersectionObserver(
      ([entry]) => {
        flags.inView = entry?.isIntersecting ?? false;
        if (flags.inView) start();
      },
      { threshold: 0.5 },
    );
    const ro = new ResizeObserver(() => {
      measure();
      start();
    });
    io.observe(rail);
    ro.observe(rail);
    measure();
    rail.addEventListener('scroll', onScroll, { passive: true });
    rail.addEventListener('wheel', touch, { passive: true });
    rail.addEventListener('pointerenter', onEnter);
    rail.addEventListener('pointerleave', onLeave);
    rail.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    rail.addEventListener('focusin', onFocusIn);
    rail.addEventListener('focusout', onFocusOut);
    document.addEventListener('visibilitychange', start);
    // Idle timer: drifting resumes by itself after the quiet time (the loop is only woken by the events above).
    const wake = window.setInterval(start, DRIFT_RESUME_AFTER_MS / 4);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(wake);
      io.disconnect();
      ro.disconnect();
      rail.style.scrollSnapType = '';
      rail.removeEventListener('scroll', onScroll);
      rail.removeEventListener('wheel', touch);
      rail.removeEventListener('pointerenter', onEnter);
      rail.removeEventListener('pointerleave', onLeave);
      rail.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      rail.removeEventListener('focusin', onFocusIn);
      rail.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('visibilitychange', start);
    };
  }, [cards.length, reduced, fine, paused]);

  // The Pause/Play button exists only where the row drifts; if it goes away while it holds focus, focus moves to Clear.
  const showPause = overflows && fine && !reduced;
  useEffect(() => {
    if (!showPause && pauseHadFocus.current) {
      pauseHadFocus.current = false;
      clearRef.current?.focus();
    }
  }, [showPause]);

  useSuggestionTracking(cards.length);

  function clear() {
    const storage = browserStorage();
    const count = cards.length;
    saveRecent(storage, []);
    setList([]);
    setCards([]);
    track('recently_viewed_cleared', { surface, count: Math.min(20, count) });
    if (REAL_SIGN_IN && signedIn)
      void import('@/lib/recently-viewed-sync')
        .then((m) => m.clearServerRecent(locale))
        .catch(() => undefined);
    setSaid('');
    setCleared(true);
  }

  function toggle() {
    const next = !off;
    setRecentOff(browserStorage(), next);
    setOff(next);
    if (next) {
      setList([]);
      setCards([]);
    }
    // The switch announces its own state (native checkbox, role=switch): no extra status, no focus move.
    track('recently_viewed_toggled', { on: !next });
  }

  const visible = cards.length >= minItems;
  const status = (
    <p role="status" className="sr-only">
      {said}
    </p>
  );

  if (signedInOnly && !signedIn) return null;
  // The row reserves its height while the cards load (no layout shift; the list is below the fold).
  const loading = !visible && !cleared && !said && shown.length >= minItems;
  const rowHeight = 'h-[18rem] sm:h-[18.5rem] lg:h-[23.25rem]';
  if (loading && !showSwitch) return <div aria-hidden="true" className={`mt-14 ${rowHeight}`} />;
  // An empty list renders nothing; right after "Clear" the heading stays (focus lands there) with the status.
  if (!visible && !showSwitch && !cleared && !said) return null;

  return (
    <section
      aria-labelledby={`${id}-title`}
      data-reco-surface={surface}
      data-reco-algo="recent"
      className="min-w-0 mt-14"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id={`${id}-title`}
          ref={headingRef}
          tabIndex={-1}
          className="font-heading text-2xl font-extrabold tracking-[-0.02em] text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
        >
          {labels.title}
        </h2>
        {visible ? (
          <div className="flex items-center gap-2">
            {showPause ? (
              <button
                ref={pauseRef}
                type="button"
                onFocus={() => {
                  pauseHadFocus.current = true;
                }}
                onBlur={() => {
                  pauseHadFocus.current = false;
                }}
                onClick={() => {
                  setPaused(!paused);
                  track('recently_viewed_drift_toggled', { surface, on: paused });
                }}
                aria-label={paused ? labels.play : labels.pause}
                className="press inline-flex size-11 items-center justify-center rounded-pill border border-input-border bg-surface text-ink hover:bg-pill"
              >
                {paused ? (
                  <Play aria-hidden="true" className="size-5" />
                ) : (
                  <Pause aria-hidden="true" className="size-5" />
                )}
              </button>
            ) : null}
            <button
              ref={clearRef}
              type="button"
              onClick={clear}
              aria-label={labels.clearName}
              className="press inline-flex min-h-11 items-center rounded-button border border-input-border bg-surface px-5 text-sm font-bold text-ink hover:bg-pill"
            >
              {labels.clear}
            </button>
          </div>
        ) : null}
      </div>
      {showSwitch ? (
        <div className="mt-3 max-w-prose">
          {/* The site's switch pattern (a native checkbox with the switch role, admin-emails-api.tsx). */}
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold text-ink">
            <input
              ref={switchRef}
              type="checkbox"
              role="switch"
              checked={!off}
              aria-describedby={`${id}-help`}
              onChange={toggle}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className="relative h-7 w-12 shrink-0 rounded-pill border border-input-border bg-line transition-colors forced-colors:border-[ButtonText] forced-colors:peer-checked:bg-[Highlight] peer-checked:bg-accent-button peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5 motion-reduce:after:transition-none"
            />
            {labels.switch}
          </label>
          <p id={`${id}-help`} className="text-[13px] text-muted">
            {labels.switchHelp}
          </p>
        </div>
      ) : null}
      {/* One row of image-first tiles in a tinted panel (founder 2026-12-13): scroll-snap, a visible themed scrollbar
          (`.recent-rail`), keyboard scrolling through the tile links, and a gentle drift (see the effect above). */}
      {loading && showSwitch ? <div aria-hidden="true" className={`mt-5 ${rowHeight}`} /> : null}
      {visible ? (
        <div className="@container mt-5">
          <ul
            ref={railRef}
            role="list"
            className="recent-rail relative flex scroll-px-3 snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain rounded-card bg-pill p-3 pb-4"
          >
            {cards.map((c) => (
              <li
                key={c.slug}
                className="w-[calc((100%-1.5rem)/2.7)] shrink-0 snap-start @xl:w-[calc((100%-3rem)/5)] @3xl:w-[calc((100%-3.75rem)/6)]"
              >
                {c.node}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {status}
    </section>
  );
}
