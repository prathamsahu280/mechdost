import {
  classifyTrafficSource,
  pageSection,
  PAGE_ENGAGED_MAX_SECONDS,
  type PageSection,
  type TrafficSource,
} from '@mechdost/shared/growth';
import type { ClientEvents } from '@mechdost/shared/analytics';
import { track } from './analytics';
import { analyticsAllowed, CONSENT_KEY, consentChoice, onConsentChange } from './consent';
import { forgetFirstTouch, rememberFirstTouch } from './first-touch';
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

type PageView = ClientEvents['page_view'];

/**
 * How this document was opened (tagged link or referrer) and the page view nobody was allowed to send yet. In memory only,
 * never on the device: "Allow analytics" sends them, "Essential only" drops the source, also for somebody who refused on an
 * earlier visit (links report, 2026-12-24). A reload before the answer therefore starts again from the address on screen.
 */
let landing: TrafficSource | null = null;
let unsent: Pick<PageView, 'path' | 'locale'> | null = null;
/** They said no on this page: a later Allow counts from the address then on screen, not from the site they came from. */
let refused = false;
let listening = false;

const sourceOf = (search: string) =>
  classifyTrafficSource({
    search,
    referrer: refused ? '' : document.referrer,
    selfHost: window.location.hostname.toLowerCase(),
  });

/** The landing's source, for the first page view this tab session sends; nothing afterwards (and when storage fails). */
function sessionSource(): Partial<PageView> {
  if (!landing || !analyticsAllowed()) return {};
  try {
    if (window.sessionStorage.getItem(SOURCE_KEY)) return {};
    window.sessionStorage.setItem(SOURCE_KEY, '1');
  } catch {
    return {};
  }
  return landing;
}

/** Removes a key; with storage blocked even reading `window.localStorage` throws, and then nothing was stored. */
function forget(storage: () => Storage, key: string): void {
  try {
    storage().removeItem(key);
  } catch {
    // nothing stored
  }
}

function drop(): void {
  landing = null;
  refused = true;
  forgetFirstTouch();
  forget(() => window.sessionStorage, SOURCE_KEY);
}

/** The visitor answered, here or in another tab. */
function onAnswer(): void {
  if (!analyticsAllowed()) {
    drop();
    return;
  }
  rememberFirstTouch();
  if (!unsent) return;
  const view = unsent;
  unsent = null;
  landing ??= sourceOf(window.location.search);
  track('page_view', { ...view, ...sessionSource() });
}

/**
 * One page view. `search` is the address of that view, read before this module arrived: the page may have changed its own
 * address since. `previous` = the page before it (`Engagement.pageView`).
 */
export function sendPageView(
  view: Pick<PageView, 'path' | 'locale'>,
  previous: Pick<PageView, 'prevSection' | 'prevSeconds'>,
  search: string,
): void {
  if (!listening) {
    listening = true;
    onConsentChange(onAnswer);
    window.addEventListener('storage', (e) => {
      if (e.key === CONSENT_KEY || e.key === null) onAnswer();
    });
    // Builds before 2026-12-24 kept the last 500 events on every device, whatever the visitor had answered.
    if (process.env.NEXT_PUBLIC_API_URL) forget(() => window.localStorage, 'mechdost-demo-events');
  }
  // The visitor may have answered while this module was on its way, or on an earlier visit.
  if (consentChoice()?.analytics === false) drop();
  else {
    rememberFirstTouch();
    landing ??= sourceOf(search);
  }
  unsent = analyticsAllowed() ? null : view;
  track('page_view', { ...view, ...sessionSource(), ...previous });
  // A link from one of our WhatsApp messages: loaded only then (JS budget).
  if (search.includes('w='))
    void import('./wa-link-open').then((m) => {
      m.reportLinkOpen(search, view.path);
    });
}
