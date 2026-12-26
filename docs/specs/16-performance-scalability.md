# 16 · Performance & scalability

Status: decided · Phase 1 · Budgets are CI gates (CLAUDE.md hard rule 6)

> **Superseded parts (noted 2026-12-24).** The design paragraphs down to "Observability" are from October and November 2026. Hosting is **Docker on one AWS server behind Caddy** (decision 2026-11-13, `docs/runbooks/deploy.md`), not Vercel or Cloud Run. Each stale line below carries its own note; the dated sections further down are current.

## Budgets

LCP < 2.0 s (mid-range Android, 4G), INP < 200 ms, CLS < 0.05, TTFB < 800 ms (India), product page JS < 180 KB gz, Lighthouse ≥ 90 (perf, a11y, best practices, SEO), API p95 < 150 ms for catalogue reads, < 400 ms for checkout place.

## Front end (Next.js)

Static shell + streaming (Partial Prerendering); ISR for product/workshop/content pages with on-demand revalidation; Server Components by default; dynamic import for MapLibre, Recharts, QR scanner; `next/image` with AVIF/WebP, exact `sizes`, LQIP/blurhash, `priority` only hero; self-hosted fonts via `next/font`; route-level code splitting; no barrel imports; React best-practices skill rules (no waterfalls, `Promise.all`, Suspense boundaries); PWA service worker (Serwist) caching shell + last catalogue; prefetch on viewport for product cards; bundle analyzer budget in CI; ~~Vercel Speed Insights +~~ web_vitals events. _Superseded: no Vercel (2026-11-13); links prefetch on hover, focus or touch, not on viewport (2026-12-15, "Burst of list reads")._

### Client JS: how it is measured and what keeps it down (2026-11-03)

- **Measure (since 2026-12-24):** the gate weighs the build customers get. `STATE_AUDIT_TURNSTILE_KEY=audit-fake-site-key node apps/web/scripts/state-audit-api-build.mjs`, then in `apps/web` `pnpm exec playwright test -c playwright.js-budget.config.ts` (`JS_BUDGET_TOP=8` lists the scripts). It opens twelve addresses in headless Chromium and sums the compressed size of the scripts the page's HTML names (its own JS). Scripts fetched later (route prefetch for links in view, lazy islands such as the map or the assistant panel) are reported separately and do not count. It fails when a page is over 180 KB gz or was not really weighed (another answer than 200, no script named, a script without a size, the shop without a product). CI runs it in `web-real-mode`. The one way past it is for a security update: `docs/runbooks/deploy.md` § 4.5. The demo build's table (`scripts/measure-js.mjs`, with `API_UI_PREVIEW=1`) was the gate until then and is only printed now. For module-level detail: `NEXT_PUBLIC_DATA_MODE=api NEXT_PUBLIC_AUTH_MODE=firebase next experimental-analyze --output` (`.next/diagnostics/analyze/data`); without the two modes it analyses the demo.
- **Measured 2026-11-03** (page's own JS, gz): `/` 163.7 KB, `/shop` 172.4, product page 172.4, `/workshops` 178.9, `/cart` 172.9 (framework ≈ 123 KB of each). Before: 178.2 / 175.1 / 174.6 / 181.6 / 175.6.
- **Never import next-intl's navigation** (`next-intl/navigation`, `createNavigation`) — not even in a Server Component: Turbopack puts every client boundary a server module can reach into that layout's client chunks, so its client `Link` and the whole ICU formatter (≈ 12 KB gz) shipped on every page although only `getPathname` was called. Use `localePath()` (`apps/web/src/lib/locale-path.ts`) or `<LocalLink>`; ESLint `no-restricted-imports` enforces it.
- **Header islands read light modules:** the account link reads `demo/session-state.ts` (who is signed in), not `demo/session.ts` (password hashing, sign-in), which stays on the sign-in and account pages.
- Pages whose islands format messages on the client (`ClientMessages`: cart, checkout, finder, booking, reviews) pay for the formatter; others must not.

## Smoothness (user requirement: transitions, scrolls, navigation must feel really smooth)

- **Navigation**: Next.js `<Link>` prefetch on viewport/hover; View Transitions API (`experimental.viewTransition`) for route changes with shared-element transitions for product card → product page and workshop card → profile; instant back/forward via Router Cache; scroll restoration on back; sticky header with no jank (transform-based hide/show).
- **Feedback**: optimistic UI for add-to-cart, wishlist, accept/decline, approve-line; skeletons shaped like the final content (no spinners for < 300 ms, no flashing); toasts non-blocking.
- **Motion**: only `transform`/`opacity` animations; 150–250 ms ease-out for micro-interactions, 300–400 ms for panels; spring for drawers (Motion library, lazy-loaded); hover lift as in the concept; `prefers-reduced-motion` disables all non-essential motion; no scroll-jacking; `scroll-behavior: smooth` for in-page anchors only.
- **Scrolling**: passive listeners, `content-visibility: auto` for long lists, virtualised catalogue beyond 60 items, images with reserved aspect ratio (CLS < 0.05), no layout shift from fonts (`size-adjust`), bottom tab bar fixed with safe-area padding.
- **Measurement**: INP < 200 ms and long-task budget (< 50 ms tasks) in Lighthouse CI; Chrome DevTools MCP traces on key flows before each release; web_vitals events in analytics.

### Server-side data from the API (ruling 2026-11-10, catalogue)

- `fetch` caching is off by default in Next 16: every server fetch states `next: { revalidate, tags }`. Pages get ISR from those fetches (no page-level `revalidate`, which must be a literal and cannot follow the data switch).
- No build-time dependency on the API: dynamic product routes prerender nothing in api mode and render on first visit; a failed fetch throws so the last good page keeps serving.
- **Closed 2026-12-21** (decision "Server-side API calls get their own rate-limit bucket", spec 13 "Global API limits"): the website's own reads carry a secret header and have their own bucket. The original note, for the reasoning: server-side calls reach the API from the web server's IP, so per-IP limits (`catalogue_ip` 240/min, global 600/min) would apply to all shoppers together. The fix must keep **per-shopper** limits (final review 2026-11-10: a single server-to-server bucket would let one client exhaust it for everyone by varying `?q=` or calling the "Load more" server function): the web forwards the shopper's IP in a header the API trusts only from the web (shared secret + trusted hop) and the API limits on that IP; the web also limits the "Load more" server function and uncached searches per IP.

## Images

Upload → sharp pipeline (EXIF strip, resize to 320/640/1600, AVIF+WebP, blurhash) → Supabase Storage → CDN (Cloudflare in front; Vercel image optimiser as fallback). Never serve originals. Lazy load below fold; reserve space.

_Superseded: no Vercel (2026-11-13) and no Cloudflare in front of the site. Product photos live in a Cloudflare R2 bucket (decision 2026-12-08, `docs/runbooks/photos-to-r2.md`) with an 800 px size added (2026-12-03)._

## API & data (Hono + Postgres)

_Superseded where it says Cloud Run or Upstash: one API container and one worker container run on the AWS server (2026-11-13), Redis runs on that server (2026-11-24), nothing limits rates at an edge, and catalogue answers are cached for 600 s with tags (2026-12-15). The rest stands._

Stateless API containers (Cloud Run min 1, max N, concurrency 80, no long-lived connections on Cloud Run — live pings go through Firebase Realtime Database (one DB per region later, ~1k writes/s each)); Supavisor transaction pooling; Redis cache for catalogue lists (60 s, tag invalidation), permissions (60 s), settings/content (5 min); cursor pagination; indexes: (city, category, status), GIN trigram on search columns, GIST on geo, partial indexes for queues; `EXPLAIN` CI check on top 20 queries; read replica when reads > 70% CPU; `events` partitioned monthly with BRIN; heavy jobs (co-purchase, rollups, exports) in pg-boss workers deployed as a separate Cloud Run job/worker pool; rate limits at edge (Cloudflare) + app (Upstash). Startup guards (review 2026-11-11, C2/C3): production refuses `TRUSTED_PROXY_HOPS=0` (behind the load balancer every request would share one IP and one rate-limit bucket), and on Cloud Run (`K_SERVICE` set) the API refuses any `NODE_ENV` other than `production`.

## Scalability path (no rewrite)

1. Single region Mumbai, 1–3 API instances, Supabase Pro + PITR → ~5k orders/day.
2. Add read replica, Redis cluster, Meilisearch, ClickHouse for events, separate worker pool → ~50k orders/day, multi-city.
3. Multi-region read (edge cache + replica; the first version said Vercel), queue sharding by city, hot-path services in Rust behind the same OpenAPI if ever needed.

## Observability

Sentry (web + API) with release tags; structured JSON logs (Cloud Logging); OpenTelemetry traces API → DB; alerts: error rate, p95, queue depth, webhook failures, payment mismatch, acceptance timer backlog.

**Built 2026-11-14 (decision "Monitoring", `runbooks/monitoring.md`):** Sentry EU, errors only (no tracing, no OpenTelemetry setup, no replay, no breadcrumbs), every event scrubbed (`@mechdost/shared/error-scrub`), release = deployed commit. API + worker: `@sentry/node` loaded by dynamic import only when `SENTRY_DSN` is set; 500s and `log('error')` lines (one per message per 10 min). Website server: `instrumentation.ts` `onRequestError` (`@sentry/node`, `serverExternalPackages`). Browser: `lib/error-reporting.ts` (two listeners + a queue in the page's JS) loads `@sentry/browser` (`lib/sentry-browser.ts`, its own 28.9 KB gz chunk) **only after the first error**, so error-free visits fetch nothing; max 10 reports per page. Browser source maps are built, uploaded and deleted inside the Deploy image build only when `SENTRY_AUTH_TOKEN` is set; `.map` files are never left in `.next/static`. OpenTelemetry traces and alert rules beyond Sentry's are still to do.

## Acceptance

Lighthouse CI on home/shop/product/workshop pages per PR; k6 load test (500 VU browse, 50 VU checkout) before launch; chaos test: Redis down → degraded but working; DB failover drill.

## Budget notes (2026-11-14)

- `NEXT_PUBLIC_DATA_MODE` and `NEXT_PUBLIC_AUTH_MODE` are always defined at build time (`next.config.ts` `env`; a production build must name them since 2026-12-24, `next dev` falls back to `demo`), so the CI budget build inlines them like production does and drops the other mode's code. Mode-specific hooks are chosen at module level (`useCartPricing`).
- **Demo store split (2026-11-14):** quotes moved to `demo/quote-store.ts`, and applications, invites and reviews to `demo/partner-store.ts`. They share storage through `storeCore`. Turbopack keeps every export of a module, so cold code must live in its own module. Result in the demo build: `/shop` 180.0 → 176.2 KB, `/cart` 179.9 → 176.1, every page about −3.8 KB.
- **Sentry measured (2026-11-14, demo build with `NEXT_PUBLIC_SENTRY_DSN` set, `measure-js.mjs`):** `/` 161.2 KB, `/shop` 176.9, product page 174.1, `/compare` 156.3, `/workshops` 176.1, `/cart` 176.9, `/hi` 161.2 (page's own JS, gz). Against the earlier `/shop` 176.2 and `/cart` 176.1: **+0.7–0.8 KB** (error listeners, the error boundary's report, the DSN constant). The Sentry SDK chunk (28.9 KB gz) is not requested on load. Headroom on `/shop` and `/cart`: 3.1 KB.

## Budget note: bell and web push (2026-11-15)

- **The Firebase messaging library never loads on a page view.** `@firebase/messaging` is imported by one file, `lib/push/enable-push.ts`, and that file is only reached through `import('@/lib/push/enable-push')` inside the click handlers of "Turn on" and "Turn off". `apps/web/test/push-lazy.test.ts` proves it from the import graph (no `next build` needed): only that file mentions the package, no module imports it statically, the browser permission call exists only there, and the header shell imports no API or Firebase code.
- **The bell is two pieces.** `components/notices/bell.tsx` (in the header on every page) is a few hundred bytes: it reads the session already loaded by the account link and renders nothing for visitors and in the demo. For a signed-in person it loads `bell-controller` (feed polling, dropdown, API calls) as its own chunk with `next/dynamic` (`ssr: false`), with a 44 px placeholder so the header does not shift. The portal "refresh on new notice" hook (`use-notice-refresh`) is a tiny window-event listener and pulls in none of that.
- **Strings travel as props** (the header is a Server Component; same approach as the compare tray): about 0.5 KB gz of HTML per page for the bell labels, and no i18n runtime. The centre, preferences and card pages use `ClientMessages` for the `bell` namespace only.
- **The push worker is a static file** (`/firebase-messaging-sw.js`, no library, no precache, `Cache-Control: no-cache`), registered only after "Turn on". No full PWA: serwist adds a precache and update surface we do not need for push.
- **Network:** one `GET /v1/me/notifications?limit=10` per 15 s (partners, staff) or 60 s (customers) per visible tab, indexed `(user_id, created_at)`; hidden tabs do not poll; errors back off to 5 minutes. Not measured with `measure-js.mjs` (no build in this change): the budget run is queued with the next measured change; expected: homepage and product-page JS unchanged within noise (header shell only).

## Budget note: job photos (2026-11-15)

Pictures are re-encoded once at upload (WebP 1600 and 480 px) and served as-is: `next/image` runs `unoptimized` with fixed-size boxes (no CLS), lazy-loaded, from the API (`Cache-Control: private, max-age=300`). The panel, strip and gallery are `React.lazy` chunks loaded only on the workshop portal, the request page and the workshop page; nothing in the header, layout or shop pages imports them (a unit test asserts it). Upload cost sits in the API (sharp, two decodes at a time per instance), not in the browser.

## Budget incident 2026-11-15

The bell + push merge pushed `/shop`, `/cart` and `/workshops` over 180 KB gz (181.3). Root cause found by local A/B
builds: the header bell's module-level `next/dynamic` (+1.5 KB on every page) and unannotated module-level
`defineMachine(...)` calls in `@mechdost/shared/state`. Fixed with a plain `import()` for the bell chunk and
`/* @__PURE__ */` on every machine: `/shop` 179.4, `/cart` 179.6, `/workshops` 178.6. Rules: no `next/dynamic` in modules
the header/layout import; module-level factory calls in shared packages are marked pure; headroom is ~0.5 KB, so any
change to always-loaded code is measured with a local real build ("Measure" above) before merge.

## Catalogue tier 2 (2026-11-15)

Recommendations are Server Components behind Suspense: no client JS added to the product page, and the cart uses a client-free card (the cart and /shop are at 179.6 of 180 KB gz). The cart-slug cookie mirror in `demo/store.ts` (since 2026-12-03 in `demo/cart-store.ts`) adds a few lines to every bundle that contains the store: **measure with `next build` before release** (not run here, Q141). The cart page now reads a cookie, so it renders per request (it is noindex). The suggestions call is cached 5 minutes (`max-age=300` on the API, `revalidate: 300` in the website's fetch) and times out after 2 s without failing the page. The co-purchase job is one set-based statement per night. Privacy, Notify me and the two admin panels are lazy chunks loaded only on their screens.

## Budget note: product photos, wishlist and cart sync (2026-11-15)

Product photos are rendered by a **Server Component** with `getImageProps` (a plain `<img>`, no client runtime); the heart is a lazy chunk behind `wishlist-lazy.tsx` and exists only in real sign-in builds (build-time constant); the cart sync is fetched by dynamic import from the header's cart pill only when signed in, and from the sign-in screen. Net eager cost in header/card/cart bundles: the wrapper (a few hundred bytes) plus one effect in the cart pill; the real numbers must be measured with a local build (`node apps/web/scripts/measure-js.mjs`) before merge (not run here: builds are not allowed on this branch's job). Only the first product-page photo is `preload`/high priority.

## Budget note: the live listener (2026-11-15)

`@firebase/database` (~30 KB gz) must never enter an initial bundle. `lib/live/live-hub.ts` is light (no Firebase) and is imported only by code that runs for signed-in users (`storefront-sync`, `use-notice-feed`); the heavy `live-listener.ts` is reached only by the hub's dynamic import and only when `AUTH_MODE` is firebase, the database URL is set and a consumer started. No header or layout module imports the hub, and no `next/dynamic` is used (budget incident above). Guard: `apps/web/test/live-lazy.test.ts`. The cart pill is unchanged. **Measure `/shop` and `/cart` with `node apps/web/scripts/measure-js.mjs` before merge** (not run here: no builds on this machine).

## Budget incident 2026-11-15 (afternoon): storefront merges

- After merging support tier 2, catalogue parts A and B, workshops tier 2 and the live listener: `/shop` 180.4 and
  `/cart` 182.6 KB gz (demo build, `measure-js.mjs`).
- Found with `next experimental-analyze --output` on `main` and on the merge, diffing the route's initial modules:
  the cart suggestions imported the full `ProductCard` (now `recommendations-cart.tsx` → `recommendations-core.tsx`,
  lean card only); the cart pill imported the session store for the sync (now a build-time switch + `import()` of
  `cart-sync-mount.tsx` after load); and build-time switches compared imported constants, which the minifier does not
  fold across modules (now `process.env.NEXT_PUBLIC_*` inline in the switch).
- Result: `/` 164.1, `/shop` 180.0, product 178.1, `/workshops` 179.0, `/cart` 179.9 KB gz; CI measured `/shop` 180.0
  as OVER (a few bytes above), so the bell's switch got the same inline-env fix: `/` 164.0, `/shop` 179.8, product
  177.9, `/workshops` 178.8, `/cart` 179.8 KB gz. **Headroom on `/shop` is 0.2 KB**; next: inline env in every remaining `AUTH_MODE`/`DATA_MODE` switch (bell, push, header) to win it back.
- Guards: `apps/web/test/cart-pill-lazy.test.ts`, `apps/web/test/storefront-next-tier.test.ts`.

## Budget incident 2026-11-16: one extra chunk on every page

- After the real-API QA fixes: `/shop` 180.4 and `/cart` 180.3 KB gz, every page one script more than at `16a693c`
  (179.9 / 179.8). The modules themselves grew by 81 bytes; Turbopack split the lazy-import loader stubs into a
  chunk of their own (342 B gz).
- Found by building `16a693c` in a worktree and bisecting the merge file by file. Two new import edges each caused
  the split on their own: `lib/service-views.ts` importing `@mechdost/shared/time` (the past-hours helper), and a new
  module `lib/avatar-mark.ts` imported by the header's account link. Neither alone fixed it, which hid the cause.
- Fix: `hourHasStarted` uses `Intl` beside `istDate` in `service-views.ts`; `avatarMark` lives in
  `demo/session-state.ts` (already in the header bundle). Result back to `/` 164.1, `/shop` 179.9, `/cart` 179.8 KB gz.
- Lesson: on this graph a new import edge into the layout or home graph can cost a whole chunk; measure
  ("Measure" above) before merging any change that adds a module or an import to code reachable from the layout or
  home, and compare the chunk count, not only the size. Guards: `apps/web/test/bugfix-qa-pass2.test.ts`
  (first-load chunk guards).

## Budget incident 2026-11-16 (night): feature merges

After merging the logo, closable panels, refunds, quotes, coupons and shop staff work, `/shop` measured 185.7, product
183.9, `/workshops` 184.6, `/cart` 185.6 KB gz (budget 180). Causes and fixes:

- The header logo used `next/image`, which pulled its client code (~5.5 KB gz) into every page without another
  image. Fixed with a plain `<img>` for the vector logo (decisions 2026-11-16; guard `test/brand-assets.test.ts`).
- `PanelDismiss` (Escape closes panels, mounted on every page) imported its logic statically (~0.6 KB gz). Fixed: the
  logic lives in `lib/panel-dismiss-runtime.ts`, loaded on the first opener click or Escape (guard
  `test/panel-dismiss.test.ts`).

After: `/` 164.0, `/shop` 179.9, product 178.1, `/workshops` 178.9, `/cart` 179.8, compare 159.2 KB gz. **`/shop` has
0.1 KB of room**: the next addition to the shop first load needs a matching cut (candidates: lazy compare tray code,
the filter sheet).

## Budget incident 2026-11-22: audience pages, loader-stub chunk again

- After the `/business/garages` and `/business/fleets` pages, Turbopack again split the lazy-import loader stubs into
  a chunk of their own on every page (demo build: `/shop` 180.8 KB gz in 15 chunks, `/cart` 180.7 in 13). The new
  routes themselves are the trigger (reverting the header link alone left `/shop` at 180.4), so the fix is real
  headroom, not avoiding the trigger.
- **Win 1, precompiled messages (about 8.7 KB gz on `/shop` and `/cart`).** `createNextIntlPlugin` now sets
  `experimental.messages.precompile` for `packages/shared/src/i18n`: the locale JSON is compiled to a compact form at
  build time and `use-intl` uses its format-only runtime, so `@formatjs/icu-messageformat-parser` (5.3 KB), the
  skeleton parser (2 KB) and most of `intl-messageformat` (1.9 KB) leave every client bundle that formats a message.
  Consequences to keep in mind: (a) every message must be valid ICU, so the WhatsApp texts (`{{1}}` is Meta syntax)
  moved to `packages/shared/src/notify-templates/{en,hi}.json` (read by `whatsapp-meta.ts` and the admin card); (b) `t.raw()`
  and direct imports of the locale JSON return compiled messages, not strings: the demo labour promise passes
  `{days: '{days}'}` to `t()` instead of `raw`, and the policy editor's "start from the built-in text"
  (`lib/policy-view.ts`) turns compiled arguments back into `{name}`; the root error copy is plain text only.
- **Win 2, Hindi product text out of the first load (about 1.9 KB gz on `/shop`).** The demo shop's in-browser search
  needs `PRODUCT_HI`, but only after the page is up: `searchProducts` takes it as an option and `shop-browser.tsx`
  fetches `demo/i18n/hi-products` with `import()` on mount (Hindi queries match as soon as the chunk arrives, in
  practice before the first keystroke).
- Result (demo build, `measure-js.mjs`): `/` 164.9 (unchanged), `/shop` 180.8 to 170.2 (15 to 14 chunks), product page
  179.0 to 170.4, `/workshops` to 171.4, `/cart` 180.7 to 172.2 (13), compare 160.1, `/hi` 164.9. Every page that
  formats messages in the browser has 8 KB or more of room.
- Guard: `apps/web/test/budget-2026-11-22.test.ts`. Not run here: the Playwright suites (e2e, hindi-coverage).

## Budget incident 2026-11-22: cold renders (6 to 11.5 s, 36 s under a 6-way crawl)

Reported on the live site (real API mode): warm pages 0.3 to 1.2 s, but the first uncached render of `/hi/shop` took
10 to 11.5 s, a Castrol product page 10 s, `/hi/business/garages` about 6 s, and single product pages up to 36 s under
a 6-way parallel crawl.

**Measured (read-only, GET only, at most 2 in parallel, from outside the server; compressed like a browser):**

| Layer                                                 | Result                                                                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| API list / product / categories / suggest / recommend | 0.11 to 0.24 s warm, first calls 0.24 to 0.37 s (includes TLS); `Cache-Control: public, max-age=30`                 |
| Database, 242 live products                           | `EXPLAIN (ANALYZE, BUFFERS)` of the list query: execution 4.4 ms, planning 3.3 ms, all buffers hit, no big seq scan |
| `listCatalogue` / `getCatalogueProduct` wall time     | 114 to 366 ms from a PC (about 28 ms per round trip); the time is round trips, not plans                            |
| New database connection (TLS + SCRAM)                 | 450 to 510 ms from a PC; the pool drops connections after 20 idle seconds                                           |
| Web, never-rendered route (`X-Nextjs-Cache: MISS`)    | 0.24 to 0.27 s total; `/hi/shop` with unseen filters 0.25 to 0.55 s; product pages `STALE` served in 0.2 to 0.3 s   |
| Web, uncompressed download of the 760 KB shop HTML    | 0.9 to 5.6 s on the same page (transfer variance, not the server); compressed it is 87 KB and 0.3 s                 |

So at idle nothing is slow: the 6 to 36 s are not a slow query, a missing index or a slow API. **No migration 0081 was
needed or written** (nothing to index: 242 products, execution 4 ms). The slow renders happen on a **cold or loaded
web container** (512 MB, shared host: `docker stats` / instance type are queued as Q214) and have these code-level
contributors, all of which are cheap to remove:

1. **Every deploy empties the page cache.** ISR output lives in the web container's file system, so after each deploy
   the first visit to every shop and product page is a full render (API calls plus React render of up to 700 KB of
   HTML and flight data) and a crawler meets all of them at once. Fix: `apps/web/scripts/warm-cache.mjs` runs as the
   last deploy step, reads `sitemap.xml` and visits each page once, GET only, one page a second (about 180 API calls a
   minute, under the 240/min per-address limit), at most 8 minutes, never fails the deploy. Pages are served
   stale-while-revalidate afterwards, so warmed pages stay fast.
2. **Cold database connections.** `idle_timeout` is 20 s, so after any quiet period the next request paid a new TLS +
   SCRAM handshake (about 0.5 s from outside, less in the region). Fix: `keepPoolWarm` (packages/db) opens two
   connections at boot and pings them from the API (every 15 s then; every 4 minutes since the idle timeout became
   600 s, egress 2026-12-08).
3. **Sequential database round trips on the product page.** `getCatalogueProduct` ran place, product, variants,
   photos and part numbers one after the other (5 round trips). Now the place lookup runs with the product query, and
   variants, photos and part numbers run together (3 round trips). Same SQL, same results (catalogue tests green).
4. **One rate-limit bucket for all server-side renders** (a risk, not yet proven in the logs): the website server calls
   the API by its public address, so every render shares one 240/min bucket; a cold crawl can get 429s that surface
   as error pages. Queued as Q215; the warm-up is paced to stay inside it.

Known and left alone (no measured cost at idle): the product page fetches the product, then the related list (one
cached call; a waterfall of one); `ranked` computes each product's offer before the page is cut (4.4 ms at 242 products,
revisit past about 5,000 products: cut the page first for `newest`); the shop HTML carries each card twice (HTML plus
flight data, 87 KB compressed); page and fetch revalidate stay at 30 to 60 s because there is no tag refresh on
price, stock or shop-status changes yet (a longer window needs that wiring and a decision first).

**Diagnostic kept:** `packages/db/scripts/explain-catalogue.ts` (`pnpm --filter @mechdost/db exec tsx
scripts/explain-catalogue.ts [--plans]`, `ENV_FILE=…` for another `.env`) times the storefront queries and prints
their plans; SELECT only, never prints the database URL.

Tests: `packages/db/test/keep-pool-warm.test.ts`, `apps/web/test/warm-cache.test.ts`, the existing
`packages/db/test/catalogue*.test.ts` (78) for the query change, `apps/web/test/catalogue-api-source.test.ts` (cache
revalidate and tags). Not measured here: a production "after" (nothing was deployed); after the next deploy, repeat
`curl -w` on `/hi/shop`, a product page and `/hi/business/garages` right after the warm-up step finishes.

## Photo byte cache (2026-11-24)

`GET /v1/product-photos/{id}/{width}` keeps the bytes of approved photos in an in-process LRU (`apps/api/src/photos/byte-cache.ts`, `PHOTO_CACHE_MB`, default 64, max 128, 0 = off) so repeat views and crawlers do not cost Supabase egress (free plan about 5 GB/month). Browsers already cache a year (`immutable`); this covers new visitors. Rules: approved photos only; no previews, no errors; evicted on remove/reject; hit and miss return identical bytes and headers; any cache failure falls back to Storage. A hit/miss summary line (`photo_cache`) is logged every 500 lookups. **Memory math:** WebP variants are about 10 to 40 KB (320), 30 to 90 KB (640), 100 to 300 KB (1600); 64 MB holds roughly 600 to 2,000 photos. Buffers live outside the V8 heap, so the cost is RSS: Node baseline about 150 to 200 MB + 64 MB cache + request buffers (uploads up to 8 MB, a few at once) stays under the new `mem_limit: 448m` (was 384m). The other containers have their own limits: web 512m, redis 96m, srh 160m, caddy 128m, worker 256m; check `docker stats` and `free -h` after deploy and set `PHOTO_CACHE_MB=32` if the host is short.

## Budget note: shopping personalisation phases 2 and 3 (2026-11-26)

Every personal piece is lazy or server-rendered: pages import only `RecentlyViewedLazy` (React.lazy); the list, its
storage, the signed-in sync and the suggestion tracker are one chunk loaded after hydration; cards come from the
`recentCards` server action; "Similar options" is a Server Component; the shop's Back restore is `import()`ed after
mount (`lib/list-place-runtime.ts`). Demo build, `measure-js.mjs` (one build, port 3147): `/` 169.8, `/shop` 179.3,
product pages 179.0 (castrol and tyre), `/cart` 178.6, `/workshops` 176.1, compare 164.2, `/hi` 169.8 KB gz, all
under 180. Before (lead's figures for main at 05228a49): `/shop` ~178.6, product ~178.4. So `/shop` +0.7 and product
+0.6 KB (the lazy wrapper, the restore effect and a chunk-split stub). **Headroom now 0.7 KB on `/shop` and 1.0 KB on
product pages.** Guard: `apps/web/test/personalisation.test.ts`.

## Garage list reads in a fixed number of queries (2026-11-29)

- `GET /v1/me/garage` took four 504s (10 s) for a customer with several vehicles: `listGarage` ran the whole single-vehicle read once per vehicle in sequence (73 queries for six vehicles). It now loads catalogue, overrides, latest checks, papers, lead days, history (jobs, lines, owner logs), readings, reminder state and last reading for all vehicles together (`loadGarageInputs` in `packages/db/src/repo/garage-read.ts`, `loadCataloguesFor` in `garage-common.ts`): 12 queries however many vehicles, every one on an existing index (`vehicle_part_checks_latest_idx`, `vehicle_papers_vehicle_kind_uq`, `vehicle_service_logs_vehicle_idx`, `vehicle_odometer_log_vehicle_idx`, `service_requests(vehicle_id)`, `garage_reminder_state` PK). The single-vehicle page uses the same loader. Test: `packages/db/test/garage-list.test.ts` (answer equals the per-vehicle read; query count bound).
- Web (2026-11-29): the page now reads every vehicle with ONE call, `GET /v1/me/garage/full` (`listGarageFull`, same batched loader, queries one by one), instead of the list plus N full reads; a load slower than 8 s shows "Still loading… / Try again" instead of an endless skeleton.

## Product page LCP picture (2026-12-02, audit batch A)

The first gallery picture has `fetchpriority="high"` and `sizes` equal to its column (`(min-width: 1024px) 620px,
(min-width: 768px) 45vw, 90vw`). Phones above about 1.7 DPR still load the 1600 px file (stored sizes 320/640/1600);
a middle size is Q-IMG-1. An optional list on a page ("related products") must never fail the page: a failed list call
leaves the section out (`loadApiProductPage`, live 500s under a burst 2026-12-02).

## Budget incident 2026-12-03: cold demo code in the storefront first load

- CI's "JS budget" step (job "Browser suites (demo mode)", demo build: no `NEXT_PUBLIC_DATA_MODE`) failed by bytes:
  `/shop` 180.0, `/cart` 179.9, product page 179.1 KB gz. Cause (analyze diff, `next experimental-analyze --output`):
  Turbopack keeps every export of a module any page uses, and first-load islands imported whole modules for one
  function each: the cart pill, add-to-cart button and session hooks pulled all of `demo/store.ts` (orders, routing,
  delivery codes, service requests, plus `order-rules`, `ids`, `state/reasons`); the product page's review form pulled
  `partner-store.ts` and with it the workshop list; the cart pulled every Hindi content table for product names; every
  page carried the admin site-config writers; the demo shop shipped the whole demo catalogue.
- Fix (behaviour unchanged, except that a demo-shop filter used before the catalogue chunk arrives keeps the previous
  list until it does): `demo/cart-store.ts` holds the storage primitives (one cache, one listener set) and the
  cart, `store.ts` keeps orders/requests and re-exports the cart; reviews in `demo/review-store.ts`; admin writers in
  `demo/site-config-admin.ts` (`site-config.ts` keeps the readers and `writeSiteConfig`); the cart reads names from
  `demo/i18n/product-name.ts`; the demo shop gets its first results from the server (`demoFirst`, the same plain
  search the browser runs) and loads `demo/catalogue.ts` with `import()` after the page; the home partner space reads
  `useHydrated` from the cart core.
- Result (demo build, `measure-js.mjs`, before → after): `/` 171.2 → 167.9, `/shop` 179.9 → 172.1, product pages
  179.0 → 171.2, compare 163.0 → 159.6, `/workshops` 175.6 → 172.2, `/cart` 179.8 → 174.5, `/hi` 171.2 → 167.9 KB gz.
- API build (what customers get; analyzed, not measured): the storefront first load no longer carries `store.ts`,
  `partner-store.ts`, `workshops.ts` or (on `/shop`) `catalogue.ts`. Still there, follow-up: `/cart` imports the demo
  catalogue and `hi-products` for its demo path in both builds; the session hooks carry the seeded demo accounts.
- Guard: `apps/web/test/first-load-demo-split.test.ts` walks the static imports (type-only erased, `import()` lazy) from
  the first-load islands and fails when one reaches a cold module (`store.ts`, `partner-store.ts`, `workshops.ts`,
  `site-config-admin.ts`, `i18n/hi.ts`, `i18n/localize.ts`; `shop-browser` must not reach `catalogue.ts`). Add a new
  first-load island to its list.

## Report-only rows in the JS budget check (2026-12-04, order-placed receipt)

`apps/web/scripts/measure-js.mjs` also measures `/checkout` and the order page (`/orders/{code}?new=1`) as report-only
rows: printed, never failing the run. Both were over 180 KB gz before the receipt (HEAD 1cba631e, demo build: 192.9 and
224.2) and had never been measured; with the receipt they are 193.5 (+0.6, the tap arm) and 227.7 (+3.5, the receipt
card, which the order views import statically so it paints with the page without a layout shift). The receipt's motion
and sound engine (1.6 KB gz) loads only after the tap. The trim is queued as Q-RCPT-1; when a page is back under the
budget, move it from `REPORT_ONLY` to the gated list.

**Small touches 5B + 6B (2026-12-05, branch design/shake-menu-motion):** measured with `measure-js.mjs` on demo builds
of the design/upgrade tip (c8212c99) and the branch, same machine: every budget page's first load unchanged (`/`
167.9, `/shop` 172.2, product pages 171.3, compare 159.7, `/workshops` 172.3, `/cart` 174.6, `/hi` 167.9 KB gz);
"later" chunks (prefetched after load) +0.4-0.5 KB, most likely the prefetched `/login` route, whose
sign-in form now imports `lib/shake` (not split per chunk; the measurement is signed out, so the account-menu panel is
not fetched). Report-only `/checkout` 194.1 → 194.2 (the failed-payment
shake is imported when the payment window opens, not with the page); order page 229.1 unchanged. The menu motion is
CSS only; the header gained one prop.

## Checkout and order page under the budget (2026-12-05, Q-RCPT-1)

Founder (2026-12-05): "u can slim the checkout and order pages if it doesnt remove any of its functionality". Found by
diffing each route's initial modules (`next experimental-analyze --output`, sum of `chunk_parts` of non-async chunk
groups) against `/` and `/cart`. Fixes, behaviour unchanged:

- **Order page:** `order-again-core.ts` imported two numbers from `@mechdost/shared/cart-api` and with them the whole Zod
  runtime (about 20 KB gz): the limits and drop reasons now live in `@mechdost/shared/cart-limits` (re-exported by
  `cart-api`). `PERSON_CANCEL_REASONS` moved to `state/reasons.ts` (re-exported by the barrel), so the cancel form no
  longer loads every machine. The page picks its view with an inline `process.env.NEXT_PUBLIC_DATA_MODE === 'api'`, so
  each build ships one view (the imported `DATA_MODE` constant is not folded; learning L233); the unused view leaves a
  stub of a few bytes plus its static imports, so keep `order-view-api.tsx`'s static imports light. The API delivery
  block is lazy like the demo one (fetched only for a part with a delivery block). The demo view reads the session from
  `session-state.ts`, and the demo-only shop ranking loads on the Simulate tap.
- **Checkout:** the demo order book (`demo/store.ts`, `placeDemoOrder`) loads with `import()` after `armReceipt()`
  (warmed on the first focus inside the form; the coin re-check, the order and the redemption run together with no
  await between them; a failed chunk shows `checkout.cod_unavailable` and re-enables the button). `findAccount` moved
  to `session-state.ts`; demo coins use the `cart-store` storage; build modes are inline. The empty-cart view is its
  own chunk, shown only for a really empty cart; until the browser cart is read a skeleton holds the place (before,
  the server HTML said "Your cart is empty" for a full cart until hydration).
- **Cart, checkout, order page:** Hindi product names live in `demo/i18n/hi-product-names.ts`; `hi-products.ts` keeps
  the specs and highlights and merges the names back (`PRODUCT_HI` unchanged for search and product pages).
- **Result (demo build, `measure-js.mjs`, before c8212c99 → after; page KB gz, + later KB):** `/checkout` 194.1 (+223.0)
  → 177.4 (+234.0); order page 229.1 (+306.2) → 175.6 (+345.5); `/cart` 174.6 → 172.5; `/`, `/hi` 167.9, `/shop` 172.2,
  product pages 171.3, compare 159.7, `/workshops` 172.3–172.4 unchanged. Page + later together still drop (checkout
  417.1 → 411.4, order page 535.3 → 521.1): the later column grows because the measured visits are an empty cart (the
  empty-cart chunk) and an order this browser does not hold, and chunk boundaries moved.
- **Both rows are now gated** (`REPORT_ONLY` is empty). Guard: `apps/web/test/first-load-demo-split.test.ts` § "checkout
  and order page first load stay light" (no demo order book, `session.ts` or Hindi tables from the checkout; no Zod
  entry or state barrel from either order view; the inline view switch).

## Budget note: cart motion (2026-12-05, founder picks 1B and 2B)

Measured with `apps/web/scripts/measure-js.mjs` on demo builds of merge/small-touches (ee375e0b) and
design/cart-motion-v2 (ad77897b), same machine (KB gz, first load): `/` 167.9 → 168.8, `/shop` 172.2 → 173.1, product
pages 171.3 → 172.3, compare 159.7 → 160.7, `/workshops` 172.3 → 173.0, `/cart` 174.6 → 175.4, `/hi` 167.9 → 168.8;
report-only `/checkout` 194.2 → 195.0, order page 229.1 → 229.8. What rides in the first load is the landing clock and
badge rule (`lib/cart-motion.ts`), `motionOn()` (`lib/motion.ts`, now also reached from the header cart and the
add-to-cart island) and a few lines in those two islands; the flight engine (`lib/cart-fly.ts`) loads with `import()`
on the press (warmed on `pointerdown`). Guard: `apps/web/test/cart-motion.test.ts`.

## Database egress (2026-12-08)

The free Supabase plan's 5 GB egress ran out. Almost all of it was the shared pooler (~600 MB/day): 72M of the 79M rows
the database ever returned were `pg_type` reads on new connections (fixed first, commit 7c5ce277: pooled connections
idle 600 s / live 1 h instead of 20 s, about 23,000 fewer reconnects a day). About 250 MB/day remained. Evidence: the
live `pg_stat_statements` (cumulative since 2026-10-31). Rules from now on: **a poll that usually finds nothing costs
one plain read** (a one-column `exists` with the same predicate as its claim, no transaction); **a backstop timer slows
down only while its LISTEN wake-up is ready**; **a read returns only the columns its caller uses, in the page
language**.

Estimates per day at the current tick rates (the worker has run 24/7 only since early December, so the cumulative
averages understate today's rate). Bytes are wire estimates: postgres.js sends unnamed statements behind the
transaction pooler, so every statement also returns its row description.

| Change                                                                                                                                                                                 | Statements/day before → after          | Bytes/day before → after (est.)                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------- |
| Live relay: one `liveRelayDue` read decides an idle pass (was wipe claim + ping claim + lag read); backstop 1 s → 5 s while LISTEN is ready (`apps/api/src/backstop.ts`)               | 259k → 17k (+ real wake-ups)           | ~52 MB → ~3 MB                                              |
| Notification dispatcher: `hasClaimableOutbox` before the claim, an idle tick is 1 statement (was begin + `set_config(statement_timeout)` + claim UPDATE + commit); the tick stays 2 s  | 173k → 43k                             | ~22 MB → ~5 MB                                              |
| WhatsApp reply loop: `whatsAppAiRepliesDue` first (was stale read + claim transaction); backstop 3 s → 10 s (new questions are still answered at once through the bridge's kick)       | 115k → 9k                              | ~19 MB → ~1 MB                                              |
| WhatsApp bridge: `hasInboundWhatsApp` first (was begin + locking select + commit); backstop 2 s → 10 s while LISTEN is ready                                                           | 130k → 9k                              | ~9 MB → ~1 MB                                               |
| `keepPoolWarm`: every 4 min (was 15 s; the idle timeout is 600 s now)                                                                                                                  | 11.5k → 0.7k                           | ~0.8 MB → ~0.05 MB                                          |
| PostHog forwarder: every 30 s (was 10 s); every event is still read once                                                                                                               | 8.6k → 2.9k idle reads                 | ~2.6 MB → ~0.9 MB                                           |
| Catalogue cards: explicit columns in the page language (was `pg.*, ph.*, rv.*`: both languages of every text plus the mixed order's helper columns), ~55k card rows a day              | same                                   | ~90 MB → ~55–60 MB (about −35 %; Hindi is 3 bytes a letter) |
| Product page: `spec` minus the private keys in SQL (`fitment` alone is hundreds of vehicles); description and compatibility in the page language                                       | same                                   | −3 to −10 MB (depends on imported fitment)                  |
| City id by code cached 5 min per process (`cityIdByCode`, used by every catalogue read)                                                                                                | ~5k → ~600                             | ~0.8 MB → ~0.1 MB; one round trip less per listing          |
| Segment names for the facet chips cached 5 min (forgotten on a staff edit); public category and segment lists with counts kept 60 s per process (their public cache was already 5 min) | ~2.5k → at most ~3k, usually far fewer | small; less CPU per home and shop render                    |

Total: roughly **100–130 MB/day less** of the ~250 MB/day, most of it from the polls. Same results: every gate uses its
claim's own predicate (shared SQL fragments; tests compare gate and claim on the same rows), and card and product texts
are pinned against the old both-language rule (`localized`) in `packages/db/test/catalogue-egress.test.ts`.
Founder-visible timing: live pings and WhatsApp messages still arrive on the NOTIFY at once; only the backstops (a
missed wake-up, a lapsed lease, the second wipe pass, a reply retry) can now take up to 5–10 s instead of 1–3 s, and
only while LISTEN is up. Notifications (email, WhatsApp, push) keep their 2 s tick; PostHog gets events up to 30 s
later.

Checked and left as they are: the 30 s and 60 s sweeps (shop accept timer, workshop timer, roadside, delivery offers,
reservations, unpaid orders, refunds, data exports) are each one small read when idle, and their timer precision is
visible to shops and customers. `set_config` per transaction: the 930k calls were the dispatcher's local
`statement_timeout` (same count as its claims), now skipped on idle ticks and kept when work is claimed (incident
2026-11-16); `setActor` runs only in business writes whose triggers need it. Not done yet (needs the query texts from
`pg_stat_statements` to pick targets safely): settings, content blocks, notification templates, `rsa_city_settings`
and storage bucket reads, and a NOTIFY trigger on `notification_outbox` (would let the dispatcher tick every 15 s).
**Measure after deploy:** snapshot `pg_stat_statements`, compare calls and rows a day later, and read the Supabase
egress graph.

Tests: `packages/db/test/catalogue-egress.test.ts`, `notify.test.ts` (idle check), `support-bridge.test.ts` (idle run),
`keep-pool-warm.test.ts`; `apps/api/test/live.test.ts` (idle pass; gate agrees with the claims), `whatsapp.test.ts`
(dispatcher idle tick), `whatsapp-autoreply.test.ts` (idle run), `backstop.test.ts`, `catalogue-segments.test.ts`
(lists served from the instance).

### Public response cache (egress pass 3, 2026-12-08)

Evidence (founder, live): ~2,000 API requests an hour even at 4–6 AM; in 10 minutes 58 `/v1/catalogue/products`
(~350/hour, the "with ranked as (…)" listing, ~49 wide rows a call, the biggest remaining database cost) and ~10–13 each
of `/v1/content*`, `/v1/workshops`, `/v1/site/*`, `/v1/roadside/city`, `/v1/recommendations`, `/v1/company`,
`/v1/ustaad-access`: almost all of it the website re-rendering pages for crawlers, its data cache refreshing each answer
about once a minute.

**API side** (`apps/api/src/cache/`, `middleware/public-cache.ts`): public anonymous GETs are kept in the server's own
Redis (the `redis` container through `srh`, the same `UPSTASH_REDIS_REST_*` settings as the rate limits; never the
Upstash service), keyed by policy + path + the handler's own query parameters (sorted, defaults filled, unknown ones
dropped so random parameters cannot fill Redis; a repeated parameter is not cached), so locale, city, PIN, cursor and
search words each get their own entry. Only 200 JSON answers without `private`/`no-store`, at most 512 KB, stored gzip.
**Never** for a signed-in request, `Authorization: Bearer <JWT>` (Firebase ID tokens; the emulator's unsigned ones
too): signed-in callers always reach the handler. Any other Authorization value cannot be a session and the public
handlers ignore it, so it gets the public answer (a junk header cannot force misses). The API reads no cookies (a test
checks the source). Coordinates in `/v1/workshops` are rounded to 3 decimals (about 110 m) in the key and in the
handler alike, so a phone's GPS does not make one entry per metre. A hit skips the route's own per-IP limit (the global
per-IP limit before it still counts): the route limits protect the database, which a hit does not touch. `X-Cache: HIT | MISS | BYPASS` on every cached route. Checkout quotes are POSTs and
never pass through it (`quoteInternal` reads the database live; test `public-cache-price.test.ts`).

| Endpoint                                                                   | TTL (s) | Tag             | Browser `Cache-Control` (unchanged)      |
| -------------------------------------------------------------------------- | ------- | --------------- | ---------------------------------------- |
| `GET /v1/catalogue/products` (listing, search, filters)                    | 120     | `catalogue`     | `max-age=30, stale-while-revalidate=120` |
| `GET /v1/catalogue/products/{slug}`                                        | 120     | `catalogue`     | same                                     |
| `GET /v1/catalogue/categories`, `/v1/catalogue/segments`                   | 300     | `catalogue`     | `max-age=300, swr=600`                   |
| `GET /v1/search/suggest`                                                   | 120     | `catalogue`     | `max-age=60, swr=120`                    |
| `GET /v1/recommendations`                                                  | 300     | `catalogue`     | `max-age=300, swr=600`                   |
| `GET /v1/content`, `/v1/content/policies/{key}`                            | 300     | `content`       | `max-age=60, s-maxage=300, swr=600`      |
| `GET /v1/site/home-layout`, `search-destinations`, `motion`; `/v1/company` | 300     | `site`          | same                                     |
| `GET /v1/roadside/city`                                                    | 300     | `roadside`      | `max-age=60`                             |
| `GET /v1/workshops` (nearby), `/v1/workshops/{slug}`                       | 120     | `workshops`     | `max-age=30, swr=120`                    |
| `GET /v1/ustaad-access`                                                    | 60      | `ustaad-access` | `max-age=30`                             |

**Tag invalidation** by version counters: every entry stores the versions of its tags read _before_ its handler ran; a
write `INCR`s the versions of the tags it can change, so every older entry stops matching at once (a write during a
read wins). The write middleware runs on every mutating route (webhooks too) after the handler, for any status but 4xx,
and awaits the bump before the answer leaves, so the writer's next read (and every shopper's) is fresh. Every mutating
route must match a rule in `WRITE_RULES` (`public-cache-rules.ts`), with tags or explicitly none;
`test/public-cache-rules.test.ts` builds the whole app and fails on any unclassified route.

| Write path                                                                                                                                                | Tags cleared             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| `/v1/admin/settings/*` (motion switches, labour promise, mechanic price, fees …)                                                                          | all                      |
| `/v1/admin/catalogue/*` (products, variants, categories, brands, groups, photo upload/approve/reject), `/v1/admin/prices/*`, `/v1/admin/price-requests/*` | `catalogue`              |
| `/v1/admin/shops/*` (pause, suspend), `/v1/admin/recommendation-rules/*`, `/v1/admin/coupons/*`, `/v1/admin/orders/*` (reject, reroute: stock)            | `catalogue`              |
| `/v1/shop/*` (stock, prices, offers, photos, hours, busy, orders, CSV; not team/staff), `/v1/shops/{id}/inventory*`, `/v1/shop-onboarding/*`              | `catalogue`              |
| `/v1/orders*`, `/v1/payments/*`, `/webhooks/razorpay` (stock holds)                                                                                       | `catalogue`              |
| `/v1/quotes/{code}/accept` (places an order: stock), `/v1/admin/refunds/*` (a refund decision can restore stock); found by the stock guard below          | `catalogue`              |
| `/v1/admin/reviews/*`, `/v1/my-reviews*`, `/v1/admin/pincodes*`, `/v1/admin/pincode-areas*`, partner approvals and invites, agreements                    | `catalogue`, `workshops` |
| `/v1/admin/content/*`                                                                                                                                     | `content`                |
| `/v1/admin/site/*`, `/v1/admin/company`                                                                                                                   | `site`                   |
| `/v1/admin/workshops*`, `/v1/admin/workshop-changes*`, `/v1/workshop/*` (profile, hours, home service, slots)                                             | `workshops`              |
| `/v1/admin/roadside/*`, `/v1/workshop/roadside/*`                                                                                                         | `roadside`               |
| `/v1/admin/ustaad/settings*`                                                                                                                              | `ustaad-access`          |
| Worker sweeps: stock holds released, unpaid online orders expired, ended shop pauses resumed (`cache/from-config.ts`)                                     | `catalogue`              |
| Everything else (own account, carts, events, support, requests, the Mechanic Network, staff tools)                                                        | none (listed explicitly) |

**Stock guard** (review 2026-12-08): the same test also finds, mechanically, every route that moves stock: functions
in `packages/db/src` and `apps/api/src` that update/insert/delete `shopInventory`, then every function calling one of
them, transitively; any mutating route handler calling one of those must clear `catalogue`. It found the quote accept
(acceptQuoteOffer → placeOrder → reserveStock) and the refund decisions, which the first version had listed as "none".

**TTL-only writers** (no invalidation reaches the cache; changes show within the TTL, at most 120 s for catalogue,
300 s for the rest): the CLI importers (`db:import:*`), `pnpm db:prices:import`, the seed scripts and any manual SQL —
they run from the repo machine, which cannot reach the server's private Redis; also the in-process 5-minute segment
name lookup (`vehicle-segments.ts`) and the network access mode's 10 s in-process cache. About the window the
website's own cache already had. A price at checkout is always computed live.

**Safety:** Redis errors or a reply slower than 250 ms mark it down for 15 s and the in-process copy takes over (TTL
capped at 30 s, 300 entries); a request never fails because of the cache. An unreadable entry is a miss (`badEntries`),
not "Redis down". Single flight per key in a process, joined only by a request that saw the same tag versions (one that
saw a newer version never takes an older run's answer).

**Lost bumps** (review 2026-12-08): a bump that cannot reach Redis stays pending in the process, and while anything is
pending that process neither serves from nor stores into Redis (in-process copies only); the pending bumps are replayed
before its next Redis read, after its next invalidation, and every 5 s in the worker (which makes no reads). Every API
and worker process also bumps every tag once at start, so bumps held by a slot that a blue/green switch stopped, or by
a crashed worker, are delivered by its successor. **Residual bound:** an entry can outlive a write only if the writing
process dies while Redis is unreachable and no process starts afterwards; then it is stale for at most its TTL (120 s
catalogue, 300 s others).

**Redis memory** (review 2026-12-08): Redis is 64 MB with `noeviction` and also holds the rate-limit counters (which
fail closed), so the cache is fenced three ways: each process keeps at most `PUBLIC_CACHE_REDIS_MB` (default 8) of
live entries, each counted with ~100 bytes of Redis overhead on top of key and value; nothing is stored while Redis
reports `used_memory` above 40 MB (INFO read through a constant EVAL script at most every 15 s); entries over 512 KB are
never stored. A separate cache Redis with `allkeys-lru` was considered and not built: the API speaks to Redis through
`srh` (REST), so it would need a second `srh` container (160 MB limit) on a 1.9 GB server.

With the shared cache on, the per-process 60 s copies of the category/segment lists and search suggestions are skipped
(they would hand a just-cleared cache up to 60 s old data to store). Switch: `PUBLIC_CACHE=off`. Metrics: one
`public_cache` log line every 500 lookups (`hits`, `misses`, `shared`, `bypass`, `stored`, `overBudget`, `overMemory`,
`redisErrors`, `badEntries`, `memoryMode`, `pendingBumps`, `redisBytes`, `redisUsedMemory`); `public_cache_redis_down`
when it falls back.

**Website side:** the public sources already used the data cache with tags (`next: { revalidate, tags }`, server-side
only; no JS budget change). Now the API also refreshes the website after every classified write (`/api/revalidate`,
`REVALIDATE_SECRET`, batched 500 ms): tags `catalogue` (expires at once, `{ expire: 0 }`, so no stale price),
`workshops`, `roadside-city`, `ustaad-access`, plus the earlier `content`, `site-layout`, `company` (served stale while
refreshing). The content, site and company routes keep refreshing their own website tags themselves (precisely, at
once), so the cache layer refreshes none for them, and for a settings write it leaves out `site-layout` (the settings
route sends it on a motion switch): no duplicate calls. The call goes to `WEB_INTERNAL_URL`
(`http://web-internal:3000`, a compose alias of both website slots) so the secret header never passes Caddy, its log
or a future page rate limit; Caddy's log also drops `X-Revalidate-Secret` should a call ever go through it. The website
ignores tags it does not know (an API one release ahead) and refreshes the known ones. Because of all that the catalogue
listing and the workshop page moved from 30 s to 60 s. Signed-in fetches stay `no-store`
(`apps/web/test/public-fetch-cache.test.ts`).

**Expected savings** (to be measured with `pg_stat_statements` and the `public_cache` hit ratio a day after deploy):
site furniture, content, company, roadside, network access, categories, segments, workshops and recommendations are
refreshed by the website about once a minute each; the API now answers 4 of 5 of those refreshes (TTL 300 s) or 1 of 2
(120 s) from Redis: **about 60–80 % fewer database reads** for those routes. The catalogue listing and product page
depend on how often crawlers repeat a URL within 2 minutes; with the website's own refresh halved (30 → 60 s) and both
website slots, browser pickers and crawlers sharing one copy, expect **about 30–60 % fewer listing queries** (~100–200 an
hour instead of ~350). Together roughly a third to a half of the remaining public-read egress. Next lever if bots
dominate: the scraper block in Caddy (`docs/runbooks/traffic.md`).

Tests: `apps/api/test/public-cache.test.ts` (keys, TTLs, hit/miss, invalidation, a write during a read, single flight,
Redis down/slow, replayed bumps, byte budget, signed-in bypass, errors and private answers never stored),
`public-cache-rules.test.ts` (every write route classified, read policies, no cookie readers),
`public-cache-price.test.ts` (real app + PGlite: a price change shows on the next anonymous read; checkout not cached);
`apps/web/test/public-fetch-cache.test.ts`, `admin-tier2.test.ts` (revalidation tags and profiles),
`catalogue-api-source.test.ts`, `caddy-bot-rules.test.ts`.

### Idle catalogue reads (2026-12-15)

Evidence (founder, Supabase `pg_stat_statements` since the project began on 8 Dec): about 27,000 catalogue list queries
("with ranked as ...") returned about 787,000 rows, the largest real data reader, and the API logged a steady ~240
`GET /v1/catalogue/products` an hour day and night with very few visitors (a 48-product answer is ~55 KB).

**Cause (from the code; production logs were not read):** (1) Docker's web health check fetched `/` every 5 s (the
compose override), so the home page's 60 s cache expired and rebuilt once a minute for ever; (2) the outage watchdog
(every 2 min) probes `/`, `/hi` and `/shop` the same way; (3) every catalogue fetch had `revalidate: 60`. The home page's
"Browse our product range" reads a pool of 96 products (two pages of 48) per language, so each rebuild refetched both
pages: `/` 2 a minute, `/hi` 2 per 2 min, `/shop` 1 per 2 min is about 210 to 240 an hour, matching the API log. About
half of those missed the API's 120 s cache, giving the ~160 queries an hour in `pg_stat_statements`.

**Cut at the source:** the web container health check calls `/api/health` (renders nothing, calls nothing; the database is
proven by the API's `/ready`, `select 1` cached 5 s, unchanged); `CATALOGUE_REVALIDATE_S = 600` for catalogue lists, one
product and "did you mean" (categories, segments, recommendations stay 300). The Docker health check no longer proves a page renders; `release.sh` still requests `/` from Caddy's network before every switch (a page that 500s aborts the release) and the watchdog probes `/`, `/hi`, `/shop`. The home page itself still rebuilds each
minute (the product mix rotates per minute, from the cached pool, with no API call).

**Why 10 minutes is safe.** Every API write that changes what these show clears the `catalogue` tag in the API cache and
the website (`WRITE_RULES`, guarded by `test/public-cache-rules.test.ts`, which fails on any mutating route without a
rule): admin price (`/admin/prices`), shop price approval (`/admin/price-requests`), listing on/off and stock
(`/v1/shop`, `/v1/shops/:id/inventory`), admin block (`/admin/catalogue`, `/admin/shops`), product edit and photos
(`/admin/catalogue`), sell-on-order and other settings (`/admin/settings`, all tags), coupons, shop paused or suspended
(`/admin/shops`), orders and payments (stock). The worker clears the tag for what nobody asks for: stock holds and unpaid
orders, pauses with an end date, pending shops going live, and (new) **a shop's busy time ending** (`busyEndedBetween`,
every 60 s, no write happens when it ends). The catalogue importers and the `db:*` scripts write outside the API: run
`pnpm ops:purge-cache` after them (the importers print a reminder), otherwise the change shows within ~10 minutes.
Follow-ups (2026-12-16): the website refresh (`revalidate.ts`) checks the answer and retries twice in the background (2 s, 10 s) without holding the admin's request; the busy sweep reads the database's `now()` and its first look reaches 5 minutes back; a 503 BUSY from the list API is retried once in `api-source.ts` after its `Retry-After`, only inside the page's 3 s limit; remembered Mechanic Network lists belong to the signed-in account (`bindSocialOwner`) and are cleared at sign-out. A per-IP cap on heavy reads is a documented follow-up (the global cap of 4 already protects the pool). Gaps left on purpose: admin vehicle edits (`/admin/vehicles`, rule NONE) and a revalidate call that fails (best effort,
3 s) show within 10 minutes; while two web slots run during a release only one hears the call.

**A shown price is never what is charged.** Cart and checkout quote from the database (never the cache), and placing the
order requires `expectedTotalPaise` to equal the re-priced total, else 409 `PRICE_CHANGED` (`packages/db/src/repo/checkout.ts`,
test `checkout.test.ts`). A stale card can only cause a "the total changed" step, never a wrong charge.

**Expected effect** (arithmetic): list calls from web to API ~240/h become about 2 pages x 2 languages + 1 shop list per
10 min = 30/h (sitemap adds up to ~10/h at most hourly), so ~5,760/day become ~720 to 960/day. Database queries ~160/h
(3,860/day) become ~30 to 40/h (720 to 960/day). At ~1.15 KB a row (55 KB / 48) and ~29 rows a query the list reader was about
130 MB/day; it becomes about 25 to 30 MB/day. **Check a day after release:** `pg_stat_statements` delta of the "with ranked
as" statements over 24 h (expect < 1,000 calls), API log `GET /v1/catalogue/products` count per hour (expect ~30), and
Supabase Reports > egress. A rise points at a new automatic caller; look at what hits `/` or `/shop` without a visitor.

### Burst of list reads, 2026-12-15 (slow API 17:05 to 17:37 IST)

Evidence (coordinator): the server was 93 % idle and Postgres logged no errors, yet p95 reached 9 s with one 504 and one `/ready` 503. The API log showed bursts of ~20 `GET /v1/catalogue/products` within a second, each 2 to 4 s; list queries average 100 to 190 ms of database time (max 21 s) and the API pool has 10 connections, so the burst held every connection and `/ready` and every other read waited. On live, one visit to /shop plus six scrolls made 87 `_rsc` requests, nearly all viewport prefetches (24 product pages, each category link; filter, brand, sort and paging links multiply it).

- **Why single flight did not help:** the public cache shares one run per _identical_ key (`PublicCache.serve`, key = policy + path + normalised query). The burst was ~20 _different_ requests (filters, sort, cursor), so each ran its own query.
- **Web (`lib/intent-link.ts`, `components/site/intent-prefetch.tsx`):** every site link (`LocalLink`, header, footer, mobile tab bar, home tiles, compare tray, recommendations) has `prefetch={false}` and `data-prefetch="intent"`; one global listener prefetches a link once when the pointer arrives, a finger touches or the keyboard focuses it (not with data saver). Clicks still feel instant. The shop's category chips, sort and "Show more" are plain links with handlers and never prefetched. Same visit (`prefetch-count.shots.ts`, local build with the audit mock, whose /shop shows ~12 cards, so far fewer than live's 87): **before 24 at 390 and 75 at 1440, after 7 at both** (login, cart, privacy: the account, cart and consent links, not yet on intent).
- **API (`concurrency-limit.ts`):** at most 4 heavy list reads at once per process (`HEAVY_READS_MAX`, pool 10), the rest wait in order up to 8 s (`HEAVY_READS_MAX_WAIT_MS`, under the 10 s request deadline) and then get 503 `BUSY` with `Retry-After: 2`; the work of a waiter that gave up never starts. Applied to `GET /v1/catalogue/products`. Pool settings unchanged.
- **`/ready`:** still one `select 1` through the request pool, 2 s, cached 5 s. When heavy reads are running or waiting in this process a first timeout gets one more try (`busy` in `createDbHealth`), so a ping stuck behind our own queued work is not an outage; with nothing heavy in flight a timeout counts at once, and a real outage (nothing answers) fails both tries, 2 s later at most. With the limit the pool can no longer be filled by lists, so this is the second line.
- **Tests:** `apps/api/test/heavy-reads.test.ts` (limiter order, peak, give-up, a 10-connection fake pool: without a limit 30 parallel queries make a simple read wait over 100 ms, with it the read and the health ping answer under 50 ms; the real route with 30 different requests keeps the peak at or under 4 and a simple read and `/ready` answer), `apps/web/test/intent-prefetch.test.ts`, `prefetch-count.shots.ts`.
- **The list query itself (proposal only, not run):** the production database was not reachable through the Supabase tool at the time, so no EXPLAIN ANALYZE was run. Reading `listCatalogue` (`packages/db/src/repo/catalogue.ts`): the `ranked` CTE computes, for every visible product (about 1,200), the offer lateral plus three correlated subqueries on `product_variants` (`mrp_from`, `mrp_varies`, `size_count`) before the sort and the `limit`; the first page also runs the segment facet count over the same filters. Cheaper plan without a migration: move the three variant subqueries out of `ranked` into the final select after `pg` (they feed only the 49 returned rows, not the sort or filters). Likely index check for a human: `product_variants (product_id) where status = 'active'`. Run `explain (analyze, buffers)` on the `mixed` default (home pool and /shop landing) and a `q` search first.

## JS budget, 2026-12-10 (checkout)

The combined release of 2026-12-09 put `/checkout` at 182.4 KB gz (CI, demo build). Fix, same behaviour: the submit path
(`checkout-submit.ts`), the business fields, the Coins choice, the demo catalogue pricing (`use-cart-pricing.ts`, demo
mode only) and the order page's `ReceiptCard` are lazy chunks with skeletons that keep their place. Result: `/checkout`
175.7, `/orders/...?new=1` 176.7 KB gz. **Run the JS budget locally ("Measure" above)
before pushing merges that touch checkout, cart or the order page.**

## Lighter shop pages (2026-12-20)

Founder approved "Faster shop pages". Measured on a production build of `main` against the live API (`NEXT_PUBLIC_DATA_MODE=api`, port 3917, no sign-in build, so no wishlist hearts), 24 cards per page, `curl`, gzip level 9:

| Page                 | HTML raw before → after    | gzip before → after      |
| -------------------- | -------------------------- | ------------------------ |
| /shop                | 794,870 → 540,283 B (-32%) | 81,129 → 63,768 B (-21%) |
| /hi/shop             | 902,146 → 632,457 B (-30%) | 90,273 → 73,006 B (-19%) |
| /shop?category=tyres | 788,795 → 526,610 B (-33%) | 75,693 → 61,009 B (-19%) |
| /shop?q=castrol      | 752,210 → 547,269 B (-27%) | 68,713 → 59,130 B (-14%) |

Live site today (with sign-in build): /shop 800,026 raw, 77,885 gzip, /hi/shop 921,176 / 90,326. First-load JS of /shop: 698,123 → 704,745 B raw, 221,893 → 223,727 B gzip (+1.8 KB gz for the lazy popover and the seamless-loading rules; budget unchanged in kind). Brotli was not measured (the local server does not compress with it).

What made it heavy: each card carried its ⓘ quick-details popover as a hidden, fully rendered element tree: about 4.5 KB in the HTML plus 3.3 KB in the flight payload, per card (24 cards ≈ 190 KB raw). The HTML also repeats everything in the flight payload, which is why raw sizes are far above what travels (gzip) — the 850 KB figure is the raw size.

Change: `ProductInfoButton` (server) now passes only a slim `CardInfo` (`lib/catalogue/card-info.ts`, under 700 B of JSON per card, guarded by `test/card-info.test.ts`) to the client island `ProductInfoPopover`, which builds the popover on first pointer-down / focus / touch (or a held click for assistive tech) and then uses the native Popover API as before (light dismiss, Esc, focus return; focus moves to the close button on open). Same look, copy, ids, `data-track="product_info_<slug>"`. Behaviour difference: the ⓘ now needs JavaScript (before hydration it does nothing; the cart and wishlist buttons already behave that way).

Not done (measured, small gain on the wire): the per-card label strings of the cart, compare and wishlist buttons (about 1.5 KB of flight data per card, near-free after gzip), and the 10-entry `srcSet` of each picture. Candidates if raw size matters again.

## Service types (2026-12-20)

Public read `GET /v1/service-types?locale=` is cached 60 s under tag `workshops` (policy `service-types` in `apps/api/src/cache/public-cache-rules.ts`); `/v1/admin/service-types` writes clear that tag and the website's `workshops` tag. The Home row is server-rendered links (no client code). The Workshops tab block is server-rendered too (tiles, sheets for every service, both vehicle classes; CSS `data-vehicle` / `[data-only]` shows one) with a single small client controller; client files import `service-types-core.ts`, never `service-types.ts` (Zod). Measured (demo build, gzip): `/workshops` 178.3 → 179.3 KB, Home 176.8 → 176.8 KB.

## PIN delivery check and shop filters: page JS (2026-12-21)

Both ship as a button plus lazy chunks (`delivery-panel`, `shop-filter-dialog`), so the first-load JS grows by the two buttons only. Measured with `scripts/measure-js.mjs` on a production build with `API_UI_PREVIEW=1` (shows the buttons on demo data; their weight is then in the numbers) - see the table in `docs/progress.md` (2026-12-21). `/shop` and the cart had under 1 KB of headroom, so the browser never parses the refine filters (they come with the server render) and the dialog is fetched on first press or on pointer/focus. The delivery box reserves its height (8.5 rem) so nothing shifts when a remembered PIN answers. New server-side work: one grouped read (`brandFacets`) on the first page of a listing, indexed (`brands`, `products.brand_id`).

## PageSpeed fixes (2026-12-21)

Hero image `fetchPriority="high"`; header cart, sign-in and consent policy links prefetch on intent only (home post-load JS 55.3 → 4.8 KB gz; first-load page JS unchanged: / 177.1 → 177.2, /shop 179.5 → 179.6, product 179.8, cart 179.9 KB gz); zod runs jitless in the browser so the CSP never logs an eval error (`lib/zod-jitless.ts`). Skipped items and reasons: decisions.md "2026-12-21 – PageSpeed fixes (founder)".

## Budget headroom (2026-12-21, release r7 failed the JS gate at 180.0)

The r7 release added only ~0.1 KB; the pages were already at 179.5 to 179.9 (demo build, `API_UI_PREVIEW=1`), so CI's slightly larger gzip tipped product pages and `/cart` to 180.0. Cuts, same behaviour (the bundler keeps every export of an imported module, so the split has to be physical, not a tree-shake hope): `LocalReviews` (demo-only reviews form) behind `local-reviews-lazy.tsx` (product pages -2.0); `localizeProduct` moved to `demo/i18n/localize-product.ts` and the `PRODUCT_HI` re-export dropped from `hi.ts`, so a page that localises no product (the workshop finder) no longer carries the Hindi product text (`/workshops` -3.4); the cart's slug-only legacy-line upgrade imports the demo catalogue only when such a line exists, categories come from `demo/categories.ts` (`/cart` -5.2); `customerAllowed` read side split into `demo/customer-blocks-check.ts` for the header session (all pages -0.3). Result (local, KB gz): `/` 176.9, `/shop` 179.3, product 177.6, `/workshops` 175.9, `/cart` 174.7, `/checkout` 179.1, orders 179.3, compare 166.0. **`/shop` and orders have 0.7 KB of room**: next candidates are the demo order view's secondary parts and the shop browser's demo path (both demo-only code).

## Hindi font without a jump (2026-12-22)

CI's first run of the real-sign-in browser suites failed on the Hindi product page at 390 px: layout shift 0.1327 (limit in that spec 0.02). **Cause:** the Hindi web font arrives after the first paint; the device's own Hindi font has other letter widths, so when the web font takes over, the **privacy card** (fixed at the bottom, first visit only) wraps to one line more or less (380 → 398 px) and its policy link jumps to another line. The product page itself moves 0.0003 to 0.005. The card has painted with the page since 2026-11-30; neither release of 2026-12-22 changed it, and the `@fontsource` bump only concerns the API's PDF bills.

Measured before the fix, first visit, font held back (0.0000 with Android's own Noto Sans Devanagari, which is the same font):

| Phone width | Windows' Nirmala UI | Linux's FreeSans (CI) |
| ----------- | ------------------- | --------------------- |
| 360         | 0.1205              | 0.0120                |
| 390         | 0.0100              | 0.1297                |
| 412         | 0.1527              | 0.1255                |
| 430         | 0.1277              | 0.0047                |

Live site, 412 px, Windows, one load each: `/hi` 0.1318, `/hi/shop` 0.1318, `/hi/workshops` 0.1335, each time the same card.

**Fix (CSS only, no download, no JS):** `hindi-font.css` scales the device's font to the web font's width (`size-adjust` per weight, computed by shaping all 14,279 Hindi strings of `hi.json` with HarfBuzz) and keeps its line height (`ascent-override`, `descent-override`). Nirmala UI 91.54 / 89.1 / 91.98 %, FreeSans 103.91 / 102.07 / 105.37 % (400 / 600 / 700). After, same method: at most 0.0042 with Nirmala UI at nine widths from 320 to 440 px (0.0006 at 360, 0.0004 at 412) and at most 0.0086 with FreeSans at seven widths (emulated on Windows with the font file Ubuntu packages). Script files: the same total size to the byte; CSS +32 B gz.

**Not covered:** iPhone and Mac (Kohinoor Devanagari) and Samsung's own Hindi font: their metrics are not published and no device was at hand, so no numbers were guessed; a first visit there can still see the card change by a line (its buttons do not move, they are anchored to the bottom). **Next step, tried but not shipped:** ask for the font early on `/hi` pages only, from our own trimmed file (400 to 700, Devanagari block: 120 → 73 KB, every word of `hi.json` set the same). With the present 120 KB file an early request took the shift to 0.0000 on fast 4G whatever the device's font, and cost 0.1 to 0.3 s of LCP on slow 4G; the smaller file still has to be measured.

**Test:** `e2e/product-page.spec.ts` "a late Hindi font moves nothing" holds the font back at 360, 390 and 412 px and also fails when the machine's own Hindi font has no matched stand-in. A new device font needs its own faces, with measured numbers.

## Code of every page (2026-12-23, room for Next.js 16.5)

Next.js 16.5.3 adds 1.7 to 1.8 KB gz to every page and 2.5 to the order page (measured on the untouched tree: `/shop` 181.5, orders 182.1), so the room had to come first. The header and the other islands of the locale layout are on **every** page, and half of what they shipped was for someone else. Same behaviour, each part moved to its own module (the bundler keeps every export of a module any page uses):

| What every page carried                                                                    | Now                                                                                                                                     |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| the reader of the whole demo site config, for one text in the announcement bar             | `demo/site-content.ts` (one text); cart, checkout and orders read `demo/site-settings.ts`; the admin editor keeps `demo/site-config.ts` |
| the growth report's metric names, funnel and period maths, for the UTM codes               | `@mechdost/shared/first-touch` (UTM codes only); `growth.ts` stays in the lazy engagement chunk and re-exports it                       |
| the mechanic's level chip, its card loading and the level colours                          | `mechanic-chip.tsx` is a check; `mechanic-chip-view.tsx` is fetched for a mechanic only (the slot is reserved by CSS as before)         |
| "Your partner space" copy and application rules, for the account's partner kinds           | `lib/partner-kinds.ts`; `partner-space.ts` re-exports it                                                                                |
| the partner suspension store, because two small islands shared a file with the header text | `hide-if-suspended.tsx`, `setting-value.tsx`                                                                                            |

Order page: "Order again" (finished orders only; an empty line of the button's height, 44 px, holds its place) and the demo's "next update" button are their own chunks, in the demo and the API view.

Page's own JS, KB gz (`measure-js.mjs`, demo build with `API_UI_PREVIEW=1`, local):

| Page                                                  | Before (16.4.6) | After the cuts (16.4.6) | With `next` 16.5.3 and `next-intl` 4.17.4 |
| ----------------------------------------------------- | --------------- | ----------------------- | ----------------------------------------- |
| `/`, `/hi`                                            | 177.3           | 175.5                   | 176.7                                     |
| `/shop` (with and without filters, English and Hindi) | 179.7           | 175.0                   | 177.0                                     |
| product pages                                         | 178.0           | 174.0                   | 176.0                                     |
| `/compare`                                            | 166.3           | 161.5                   | 162.8                                     |
| `/workshops`                                          | 176.3           | 172.2                   | 174.0                                     |
| `/cart`                                               | 175.0           | 171.5                   | 173.4                                     |
| `/checkout`                                           | 179.4           | 175.4                   | 177.2                                     |
| order page                                            | 179.6           | ~174.4                  | 176.1                                     |

Highest page: 177.2 (`/checkout`). The `~` figure comes from the quick tool (same method, constant offset), not from `measure-js.mjs`. `next-intl` 4.17.4 is 0.5 to 0.7 KB of the last column on pages that format messages in the browser. One script file fewer on every page.

"Later" (fetched after the page) grew by 0.6 to 2.0 KB, and by 4.1 on `/workshops`, bumps included: part of the weight moved there, the rest is gone. **Kept:** 16.5's new default `turbopackMinifyBeforeChunking`; switching it off would save 0.1 to 0.2 KB a page after these cuts, not worth an experimental flag.

**2026-12-26, the checkout grew by 1 KB without one new line in it.** On `feat/admin-usability-2` `/checkout` weighed 179.8 KB gz, on main 178.8. Compared module by module (source maps of both builds): the same modules, nothing of the
admin. Turbopack decides anew at every build which common modules share a file, from how many pages **and lazily loaded parts** use them. Main keeps the checkout's own code and next-intl, money, coins and format together (18.8 KB); this
branch had one more lazily loaded admin part that uses the common ones, and the bundler cut that file in two (10.2 + 9.6 KB), which compresses worse. The two halves of Analytics are no longer both loaded on demand; **whether that brings the one file
back is measured with the next build** (`/checkout` has 8 files of its own on main, 48.7 KB). If it does not, or for more room, the setting made for this is `experimental.turbopackChunking.priorityRoutes` in `next.config.ts` (merge more eagerly for named
routes, at the cost of requests elsewhere); it needs a measurement of all twelve pages before it is used.

**2026-12-23, checkout sign-in step and kept form (spec 03).** `/checkout` 178.6 KB gz (local, `API_UI_PREVIEW=1`; 177.2 in the table above), every other page as in the table (at most 0.1 more). It was 179.0 for a day; then the receipt's arm moved into the submit path and the Coins words load with the balance. The added code is what must run before the fields are drawn: reading what was typed earlier, and the check whether to show the step. The step itself is its own chunk, fetched by signed-out visitors of the real build only. `/checkout` is the page with the least room (limit 179.4 agreed for this change, budget 180): the next addition there needs a cut first.

**2026-12-24, links report (spec 12 "Links report").** The privacy-choice logic of the landing link lives in the chunk that loads after the page, the order event in the checkout's submit chunk, the admin tab in its own. Main (`e9391f978`) and the branch built and weighed in one tree (demo build, `API_UI_PREVIEW=1`): all twelve pages the same, `/checkout` 178.6 and 178.7 (221,781 and 221,791 bytes: 10 more), "later" 0.2 to 0.3 KB more on every page. On the build customers get (the gate, measured after the merge with `b56e725f8`): last two columns of the table in the next section, every page the same as main within 0.1 KB.

**Guard:** `apps/web/test/first-load-demo-split.test.ts` § "the islands on every page carry only what every visitor needs" walks the static imports of each client island of the locale layout, header and footer, and fails when one reaches a module of the table above, or when a new island is missing from its list. The seeded demo accounts in `demo/session-state.ts` (about 1 KB) are the next candidate.

## The build customers get, measured (2026-12-24)

**Since stage 2 of the demo mode removal (2026-12-24) this table is the gate**: `e2e/js-budget.api.ts` with `playwright.js-budget.config.ts`, in CI in `web-real-mode` on the build that job makes anyway, blocking, same twelve addresses, same limit of 180 KB. The build is `NEXT_PUBLIC_DATA_MODE=api`, `NEXT_PUBLIC_AUTH_MODE=firebase`; the pretend API of the UI audit answers. A page that was not really weighed fails, so a 404 page or a shop without products is never taken for a small page. Each page has 30 seconds and its line is printed as soon as it is weighed, so a page that hangs is named. The demo build is measured the same way (`scripts/js-budget.mjs`, used by both) and only printed, until the demo is gone.

**Why it could block at once:** the plan asked for about a week of printed numbers first. The number does not wander: four runs on GitHub printed the same figures to the decimal for the same code (two before the checkout change, two after it), and a local run is at most 0.1 lower.

With the checkout sign-in step (`feat/checkout-signin-first-offer`), KB gz, local, the settings CI builds with:

| Page                     | Demo build (printed) | Real build (gate) | Real build of main `b56e725f8`, on GitHub | With the links report, local (2026-12-25) | With push after the sign-in and the repeated SMS send, local (2026-12-25) |
| ------------------------ | -------------------- | ----------------- | ----------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------- |
| `/`, `/hi`               | 176.8                | 177.6             | 177.7                                     | 177.6                                     | 177.8                                                                     |
| `/shop` (all three rows) | 177.0                | 176.8             | 176.8                                     | 176.7                                     | 176.9                                                                     |
| product page             | 176.0                | 176.9             | 176.9                                     | 176.9                                     | 177.1                                                                     |
| product page with sizes  | 176.0                | 176.9             | 176.9                                     | 176.9                                     | 177.1                                                                     |
| `/compare`               | 162.8                | 162.3             | 162.4                                     | 162.3                                     | 162.5                                                                     |
| `/workshops`             | 174.2                | 175.0             | 175.1                                     | 175.0                                     | 175.2                                                                     |
| `/cart` (empty)          | 173.4                | 172.9             | 173.0                                     | 172.9                                     | 173.1                                                                     |
| `/checkout` (empty cart) | 178.6                | **178.5**         | 178.6                                     | **178.5**                                 | **178.8**                                                                 |
| order page (signed out)  | 176.2                | 175.0             | 175.1                                     | 175.0                                     | 175.2                                                                     |

With the WhatsApp tab (`feat/whatsapp-analytics` merged with main, 2026-12-25): main `8cb3d0c56` and the branch, built and weighed one after the other on one PC, are equal on all twelve pages (`/checkout` 178.8). Nine of the twelve addresses read 0.1 more than the last column on both, from main's commits after that table. The tab is a chunk of the admin only.

With the pop-up on the Workshops page (`feat/workshop-choose-dialog`, 2026-12-25, merged with the launch offer), KB gz, local: `/workshops` **176.4** (175.2 to 175.3 before), `/checkout` **178.9**, `/` and `/hi` 178.2 (178.1 before), `/shop` 177.0, product page 177.2, `/cart` 173.0, order page 175.4. What `/workshops` gained is the chips of the one picker and the small part that opens the pop-up and reads the address. The form with its vehicle picker, PIN field and draft is a chunk of its own that loads when a button is pressed, or when the pointer or the focus reaches one. Every page got two short lines: signing out and changing the account delete the kept form (a shared phone); and the fix that a lost connection is no error of the link prefetcher. `/checkout` also has the PIN field that says a failed lookup aloud and keeps the marked row in sight.

`/checkout` has the least room: 1.5 KB, 1.4 on GitHub, where every page weighs 0.1 more than here. **The gate's build has browser source maps on, like the image for customers** (`SENTRY_SOURCEMAPS=1`, review 2026-12-24): each script then ends with a line naming its map, 0.4 to 0.6 KB a page. Without it the same code weighs 178.1 on `/checkout`, here and on GitHub (runs of 2026-12-24; the demo build there: 178.7). The maps themselves never reach customers (`apps/web/Dockerfile` deletes them). With all of production's public keys in the build (`STATE_AUDIT_PUBLIC_KEYS=1`) every page is the same or up to 0.2 lighter, so CI's build is a fair stand-in. **The limit in the code is 180**, as it always was; 179.4 was only agreed as the most the checkout change might reach locally, and no check enforces it.

First measurement, before the checkout change:

Page's own JS, KB gz, local, next 16.5.3, first visit, signed out, empty cart (in brackets: loaded later, not in the budget):

| Page                     | Demo build (then the gate) | Real build     | Difference |
| ------------------------ | -------------------------- | -------------- | ---------- |
| `/`, `/hi`               | 176.7 (+5.7)               | 176.9 (+65.5)  | +0.2       |
| `/shop` (all three rows) | 177.0 (+20.8)              | 176.1 (+60.6)  | -0.9       |
| product page             | 176.0 (+8.8)               | 176.2 (+64.4)  | +0.2       |
| product page with sizes  | 176.0 (+8.8)               | 176.2 (+122.8) | +0.2       |
| `/compare`               | 162.8 (+1.8)               | 161.8 (+8.1)   | -1.0       |
| `/workshops`             | 174.0 (+310.4)             | 174.1 (+90.9)  | +0.1       |
| `/cart` (empty)          | 173.4 (+29.8)              | 172.4 (+30.4)  | -1.0       |
| `/checkout` (empty cart) | 177.2 (+43.0)              | 177.8 (+139.7) | +0.6       |
| order page (signed out)  | 176.1 (+19.9)              | 174.4 (+108.5) | -1.7       |

- **None of the twelve measured pages is over 180 on the real build.** The highest is `/checkout`, 177.8, which is also the page the demo table flatters most. This says nothing about the other pages: see the known gap below.
- The real build was made with made-up values for the public keys production sets (`STATE_AUDIT_PUBLIC_KEYS=1`: error reports, web push, Turnstile, map). Checked: the made-up error-report address is in the scripts of all twelve pages. Without the keys, as in CI, the own weight is the same within 0.2 KB, but "later" is smaller on `/` (11.2) because the notification sheet is not built in.
- **What the demo table hides is the "later" column.** In this measurement the real home page fetches about 60 KB more after it has loaded, `/checkout` about 97 and the order page about 89. Only `/` was traced; on the other pages the number also depends on what the pretend API puts on the page. On `/` most of it comes with the notification sheet: 54 KB of the 65.5 is there only when the push keys are set, and 31.9 KB of that is the Zod validation library, for every visitor, also those who are never shown the sheet. Not changed here; the first thing to look at if phones on slow networks matter.

### Known gap: pages the gate never looks at (2026-12-24)

The gate weighs twelve addresses. The independent review of this change weighed **all 58 prerendered English pages** of the real build with the same definition; repeated here on the builds already on disk, same result: **40 of 58 are over 180 KB**. The demo build is no better (35 of the 54 pages both builds have), so this is older than the change and nobody saw it, because no check covers these pages. Nothing was made lighter here; it is a decision (Q-DEMO-2). They are still outside the gate; CI prints the ones over 180 KB under its table on every run (`weighReadyPages`).

Page's own JS, KB gz, over plain HTTP without a browser (0.1 to 0.3 lower than the tables above). Pages that are rendered per request are not in it and were not weighed, except those of the gate: the admin console, the Mechanic Network, sign-in, the roadside and application status pages.

| Page                                                                                                                                                                               | Pages | Real build | Demo build        | Limit 180 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ---------- | ----------------- | --------- |
| `/garage`                                                                                                                                                                          | 1     | 277.6      | 277.7             | **over**  |
| `/partner/shop`, `/partner/shop/numbers`, `/partner/shop/orders`, `/partner/shop/profile`, `/partner/shop/stock`                                                                   | 5     | 277.0      | 276.8             | **over**  |
| `/account`                                                                                                                                                                         | 1     | 257.4      | 256.9             | **over**  |
| `/account/addresses`, `/account/coins`, `/account/orders`, `/account/payments`, `/account/profile`, `/account/quotes`, `/account/refunds`, `/account/services`, `/account/support` | 9     | 256.4      | 256.1             | **over**  |
| `/account/alerts`, `/account/notifications`, `/account/privacy`, `/account/wishlist`                                                                                               | 4     | 256.4      | not in this build | **over**  |
| `/partner/workshop`, `/partner/workshop/calendar`, `/partner/workshop/jobs`, `/partner/workshop/numbers`, `/partner/workshop/profile`                                              | 5     | 255.6      | 255.6             | **over**  |
| `/partner/delivery/profile`                                                                                                                                                        | 1     | 246.2      | 246.1             | **over**  |
| `/partners/apply/delivery_agent`, `/partners/apply/garage`, `/partners/apply/mechanic`, `/partners/apply/seller`                                                                   | 4     | 245.5      | 244.9             | **over**  |
| `/partner/delivery`, `/partner/delivery/history`, `/partner/delivery/jobs`                                                                                                         | 3     | 242.8      | 242.7             | **over**  |
| `/notifications`                                                                                                                                                                   | 1     | 225.6      | 404               | **over**  |
| `/mechanics`                                                                                                                                                                       | 1     | 219.2      | 219.2             | **over**  |
| `/partners/delivery-application`                                                                                                                                                   | 1     | 214.5      | 214.4             | **over**  |
| `/support/guest`                                                                                                                                                                   | 1     | 213.4      | 212.9             | **over**  |
| `/roadside`                                                                                                                                                                        | 1     | 198.1      | 198.1             | **over**  |
| `/partners/status`                                                                                                                                                                 | 1     | 187.0      | 186.9             | **over**  |
| `/quotes/new`                                                                                                                                                                      | 1     | 183.1      | 183.0             | **over**  |
| `/checkout`                                                                                                                                                                        | 1     | 177.5      | 176.9             |           |
| `/`                                                                                                                                                                                | 1     | 176.8      | 176.4             |           |
| `/workshops`                                                                                                                                                                       | 1     | 174.0      | 173.7             |           |
| `/partner/mechanic`                                                                                                                                                                | 1     | 172.8      | 172.6             |           |
| `/policies/community-rules`, `/policies/delivery`, `/policies/privacy`, `/policies/returns`, `/policies/service-terms`, `/terms`                                                   | 6     | 164.7      | 164.5             |           |
| `/offers`                                                                                                                                                                          | 1     | 163.8      | 163.6             |           |
| `/partners`                                                                                                                                                                        | 1     | 162.7      | 162.5             |           |
| `/raipur`                                                                                                                                                                          | 1     | 159.9      | 159.7             |           |
| `/business/fleets`, `/business/garages`, `/photo-credits`, `/policies/company`                                                                                                     | 4     | 158.8      | 158.6             |           |
| `/support` (only forwards to `/account/support`)                                                                                                                                   | 1     | 130.8      | 130.8             |           |
