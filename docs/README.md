# MechDost documentation index

Read `../CLAUDE.md` first (hard rules). Then these two short pages, then the spec of your task:

1. [`now.md`](now.md): what is live, what is in flight, what waits on the founder, the release routine. Rewritten at every release.
2. [`rules-in-force.md`](rules-in-force.md): the standing rules, each with a pointer into `decisions.md`, and the decisions that no longer hold.

`progress.md`, `decisions.md` and `questions-for-user.md` hold the newest entries, the pending decisions and the open questions; older and answered ones are in the folders `progress/`, `decisions/` and `questions/`. They are logs: search them. Where notes disagree: [`plans/notes-contradictions.md`](plans/notes-contradictions.md) (2026-12-24).

## Index

- `progress.md` — **Build log**, newest first: what was built, rulings, blockers. Search it.
- `progress/2026-12-early.md`, `progress/2026-11.md`, `progress-archive.md` — the older entries of the build log, unchanged: 1 to 10 December, November, and 31 October to 4 November.
- `questions-for-user.md` — Inbox of decisions/inputs/authorizations needed from the user, with defaults; reviewed when the user says "I'm here".
- `questions/answered-2026-11.md`, `questions/answered-2026-12.md` — answered questions with their answers, by the month of the answer. `questions/old-headings.md` keeps the headings of the old inbox.
- `decisions.md` — Confirmed decisions log (brand, stack, auth, scope, providers, P0 details, tooling) and the **PENDING DECISIONS** register. Append-only with dates.
- `decisions/2026-10.md`, `decisions/2026-11.md`, `decisions/2026-12-early.md` — the decisions before 2026-12-11, unchanged, each file with an index at its top.
- `design-system.md` — Design tokens, fonts, layout and chrome rules, copy to preserve, UX rules, screenshot references.
- `concept/customer-site.md` — Exhaustive inventory of the concept's customer site: views, sections, buttons, labels, modals, cart/checkout, hub, partners, policies, APIs, storage keys, reference data, state machines, bugs.
- `concept/account-support.md` — Inventory of `/account`, `/support.html`, product pages and the public API.
- `concept/admin.md` — Inventory of the concept `/admin` dashboard (12 tabs, fields, endpoints, data model, workshop editor, backups, bugs).
- `concept/source/` — Captured HTML/CSS/JS of the concept (reference only; never import).
- `research/industry-features.md` · `research/market-scan-2026-11-15.md` — Indian parts/service platforms, Swiggy/Zomato/Urban Company patterns, marketplace ops, compliance, analytics, growth, multi-city.
- `research/competitor-partnr.md` · `research/competitor-partnr-notes.md` — Partnr.in competitor review (2026-12-02, ON HOLD by the founder): top 10 ideas, policy comparison, what to avoid.
- `research/instagram-marketing-2026-12.md` — Instagram plan for @mech.dost: what posts may claim, reach, AI label rules, free tools, and the 30-day playbook `marketing/instagram-playbook.html` (2026-12-24).
- `../tools/reels/README.md` — the scripts that make the Instagram Reels: steps, keys (ignored by git), where the media lives (2026-12-26).
- `research/product-list-loading.md` — Seamless loading of the shop list: Baymard, NN/g, Google Search, layout-shift guidance and what we built (2026-12-20).
- `research/ecommerce-baseline.md` — Complete checklist of ordinary e-commerce + booking features with P0/P1/P2 and decision annotations.
- `research/rls-matrix.md` — RLS mirror: who may read each table directly in Postgres, helpers, column leave-outs, advisor notices (spec 13).
- `research/tooling-audit.md` — Verified Claude Code plugins, MCP servers, skills and registries; what is installed.
- `research/assistant-chatbot.md` — Customer assistant: FAQ-first, Haiku, caching, caps, cost per 1,000 chats, three languages, self-learning, DPDP, what is sent to the model.
- `research/startup-analytics.md` — Growth metrics behind the Admin Growth tab: AARRR, DAU/WAU/MAU, retention cohorts, funnels, time metrics, pitfalls, cost.
- `research/vehicle-catalogue.md` — Indian vehicle catalogue (2W/3W/4W makes and models): sources, method, counts, quality caveats, how it grows (decision 2026-12-01).
- `research/data-integrity.md` — Known marketplace concurrency/data bugs and the exact Postgres/Drizzle/Razorpay patterns that prevent them.
- `research/security-vulnerabilities.md` — Recent CVEs/incidents for the stack (2025–2026), 40-item day-one checklist, dependency policy.
- `research/compare-gstin-onboarding.md` — Product comparison UX (NN/g, Baymard), attributes per category, Legal Metrology unit price; buyer GSTIN (checksum, rule 46, TCS); seller onboarding (GSTIN or enrolment number), location capture and geocoding providers.
- `specs/README.md` + `specs/NN-*.md` — One spec per feature (auth, catalogue, cart/checkout, orders & routing, cancellations/returns/refunds, workshops, partner portals, admin & CMS, support, notifications, recommendations, analytics, RBAC & abuse, data integrity, multi-city, performance & scalability, future modules).
- `screenshots/concept/` — Playwright captures of every concept view, hidden section, modal, page and mobile layout (+ `capture.mjs`).
- `conventions/code-style.md` — Code structure, layering rules, lint/format/type gates (`pnpm check`).
- `runbooks/incidents/2026-12-12-db-pool-504.md` — Incident write-up: 30 h of database 504s (6 h pool lifetime), timeline, cause, fixes, prevention.
- `runbooks/setup.md` — Accounts, API keys and where each one goes (`.env`, server, GitHub).
- `runbooks/shelf-images.md` — My Vehicles shelf pictures: provenance (Higgsfield), prompts, processing script, rotation.
- `plan.md` — The approved build plan (copied from the Claude plan file on approval).
- `plans/dead-settings.md` — Admin settings that no code reads: what each promised, what the code does today, remove or wire up (2026-12-24, report only).
- `research/garage-vehicle-imagery.md` — My Garage vehicle pictures: licensed APIs, 3D, press kits, own drawing set, costs, recommendation (2026-12-02).
- `design/my-garage-interactive-2026-12-02/index.html` — Interactive bay demo for My Garage (lamp, shutter, check points, rolling odometer); proposal only.
- `plans/demo-mode-removal.md` — demo mode removal: inventory (files, lines, screens that exist twice, importers, specs), the test pattern for the real build, ten stages with their conditions, risks (2026-12-24).
- `runbooks/demo.md` — partner demo walkthrough (what is real vs demo).
- `research/admin-console.md` — admin controls benchmarks, enforcement ladder, scorecards, dashboards, legal hooks, build plan (2026-11-01).
- `research/realtime.md` — real-time architecture (Supabase Broadcast from DB, topics, load, security, tests) (2026-11-01).
- `research/promotions-referrals.md` — promotions, sponsored placements and an abuse-resistant referral programme (2026-11-01).
- `research/dark-patterns-audit-2026-11.md` — the first dark-pattern self-audit (13 CCPA patterns × checkout, booking, coins, quotes, push prompt), findings and fixes (2026-11-15).
- `research/realtime-alternatives.md` — Supabase Realtime vs own SSE (Hono + Redis) vs Firebase vs managed pub/sub; recommends Firebase RTDB pings via an outbox relay (2026-11-01).
- `research/whatsapp.md` — WhatsApp Cloud API direct vs BSPs (MSG91, Interakt, AiSensy, WATI, Twilio, 360dialog), INR prices, OTP, compliance, setup checklist (2026-11-01).
- `research/raipur-pincodes.md` — Raipur service-area PIN codes: sources (data.gov.in directory, India Post, OSM), centroid choices, active / switched-off / left-out lists (2026-11-14).
- `research/roadside-area-check.md` — roadside by district (2026-12-10): every PIN that is on by default, post offices under each, the 25 km net, OSM check and its limits.
- `research/cg-pincodes.md` — all 274 Chhattisgarh PIN codes for courier orders (Open Chhattisgarh): India Post directory, GODL-India licence, counts per district (2026-12-09).
- `research/ui-testing-gap-2026-11-14.md` — why the state matrix missed four layout bugs (no interaction states, cross-entity relations, data shapes, intermediate widths; presence instead of geometry) and the UI state audit that replaces it (2026-11-14).
- `qa/ui-state-checklist.md` — the UI state checklist: 1,731 component × state items (pairwise + full crosses), one Playwright test each, ticked from the run report; found bugs and run results at the end (2026-11-14).
- `research/repo-review-2026-11-11.md` — whole-repo review: bugs and breakable flows (B1–B16), architecture/launch readiness (A1–A12), tooling/CI/skills (T1–T15), launch blockers, features to pull forward (2026-11-11).
- `conventions/data-for-ml.md` — hard rule 16: ML/AI-ready data collection.
- `runbooks/collaborator-setup.md` — new collaborator setup: run the site, Claude Code project skills (auto-loaded from `.claude/skills/`), public skills, plugins and MCP servers to install.
- `../.claude/skills/README.md` — project skills index; since 2026-12-18 includes `release-and-deploy`, `catalogue-import` and `bot-live-test`.
- `runbooks/payments.md` — Razorpay keys, how to try online payment end to end (quote → place → Checkout → verify), the webhook (Q75), unpaid-order expiry (2026-11-12).
- `runbooks/photos.md` — job photos: the private `service-photos` bucket (created by the API on start), how pictures are served, limits, orphans, first live check (2026-11-15).
- `runbooks/ustaad.md` — Ustaad Network moderation and legal duties: grievance desk, 24×7 rota, clocks, takedown fast path, agency requests (72 h), POCSO steps, CERT-In 6 h / DPDP 72 h incident runbook with en + hi templates, ICT logs, archive purge, rules reminder, tabletop drill (2026-11-26, task F3).
- `runbooks/photos-to-r2.md` — moves product photos from Supabase Storage to the public Cloudflare R2 bucket: the two switches (`PRODUCT_PHOTO_STORE`, `NEXT_PUBLIC_PRODUCT_PHOTO_BASE`), Cloudflare set-up, `pnpm db:photos:copy-to-r2` (dry run by default, local backup with `--from-dir`, verify sample), exact order, rollback (2026-12-08).
- `runbooks/vehicle-photos.md` — My Garage free-licensed vehicle photos: Commons search (`commons_probe.py`, polite and resumable), candidates, the founder's review sheet, approve → `promote` → `process` on a GitHub runner or cloud box (background model pinned to `birefnet-general`, MIT), photo QA, credits, take-down (2026-12-08).
- `runbooks/photo-backfill-800.md` — adds the 800 px copy to product photos stored before it (`pnpm db:photos:backfill-800`, dry run by default, idempotent, never deletes; order: migration, API, then backfill; expected time and storage) (2026-12-03, Q-IMG-1).
- `runbooks/launch-offer.md` — starting, changing and ending the launch offer in Admin → Coupons (2026-12-25), and what to look at when it does not show.
- `runbooks/price-sheet-import.md` — sets admin city prices from the founder's filled price sheet (`pnpm db:prices:import --file <csv>… --staff-phone +91… [--city RPR] [--apply --yes]`, keyed on `SKU` + `New website price (₹)`, dry run by default, admin price rules, audited, idempotent; CSV only) (2026-12-06).
- `runbooks/shop-bulk-list.md` — lists every priced SKU of the price sheet as an active offer of one shop (`pnpm db:shop:bulk-list --shop-gstin … --file <csv>… --staff-phone +91… [--on-hand 9999] [--go-live] [--apply --yes]`, stock 9999 = not tracking stock yet, audited, idempotent, dry run by default) plus how a pending shop goes live (2026-12-09).
- `runbooks/mrp-exempt-bulk.md` — MRP-exempt bulk packs (25 L / 25 kg or more, Legal Metrology rule 26): the admin toggle, `pnpm db:mrp-exempt:mark` (dry run by default, add-only, audited) and the production order mark → bulk-list → price import (2026-12-09).
- `runbooks/purge-test-transactions.md` — pre-launch purge of test orders, payments, requests, tickets, carts, delivery agents, test shops and test workshops (`pnpm db:purge:test-transactions`, dry run by default, backup JSON, append-only trigger handling, FK guard, storage list) and the R2 file delete for Mechanic Network QA media (`ustaad:r2-purge`) (2026-12-02).
- `runbooks/delete-test-accounts.md` — deleting the test accounts and their data after the purge (`pnpm db:delete-test-accounts`, dry run by default, FK walk, backup JSON, `--media` storage objects, `--firebase` Auth users, `--max 20`, founder account refused) (2026-12-10).
- `runbooks/ustaad-launch.md` — Mechanic Network launch checklist (2026-12-01): merge check, QA cleanup dry run and apply (`pnpm db:ustaad:launch-cleanup`), flip `ustaad.access` to `open`, verify on live, WhatsApp templates, rollback.
- `runbooks/catalogue-import.md` — adding products: the admin form and the CSV import (columns, attribute codes, problem codes, limits, API); sample file `runbooks/catalogue-import-sample.csv` (2026-11-14).
- `runbooks/firebase.md` — Firebase projects, local keys, production checklist for sign-in.
- `runbooks/staff-roles.md` — giving and removing staff roles from Admin → Staff, finding a customer, reading the audit log; the CLI stays for the first admin (2026-11-15).
- `runbooks/monitoring.md` — Sentry (EU) errors and PostHog EU analytics: what is wired, settings, the read-only token for Admin → Errors, reading issues and dashboards, alerts, turning each off (2026-11-14).
- `runbooks/deploy.md` — deployment: Docker images built in GitHub Actions, the AWS server (`/opt/mechdost`, Caddy HTTPS), first-time setup (security group, deploy key, `.env`, DNS), deploys, rollback, logs, migrations, troubleshooting (2026-11-13).
- `runbooks/ci-minutes.md` — GitHub Actions minutes: measured usage, the `lean` CI profile for private-repository mode (variable `CI_PROFILE`, prepared, not active), estimate, how to flip (2026-12-01).
- `runbooks/ui-testing.md` — UI testing: state dimensions (role, theme, language, viewport, worlds empty/cart/busy), the state matrix and responsive sweep (`e2e/state-matrix.spec.ts`), agent review and cross-role flows, bug classes and the checks that catch them, results log (2026-11-14). Screenshots live in the git-ignored `reports/`.
- `runbooks/workshop-listing.md` — from "approved" to shown to customers: what staff press in Admin → Partners, in which order, and the two workshops approved before 2026-12-25.
- `runbooks/whatsapp-templates.md` — `pnpm wa:templates`: dry run, status, submit (only with `--yes`), the approval gate and the template catalogue table to compare with Meta (2026-11-16, Q173).
- `runbooks/whatsapp-campaigns.md` — one WhatsApp message to many people in hourly batches: before the first one, import of a list, start, what each number and each automatic pause means, Meta's error codes, stopping everything, a new campaign message (2026-12-25, spec 10).
- `runbooks/whatsapp-ai-autoreply.md` — WhatsApp AI auto-reply: what must be on, Meta webhook field (`messages`), the founder's switch-on steps with the test-number list, switch off, limits, troubleshooting (2026-12-06, spec 18).
- `runbooks/roadside.md` — turning roadside help on for a city: migration 0082 first, settings, PIN codes, workshop opt-in, refund approvers, WhatsApp templates, a test run (2026-11-24, spec 22).
- `specs/22-roadside-assistance.md` — roadside assistance: statuses, data, settings, money rules, API, notifications, what is not built (phase 1 built 2026-11-24).
- `research/ustaad-security-review.md` — design-stage security, safety and compliance review of the Ustaad Network (threats, design flaws, India compliance checklist, SR-1–46 requirements with acceptance tests, top 15; 2026-11-26; resolutions in spec 23 § 14a).
- `research/processors.md` — processor register (DPDP s.8): every provider that handles personal data, its region, contract and training terms (2026-11-26, task F3).
- `research/offer-merchandising.md` — how shops show an offer with a minimum on listing pages, near the price and in the cart: what the evidence says, what we took and what we left out (2026-12-25)
- `research/ustaad-recognition.md` — leaderboards and community recognition (Stack Overflow, Reddit, Duolingo, Strava, Indian gig-worker awards): what we built for the area leaderboard and Ustaad of the Month, the extras behind switches and the queued ones, sources (2026-12-08).
- `research/ustaad-trust-safety.md` — Mechanic Network trust and safety: how Stack Overflow, Reddit, Discord and the IT Rules handle moderation, what we lacked, ranked P0/P1/P2 (2026-12-02).
- `specs/24-delivery-agents.md` — delivery agents: roles, job/offer/agent states, flows (apply, invite, documents, dispatch, pickup, deliver, fail, return, switch, ratings, manual payouts), standing rules, contact reveal by stage, `delivery.*` settings, data model (migrations 0105, 0106), notices, tests, what is not built (backend built 2026-11-26; web screens not). Design `superpowers/specs/2026-11-26-delivery-agents-design.md`, plan `superpowers/plans/2026-11-26-delivery-agents.md`, research `research/delivery-agents.md`.
- `specs/23-ustaad-network.md` — Ustaad Network, the mechanics-only network: rulings, roles, flows, join (replaces "Apply as a mechanic"), tutorial, data model, state machines, API, media pipeline (R2), smart correction (LLM + word list), notifications, events, moderation and legal duties, security requirements SR-1–46, settings, tests (decided 2026-11-26, not built). Design `superpowers/specs/2026-11-26-ustaad-network-design.md`, plan `superpowers/plans/2026-11-26-ustaad-network.md`.
- `specs/24-delivery-agents.md` — MechDost delivery agents: web screens (apply, invite, agent portal, shop, customer, admin Delivery incl. payouts), demo logins, analytics, tests and contract gaps (2026-11-27); backend sections by the backend stream. Design `superpowers/specs/2026-11-26-delivery-agents-design.md`.
- `superpowers/specs/2026-11-27-partner-portals-ui-upgrade-design.md` — partner portals UI upgrade (shop, workshop, delivery rider): research with sources, visual study (internal board on D:), partner frame + kit, per-screen changes, wireframes, ranked enhancements, 4-batch build plan, founder questions Q-PP-F1–F5 (design, waiting for the founder, 2026-11-27).
- `runbooks/seo.md` — SEO: robots.txt, sitemap, titles, canonical/hreflang, structured data (real data only), checks after a deploy, Google Search Console setup steps, competitor study and next steps (2026-11-17).
- `runbooks/traffic.md` — visitor log (Caddy), crawler rules, top agents/paths/IPs one-liners, blocking an abusive bot, photo cache metric (2026-11-24).

## Working rules for these docs

- Update the relevant file **in the same change** as any code/config/decision change (CLAUDE.md hard rule 1).
- Deferred choices go into the PENDING DECISIONS list in `decisions.md`; decided ones move to a dated entry.
- Specs carry acceptance tests; the `website-testing` skill reads them.
- Research files are snapshots dated in their header; re-verify versions/prices before external use.
- No wide tables in the logs and the inbox: the formatter pads every row to the widest cell.
