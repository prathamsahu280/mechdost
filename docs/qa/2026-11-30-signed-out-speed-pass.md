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
