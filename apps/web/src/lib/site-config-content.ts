import 'server-only';
import { cache } from 'react';
import { readCompany, type CompanyDetails, EMPTY_COMPANY } from '@mechdost/shared/company';
import { cleanPolicy, type PolicyDoc, type PolicyKey } from '@mechdost/shared/policy';
import { DEFAULT_HOME_LAYOUT, readHomeLayout, type HomeLayout } from '@mechdost/shared/site-layout';
import {
  EMPTY_SEARCH_NAV,
  readSearchNavOverrides,
  type SearchNavOverrides,
} from '@mechdost/shared/site-nav-overrides';
import {
  DEFAULT_MOTION_SWITCHES,
  readMotionSwitches,
  type MotionSwitches,
} from '@mechdost/shared/motion-switches';
import { readMechanicMode, type MechanicModeView } from '@mechdost/shared/mechanic-mode';
import { DEFAULT_SUPPORT_HOURS, readSupportHours, type SupportHours } from '@mechdost/shared/support-sla';
import { SocialProofDto, type SocialProof } from '@mechdost/shared/social-proof';
import { DATA_MODE } from '@/lib/data-mode';
import { ssrFetch } from '@/lib/ssr-api';

/**
 * What the admin published, for Server Components only (design 2026-11-15 items 5, 6, 8): the home layout, the
 * company details and policy pages. Real data mode reads the public API (cached 60 s under a tag that the API
 * refreshes through `/api/revalidate` right after a publish); the demo build has no API and shows the built-in
 * texts (the demo layout is applied in the browser by the pre-paint script). A failed or malformed answer is the
 * built-in default: these are site furniture and must never break a page. No client code: nothing here reaches a
 * browser bundle.
 */
const CITY = 'RPR'; // until the city selector (spec 15)
const TIMEOUT_MS = 2000;

async function readJson(path: string, params: Record<string, string>, tag: string): Promise<unknown> {
  const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
  if (DATA_MODE !== 'api' || !base) return null;
  try {
    const url = new URL(`${base}${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await ssrFetch(url.toString(), {
      next: { revalidate: 60, tags: [tag] },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok ? ((await res.json()) as unknown) : null;
  } catch {
    return null;
  }
}

const field = (body: unknown, name: string): unknown =>
  typeof body === 'object' && body !== null && name in body ? (body as Record<string, unknown>)[name] : null;

/** The home layout for the launch city; the default layout when none is saved or the API is unreachable. */
export async function publishedLayout(): Promise<HomeLayout> {
  const body = await readJson('/v1/site/home-layout', { city: CITY }, 'site-layout');
  return body === null ? DEFAULT_HOME_LAYOUT : readHomeLayout(field(body, 'layout'));
}

/**
 * The admin's changes to the header search's "Pages" results (founder 2026-12-02, spec 02): hidden, renamed and
 * added destinations. Cached under the `site-layout` tag the API refreshes on save; the demo build, a failed or a
 * malformed answer mean the built-in list. Read once in the locale layout.
 */
export async function publishedSearchNav(): Promise<SearchNavOverrides> {
  const body = await readJson('/v1/site/search-destinations', {}, 'site-layout');
  return body === null ? EMPTY_SEARCH_NAV : readSearchNavOverrides(field(body, 'destinations'));
}

/**
 * The site-wide motion switches (founder 2026-12-04; `@mechdost/shared/motion-switches`), read once in the locale layout
 * and written on `<html data-motion-off>`. Cached under the `site-layout` tag the API refreshes when one is saved. The
 * demo build reads its browser-stored copy at use time instead (`demo/motion-switches.ts`); a failed or malformed answer
 * keeps every animation on (they are only decoration; the off-switch is for taste, not safety).
 */
export async function publishedMotion(): Promise<MotionSwitches> {
  const body = await readJson('/v1/site/motion', {}, 'site-layout');
  return body === null ? DEFAULT_MOTION_SWITCHES : readMotionSwitches(field(body, 'switches'));
}

/**
 * Mechanic mode (founder 2026-12-08, PROPOSED; spec 23 § 4c): the admin's master switch and the landing after sign-in,
 * read once in the locale layout and written on `<html data-mx data-mx-landing>`. Cached under the `site-layout` tag the
 * API refreshes when either is saved. The browser demo has no API: mechanic mode is on there (founder demo, 2026-12-08)
 * unless `MECHANIC_MODE_DEMO=off`. A failed or malformed answer is off (today's site).
 */
export async function publishedMechanicMode(): Promise<MechanicModeView> {
  if (DATA_MODE !== 'api')
    return {
      enabled: process.env.MECHANIC_MODE_DEMO !== 'off',
      landing: process.env.MECHANIC_LANDING_DEMO === 'network' ? 'network' : 'home',
      roadside: false,
    };
  return readMechanicMode(await readJson('/v1/site/mechanic-mode', {}, 'site-layout'));
}

/**
 * When support is open (admin settings `support.hours_*`, founder 2026-12-20), IST minutes, every day. Cached under the
 * `site-layout` tag the API refreshes on a save; the demo build, a failed or a malformed answer are 9 am to 9 pm.
 */
export async function publishedSupportHours(): Promise<SupportHours> {
  if (DATA_MODE !== 'api') return DEFAULT_SUPPORT_HOURS;
  return readSupportHours(await readJson('/v1/site/support-hours', {}, 'site-layout'));
}

/**
 * The public numbers of the launch city (`/v1/site/social-proof`), one request per page render. Follows the `catalogue` tag, which
 * every delivery, cancelled order and saved setting refreshes.
 */
const socialProof = cache(async (locale: string) => {
  const parsed = SocialProofDto.safeParse(
    await readJson(
      '/v1/site/social-proof',
      { city: CITY, locale: locale === 'hi' ? 'hi' : 'en' },
      'catalogue',
    ),
  );
  return parsed.success ? parsed.data : null;
});

/**
 * Orders delivered in the launch city this month (growth item 10; spec 02 "Honest counts"), or null: below the admin minimum, switched
 * off, the browser demo (its orders are not real), a failed or a malformed answer.
 */
export async function publishedOrdersDelivered(locale: 'en' | 'hi'): Promise<SocialProof['ordersThisMonth']> {
  return (await socialProof(locale))?.ordersThisMonth ?? null;
}

export type PromiseSetting = 'acceptMinutes' | 'bulkMinUnits';

/**
 * A number public texts quote (the shop's time to accept, the smallest bulk quote), as set in Admin -> Settings for the launch
 * city. Null (an older API, a failed or malformed answer): the text keeps the number written in it.
 */
export async function publishedPromise(setting: PromiseSetting, locale: string): Promise<number | null> {
  return (await socialProof(locale))?.[setting] ?? null;
}

/**
 * Is roadside help on in the launch city (spec 22, 2026-11-24)? The header item, the SOS tab, the home band, the
 * footer link, the /workshops card and the search suggestion all read this one answer, so a city without roadside never
 * shows a dead end. The browser demo shows it (the demo has roadside); real mode asks the API (cached 60 s) and a failed
 * or malformed answer hides it. Server Components only.
 */
export async function publishedRoadside(): Promise<{ enabled: boolean; alwaysOpen: boolean }> {
  if (DATA_MODE !== 'api') return { enabled: true, alwaysOpen: true };
  const body = await readJson('/v1/roadside/city', { city: CITY }, 'roadside-city');
  return {
    enabled: field(body, 'enabled') === true,
    alwaysOpen: field(body, 'alwaysOpen') !== false,
  };
}

/**
 * The admin switch `workshops.example_preview` (2026-12-18): show the labelled example cards on the Workshops tab when no
 * workshop is nearby. The browser demo shows them; real mode asks the API (cached 60 s, tag `workshops`) and a failed
 * answer hides them (no invented content on a guess). Server Components only.
 */
export async function publishedWorkshopExamplePreview(): Promise<boolean> {
  if (DATA_MODE !== 'api') return true;
  return field(await readJson('/v1/workshop-example-preview', {}, 'workshops'), 'enabled') === true;
}

/**
 * Who may open the Ustaad Network (`ustaad.access`, founder 2026-11-26): `off` makes every `/ustaad` page a real 404;
 * `staff_preview` (the default) and `open` render the shell and let the client gate decide (the API is the boundary).
 * The browser demo has no API: it is always the staff preview. An unreachable API counts as `off` (fail closed).
 */
export async function publishedUstaadAccess(): Promise<'off' | 'staff_preview' | 'open'> {
  if (DATA_MODE !== 'api') return 'staff_preview';
  const body = await readJson('/v1/ustaad-access', {}, 'ustaad-access');
  const v = field(body, 'access');
  return v === 'staff_preview' || v === 'open' ? v : 'off';
}

/** The filled company details ('' = not filled). */
export async function publishedCompany(): Promise<CompanyDetails> {
  const body = await readJson('/v1/company', {}, 'company');
  return body === null ? EMPTY_COMPANY : readCompany(field(body, 'company'));
}

/** One published policy page in a language, or null (the page then shows its built-in text). */
export async function publishedPolicy(key: PolicyKey, locale: string): Promise<PolicyDoc | null> {
  const body = await readJson(
    `/v1/content/policies/${key}`,
    { locale: locale === 'hi' ? 'hi' : 'en', city: CITY },
    'content',
  );
  const raw = field(body, 'policy');
  if (raw === null) return null;
  const checked = cleanPolicy(raw);
  return checked.ok ? checked.doc : null;
}
