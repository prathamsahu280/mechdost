import {
  classifyTrafficSource,
  pageSection,
  PAGE_ENGAGED_MAX_SECONDS,
  type PageSection,
} from '@mechdost/shared/growth';
import type { ClientEvents } from '@mechdost/shared/analytics';
import { watchProofLines } from './proof-lines';

/**
 * Growth analytics in the browser (founder 2026-12-01; spec 12): where a tab session came from (on its first page view
 * only) and how long each page was visible. No extra request: everything rides the existing event batch. A page left
 * by in-site navigation reports its seconds on the next `page_view` (`prevSection`/`prevSeconds`); the page showing
 * when the tab is hidden sends one `page_engaged`, once. Pure state machine over injected clocks, so it is unit-tested.
 */
const SOURCE_KEY = 'mechdost-src';
/** Fewer engaged seconds than this are not reported (a page passed through). */
export const MIN_ENGAGED_SECONDS = 2;

export interface EngagementClock {
  now: () => number;
  visible: () => boolean;
}

export interface Engagement {
  /** A new page view: returns the previous page's seconds to attach (once), and starts timing this one. */
  pageView(path: string): Pick<ClientEvents['page_view'], 'prevSection' | 'prevSeconds'>;
  /** The tab became hidden: the current page's `page_engaged` props, at most once per page view. */
  hidden(): ClientEvents['page_engaged'] | null;
  /** The tab became visible again. */
  visible(): void;
}

/** `onView`: what else a new page view starts, loaded with this module after the page (JS budget): the honest counts on screen. */
export function createEngagement(clock: EngagementClock, onView: () => void = watchProofLines): Engagement {
  let path: string | null = null;
  let section: PageSection = 'other';
  let ms = 0;
  let since: number | null = null;
  let reported = false;
  const seconds = () => {
    const live = since === null ? 0 : clock.now() - since;
    return Math.min(PAGE_ENGAGED_MAX_SECONDS, Math.floor((ms + live) / 1000));
  };
  return {
    pageView(next) {
      const prev = path !== null && !reported ? { section, s: seconds() } : null;
      path = next;
      section = pageSection(next);
      ms = 0;
      reported = false;
      since = clock.visible() ? clock.now() : null;
      onView();
      return prev && prev.s >= MIN_ENGAGED_SECONDS ? { prevSection: prev.section, prevSeconds: prev.s } : {};
    },
    hidden() {
      if (since !== null) ms += clock.now() - since;
      since = null;
      if (path === null || reported) return null;
      const s = seconds();
      if (s < MIN_ENGAGED_SECONDS) return null;
      reported = true;
      return { path, section, seconds: s };
    },
    visible() {
      since ??= clock.now();
    },
  };
}

/** Traffic source fields for the first page view of this tab session; empty afterwards (and when storage fails). */
export function sessionSource(): Partial<ClientEvents['page_view']> {
  try {
    if (window.sessionStorage.getItem(SOURCE_KEY)) return {};
    window.sessionStorage.setItem(SOURCE_KEY, '1');
  } catch {
    return {};
  }
  return classifyTrafficSource({
    search: window.location.search,
    referrer: document.referrer,
    selfHost: window.location.hostname.toLowerCase(),
  });
}
