# Signed-out speed pass — 2026-11-30

Live https://mechdost.com, signed out, first visit (no privacy choice stored), cache off. Two set-ups:
**390 px phone, 4G** (150 ms RTT, 1.6 Mbit/s down, 4× CPU slowdown) and **1440 px desktop** (no throttling).
Script: Playwright + Chrome DevTools Protocol, LCP/CLS/long tasks from `PerformanceObserver`, bytes from the network
log (all scripts fetched in the first 5 s, prefetches included, so "JS" here is larger than the 180 KB budget metric,
which counts only the page's own scripts — `apps/web/scripts/measure-js.mjs`). TBT = sum of long-task time over
50 ms. Times in ms.

Budgets (spec 16): LCP < 2 s on a phone over 4G, CLS < 0.05.

## Before (live, deploy 2a8c900d)

| Page                | Width  | TTFB | FCP  | LCP  | CLS   | TBT  | JS KB (all, on wire) | Notes       |
| ------------------- | ------ | ---- | ---- | ---- | ----- | ---- | -------------------- | ----------- |
| /                   | 390-4g | 262  | 2368 | 4436 | 0.078 | 2202 | 317.8                |             |
| /shop               | 390-4g | 252  | 1604 | 5368 | 0.078 | 1748 | 324.8                |             |
| /shop/servo-4t-zoom | 390-4g | 273  | 2428 | 4528 | 0.078 | 2425 | 336.2                |             |
| /cart               | 390-4g | 254  | 1840 | 3624 | 0.078 | 724  | 335                  |             |
| /workshops          | 390-4g | 848  | 2420 | 4720 | 0.078 | 2114 | 333.1                |             |
| /garage             | 390-4g | 271  | 5096 | 5096 | 0     | 1341 | 299.5                |             |
| /account            | 390-4g | 266  | 1464 | 3584 | 0.125 | 379  | 430.4                |             |
| /ustaad             | 390-4g | 252  | 3256 | 3276 | 0     | 600  | 356.8                | 404 /ustaad |
| /business/garages   | 390-4g | 263  | 1452 | 3436 | 0.078 | 687  | 332.3                |             |
| /business/fleets    | 390-4g | 261  | 1792 | 3760 | 0.078 | 795  | 312.4                |             |
| /hi                 | 390-4g | 269  | 4464 | 4464 | 0.069 | 5456 | 317.7                |             |
| /hi/shop            | 390-4g | 269  | 2304 | 7436 | 0.069 | 2845 | 324.5                |             |
| /                   | 1440   | 148  | 816  | 916  | 0.02  | 334  | 319.1                |             |
| /shop               | 1440   | 707  | 1240 | 1240 | 0.019 | 224  | 325.9                |             |
| /shop/servo-4t-zoom | 1440   | 151  | 584  | 768  | 0.019 | 136  | 337.3                |             |
| /cart               | 1440   | 174  | 544  | 712  | 0.019 | 12   | 451.7                |             |
| /workshops          | 1440   | 186  | 500  | 500  | 0.02  | 102  | 332                  |             |
| /garage             | 1440   | 155  | 1084 | 1084 | 0     | 118  | 298.2                |             |
| /account            | 1440   | 200  | 528  | 876  | 0.073 | 128  | 499.9                |             |
| /ustaad             | 1440   | 207  | 768  | 816  | 0     | 1    | 480.5                | 404 /ustaad |
| /business/garages   | 1440   | 182  | 460  | 460  | 0.019 | 43   | 384.9                |             |
| /business/fleets    | 1440   | 198  | 492  | 492  | 0.019 | 54   | 312.3                |             |
| /hi                 | 1440   | 166  | 1184 | 1184 | 0.035 | 837  | 319                  |             |
| /hi/shop            | 1440   | 287  | 976  | 1260 | 0.021 | 257  | 325.6                |             |

No console errors and no failing requests, except signed-out `/ustaad` (404 by design while the network is hidden
from signed-out visitors). No sideways scroll on any page at either width. No English found on `/hi` and
`/hi/shop` above the fold.

## What was wrong

1. **CLS 0.078 on every page at 390 px (0.073 at 1440)**, budget 0.05. One shift: the floating "Ask MechDost"
   button jumped 186–268 px up when the privacy banner opened. The banner opened only after hydration, and the
   button "rode above" it.
2. **LCP on phones = hydration time.** On a first visit the largest paint at 390 px was the privacy banner's text,
   which appeared only after all of the page's JS ran. LCP 3.4–5.4 s against a first paint of 1.4–2.4 s.
3. **`/account` CLS 0.125 (0.073 at 1440).** The 384 px loading block was swapped for the shorter signed-out card,
   pulling the footer up.

## Fixes

- **Banner paints with the page:** a pre-paint script in `<head>` (`lib/consent-init.ts`, same pattern as the
  theme script) marks `<html data-consent-open>` when this device has no valid choice. The banner is
  server-rendered for everyone, and CSS shows it only while that mark is set. Returning visitors never see it,
  not even for a frame (checked: its `display` is only ever `none`, then React removes it).
- **The assistant button steps aside (hidden) while the banner is open**, instead of moving. A hidden box is not a
  layout shift. That was already the expected behaviour in `e2e/consent.spec.ts`.
- **Signed-out account reserves the loading block's height** (`min-h-96`), so the footer stays put.

Tests: `test/consent-init.test.ts` (the script marks first visits, older notices, broken values and blocked storage,
and leaves a valid choice alone), `test/site-chrome-fit.test.ts` (launcher hidden, never moved, while the banner is
open; it failed on the old CSS), `test/account-signed-out-cls.test.ts`.

## After (local production build of the same code, demo data, same throttling)

| Page         | Width  | LCP before (live) | LCP after | CLS before | CLS after |
| ------------ | ------ | ----------------- | --------- | ---------- | --------- |
| /            | 390 4G | 4436              | 3348      | 0.078      | 0         |
| /shop        | 390 4G | 5368              | 1588      | 0.078      | 0         |
| product page | 390 4G | 4528              | 1852      | 0.078      | 0         |
| /account     | 390 4G | 3584              | 1412      | 0.125      | 0         |
| /garage      | 390 4G | 5096              | 896       | 0          | 0.001     |
| /            | 1440   | 916               | 704       | 0.020      | 0         |
| /shop        | 1440   | 1240              | 996       | 0.019      | 0         |
| /account     | 1440   | 876               | 292       | 0.073      | 0         |

The local server has no network distance and demo data (TTFB 15–340 ms against 150–850 ms live), so LCP after is
optimistic; the CLS results do not depend on that. Re-measure on live after deploy.

## Still open (not fixed in this pass)

- **Home `/` and `/hi` on phones: LCP 3.3–4.5 s and TBT 0.8–5.5 s** at 4× CPU. Long tasks up to 3.8 s on `/hi`
  (hydration of the home page). Needs a DevTools trace of the home hydration; next speed task.
- **Fonts:** the first font file is 118 KB (Latin + Devanagari subsets). Check whether the Devanagari face loads
  on English pages.
- **Script bytes:** 300–500 KB of JS on the wire in the first 5 s, prefetches included (`/account` and `/ustaad`
  the largest). The page's own JS budget (180 KB gz) was not re-measured here.

## Home page phone LCP follow-up (09:20–09:50 IST, trace + A/B, nothing shipped)

**Trace, live `/hi`, 390 px, Slow 4G, 4× CPU (Chrome DevTools, deploy before fb21819a):** LCP 3,036 ms, LCP
element = the hero `<h1 id="hero-title">` (text, not an image): TTFB 567 ms + **render delay 2,469 ms**. No
render-blocking requests (CSS is inlined). The document took 3,029 ms to arrive in full; LCP lands with it. CLS 0.069
was the assistant button (fixed by fb21819a).

**What the home HTML is made of** (`/hi`, 625 KB decoded, 110 KB gzip on the wire):

| Part                                                          | Decoded |
| ------------------------------------------------------------- | ------- |
| Inline `<style>` (`experimental.inlineCss`)                   | 163 KB  |
| The same CSS again inside the RSC payload (`18:T25155,…`)     | 152 KB  |
| Rest of the RSC payload (page tree, font CSS)                 | ~175 KB |
| Markup, SVG (36 KB), class attributes (51 KB), blur data URIs | ~135 KB |

The stylesheet has grown to 152 KB raw (22 KB br, 28 KB gzip); the `inlineCss` comment in `next.config.ts` still
says ~7 KB. With inlining, every page view carries it twice (≈55 KB of the 110 KB gzip HTML) and it is never cached.

**A/B of turning `inlineCss` off** (local production build, demo data, HTTP/1.1, 390 px, 150 ms / 1.6 Mbit/s, 4× CPU,
5 cold runs each, medians; script `scratchpad/speed/ab.mjs`, `ab2.mjs`):

| Build         | `/en` LCP | `/hi` LCP | `/en` HTML | CSS file | Warm 2nd page `/en/workshops` LCP / KB |
| ------------- | --------- | --------- | ---------- | -------- | -------------------------------------- |
| inline (live) | 2,928     | 3,648     | 107 KB     | —        | 1,440 / 432                            |
| external      | 3,296     | 3,132     | 52 KB      | 37 KB    | 1,800 / 464                            |

Runs vary by up to ±2 s on this PC (the same external build gave `/en` medians of 3,028 and 3,296; single runs
2.3–7.8 s), so the LCP difference is noise. The HTML halves, but neither the cold nor the warm second page got
measurably faster. **Not shipped:** no measured gain. Worth re-testing on live HTTP/2, where the separate CSS
request costs less, with more runs.

**Where the time actually goes:** first paint itself is late (FCP ≈ LCP, 2.3–3.6 s) while the main thread at 4× CPU
works through ~600 KB of HTML: the 163 KB inline style (parse + style recalc over a large DOM, DOMSize insight
flagged), ~330 KB of inline RSC scripts and hydration (TBT 0.8–1.4 s). Next steps, in order of expected effect:

1. **Cut the CSS itself** (152 KB raw): find the unused utility and component layers (garage, Ustaad, admin styles
   reaching every page?) and split route-specific CSS out of the global sheet. This helps both inline and external.
2. **Shrink the home RSC payload** (~175 KB besides CSS): check which client islands get props serialised
   (catalogue tiles, segment tiles, roadside band) and pass ids instead of whole objects.
3. **Fonts:** the first font file is 118 KB; the trace shows three font files on the critical chain (DM Sans,
   Manrope, Devanagari). Preload only the hero heading face; check the Devanagari subset on English pages.
4. **LegacyJavaScript** insight: 14 KB of polyfills; set a modern `browserslist`.
5. **ImageDelivery**: 54 KB wasted on hero images (sizes/quality).

## Stylesheet breakdown (2026-11-30, 11:35 IST)

Measured on a local `next build` (demo mode) of 5be17c1b. The global sheet (`globals.css`, inlined into every page) is
151,973 bytes raw:

| Part                                                   | Bytes   |
| ------------------------------------------------------ | ------- |
| `@layer utilities` (Tailwind classes used by any page) | 108,656 |
| of which plain rules                                   | 74,079  |
| of which `color-mix` fallbacks                         | 8,031   |
| of which breakpoints (760 / 1024 / 40rem / 600 px)     | ~14,000 |
| of which `hover:` variants                             | 4,921   |
| `@layer base`, `theme`, `components`, `properties`     | ~15,300 |
| dark theme tokens (media query + `data-theme`)         | ~5,200  |
| map popup / controls, shell rules, misc                | ~7,000  |

Route CSS is already split: `garage.css` loads only under `/garage` (31 KB chunk), MapLibre's CSS only with the map.
The global sheet is big because Tailwind v4 writes **one** utilities layer for every class used anywhere in the app
(storefront, account, garage, Ustaad, partner portals, admin), and every route gets all of it.

**Shipped:** Tailwind now scans only `apps/web/src` (`@import 'tailwindcss' source('../..')`). Before, it also scanned
`e2e/` fixtures and `test/` files. Saving is small (151,973 → 151,406 bytes, 567 bytes): the 4 classes dropped (`py-0`,
`after:inset-0`, `min-[480px]:not-sr-only`, `min-[560px]:not-sr-only`) are used nowhere in `src`. The scan stays
correct as tests grow.

**Not shipped (needs a planned change, not a quick fix):** splitting the utilities per area so storefront pages stop
carrying admin, portal and Ustaad classes. Options: a second Tailwind entry (`admin.css` / `portal.css` with
`source()` limited to those folders) imported in those route layouts, with the global sheet's `source()` excluding them
(`@source not`). Risk: a shared component used in both areas gets its classes only in one sheet; needs a class-overlap
check and the UI state audit on every area. Expected win: roughly a third to half of the 109 KB utilities layer on
storefront pages.

### CSS split per area — built, measured, not shipped (2026-11-30 afternoon)

**Built (kept as a patch, not merged):** `globals.css` left out the admin, partner and Ustaad folders (`@source not`)
and re-included the 6 area files a storefront route imports (found by walking the import graph from every storefront
route; a test kept that list in sync). The admin, partner and Ustaad layouts imported an `area-utilities.css` that
holds the utilities of the whole app after `globals.css`, so a page in those areas cascades exactly as with one sheet;
it also re-emits the theme variables those utilities read (the storefront sheet emits only the ones it uses: 18 would
have been missing, e.g. `--color-brass-text`, `--color-red-300`, `--container-sm`). The `@utility` blocks moved to a
`custom-utilities.css` imported by both sheets (output byte-identical, whitespace-insensitive compare).

**Visual:** 48 full-page screenshots (home, /hi, shop, workshops, account, garage, admin, admin orders, partner shop,
partner workshop, Ustaad, partner apply × 390/1440 × light/dark) were pixel-identical before and after.

|                                                     | Before                        | Split                         |
| --------------------------------------------------- | ----------------------------- | ----------------------------- |
| Storefront sheet (raw / gzip)                       | 151,406 / 26,242 B            | 117,590 / 21,250 B            |
| HTML `/` · `/hi` · `/shop` (raw, CSS inlined twice) | 707,729 · 749,943 · 1,379,159 | 639,041 · 681,255 · 1,310,471 |
| Extra sheet on admin, partner and Ustaad pages      | —                             | 124,941 / 20,621 B            |
| Phone LCP median, interleaved A/B, 8 runs each: `/` | 2,800 ms                      | 2,932 ms                      |
| `/hi`                                               | 3,618 ms                      | 4,748 ms                      |
| `/shop`                                             | 1,812 ms                      | 1,382 ms                      |

The LCP element is the same in both builds (the hero heading, painted at first paint); its time swings 1.3–3.9 s
within each build on this PC (another session was building at the same time), so the differences above are noise,
not an effect. **Decision: not shipped.** Storefront pages save about 5 KB gzip with no measurable LCP change, while
admin, partner and Ustaad pages (used on phones by mechanics and shop staff) would carry about 16 KB gzip more, and the
area list adds a maintenance rule. Worth revisiting only together with a change that removes the duplicate copy of
the CSS in the page data (the inlined sheet appears twice in every HTML response), which is where the bigger bytes are.

## CSS sent twice: `inlineCss` off (2026-11-30, evening)

**Cause.** `experimental.inlineCss` writes the global stylesheet into a `<style>` tag **and** keeps it in the RSC
payload for the client; the Next.js docs list this as a known limitation of the flag ("styles are duplicated on the
initial page load: once in `<style>` tags for SSR and once in the RSC payload"). With a ~150 KB sheet that is ~300 KB
raw (~55 KB gzip) per HTML response, never cached. Sources: [Next.js `inlineCss`](https://nextjs.org/docs/app/api-reference/next-config-js/inlineCss).

**Measured** (clean worktree of `73a4b8da`, two production builds served side by side, `next start` gzip, Chrome at
390 px, 150 ms RTT / 1.6 Mbit/s, 4× CPU; A and B interleaved, order alternating, **12 runs per page per build**,
medians; repeat = reload in the same context with the HTTP cache warm; script `C:/w/ab-css.mjs`, raw JSON kept with
the speed scripts):

| Page                 | HTML gzip inline → file | Cold LCP inline → file | Cold FCP inline → file | Repeat LCP    | Repeat KB | Pairs file faster |
| -------------------- | ----------------------- | ---------------------- | ---------------------- | ------------- | --------- | ----------------- |
| `/`                  | 111 → 56 KB             | 2,794 → 2,906          | 2,694 → 2,072          | 1,786 → 1,708 | 289 → 234 | 4/12              |
| `/hi`                | 117 → 62 KB             | **3,558 → 2,764**      | 3,558 → 2,764          | 1,072 → 942   | 294 → 278 | **10/12**         |
| `/shop`              | 123 → 69 KB             | 2,120 → 1,962          | 2,120 → 1,860          | 1,222 → 1,480 | 382 → 307 | 7/12              |
| product (Castrol 4T) | 92 → 37 KB              | 1,658 → 1,650          | 1,658 → 1,650          | 1,036 → 940   | 331 → 267 | 6/12              |

The CSS file is 152 KB raw / 27 KB gzip (+ a 1 KB route sheet), `Cache-Control: public, max-age=31536000, immutable`.
Reading: `/hi` is a clear win (10 of 12 pairs, −0.8 s); first paint is earlier on `/`, `/hi` and `/shop`; `/` LCP and
the product page are even (4/12 and 6/12 pairs are within noise); repeat visits always move fewer bytes. No page got
measurably worse. Screenshots of 7 pages × 390/1440 were byte-identical except the animated garage lamp (looked
identical). **Shipped:** `experimental.inlineCss` removed in `next.config.ts`. This supersedes the earlier "not
shipped" A/B above (5 non-interleaved runs, noise-limited). Next lever unchanged: shrink the RSC payload and the CSS itself.

## Speed round 2 (2026-11-30, 19:30–20:15 IST): new baseline, stars and hero tested, nothing shipped

**New baseline** (local production build of `ff566fa0`, demo data, `next start` gzip, HTTP/1.1, 390 px, 150 ms RTT /
1.6 Mbit/s, 4× CPU; 8 interleaved runs per page, medians). Since the CSS file shipped, phone LCP is **/ 1,678 ms,
/hi 2,210 ms, /shop 1,324 ms**. Only `/hi` is above the 2 s budget (spec 16). Local, so optimistic on the network side.

**What the home HTML is now** (`/`, 404 KB raw / 56 KB gzip): RSC flight data 208 KB (the page tree itself, sent once as
HTML and once as flight data: inherent to the App Router), inline SVG 92 KB, of which **70 rating stars = 46 KB**
(10 lucide SVGs per rating: a grey star plus a clipped coloured star, five times). On /shop: 302 stars = 197 KB of
1,057 KB raw.

**Stars as one CSS-masked element** (lucide star path as a repeating `mask`, gradient fill to `--n` stars + `--f` of
the next; same shape, colours and 2 px gap; built on branch `speed2`, commit 250a7281, with `test/star-rating.test.ts`).

| Page    | HTML raw       | HTML gzip      | Cold LCP before → stars | Pairs stars faster | Warm KB   |
| ------- | -------------- | -------------- | ----------------------- | ------------------ | --------- |
| `/`     | 404 → 326 KB   | 55.7 → 53.6 KB | 1,678 → 1,732           | 2/8                | 199 → 159 |
| `/hi`   | 447 → 369 KB   | 61.5 → 59.1 KB | 2,210 → 2,206           | 5/8                | 265 → 142 |
| `/shop` | 1,057 → 736 KB | 68.6 → 63.5 KB | 1,324 → 1,470           | 2/8                | 289 → 276 |

Repeated SVG compresses very well, so the wire saving is only 2–5 KB gzip and LCP did not move (2 of 8 and 5 of 8 pairs
are noise). **Not shipped** (rule: only measured wins). Worth revisiting for DOM size / memory on /shop if INP work
needs it; the branch is ready.

**Hero photo preload:** on phones the hero photo is below the copy and out of view, yet preloaded. Removing Next's
`preload` does not remove the preload: React 19 emits its own `<link rel=preload as=image>` for any eager image with a
`srcSet`, and a JSX `<link rel=preload media=…>` is turned into a React resource that **drops `media`** (both tags
were in the HTML). The only way out is `loading="lazy"` on the hero, which delays it on desktop where it is visible.
Not changed.

**Trace of `/hi`** (Chrome DevTools, same throttling): LCP 2,170 ms = TTFB 564 ms + render delay 1,606 ms. The
**render-blocking global CSS file** (152 KB raw, 27 KB gzip) took 1,135 ms on a cold visit (queued at 649 ms, sharing the
connection with the 62 KB HTML); RenderBlocking insight estimates −1,098 ms FCP/LCP if it did not block. Other insights:
ImageDelivery 17 KB, LegacyJavaScript 14 KB (both 0 ms LCP), DOMSize.

**Next lever (planned change, not a quick fix):** inline only the critical above-the-fold CSS of the storefront shell
and load the rest without blocking (or cut the sheet itself). Measure on the live server first: production uses
HTTP/2 and Brotli (22 KB) through Caddy, so the cold CSS cost there is lower than this HTTP/1.1 gzip test. Scripts and
raw data: `C:/w/ab-s.mjs`, `C:/w/ab-stars.json`.
