# 12 · Analytics & event tracking (first-party)

Status: decided · Phase 1 · Decisions: Analytics

## Goal

Own every user action as raw data for later processing, plus self-hosted PostHog for funnels, session replay and feature flags.

## Architecture

- Client SDK (`packages/analytics`): `track(event, props)` batches to `POST /events` (beacon on unload); server-side events emitted from the API for money/state changes (purchase, refund, routing) so they are never lost to ad blockers.
- Storage: Postgres `events` table partitioned by month (id uuid v7, occurred_at, received_at, user_id nullable, anonymous_id, session_id, device jsonb, city_id, vehicle_id, page, event, props jsonb, consent_version) with BRIN on occurred_at and GIN on props; retention policy (raw 18 months, aggregates forever); nightly rollups into `metrics_daily`; export job to ClickHouse/BigQuery when > ~50M rows/month.
- ~~PostHog self-hosted … via the PostHog SDK~~ → **PostHog EU cloud, forwarded server-side by the worker** (decision 2026-11-14; section below). No posthog-js in the browser, no session replay, no PostHog feature flags for now.
- Consent-gated: analytics category consent; essential events (errors, security) always.

## Event catalogue (initial, all with common context)

page_view, section_view, click (element id), search, filter_applied, select_vehicle, view_item_list, select_item, view_item, add_to_wishlist, add_to_cart, remove_from_cart, view_cart, begin_checkout, add_shipping_info, add_payment_info, apply_coupon, purchase (server), refund (server), booking_started, slot_selected, booking_confirmed, booking_rescheduled, booking_cancelled, estimate_viewed, job_card_approved, review_submitted, sign_up, login, otp_failed, address_added, vehicle_added, notify_me_clicked, support_ticket_created, reco_impression/click/add, seller_order_accepted/declined, admin_order_routed/rerouted/rejected, partner_action, error_shown, web_vitals (LCP/INP/CLS samples).

## Implemented on the web (2026-11-01)

Typed client catalogue `apps/web/src/lib/analytics.ts`: `page_view`, `click` (`data-track` ids via one delegated listener), `search`, `add_to_cart`, `remove_from_cart`, `begin_checkout`, `purchase_submitted` (the server records the outcome as `purchase`) (demo flag), `booking_started`, `booking_confirmed` (demo flag), `assistant_opened`, `assistant_message` (intent + length only), `admin_site_change` (area, save/reset, number of fields — never the text itself). Events queue in memory and dispatch a `mechdost:track` DOM event; the `POST /v1/events` transport + consent gate + PostHog ship with Phase 1.

## Built: server events in the event store (2026-11-03)

- Table `events` (created in migration 0002, completed in 0030): partitioned by month on `occurred_at` (DB-clock default), `source` server | web | app, props an object ≤ 8 KB with a GIN index, **append-only** (trigger), RLS on the parent and every partition. `ensure_event_partitions(n)` creates this month + n ahead (RLS on, Data API roles revoked); the worker runs it at start and every 12 h (dev has Nov 2026 – Feb 2027 + default).
- `recordServerEvent(tx, event, {userId, cityId, props})` (`packages/db/src/repo/events.ts`) writes in the caller's transaction: a rolled-back change records nothing, a replayed order records nothing new. Typed catalogue `ServerEventProps` (`packages/shared/src/analytics.ts`): ids, codes, enums and paise only.
- Emitted now: `purchase` (order code, sub-orders, items, total, method), `admin_order_routed` / `admin_order_rerouted` (shop, attempt), `admin_order_rejected` (reason code), `seller_order_accepted` (seconds to accept), `seller_order_declined` (reason code), `order_cancelled` (by customer/staff, reason, from status), with the client action `order_cancel_submitted` (code, by, reason code from `ORDER_CANCEL_REASONS`; demo screens emit it now) kept under a different name so UI attempts and server outcomes are never summed, `order_fulfilment_step` (packed / shipped / out for delivery, with shop and city), `order_delivered` (shop, city), `admin_customer_blocked` / `admin_customer_unblocked` (customer id, level, reason), `admin_product_status_changed` (from → to), `admin_product_created` (slug, SKU, status, source form/import) and `admin_catalogue_imported` (rows, created, skipped, status; 2026-11-14), `inventory_updated` (fields changed, by shop/staff); MechDost Coins (spec 20, 2026-11-14): `coins_redeemed` (order code, coins, discount paise; `purchase` also carries `coinsRedeemed`), `coins_restored` (order code, coins), `coins_reward_created` (reward id, source, coins, unlock days), `coins_earned` (reward id, source, coins), `coins_expired` (coins), `coins_adjusted` (customer id, delta, reason code), with the client clicks `checkout_coins_on` / `checkout_coins_off` and `admin_coins_granted` / `admin_coins_removed`.
- Reviews (2026-11-14): `review_submitted` (review id, target type and id, rating, has text; never the text) and `admin_review_moderated` (review id, target type, from, to, reason code), in the same transaction as the change (spec 02 § Reviews).
- **`POST /v1/events`** (built 2026-11-03, `apps/api/src/routes/events.ts`): anonymous, batches of ≤ 25, limited per IP twice: 60 requests per minute and 600 events per minute weighted by batch size (a one-event ping costs 1, a full batch 25; storage-abuse cap from the advisor review, weighted since 2026-11-03; batches without consent cost only a request) `{event, occurredAt, page?, props}` with `source` web|app, `anonymousId` (uuid), `sessionId`, `consent {analytics, version}`. The **registry** is `CLIENT_EVENT_SCHEMAS` in `packages/shared/src/analytics.ts` (Zod, strict): unknown events, invalid props and extra fields (e.g. a phone number) are dropped and counted (`{stored, rejected}`); without analytics consent nothing is stored (DPDP); `occurredAt` outside the last 24 h (or > 5 min ahead) becomes the receive time. The web's `ClientEvents` type now comes from that registry (`import type`: no validator in the browser bundle).
- **No personal data through paths or ids (code review 2026-11-03):** the registry's `path` (also the batch's `page`) keeps only the pathname — query string and fragment are dropped and 7+ digit runs masked — and every `id`-typed prop is a short code (`^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$`, no 7+ digit run). Free text is never allowed outside the scrubbed search query. Tests: `packages/shared/test/analytics.test.ts`, `apps/api/test/events.test.ts`.
- **Consent banner + web transport (built 2026-11-03):** `apps/web/src/components/site/consent-banner.tsx` + `src/lib/consent.ts` (DPDP; decision "declines non-essential by default"): a fresh visitor sees "Your privacy choice" with two equal buttons, **Allow analytics** / **Essential only** (same style and size, none pre-selected, no shaming copy — Dark Patterns Guidelines 2023); not a modal; nothing optional runs before a choice (no visitor id, no event request). Choice stored on the device (`mechdost-consent`, notice version `2026-11`; a new version asks again); "Privacy choices" in the footer reopens it (Escape closes a reopened one); the floating assistant button steps aside while it is open. `src/lib/event-transport.ts` sends batches (≤ 20, every 5 s, flushed on page hide; `fetch` keepalive) to `POST /v1/events` only with consent **and** `NEXT_PUBLIC_API_URL` set (the local demo sends nothing); withdrawing consent clears the outbox and deletes the visitor id. Tests: `e2e/consent.spec.ts` (desktop + mobile, axe on the banner, Hindi copy); other suites start with a decided choice (`e2e/fixtures/consent-decided.json`).
- **Security review fixes (2026-11-03):** the search query is NFKC-normalised and scrubbed of invisible format characters (zero-width space/joiners), emails and runs of 7+ digits in **any script** (Devanagari ९८७…, full-width, ASCII) separated only by non-letters of any length (spaces, dashes, dots, commas, underscores, brackets, slashes …; a letter ends the run; linear-time regex, input capped at 500 characters) — phone, account or card numbers → `#`; short part numbers and tyre sizes kept by `scrubFreeText` (`packages/shared/src/privacy.ts`, dependency-free) in the browser **and again** in the server registry; the visitor id is deleted on every page load and on any change to the consent record in another tab whenever analytics is not currently allowed (covers withdrawal elsewhere and new notice versions). Page paths keep public codes (pseudonymous ids, like `user_id`).
- Not yet: `user_id` on signed-in events (identify/merge with web sign-in); `metrics_daily` rollups. (PostHog forwarding: built 2026-11-14, below.)

## Admin use

Dashboard charts read `metrics_daily`; ad-hoc questions via PostHog HogQL; export CSV of events by date range (async job).

**Built 2026-11-14 (spec 08 "Analytics"):** Admin → Analytics reads the event store **live** (no `metrics_daily` yet),
bounded by an IST date range of at most 180 days on `occurred_at` (partition key, `events (event, occurred_at)` index):
visitors = distinct `anonymous_id` of `page_view`, visits = distinct `session_id`, product views = `page_view` on
`/shop/<slug>`, searches, distinct visitors with `add_to_cart` / `begin_checkout`; top searches grouped by the
normalised scrubbed phrase and shown only when ≥ 3 distinct visitors typed it. Only `source` web/app events count.
Because client events carry **no `city_id`**, this traffic is site-wide and shown only to staff with an all-cities
analytics grant. Click ids added: `admin_analytics_preset_{today|yesterday|7|30|90}`, `admin_analytics_apply`, `admin_analytics_retry`.
Next: `city_id` on web events (from the chosen city/PIN), then per-city traffic; rollups when volume needs them.

## Rules

No PII in `props` beyond ids; phone/email never stored in events; IP truncated; `anonymous_id` merged to `user_id` on login (identify event); events validated by Zod schema registry in `packages/shared/analytics`.

## Acceptance tests

Schema validation rejects unknown events; purchase server event exactly once per order; partition routing; consent off → only essential events stored.

## P1/P2

ClickHouse export, experiments (PostHog), ~~attribution/UTM reports~~ (built 2026-12-24, "Links report" below), data warehouse for recommendations.

## ML/AI-ready data (hard rule 16, 2026-11-01)

Every event follows `docs/conventions/data-for-ml.md`: `noun_verb` names, typed versioned properties, enum codes instead of free text, internal ids only (no PII), source/city/locale/actor role recorded, consent per purpose before personal data is used for offers or model training.

## Bulk quote events (spec 19, 2026-11-14)

- **Server events** (`packages/shared/src/analytics.ts`, written in the transaction of the change): `quote_requested` (quoteCode, lines, units, listTotalPaise), `quote_message_sent` (quoteCode, by customer|staff — never the text), `quote_offer_sent` (quoteCode, offerVersion, totalPaise, listTotalPaise, validDays), `quote_accepted` (quoteCode, offerVersion, orderCode, totalPaise), `quote_closed` (quoteCode, to declined|withdrawn, by, reasonCode), `quote_expired` (quoteCode, reasonCode inactive, offerVersion), `quote_offer_expired` (quoteCode, offerVersion: the offer ran out, the quote reopened). The accepted order also records `purchase`.
- **Click ids (web, real mode):** `quote_requested`, `quote_request_failed_<key>`, `quote_message_sent`, `quote_accepted`, `quote_accept_failed_<key>`, `quote_declined_<reason>`, `admin_quote_reply`, `admin_quote_offer_sent`, `admin_quote_offer_invalid`, `admin_quote_withdrawn_<reason>`.

## Service-area PIN codes (2026-11-14)

Client event `admin_pincode_change {action: added|edited|deactivated|activated|area_replaced, reasonCode?}` — never the PIN's area
text. The change itself is in `audit_log` (`pincode.*`, before/after) in the same transaction (spec 15 "PIN codes").

## Seller onboarding events (2026-11-13)

- **Server events** (`packages/shared/src/analytics.ts`): `partner_application_submitted` (kind, source public or invite, gstStatus, product count, locationSource), `partner_application_decided` (decision, reasonCode), `partner_invite_sent`, `partner_invite_opened` (city only), `price_request_submitted` (shopId, sku), `price_request_decided` (shopId, sku, decision, reasonCode), `agreement_accepted` (shopId, version), `shop_went_live` (shopId). No GSTIN, names, phones or emails in props.
- **`purchase_submitted`** gains `businessPurchase: boolean` (buyer GSTIN, 2026-11-13); never the GSTIN or business name.
- **Click ids (web):** `partner_application_seller`, `partner_application_seller_invite`, `partner_products_opened`, `partner_location_gps`, `partner_location_search`, `partner_location_pin`, `admin_invite_created`, `admin_invite_revoked`, `admin_price_approved`, `admin_price_rejected`, `admin_agreement_published`, `admin_application_approved`, `admin_application_rejected`, `shop_price_requested`, `shop_agreement_accepted`.
- **No secrets in paths:** the invite link carries a bearer token, so `redactPath` (`@mechdost/shared/analytics-path`) turns `/partners/invite/<token>` into `/partners/invite/:token` in `track()`, the on-device demo log, the transport's `page` field and the API's `ANALYTICS_PATH`. Any new route with a secret in its path is added there (security review 2026-11-13).

## Shop management events (2026-11-14)

- **Server events** (`packages/shared/src/analytics.ts`):
  - `admin_shop_updated`: shopId and the field names changed (never their values);
  - `admin_shop_coverage_changed`: shopId and the counts added, changed and removed;
  - `admin_partner_standing_changed`: partnerKind (`shop` | `workshop` | `mechanic`, mechanic since audit batch B 2026-12-02), partnerId, from, to and reasonCode;
  - `admin_shop_member_added`: shopId and role (no phone);
  - `shop_hours_changed`: shopId, the number of open days, by `shop`.
- **Click ids (web):**
  - admin: `admin_shop_saved`, `admin_shop_coverage_saved`, `admin_shop_offer_added`, `admin_shop_offer_saved`,
    `admin_shop_paused`, `admin_shop_suspended`, `admin_shop_approved`, `admin_shop_member_added`;
  - shop: `shop_hours_saved`, `shop_new_product_requested`.

## Give-up and warning events (2026-11-15)

- **Server events (same transaction):** `seller_order_given_up` (orderCode, shopId, reasonCode, minutesSinceAccept),
  `admin_partner_warning_issued` (partnerKind, partnerId, warningId, reasonCode, counting, suggestPause),
  `admin_partner_warning_withdrawn` (partnerKind, partnerId, warningId). Codes, ids and counts only; notes never leave the
  database.
- **Click ids:** `shop_order_give_up_open` (the "can't fulfil" button opens its form), `shop_order_given_up`, `admin_partner_warning_issued`, `admin_partner_warning_withdrawn`.

## Product comparison events (2026-11-13)

- **Site navigation through the header search (2026-12-02, spec 02):** client `search_nav_selected { dest, position
1-20, from: query|shortcut, query_length }`: a "Pages" row of the header palette was opened (`dest` is the registry
  id such as `mechanic_network`, `admin_<section>` for a console section, `custom_<id>` for an admin-added link, or
  `ask_assistant` for the "Ask MechDost" hand-over row; never the query text). An item inside an admin page
  (2026-12-06) adds optional `sub`, the item's code (`usage.ops.resend_emails_month_pct`, `settings.key.<key>`,
  `delivery.tab.<k>`), with `dest` = its section (`admin_usage`). A header search
  that found no product and no page sends `search_zero_results { source: 'header', had_suggestion: false }` once per
  query; a recent search run again sends `search { source: 'header_recent' }`. Roadside keeps the click id
  `header_search_roadside`. Server `admin_search_nav_saved { edited, hidden, custom }` (counts only) on every save of
  the document; the editor's client `admin_site_change` area `search_nav`. Click ids: `header_search_recent_clear`,
  `header_search_no_results_browse`, `admin_search_nav_add`.
- **Smart search events (2026-11-22):** `search_suggestion_selected` (kind brand/range/category/product, position 1-8) and `search_zero_results` (scrubbed query, source, `had_suggestion`) on the client registry; `admin_site_change` gains the area `search_synonyms` (the synonym editor; counts only). No query text beyond the scrubbed search query, no ids.
- **Client events:** `compare_added` (slug, category, count 1–4), `compare_removed` (slug, count), `compare_opened` (count, category), `compare_differences_toggled` (on). `add_to_cart` gains an optional `source: 'compare'` (optional so events from older open tabs still pass).
- **Click ids:** `compare_tray_open`, `compare_tray_clear`. Spec 21.
- **Tray question (redesign 2026-11-14):** `compare_switch_prompted` (from, to: category slugs; count 1–4 being replaced), `compare_switch_answered` (choice `start_new` | `keep`, to), `compare_limit_shown` (reason `full` | `save_failed`). Codes and counts only; "Start new" also sends `compare_added` (count 1).

## PostHog EU forwarding (built 2026-11-14, decision "Monitoring")

- **Path:** web → `POST /v1/events` (consent-gated, stored) → `events` table → **worker** (`apps/api/src/analytics/posthog.ts`, started in `worker.ts`) → `POST {POSTHOG_HOST}/batch/` (default `https://eu.i.posthog.com`, project key `POSTHOG_KEY`). Plain `fetch`, no SDK. Off when the key is unset.
- **Reader** (index `events_received_idx` on `(received_at, id)`, migration 0053): `readForwardableEvents` (`packages/db/src/repo/events.ts`): server events and web/app events that have a consent record, ordered by `(received_at, id)` after an exact text cursor (microseconds kept), rows older than 60 s only (a slow transaction's rows land first), `occurred_at` bounded for partition pruning. Every 30 s (10 s until 2026-12-08, egress), up to 500 rows per page, 20 pages per tick; the cursor lives in memory and starts 10 minutes back after a restart (PostHog drops repeats by `uuid` = our event id). One worker instance.
- **Sender:** batches of 100; up to 3 attempts (network, 429, 5xx; 1 s and 4 s back-off, 10 s timeout); 4xx not retried; a failed batch is **dropped** with `posthog_batch_dropped` and counted (`posthog_forwarded {forwarded, skipped, dropped}`); the cursor moves on either way. It never throws; a row that cannot be converted is skipped (`posthog_row_skipped`), a throwing sender counts as dropped, and anything else in a tick is logged (`posthog_tick_failed`) instead of ending the worker.
- **Consent gate (twice):** the reader skips web rows without consent; `toPosthogEvent` forwards a web/app event only with a visitor id and `consentAllowsForwarding(consent_version)` — notice `2026-11-14` or later (`CONSENT_NOTICE_VERSION` in `@mechdost/shared/privacy`, also the web's `CONSENT_VERSION`; the banner asks again after the notice change).
- **Payload:** `distinct_id` = visitor id (web) or `mechdost-server` (server events: no user id ever, consent unknown on the server); `uuid` = event id; `timestamp` = `occurred_at`; properties = scrubbed props + `$process_person_profile: false`, `$geoip_disable: true`, `$lib: mechdost-forwarder`, `source`, `city_id`, `session_id` (web), `consent_version` (web), `$pathname`/`$current_url` (from the stored path). `page_view` is sent as `$pageview` (with `mechdost_event: page_view`).
- **`scrubProps(props, source)`:** for **server** events only, under id keys (`id`, `ids`, `code`, `codes`, names ending in Id/Ids/Code/Codes), keeps a string that is exactly an id we issue (`isPseudonymousId`: lowercase UUID with version/variant and a hex letter; MD/SR/REQ/QT/PA code, year 20xx, tail with a letter), since UUID v7 digit runs looked like phone numbers. **Web/app props get no id exemption** (a browser could shape a phone number like a UUID): ids with a 7+ digit run are dropped (reviews 2026-11-14). Everywhere else id-shaped text is masked like free text. It drops keys ending in phone, mobile, email, name, address, street, landmark, line1/2, pincode, gstin, note, message, text, comment, password, token, otp, secret, userId, customerId, starting with user/customer/lat/lng/lon/ip; drops string values with an email or a 7+ digit run (any script) or longer than 200; nesting ≤ 3, arrays ≤ 50; `query` becomes `query_length`.
- **Tests:** `apps/api/test/monitoring.test.ts` (payload, consent gate, scrubbing, sender retries/4xx, forwarder batching/drop/read failure), `packages/db/test/events.test.ts` (reader consent filter, lag, exact cursor).
- **Not yet:** identify (web visitor ↔ signed-in user, needs consent sync to the server), person profiles, PostHog feature flags/experiments.
- **Refund events (2026-11-15, spec 05):** server events `refund_requested` (refundId, orderCode, amountPaise, source, reasonCode, by system|staff), `refund_approved` (refundId, amountPaise, hoursWaiting), `refund_rejected` (refundId, amountPaise, reasonCode), `refund_initiated`, `refund_processed` (refundId, amountPaise, daysFromRequest), `refund_failed` (refundId, amountPaise, failureCode), `refund_needs_reconciliation` (refundId, amountPaise, code); 2026-11-16: `refund_reconciled` (refundId, amountPaise, outcome `refunded_full|refunded_other_amount|not_refunded`, reasonCode), `refund_requested_after_close` (refundId, paymentId, amountPaise), `credit_note_issued` (refundId, creditNoteNumber, totalPaise) — ids, codes and paise only, never notes or payout details. Click ids added: `admin_refund_settle_open`, `admin_refund_settle_<outcome>`. Click ids on the website: `admin_refund_view_<view>`, `admin_refund_approve`, `admin_refund_reject`, `admin_refund_mark_paid`, `admin_refund_show_destination`, `order_refund_contact_support`.

- **Sign out of all devices (2026-11-28):** server event `account_signed_out_all` (no props; the actor is `userId`), written with the audit row `auth.sessions_revoked` in one transaction by `POST /v1/me/sessions/revoke-all`. Client `click` ids from the Security card: `signout_all_open`, `signout_all_confirm`, `signout_all_failed_<rate|network|unavailable>`. No tokens, uids or device data.
- **Change password (2026-11-29):** server event `account_password_changed { signOutOthers: boolean }` (the actor is `userId`), written with the audit row `auth.password_changed` in one transaction by `POST /v1/me/password`; no password data. Client `click` ids from the Security card: `password_change_ok_keep`, `password_change_ok_others`, `password_change_failed_<wrong_current|weak|same|rate|network|unavailable>`, `password_change_invalid_*`. Resume has no analytics event (audit rows `auth.session_resumed`, `auth.session_replay_detected` only).
- **Customer account (2026-11-15):** server events `address_saved` (addressId, label, isDefault, action created|updated), `address_deleted` (addressId), `vehicle_saved` (vehicleId, type, fuel, action created|updated), `vehicle_deleted` (vehicleId) and `profile_updated` (field names only), written in the transaction of the change (spec 01). No name, phone, address text or registration number. The old client names `address_added` / `vehicle_added` in the catalogue are superseded by these server events.
- **Transactional email events (2026-11-15, spec 10):** server `email_sent {template, locale}` and `email_failed {template, code}`, written by the worker's dispatcher after the outbox row is recorded (failed = permanent error or retries used up; `code` is the provider code such as `resend_422`). Template key and language only: never an address, name or text. The client event `admin_notifications_change` gains actions `reset` and `test_sent` (Admin → Emails).
- **Notification inbox events (2026-11-25, spec 10):** client `notification_dismissed {kind, priority: urgent|action|info|success, channel: bell|centre}` (one notice removed), `notifications_cleared {count, channel}` ("Clear all read"), `notifications_restored {count}` (Undo); `notification_opened` and `bell_opened` are unchanged. Kinds, priority codes and counts only, never the text of a notice. Removing a notice deletes the inbox row after 7 days but never these events (append-only).
- **Bell and web push events (2026-11-15, spec 10):** client `bell_opened {unread}` (0–100), `notification_opened {kind, channel: bell|centre|push}`, `push_prompt_shown {variant: normal|ios|denied}`, `push_prompt_answered {answer: turn_on|not_now|ios_done}`, `push_enabled {source: card|settings|softask}`, `push_disabled {source: settings|sign_out}`; soft-ask sheet (2026-12-21): `push_softask_shown {moment: order|booking|account|general, variant: normal|ios}`, `push_softask_allowed {moment}`, `push_softask_dismissed {moment, how: not_now|esc|backdrop}`, `push_permission_result {result: granted|denied}`; server `push_sent {kind}` and `push_failed {code}` (written by the dispatcher after the outbox row is recorded; `code` is Firebase's error code or `no_device`/`token_gone`) and `marketing_consent_changed {granted, noticeVersion}` (the promotions switch; the append-only `consents` row carries the same). `admin_notifications_change` is also sent by the Messages editor (target = the message kind, actions `saved`/`reset`). Never a token, a message text or a notification body; `push_prompt_shown` denied variant is reserved for the settings card.

- **Trust wording (2026-11-15):** server event `trust_line_edited {placement, locale, action}` (placement = the line's
  slot, e.g. `checkout`; action `published` or `unpublished`), written in the same transaction as the content publish or
  unpublish, next to `admin_content_published`. Click `labour_redo_claim_open` (data-track on the bill's "Ask for a free
  redo" link) and `admin_agreement_clause_added` (click). `support_ticket {action:'created', kind:'labour_redo'}` carries
  the new kind. No event on the trust lines themselves (copy only). Quote close: `quote_declined_other` now also covers
  "no reason given" (dark-pattern audit F2).

## Home servicing events (2026-11-15)

Server events (same transaction as the change; codes, ids and enums only): `service_requested.mode` and `service_status_changed.mode` (`workshop|home`, optional on events stored before this), `home_visit_arrived { requestCode, workshopId, via: code|override }`, `home_move_proposed { requestCode, workshopId, reasonCode, transport }`, `home_move_answered { requestCode, workshopId, accepted }`, `home_visit_fee_waived { requestCode, workshopId, reasonCode }`, `workshop_home_settings_saved { workshopId, homeService, radiusKm, feePaise, homeServices, by }`. Client event: `service_mode_selected { mode }` (finder and booking form). Click ids via `track('click')`: `workshop_home_arrived`, `workshop_home_move_offered`, `workshop_home_fee_waived`, `workshop_home_settings_saved`; `data-track`: `account_verify_email_check_again` (spec 01), `address_pin_use_location`, `address_pin_remove`, `workshop_home_move_open`, `workshop_home_waive_open`.

## Admin people screens (2026-11-15)

Server events (in the change's transaction): `admin_staff_role_changed` (action granted/revoked, target user id, role key, whether a city limits it) and `admin_customer_viewed` (customer id, whether contact details were unmasked). Client events (strict schemas, no query text): `admin_staff_screen` (grant_opened / grant_saved / revoke_confirmed), `admin_customer_search` (kind code/email/phone/name, result count) and `admin_audit_search` (number of filters filled, result count).

## CSV exports (2026-11-15)

Server events (in the same transaction as the audit row): `admin_export_run { dataset, rangeDays, rowCount, masked }` when a file is prepared and `admin_export_downloaded { dataset, rowCount }` when it was streamed. Client event `admin_export_action { dataset, action: requested | downloaded | refused }` (strict; never the dates, the city or any row content).

## Job photos (2026-11-15)

Server events (same transaction; ids, codes and counts only, never a path or file name): `service_photo_added { requestCode, workshopId, stage: before|after, bytes }`, `service_photo_removed { requestCode, workshopId, stage }`. Client event: `service_photos_viewed { surface: request|workshop, count }` when a viewer opens.

## Shop portal tier 1 events (2026-11-15)

- **Server events** (`packages/shared/src/analytics.ts`): `shop_busy_set` (shopId, mode `closed_today|hours|clear`, hours or null); `shop_team_invited`, `shop_team_invite_cancelled`, `shop_team_invite_accepted`, `shop_team_member_removed` (shopId only; never a phone or name).
- **Click ids (web):** `shop_busy_closed_today`, `shop_busy_hours`, `shop_busy_clear`, `shop_team_invited`, `shop_team_invite_cancelled`, `shop_team_invite_accepted`, `shop_team_invite_declined`, `shop_team_member_removed`; existing `shop_order_accepted`, `shop_order_declined`, `shop_delivery_confirmed` unchanged.

## Admin next tier part 2 events (2026-11-15)

Server events (same transaction as the change; codes, counts and ids only): `admin_policy_restored { key, locale, fromVersion, version }` (next to `admin_content_published` for every publish), `admin_layout_published { scope: global|city, action: saved|reset, hidden, tiles, mapDefault }`, `admin_setting_city_changed { key, action: overridden|reset }`, `admin_company_saved { filled, grievanceShown }`. Client event `admin_site_change` gained areas `policies` and `company` and actions `publish`, `restore`, `preview` (area `layout` action `publish` for the real-mode layout save); `fields` is a count. Click id `admin_policy_preview_call` (preview call link), `footer_grievance_email` and `footer_grievance_phone` (footer links, only once the admin fills the officer).

## Workshop analytics events (2026-11-15)

Client (strict schemas in `packages/shared/src/analytics.ts`): `workshop_analytics_viewed {rangeDays}` (portal Performance loaded for a range of 1 to 180 days; the design wrote `range_days`, the catalogue uses camelCase like every other prop) and `admin_analytics_tab {tab: overview | workshops}`. Click ids: `workshop_performance_toggle`, `workshop_analytics_preset_{30|90}`, `workshop_analytics_retry`, `admin_analytics_tab_{overview|workshops}`, `admin_workshop_analytics_sort`, `admin_workshop_analytics_retry`.

## Support threads (2026-11-15)

Server events (same transaction; ids, codes and counts only, never text, a path or a payout value): `support_thread_opened { ticketCode, subject: order|service, issueCode, reopened, photos }`, `support_attachment_added { count, bytes }`, `support_refund_destination_saved { ticketCode, kind: upi|bank, replaced }`, `support_refund_from_ticket { ticketCode, orderCode, amountPaise, reasonCode }`. Client event `support_ticket` gains actions `thread_opened`, `thread_reopened`, `photos_attached`, `destination_saved`, `refund_requested` and the optional `issue` (code). Click ids: `order_support_thread`, `service_support_thread`.

## Coupon events (2026-11-15)

Client `apply_coupon { result: applicable|refused|applied|removed, reason: <COUPON_REASONS code>|null, funder: mechdost|shop|null }` (the typed code is never recorded; hard rules 9 and 16). Server events in the same transaction: `coupon_redeemed { couponId, orderCode, discountPaise, funder, kind }`, `coupon_released { couponId, orderCode }`, `admin_coupon_saved { couponId, action, funder }`, `admin_coupon_paused { couponId, paused }`, `shop_coupon_decided { couponId, shopId, decision }`.

## Workshops tier 1 events (2026-11-15)

Server (same transaction; ids, codes, counts only): `workshop_slot_capacity_set {workshopId, hour, capacity}`, `workshop_profile_saved {workshopId, fields[], busy, by}`, `workshop_change_requested {workshopId, kind}`, `workshop_change_decided {workshopId, kind, approved}`, `service_slot_booked {requestCode, workshopId, hour}`, `service_rescheduled {requestCode, workshopId, count, fromDate, toDate}`, `service_acceptance_expired {requestCode, workshopId, waitedMinutes}`. Client: `booking_rescheduled {code, workshop, slot}`, `workshop_profile_viewed {}`.

- **Shop portal tier 2 (2026-11-15):** server events `shop_csv_previewed` (shop, rows, errors, changes), `shop_csv_applied` (shop, stock, on/off and price-request counts), `shop_packing_slip_viewed` (shop, order code), `shop_performance_viewed` (shop), `partner_status_checked` (found yes/no, no identifiers). Client clicks: `shop_csv_template`, `shop_csv_check`, `shop_csv_apply`, `shop_slip_open`, `shop_slip_print`, `shop_perf_30`, `shop_perf_90`, `partner_status_found`, `partner_status_miss`. No cell text, names or phones in any property.
- **Shop staff performance (2026-11-16):** server event `shop_staff_performance_viewed` (`shopId`, `scope` `owner` or `self`, `days` 30 or 90; one per view, written with the read); client `click` ids `shop_staff_perf_30`, `shop_staff_perf_90` and `data-track="shop_staff_performance_toggle"` on the section toggle. No per-ping live events (spec 10).
- **Not-found page (2026-12-22):** client `data-track` id `not_found_sign_in` (the "Sign in" line of every 404, shown to everyone, signed in or not).
- **Ustaad profile photo (2026-12-01):** server `ustaad_profile_photo_set { memberId, replaced }` and `ustaad_profile_photo_removed { memberId, by: member|staff }` (pseudonymous, no media id); client `data-track` ids `ustaad_profile_photo_pick`, `_save`, `_cancel`, `_remove` (spec 23 § 21z.10).
- **Ustaad community rules link (2026-11-27 night):** client `click` ids `ustaad_rules_link_home`, `_jobs`, `_me`,
  `_report`, `_dm_report`, `_composer`, `_held_note` (spec 23 § 21i). Local drafts send no events (text stays on the
  device).

### Support next tier items 4 to 7 (2026-11-15)

Server events (same transaction; codes and counts only): `support_ticket_assigned { assigned, self }`, `support_canned_reply_saved { created, active }`, `support_ticket_closed { reason: auto|staff, kind }`, `support_guest_ticket_created { kind }`, `support_guest_reply { ticketCode }`, `support_deletion_requested { ticketCode }`, `support_deletion_confirmed { ticketCode }`. Client event `support_ticket` gains actions `assigned`, `canned_inserted`, `guest_created`, `guest_looked_up`, `guest_reply`, `deletion_requested`, `deletion_confirmed`. Click ids: `support_deletion_ask`, `support_deletion_confirm`. No name, phone, key or message text is ever an event property.

## Catalogue tier 2 events (2026-11-15)

Server (same transaction; ids, codes, counts, enums only): `admin_reco_rule_saved {ruleId, action created|updated|deleted, active}`, `copurchase_computed {pairs}`, `consent_changed {purpose marketing|analytics, granted, noticeVersion}`, `data_export_requested {exportId}`, `data_export_ready {exportId, bytes}`, `data_export_failed {exportId, errorCode}`, `data_export_downloaded {exportId}`, `waitlist_joined|left|notified {pincode}`. The PIN is a place, not a person; no contact detail, no export content, no rule text. Client: generic `click` through `data-track` ids `privacy_delete_request` (deletion hook) and `waitlist_join_click`; recommendation cards are Server Components, so there is no `reco_impression` yet (spec 11 lists `reco_*` for later).

## Product photos, cart and wishlist events (2026-11-15)

Server (same transaction as the change; ids, codes and counts only): `product_photo_added { productId, photoId, by: staff|shop, status }`, `product_photo_removed { productId, photoId }`, `product_photo_reviewed { productId, photoId, decision, reasonCode|null }`, `product_photos_reordered { productId, count }`, `cart_merged { kept, added, dropped }`, `cart_replaced { lines, dropped }` (no prices), `wishlist_changed { productId, on, count }` (only real changes). Order again (2026-11-22): server `order_again { orderId, added, missing }` (order id and counts, in the same transaction as the cart change; no names, no prices); client `order_again_clicked { code, source: list|page }` (the UI action; the public order code is not personal data; the outcome is the server event, so the two are never summed), plus the generic `data-track` click `order_again_cart` on the "Go to cart" link. Mechanic Network (2026-12-13): client `order_reorder { items, unavailable }` (counts after a reorder; items = products now in the cart, unavailable = not added or unavailable), `ustaad_me_shortcut { to: orders|services }`, generic clicks `ustaad_nav_orders`, `ustaad_nav_services` (rail). Client: `wishlist_toggled { slug, on, source: card|page|account }`, `wishlist_undo { slug, source: account }` (Undo on the wishlist page put a removed product back; 2026-12-15, slug and place only), `wishlist_sign_in_prompted { slug }`; photo editor and queue buttons use `click` ids `product_photo_added_staff|added_shop|reordered|removed|approved|rejected`.

- **Workshops tier 3 (2026-11-15):** server events `service_bill_pay_started` (reserved), `service_bill_paid { requestCode, workshopId, amountPaise, via: online|workshop, method }`, `service_bill_payment_failed { requestCode, amountPaise, method }`, `service_bill_late_capture { requestCode, amountPaise, reason: settled|cancelled }`, `service_cancelled_by_staff { requestCode, workshopId, fromStatus, reasonCode, refundRequested }`; `service_status_changed` carries `by: admin` for a staff cancel. Click ids: `service_bill_pay_online`, `admin_service_routed_top`, `admin_service_routed_other`, `admin_service_cancelled`. Codes, ids and paise only.

## Coupon follow-up events (2026-11-16)

Client: `offers_viewed { count }`, `offer_code_copied { kind }` (never the code), `apply_coupon.result` gains `automatic` (an automatic offer was found for the cart). Server: `coupon_redeemed` gains `source: code|automatic`; `coupon_released` gains `reason: order_closed|order_refunded`; new `admin_coupon_usage_viewed { couponId }` (first page only); `admin_export_action.dataset` accepts `coupon_usage`.

## Sign-in failure event (2026-11-16)

Client email-link page `/auth/action` (2026-11-23): `auth_email_action_opened { mode }`, `auth_email_verified { mode: verifyEmail|verifyAndChangeEmail }`, `auth_password_reset_done {}`, `auth_email_action_failed { mode, code }` where `mode` is the Firebase action mode and `code` an `auth/...` code, `missing` (no usable code in the link) or `unknown`; never the code in the link, an email or free text (strict schemas in `CLIENT_EVENT_SCHEMAS`).

Server event (2026-11-24): `auth_email_action_requested { mode: resetPassword|verifyEmail, queued }` — a reset or verification email was asked for; `queued` false when nothing was sent (no account for the address, already verified). `userId` is set only for a verification request (signed in); never the address or the code. Written with the outbox row in one transaction (`queueAuthActionEmail`).

Server event (2026-11-24): `auth_password_changed_notified { outcome: queued|duplicate|no_recent_change }` - the page announced a password change; `queued` a notice went to the outbox, `duplicate` that change was already announced, `no_recent_change` Firebase shows no change in the last 10 minutes (or no such account). No user id, never the address. Written with the outbox row in one transaction (`queuePasswordChangedEmail`, `recordPasswordChangeSkipped`).

Client `auth_code_failed { stage: send|confirm|link|password|exchange|profile|save, code, path }`: a step of a sign-in, sign-up or reset failed (send and confirm since 2026-11-16, every step since 2026-12-24). Stages: `link` = email and password (or a new password) at Firebase; `password` = our `POST /v1/auth/password`; `exchange` = our token for a Firebase session; `profile` = reading or saving `/v1/me`; `save` = the browser could not keep or drop the sign-in (the flow goes on, spec 01). `code`: Google's (`auth/…`), our API's (`api/TURNSTILE_FAILED`, else `http/503`), `net/lost` (no answer), the browser's storage (`store/timeout|quota|other`, which Firebase reports as `auth/internal-error`), the kind of any other error (`js/TypeError`), or `unknown` (a check without a code to check). Characters Google's codes should not have become dashes: a refused SMS is `auth/error-code:-39` in the SDK and `auth/error-code-39` here (before 2026-12-24 it was stored as `unknown`); a strict regex in `CLIENT_EVENT_SCHEMAS`, never the phone number or any free text. `auth_timing` carries the same code as `failCode`. Emitted only through `authFailed` (`lib/auth/auth-failure.ts`, called by the Firebase client, so the partner status check is covered too), which also **reports it to Sentry for every visitor**, analytics allowed or not: an operational error is an essential event (see "Consent-gated" above). The report holds the stage and the code, nothing else; slips and limits (wrong or expired code, wrong password, a wait, a blocked account) are not reported. Lets us tell reCAPTCHA/App Check problems from quota and network problems in production.

## Audience entry events (2026-11-22)

Click ids (`data-track`, delegated `click` event): `home_audience_retail`, `home_audience_garages`, `home_audience_fleets` (the three cards of the home band, one link per card); `nav_business` (header link), `footer_business_garages`, `footer_business_fleets`, `footer_business_bulk` (footer column "For business"); on the landing pages `business_garages_reorder`, `business_garages_apply` (the page's primary action) and `business_fleets_apply`; since 2026-12-06 both `*_apply` ids open the bulk price request `/quotes/new` ("Ask for a bulk price", the trade/fleet application was merged into it) and `business_garages_bulk` is no longer emitted (the card link duplicated the primary action). No new event types, no personal data.

Mechanic Network entry points (founder 2026-11-30, "mechanics can atleast find the mechanic network easily"), same delegated `click` event: `home_audience_mechanics` (fourth home band card), `nav_mechanics` (header link), `footer_mechanic_network` (footer "For business" column), `menu_mechanics` (account menu: customers, staff and members; workshop accounts no longer since 2026-12-06), `workshop_portal_mechanic_network` (workshop portal Today card; removed 2026-12-06), and on `/mechanics` `mechanics_apply` (primary action for visitors and non-members), `mechanics_sign_in` (signed-out secondary link), `mechanics_open_network` (primary action for members) and `mechanics_workshop_portal` (2026-12-06: a workshop account, which does not get network access, goes back to its portal). No new event types, no personal data.

"For mechanics" home band (founder 2026-11-30, promote the network), same delegated `click` event: `home_mechanics_join` (signed-out pitch, primary: the mechanic application), `home_mechanics_how` (signed-out pitch, secondary: `/mechanics`), `home_mechanics_open` (member card: open the network). No properties beyond the click id.

Mechanic Network entry and exit (founder 2026-12-03), same delegated `click` event, no properties beyond the click id
and path: `home_mechanics_network` (home band, signed out: See the Mechanic Network → `/ustaad`),
`home_audience_mechanics` (unchanged id; the card now opens `/ustaad` unless the network is off), `mechanics_see_network`
(`/mechanics` under the intro → `/ustaad`), `ustaad_back_to_site` (network header logo, desktop rail, Me page →
MechDost home; replaces `ustaad_shell_home_logo`), `ustaad_staff_console` (staff card in the network → Admin →
community console). The last two are in the typed network catalogue (`packages/shared/src/ustaad/analytics.ts`).

Read-only staff view (founder 2026-12-03, Q-U-STAFF1; spec 23 § 21-SV), same delegated `click` event, typed in the
network catalogue: `ustaad_staff_read_console` (the "Staff view, read only" note → Admin → community console),
`ustaad_staff_read_home` (the members-only card a staff reader sees on Create, Me, Messages, Saved… → network home).
`ustaad_staff_read_started` (once per page session in the read-only view; pseudonymous, no ids; security review
M2), `ustaad_staff_read_city` (a multi-city staff reader picked the city of the city lists; the code is not sent).
Moderation from the read-only view reuses `ustaad_staff_menu_opened` and `ustaad_staff_action` (§ Mechanic Network staff
tools below): no new event, no member id, no text.

"Your partner space" (founder 2026-12-01, signed-in partners), same delegated `click` event, no properties beyond the click id: `home_partner_space_open_<kind>` and `partners_partner_space_open_<kind>` (dashboard buttons; `<kind>` = `shop`, `workshop`, `delivery_agent`, `mechanic`), `home_partner_space_apply_<kind>` and `partners_partner_space_apply_<kind>` (quiet "Also …? Apply" links; `<kind>` = `seller`, `garage`, `mechanic`, `delivery_agent`), `footer_partner_dashboard_<kind>` (footer dashboard link in place of "Apply as …"; apply-kind slug). No person data (pseudonymous analytics): the id names only the button pressed.

## Business applications (design 2026-11-22)

Server: `business_application_submitted { kind, signedIn }`, `business_application_decided { kind, decision: approved|rejected|closed, reasonCode }`, `trade_account_verified { via: application|restored }`, `trade_account_revoked { reasonCode }`. Ids and codes only. Click ids (web): `business_apply_trade`, `business_apply_fleet`, `admin_business_in_review`, `admin_business_approved`, `admin_business_closed`, `admin_trade_revoked`, `admin_trade_restored`.

- 2026-11-23 (Exide import): server event `admin_exide_imported` (products created, updated, archived, packs created); one per committed run of `pnpm db:import:exide`; dry runs are not counted.
- 2026-11-23 (Amaron import): server event `admin_amaron_imported` (same props: products created, updated, archived, packs created); one per committed run of `pnpm db:import:amaron`; dry runs are not counted.
- 2026-11-24 (Tata Green import): server event `admin_tatagreen_imported` (same props: products created, updated, archived, packs created); one per committed run of `pnpm db:import:tatagreen`; dry runs are not counted.
- 2026-11-24 (CEAT and MRF tyre imports): server events `admin_ceat_imported` and `admin_mrf_imported` (same props: products created, updated, archived, packs created); one per committed run of `pnpm db:import:ceat|mrf`; dry runs are not counted. Pictures shared across sizes add `product_photo_added` events as before (one per photo row).
- 2026-11-24 (Apollo tyre import): server event `admin_apollo_imported` (same props as the CEAT and MRF events); one per committed run of `pnpm db:import:apollo`; dry runs are not counted. The run also archives old `vredestein` products (not imported: India only). From the same date the CEAT, MRF and Apollo events count one product per tread pattern and `packsCreated` counts sizes.
- 2026-11-25 (HP and BPCL MAK lubricant imports): server events `admin_hp_imported` and `admin_bpcl_imported` (same props as the tyre import events: products created, updated, archived, packs created); one per committed run of `pnpm db:import:hp|bpcl`; dry runs are not counted. A product here is one oil and grade; `packsCreated` counts packs.
- 2026-11-25 (Servo import): server event `admin_servo_imported` (same props as the HP and BPCL events); one per committed run of `pnpm db:import:servo`; dry runs are not counted.
- 2026-12-17 (SKF import): server event `admin_skf_imported` (same props as the Servo event); one per committed run of `pnpm db:import:skf`; dry runs are not counted.
- 2026-12-17 (Motul import): server event `admin_motul_imported` (same props as the Servo and SKF events); one per committed run of `pnpm db:import:motul`; dry runs are not counted.
- 2026-11-22 (catalogue groups): server events `admin_group_switched` (kind, slug, hidden, reason code, products affected), `admin_products_bulk` (action publish/unpublish/set_mrp, count), `admin_catalogue_v2_imported` (created, updated, packs, MRPs filled); client clicks `admin_group_hide_open`, `admin_group_show_open`, `admin_group_hidden`, `admin_group_shown`, `admin_bulk_publish`, `admin_bulk_unpublish`, `admin_bulk_mrp_saved`, `admin_mrp_saved`.

- **Customer refunds page (2026-11-23, spec 05):** client `my_refunds_viewed {count, inProgress}` (0–50 each; refunds shown and how many are not yet completed or declined; never ids or amounts); clicks `my_refunds_target`, `my_refunds_support`, `my_refunds_more`, `my_refunds_empty_orders`, `order_refunds_all` (order page link), `menu_refunds` (account menu).
- **"Your savings" (2026-11-26, personalisation phase 4):** client `savings_viewed {surface: order|cart|checkout|account,
state: final|estimate|empty, band: zero|lt_100|lt_500|lt_2000|gte_2000, excluded}` (once per figure shown; the
  amount is only a rupee band, never the amount, the order code or the period label; `excluded` = lines without a
  printed MRP, capped at 99); clicks `savings_breakdown` (account card "How it adds up"), `savings_empty_shop`
  (empty card). The ledger itself (`customer_savings_entries`, spec 14) is the per-order ML record.

- **Admin settings screen (2026-11-24, spec 08):** client `admin_settings_nav {category, via: list|select|search}` (category code; since 2026-12-26 `list` = a row of the list of categories, `select` = the category menu), `admin_settings_search {results}` (count only, never the words, sent after a pause in typing), `admin_settings_discard {fields}`, `admin_settings_confirm {outcome: saved|cancelled, risky}`; saves and resets still send `admin_site_change` (area `settings`). Side menu (2026-12-26): click ids `admin_side_fold`, `admin_side_open`, `admin_rail_<group>`.
- **Admin shell (2026-12-13, spec 08):** client clicks `admin_part_<section>_<part>` (tab chosen), `admin_tree_<group>_open|close`, `admin_palette_open`; no text typed in the palette is sent.
- **Admin search and Home (2026-12-25, spec 08 "Admin usability, stage 1"):** client `admin_palette_go { dest, from: recent|screens|results|records }` replaces the click of the same name: `dest` is the code of the place opened (`orders`, `customers.tab.cod`, `settings.cat.payments`, `ustaad.tab.verify`), `from` the list it stood in. Never the typed words. Client `admin_home_today_open { figure: orders|value|accounts|visitors }` when a figure of Today is opened; click `admin_home_today_table` for its table. `admin_audience_view { range: today, from: overview }` still says that Home showed the visitors.
- **Records in the admin search (2026-12-26, spec 08 "Admin usability, stage 3"):** client `admin_record_search { kinds, results, failed }` (counts only) when the records answer; `admin_palette_go` for a record carries `dest: record.<kind>`, never its code or id. Click `admin_catalogue_change_price`. Never the typed words.
- **Admin, stage 2 (2026-12-25, spec 08 "Admin usability, stage 2"):** clicks only, codes only: `admin_view_details_on|off`, `admin_view_compact_on|off` (the "…" menu); `admin_analytics_custom`, `admin_analytics_apply`, `admin_analytics_more_charts`, `admin_analytics_widen`; `admin_quiet_<queue>_history|accounts` (the one step of an empty queue); `admin_applications_tab_waiting|decided`, `admin_applications_decided`; the tab rows `admin_delivery_tab_<tab>`, `admin_quotes_tab_<view>`, `admin_reviews_tab_<state>`, `admin_garage_tab_<tab>`, `admin_notifications_tab_<tab>`, `admin_chatbot_tab_<tab>`, `admin_cod_tab_<state>`. `admin_growth_view.preset` is worked out from the page's one date control: today, 7d, 30d, month, else `custom`.

### One definition of a visitor (2026-12-25)

A visitor is a distinct pseudonymous `anonymous_id` with a web or app event, without the devices that completed a staff sign-in in the 90 days before the range. One place: `packages/db/src/repo/web-visitors.ts`, used by the visitors report, Growth's figures, the Links report and, since 2026-12-25, the dashboard's traffic (visitors, visits, product views, searches, the first three steps of the funnel, most viewed products). Until then the dashboard counted our own devices too, so the funnel of the same page could show more people than its first figure. **Visible from the release on:** those numbers of Analytics fall by our own share, for past days as well, because nothing is stored per report.
Product gallery (2026-11-24, client): `product_photo_selected { index, method: thumb|arrow|swipe|key }` when the shown photo changes, `product_photo_viewer_opened { index, count }` when the full view opens. No paths or names.

- **Roadside assistance (2026-11-24, spec 22):** server events (same transaction as the change; ids, codes, enums and integer paise only) `rsa_created { requestCode, vehicleType, problemType|skipped, advancePaise }`, `rsa_fee_paid { requestCode, amountPaise, method }`, `rsa_offered { requestCode, workshopId, attempt, distanceM }`, `rsa_accepted { …, secondsToAccept }`, `rsa_declined { …, reasonCode }`, `rsa_timeout`, `rsa_en_route`, `rsa_arrived { …, via: code|override }`, `rsa_billed { …, totalPaise, lines, balancePaise }`, `rsa_completed { …, totalPaise, via: online|cash|advance_covers }`, `rsa_cancelled { requestCode, by, reasonCode, refundRequested }`, `rsa_late_capture { requestCode, amountPaise, reason }`, `admin_rsa_settings_saved`, `workshop_rsa_opt_in_saved`. Client events: `rsa_started { path }`, `rsa_location_set { via: gps|pincode, inArea }`, `rsa_problem_selected { code }` (a problem type or `skipped`; `unknown` is "I don't know"), `rsa_sos { channel }`. Not emitted yet: `rsa_line_approved`, `rsa_share_opened` (phase 3). Never the location or the note.

- **Roadside bill safeguards (2026-11-24, spec 22):** server events `rsa_bill_disputed { requestCode, totalPaise }` (the customer questioned the bill) and `rsa_cash_marked { requestCode, workshopId, amountPaise }`.

- **Search by size (2026-11-25, spec 02):** client `search_size_match_clicked { slug, sku, source: suggest|results }`: a product found by one of its sizes was opened from the suggestions (`suggest`) or the "Size … available" chip on a result card (`results`) with that size preselected. Slug and SKU only, no query text; join to `product_size_selected` (`source: link`) which fires on arrival.
- **Roadside promotion (2026-11-24, spec 22 "Where it shows"):** no new event types. Click ids (`data-track`, delegated `click`): `nav_roadside` (header), `tab_roadside` (tab bar), `home_roadside` (home band), `workshops_roadside` (card at the top of /workshops), `shop_search_roadside` (card above `/shop?q=` results), `footer_roadside`; the search palette row counts `click` with id `header_search_roadside`. No personal data; the search words are not recorded by these clicks.
- **Sizes (2026-11-24, spec 02):** client `product_size_selected { slug, sku, source: tap|link|fit }` (a size chosen on a product sold in several sizes; `link` = opened by `?size=`, `fit` = preselected because it fits the saved vehicle; never the vehicle); click `card_choose_size` (the card's "Choose size" link); server `admin_variant_changed { productSlug, sku, action: added|edited|archived|restored }`; admin clicks `admin_size_saved`, `admin_size_added`, `admin_size_archived`, `admin_size_restored`.

Client `auth_signin_throttled { waitSeconds, flow: password|staff_code|reset, path }` (2026-12-03, Q-SEC-3): the API refused a password try inside the account's growing wait (429 `ACCOUNT_LOCKED`); `waitSeconds` is the wait it named (1 to 86400). Never the phone, email or account. Strict schema in `CLIENT_EVENT_SCHEMAS`; emitted from `login-flow.tsx` (`startWait`). Click `login_stuck_reset`: the inline phone-code reset offer shown after 5 wrong-password answers in a row. Read with `select props->>'flow', count(*), percentile_disc(0.5) within group (order by (props->>'waitSeconds')::int) from events where event = 'auth_signin_throttled' and occurred_at > now() - interval '7 days' group by 1;`

Client `auth_code_retry { code, path }` (2026-12-01): a phone-code send failed in a way that may pass and was tried once more with a new verifier (until 2026-12-25 only a refused reCAPTCHA token; which codes: the table in spec 01 "One silent second try"); `code` is the first Firebase code only (`unknown` for none, or one in Google's own words), never the number. `auth_timing.smsSendMs` includes the second try. When both tries fail, `auth_code_failed` has `code` (the last failure) and, if it was another one, `firstCode`. Strict schema in `CLIENT_EVENT_SCHEMAS`; emitted from `sendPhoneCode`. Compare with `auth_code_failed` to see how many retries healed.

Client `auth_timing.botCheckSkipped` is true since 2026-12-24 also when a confirmed SMS code stood in for the Cloudflare check (end of sign-up and of a reset by phone, spec 01). Who asked for a code is **not** an analytics event: the number lives only in `auth_code_attempts` (spec 01, 13, 14). The staff screen sends `click` ids `admin_signups_view_<unfinished|all>`, `admin_signups_call`, `admin_signups_marked_<called|sorted>`, without a number or an id.

Client `code_submitted { kind: signup|reset|staff|partner_status|delivery, auto: boolean, path }` (2026-11-25): a one-time or delivery code was sent for checking; `auto` is true when the field sent it by itself at full length, false for the Submit button. Never the code. Strict schema in `CLIENT_EVENT_SCHEMAS`; emitted from `login-flow.tsx`, `partner-status.tsx`, `shop-portal.tsx`, `shop-portal-api.tsx`. Success or failure is read from the next event (`click` ids such as `sign_up`, `shop_delivery_confirmed`, `shop_delivery_code_wrong`, `auth_code_failed`).
Client `auth_timing { flow: password|staff_code|signup|reset, outcome: ok|bot_check_failed|invalid|error, botCheckMs?, apiMs?, smsSendMs?, codeConfirmMs?, finishMs?, exchangeMs?, srvMs?, srvRateMs?, srvBotMs?, srvDbMs?, srvPwMs?, srvStaffMs?, srvSessionMs?, srvTokenMs?, codeStepMs?, captchaWarm?, sendWaitMs?, fbVerifyMs?, fbLookupMs?, fbTokenMs?, totalMs, challengeShown, botCheckSkipped, failCode?, path }` (2026-11-25, staff sign-in report; 2026-12-02: `exchangeMs` = the browser's Firebase custom-token exchange, part of `apiMs`; `srv*` = the API's own Server-Timing split of a successful answer: total, limits, Cloudflare, database, Firebase password check, staff phone-token check, device row, token signing; `finishMs` is now ~0 because the answer carries the profile); 2026-12-02 pass 2: `codeStepMs` = staff, button to code step on screen (the SMS send runs behind the open step, so the staff `flow=password` event is sent when the send answers and its `totalMs` still includes it), `captchaWarm` = `cold|pending|ready|failed`, where the reCAPTCHA Enterprise warm-up stood when the send started; 2026-12-03 staff confirm speed (`staff_code` only): `sendWaitMs` = the code check waiting for the SMS send it belongs to (~0 when the code came by SMS; now inside `totalMs`), and from the browser's Resource Timing (`lib/auth/google-split.ts`, durations only) `fbVerifyMs` = Google checking the code (`accounts:signInWithPhoneNumber`, part of `codeConfirmMs`), `fbLookupMs` = the SDK's two user reloads (`accounts:lookup`, after the confirm and after the exchange, summed), `fbTokenMs` = the custom-token exchange call (`accounts:signInWithCustomToken`, part of `exchangeMs`); absent where Resource Timing is missing: one event per sign-in attempt from `login-flow.tsx` (`lib/auth/auth-timing.ts`, `performance.now()` deltas in whole ms, 0 to 600000; a stage that did not run is absent; a stage that ran twice adds up). `flow=password` ends after the SMS send for staff (`smsSendMs`) or after the profile load (`finishMs`) for everyone else; `staff_code` covers the code check, the second call and the profile load; `signup` is the sign-in after the account was made; `reset` the sign-in after a phone reset. `botCheckSkipped` = the second staff call went with the signed challenge instead of Cloudflare. No account, phone, email or text. Stored like every client event, so only for visitors who allowed analytics. Read the last attempts: `select occurred_at, props->>'flow' flow, props->>'outcome' outcome, props->>'botCheckMs' bot, props->>'apiMs' api, props->>'smsSendMs' sms, props->>'codeConfirmMs' code, props->>'finishMs' finish, props->>'totalMs' total, props->>'challengeShown' shown, props->>'botCheckSkipped' skipped, props->>'codeStepMs' step, props->>'captchaWarm' warm, props->>'srvBotMs' srv_bot, props->>'srvPwMs' srv_pw, props->>'exchangeMs' exchange, props->>'sendWaitMs' send_wait, props->>'fbVerifyMs' fb_verify, props->>'fbLookupMs' fb_lookup, props->>'fbTokenMs' fb_token from events where event = 'auth_timing' order by occurred_at desc limit 50;`
Storefront edit shortcut (2026-11-25): client `admin_storefront_edit_clicked { slug, from: card|product }`, sent when catalogue staff press the pencil link on a card or the product page (no staff id; the session identifies the actor server-side).

## Vehicle segments (2026-11-25)

Since 2026-11-26 the shop's only vehicle filter (the 2W/3W/4W select and its click ids `shop_vehicle_<type>` are retired; old `?vehicle=` links redirect to the segment, spec 02). Client `shop_segment_filtered { segments: VehicleSegment[], count }` (the shop's chips changed; codes and a count, no text) and `home_segment_tile_clicked { segment }` (a "Shop by vehicle" tile). `admin_site_change` gains `area: 'segments'` (the segment panel saved). Registered in `CLIENT_EVENT_SCHEMAS` (strict), tested in `packages/shared/test/vehicle-segments.test.ts`.

## Ustaad Network admin (2026-11-26, spec 23 task G1)

Server `admin_ustaad_settings_saved { keys }`, `admin_ustaad_invariant_refused { key }`, `admin_ustaad_access_changed
{ from, to }` and `admin_ustaad_table_saved { table, action }` (`levels|badges|tags|words|reasons|reach_cities|
promotions|tutorial_cards|coachmarks`, `create|update|merge|move`); client `admin_ustaad_change { area, action,
fields }` from Admin → Network settings (area `preview_testers`, action `create|remove` added 2026-11-27). Codes and counts only, never the values or the words of a list.

Community console (G2, 2026-11-26): client `admin_ustaad_console_viewed { section }` (`queue|holds|appeals|verify|
members|legal|names|audit|settings`) and `admin_ustaad_console_action { action, outcome }` (`keep|remove|warn|
restrict|ban|ban_confirm|appeal_link|appeal_decide|media_view|thread_read|verify_approve|verify_reject|owner_link|
sanction|unban|unban_confirm|takedown|takedown_search|takedown_pick|name_add|name_toggle`, `ok|refused`;
`takedown_search|takedown_pick` added 2026-11-29 for the takedown item picker, SIM-B12). Never ids, handles, names or text; the
server records each decision itself (`ustaad_moderation_action`, audit rows).

## Mechanic Network settings that work (2026-12-24, spec 23 § 21-SET)

Server, no person beyond the event's own user id: `ustaad_question_closed { questionCode, reason: inactive, from: open|answered }` (member =
the asker), `ustaad_weekly_digest_sent { week, answers, replies, likes, questions }` (counts), `ustaad_media_budget_warned { percent,
budgetGb, warnPct }`. Client: the `click` id `ustaad_ask_paused_list` (the one way on from "New questions are paused");
`ustaad_data_saver { on }` as before, now for a choice saved with the member.

## Ustaad Q&A, Learn, pin, area and jobs screens (2026-11-26, spec 23 § 21c)

No new event names. The screens send the catalogue's client events `ustaad_voice_played {}` (a voice note in a
question or answer starts), `ustaad_video_played { secondsBand }` (once per Learn player, how long it actually played),
`ustaad_data_saver { on }` (Learn's switch), `ustaad_learn_completed { resource }` (first completion seen by the
phone) and the smart-correction events; every control also carries `data-track` (`ustaad_ask_*`, `ustaad_answer_*`,
`ustaad_voice_*`, `ustaad_learn_*`, `ustaad_pin_*`, `ustaad_area_zone`, `ustaad_job_*`). **2026-11-27 night (spec 23 § 10b):**
`ustaad_media_text_added { kind: audio|video, summary: bool, captions: bool }` when an upload declaration carries the
author's typed summary or captions (flags only, never the text); controls `ustaad_voice_cancel`, `ustaad_voice_summary`,
`ustaad_video_summary`, `ustaad_video_captions`. **2026-11-28 (voice-note player, spec 23 § 10b):**
`ustaad_voice_seeked { via: tap|drag|key|skip, seconds }` (whole second sought to, ≤ 3600; key seeks at most one
event a second) and `ustaad_voice_speed_changed { rate: '1'|'1.5'|'2' }`; never ids or text. Named in the existing
`ustaad_voice_*` family rather than the brief's `voice_note_*` so the catalogue stays one prefix per module; controls
`ustaad_voice_seek`, `ustaad_voice_back10`, `ustaad_voice_forward10`, `ustaad_voice_speed`. Questions asked, answers,
votes, best answers, job posts, applications and pin confirmations are counted server-side (spec 23 § 16). Never
text, names, phones or locations.

**2026-12-08 (voice first, spec 23 § 10c):** `ustaad_voice_started { screen, mode }`, `ustaad_voice_stopped { screen,
mode, reason: user|silence|max|error, seconds ≤ 600 }`, `ustaad_voice_used { screen, mode, words? }` (Speak to type:
how many words went into the field; a voice note: the take was kept) and `ustaad_voice_fallback { screen, to:
voice_note|keyboard, reason: unsupported|denied|no_speech|error }`. `mode` is `dictation` (browser speech to text) or
`note` (recorded voice note); `screen` ∈ `ask|answer|comment|message|new_thread|post|search|job_post|job_apply`
(`USTAAD_VOICE_SCREENS`). Counts and codes only, never the words. Controls: `ustaad_voice_dictate`,
`ustaad_voice_stop`.

**2026-12-20 (Speak to type through Sarvam AI):** `ustaad_voice_started/stopped/used` take an optional `engine:
browser|sarvam` (dictation only); `ustaad_voice_fallback.reason` adds `limit` (daily or site cap reached). Server event
`ustaad_dictation_transcribed { memberId, provider, status: ok|nothing_heard|failed, seconds, words, ms }`: counts and
codes only, never the audio or the words.

**2026-11-27 (QA batch A, spec 23 § 21h):** `ustaad_job_applicants_viewed { count }` — the employer opened the
applicants list of their job (rows on the first page). Moves on an application stay the server's
`ustaad_application_moved`.

## Ustaad feed and social screens (2026-11-26, spec 23 § 21g)

No new event names: the feed web screens send the catalogue's client events `ustaad_feed_viewed { tab }` (once per tab
shown), `ustaad_pdf_opened { pages }` (in-app PDF viewer opened, page count only, decision 2026-11-30), `ustaad_post_liked {}` and `ustaad_post_saved {}` (only when turned on), `ustaad_item_save_toggled { kind,
saved }` (the shared Save control for posts, questions, answers, jobs and lessons, 2026-11-28; no ids),
`ustaad_saved_filter { by, kind? }` (the Saved page: `by` is `all`, `kind` or `collection`; `kind` only for `by: kind`; never a
collection name or id) and `ustaad_collection_changed { action }` (`created`, `renamed`, `deleted`, `item_added`,
`item_removed`; Saved upgrade, spec 23 § 21i, 2026-11-28), and `ustaad_me_shortcut { to }` now also takes `saved` (and `my_posts`, `reactions` since 2026-11-30); Me → My posts and Liked / Kaam ka (spec 23 § 21z.8): `ustaad_my_posts_filter { kind }` (`all`, `post`, `question`, `answer`), `ustaad_my_post_deleted {}` (no id; the server event `hidden_by_author` keeps it), edit (spec 23 § 21z.9, 2026-12-01): server `ustaad_content_edited { kind, targetId, revision, held, fields }`, client `ustaad_edit_opened { kind, from }` and `ustaad_edit_refused { kind, reason }`, `ustaad_my_reactions_viewed { type }` (`like`, `useful`),
`ustaad_post_shared { channel }`
(`whatsapp`; Copy link sends no event), `ustaad_story_viewed {}` (once per story seen, not one's own),
`ustaad_video_played { secondsBand }` (feed and story videos, on tap), `ustaad_video_link_added { provider }` (a pasted
link recognised as a video in the composer, once per video) and `ustaad_video_link_played { provider }` (the YouTube
facade tapped; spec 23 § 10b, 2026-11-28), `ustaad_voice_played {}`, `ustaad_tag_opened {}`,
`ustaad_best_answer_opened {}` (a best answer opened from a Profile's "Best answers" tab, 2026-11-30),
`ustaad_promo_impression { promo, slot }`, `ustaad_promo_click { promo }` and `ustaad_promo_hidden { reason }`, plus
the smart-correction events from the composer and comments. Controls carry `data-track` (`ustaad_post_*`,
`ustaad_story_add`, `ustaad_header_messages`, `ustaad_rail_{network,messages,saved}`, `ustaad_teaser_*`). Posts,
stories, comments, follows, connections, blocks, mutes and reports are counted server-side (spec 23 § 16). Never
text, names, phones, tokens or locations; the teaser path is redacted to `/ustaad/s/:token` (`redactPath`).

**2026-11-27 (UI upgrade U1, spec 23 § 21i-U1):** `ustaad_shell_home_logo {}` (MechDost mark in the network header),
`ustaad_feed_new_pill_shown {}` (once per check that found posts), `ustaad_feed_new_pill_tapped {}`,
`ustaad_home_more_opened {}`, `ustaad_home_waiting_skipped {}` and `ustaad_home_pulled {}` (Home redesign 2026-11-30, no
ids), `ustaad_home_question_tapped { position }` (catalogued for the questions strip, not sent
yet), `ustaad_story_paused {}` (not sent from 2026-11-28: the story viewer has no timer now); `ustaad_story_autonext
{ on }` (2026-11-28, the viewer's "Auto next" switch; a played voice note or video moves on when it ends, photos never);
`ustaad_learn_continue_tapped {}` (now sent by Learn's Continue card); `ustaad_tab_opened.tab` now also takes `ask` and `jobs` (dock Home · Ask · Create ·
Jobs · Me). New `data-track` names: `ustaad_tab_{ask,jobs}`, `ustaad_rail_{discover,learn}`, `ustaad_shortcut_discover`,
`ustaad_feed_new_pill`.

## Ustaad messages, My network and Discover screens (2026-11-26, spec 23 § 21g)

No new event names. Discover sends the catalogue's client events `ustaad_discover_searched { results }` (once per
submitted search or filter change, never per keystroke) and `ustaad_tag_opened {}` (a tag chip). Every control carries
`data-track` (`ustaad_messages_*`, `ustaad_thread_*`, `ustaad_message_*`, `ustaad_report_*`, `ustaad_network_*`,
`ustaad_discover_*`, `ustaad_member_open`). Follows, connections, blocks, mutes, thread starts and moves, messages
sent (`{ kind, held }`) and Discover pages served are counted server-side (D2 events, spec 23 § 21d). Not added yet
(the client catalogue is shared and outside this task): a thread-opened and a network-tab event; the server events
cover the writes. Never text, names, handles, phones or locations.

## Ustaad Discover autocomplete (2026-12-01, spec 23 § 9.4a)

Two client events: `ustaad_discover_suggest_shown { members, works, tags }` (the list opened with an answer; counts
only, once per opening) and `ustaad_discover_suggest_picked { kind: member|work|tag|all, position }` (1-based). The typed
text is never sent (it can be a person's name) and the picked member is not named; the full search that follows sends
the existing `ustaad_discover_searched { results }`. `data-track` names unchanged for the form.

## Suggestions and recently viewed (2026-11-26, shopping personalisation phases 2 and 3)

Client (strict, `CLIENT_EVENT_SCHEMAS`): `reco_impression { surface, algo, count }` (a suggestion section half in view
once), `reco_click { surface, algo, slug | null, position }` (a product or the fitting link opened from it),
`recently_viewed_cleared { surface, count }`, `recently_viewed_toggled { on }` (device switch), (tile opens are the existing `reco_click` with algo `recent`; the row's intro drift has no control and no event, 2026-12-13),
`list_position_restored { pages }` (Back to a product list). Surfaces: `product`, `cart`, `search_empty`, `account`,
`home`; algorithms: `similar`, `rule`, `copurchase`, `fitting`, `recent` (`RECO_SURFACES` / `RECO_ALGOS`). Sent by the
lazy chunk from `data-reco-surface` / `data-reco-algo` / `data-reco-slug` on the server-rendered sections. Server:
`recently_viewed_deleted { count, reason: 'cleared' | 'consent_withdrawn' }`; `consent_changed.purpose` gains
`personalisation`. Funnel: `recoFunnel` (repo) counts add_to_cart and orders (`purchase_submitted` code → order items)
that follow a click in the same session for the same slug; staff read it at `GET /v1/admin/analytics/reco-funnel`.
Codes and slugs only; no person, no text. Tested in `packages/shared/test/personalisation.test.ts`,
`packages/db/test/personalisation.test.ts`.

## Usage & limits (2026-11-26)

Server (same transaction; codes and counts, never an address or a key): `usage_check_run { runId, trigger
schedule|manual|cli, metrics, alerts, r2, supabase, server, resend }` (provider statuses `ok|not_configured|failed|
partial`; `userId` = the staff member for Check now), `usage_alert_raised { metric, level warn|critical, percentBp,
period YYYY-MM }`, `admin_usage_limit_saved { metric, limit|null, alerts }`, `admin_usage_alerts_saved { warnPct,
criticalPct, recipients (count), emailLocale }`. Client clicks (`data-track`): `admin_usage_check_now`,
`admin_usage_limit_edit`, `admin_usage_limit_save`, `admin_usage_alerts_save`. The measurements themselves are in
`usage_snapshots` (append-only, metric code with unit, bigint value, limit, source, UTC time, run id).

## System health and ops alerts (2026-12-02)

Server (codes and counts only, never a number or an address): `ops_alert_sent { monitor, kind alert|resolve|suppressed,
level warn|critical|null, whatsapp, email (outcome codes sent|failed|skipped|not_configured|no_recipients), bell
(count) }`, `admin_ops_monitor_saved { monitor, warn|null, critical, enabled }`, `admin_ops_monitor_muted { monitor,
hours }` (0 = unmuted), `admin_ops_recipients_saved { whatsapp (count), whatsappMinLevel }`. Client clicks
(`data-track`): `admin_ops_monitor_edit`, `admin_ops_monitor_save`, `admin_ops_monitor_mute_open`,
`admin_ops_monitor_mute`, `admin_ops_monitor_unmute`, `admin_ops_recipients_save`. The per-message history is
`ops_alerts` (append-only, monitor code with its unit, level, value, channel outcomes, UTC time).

- **Cash on delivery on request (2026-11-26, founder ruling; spec 03 § Cash-on-delivery eligibility):** server
  `cod_requested {requestId, reasonCode, hasNote}`, `cod_request_withdrawn {requestId}`, `cod_request_approved
{requestId, customerId, capSet, expires, hoursToDecision}`, `cod_request_rejected {requestId, customerId, reasonCode,
hoursToDecision}`, `cod_approval_revoked {requestId, customerId, reasonCode}` (staff events carry the staff id as
  `userId`, the city on the row; never the note); client `checkout_cod_unavailable_shown {surface: checkout|account,
reason, canRequest}` (once per reason shown) and `cod_request_opened {surface}`. The table `cod_request_events` is the
  append-only ML record of every move.

## Delivery agent events (2026-11-26, spec 24)

Server events from `packages/shared/src/delivery/analytics.ts` (ids, codes, enums, seconds, grams, paise only; never
names, phones, addresses or document numbers): `delivery_agent_applied`, `delivery_agent_invited`,
`delivery_agent_joined`, `delivery_agent_document_submitted`, `delivery_agent_document_decided`,
`delivery_agent_status_changed`, `delivery_agent_online`, `delivery_job_created`, `delivery_job_offered`,
`delivery_offer_accepted`, `delivery_offer_declined`, `delivery_offer_expired`, `delivery_offer_withdrawn`,
`delivery_job_given_up`, `delivery_contact_revealed`, `delivery_picked_up`, `delivery_delivered`, `delivery_failed`,
`delivery_failure_decided`, `delivery_returned`, `delivery_code_wrong`, `delivery_rated`,
`delivery_low_rating_alert`, `delivery_payout_recorded`, `delivery_switch_requested`, `delivery_switch_decided`,
`shop_delivery_mode_requested`, `shop_delivery_mode_decided`. `order_fulfilment_step` gains step `ready_for_pickup`.
Client events for the portal screens come with the screens.

### Delivery agents: browser events (2026-11-27)

`delivery_apply_submitted` (signed in only since 2026-11-29; the buttons of the signed-out apply pages are the generic clicks `apply_create_account` and `apply_sign_in` since 2026-12-26), `delivery_application_status_opened` (`count`: how many applications the signed-in person sees; Q-DC-2), `delivery_invite_opened`, `delivery_invite_accepted`, `delivery_online_toggled`,
`delivery_offer_viewed`, `delivery_offer_answered`, `delivery_job_step`, `delivery_photo_taken`,
`delivery_contact_tapped`, `delivery_document_submitted`, `delivery_shop_ready_marked`,
`delivery_shop_return_confirmed`, `delivery_shop_switch_answered`, `delivery_shop_mode_requested`,
`delivery_rating_submitted`, `delivery_admin_action` (since 2026-11-29 also `action: shop_mode_set`, staff set a shop's delivery mode directly; schemas: `packages/shared/src/delivery/client-events.ts`).
Codes, counts and booleans only; never a typed code, phone, name or address.

## Delivery agents web screens (2026-11-27, spec 24)

Client `click` ids for every agent, shop, customer and admin delivery action (list in spec 24 § Web screens →
Analytics) and `code_submitted {kind:'delivery'}` for pickup, delivery and return codes. No PII: ids, codes and
paths only (the invite token is redacted). Typed events in the shared catalogue: contract gap G6.

### Partner portals UI upgrade (2026-11-27 night, design § 10)

Client (strict schemas in `packages/shared/src/analytics.ts`): `partner_tab_viewed {portal, tab}` (a portal tab
shown; workshop tabs `today | jobs | numbers | profile`), `partner_kpi_clicked {portal, tile}` (workshop tiles
`new_requests | waiting_customer | in_workshop | to_bill`), `partner_lane_viewed {portal, lane}` (workshop lanes
`proposed | confirmed | in_workshop | ready_bill | done`). `portal` is `shop | workshop | delivery`; keys are
snake_case words only, never codes, names or amounts. The workshop click id `workshop_performance_toggle` is retired
(the Numbers tab replaced the toggle).

## Partner portals kit events (2026-11-27 night, partner portals UI upgrade § 10)

Browser events, `packages/shared/src/partner-client-events.ts` (merged into `CLIENT_EVENT_SCHEMAS`). `portal` ∈
`shop | workshop | rider`; ids are lower-case codes (`^[a-z][a-z0-9_]{0,39}$`), never order codes or names.

| Event                         | Props                                                             | When                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `partner_tab_viewed`          | `portal`, `tab`                                                   | A tab in the partner tab bar or side rail is opened                                                       |
| `partner_kpi_clicked`         | `portal`, `tile`                                                  | A Today number tile is tapped                                                                             |
| `partner_lane_viewed`         | `portal`, `lane`                                                  | A lane tab (order/job state) is opened                                                                    |
| `partner_sound_enabled`       | `portal`, `on`                                                    | Order sound unlocked, turned off or on again                                                              |
| `partner_offer_alert_played`  | `portal`, `count` (1–50)                                          | The new-work alert fired for fresh work (visible page)                                                    |
| `partner_chart_table_toggled` | `portal`, `chart`, `table`                                        | A partner chart switched to its table view or back                                                        |
| `partner_stock_stepped`       | `portal`, `direction` (`up`/`down`), `result` (`saved`/`refused`) | A shop tapped − or + on a stock row (Batch P); the server write is the existing `inventory_updated` event |
| `partner_calendar_day_viewed` | `portal`, `offset` (0–6)                                          | A day of the workshop Calendar strip was shown (Batch P); the date itself is never sent                   |
| `partner_detail_opened`       | `portal`, `kind` (`order`/`job`)                                  | A row of the wide (≥ 1024 px) master–detail list was opened (Batch E); the code is never sent             |

Shop values (2026-11-28, tab split): `tab` = `today | orders | stock | numbers | profile`; `tile` = `new | packing |
ready | out | delivered`; `lane` = `packing | ready | out | delivered | given_up`. No new events.

## Device list events (2026-11-28)

Client events (typed in `packages/shared/src/analytics.ts`, emitted by `components/account/devices-card.tsx`; pseudonymous, no
place and no User-Agent text): `account_devices_viewed {count, others}` (once per card load), `account_device_signed_out
{deviceKind, browser, os}` (enum codes), `account_devices_signed_out_others {count}`. The server side is the audit log
(`auth.device_signed_out`, `auth.devices_signed_out_others`).
Use my location (2026-11-28, spec 06): client `location_detected {source: finder|map, pincodeFound, choices?}` (choices = how many nearest MechDost PINs were offered, 0 = none) and `pincode_choice_picked {rank 0-9, choices 1-10}` (rank 0 = the nearest PIN; how often it is not 0 shows whether nearest-centroid is a usable guess). Never the coordinates or the PIN (pseudonymous).

## My Garage events (2026-11-29)

Server events (typed in `packages/shared/src/garage/analytics.ts`; ids, codes, km and paise only, never a registration, paper number or note): `garage_paper_saved {vehicleId, kind, action, status}`, `garage_part_checked {vehicleId, partCode, source, unit, lifeLeftPct, workshopId, requestId}`, `garage_inspection_recorded {vehicleId, workshopId, requestId, checks, odometerRecorded}`, `garage_service_logged {vehicleId, hasKm, items, totalPaise, partsDone}` (partsDone = how many parts the entry reset, 2026-11-29), `garage_odometer_logged {vehicleId, source, km}`, `garage_record_flagged {vehicleId, target, reason}`, `garage_reminder_prefs_saved {channels, hasLeadOverride}`, `garage_reminder_actioned {vehicleId, key, action}`, `garage_reminder_sent {vehicleId, kind, refCode, lead, channels}` (channels = what was actually queued: `in_app`, `email`), `garage_service_log_deleted {vehicleId}`, `garage_paint_saved {vehicleId, paint}` (2026-11-30: a paint saved on the account, from the picker or moved once from a device); the AI consent writes the existing `consent_changed {purpose: garage_ai, granted, noticeVersion}`. Client `click` ids added: `garage_service_removed`, `garage_ai_consent_on`, `garage_ai_consent_off`. Each is written in the same transaction as the change. Client events for the page come with the web build.

## My Garage events (2026-11-29, spec 01 "My Garage")

Client `click` ids (all with `path`; no vehicle, plate, number or amount is ever sent): `garage_tab_overview|parts|papers|history|reminders|ask`, `garage_bay_switch`, `garage_print`, `garage_score_how` (the "How is this worked out?" disclosure opened), `garage_odometer_saved`, `garage_book_service` (the one primary action), `garage_book_puc`, `garage_parts_filter_all|due|watch|good|not_checked`, `garage_flag_sent`, `garage_paper_saved`, `garage_paper_copy`, `garage_service_logged`, `garage_reminder_done`, `garage_reminder_snooze`, `garage_channel_inApp|push|email`, `garage_lead_standard|early`, `garage_km_prompt_open` (the "Update your km" card, 2026-11-30), `garage_strip_km|papers|reminders`, `garage_strip_hide` (the set-up strip after parking). Server events (garage write routes) belong to the API builder: `garage_odometer_logged`, `garage_paper_saved`, `garage_part_checked`, `garage_service_logged`, `garage_reminder_actioned`, `garage_entry_flagged`.

- **Workshop inspection (2026-11-29, My Garage v3):** client `click` ids from the job card's Record inspection panel: `workshop_inspection_open`, `workshop_inspection_review`, `workshop_inspection_back`, `workshop_inspection_cancel`, `workshop_inspection_saved`. No part values, notes or odometer in the event; the server records the inspection itself (spec 07).

## Admin → My Garage events (2026-11-29, spec 08)

Click ids (`data-track`): `admin_garage_tab_flags|odometer|parts|papers`, `admin_garage_flags_open|resolved`, `admin_garage_odometer_open|resolved`, `admin_garage_flag_review`, `admin_garage_flag_save`, `admin_garage_odometer_review`, `admin_garage_odometer_save`, `admin_garage_part_edit`, `admin_garage_part_save`, `admin_garage_rule_edit`, `admin_garage_rule_save`. Server events (same transaction as the change; ids and codes only, never a note, plate or workshop name): `admin_garage_part_saved {partId, segment, code, confidence, active}`, `admin_garage_paper_rule_saved {kind, steps, commercialOnly}`, `admin_garage_flag_resolved {flagId, vehicleId, target, action: keep|void, reason}`, `admin_garage_odometer_reviewed {readingId, vehicleId, decision: void|confirm, reason}`.

## My Garage v4 events (2026-11-29, spec 01 "My Garage v4")

`click` ids from the full-screen /garage page (`data-track` or `track('click', ...)`, no personal data): `garage_back`, `garage_add_open`, `garage_add_done`, `garage_bay_switch` (arrows and swipe), `garage_vital_odometer`, `garage_vital_service`, `garage_vital_insurance`, `garage_vital_puc`, `garage_road_stop`, `garage_next_shop`, `garage_book_service`, `garage_shelf_item`, `garage_spend_month`, `garage_log_tab`, `garage_log_open`, `garage_log_part_toggle` (a "parts done at this visit" chip, 2026-11-29; the server event `garage_service_logged` carries how many as `partsDone`), `garage_manage_open`, `garage_print`, `garage_score_how`, `garage_tab_parts|papers|reminders|ask`, `garage_odometer_saved`, `garage_ai_consent_on|off`, and `language_en|hi`. The tabs `garage_tab_overview|history` no longer exist.

Bay with real photos (2026-12-02, decisions "My Garage bay with real photos"): `garage_lamp_on|off` (the pull-cord lamp; since the pull cord 8A, 2026-12-04, sent once per pull whether the cord was dragged, clicked or pressed with a key: no new event, a drag is the same action; restoring the saved light on load sends nothing), `garage_bay_switch` (sent once per switch by the page, whatever the way; the arrows no longer carry their own `data-track`, which counted them twice), `garage_bay_swipe|key|rail` (a swipe, the arrow keys on the focused bay, a rail pick), `garage_tilt_toggle` (device tilt on or off), `garage_photo_credit` (the credit line under the bay, opens the Commons page). The odometer save keeps `garage_odometer_saved`. Public page `/photo-credits`: `footer_photo_credits` (footer link), `photo_credits_source`, `photo_credits_licence` (external links). All `{id, path}` only.

## My Garage AI second batch events (2026-11-29, spec 18)

Server events (typed in `packages/shared/src/analytics.ts`; ids, codes, counts, tokens, ms; never a photo, estimate text, audio, transcript or answer): `garage_ai_quote_checked {vehicleId, source: text|image|pdf, lines, compared, upsellNotes, inputTokens, outputTokens, ms}`, `garage_ai_upsell_checked {requestId, lines, notes, ...}`, `garage_ai_message_drafted {requestId, channel, language, status, reworded, ...}`, `garage_ai_photo_checked {vehicleId, by, family, verdict, model, ...}`, `garage_ai_voice_card {requestId, provider, status, seconds, lines, matched, ...}`. Client `click` ids (`data-track`): `garage_ai_summary_run`, `garage_ai_ask_send`, `garage_ai_paper_read`, `garage_ai_quote_check`, `garage_ai_quote_copy_question`, `ga-photo_run`, `wa-photo_run`, `ws_ai_upsell_check`, `ws_ai_message_draft`, `ws_ai_message_copy`, `ws_ai_voice_record`, `ws_ai_voice_confirm`, `ws_ai_voice_copy`.

- **2026-11-30 (server):** `ustaad_speciality_step { memberId, code, step }` — the nightly job moved a declared
  speciality up a step (Shuru → Pakka → Mahir, spec 23 § 9.3); paired with the `speciality_step` member event
  `{ code, from, to }`.
- **2026-11-30 (web):** Home trending tags reuse `ustaad_tag_opened {}`; the links carry `data-track`
  `ustaad_home_trending_rail` / `ustaad_home_trending_row`.

## Growth analytics events and roll-up (2026-12-01, Admin → Analytics → Growth)

Research and metric definitions: `docs/research/startup-analytics.md`. Spec 08 "Analytics → Growth" for the screen.

- **Sign-in and sign-up success (not tracked before; only `auth_code_failed` and `auth_timing` existed).** Client: `auth_code_sent {kind: signup|reset|staff, resend, path}` (after a successful send, also on resend), `auth_code_verified {kind, path}`, `auth_signup_completed {path}`, `auth_signin_completed {method: password|staff_code|phone_reset, actor: customer|partner|staff, path}` (`apps/web/src/components/auth/login-flow.tsx`). Server: `auth_signup_completed {method: phone}` in the user-provisioning transaction (`provision`, `packages/db/src/repo/users.ts`; the authoritative count), `auth_signin_completed {method: password|staff_code, deviceKind}` after the API sign-in answer is ready (not awaited; `apps/api/src/routes/auth.ts`). Never a phone, email or code.
- **Traffic source:** optional `page_view` props on the first page view **that is sent** in a tab session only (since 2026-12-24 the landing link waits in memory for the privacy choice, "Links report" below): `srcGroup` (direct|search|social|whatsapp|referral|campaign), `utmSource`/`utmMedium`/`utmCampaign` (lower-case codes; phone-like values dropped), `refHost` (referrer host only), from `classifyTrafficSource` (`packages/shared/src/growth.ts`).
- **Time on page:** `page_view` may carry `prevSection` + `prevSeconds` (visible seconds of the previous page in the tab; no extra event for in-site navigation); `page_engaged {path, section, seconds <= 1800}` is queued once per page view the first time the tab is hidden (`apps/web/src/lib/engagement.ts`). `page_engaged` is **first-party only**: `NOT_FORWARDED_EVENTS` in the PostHog forwarder skips it (free-tier usage).
- **Device and bots at ingest:** `POST /v1/events` reads the User-Agent header already in memory. Bots, crawlers, headless browsers, Lighthouse, link previews, HTTP libraries and an empty UA get `202 {stored: 0}` and nothing is stored (`isLikelyBotUserAgent`, `packages/shared/src/devices.ts`). Stored rows get `device = {kind: mobile|tablet|desktop|other}` (never the UA). Same database and Redis calls per batch as before (guard test in `apps/api/test/events.test.ts`).
- **Roll-up table `analytics_daily`** (migration 0135, additive, not applied): `(period day|week|month, day, metric, dim all|device|source|section, dim_value) -> value bigint`, primary key on those five; RLS on, no client access; version/updated_at triggers. Metric keys `GROWTH_METRICS` (`packages/shared/src/growth.ts`); cohort rows are keyed by the cohort day. Written only by the worker (03:30 to 06:00 IST), read only by the growth API. Size about 400 rows a day (~13 MB a year).
- **Exclusions:** visitor ids that completed a staff sign-in (client `auth_signin_completed actor=staff`, 90-day lookback) and users holding any staff role. Consent: web events exist only for visitors who allowed analytics, so visitor metrics are consented visitors (sign-ups count everyone; Q-GROWTH-1).
- **Admin events:** `admin_analytics_tab {tab: overview|workshops|growth|links|whatsapp}`, `admin_growth_view {preset, granularity}`, `admin_growth_export {rows}`, `admin_audience_view {range: today|yesterday|7d|30d|custom, from: analytics|overview}` (Visitors and sign-ins, 2026-12-03; since 2026-12-24 only for a preset pressed on the Overview tab, where the box is on screen, and for the admin Home strip; it reads the existing `page_view` and server `auth_signin_completed` rows, no new event is recorded).

## Vehicle picker events (2026-12-01)

Client: `vehicle_picker_custom_used` {surface, type, field make|model} (once per form view), `vehicle_picker_saved_used`
{surface, type}, `vehicle_picker_completed` {surface, type, custom, withYear} (after the form was sent). Server:
`vehicle_custom_recorded` {entryId, type, surface, makeKnown}, `admin_vehicle_make_saved` {makeId, action},
`admin_vehicle_model_saved` {modelId, makeId, type, action}, `admin_vehicle_custom_resolved` {entryId, action,
modelId}. Surfaces: `service_request`, `garage`, `roadside`. Never the typed text or a plate.

## Mechanic Network staff tools, pins and analytics (2026-12-02; spec 23 § 21-ST, § 21-AN)

Client (codes and counts only): `ustaad_staff_menu_opened { target }` (`post|story|comment|question|answer|member`),
`ustaad_staff_action { target, action, outcome }` (`keep|remove|warn|restrict|ban|pin|unpin|feature|unfeature`,
`ok|refused`), `ustaad_pinned_post_seen { kind }` (`pinned|featured`, once per card shown),
`admin_ustaad_analytics_viewed { days }`, `admin_ustaad_analytics_exported { days }`; `admin_ustaad_console_viewed`
adds sections `analytics|pinned`; `admin_ustaad_console_action` adds `pin|unpin|feature|unfeature`. Server
(`ustaad_events`, with `audit_log` for staff): `post_pinned`, `post_unpinned`, `post_featured`, `post_unfeatured`
(reason code, `until`), and `staff_opened` with `via: in_network` for a report a staff member opened from the network.
The network analytics roll-up reads the network tables and `ustaad_member_active_days`, never `events`.

- **Audit batch B (2026-12-02):** client `admin_site_change` gains action `draft` (a city manager's content or policy
  save without `content:publish`); click ids `admin_mechanic_{approved|paused|suspended}`,
  `admin_workshop_change_approve|reject`, `admin_payout_entries_csv`.

## Audit batch A clicks (2026-12-02, decisions 2026-12-02 "Audit batch A fixes")

Client clicks through `data-track` (no properties, no ids): `ustaad_header_name` (network name in the network header,
typed in `USTAAD_CLIENT_EVENT_SCHEMAS`), `account_orders_more`, `account_services_more`, `account_quotes_more`
("Show more" on the account lists), `finder_empty_let_mechdost_choose`, `finder_empty_book_at_workshop`,
`finder_empty_show_all` (the one action of the empty workshop result).

- **"Verified since" chip (2026-12-03):** static text on finder cards and the workshop page, no action, so no new event;
  the admin switch change is recorded by the settings audit like every operational setting. Click ids unchanged.

## Order-placed receipt events (2026-12-04, spec 03 "order-placed receipt")

Browser events (`CLIENT_EVENT_SCHEMAS`, ids only, no amounts or names): `receipt_shown { code, animated }` once per
order on the page (`animated` = it printed after the customer's own tap; false = it simply appeared: reload, reduced
motion, slow phone), `receipt_pdf_clicked { code }` (Save as PDF pressed; the print dialog's outcome is not visible to
the page), `receipt_shared { code, method: share|copy, outcome: done|cancelled|failed }`, `receipt_sound_toggled { on }`.
The admin switch `checkout.receipt_print_animation` is recorded by the settings audit like every operational setting.

## Coins moment events (2026-12-04, spec 20 "Coins moment on the order page")

Browser events (`CLIENT_EVENT_SCHEMAS`, counts and flags only, never the balance): `coins_moment_shown { code, coins,
animated, sound }` once per card shown (`code` = the delivered part; `animated` false = settled card: switch off,
reduced motion, slow phone, already shown, coins already credited; `sound` true only after the customer's own
delivering tap with sound on) and `coins_moment_sound_toggled { on }`. The switch `orders.coins_earned_animation` is
in the settings audit.

**Small touches 5B and 6B (2026-12-04):** no new events. The wrong-code shake, the failed-payment shake and the
account menu's grow animate existing actions that are already tracked (`auth_code_failed`, `checkout_online_failed`,
`header_account`); the admin switches `motion.wrong_code_shake` and `motion.account_menu_grow` are recorded by the
settings audit like every operational setting.

## Cart motion (2026-12-05, spec 02 "Cart motion")

No new events: the add-to-cart flight and the cart badge pop are motion on existing actions (`add_to_cart`,
`remove_from_cart` unchanged). Their admin switches `catalogue.add_to_cart_animation` and `cart.count_animation` are
recorded by the settings audit like every operational setting.

## Assistant page links (2026-12-06, spec 18 "Page links")

`assistant_link_opened` gains `kind: page` (a page name linked in an answer) and `kind: open` (the "Open {page}"
button after "take me there"), with `page` = the site destination code (`SITE_DESTINATIONS` id, `^[a-z0-9_]{1,60}$`),
never a URL or text. The FAQ answer link click is now sent too (`kind: faq`, existing). Strict schema in
`packages/shared/src/analytics.ts`.

## WhatsApp AI auto-reply (2026-12-06, spec 18 "WhatsApp channel")

Server events (worker, forwarded to PostHog like the rest; `userId` only when the number matches an account, never the
number or any text): `whatsapp_ai_replied {source: faq|answer|handoff|capped|media_prompt|handoff_ack, style:
en|hi|hinglish, known, tools, kind: text|list|pick}` (`kind` 2026-12-07: plain text with or without a link button, a
product list message, the reply to a tapped product row), `whatsapp_ai_handoff {reason: customer_asked|assistant|capped, known}`,
`whatsapp_ai_skipped {reason: switch_off|window_closed|rate_limited|media_throttled|send_failed|error, known}`. The
question log (`assistant_questions`) now records `channel` (web|whatsapp). Types in `ServerEventProps`
(`packages/shared/src/analytics.ts`).

## Area leaderboard and Ustaad of the Month (2026-12-08, spec 23 § 9.7, § 9.8)

Client (codes and counts only, never names or member ids): `ustaad_leaderboard_viewed { period, scope, own_city,
listed }` (`month|all`, `city|area`), `ustaad_leaderboard_more { page }`, `ustaad_month_history_viewed { winners }`,
`ustaad_month_winner_card_shown {}` (once per award per page view), `admin_ustaad_month_shortlist_viewed { candidates,
excluded, closed }`, `admin_ustaad_month_image_downloaded { format }` (`portrait|square`),
`admin_ustaad_month_caption_copied { locale }`; `admin_ustaad_console_viewed` adds section `month`. Click ids
`ustaad_board_period_*`, `ustaad_board_scope_*`, `ustaad_board_city_*`, `ustaad_board_more`, `ustaad_board_month_link`,
`ustaad_discover_board`, `ustaad_shortcut_board`, `ustaad_month_consent_yes|no|change`, `ustaad_month_more`,
`admin_ustaad_month_pick`. Server (event store + `ustaad_events`, `audit_log` for staff): `ustaad_month_winner_picked
{ awardId, memberId, cityId, month, coins, shortlistRank }`, `ustaad_month_consent_answered { awardId, granted }`;
the Coins grant writes `coin_ledger` (`adjust`, reason code `ustaad_of_month`) with `audit_log` `coins.granted`.

## Five-level ladder and mechanic price (2026-12-08, spec 23 § 9.2, spec 07 § Mechanic price)

Client (strict schemas, `USTAAD_CLIENT_EVENT_SCHEMAS`): `ustaad_ladder_opened {step: chhotu|karigar|ustaad|bada_ustaad|
garage_malik, from: card|me}` (the level sheet opened), `ustaad_unlock_tapped {unlock (LADDER_UNLOCKS code), locked}`
(an unlock row's link: "Open your workshop", "Post a job"), `ustaad_workshop_path_opened {eligible}` (the "Open your
workshop on MechDost" page loaded). Server: `ustaad_workshop_applied {memberId, level}` (the pre-filled workshop
application sent), `mechanic_price_applied {orderCode, lines, savedPaise, discountBp}` (an order placed with the mechanic
price on parts; paise and counts only), and `partner_application_submitted.source` gains `ustaad` (Garage Malik fast
track). `ustaad_level_reached {level}` keeps the stored level codes (`naya` = Karigar … `master` = Garage Malik), so its
history stays comparable. No names, phones, PINs or text in any of them.

## Admin → My account (2026-12-08)

`admin_my_account_viewed {roles: 0–20, cityScoped: boolean, hasPrevious: boolean}` once per "Your access" load (counts
and flags only, no role or city names). Clicks (`click {id}` via `data-track`): `menu_my_account` (header menu),
`admin_my_account_not_you`, `admin_my_account_resignin` (after a staff password change),
`admin_my_account_notifications`.

## Open Chhattisgarh events (2026-12-09)

Client `pin_checked {mode: local|courier|unavailable, reason?: outside_state|unknown|switched_off}` (a typed PIN got its
promise; never the PIN), `service_unavailable_nearby {kind: service|roadside}`; server `purchase` gains `remote` (courier
order). Registered in `packages/shared/src/analytics.ts`.

### Mechanic mode (2026-12-08, PROPOSED; spec 23 § 4c)

- `signin_landing {dest: next|network|home|portal, mechanic: boolean, path}` after every sign-in (where it sent the
  person; codes only).
- `mechanic_mode_viewed {state: member|approved, path}` once per tab when a mechanic sees the mode.
- Clicks (`click {id}` via `data-track`): `nav_network`, `nav_jobs`, `nav_orders`, `tab_orders`, `header_level_chip`,
  `header_level_chip_join`, `menu_network`, `menu_my_card`, `menu_jobs`, `hero_open_network`, `home_mx_open_network`,
  `home_mx_join`, `home_mx_job`, `home_mx_jobs_all`, `home_mx_questions`, `home_mx_leaderboard`, `home_mx_shop`,
  `home_mx_orders`, `home_mx_bulk`, `footer_mx_network`, `footer_mx_jobs`, `footer_mx_learn`, `footer_mx_leaderboard`,
  `footer_mx_my_card`.

## My Vehicles: "Add vehicle" v2 and own photos (2026-12-08, founder)

Client events (typed in `packages/shared/src/analytics.ts`; ids, codes and counts only; never a plate, a name or a
photo): `vehicle_search_used {surface}` (once per sheet, first keystroke), `vehicle_search_no_result {scope, q_norm}`
(once per distinct query after typing pauses 0.9 s; `q_norm` = `analyticsQuery`: letters and digits, ≤ 40, words with 5
or more digits removed so a phone number or plate never leaves), `vehicle_search_pick {source: popular|search, rank,
type, body, hasPhoto, queryLen}`, `vehicle_custom_started {type|null, fromQuery}`, `garage_add_step {step: find|
confirm|custom|details_open|photo_open}`, `garage_add_abandon {step, ms_open}` (closed without parking),
`garage_add_done {withYear, withPlate, withOdo, withColour, custom, picture: catalogue|silhouette|own_pending}` (the
click id `garage_add_done` is still sent by the page), `vehicle_picker_completed` unchanged (fired on Park),
`vehicle_photo_picked {via: add|picture_sheet}`, `vehicle_photo_upload_failed {code: too_large|type|rate_limited|off|
failed}`, `vehicle_picture_set {source}`. Click ids: `garage_picture_open` (bay tool), `admin_garage_tab_photos`,
`admin_garage_photos_live|hidden`, `admin_garage_photo_hide_open`, `admin_garage_photo_hide`. Server events (typed in
`packages/shared/src/garage/analytics.ts`, same transaction as the change): `vehicle_photo_uploaded`,
`vehicle_photo_deleted`, `vehicle_photo_face_set`, `vehicle_photo_cutout_done`, `vehicle_picture_chosen`,
`admin_vehicle_photo_hidden` (ids and codes only; never the image or its URL).

Security review 2026-12-09: `vehicle_search_no_result.q_norm` is empty (not sent) when the query has 5+ digits in total
or looks like a number plate, and the server schema refuses such a value (`looksPersonal`, `.refine`).
`vehicle_photo_upload_failed.code` adds `blocked` (409 VEHICLE_PHOTO_HIDDEN) and `busy` (503 PHOTOS_BUSY). Click id
`admin_garage_photo_allow_new`.

## Sell on order events (2026-12-09)

Client: `product_viewed {slug, offerKind: shop|on_order|none}` (once per product page load), `add_to_cart` gains optional
`offerKind`. Server: `sell_on_order_routed {orderCode, shopId, carries}` (admin routed a sell-on-order order; `carries` = the
shop lists the brand or category), `sell_on_order_rejected_no_shop {orderCode, reasonCode, triedShops}`.

- **Staff WhatsApp alerts (2026-12-10)**: server `staff_wa_alert_sent` (template key, action, whether a shop was suggested; written when the alert is queued), `staff_wa_action` (action, result code: `done` or a refusal), `channel: 'whatsapp'` on `admin_order_routed` / `admin_order_rerouted` / `partner_application_decided` when done from a button; client `staff_wa_alerts_switched` (enabled). No names, phones or ids beyond codes.

- **Roadside for mechanics (2026-12-10, spec 22):** every `rsa_*` server event above also carries `responderKind: workshop|mechanic`
  and `mechanicId` (for a mechanic `workshopId` is empty). New: `mechanic_rsa_profile_saved { applicationId, enabled, availableNow }`,
  `admin_mechanic_rsa_switched_off { applicationId }`; client `mechanic_rsa_offer_seen { requestCode }`. Never a location.

## Area-name search events (2026-12-13)

Client `locality_search {len, results}` (someone typed an area name in a PIN field: how many characters, how many suggestions
came back; never the text) and `locality_pick {kind: post_office|neighbourhood|alias}` (a suggestion was chosen). Registered in
`packages/shared/src/analytics.ts`. They answer "which kinds of names do customers use" and how often a search finds nothing.

## WhatsApp bot attribution (2026-12-14, founder: "so we can know the whatsapp bots conversion rates")

- **UTM convention for the bot's links:** `utm_source=whatsapp`, `utm_medium=bot`, `utm_campaign=assistant`,
  `utm_content=signup|product|faq|order|support|page` (`tagBotUrl`, `packages/shared/src/utm.ts`; spec 18 "Sales mode").
  Codes only; never a phone number or user id.
- **Landing:** the existing traffic-source capture (`classifyTrafficSource`) already puts `srcGroup: whatsapp` and the UTM codes on the first
  `page_view` of a tab session; `utmContent` is new (`page_view.utmContent`). Admin → Analytics → Growth breaks sessions and visitors down by source group (funnels by device only), so bot visits show as `whatsapp`.
- **First touch (consented visitors only):** `apps/web/src/lib/first-touch.ts` keeps the first campaign's UTM codes for 30 days in
  device storage, only after the visitor allowed analytics (held in memory before that), deleted when consent is withdrawn
  (`forgetVisitor`). It is attached as `ftSource`, `ftMedium`, `ftCampaign`, `ftContent` (optional, UTM codes) to the client
  events `auth_signup_completed` and `purchase_submitted`, so bot link visit → sign-up → order is one query on `events`
  (and in PostHog) by `ftSource = whatsapp AND ftMedium = bot`. The authoritative server events `auth_signup_completed` and
  `purchase` are not attributed (the API never sees the browser's first touch); count them from the client events or
  by the visitor's day. Pseudonymous: no PII in any prop (hard rule 16).
- **Part nobody could match (2026-12-15):** server event `assistant_part_unmatched {channel, kind: number|name|photo, category: bearings|lubricants|tyres|batteries|none, attempt: 1|2, nearShown}`. Codes only: never the part number or any word the customer wrote (a typed number can be a phone, a registration or an Aadhaar number). The invite reason gained `search`.
- **Server events:** `assistant_signup_invited {channel: 'whatsapp', reason: order|delivery|track|search|general, attempt}` (2026-12-15: `reason` is what the moment was, `attempt` the invite's number in the 24-hour conversation, 1 up to `whatsapp.ai_signup_invites_max`; codes and counts only, no PII), `assistant_products_suggested {channel, count, slugs[]}`.
- **WhatsApp photo lookup (2026-12-14, spec 18 "Photo lookup"):** server events `assistant_photo_received {channel, bytesBucket: lt_100k|100k_500k|gt_500k|unknown}`, `assistant_photo_matched {channel, tier: exact|similar|none, count, model: fast|strong}` (a non-part counts as `none`), `assistant_photo_capped {channel, reason: per_number_day|daily_budget}`. Codes and counts only: never the photo, its media id, the caption, the number read or the phone number. `whatsapp_ai_replied.source` and the reply log gain `photo_exact|photo_similar|photo_none|photo_not_part|photo_capped|photo_unreadable`.
- **Admin view:** Admin → Analytics → Links (2026-12-24): one row per bot link (`utm_content`). Growth's source dimension stays the group `whatsapp`.

- **Raipur mechanic pilot page (2026-12-14, spec 19):** client events (`packages/shared/src/raipur-events.ts`, codes only, no phone number, no message text): `raipur_pilot_viewed { locale: en|hi }` (once per load), `raipur_whatsapp_clicked { position: hero|final }`, `raipur_call_clicked {}`, `raipur_adda_clicked {}`. The page's English | हिंदी switch reuses the `click` ids `language_en` and `language_hi`. The first-touch UTM capture already runs site-wide, so a campaign link such as `/raipur?utm_source=whatsapp` is attributed without extra code.

## WhatsApp updates switch events (2026-12-15, spec 10)

Server events, codes only (no number, no text): `notification_preference_changed {channel: 'whatsapp', enabled, source: account|whatsapp|signup}` (written once per real change of the switch: `account` = the Account screen, `whatsapp` = a "STOP/START NOTIFICATIONS" message, `signup` = a number's earlier stop applied when it got an account) and `account_welcome_queued {channel: whatsapp|email}` (once per account and channel).

- **Price history (2026-12-15, spec 02):** client `price_history_opened { slug, sku, range: 30|90, lowestLine: boolean, chart: boolean }` (the panel was opened: the range it opened on, whether the "Lowest price in the last 30 days" line showed, whether a chart rather than the sentence only) and `price_history_range_changed { slug, sku, range: 30|90 }`. Slug, SKU and codes only; no prices, no user data.

- **A message WhatsApp could not deliver (2026-12-16):** server event `whatsapp_cannot_open {unsupportedType: string | null, errorCode: number | null, outcome: replied | limited}`. Codes only: Meta's short type code and error number; never the phone number, the media id or anything the customer sent.

**Picture welcomes (2026-12-17, spec 10).** `account_welcome_queued {channel: whatsapp|email, template?: account.welcome_photo|account.welcome|account.ready|account.mechanic_welcome, image?: key|garage|parts}`: which welcome was queued and, for the picture welcomes, which picture. Codes only, once per account.

**2026-12-17 (workshop application):** `partner_application_submitted` now also fires for kind `garage` with source `public` (signed-in form). Click ids: `partner_application_garage` (form sent), `admin_application_workshop_approved`; the old `partner_application_garage_whatsapp` / `_call` are retired with the hand-off.

## Product ranking boosts (2026-12-18)

Server event (same transaction as the change; ids, codes and flags only, never the sponsor's name): `admin_product_boost_saved {boostId, productId, action created|updated|ended, kind boost|pin, sponsored}`. Click ids via `data-track`: `admin_boost_new`, `admin_boost_save`, `admin_boost_cancel`, `admin_boost_edit`, `admin_boost_end`. The Sponsored label is a server-rendered card badge with no client event yet.

## Workshop services grid (2026-12-20)

Client events (typed in `CLIENT_EVENT_SCHEMAS`, codes and enums only): `service_tile_clicked { serviceKey, surface: workshops|workshops_all|service_page, position, popular, group? }` (one picker since 2026-12-25: `surface` is always `workshops` there, `workshops_all` stands in older events only, and `group` is the chip that was chosen), `service_sheet_opened { serviceKey, vehicleType: 2W|4W }`, `service_find_workshops { serviceKey, vehicleType, via: sheet|page }`, `service_full_details_opened { serviceKey }`, `service_group_selected { group }`, `service_vehicle_selected { vehicleType }`, `service_filter_cleared { serviceKey }`. `data-track` ids: `home_service_<key>` (Home tile), `home_services_view_all`, `services_not_sure`. Edits in the admin editor log `click` ids `admin_service_type_saved` / `admin_service_type_added`.

## WhatsApp opt-in cards and the sign-up offers box (2026-12-20, spec 10)

Server events (codes only, `userId` = the pseudonymous account id): `signup_offers_choice { optedIn }` (the sign-up checkbox, recorded ticked or not, with the first name save), `whatsapp_prompt_shown { kind: updates|offers, surface: order|account }` (the card appeared; it starts the interval), `whatsapp_prompt_accepted { kind, surface }`, `whatsapp_prompt_dismissed { kind, surface, dismissCount }` ("Not now"; the count since the last rest period). `marketing_consent_changed` has a new optional `source: account|signup|prompt`. `account_welcome_queued.template` also takes `account.ready_photo`.

## PIN delivery check and shop filters (2026-12-21)

Client events (typed in `CLIENT_EVENT_SCHEMAS`; counts, codes and booleans only, never the PIN, a brand or a price): `pin_check_submitted { surface: product|cart, result: ok|not_serviceable|unavailable|error, promise: within_24h|date|range|none, cod, free }` (one per check the customer asked for; a remembered PIN's quiet first answer sends none) and `filter_applied { surface: shop, brands (0-12), price, stock }` (the sheet's "Show products"). Click ids via `data-track`: `shop_filters_open`, `shop_filter_remove_brand`, `shop_filter_remove_price`, `shop_filter_remove_stock`, `shop_filter_clear_all`, `delivery_check_open_product`, `delivery_check_open_cart`, `delivery_check_whatsapp`.

## Cart reminders and price / back-in-stock alerts (2026-12-21)

Server (same transaction; ids, codes and counts only, never a price, a product name or message text): `cart_reminder_sent {cartId, step 1|2, channels[], lines}`, `price_alert_subscribed {alertId, kind, variantId, source}`, `price_alert_cancelled {alertId, kind, by customer|expiry|stop_all|unavailable}`, `price_alert_sent {alertId, kind, variantId, channels[], dropPercent|null}`, `price_alerts_stopped {cancelled}`, and `consent_changed` with purpose `price_alerts` (granted true on asking, false on "Stop all alerts"). `channels` = `in_app` (bell and push), `email`, `whatsapp`; an empty list is a skipped step. Client: generic `click` through `data-track` ids `product_alert_drop`, `product_alert_stock` (the links on the product page), `alert_signin_click`, `alert_ask_click`. **Alert opened** is not an event of its own: the links carry `utm_campaign=price_alert|stock_alert|cart_reminder` (`utm_medium=inapp|notification`, `utm_source=notification|email|whatsapp`) and the page view records it. The existing `checkout_abandoned` event stays specified-only (the reminders read the saved cart, not a session).

## Review request and honest counts (2026-12-23)

Server (same transaction; ids, codes and counts only): `review_request_sent {requestId, kind order|service, step 1|2, channels[], items}`, `review_request_opened {requestId, kind, from bell|email}` (once per request), and `review_submitted` gained `fromRequest` (true when the form had been opened from the request; absent on older events). Client: `proof_line_shown {line orders_month|bought_by, surface home|product}`, once per page view when half of the line is visible, never the number; sent by `lib/proof-lines.ts`, which loads with the engagement timer after the page. Click id: `alerts_review_requests` (the switch in Account → Alerts).

**Checkout sign-in step (2026-12-23, spec 03 "Sign in before the form").** Client events, codes only: `checkout_sign_in_shown {reason: guest|session_ended}` (once each time the step appears), `checkout_sign_in_chosen {choice: create_account|sign_in, reason}`, `checkout_draft_restored {address: boolean, business: boolean}` (what was typed earlier is in the form again, after a sign-in or a reload: which parts, never the text). Together with `begin_checkout`, `auth_signup_completed` and `purchase_submitted` they show how many new buyers stop at the account. `checkout_cod_unavailable_shown` is no longer sent for a signed-out visitor of the real build: the payment choice is not on screen.

## Links report (2026-12-24, Admin → Analytics → Links, founder: "a section for tracking the utm links too")

**The landing link and the privacy choice.** Before 2026-12-24 a visitor who scanned a poster and then pressed "Allow analytics" was stored as direct: the source was marked as used before the answer, and nothing was sent afterwards. Now (`apps/web/src/lib/engagement.ts`, loaded after the page):

- **No answer yet:** the landing source (`classifyTrafficSource`: group, UTM codes, referrer host), the first touch and the page view on screen are held in memory. No request, no cookie, nothing in local or session storage.
- **Allow:** the first touch is written, then the page view on screen is sent **once**, with the landing source, also when the visitor has moved on inside the site. The pages before it are not sent. Pressing Allow again, or in another tab, sends nothing twice; another open tab sends its own landing.
- **Essential only, or withdrawing later:** the source (tags and the site they came from) and the first touch are dropped and the tab's source mark is removed. Somebody who refused on an earlier visit is not remembered in the first place, also not in memory (`consentChoice()` is "no", not "no answer yet"). A later Allow counts from the address then on screen, with no referrer.
- **A reload before the answer** keeps the link only while its tags are still in the address (the landing page itself, and the language switch, which keeps them). After a move inside the site and a reload the link is gone: keeping it would mean storing it before consent.
- **The on-device event log** (`mechdost-demo-events`, the last 500 events) was written on the real site too, before any answer and after a refusal. It now exists only in a build without an API (the demo); the real site deletes what earlier versions left. To check events on the real build, listen for the `mechdost:track` DOM event or watch `POST /v1/events`.
- **"Back keeps your place"** (`lib/list-place.ts`) used the full list address as its session storage key, with the tags and ad click ids (`fbclid`, `gclid`, `igsh`) in it. The key is built from the list's own parameters only (`LIST_PARAMS`: search, category, segment, brand, price, stock, sort, page); a new shop filter is added there. What the site keeps for the visitor's own use (recently viewed, the place in a list, the language) is not analytics and stays.

**Events.**

| Event                           | Props                                                                                                                                                                                                        | When                                                                                                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `purchase_submitted` (existing) | as before; `valuePaise` is the total the API placed the order for                                                                                                                                            | cash on delivery as before, and now an online payment too, once the API said it is paid (with the receipt). Never for a closed, failed, unconfirmed or refunded payment         |
| `goal_reached` (new)            | `goal: mechanic_application \| workshop_application \| shop_application \| bulk_price \| roadside`, `code` (public code of what was made: `PA-…`, `QT-…`, `RSA-…`), `ftSource/ftMedium/ftCampaign/ftContent` | once, after the API accepted the application, the bulk price request or the roadside request (`lib/track-goal.ts`)                                                              |
| `booking_confirmed` (existing)  | plus `ftSource/ftMedium/ftCampaign/ftContent`                                                                                                                                                                | the workshop booking was accepted by the API                                                                                                                                    |
| `admin_analytics_tab`           | `tab: links`                                                                                                                                                                                                 | the tab was opened. Click ids: `admin_analytics_tab_links`, `admin_links_widen`, `admin_links_retry`; the range uses the page's own `admin_analytics_preset_*` and `_apply` ids |

**What shifts from the release day, without anything having changed in the business:**

- Visitors, new visitors, sessions and page views rise in Overview, Audience and Growth, because the page a visitor lands on is now sent when they press Allow (it used to be dropped, so somebody who allowed and left was never counted). Fewer of them count as "direct".
- The bounce rate probably rises (the added visits are often a single page), and Growth's sign-up conversion falls: the same sign-ups over more visitors.
- Growth's funnel step "order" and the suggestion funnel read `purchase_submitted`, so both now include online orders; "Checkout time" includes them too, with the time spent paying.

Do not compare a week before the release with one after it. The API drops an event with a prop or name it does not know, so the API goes live no later than the website.

**The report** (`GET /v1/admin/analytics/links`, `packages/db/src/repo/links-report.ts`; screen and access: spec 08):

- **A link** is `source`, `medium`, `campaign` and `content` together; a missing tag is an empty value of its own (the QR codes have no medium). Never the campaign alone: the mechanic QR code and poster 4 both say `mechanic`.
- **Names** come from one list, `KNOWN_LINKS` in `packages/shared/src/tracked-links.ts` (name in English and Hindi, group `given` or `own`). A new poster, QR code or message link = one line there; a test fails when a link in our message texts is missing.
- **Visits** = tabs opened through the link, **visitors** = distinct devices, **sign-ups** = the browser's `auth_signup_completed` with the first touch. People who allowed analytics only, staff devices left out (as in Audience). A link opened while the site is already open adds no visit: a tab session has one source. Most bell links are like that.
- **Orders and value** are real rows: the event's code must be an `order_groups.code` that is cash or paid and has a part not cancelled, rejected or returned; the value is those parts' total; the day is the day the order was placed; one order counts once, for the link that named it first. A code or amount somebody makes up changes nothing. An order from an accepted bulk price request (`order_groups.quote_id`) goes to the link of the request, for 90 days, without an event of its own.
- **Goals** likewise need their row (`partner_applications` of that kind, `quote_requests`, `service_requests`, `rsa_requests` with the advance paid), once per code, by the day it was made. What happened to it later does not matter.
- **Unknown tags** are named from three visitors on, at most 40 of them; the rest are one last row, with distinct visitors, so the visits still add up. Tags are shown as plain text. A tag with a phone number in it (seven digits in a row, or ten split by dashes, dots or underscores; a date like `2026-12-25` stays) is dropped by the browser, refused by the API (`isUtmCode`) and never named by the report, also not from an older row: one pattern for all three, `PHONE_IN_TAG` in `first-touch.ts`. **Known limit:** somebody can invent forty tags with three made-up devices each and fill the unknown rows, so name every link we hand out. **A named link can be faked too, in part:** visits, visitors and sign-ups are counted from browser events, and anybody can post events with the tags of a poster. Orders, their value and the goals are checked against real rows, so they cannot be made up.
- **First day:** `LINKS_COUNTED_FROM` (`tracked-links.ts`) is the date the screen names for online orders and goals: 26 December 2026. Release later: move it to the day after that release.
- **Not counted per link:** delivery agent applications (not launched), a roadside request whose advance was never paid, orders placed on WhatsApp or by staff, an online payment confirmed only after the customer left the page, and what the links that open Instagram or WhatsApp bring there. The WhatsApp price-drop and back-in-stock buttons carry no tags (this file said they do); adding them changes a template Meta has approved.
- **What the screen does not say:** a link belongs to one browser, so a poster scanned on the phone and an order placed on the computer stand under "without one". A sign-up that ends with "Your account is ready, sign in" (spec 01) sends no sign-up event and stands there too. Test accounts are not left out, only staff.
- **Reads:** every `events` read is led by `event = … and occurred_at`; the total of orders names every city, so it can use `order_groups (city_id, created_at)`. No index, table or migration was added.

## WhatsApp report (2026-12-25, Admin → Analytics → WhatsApp, founder: "which all users the whatsapp sent a message to, and how many users communicated or texted it")

Read from the tables the messages already stand in; no new table, event or store of numbers. `packages/db/src/repo/whatsapp-report.ts`; screen and access: spec 08.

**Sent = what we started.** Rows of `notification_outbox`, channel `whatsapp`:

- counted once WhatsApp took the message (by `sent_at`), or refused it for good (`failed` without `sent_at`, by `created_at`);
- not counted: what still waits, and what was held back on purpose. Those rows say `failed` too, with `recipient_opted_out`, `welcome_not_allowed`, `alert_out_of_date` or `template_over` (a campaign whose last day passed while the message waited); the list is one constant, `OUTBOX_SKIPPED` (`repo/notify.ts`), shared with the monthly usage and the ops alert;
- `delivered` and `read` come from Meta's receipts; `failed` = refused, or reported as failed later; what is neither is on the way. "Read" is the least it can be, because people can switch read receipts off;
- **people reached** = distinct numbers with at least one message that did not fail. The list of people says the same: on a row "we sent" leaves the failed ones out and names them apart ("1 failed"), and the filter "We sent" lists exactly the people reached (our own team is listed too, marked). Somebody whose every message failed stands under "Everyone", and under "They wrote" if they did; the screen says so under the filter.

**Received = what people wrote.** Rows of `whatsapp_ai_replies` (one per message that reached the assistant) and customer messages of WhatsApp support requests (`ticket_messages`) that never did. A message can stand in both ("agent", or one the assistant handed back): Meta's message id joins them, and it counts once, on the day of its first row. **With an account** = the number is the proven mobile number of an account that is not deleted.

**The assistant's answers are not in "sent".** They go out without the outbox, and "we sent" would otherwise hold everybody who ever wrote. They stand on the receiving side: "answered automatically" (a reply Meta gave an id to). A support answer that staff write (`ticket.replied`) goes through the outbox and is in "sent".

**What became of them** (each message in one line, `waResultOf` in `packages/shared/src/whatsapp-report.ts`; a new outcome does not compile without a place):

| Line                      | From                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| Answered by the assistant | `answer`                                                                                       |
| Ready-made answer         | `faq`                                                                                          |
| Photo, voice note or file | `media_prompt`, `photo_*`                                                                      |
| Handed to a person        | `handoff`, `handoff_ack`, `capped`; not answered but in a support request; straight to support |
| Asked us to stop updates  | a STOP (its event row is `optout`; the reply row says `answer`)                                |
| Failed                    | `send_failed`, `error`, also when support then got it                                          |
| No answer sent            | `switch_off`, `window_closed`, `rate_limited`, `media_throttled` without a support request     |
| Still waiting             | no outcome yet                                                                                 |

**Our own team** is split off by number: a staff account's, or one that got a staff alert (`audience` staff or staff_alert) in the range, whatever else it got. It is in no figure, chart or line for customers and partners, on both sides. A shop owner or a mechanic is a partner.

**Left out, because no row with a number exists:** taps on the buttons of staff alerts, reactions and system notes, a second message we could not open within ten minutes, "START NOTIFICATIONS", a STOP while the assistant is switched off, and system alerts and the status report, which go to the owners without the outbox.

**How far back.** Reply rows go after `assistant.log_retention_days` (90). When a range starts before that, the answer carries `receivedSince`, and the screen says from which day the incoming numbers hold. "Sent" has no such limit.

**Privacy.** No message text is read. The counts hold no number and no name. In the list of people the row's id and the cursor are the id of the newest row, never the number or Meta's message id (a `wamid` has the number inside, readable by anybody). No number in an event, a log line, an error or the audit row.

**Event:** `admin_analytics_tab {tab: whatsapp}`. Click ids `admin_analytics_tab_whatsapp`, `admin_whatsapp_people_all|sent|received|both`, `admin_whatsapp_types_all`, `admin_whatsapp_widen`, `admin_whatsapp_retry`.

**Reads** (no index added): `outbox_whatsapp_sent_idx`, `outbox_failed_created_idx`, `whatsapp_ai_replies_created_idx`, and by key `whatsapp_ai_replies_event_uq`, `ticket_messages_external_uq`, `webhook_events_pkey`, `users_phone_active_uq`. One part is not bounded by the range alone: `ticket_messages` has no index on channel and time, so the messages that went straight to support are found by their channel (`ticket_messages_external_uq`), all of them ever, and then cut to the days. With support requests from WhatsApp switched off there are hardly any; an index on (`channel`, `created_at`) is planned with the next migration that is made anyway. Measured on the test database (PGlite) with 40,000 outbox rows (a third WhatsApp), 20,000 incoming messages, 2,000 WhatsApp messages in support requests, 80,000 webhook rows and 5,000 accounts: 30 days 160 ms, 180 days 240 ms; a page of people 110 and 210 ms.

**The day of an incoming message** is the day our worker took it up (`created_at`), a second or two after it came. After an outage that can be later than when it was written (`inbound_at`).

**Good to know when two numbers do not match:**

- **Days before `receivedSince` can show small numbers.** The assistant's rows of those days are gone, the messages in support requests are not: they then count as if they had gone straight to support.
- **A message in a support request stands under the number its author has now,** not the one it came from, when the author changed it since (`ticket_messages` keeps no number).
- **"Our own team" depends on the days chosen:** a number without a staff account belongs to it only in a range in which it got a staff alert.
- **A bare "STOP" counts under "Asked us to stop updates"** although it changes nothing: we answer it with how to stop the updates (spec 10).
- **The counts can be two minutes older than the list of people,** because only the counts are kept.
- **Numbers of deleted accounts stand in the list,** without a name: `notification_outbox.recipient` is never cleared (Q-WA-KEEP-1).

**While somebody pages through the people,** who writes in that moment moves to the top: nobody is listed twice, but somebody not yet listed can be missed until the list is opened again.

## WhatsApp campaigns (2026-12-25, spec 10)

Server events, ids, codes and counts only; never a number, a name or a text:

| Event                      | Props                                                                                         | When                                                               |
| -------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `wa_campaign_created`      | `campaignId, template, audience, consentBasis`                                                | an owner made a draft                                              |
| `wa_campaign_list_built`   | `campaignId, audience, added, hasAccount, hasApplication, orderedBefore, optedOut, elsewhere` | the list was made or imported                                      |
| `wa_campaign_moved`        | `campaignId, from, to, reason, code`                                                          | every change of state, by a person or by itself                    |
| `wa_campaign_batch_queued` | `campaignId, batch, queued, skipped`                                                          | a batch went into the outbox                                       |
| `wa_campaign_test_sent`    | `campaignId, language`                                                                        | "Send a test to me"                                                |
| `wa_campaign_list_deleted` | `campaignId, deleted`                                                                         | the numbers were deleted                                           |
| `wa_marketing_stopped`     | `source: reply \| meta_switch \| meta_error, known`                                           | somebody wants no more offers; `known` = the number has an account |
| `wa_marketing_restarted`   | `known`                                                                                       | START OFFERS after a stop                                          |

Clicks in the screen carry `data-track="admin_campaign_…"` (open, new, create, back, pace, and each button with its confirmation `_yes`).

**What a campaign brought** is the Links report's own reading (`campaignResults` in the API, "Links report" above) for the tags of its button, from the day it started: visits, visitors, sign-ups, mechanic applications, orders. Two campaigns with the same message share its tags and show the same figures. The button's link is on the list of known links among our own messages, with the medium `message` that only campaigns use. **Its messages** stand in Analytics → WhatsApp under the name of the template, like every other message.

## The first order offer (2026-12-25, spec 03 "The launch offer on the site")

| Event                           | Properties                                                                                                                      | When                                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `first_order_offer_viewed`      | `surface: home, shop, product, cart`; `state: running, last_day` (home, shop, product), `below_minimum, minimum_reached` (cart) | half of the home block, of the band on the shop pages, of the line on a product page or of the cart's card was on the screen; once per page view and state |
| `click`                         | `id: home_first_order_shop` or `home_first_order_terms`                                                                         | the block's button; its conditions opened or closed                                                                                                        |
| `purchase_submitted` (existing) | new `offer: code, automatic, null`: the kind of offer that came off. The code is never sent (a typed one is secret)             | as before                                                                                                                                                  |

**Which orders used the offer** is counted from our own rows, never from what the browser says: `order_groups.coupon_id`, `coupon_code` and `coupon_discount_paise` (server event `coupon_redeemed {couponId, orderCode, discountPaise, …}`, `coupon_released` when it goes back). Admin → Coupons → Usage shows orders, uses kept, discount given and customers per day. The Links report and Growth count orders from the same rows, so "orders of a link that used the offer" is one condition on `order_groups` there; no screen shows it yet.
**The footer's Instagram link (2026-12-25, spec 08 "Company details"):** `click {id: footer_instagram}`.

## The Workshops tab and a workshop's listing (2026-12-25)

| Event                                | Props                                                                | When                                               |
| ------------------------------------ | -------------------------------------------------------------------- | -------------------------------------------------- |
| `workshop_choose_opened`             | `entry`: `empty`, `card`, `not_sure`, `link`                         | the "Let MechDost choose" pop-up opened            |
| `workshop_choose_closed`             | `entry`, `how`: `button`, `esc`, `backdrop`, `back`; `sent`          | it was left                                        |
| `workshop_choose_submitted`          | `entry`, `result`: `sent`, `invalid`, `sign_in`, `verify`, `refused` | "Send request" was pressed                         |
| `service_group_selected` (existing)  | `group` can also be `popular`                                        | a chip of the service picker                       |
| `workshop_listing_step`              | `step`: `address`, `pin`, `hours`                                    | the owner sent this part of "Finish your listing"  |
| `workshop_change_requested` (server) | `via`: `portal`, `whatsapp` (new)                                    | a change request was filed; never the place itself |

- `booking_started` and `booking_confirmed` are unchanged: they still count the form and the request.
- **"Describe the problem" no longer sends `service_find_workshops`** with `serviceKey: inspection_diagnosis`: it opens the pop-up where the visitor is and finds no workshops. From the release day that number is lower by those presses; they are `workshop_choose_opened {entry: not_sure}`.
- Click ids `finder_let_mechdost_choose` and `finder_empty_let_mechdost_choose` keep their meaning. `finder_let_mechdost_choose_cancel` is gone with the inline form.
- **Release:** the API has to be live before the website, or these events are dropped until it is (`release.sh` does it in that order).

- **WhatsApp voice notes (2026-12-26, spec 18 "Voice notes"):** server event `whatsapp_voice_note {outcome: heard | nothing_heard | too_long | unreadable | download_failed | vendor_failed | number_limit | site_limit | unavailable, seconds: number | null, ms: number, vendor: sarvam}`. Codes and numbers only: never the words, the phone number or the media id.

- **Answers to what we sent (2026-12-26, spec 18 "What we last sent"):** server events `whatsapp_invite_answered {answer: join | pending | no | other, style: en | hi | hinglish, source: model | fixed, problem: unavailable | link | number | offer | earnings | no_stop | length | null}` and `whatsapp_auto_greeting_ignored {template: template key}`. No words or numbers.

## Mechanic Network pop-ups (2026-12-26)

`mechanic_nudge_shown {kind: mechanic_form | visitor_join}`, `mechanic_nudge_choice {kind, choice: open | later | close}` (web). Server `ustaad_joined` gains `source: approval | sheet_action | sheet_time | page`. No ids of people, no text.

## WhatsApp follow-ups and link opens (2026-12-27, spec 18 "Follow-ups")

- `whatsapp_follow_up` (server): `{ outcome: sent|skipped|failed, number: 1|2, topic: join_link|join_account|join_form|part|null,
reason: code|null }`. No number, no text, no user id.
- **Link opens** are not an analytics event: `wa_link_codes.first_opened_at` and `landing_path` (pathname only), tied to the
  number we sent the link to. Recorded by the browser after load, only after "Allow analytics" (held in memory until the
  visitor answers, dropped on "Essential only"); no visitor id is sent. Without consent the person counts as not opened, so
  the follow-up words never say whether they opened anything.
