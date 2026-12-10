# 10 · Notifications

Status: decided · Phase 1 (in-app + email), Phase 3 (WhatsApp/SMS) · Decisions: Notifications

## Goal

Reliable, never-duplicated, never-lost notifications through a provider-agnostic layer: in-app (`notifications` table; live ping via Firebase Realtime Database, decision 2026-11-01) and email (Resend) at launch; WhatsApp through the **Meta WhatsApp Cloud API directly** (user 2026-11-02: "i want the cheapest option"; no provider markup or monthly fee) and MSG91 for SMS/DLT later; templates are built now and switched on when the Meta account is set up.

## Architecture

Transactional **outbox** written in the same DB transaction as the business change → pg-boss relay (`FOR UPDATE SKIP LOCKED`) → channel adapters (`packages/notify`: inapp, email, sms, whatsapp, push P1) → `notification_log` with provider ids and delivery status webhooks. Dedupe key per (event, entity, channel). Per-event channel matrix editable in admin; user preferences respected (transactional always on).

## Events (catalogue)

order.placed/routed/confirmed/declined/expired/rejected/packed/shipped/out_for_delivery/delivered/cancelled; payment.captured/failed/refund_initiated/refund_processed; return._; service.requested/routed/proposed/confirmed/vehicle_received/estimate_sent/approved/started/ready/billed/paid/completed/declined/cancelled/reminder; ticket._; partner.application_received/approved/rejected; user.signed_up/email_verified/deletion_requested; admin alerts (sla_breach, low_stock, amount_mismatch, webhook_failures).

## Data

`notifications` (in-app: user, title, body, link, read_at), `notification_outbox` (dedupe_key UNIQUE, channel, to, template, locale, payload, status, attempts, sent_at, provider_id), `notification_templates` (key, channel, locale en|hi, subject, body with variables, DLT template id, enabled), `notification_log`.

## UI

Bell with unread count (aria-live status "3 new notifications"), notification centre page, partner portal sound + badge, admin template editor with preview/test-send.

## Rules

Max 1 message per event per channel; quiet hours for promotional (none for transactional); Hindi template chosen by user language; email from `no-reply@mechdost…` with SPF/DKIM/DMARC; unsubscribe links for promotional; every send logged.

## Acceptance tests

Rolled-back order sends nothing; relay retry does not duplicate; template variables validated; preference off suppresses promotional but not transactional.

## P1/P2

Web push (PWA), WhatsApp interactive buttons, abandoned-cart sequences, outbound partner webhooks.

## Live updates (decision 2026-11-01; step 1 built)

Pages update without reloads through **thin pings**: "entity X changed, now at version v". Clients refetch through the API, which checks permissions, so a ping never carries data. Transport is swappable (`LIVE_TRANSPORT`): `polling` (default, always-on fallback, 15 → 30 → 60 s, visible tabs only) or `rtdb` (Firebase Realtime Database per-user inbox, `asia-southeast1`).

Flow:

1. A database trigger writes a `live_outbox` row in the same transaction as the change. This covers orders (any change), `order_assignments` (offer, accept, decline, expire) and shop standing. It then calls `pg_notify('live_outbox')`.
2. The worker (`apps/api/src/worker.ts`, `pnpm --filter @mechdost/api worker`) claims rows with `FOR UPDATE SKIP LOCKED` and a 30 s lease. It resolves recipients **from Postgres** (`resolveLiveRecipients`), publishes and marks the rows sent. Wake-up comes from LISTEN (session URL `DATABASE_URL`), with a sweep as the backstop: every second until LISTEN is ready, every 5 s while it is; an idle pass is one read (`liveRelayDue`; egress 2026-12-08). Lag over 5 s logs `live_relay_lag`. Sent rows are purged after 24 h.
3. RTDB path `inbox/{firebaseUid}/{kind}~{entityId}` = `{e,k,id,v,at}`, overwritten per entity. Rules (`firebase/database.rules.json`) allow read of your own inbox only and no client writes.
4. Client: `parseLivePing` (exact five keys) → `newPings` version gate → debounced refetch. The client transport (`useLiveQuery`, RTDB listener and polling) is the next step, once the catalogue/order APIs exist. The demo uses `storage` events today.

Recipients:

| Topic             | Who receives it                                                                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `order:{id}`      | The customer; users of the shop holding an `offered`/`accepted` assignment; staff of the order's city, plus all-city staff |
| `shop:{id}`       | The shop's users and its city's staff                                                                                      |
| `user:{id}`       | That user                                                                                                                  |
| `staff_city:{id}` | That city's staff                                                                                                          |

Staff are chosen **by permission** (`orders:read` for order and city topics, `partners:read` for shop topics) through `role_permissions`, so custom DB roles count and staff without access (for example marketing or finance) get nothing. This follows a security review on 2026-11-01. Workshop and quote topics fail closed until their membership tables exist. Deactivated users receive nothing.

**Data dictionary: `live_outbox`** (operational queue, not history; history lives in `*_events`):

| Column           | Type            | Meaning                                                            |
| ---------------- | --------------- | ------------------------------------------------------------------ |
| `id`             | bigint identity | Order of writes                                                    |
| `topic`          | text            | `{order\|shop\|workshop\|user\|staff_city\|quote}:{uuid}` (CHECK)  |
| `kind`           | text            | `order\|assignment\|shop\|workshop\|request\|quote\|coins` (CHECK) |
| `entity_id`      | uuid            | Changed row                                                        |
| `entity_version` | int ≥ 1         | Row `version` after the change                                     |
| `event`          | text            | `noun.verb` code (CHECK), e.g. `order.status_changed`              |
| `attempts`       | int ≥ 0         | Claims so far                                                      |
| `claimed_at`     | timestamptz     | Lease start                                                        |
| `sent_at`        | timestamptz     | Published                                                          |
| `created_at`     | timestamptz     | Commit-time insert (UTC)                                           |

No PII. RLS on; anon/authenticated revoked; `live_enqueue()` is not callable through RPC.

Tests:

- `packages/shared/test/live.test.ts`: contract, gate, backoff.
- `packages/db/test/live.test.ts`: same-transaction, rollback, versions, SKIP LOCKED, lease retry, purge, thin-only CHECKs, role-leak recipients.
- `apps/api/test/live.test.ts`: relay delivery, transport failure, inbox paths, config, RTDB rules.

**Lost access wipes the inbox (built 2026-11-03, was the security-review follow-up):** triggers on `users` (deactivated), `shop_users` (removed) and `user_roles` (revoked) queue the person's Firebase uid in `live_revocations` in the same transaction (migration 0020; RLS on, helper not callable by RPC); the relay calls `LivePublisher.forget()` → RTDB `inbox/{uid}` removed (multi-path update, paths validated to stay inside `inbox/`); rows purged 7 days after completion. **Extended after the second review (migrations 0021–0022):** role or scope changes, shop membership moves, a permission removed from a role and a changed Firebase uid also wipe the whole inbox; when a shop's offer on an order ends (declined/expired/withdrawn) only that order's and that assignment's node is removed from the shop's people (`live_revocations.node`). Every wipe runs **twice** — at once and again 120 s **after that first pass** (`wiped_at`, migration 0023; not after `created_at`, so a relay that was down cannot run both passes back to back), and each publish is capped at 20 s (`PUBLISH_TIMEOUT_MS`). The cap stops our wait, not Firebase's write, so a publish that times out **re-arms** every wipe from the last day that concerns its recipients (`rearmRevocationsFor`: another full pass 120 s later); rows wiped once before `wiped_at` existed are backfilled (migration 0024) and the claim is null-safe — and the relay also wipes right after publishing, so a ping resolved just before access ended cannot survive. Stale pings were already harmless (opaque ids, refetch is permission-checked); now they are also gone. A periodic age-based prune of old inbox nodes is not needed: nodes are overwritten per entity and wiped on access loss. Tests: `packages/db/test/live.test.ts` (triggers), `apps/api/test/live.test.ts` (relay + path safety).

## WhatsApp: Meta Cloud API direct (decision 2026-11-02; built, switched off)

- **Templates**: `packages/shared/src/whatsapp.ts` catalogue (event key → Meta template name, category, positional params, URL button). Launch set is all **utility**: `order.confirmed`, `order.out_for_delivery` (order code only — the delivery code is shown on the order page, never sent by WhatsApp: Meta refuses passcode-like codes in utility templates and a code on a locked screen leaks; user 2026-11-14), `order.rejected`, `service.estimate_sent`, `ticket.replied`, `order.routed` (partner). `utilityTemplateProblem` refuses offer wording in en/hi (a promo in a utility template gets it re-billed as marketing at ≈7.5×); `whatsAppParamProblem` rejects newlines/long values. Every template is registered in `en` and `hi` in WhatsApp Manager.
- **Bounded steps (2026-11-16)**: every dispatcher database step (claim, renew, record, analytics event) runs with a LOCAL `statement_timeout` of 8 s and an app deadline of 12 s; the send-time lookups of the email adapter (override, company, trust line, bill source) get 4-10 s and fall back to the default text; the provider call has a 30 s deadline (retry code `send_timeout`); a failed record after a send is retried once and never becomes a resend; a row re-claimed after its lease lapsed records `last_error = lease_expired` (cleared by the send).
- **Sending**: the outbox (`notification_outbox`) rows are claimed by the worker's dispatcher (`apps/api/src/notify/dispatcher.ts`, `FOR UPDATE SKIP LOCKED`, batches of 10, a 120 s lease with a per-claim **fencing token** (`claim_token`, migration 0016) renewed right before each send, so a row reclaimed after a slow sender's lease ran out is never sent twice and outcomes are recorded only by the claim holder (security review 2026-11-02), `next_attempt_at` backoff 30 s → 1 h, 6 attempts) and sent by `createWhatsAppAdapter` (`POST graph.facebook.com/{v}/{phone-number-id}/messages`). Errors: 131049 marketing cap → retry in 24 h; 131026/invalid number/template issues → failed (fallback channel can take over); 429/5xx/throttling → retry. Logs carry codes only, never numbers or payloads.
- **Webhook** `GET|POST /webhooks/whatsapp`: handshake with `WHATSAPP_VERIFY_TOKEN`; POST verified with `X-Hub-Signature-256` (HMAC-SHA256 of the raw body with the app secret, constant time) **before** parsing; each status/message stored once in `webhook_events` (`wa:{wamid}:{status}` / `wa:{wamid}`); receipts set `delivered_at`, `read_at`, `pricing_category`, `billable` on the outbox row (cost + delivery analytics); inbound messages are kept `received` for the support-ticket bridge (spec 09, next). 404 while `WHATSAPP_ENABLED=off`.
- **Outbox columns added** (migration 0015): `claimed_at`, `next_attempt_at`, `delivered_at`, `read_at`, `pricing_category` (CHECK: Meta categories), `billable`; unique `(channel, provider_id)`.
- **Cost rules**: WhatsApp only for events the customer must know/act on; everything else in-app/email; no marketing at launch; budget alert ₹5k/month (Q55).
- **Admin control (user 2026-11-02: "all these options need to be with the admin too")**: per-event WhatsApp switches, template text en/hi with preview and the promo-wording + placeholder checks, budget alert and month spend — **built 2026-11-03** (`/admin/notifications`, spec 08; API `/v1/admin/notifications/*` requires verified staff with `notifications:manage`). Sending code must check `notificationChannelEnabled(key, channel)` before queuing.
- Tests: `packages/shared/test/whatsapp.test.ts`, `packages/db/test/notify.test.ts`, `apps/api/test/whatsapp.test.ts`.

### Order milestones → WhatsApp (built 2026-11-03)

- **Confirmed and rejected:** `transitionOrder` (`order.confirmed`, `order.rejected`) queues the customer's WhatsApp in the **same transaction** as the status change. A rolled-back change never sends.
- **Cancelled by us (2026-12-01):** a staff cancel the customer did not ask for (reason `customer_unreachable` or `other`) sends the approved `order.rejected` template (`order_rejected_refund`: "We could not fulfil your order {{1}}. Any payment will go back to your original payment method…"), in the cancel's transaction, same gates (event switched on, the customer's language approved by Meta, the customer's WhatsApp switch). Customer reasons (`changed_mind`, `ordered_by_mistake`, `found_cheaper`, `delivery_too_slow`), the customer's own cancel and the system's unpaid-order cancel (`payment_not_completed`) send no WhatsApp: email and bell only (Q-NT-1 asks whether the customer's own cancel should get one). Rule in `cancelIsOurs` (`packages/db/src/repo/order-notifications.ts`). Live test 2026-11-30 (MD-RPR-2026-GH5KND-1): the customer got "confirmed" on WhatsApp but nothing for the cancel and refund.
- **Out for delivery:** `issueDeliveryCode` queues `order.out_for_delivery`, also in its transaction.
- **When a message is queued:** only if staff switched the event on (an enabled WhatsApp template, admin → Notifications) and the customer has a phone. Language = the customer's `language`.
- **One message per transition:** the dedupe key carries the order version (`{event}:{orderId}:v{version}:whatsapp`). A re-issued delivery code does not send a second WhatsApp; it shows on the order page.
- **Secrets stay encrypted:** the delivery code is stored in the outbox as `deliveryCodeEnc` (AES-256-GCM, AAD `notification_outbox.payload.deliveryCode`), like the shipment's own copy. The dispatcher opens it with `openPayload` just before the Meta call.
  - Without the keyring the message is marked failed (`payload_decrypt`) and never sent.
  - The worker refuses to start WhatsApp without `DATA_ENCRYPTION_*`.
- **Tests:** `packages/db/test/order-notifications.test.ts`, `apps/api/test/whatsapp.test.ts` ("encrypted payload fields").

## WhatsApp templates as submitted to Meta (2026-11-14)

English, no header/footer. Utility: `order_confirmed` ({{1}} order code; button "Track order" → `https://mechdost.com/orders/{{1}}`), `order_out_for_delivery` ("Your order {{1}} is out for delivery. When the parcel arrives, tap Track order below and show the delivery person the confirmation shown on the website." — same button; Meta flags the words code / OTP / PIN / password / verification in utility templates, so they are avoided), `order_rejected_refund` (button "View order"), `service_estimate_ready` (button "Review estimate" → `/service/{{1}}`), `ticket_reply` (button "Open request" → `/account/support?ticket={{1}}`), `partner_new_order` ({{1}} order, {{2}} minutes; no button). Authentication: `mechdost_otp` (Meta's fixed OTP text, copy-code button, security note, 10-minute expiry) — WhatsApp OTP sending is not built yet (Q56). Meta credentials and the webhook are live on the server (Q94).

- **Bulk quote templates (2026-11-16, spec 19; catalogue only, sending stays off until the Meta submission):** utility, `quote_price_ready` (`quote.offer_sent`), `quote_reply` (`quote.message`), `quote_price_ending` (`quote.expiring`, 24 h before an offer ends, from the same worker sweep as the email) and `quote_closed` (`quote.withdrawn`); one body param `{{1}}` = the quote code, URL button "Open quote" on the quote code (`/quotes/{{1}}`). English and Hindi default bodies are in the locale files `notify-templates/{en,hi}.json` (`quote.*`) (the admin editor shows them; no offer or discount wording, no variable at either end). Queued in the transaction of the change by `packages/db/src/repo/quote-notifications.ts` only when staff switched the event on and the customer has a phone; dedupe per offer version, message, offer or quote. Tests: `packages/shared/test/whatsapp.test.ts`, `packages/db/test/quotes.test.ts` ("WhatsApp notices").

## Transactional emails (built 2026-11-15; design `docs/superpowers/specs/2026-11-15-emails-design.md`, plan `docs/superpowers/plans/2026-11-15-emails.md`)

Code defaults plus admin text overrides ("edit text, keep layout"). Runbook: `docs/runbooks/email.md`.

- **Catalogue** (`packages/shared/src/email-catalogue.ts`, English and Hindi, closed placeholder list each):
  - customer, updates: `order_placed`, `order_confirmed`, `order_out_for_delivery` (with the delivery code, sealed in the outbox, and the "only at the door" warning), `order_delivered`, `order_cancelled`, `order_rejected` (reason in plain words; refund note says "starting your refund" only for paid online orders, never "refunded"), `service_request_received`, `service_proposed`, `service_confirmed`, `service_estimate_ready`, `service_ready`, `service_completed`, `quote_offer`, `quote_expiring`;
  - customer, billing: `payment_received`, `refund_requested`, `refund_processed`, `refund_failed`, `service_bill_ready`;
  - customer, support: `ticket_received`, `ticket_reply`, `ticket_resolved`;
  - Ustaad member (spec 23 § 12, SIM-F1/F2, 2026-11-27): `ustaad_appeal_received` (support sender; replaces `ticket_received` for appeals), `ustaad_content_removed`, `ustaad_strike`, `ustaad_banned`, `ustaad_appeal_upheld`, `ustaad_appeal_overturned` (button: `/ustaad/me/standing`; verified address only; skipped when the member switched transactional email off; no WhatsApp);
  - partner: `partner_invite`, `application_received`, `application_approved`, `application_rejected`, `trade_application_received`, `fleet_application_received`, `trade_account_verified`, `shop_order_routed`, `workshop_booking_cancelled` (2026-12-01, founder Q-CS-1: a booking the workshop holds was cancelled by the customer or staff, "no work needed", bell `workshop.booking_cancelled`, urgent; WhatsApp event `service.workshop_cancelled`, template `workshop_booking_cancelled`, not yet submitted to Meta), `shop_order_cancelled` (2026-12-01: an order the shop accepted was cancelled, "do not hand it over; keep the item in your stock", bell `shop.order_cancelled`, urgent), `partner_warning_issued` (system sender, calm wording, count in the window), `delivery_job_withdrawn` (2026-12-01: the agent's offered or accepted job was taken back, bell `delivery.job_withdrawn`).
- **Where each is queued** (inside the transaction of the state change; `packages/db/src/repo/email-events.ts`): `transitionOrder` (confirmed, delivered, cancelled, rejected), `issueDeliveryCode` (out for delivery), `placeOrder` (COD placed), `applyRazorpayPayment` (receipt + online order placed, on a committed capture only), `transitionRequest` (proposed, confirmed, estimate sent, ready, billed, completed) and `createServiceRequest`, `createSupportTicket` / `staffReplyTicket` (web and app tickets; WhatsApp tickets are answered on WhatsApp) / `setTicketStatus` (resolved), `submitSellerApplication` and the review decision, `offerOrderToShop` (every person of the shop), `cancelInTx` (`shop_order_cancelled` to every person of the shop when the order was `confirmed`, `packed` or `ready_for_pickup` and the shop did not cancel it itself), `cancelActiveDeliveryJob` / `withdrawDeliveryJob` (`delivery_job_withdrawn` to each agent whose offer was open or accepted, once per offer), `issuePartnerWarning` (shops), quotes (offer sent; the worker's quote sweep queues `quote_expiring` 24 h before an active offer ends, once per offer).
- **Refunds:** the refunds code calls `queueRefundEmail` (exported from `@mechdost/db/repo`) for the three `refund_*` templates; wiring is that branch's job.
- **Recipient and language:** the account's address and `users.language`; applicants (no account) get the address on the application in English. Verified addresses only when `customers.require_verified_email` is on (partners always). A shop never receives a customer's email or phone, and the customer never the shop's phone (only its area).
- **Overrides:** `notification_templates` rows with `channel = 'email'` (migration `email_templates` adds `heading` and `button_label`). No row = default text, on. Subject, heading and button label null = default; body `''` = default; `enabled=false` = off for that language. The worker reads the override at send time. The old generic template endpoint refuses the email channel.
- **Account emails (decision 2026-11-24):** `auth_verify_email` and `auth_password_reset` (customer, `system` sender `noreply@`, English and Hindi, no placeholders). Sent by us because Firebase refuses a custom action URL (`EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`). Queued by `queueAuthActionEmail` (`packages/db/src/repo/auth-emails.ts`) from `POST /v1/auth/password-reset-email` and `POST /v1/auth/verification-email` (spec 01); the recipient is the address given (reset, only when an account has it) or the Firebase account's own address (verification), not the verified-email gate of `queueEmail`. The one-time code is sealed in the payload (`tokenEnc`) and opened just before the send; the dedupe key is a fresh id (no code, no address). They ignore the on/off switch in Admin → Emails (no password reset with it off); the text can be reworded there, but the code can never be a placeholder. The button is `{WEB_BASE_URL}[/hi]/auth/action?mode=…&oobCode=…&lang=…`.
- **Password-changed notice (decision 2026-11-24):** `auth_password_changed` (customer, `system`, `noreply@`, English and Hindi, no placeholders, no code or secret). Heading "Your password was changed"; the text says "if it was not you, reset your password now" (button to `/login`, where "Forgot password?" starts it) and names support (7978776551, support@mechdost.com). Queued by `queuePasswordChangedEmail` from `POST /v1/auth/password-changed` (spec 01), once per change (dedupe key from the Firebase uid and the change time). Ignores the Admin, Emails switch like the other `auth_` templates; the text can be reworded there.
- **Pipeline:** outbox → dispatcher → Resend adapter (`apps/api/src/notify/email.ts`, no SDK). Events `email_sent` / `email_failed` (spec 12).
- **Admin:** Admin → Notifications → Emails tab (spec 08); API `GET|PUT /v1/admin/notifications/emails`, `POST .../emails/reset`, `POST .../emails/test` (20/h).
- **Tests:** `packages/shared/test/email-templates.test.ts`, `packages/db/test/email-notifications.test.ts` (+ additions in checkout, payments, service-requests, quotes, notification-admin, partner-applications tests), `apps/api/test/email.test.ts`, `apps/api/test/admin-notifications.test.ts`.
- **Not built:** Resend bounce/complaint webhooks; promotional emails and unsubscribe; `coins_expiring` (no reminder job); workshop warning emails (no workshop login email); applicant language (no column).

## Real API mode (2026-11-14)

In real sign-in builds (`AUTH_MODE === 'firebase'`; Stream D of `docs/superpowers/plans/2026-11-14-real-api-launch.md`) Admin → Notifications runs on `/v1/admin/notifications/*` (`apps/web/src/components/portal/admin-notifications-api.tsx`, loaded with `next/dynamic`; demo unchanged):

- One card per WhatsApp event: the on/off switch and the English and Hindi text. "On" means the event's WhatsApp templates are enabled; Save sends `PUT /v1/admin/notifications/templates` for **both** languages (channel `whatsapp`, each row with its own `version`, null creates it) with the same switch value. Text not saved yet is prefilled from the locale defaults and marked "Suggested text: not saved yet", so the first save creates the rows. The text is checked like the API first (no offer wording, exact `{{n}}` placeholders); API refusals (`TEMPLATE_*`) show next to the field, a stale version reloads.
- The status line shows how many events are on; the budget card shows this month's sent / delivered / failed and estimated cost from `GET /v1/admin/notifications/whatsapp` and saves the alert with `PUT …/whatsapp/budget` (whole rupees → paise, compare-and-set).
- Launch step (Stream F): staff switch on `order.confirmed`, `order.out_for_delivery`, `order.rejected`, `ticket.replied` and `order.routed` here once the Meta templates are approved.
- **Gap:** no change-history endpoint, so the demo's "Recent changes" card is not shown in API mode.

## Bell and web push (built 2026-11-15; design `docs/superpowers/specs/2026-11-15-bell-push-design.md`, plan `docs/superpowers/plans/2026-11-15-bell-push.md`, runbook `docs/runbooks/push.md`)

In-app bell for every signed-in role and Firebase Cloud Messaging web push. Real sign-in builds only (the browser demo has no bell).

- **One writer: `queueNotice`** (`packages/db/src/repo/notices.ts`), called inside the transaction of the change it announces. Per person it writes the in-app `notifications` row (always for transactional and reminder kinds; already in the person's language; dedupe key `{kind}:{entity}:v{version}` UNIQUE per person) and, only if the person has a live device and push is on for the category, one `push` outbox row (dedupe `…:{userId}:push`) whose payload is `{title, body, link}` and nothing else (no address, phone, amount or delivery code on a lock screen; the placeholder lists are closed per kind). A rolled-back change writes neither.
- **Where it is called:** `queueEmail` writes the matching notice for every email milestone that has one (`NOTICE_FOR_EMAIL`), before any email checks, so a customer with no email address still gets the bell. Staff alerts (`queueStaffNotice`, by permission and city with the same `STAFF_WITH` rule as live pings): `staff.order_needs_routing` (when a checkout is placed), `staff.shop_declined`, `staff.shop_timed_out`, `staff.shop_gave_up` (the `notifyStaffShopGaveUp` hook now does this), `staff.new_application`, `staff.new_ticket`, `staff.refund_overdue` (hourly) and, since 2026-11-16, `staff.refund_alert` (permission `refunds:approve`, link Admin → Refunds): rung by `auditMismatch` for every `refund.alert.*` / `refund.amount_mismatch` audit row, once per refund and alert (the dedupe key carries the audit action), in the alert's own transaction. Shop people get `shop.order_routed` with the email.
- **Catalogue:** `packages/shared/src/notice-catalogue.ts` (server only: reads the locale files) holds each kind's audience, category, placeholders and link; the default text is in the locale files under `notify.*` (en and hi); the web gets finished text from the API. 33 kinds (23 for customers, 3 for shops and workshops, 7 for staff).
- **Admin text:** `notification_templates` rows with channel `inapp` (bell) or `push` (key = kind code, `subject` = title, body `''` = default, `enabled` false = off in that language). A push with no row of its own uses the bell text. Admin → Notifications → Messages tab (`admin-notices-api.tsx`), API `GET|PUT /v1/admin/notifications/notices`, `POST …/notices/reset` (placeholders from the closed list, no markup, title 80 / body 240); the generic template endpoint refuses these channels.
- **API (customer, shop, workshop, staff alike; own rows only):** `GET /v1/me/notifications` (cursor, `limit` ≤ 50, unread count stops at 100), `GET …/unread-count`, `POST …/read` (`{ids}` or `{all:true}`; a foreign id changes nothing), `POST /v1/me/push-devices` (register or refresh; a token already known moves to the caller; newest 10 devices kept), `DELETE /v1/me/push-devices/{id}` (404 for a foreign id), `GET|PATCH /v1/me/notification-preferences` (push for updates; promotions = marketing consent). Rate limits: reads 600/h, device and preference writes 30/h.
- **Preferences:** `notification_preferences` (push × transactional/reminders written together by the "updates" switch; push and inapp × promotional by "promotions"). Promotions need the `marketing` consent (append-only `consents` row with the notice version `MARKETING_NOTICE_VERSION`), the preference and the weekly cap (`notifications.promo_per_week`, default 2). No promotional kind ships yet; the gate is in the writer and tested.
- **Dispatcher `push` adapter** (`apps/api/src/notify/push.ts`): reads the person's live tokens at send time, `firebase-admin` `sendEach`, revokes tokens FCM calls gone, retries busy/unavailable (existing back-off), `later` on auth errors, `permanent` for no device or a bad payload. Started in the worker only with the real Firebase project (not the emulator or a demo project). Events `push_sent {kind}` / `push_failed {code}`.
- **Worker jobs:** offer-expiry reminder (`queueOfferExpiryReminders`, every 60 s, `notifications.offer_expiry_reminder_min` minutes before expiry, once per offer and person), refund-SLA alert (`queueRefundOverdueAlerts`, hourly, `refunds.approval_sla_hours`, once per refund), retention (`purgeOldNotices`, daily and at start, `notifications.retention_days` = 90, batched delete).
- **Browser:** the header bell (`components/notices/bell.tsx`, always loaded and tiny; the bell chunk loads only for a signed-in person) polls the newest ten every 15 s for partners and staff, 60 s for customers (hidden tabs pause, growing back-off), refreshes at once on tab focus and when the push worker posts `mechdost-notice`; unread badge 0/1..99/99+ with a polite live region ("3 new notifications"); dropdown of the latest 10 + "See all" (`/notifications`, every role) with "Mark all as read", empty state with one next action per role and an error state. New arrivals fire `mechdost:notices`; `useNoticeRefresh` (tiny) reloads the shop offers list on `shop.order_routed` / `shop.offer_expiring` and the admin routing queue on the staff kinds. The "Get order and booking updates on this device" card (`push-card.tsx`) shows once on the account, shop, workshop and admin homes and in the centre; "Turn on" is the only place the browser's permission question and the Firebase library are reached (`lib/push/enable-push.ts`, dynamic import); "Not now" hides it for `notifications.push_prompt_snooze_days` (14); iPhone Safari outside the Home Screen sees the "Add to Home Screen" explanation; a denied browser is shown as such with how to re-enable. Card and "this device" control are hidden until `NEXT_PUBLIC_FIREBASE_VAPID_KEY` and `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` are set (Q103); the bell works without them. Choices: Account → Notifications and the centre.
- **Service worker:** `apps/web/public/firebase-messaging-sw.js`, plain (no Firebase code, no keys, no network): shows title and body, tags by kind, tells open tabs to refresh, opens the page the message links to (paths on this site only). No full PWA (serwist-pwa assessed: not needed for push, would add a precache and update surface).
- **Sign-out** revokes this browser's push device before the Firebase sign-out (`forgetPushDevice`).
- **Tests:** `packages/shared/test/notice-catalogue.test.ts`, `packages/db/test/notices.test.ts`, `apps/api/test/notices.test.ts`, `apps/web/test/push-lazy.test.ts` (import graph: the library is lazy), `apps/web/test/notices-view.test.ts`, `apps/web/test/csp.test.ts`.
- **Not built:** live pings consumed in the browser (the bell polls; the Realtime Database client transport is still the planned step, so partners wait up to 15 s without a push); foreground FCM messages (the poll and the worker's tab message cover it); promotional senders and quiet hours; Android/iOS native tokens (the table accepts them); a push for workshop warnings (no workshop login yet).

## Order-email trust line (2026-11-15)

Order emails (`order_*` templates) carry one footer line above the company line: "Genuine parts from verified Raipur shops." (Hindi: "रायपुर की सत्यापित दुकानों से असली पार्ट्स।"). The admin rewords or hides it in Admin → Content → Trust lines (`trust.emailFooter`, spec 08); the worker reads the published text at send time and falls back to the default if the lookup fails. Other emails (refunds, service, quotes, support, partners) do not carry it.

## Notice kind added 2026-11-15

`account.pin_served` (customer, transactional, entity `account`, placeholder `pincode`, opens /shop): "We now deliver to {pincode}", written by the worker when a PIN someone waited for is switched on (spec 15). English and Hindi defaults under `notify.account_pin_served`; editable in Admin -> Notifications like the others.

## Live updates: cart and wishlist pings (2026-11-15)

`live_outbox` kinds gain `cart` and `wishlist` (events `cart.changed`, `wishlist.changed`; topic `user:<id>`, ids and a version only). Written by triggers on `carts` and `wishlist_items`, relayed like the others.

## Live updates: service request pings (2026-11-16)

Migration `0073_live_service_requests`: a trigger on `service_requests` (insert and every update) writes one `live_outbox` row per change, topic **`request:<id>`**, kind `request`, event `request.status_changed`, the request's `version` (ids and a version only). The relay resolves the topic from Postgres only (`resolveLiveRecipients`): the request's **customer**, the **users who hold a role for the workshop holding the request** (`user_roles.workshop_id`), and the **city's staff who hold `service:read`** (an id that is no request resolves to nobody; deactivated users are never addressed). Written to the same `inbox/<firebaseUid>/request~<id>` node as every kind, so **the RTDB rules need no new path** (rule-text test: no rule names a ping kind, every `.write` stays false). `request~<uuid>` can be wiped like an order node (`inboxRemovals`).

Consumers (all keep their polling, which is the fallback and the only path when `LIVE_TRANSPORT` is not `rtdb` or `NEXT_PUBLIC_FIREBASE_DATABASE_URL` is missing; `startLive` then connects nothing): the customer's request page (`request-view-api.tsx`, was 30 s polling), the workshop portal's new and active feeds, and the admin service queue (every view). `useLivePings(kinds, onPing, enabled)` (`lib/live/use-live-pings.ts`, light: hub only) and the optional third argument of `useApiList(fetch, pollMs, liveKinds)` do the wiring. A workshop that loses a request keeps a harmless `request~id` node (an id and a version; the refetch is permission-checked and 404s).

Tests: `packages/db/test/live-requests.test.ts` (trigger per change, rollback leaves none, recipients, fail closed, deactivated), `apps/api/test/live.test.ts` (node path, removals, rules), `apps/web/test/live-request-wiring.test.ts`, `packages/shared/test/live.test.ts`. Rules still untested against the real emulator (Q160); the rules are not deployed by the builder.

## Live updates: the browser listener (2026-11-15)

One shared, lazily loaded Firebase Realtime Database subscription per signed-in tab (`apps/web/src/lib/live/`). The relay resolves every topic (order, shop, workshop, staff city, quote, user) to **user ids in Postgres** and writes only `inbox/<firebaseUid>/<kind>~<id>`, so the browser needs exactly one read path.

- **`live-hub.ts` (light, no Firebase import):** `startLive(locale)` (reference counted, returns the release; the connection closes 2 s after the last release, so an effect that re-runs keeps it), `subscribeLive(kinds, handler)`, `emitLive`, `resetLive`. Pings are merged and debounced 300 ms, then each subscriber whose kinds match is called once. It does nothing unless `AUTH_MODE` is `firebase` **and** `NEXT_PUBLIC_FIREBASE_DATABASE_URL` is set (demo builds and unset URL: polling only).
- **`live-listener.ts` (heavy, `@firebase/database`, ~30 KB gz):** imported dynamically by the hub when the first consumer starts, i.e. only after sign-in, **only when the browser is idle (`requestIdleCallback`, 1 s timer in Safari) and the tab is visible** (a hidden tab waits for `visibilitychange`). Subscribes to `inbox/<uid>` (child added and changed); `parseLivePing` (exact five keys) then the `newPings` version gate; **closes (`goOffline`, listeners off) when the tab is hidden and reopens with one catch-up of every kind when visible**; every callback is bound to the uid it was attached for and ignored after a switch, sign-out, stop or while hidden (late callbacks of the previous account reach nobody); a uid change re-points it and forgets the gate; sign-out (`signOutEverywhere` calls `resetLive`) closes it. A permission or network failure ends it silently.
- **Consumers:** `storefront-sync.startStorefrontSync` (cart and wishlist pings call `refreshStorefront`, which calls `refreshCart` and `refreshWishlist`); `use-notice-feed` (order, assignment, shop, workshop, request, quote and coins pings call the bell's `refresh`, whose arrivals still fire `mechdost:notices` for the shop offers list). Their polling (cart and wishlist 60 s, bell 15 s for staff and partners, 60 s for customers) **keeps running at its normal interval regardless**: the live ping is an accelerator, never the only path.
- **Rules (`firebase/database.rules.json`):** read `inbox/$uid` only when `auth.uid === $uid` and the sign-in provider is not `anonymous`; no client write anywhere (restated on every ping node with `.validate: false` as defence in depth); everything else closed. Audited with `firebase:firebase-security-rules-auditor` (2026-11-15): own-uid read only, no cascading grants from a parent, no query on `inbox` itself, anonymous and unauthenticated refused; claims are not used (the rules key on uid only, authorization stays in Postgres). Shop, workshop and staff access needs no rule of its own because the relay addresses their user ids (permission-resolved server side, spec 13).
- **CSP:** `connect-src` gains the database host (`https` and `wss`) in firebase mode, only for a `*.firebasedatabase.app` or `*.firebaseio.com` host (`databaseOrigins` in `lib/csp.ts`).
- **Analytics:** no per-ping events (noise). No "live connected" event was added: the first-party catalogue has no live-connection event and inventing one is not worth a schema change; the ping lag is already logged server-side (`live_relay_lag`).
- **Tests:** `test/live-hub.test.ts`, `test/live-listener.test.ts`, `test/live-lazy.test.ts` (bundle guard), `test/csp.test.ts`, API `live.test.ts` (rule clauses). Real emulator rule tests are queued (Q160).

- **Staff cancel of a service request (2026-11-15):** email template `service_cancelled` (en + hi; reason in words, honest refund line) with bell notice `service.cancelled` and push, queued in the cancel transaction (`queueServiceCancelledEmail`); the reason phrases live in `email-phrases.ts`.

## WhatsApp templates added 2026-11-29 (catalogue only)

Live status check 2026-11-29: every catalogue template exists at Meta; `quote_price_ending` was approved as **Marketing**, so `quote.expiring` now maps to the new utility `quote_price_reminder` (the status gate keeps the event off until it is approved). New catalogue events, submitted to Meta in en + hi as Utility (**senders wired 2026-11-30**, each off until staff switch it on and Meta approves the recipient's language; see decisions 2026-11-30): `service.proposed` (`service_slot_proposed`), `service.ready` (`service_vehicle_ready`), `service.billed` (`service_bill_ready`), `order.delivery_failed` (`order_delivery_missed`), `garage.paper_due` (`garage_paper_due`, params paper name + date, never the vehicle name) and `garage.service_due` (`garage_service_due`, date); garage buttons open `/garage?vehicle={{1}}`. Admin → Notifications shows a card for each (labels `notify_ev_*`). Runbook: `docs/runbooks/whatsapp-templates.md`.

## WhatsApp template CLI and approval gate (2026-11-16)

- **CLI** `pnpm wa:templates` (runbook `docs/runbooks/whatsapp-templates.md`): builds one Meta create payload per catalogue template and language (`en`, `hi`; category from the catalogue; BODY with `{{n}}` and sample values; a URL button where the catalogue has `urlParam`), validates it offline (name pattern, placeholder numbering, one sample per variable, 1024 characters, no variable at the start or end, button label 25 characters, no offer wording), and offers `--dry-run` (default), `--status [--save]` and `--submit --yes` (missing only, never edits or deletes). Rate limits retried with backoff; the token is read from env by name and scrubbed from every output line.
- **Approval status:** `--status --save` writes `notifications.whatsapp_template_status` (`{ syncedAt, templates: { key: { en, hi } } }`, Meta status lower case; missing ones are absent). `notificationChannelEnabled(key, 'whatsapp')` then requires an enabled template row whose language Meta approved; before the first sync only the admin switch counts.
- **One send gate (2026-12-01, Q-NT-4 follow-up; every template was switched on that night):** every WhatsApp message
  is queued through `queueWhatsApp` (`packages/db/src/repo/whatsapp-send.ts`), never `enqueueNotification` directly. It
  queues only when the recipient's language has an enabled template that Meta approved (once synced;
  `whatsAppEnabledFor`) and, for a person with an account, their WhatsApp updates switch is on (`whatsAppUpdatesOn`).
  Two cases skip the switch and keep the approval gate: a phone with **no account** (a rider invite before joining:
  nothing to read; if the phone has an account its language and switch apply) and a **reply on a support ticket the
  person raised on WhatsApp** (`supportThread`: they chose that channel and the reply has no email fallback). Routed
  through it: order, service, quote, roadside (customer and workshop offer), My Garage reminders (a saved "off" now wins
  over the reminder's WhatsApp choice), ticket replies, rider offer, rider application, rider invite. Guard:
  `packages/db/test/whatsapp-gate.test.ts` fails when any file other than the helper enqueues a WhatsApp row or inserts
  outbox rows outside `notify.ts`.
- **Admin:** each WhatsApp event card shows the approval per language; `GET /v1/admin/notifications/templates` carries `status` and `whatsappStatusSyncedAt`.
- **Tests:** `packages/shared/test/whatsapp-meta.test.ts`, `apps/api/test/wa-templates-cli.test.ts` (fake fetch), `packages/db/test/notification-admin.test.ts` (gate), `apps/api/test/admin-notifications.test.ts` (status in the list), `apps/web/test/admin-api-views.test.ts`.

## Bill and receipt PDF on the bill emails (2026-11-16, Q194)

- **Which emails:** `service_bill_ready`, `service_completed` (the workshop bill), `order_delivered` (that sub-order's receipt), `payment_received` (the whole checkout's receipt). No other email carries an attachment (`BILL_ATTACHMENT_TEMPLATES`, enforced in the adapter and tested).
- **How:** the queue functions in `email-events.ts` add `billRef` (an id) to the payload. At send time the worker (`createBillAttachmentLoader`) reads the stored bill or order through `loadBillSource` (only for the row's recipient; a foreign or forged id finds nothing), builds a `BillDocument` (`packages/shared/src/bill-document.ts`: integer paise, stored totals, IST date) and renders it with pdfkit (`apps/api/src/notify/pdf/render.ts`) in the recipient's language. The Resend adapter adds `attachments` (base64). Nothing new is stored in the outbox (no PII).
- **Failure rule:** a missing, oversized (over 1.5 MB) or failed PDF never stops the mail; the log has the outbox id and the error class only.
- **Content:** title Bill or Receipt (never "Tax invoice", Q97), code, IST date, customer name, workshop (service bills only; order receipts do not name the shop), vehicle, lines, taxable/CGST/SGST/round-off or subtotal/discount/delivery/COD fee, total, payment status and method, the MechDost company block from Admin -> Company details (built-in fallback), support phone. English and Hindi labels live in `bill-document.ts` (like the email footer).
- **Tests:** `packages/shared/test/bill-document.test.ts` (property: document totals equal stored totals), `packages/db/test/bill-documents.test.ts` (owner-only loader, queued ids), `apps/api/test/bill-pdf.test.ts` (valid PDF, en and hi, Devanagari font, pagination, hostile text, inline logo equals the web asset), `apps/api/test/email-attachments.test.ts` (only the four templates, base64 and file name, size cap, a failure never stops the mail or leaks into logs).
- **Look at it:** `pnpm --filter @mechdost/api exec tsx src/notify/pdf/sample-cli.ts <dir>` writes en and hi sample PDFs; render them to PNG with any PDF tool. Reference renders: `docs/screenshots/bill-pdf/`.
- **Not built:** a download button for the PDF on the web pages; logical-order text extraction for Hindi (decisions.md 2026-11-16); a GST tax invoice (Q97, Q174).

## Actionable notices resolve themselves (2026-11-23, user: "the notification for the order routing on the admin didn't go away even after I rejected the order")

**Cause.** A `notifications` row is written once per person when something needs them (`queueNotice`) and only ever changed by the person reading it. Nothing cleared it when the thing no longer needed that action, so "an order needs routing" stayed unread on every staff bell after the order was routed, rejected or cancelled.

**Rule.** A notice that asks someone to act is **resolved in the transaction of the change that makes the action moot**, for every person who got it. `resolveNotices(tx, { kinds, entityIds, prefixed? })` (`packages/db/src/repo/notices.ts`) sets `resolved_at = now()` and `read_at = coalesce(read_at, now())` on the still-open rows (`resolved_at is null`) of those kinds and entity ids; idempotent, one indexed UPDATE (`notifications_open_entity_idx` on `(kind, entity_id text_pattern_ops) where resolved_at is null`; `prefixed` also matches `id:…`, the per-person ids the shop notices use). Migration `0081_notice_resolved` adds the column and the index and cleans the notices that were already stale (needs-routing for checkouts with no order waiting, declined/timed out/gave up for orders no longer waiting for a shop).

**Covered (every one proven in `packages/db/test/notice-resolve.test.ts`):**

| Notice                                                                                  | Resolved when                                                                                                                                                                 | Where                                                                        |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `staff.order_needs_routing` (entity = checkout id)                                      | no order of the checkout is `placed` or `needs_rerouting` any more (routed, rejected, cancelled, payment expired); stays open while another order of the checkout still waits | `transitionOrder` → `resolveOrderNotices` (every order move goes through it) |
| `staff.shop_declined`, `staff.shop_timed_out`, `staff.shop_gave_up` (entity = order id) | the order leaves `needs_rerouting` (re-routed, rejected, cancelled)                                                                                                           | same                                                                         |
| `shop.order_routed`, `shop.offer_expiring` (entity = assignment id, per person)         | the order leaves `awaiting_shop` (accepted, declined, expired, cancelled), for every person of the shop                                                                       | same                                                                         |
| `staff.refund_overdue`                                                                  | the refund leaves `requested` (approved or declined)                                                                                                                          | `recordRefundEvent`                                                          |
| `staff.refund_alert`                                                                    | the refund is settled: `processed`, `failed` or `rejected`                                                                                                                    | `recordRefundEvent`                                                          |
| `staff.new_ticket`                                                                      | the first public staff reply or any staff status change (an internal note does not)                                                                                           | `staffReplyTicket`, `setTicketStatus`                                        |
| `staff.new_application`                                                                 | the application is decided (seller approve/reject, trade or fleet decision)                                                                                                   | `decide` (partner), `decideBusinessApplication`                              |
| `service.proposed` (customer, entity = request id)                                      | the request leaves `proposed` (accepted, declined, rerouted, cancelled, expired)                                                                                              | `transitionRequest` → `resolveServiceNotices`                                |
| `service.estimate_ready` (customer)                                                     | the request leaves `estimate_sent` (lines decided, no work approved, cancelled)                                                                                               | same                                                                         |
| `service.bill_ready` (customer)                                                         | the request leaves `billed` (paid, cancelled)                                                                                                                                 | same                                                                         |
| every open `service.proposed` / `estimate_ready` / `bill_ready`                         | the request ends (`cancelled`, `rejected`, `completed`)                                                                                                                       | same                                                                         |
| `quote.offer`, `quote.expiring` (customer)                                              | the quote leaves `offered` (accepted, declined, withdrawn, expired, reopened for talks)                                                                                       | quote `transition`                                                           |

Not changed: informational notices (order confirmed, delivered, ticket reply…) are history, not tasks, and keep their read state; service milestone notices that are not asks (received, confirmed, ready, completed, cancelled) are history too. Service requests raise no staff or workshop notices today (live pings only), so there is nothing to resolve for them; a future one is cleared in `resolveServiceNotices` (`packages/db/src/repo/notice-events.ts`, tests `packages/db/test/service-notice-resolve.test.ts`). `queueStaffOrderPlaced` no longer writes a needs-routing notice for a checkout whose orders are already closed.

**Bell (superseded 2026-11-25: a done notice now leaves the bell; see "Inbox order, priority colours and clean-up" below).** `Notice.resolved` (DTO) is true when `resolved_at` is set. A resolved notice never says "New": it carries a muted **Done** tag (en "Done", hi "हो गया") and the row is dimmed; it stays in the list as history and the unread badge drops. `noticeTag()` (`apps/web/src/lib/notices-view.ts`) decides the tag; test in `apps/web/test/notices-view.test.ts`.

## Roadside notices (2026-11-24, spec 22)

Notice kinds `rsa.accepted`, `rsa.arrived`, `rsa.bill_ready`, `rsa.refunded` (customer) and `rsa.offer` (the workshop's people): bell and push through `queueNotice` in the transaction of the change; entity type `rsa_request`; texts in `notify.rsa_*` (en and hi), placeholders `requestCode`, `workshopName`, `minutes` only (never the arrival code, address or amount). `rsa.offer` and `rsa.bill_ready` are resolved when the request leaves the status that asked. Email: catalogue templates `rsa_received`, `rsa_accepted` (workshop name and the arrival code), `rsa_arrived`, `rsa_bill_ready` (total, advance paid, balance), `rsa_completed`, `rsa_cancelled` (refund asked for, "our team approves it first"), `rsa_refund_processed`; purposes updates and billing; en and hi; queued with `queueEmail` in the same transaction (dedupe per template, request and version). WhatsApp (UTILITY, en and hi, variables only): `rsa.accepted` (`roadside_mechanic_assigned`), `rsa.arrived` (`roadside_mechanic_arrived`), `rsa.bill_ready` (`roadside_bill_ready`), `rsa.refunded` (`roadside_refund_processed`) for the customer and `rsa.offer` (`partner_new_roadside_job`, request code and minutes) for the workshop; the body and the button carry the request code only (never the arrival code or an amount); queued only while staff switched the event on and Meta approved it (the existing gate), so nothing is sent before approval.

Staff notice `staff.rsa_cash` (2026-11-24): ops with `roadside:read` in the city are told whenever a workshop marks a roadside balance as paid in cash (always on). A second captured roadside payment uses `staff.refund_alert`.

## Inbox order, priority colours and clean-up (2026-11-25, user: "keep the unread notifications at the top and give them a proper colour scheme like red for urgent … clear the notifications whose actions have been done")

Decision record: `docs/decisions.md` 2026-11-25 "Notification inbox". Migration `0085_notice_inbox` (written, **not applied**; apply with the next release, migrations first).

**Order (server side).** `listNotices` returns three groups: 0 unread and urgent, 1 unread, 2 read; newest first inside each (`created_at desc, id desc`). The group is one SQL expression (`noticeBucketSql` in `schema/platform.ts`) used by the index `notifications_inbox_idx (user_id, <group>, created_at desc, id desc) where dismissed_at is null and resolved_at is null` and by every query, so the `ORDER BY` is an index scan with no sort (a test reads the plan). Cursor: keyset over (group, created_at, id), encoded as `{k: "<group>|<created_at>", id}`; the `WHERE` is `group > g or (group = g and (created_at, id) < (ts, id))`. A tampered cursor is 422 `INVALID_CURSOR`. Reading a notice moves it from group 0/1 to 2; a client therefore re-fetches the loaded pages in one request (up to 50) instead of stitching pages. The unread count (`unreadNoticeCount`) counts rows with `read_at is null` that are visible (not removed, not done).

**Priority.** `notifications.priority` (`urgent | action | info | success`, CHECK, default `info`) is written by `queueNotice` from the kind through `NOTICE_PRIORITY_OF_KIND` in `packages/shared/src/notice-api.ts` (single source; a unit test keeps its keys equal to the catalogue). Stored so the order is index-backed and so a later change of the map does not reshuffle history. No per-kind admin override yet (queued in PENDING DECISIONS; the map is a code constant). The DTO carries `priority`.

| Priority | Meaning                                   | Kinds                                                                                                                                                                                                                                                                                            |
| -------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| urgent   | time-critical or blocks money or an order | `shop.order_routed`, `shop.order_cancelled`, `workshop.booking_cancelled`, `shop.offer_expiring`, `rsa.offer`, `quote.expiring`, `refund.failed`, `staff.order_needs_routing`, `staff.shop_declined`, `staff.shop_timed_out`, `staff.shop_gave_up`, `staff.refund_overdue`, `staff.refund_alert` |
| action   | the person should do something            | `service.proposed`, `service.estimate_ready`, `service.bill_ready`, `rsa.bill_ready`, `quote.offer`, `ticket.reply`, `partner.warning`, `staff.new_application`, `staff.new_ticket`                                                                                                              |
| info     | a status update                           | `order.placed`, `order.out_for_delivery`, `order.cancelled`, `order.rejected`, `refund.requested`, `refund.declined`, `service.received`, `service.ready`, `service.cancelled`, `rsa.accepted`, `rsa.arrived`, `ticket.received`, `staff.rsa_cash`                                               |
| success  | a good outcome                            | `order.confirmed`, `order.delivered`, `payment.received`, `refund.processed`, `service.confirmed`, `service.completed`, `rsa.refunded`, `account.pin_served`, `ticket.resolved`                                                                                                                  |

**Look** (`PRIORITY_VIEW` in `apps/web/src/lib/notices-view.ts`; `docs/design-system.md` § Notice priority): left bar + tile with its own lucide icon (urgent `TriangleAlert`, action `ClipboardList`, info `Info`, success `CircleCheck`) + a visible text label ("Urgent / Needs you / Update / Good news", hi "ज़रूरी / आपकी ज़रूरत / अपडेट / अच्छी ख़बर"), so colour is never alone (WCAG 1.4.1). Unread: bolder title, dot and "New" tag. Existing tokens only (error, accent, muted, success).

**Done notices disappear.** `listNotices` and the badge skip rows with `resolved_at` set. The `resolved` DTO field remains (always false in lists). The clean-up job deletes done rows after 1 day.

**Audit: which kinds resolve, and where (same transaction as the change).**

| Kind                                                                                              | Resolved by                                                               | Where                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `staff.order_needs_routing`, `staff.shop_declined`, `staff.shop_timed_out`, `staff.shop_gave_up`  | the order leaves `placed`/`needs_rerouting` (routed, rejected, cancelled) | `transitionOrder` → `resolveOrderNotices`                                                                                                                        |
| `shop.order_routed`, `shop.offer_expiring`                                                        | the order leaves `awaiting_shop` (accepted, declined, expired, cancelled) | same                                                                                                                                                             |
| `staff.refund_overdue`                                                                            | the refund leaves `requested`                                             | `recordRefundEvent`                                                                                                                                              |
| `staff.refund_alert` (refund-based)                                                               | the refund is settled (processed, failed, rejected)                       | same. The extra-payment alert (entity = payment id) has **no in-system completion** (finance refunds in the Razorpay dashboard): it stays until read and removed |
| `refund.failed` (customer)                                                                        | **new 2026-11-25**: the refund is processed or rejected                   | `recordRefundEvent`                                                                                                                                              |
| `staff.new_application`                                                                           | the application is decided                                                | `partner-applications.ts`, `business-applications.ts`                                                                                                            |
| `staff.new_ticket`                                                                                | first public reply, or any staff status change                            | `support.ts`                                                                                                                                                     |
| `ticket.reply` (customer)                                                                         | **new**: the customer replies, staff resolve or close, or auto-close      | `resolveTicketReplyNotices` (`notice-events.ts`) from `customerReplyTicket`, `setTicketStatus`, `autoCloseResolvedTickets`                                       |
| `partner.warning` (shop)                                                                          | **new**: staff withdraw the warning (all people of the shop)              | `withdrawPartnerWarning`                                                                                                                                         |
| `service.proposed`, `service.estimate_ready`, `service.bill_ready`                                | the request leaves the status that asked                                  | `transitionRequest` → `resolveServiceNotices`                                                                                                                    |
| `rsa.offer`, `rsa.bill_ready`                                                                     | the request leaves the status that asked                                  | `transitionRsa`                                                                                                                                                  |
| `quote.offer`, `quote.expiring`                                                                   | the quote leaves `offered`                                                | `quotes.ts`                                                                                                                                                      |
| informational kinds (info, success) and `staff.rsa_cash`, `ticket.received`, `account.pin_served` | nothing to do: they go with the read-information clean-up below           |                                                                                                                                                                  |

**Remove and clear.** Soft delete: `notifications.dismissed_at`. `DELETE /v1/me/notifications/{id}` removes one (counts as read; foreign or unknown id 404; twice is harmless), `POST /v1/me/notifications/clear-read` removes every read notice in one statement, `POST /v1/me/notifications/restore {undoToken}` brings back the batch. The token is the batch's `dismissed_at` as Postgres text; only the caller's own rows with exactly that timestamp return. The UI shows one calm toast (polite live region, Undo + close, 20 s as `UNDO_MS` in `undo-toast.tsx`, paused while hovered or focused), never a confirm dialog. Since 2026-12-04 (founder pick 7C, admin switch `ui.undo_toast_timer_bar`) it rises in and a thin `aria-hidden` bar runs down with the Undo time left, pausing with the timer; after a pause the time left carries on (`lib/undo-clock.ts`); switch off = still toast, timer restarting after a pause, as before. The three calls are rate-limited with `notice_read`. Each change writes a `notice.changed` live ping to `user:<id>` (kind `notice`, version = seconds since 2025-01-01) so other tabs and devices refresh at once; the poll stays the fallback.

**Clean-up job** (worker, daily and at start, batched deletes of 5000; `purgeFinishedNotices`): removed notices after 7 days, done notices after 1 day, read `info`/`success` notices older than `notifications.info_clear_days` (admin → Settings, default 30, 1–365, global). The 90-day `notifications.retention_days` job still deletes everything older. Indexes: `notifications_dismissed_idx`, `notifications_resolved_idx`, `notifications_read_info_idx` (all partial). Analytics events (`bell_opened`, `notification_opened`, `notification_dismissed`, `notifications_cleared`, `notifications_restored`) are separate append-only rows and are never deleted with the inbox row.

**Empty state:** "You’re all caught up" (hi "सब कुछ देख लिया गया है") with the one next action per role (Browse products, or Back to your portal).

**Tests:** `packages/db/test/notice-inbox.test.ts` (order, cursor ties and group boundary, index plan, remove/clear/undo, scoping, pings, queueNotice priority, clean-up), `packages/db/test/notice-resolve-more.test.ts` (new resolve hooks), `apps/api/test/notices.test.ts` (routes, 401/404/400, foreign undo token), `packages/shared/test/notice-priority.test.ts` (map covers the catalogue), `apps/web/test/notices-view.test.ts` (priority look). State-audit rows `API-BELL`, `API-NOTICE-CENTRE` (model-api).

## Usage & free-limit alerts (2026-11-26)

- Bell kind `staff.usage_alert` (entity type `platform`, new in migration 0103; priority urgent; link
  `/admin/usage`; text `{metric}`, `{percent}`) to staff with an all-cities `settings:read` grant.
- Email `usage_limit_alert` (purpose system, audience **staff**: Admin → Notifications → Emails shows a third group
  "Emails to the MechDost team"; text `{metric} {percent} {value} {limit}`; en + hi; can be switched off or reworded
  there like any template). To the addresses typed on the Usage page (in the chosen language) or else every active
  super admin with a confirmed email (their own language).
- One alert per metric, level and UTC month (`usage_alerts` unique row, written in the same transaction as the bell
  and the outbox rows); crossing both thresholds at once sends only critical. Details: runbook `monitoring.md`.

## Delivery notices and templates (2026-11-26, spec 24)

New notice kinds (`packages/shared/src/notice-catalogue.ts`, en + hi): agent `delivery.offer`,
`delivery.job_withdrawn`, `delivery.retry`, `delivery.return_to_shop`, `delivery.document_decided`,
`delivery.status_changed`; shop `shop.delivery_agent_assigned`, `shop.delivery_switch`, `shop.delivery_returning`,
`shop.delivery_mode_decided`; customer `order.picked_up`, `order.delivery_failed`, `order.returned`; staff
`staff.delivery_agent_application`, `staff.delivery_documents`, `staff.delivery_needs_agent`,
`staff.delivery_offer_expired`, `staff.delivery_declined`, `staff.delivery_failed`, `staff.delivery_switch_declined`,
`staff.shop_delivery_mode_request`, `staff.delivery_agent_unavailable` (on pause, suspend and offboard, one per held
job), `staff.delivery_low_rating`.

- **Email:** `delivery_agent_invite`, `delivery_offer`, `delivery_agent_application` (the rider application reference only, no typed name: to the address typed on the form or, signed in, the account's verified email; new applications only; Q-DC-2).
- **WhatsApp (not submitted to Meta; needs the founder's go-ahead):** `delivery.agent_invite` (Meta name
  `partner_delivery_approved`; no token in the message: it sends the person to the join page, where signing in with the
  OTP-proven phone finds the invite bound to it; the email carries the link) and `delivery.offer`
  (`partner_delivery_offer`: order code and minutes; queued only while the rider's language is enabled and Meta-approved
  and the rider's WhatsApp updates switch is on, like the customer messages, Q-NT-4) and `delivery.agent_application` (`partner_delivery_application`: the
  `PA-…` reference only, to the signed-in applicant's own OTP-proved phone, new applications only; never for a signed-out
  application; queued only while staff switched the channel on). See `docs/runbooks/whatsapp-templates.md`.
- Notices queue in the same transaction as the move (outbox); actionable staff notices resolve when the queue item is
  handled (2026-11-23 rule). The rider's `delivery.offer` bell resolves when the offer closes (runs out, withdrawn,
  rider paused, order cancelled, accepted, declined; Q-NT-4, 2026-12-01).

- 2026-11-28 (live fix): the bill PDF on bill emails has its own 8 s budget (`attachmentBudgetMs`); past it the mail goes without the attachment (`email_attachment_skipped`, PhaseTimeoutError). The worker's mail lookups use their own 2-connection pool, not the sweep pool. Cause: every `order_delivered` mail failed 6 retries with `send_timeout` on 2026-11-27 because the lookups queued behind the sweeps. Test: `apps/api/test/email-attachments.test.ts` (never-settling PDF).

## My Garage reminders (2026-11-29)

Monthly km reminder (founder 2026-11-30): kind `garage.km_update` (bell/push, priority action, placeholder `vehicle`) and email `garage_km_update` (en + hi, button to the vehicle's garage) when the vehicle's newest odometer reading is 30 days old or older (`KM_UPDATE_DAYS`); reminder kind `km`, `refCode` = the IST month, so the dedupe key `garage:<vehicle>:km:<YYYY-MM>:due` sends it at most once a month and a tick-off lasts that month; same channels, opt-in and weekly cap as the other garage reminders; no WhatsApp (Q-GAR-2). Migration 0130 widens `garage_reminder_sends_kind_valid` to `km`.

Kinds `garage.paper_due`, `garage.part_due`, `garage.service_due` (category `reminders`, entity `account`, priority action; placeholders `vehicle`, `item`, `when`; opens `/account/garage?vehicle=<id>`). Texts in `notify.garage_*` and the words in `garageNotice.*` of the en and hi locale files. The worker runs `runGarageReminderSweep` every 10 minutes from 09:00 IST (a small slice per run; progress in the `garage.reminders_sweep` settings row): rules only (papers by lead days 30/7/1 etc., parts due or within 500 km / 30 days of replace-by, service due), each step once (`garage_reminder_sends.dedupe_key` = `garage:<vehicle>:<kind>:<ref>:<lead or status>`, claimed before sending), at most one message per vehicle per week except a paper on or after its expiry day, never for a reminder the owner ticked off or snoozed. Channels follow the owner's opt-in (`garage_reminder_prefs`): in-app and push are sent through the notice system (when `in_app` or `push` is chosen); **email** (2026-11-29) goes through `queueEmail` with the templates `garage_paper_due`, `garage_part_due`, `garage_service_due` (en + hi, `purpose: updates`, button to `/account/garage?vehicle=<id>`, placeholders `vehicle`, `item`, `when`, same words as the bell) when `email` is chosen, once per step (outbox dedupe `garage_*_due:<vehicle>:v<ref>:<step>:email`), inside the same weekly cap, off per language by staff in Admin, Notifications, Emails; WhatsApp (founder 2026-11-30, Q-GAR-2) when `whatsapp` is chosen: `garage.paper_due` (paper name + end date), `garage.service_due` (dated services only), `garage.km_update` (date of the last reading), never the vehicle name, button `/garage?vehicle=<id>`, same step dedupe and weekly cap; SMS stays off.

### Mechanic Network WhatsApp and its cooldown (2026-12-01, founder)

Five events join the WhatsApp catalogue: `ustaad.verified`, `ustaad.verification_update`, `ustaad.message_request`, `ustaad.question_answered`, `ustaad.account_notice` (Meta names `ustaad_verified`, `ustaad_verification_update`, `ustaad_message_request`, `ustaad_question_answered`, `ustaad_account_notice`; utility; static URL buttons). They are queued only through `sendUstaadWhatsApp` (`packages/db/src/repo/ustaad/whatsapp.ts`), which applies `ustaadWhatsAppDecision` (cooldown per kind, coalesced count, in-app and "seen" skip, 3 per IST day, quiet hours 21:00 to 08:00 IST) and then `queueWhatsApp` (approval + opt-out gate, unchanged). The matrix in Admin → Notifications lists the five events like any other; the cooldown knobs are the `ustaad.notify.wa_*` settings in Admin → Ustaad → Settings. Spec 23 § 12 and decisions 2026-12-01 hold the rules.

Update 2026-12-01: Meta classed three of the five as MARKETING, so `message_request`, `question_answered` and `account_notice` now use the reworded `ustaad_message_request_v2`, `ustaad_answer_received_v2` and `ustaad_account_update_v2` (old names retired, runbook whatsapp-templates.md).

## Ops alerts to the MechDost team (2026-12-02, decisions 2026-12-02)

- **The one exception to "every notification through the outbox":** System health alerts (runbook `monitoring.md`
  "Ops alerts and System health") are sent directly by `apps/api/src/ops/sender.ts` to Meta and Resend, each channel on
  its own, because the outbox, its dispatcher, Resend and Meta are among the things being watched. The decision is
  committed first (row lock, no double send), then sent, then the outcome is stored in `ops_alerts` with the bell.
- **WhatsApp template** `ops.system_alert` → `ops_system_alert` (utility, en + hi, audience `staff`, four variables:
  level, what, reading, next step; static button to `/admin/usage`). It is not an Admin → Notifications event (filtered
  out of the catalogue there) and needs only `WHATSAPP_PHONE_NUMBER_ID` + `WHATSAPP_ACCESS_TOKEN`.
- **Email template** `ops_system_alert` (purpose `system`, audience `staff`). Gap: the sender uses the code text, so an
  edit or "off" in Admin → Emails does not apply to it yet.
- **Bell** `staff.ops_alert` (urgent; `settings:read` all-cities staff; link `/admin/usage`).
- Usage & free-limit alerts below keep the 70 % warning; their 90 % critical is sent by the ops alerts.

## WhatsApp AI auto-reply (2026-12-06, founder; spec 18 "WhatsApp channel")

Inbound customer messages can now be answered by the assistant, not only by staff. This is the first **free-form**
(non-template) WhatsApp send: it is allowed only inside Meta's 24-hour customer service window, counted from the
customer's own message (10-minute margin), and it never goes through the outbox (the outbox stays template-only;
`whatsapp-gate.test.ts` unchanged). The reply job sends one `type: text` message (`createWhatsAppTextSender`,
`preview_url: false`), at most once (a `sending` marker is committed before the Graph call; a failed or unknown send
is never retried and the message goes to the support inbox). Free-form replies in the window are not billed by Meta
(service conversations). Delivery receipts for these replies are stored like any other (no outbox row to update).
The ticket bridge keeps working unchanged while the admin switch `whatsapp.ai_autoreply` is off (default); with it
on, a typed question becomes a reply job instead of a ticket, and "agent" / a hand-off / any cap / outside the window
send the message to the existing ticket flow. New WhatsApp tickets now also notify staff in the bell
(`staff.new_ticket`). Runbook: `docs/runbooks/whatsapp-ai-autoreply.md`.

Roadside for mechanics (2026-12-10): `rsa.mechanic_offer` (urgent, partner, opens `/partner/mechanic`; resolved when the request
leaves `offered`) and `staff.rsa_needs_routing` (urgent, staff with `roadside:dispatch` in the city; queued when a roadside request
becomes `requested` while `roadside.mechanics_enabled` is on; resolved when it leaves `requested`). The mechanic's WhatsApp reuses
`rsa.offer` / `partner_new_roadside_job`. No new Meta template.

## Approval notices for shops, workshops and mechanics (2026-12-10, founder)

Founder: "u can build the new meta template yes , we would also send them email notification aswell". On approval of a seller,
workshop or mechanic application the applicant gets WhatsApp `partner.application_approved` (Meta `partner_application_approved`,
utility; params kind word + PA code; dynamic button "Open dashboard" = `https://mechdost.com/{{1}}` with suffix `partner/shop`,
`partner/workshop` or `ustaad`), a bell notice of the same kind (success priority, opens the same dashboard) and the email
`application_approved` (one template for all three kinds; portal and first step are phrases in the person's language). One helper,
`notifyApplicationDecided`, is called by `decide()` and the invite pre-approval, so the admin approve, invite, mechanic approve and
the staff WhatsApp Approve button all send; dedupe keys are per application; the standard gates apply (event switch, Meta approval
per language, the user's WhatsApp switch). Rejection stays email only. Delivery agents are unchanged (`delivery.agent_invite`).
English: "Your MechDost {{1}} application {{2}} is approved. Tap below to set up and start." Hindi: "आपका MechDost {{1}} आवेदन {{2}} मंज़ूर
हो गया है। सेटअप करके शुरू करने के लिए नीचे दबाएँ।" Tests: `packages/db/test/partner-approval-notify.test.ts`,
`packages/shared/test/partner-approval.test.ts`. Decision entry 2026-12-10.
