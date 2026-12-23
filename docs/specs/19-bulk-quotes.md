# 19 · Bulk orders: negotiate with admin, then the normal order flow

Status: decided 2026-11-01 (user) · Phase 1 (with catalogue + orders) · Decisions: "Bulk quotes"

## Goal (user's words)

"If a customer wants to do a bulk order then he should have a little chat window to negotiate … which he would directly negotiate with the admin … and then the admin can set a final price for his bulk order and then the workflow for that order."

## Flow

1. **Request** — from the cart ("Request bulk price"), a product page ("Buying in bulk?") or the assistant, a signed-in, verified customer opens a **quote request**: lines (product, quantity), delivery PIN, optional note. Eligibility: total quantity ≥ `settings.bulk_min_units` (default **10 units**, user 2026-11-01, Q20; admin-editable). There is no value-based threshold.
2. **Negotiate** — a chat thread between the customer and **MechDost admin staff** (ops/city manager with `quotes:negotiate`); shops are not in the thread (user decision). Messages, attachments (≤ 5 MB images/PDF), read receipts, live updates via a Firebase Realtime Database ping + refetch (decision 2026-11-01), notifications through the outbox.
3. **Offer** — the admin sets the **final price** per line (and delivery, validity, payment terms) as a versioned **offer**. Each new offer supersedes the previous one; the customer sees exactly one active offer.
4. **Accept** — the customer accepts the active offer before it expires → the system creates a normal **order** with the negotiated line prices snapshotted (`price_source = 'quote'`, `quote_id`, `offer_version`), then the **standard workflow** applies: payment (COD/online per settings) → admin routes to a shop → shop accepts/declines → fulfilment → delivery (spec 04). Cancellation/returns per spec 05 using the negotiated prices.
5. **Close** — expired, declined or withdrawn quotes close the thread (read-only history kept).

## States (`packages/shared/state`, CAS + version like orders)

`quote_requests`: `open → negotiating → offered → accepted | declined | expired | withdrawn`; `offered → negotiating` when a new message reopens talks (old offer superseded).

## Data

`quote_requests` (code `QT-{CITY}-{YYYY}-{6}`, customer, city, pincode, status, version, expires_at), `quote_lines` (product, qty, list price snapshot), `quote_messages` (append-only; author role, body, attachment ids), `quote_offers` (version, per-line unit price paise, delivery paise, total, valid_until, terms, created_by; UNIQUE (quote_id, version); one active offer via partial unique index), `orders.quote_id` + `offer_version`. Money in paise; GST computed on negotiated prices; audit log for every offer.

## Rules

- Only staff with `quotes:negotiate` can post offers. **The price is whatever the negotiation settles** (user 2026-11-01, Q20): no discount cap and no second-approver gate. The offer builder shows the discount vs list price for information only; every offer is still audit-logged.
- Accept is idempotent (Idempotency-Key) and checks `offer.version` + `valid_until` in one conditional UPDATE; exactly one order per accepted offer (UNIQUE `orders.quote_offer_id`).
- Rate limits: 3 open quotes per customer, 30 messages/hour; Turnstile not needed (signed-in only).
- Analytics: `quote_requested`, `quote_message_sent`, `quote_offer_sent`, `quote_accepted`, `quote_expired`, plus `quote_closed` (declined by the customer or withdrawn by staff, with the reason code).

## UI

Customer: "Bulk quotes" in the account, thread view with the active offer card pinned on top (line table, total, expiry countdown, **Accept offer** as the single primary action). Admin: quotes queue (open / waiting for us / offered / expiring), thread + offer builder with list price and the discount vs list shown for information (no gate).

## Interim (until Phase 1)

Demo mode (2026-11-01): `/quotes/new` (prefilled from `?product=` or `?from=cart`; minimum 10 units = Q20 default) and `/quotes/{code}` (thread, offer card, accept/close) run on the browser store (`apps/web/src/demo/store.ts`: `createQuote`, `postQuoteMessage`, `sendOffer`, `acceptOffer(code, version)`, `declineQuote`). "Demo controls" stand in for the admin reply and offer builder until the admin console ships. The assistant's bulk answer links to `/quotes/new`. Acceptance test: `e2e/demo-flows.spec.ts` "bulk quote → negotiation → order".

## Demo hardening (2026-11-11, review B4/B10)

- The request form asks for the **delivery address** with the PIN code; accepting an offer applies the checkout rules (a serviceable Raipur address, from the account's default address or the request, and no `orders`/`cod_only` block), otherwise the customer sees "Add a Raipur delivery address" or the blocked message (`quote_accept_address`, `quote_accept_blocked`).
- Admin offer prices are parsed to integer paise (`apps/web/src/lib/money-input.ts`: ₹ sign, digit grouping and Devanagari digits accepted; up to 2 decimals); a bad or ₹0 unit price shows an error next to the field (aria-invalid + aria-describedby), the total waits until prices are valid, delivery may be ₹0, validity is 1–30 days, and "Send offer" stays enabled and focuses the first wrong field (`admin_quote_offer_invalid`).

## Acceptance tests

Two concurrent accepts → one order; accept after expiry → 409; superseded offer cannot be accepted; customer cannot see other customers' quotes (404); order lines carry negotiated prices; a quote below 10 units is refused (400).

## Built: API + real mode (2026-11-14, real-API launch)

Quotes run on the API in real data mode (`QUOTES_ON_API` = `NEXT_PUBLIC_DATA_MODE=api`; `QUOTES_AVAILABLE` also keeps the demo); they are no longer part of `BROWSER_ONLY_FEATURES`. Rulings in `docs/decisions.md` "Bulk quotes on the API".

**Database (migration 0049):** `quote_requests` (code `QT-…`, customer, city, PIN, delivery address snapshot, status CHECK from `QUOTE_STATES`, reason code bound to its status, `offer_version`, `list_total_paise`, `units`, `last_message_at/by`, `expires_at`, `closed_at`, idempotency key + request hash, `version`), `quote_lines` (append-only: product, variant, SKU, slug, title en/hi, qty 1–99, catalogue unit price for the PIN at request time, MRP), `quote_messages` (append-only; customer / staff / system), `quote_offers` (versioned, UNIQUE (quote, version), **one `active` per quote** by partial unique index; lines `[{lineNo, unitPaise}]`, subtotal + delivery = total CHECK, `valid_until`, terms, COD, created_by), `quote_events` (append-only timeline). `order_groups.quote_id` / `quote_offer_id` (both or neither; **partial unique on each**: one order per quote and per offer) and `order_items.price_source` (`catalogue` | `quote`). RLS on, client roles revoked, version / updated_at triggers, live pings (`quote:<id>` → the customer and the city's `quotes:read` staff), and the `quotes:*` permissions inserted for the system staff roles.

**States (`quoteMachine`):** `open → negotiating` (first staff reply) · `open|negotiating → offered` (offer; a newer offer keeps `offered` and supersedes the active one) · `offered → negotiating` (a **customer** message reopens talks; the active offer is superseded) · `offered → accepted` (customer) · `open|negotiating|offered → declined` (customer, reason code) · `→ withdrawn` (staff, reason code + message) · `offered → negotiating` also by the worker when the active offer runs out (the offer becomes `expired`) · `→ expired` (worker: nobody wrote for 30 days).

**API** (`apps/api/src/routes/quotes.ts`; customers signed in, writes need phone + email verified; staff verified and city-scoped per permission):

| Route                                                                                                 | Who                         | Notes                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/quotes/rules`                                                                                | customer                    | minimum units (`quotes.min_units`, admin setting, default 10), limits, open count                                                                                                                                   |
| `POST /v1/quotes`                                                                                     | customer (`quotes:request`) | Idempotency-Key (201, replay 200); products by catalogue slug (+ optional SKU), live only; below the minimum → **400** `QUOTE_MIN_UNITS`; 3 open per customer (422 `QUOTE_OPEN_LIMIT`); 20/h                        |
| `GET /v1/quotes`, `GET /v1/quotes/{code}`                                                             | customer                    | own quotes only (others 404); keyset paged                                                                                                                                                                          |
| `POST /v1/quotes/{code}/messages`                                                                     | customer                    | 30 per quote per hour (+ a per-user rate limit)                                                                                                                                                                     |
| `POST /v1/quotes/{code}/accept`                                                                       | customer                    | `{offerVersion}` + Idempotency-Key → places a **normal COD order** through `placeOrder` with the negotiated prices (same transaction); 409 `QUOTE_OFFER_STALE` / `QUOTE_OFFER_EXPIRED` / `QUOTE_CLOSED`; replay 200 |
| `POST /v1/quotes/{code}/decline`                                                                      | customer                    | reason code                                                                                                                                                                                                         |
| `GET /v1/admin/quotes?view=waiting\|active\|offered\|expiring\|closed`, `GET /v1/admin/quotes/{code}` | staff `quotes:read`         | phone masked to the last 4 digits                                                                                                                                                                                   |
| `POST /v1/admin/quotes/{code}/messages`                                                               | staff `quotes:negotiate`    | first reply → `negotiating`                                                                                                                                                                                         |
| `POST /v1/admin/quotes/{code}/offer`                                                                  | staff `quotes:negotiate`    | `{version, lines[{lineNo, unitPaise}], deliveryPaise, validDays 1–30, terms}`; a price for every line; audited with the catalogue total                                                                             |
| `POST /v1/admin/quotes/{code}/withdraw`                                                               | staff `quotes:negotiate`    | `{version, reasonCode, message 10–500}`                                                                                                                                                                             |

**Accepting an offer** locks the quote row, checks the active offer's version and `valid_until`, then calls `placeOrder` with `quotePricing`: the negotiated GST-inclusive unit prices replace the catalogue prices (GST split on them, exact paise), the offer's delivery charge rides on the first sub-order, **no COD fee and no COD cap** (staff agreed the order), the PIN's COD rule, customer blocks and stock reservation apply as for any order; the order then follows the normal routing and fulfilment (spec 04). A negotiated price may sit below the shop's approved price (`price_source = 'quote'`): the shop is paid its price. Stock missing at accept → `CHECKOUT_UNAVAILABLE`, nothing changes.

**Notifications:** live ping on every quote change (customer + city staff); an **email** to a verified address when an offer is sent (`quote_offer` template, dedupe per offer version). No WhatsApp template (not approved yet). The worker expires quotes every 5 minutes.

**Web (real mode):** `/quotes/new` (product search on `GET /v1/catalogue/products?q=`, prefill from `?product=` or the cart), `/quotes/{code}` (offer card with Accept as the one primary action, cash on delivery, close with a reason, chat with the "reopens talks" hint, refresh every 20 s), account "Bulk quotes" list and badge (`useQuoteRows`), Admin → Quotes desk (`admin-quotes-api.tsx`: views, thread, reply, offer builder with the discount for information, withdraw). API screens are lazy chunks (`quote-lazy.tsx`, `next/dynamic` in the admin console); response schemas `@mechdost/shared/quote-api`; strings `quote.api_*` (en + hi).

**Not built yet:** PDF attachments (refused by the upload rule; queued, see "Quote follow-ups" below). The rest of the earlier "not built" list (attachments, read receipts, online payment, WhatsApp templates, the PIN-aware minimum) is built, 2026-11-16.

### Review fixes (2026-11-14, before merge)

- **Routing a quote order (C1):** each quote line keeps `order_items.cost_ceiling_paise` = the catalogue price it had at checkout (the admin price ceiling). Shops are ranked against `coalesce(cost_ceiling_paise, unit_paise)`, so an order priced below the shop's price is routable; routing snapshots the routed shop's price into `shop_unit_paise` (what it is paid). Tested end to end: accept below the shop price → ranked eligible → routed → shop accepts → packed → shipped → out for delivery → delivered with the code.
- **Shops see their own price (I1):** shop views return `unitPaise` = the shop's price, `payoutPaise` (its price × qty) and `collectPaise` (cash to collect on a COD order); never the customer price or a quote discount. The shop portal shows the payout and "Collect ₹… on delivery".
- **Offer builder guards (I2):** staff see each line's shop price (the lowest approved price of a shop that can supply the whole quantity at the PIN) and the most units one shop has free; a price below the shop price or under a tenth of the list price needs a ticked confirmation, and the API refuses it without `confirmLowPrices` (422 `QUOTE_OFFER_CONFIRM_LOW`, lines named). Malformed or zero prices are 400.
- **COD ceiling (I3):** setting `quotes.cod_cap_paise` (default ₹50,000, city override, Admin → Settings); above it accepting is refused (422 `QUOTE_COD_CAP`, the cap in details) and the customer is asked to write to MechDost (online payment: pending #18).
- **No MechDost Coins on quote orders** (ruling 2026-11-14, spec 20): the price was negotiated; placing a quote order with coins is refused (`COINS_NOT_ON_QUOTES`). The shop card also shows the coin line for normal orders, never for quote orders.
- **Smaller fixes:** customers with an `orders` or `cod_only` block cannot ask for a quote (403 `ORDERS_BLOCKED` / `QUOTE_COD_BLOCKED`); inactive PIN codes are not serviceable; `GET /v1/quotes/rules?pincode=` reads the minimum for that PIN's city (else the global value); **an expired offer no longer closes the quote**: the worker marks the offer `expired` and the quote goes back to `negotiating` (`quote_offer_expired` event), and only 30 days without a message expire the quote (`inactive`); the offer email date is in India time; the expiry sweep returns failures (quote id + error code), which the worker logs and backs off (1 min doubling to 6 h); `quote_messages.author_user_id` is `NO ACTION` (the thread is append-only; users are soft-deleted).

**Tests:** `packages/db/test/quotes.test.ts` (19: snapshot, idempotency, minimum, non-live products, PIN, open limit, foreign ids 404, staff city scope, one active offer, stale offer, reopen on customer message, message limit, accept with negotiated prices below the shop price, two concurrent accepts → one order + replay, expired offer 409, out of stock, decline, withdraw, expiry sweep, live recipients), `apps/api/test/quotes.test.ts` (9, incl. 401/403/400/404/409/422 paths), `packages/shared/test/quotes.test.ts` (machine walk of every pair × actor, schemas), `apps/web/test/quote-views.test.ts`. Acceptance tests above: all covered (the minimum refusal is 400 at the API).

## Quote follow-ups (2026-11-16)

Plan `docs/superpowers/plans/2026-11-16-quote-followups.md`; rulings in `docs/decisions.md` "Quote follow-ups".

**Online payment of an accepted quote.** `POST /v1/quotes/{code}/accept` takes `paymentMethod: 'cod' | 'online'` (default `cod`). Online places the **same normal order** (`placeOrder(method: 'online')` with the negotiated prices; no COD fee; the COD ceiling `quotes.cod_cap_paise` does not apply, it limits cash at the door only) with `payment_status = created` and a short stock hold, and the API answers with the Razorpay handle from `ensureRazorpayOrder`: one open payment per group (`payments_one_open_per_group_uq`), the amount read from the database, the existing `POST /v1/payments/razorpay/verify` (HMAC + server fetch + amount assert) and webhook (raw-body HMAC, event dedupe, monotonic state) settle it. The same key replays the same order and the same Razorpay order (never a second one). A gateway that is off is refused **before** anything is placed (422 `PAYMENT_METHOD_UNAVAILABLE`). `POST /v1/quotes/{code}/pay` ("Pay now" after a closed Checkout window or a reload) returns the handle of the quote's unpaid online order (404 for another customer, 409 `QUOTE_NOT_PAYABLE` for a cash order or one already paid; same rate limit as accept). The quote detail carries `orderPayment {method, status}`. An unpaid online order is released by the worker after the payment window (spec 03) like any online order; the quote then stays `accepted` and the customer writes to MechDost (queued question, safe default). Web: the offer card asks "How would you like to pay?" (cash on delivery by default; a `QUOTE_COD_CAP` refusal selects "Pay online"), one primary button ("Accept offer" / "Accept and pay"), Razorpay Checkout through `lib/payments/pay-quote.ts` (dynamic import), and on the accepted card "Pay now" while the order waits for money. Tests: `apps/api/test/quote-payments.test.ts` (handle, replay, cap, verify, wrong amount, other customer 404, webhook twice, gateway off, Pay now), `packages/db/test/quotes.test.ts`.

**Photos in the thread.** Images only (JPEG, PNG, WebP; **PDF stays refused**, spec 13 "Uploads"), up to 4 per message, 8 MB each, through the one upload pipeline (`apps/api/src/photos/message-upload.ts` + `photos/image.ts`: the bytes decide the type, EXIF dropped by the re-encode, random keys, private bucket, large + thumbnail WebP). `media_objects.owner_kind = 'quote_message'` (migration 0073), uuid v7 ids. Multipart `POST /v1/quotes/{code}/photo-messages` (customer) and `POST /v1/admin/quotes/{code}/photo-messages` (staff `quotes:negotiate`, city scope): the text (1 to 1000 characters) is required with the photos. Rights and state are checked **before any image work** (404 for another customer or another city, 409 `QUOTE_CLOSED`), then the message and its photos are stored in one transaction (objects removed again on failure). Photos reach the page only as 10-minute signed URLs from `GET /v1/quote-photos/{id}/{thumb|large}` (no sign-in: the signature is the capability; anything else is 404). Limits: 20 photo messages per person per 10 minutes plus the normal message limits (30 customer messages per quote per hour). Analytics `quote_attachment_added` (count and bytes; no content).

**Read receipts.** Table `quote_reads (quote_id, side customer|staff, read_through_at, read_by_user_id)`, one row per quote and side, moved forward only (`greatest`). `POST /v1/quotes/{code}/read` and `POST /v1/admin/quotes/{code}/read` (staff `quotes:negotiate`) move the marker to the newest message; the web calls them once per newest message while the thread is visible. Each message in the detail carries `seen`: true only for a message written by the **viewer's own side** and already past the other side's marker. The other side never learns who read it (no user ids or names in any response; tested). The staff side is one marker for the whole team. A marker moving pings the quote's live topic (trigger `quote_reads_live`).

**The form re-reads the rules after the PIN.** Once the PIN has six valid digits (typed, or from the saved address) the request form calls `GET /v1/quotes/rules?pincode=` and shows and checks the PIN city's minimum quietly (the form does not reload; an older answer never overwrites a newer one).

**WhatsApp templates** (catalogue entries; sending still off): `quote.offer_sent` (`quote_price_ready`), `quote.message` (`quote_reply`), `quote.expiring` (`quote_price_ending`), `quote.withdrawn` (`quote_closed`); utility, one param `{{1}}` = the quote code, URL button on the quote code; English and Hindi default bodies in the locale files `notify-templates/{en,hi}.json` (`quote.*`) (no offer or discount wording, no variable at either end of a body). Queued through the outbox (`repo/quote-notifications.ts`, dedupe per offer version / message / offer / quote) inside the transaction of the change, only when staff switch the event on and the customer has a phone. Detail: spec 10.

**Closable panels:** the decline panel closes with its Keep open button and with Escape, and returns focus to the button that opened it. Photo thumbnails open the large copy in a new tab (no overlay).

## Coupons on quote orders (2026-11-15)

Not allowed: a quote order's prices were negotiated with staff, so `placeOrder` refuses a coupon with 422 `COUPON_INVALID` (`reason: quote_order`), the same ruling as coins (2026-11-14). Cost if wrong: a customer who wants both asks staff for a lower negotiated price instead.

## Product search while typing (2026-11-16, QA pass 3 bug 13)

The quote form's product search runs 350 ms after typing stops (two characters minimum; Enter or the button still search at once; the newest answer wins). `lib/quote-search.ts`.

**Pass 5 (2026-11-16): no accept that is known to fail.** When the accept call is refused for stock (CHECKOUT_UNAVAILABLE / OUT_OF_STOCK, shown as quote.api_err_stock), the offer card stops offering Accept: the one primary button becomes "Ask MechDost to source it" (api_askSource, moves focus to the chat box) and points at the warning with aria-describedby=quote-accept-problem. It re-enables when a new offer version arrives. The server check stays the only authority (acceptBlocked in apps/web/src/lib/quote-views.ts); the customer detail carries no stock data, so the warning cannot be known before the first refusal.

## Chat box one line that grows (sweep 2026-12-01)

The customer chat box (`quote-thread-api.tsx`, demo `quote-thread.tsx`) and the admin reply (`admin-quotes-api.tsx`,
demo `admin-console.tsx`) were fixed one-row textareas: long text and the Hindi placeholder wrapped and were clipped.
They now auto-grow (`useAutoGrow`: 44 px, up to about five lines = 142 px, then scroll). Placeholder shortened to "Ask
about price or delivery" / "दाम या डिलीवरी पूछें". The attachment remove dot keeps its 32 px look inside a 44 px tap
area. Guard: `apps/web/test/composer-sweep.test.ts`.

## The entry for garages and fleets (2026-12-06)

"Apply for a trade account" and the fleet enquiry were merged into this request (founder: "basically the same", decisions
2026-12-06). `/business/garages` and `/business/fleets` have **Ask for a bulk price** → `/quotes/new` as their one
primary action (gated by `QUOTES_AVAILABLE`); `/business/apply?kind=…` redirects here. The note placeholder asks for
business name and type (garage, fleet or retailer), GSTIN, delivery date and brand. No new quote fields (structured
business name/type/GSTIN on the quote: Q-TRADE-1). Guards: `apps/web/test/business-apply.test.ts`,
`apps/web/e2e/business-bulk-price.spec.ts`, header-search rows in `packages/shared/test/site-nav-queries.test.ts`.
**Address in parts (2026-12-06).** The request form uses the shared address block (spec 01): house, street and area,
landmark, "Delivery PIN code" with City and State from the PIN. `address.line1` is sent as `"house, street"` (no DTO
change, minimum 5 still holds), the landmark keeps its own field.

## Raipur mechanic pilot page (2026-12-14)

Founder: "It is a complete landing page for our Raipur mechanic pilot. Please upload it so it opens at www.mechdost.com/raipur ...
keep it out of the main menu for now; we will share the link directly ... should work in hindi and english both and also be responsive".

- **Route:** `apps/web/src/app/[locale]/raipur/page.tsx` (Server Component). English at `/raipur`, Hindi at `/hi/raipur`.
  Direct link only: not in the header nav, footer lists, bottom tab bar or sitemap (`STATIC_PATHS`), but indexable, with a
  title, description, canonical and hreflang pair (`seo.raipurTitle` / `seo.raipurDescription`). The page sits inside the
  site's normal header and footer.
- **Sections (founder's order):** navy hero (Raipur pilot pill, language switch, eyebrow, h1, lead, "Order on WhatsApp", "Call"),
  orange offer card (next-day delivery, GST bill, UPI; the first order offer above them only while its coupon runs, 2026-12-23, spec 03
  "First order offer": the admin's own amount and minimum, how it comes off, "Until {date}" when the coupon has an end date
  (2026-12-24), a link to the conditions), "What you get" (batteries,
  oil, bearings), "How to order" (3 steps), "Why MechDost" (4 tiles), the Ustaad Adda card (links to `/{locale}/ustaad`), the final
  WhatsApp button and the footer note. Same hierarchy, built from the site's tokens and fonts (navy, accent-button, whatsapp,
  tone-green/amber/blue icon tiles); no new colours. Light and dark; hero grid stacks under 861 px, the "why" tiles are 2 columns on
  phones; buttons are at least 44 px high (hero WhatsApp 56 px).
- **Language switch (on the page, top of the hero and again at the foot, so a scrolled reader reaches one):** two segments English | हिंदी; the current one is filled (colour only, no
  tick). The other opens the same page in that language and keeps the scroll position (saved in `sessionStorage`, restored on
  arrival). It is a full document load on purpose, like the footer switch (the locale proxy updates the language cookie only on a
  document request, bugs 2026-11-13).
- **Copy:** locale files, namespace `raipur` (en + hi). Hindi is the founder's exact text; English written fresh; the prefilled
  WhatsApp message is per language (Hindi keeps the founder's Hinglish line). Phone and WhatsApp numbers come from `lib/site.ts`.
- **No sticky bottom WhatsApp bar** (ruled out): on phones the tab bar, the assistant button and the compare tray already sit at the bottom; a
  fourth fixed element breaks the calm-UI rule. The hero has the button at the top and the page ends with the same button.
- **Events (spec 12):** `raipur_pilot_viewed`, `raipur_whatsapp_clicked { position: hero|final }`, `raipur_call_clicked`,
  `raipur_adda_clicked`; the language switch reuses the `click` ids `language_en` / `language_hi`.
- **Tests:** `apps/web/test/raipur-page.test.ts` (copy parity, reachability, source rules, events); Playwright
  `e2e/raipur-page.spec.ts` (390 and 1440, light and dark, both languages, switch, touch targets, axe); `/raipur` added to the
  hindi-coverage crawl; state-audit rows `RAIPUR-PAGE`.
- **Open items:** `docs/questions-for-user.md` Q-RAIPUR-1 .. Q-RAIPUR-5.

Signed-out visitors (2026-12-18): the request page lists what the form asks (products and quantities with a note that a minimum quantity applies, because the real minimum needs sign-in to read; name, mobile and PIN code, optional business note) and what happens next above the sign-in button; the return link keeps `?product=` / `?from=cart`.
