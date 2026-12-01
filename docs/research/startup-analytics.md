# Startup growth analytics — what MechDost should watch in its first months

Research for the Admin → Analytics → **Growth** tab (founder, 2026-12-01: "in the analytics we also need analytics like
how many users visited the site vs how many users signed up for daily, day wise, weekly monthly etc u can research more
on common startup analytics"; add-on the same day: "you also need to show like retention rate and times and stuff like
that too so we can improve on the basis of that"; constraint: "make sure u don't slow the api down or increase any usage
cost"). Built in the same change; definitions here are the ones the code uses (`packages/shared/src/growth.ts`,
`packages/db/src/repo/growth-rollup.ts`).

## 1. Sources

- a16z, "16 Startup Metrics" and "16 More Startup Metrics" — bookings vs revenue, cohort retention, CAC, active users
  defined by the business action, not a page load. https://a16z.com/16-startup-metrics/ ·
  https://a16z.com/16-more-startup-metrics/
- a16z, "13 Metrics for Marketplace Companies" — GMV, take rate, liquidity (share of listings / requests that
  transact), supply and demand concentration, repeat rate, cohort GMV. https://a16z.com/13-metrics-for-marketplace-companies/
- Y Combinator Startup School, "How to measure your product" / "Key metrics" — pick one primary metric, measure weekly
  growth, retention curves that flatten mean product–market fit. https://www.ycombinator.com/library (Startup School
  library: "Startup Metrics", Gustaf Alströmer, "Growth for Startups").
- Sequoia, "Measuring product health" / "Retention" articles (Data Science at Sequoia) — DAU/MAU ("L28"), cohort
  retention curves, power-user curve. https://medium.com/sequoia-capital/selecting-the-right-user-metric-be3e5f3f2df4 ·
  https://medium.com/sequoia-capital/retention-cb2b3e8d4e1b
- Dave McClure, "Startup Metrics for Pirates: AARRR" (Acquisition, Activation, Retention, Referral, Revenue).
  https://www.slideshare.net/dmc500hats/startup-metrics-for-pirates-long-version
- Amplitude docs — retention analysis (N-day, unbounded / "on or after", bracket), stickiness.
  https://amplitude.com/docs/analytics/charts/retention-analysis
- Mixpanel docs — retention and the "active user" definition. https://docs.mixpanel.com/docs/reports/retention
- PostHog docs/blog — DAU/WAU/MAU, stickiness (DAU/MAU), lifecycle (new, returning, resurrecting, dormant).
  https://posthog.com/docs/product-analytics/stickiness · https://posthog.com/docs/product-analytics/lifecycle
- Google Analytics 4 — session = 30 minutes of inactivity ends a session; engaged session ≥ 10 s, or ≥ 2 page views,
  or a conversion; bounce = not engaged. https://support.google.com/analytics/answer/9191807 ·
  https://support.google.com/analytics/answer/12195621
- Lenny Rachitsky, "What is good retention" — consumer transactional products: ~25–30 % of buyers return in month 6 is
  "good"; marketplaces judge retention on the transacting action. https://www.lennysnewsletter.com/p/what-is-good-retention-issue-29

## 2. The metric set for a two-sided automotive marketplace (months 0–6)

Ordered by AARRR. "Visitor" = distinct `anonymous_id` (one browser profile) in the first-party event store; "user" =
a `users` row. All days are **IST calendar days** (`Asia/Kolkata`); weeks start **Monday IST**; months are IST calendar
months.

| Stage       | Metric                                  | Definition (as built)                                                                                                                                                              |
| ----------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Acquisition | Unique visitors                         | Distinct visitor ids with a `page_view` in the period (consented, non-bot, non-staff).                                                                                             |
|             | New vs returning visitors               | New = first `page_view` of that visitor in the 30 days before the day; returning = the rest.                                                                                       |
|             | Traffic source                          | First page view of a session: `utm_source` / `utm_medium` / `utm_campaign` when present, else the referrer host grouped into `direct`, `search`, `social`, `whatsapp`, `referral`. |
|             | Device                                  | `mobile` / `tablet` / `desktop` / `other`, read on the server from the User-Agent at ingest (no UA stored).                                                                        |
|             | Sign-ups                                | `users` rows created in the period (staff accounts excluded). Authoritative; not consent-dependent.                                                                                |
|             | Visitor → sign-up conversion            | Sign-ups ÷ unique visitors. **Biased upward** (see § 4: visitors are consented only).                                                                                              |
| Activation  | Activated users                         | Users whose **first** placed order (COD, or online and paid), **first** service booking, or **first** Mechanic Network post happened in the period.                                |
|             | Time to sign-up                         | Median seconds from a visitor's first page view (30-day lookback) to its web `auth_signup_completed`.                                                                              |
|             | Time to activate                        | Median hours from `users.created_at` to the first order / booking.                                                                                                                 |
| Engagement  | DAU / WAU / MAU (visitors)              | Distinct visitors on the day / rolling 7 / rolling 30 days ending that day.                                                                                                        |
|             | Active signed-in users                  | Distinct `user_id` on server events of the day (any action: order, booking, post, profile, sign-in).                                                                               |
|             | Stickiness                              | Average DAU ÷ MAU at the end of the range (consumer apps: 10–20 % normal, > 25 % very good).                                                                                       |
|             | Sessions                                | Events of one tab `session_id`, split again after 30 minutes without an event (GA4 rule).                                                                                          |
|             | Session duration                        | Last event − first event of the session + engaged seconds of the last page (from `page_engaged`); median and p75.                                                                  |
|             | Pages per session, bounce rate          | Page views ÷ sessions; bounce = a session with one page view and < 10 engaged seconds.                                                                                             |
|             | Time on page by section                 | Engaged (visible) seconds per page view from `page_engaged`, grouped by section (first path segment: shop, services, ustaad, garage, account, home …); median.                     |
| Retention   | Visitor retention D1/D7/D14/D30         | Of the visitors **new** on day C, the share seen again exactly on C+N (N-day retention, Amplitude "bracket" of one day). Weekly cohort rows = sums of their seven daily cohorts.   |
|             | User retention D1/D7/D14/D30            | Same for users by `created_at` day, active = any server event with their `user_id`.                                                                                                |
|             | Returning-user rate                     | Returning visitors ÷ visitors.                                                                                                                                                     |
|             | User churn (30 days)                    | Users active in the 30 days before the last 30 days and not active in the last 30 days, ÷ users active in that earlier window.                                                     |
|             | Repeat purchase rate, time to 2nd order | Customers whose 2nd order is in the period ÷ customers with a 1st order up to it; median days first → second order.                                                                |
|             | Mechanic Network retention              | Members active (any `ustaad_*` server event) D7/D30 after joining.                                                                                                                 |
| Revenue     | Orders, GMV, AOV                        | Already on the Overview tab (`analyticsDashboard`); not duplicated.                                                                                                                |
| Funnels     | Shopping                                | visit → product view → add to cart → checkout started → order (distinct visitors; the order step is orders), per device; the step with the largest drop is highlighted.            |
|             | Sign-up                                 | sign-in page view → code sent (`auth_code_sent kind=signup`) → code verified (`auth_code_verified`) → account created (`auth_signup_completed`), per device.                       |
|             | Checkout duration                       | Median seconds from `begin_checkout` to `purchase_submitted` of the same visitor on the day.                                                                                       |
| Network     | Members, new members, member DAU, posts | `ustaad_members` (status active), new by `created_at`, distinct members with an `ustaad_*` server event, `ustaad_posts` created.                                                   |

Marketplace extras already present elsewhere: offer acceptance and median time to accept (shops), workshop
time-to-propose (Overview and Workshops tabs) — these are MechDost's **liquidity** metrics (a16z).

## 3. What "good" looks like early (guidance shown as hints)

- Watch **weekly** growth of activated users, not page views (YC: 5–7 % week over week is strong early).
- A retention curve that **flattens** (D30 not drifting to zero) is the signal; a falling curve means fix the product
  before buying traffic.
- Conversion visit → sign-up of 2–5 % is typical for e-commerce; sign-up → first order inside 7 days matters more.
- Stickiness 10–20 % is normal for a purchase product (people need parts a few times a year); the Mechanic Network
  should aim higher (daily use).

## 4. Pitfalls and how the build handles them

1. **Consent (DPDP).** `POST /v1/events` stores nothing without analytics consent (decision "declines non-essential by
   default", spec 12 § consent). So visitors, sessions, funnels and time metrics count **consented visitors only**;
   sign-ups come from `users` and count everyone. Conversion is therefore over-stated by the share of visitors who chose
   "Essential only". The UI says so in the conversion hint. First-party analytics was not reclassified as essential —
   that would need a decision and a notice change (queued, Q-GROWTH-1).
2. **Bots.** Crawlers, headless browsers (our own Playwright CI), Lighthouse and link-preview fetchers are dropped at
   ingest by `isLikelyBotUserAgent` (shared/devices; empty UA = bot). They never reach the table, so no later filter
   is needed and storage is saved.
3. **Staff and testers.** Users holding any staff role are left out of sign-ups, activation and active users; visitor
   ids that ever completed a staff sign-in (`auth_signin_completed actor=staff`) are left out of visitor metrics.
   QA testers without a staff role are not identifiable yet (Q-GROWTH-2; default: staff only).
4. **IST boundaries.** Every bucket is `occurred_at at time zone 'Asia/Kolkata'`; a 23:59 IST event belongs to that
   day even though it is 18:29 UTC (tested).
5. **Double counting across devices.** A person on phone + laptop is two visitors (no identify yet; spec 12 "Not
   yet"). User metrics (sign-ups, activation, user retention) are per account and do not have this problem.
6. **Distinct counts do not add up.** Weekly and monthly unique visitors are computed as their own rows, never summed
   from days; DAU over a range is an average.
7. **Session = one tab.** The web keeps the session id in `sessionStorage`, so a new tab is a new session; the 30-minute
   rule splits long tabs.
8. **Small numbers.** Percentages on cohorts under 20 people are shown greyed ("too few to judge").

## 5. Cost and performance (founder constraint 2026-12-01)

- **No new request on any customer path.** New web events ride the existing batched `POST /v1/events` (≤ 20 per 5 s,
  flushed on hide); `page_engaged` is one event per page view at most, queued on the first hide. Server events
  (`auth_signup_completed`, `auth_signin_completed`) are one extra insert inside the existing sign-up transaction /
  after the existing sign-in session row; no Redis call. The ingest route does the same DB/Redis calls per batch as
  before (guard test `apps/api/test/events.test.ts`).
- **No aggregation on admin reads.** A worker job at **03:30 IST** rolls up the previous IST day (incremental, one
  day at a time, catches up at most 7 missed days per run, 60 s statement timeout) into `analytics_daily`. The Growth
  API reads only `analytics_daily` plus a "today so far" query bounded to today's partition, cached 5 minutes.
- **No new index on `events`.** The rollup reads one day (plus a 60-day lookback of page views: "new" needs 30 days before each cohort day, and the day-30 cohort is 30 days back) through the
  existing `(event, occurred_at)` index and partition pruning; adding an index would tax the insert path.
- **Storage.** `analytics_daily` ≈ 400 rows/day × ~90 B ≈ 36 KB/day ≈ 13 MB/year. `page_engaged` at 10k DAU ≈
  1.5 rows per visitor-day ≈ 15k rows/day ≈ 5 MB/day; at today's traffic (< 500 DAU) about 0.25 MB/day. Raw rows
  cannot be pruned early: `events` is append-only (trigger since 0030), so volume is kept low by design (at most one
  `page_engaged` per page view, only on the first hide; a page left by in-site navigation reports on the next
  `page_view` at no extra row). The existing `page_view` volume is the larger cost at scale (≈ 17 MB/day at 10k DAU).
  Plan: drop old monthly partitions or move raw events to cheaper storage before about 3k DAU (Q-GROWTH-3).
- **PostHog.** `page_engaged` is first-party only (never forwarded), so the PostHog free tier (1M events/month) is not
  touched by it; the three auth events are forwarded (low volume).
