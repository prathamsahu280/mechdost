# 03 · Cart & checkout

Status: decided (payment mix at launch pending) · Phase 1 · Decisions: Checkout, COD, Multi-seller split

## Goal

A 3-step checkout (address → review → pay) that re-validates stock and price server-side, splits multi-shop carts automatically, supports coupons, GST invoices and COD rules, and never double-charges.

## User stories

- Guest adds to cart (max 20 products × 99); cart merges on login (union, keep higher qty, flag changes).
- Choose address (or add with GPS), see delivery options and ETA per shop group, apply coupon, add order note, toggle "Business purchase" with GSTIN.
- Review itemised totals (products incl. GST, delivery, discount, COD fee), consent, place order; pay online (Razorpay) or choose COD (OTP-confirmed).
- See confirmation with order code(s) and tracking link.

## Flow & states

cart (client + server `carts` for logged-in) → `checkout_sessions` (address, pricing snapshot, reservations with 15-min TTL) → `orders` (parent) + sub-orders per shop → payment: `pending` → `paid` | `failed` | `cod_confirmed`. Reservation released on failure/expiry (pg-boss).

## Data

`carts`, `cart_items`, `checkout_sessions` (idempotency_key, pricing jsonb, expires_at), `coupons`, `coupon_redemptions`, `orders` (parent_id nullable, code, user, address snapshot jsonb, city, pincode, payment_method, payment_status, subtotal/discount/shipping/cod_fee/tax/total paise, gstin, business_name, note, cancellable_until), `order_items` (snapshot: title, sku, hsn, gst_rate_bp, unit_paise, qty, line_discount_paise, cgst/sgst/igst paise), `reservations`, `payments` (razorpay_order_id UNIQUE, razorpay_payment_id UNIQUE, amount, status), `idempotency_keys`, `webhook_events`.

## API

`GET/POST /cart`, `POST /checkout/sessions` (idempotency key), `POST /checkout/sessions/:id/address`, `POST /checkout/sessions/:id/coupon`, `POST /checkout/sessions/:id/place` → creates orders + Razorpay order or COD OTP; `POST /webhooks/razorpay` (raw-body HMAC, event-id dedupe, async processing); `POST /orders/:code/cod/confirm-otp`.

**Built 2026-11-03 (first slice: quote + COD placement; `packages/db/src/repo/checkout.ts`, `apps/api/src/routes/checkout.ts`):**

- `POST /v1/checkout/quote` `{pincode, lines:[{sku, qty}], locale}`: public (60/min per IP). Each line is priced from the **nearest covering shop with free stock for the whole quantity** (same rule as spec 02); lines are grouped by that shop into per-shop groups ("Sold by …", delivery from `shop_pincodes.shipping_paise`, free when the group subtotal reaches setting `checkout.free_delivery_min_paise`); GST split exactly per line (`splitInclusiveGst`: CGST = SGST when shop state = delivery state, else IGST). Line issues: `unavailable` (not live / no stock anywhere) or `insufficient_stock` with `available` = the most one shop can deliver. COD eligibility: `checkout.cod_cap_paise` (default ₹5,000) and the PIN's `cod_allowed` (since 2026-11-26 also who the customer is: § Cash-on-delivery eligibility); `checkout.cod_fee_paise` (default 0). The COD fee is stored on the group (`order_groups.cod_fee_paise`) **and on the first sub-order** (`orders.cod_fee_paise`, migration 0032), so each sub-order's total is exactly what its shop collects (`orders_total_matches` CHECK: total = subtotal − discount + shipping + COD fee) and the sub-orders add up to the group total (code review 2026-11-03). Settings are per city with a global fallback (admin-editable, hard rule 8). Unknown or non-live PIN → 422 `PINCODE_NOT_SERVICEABLE`.
- `POST /v1/orders` (signed in, phone + email verified, `orders:place`, 10 per 10 min per user, **`Idempotency-Key` header required**): COD only (`online` → 422 `PAYMENT_METHOD_UNAVAILABLE` until Razorpay, pending #1). In one transaction: advisory lock on (user, key) → same key returns the same order (200, `replayed: true`; first time 201) — but only for the same request: a SHA-256 of address, lines and note is stored (`order_groups.request_hash`, 0033) and the same key with a different request is 422 `IDEMPOTENCY_MISMATCH` → re-quote → `CHECKOUT_UNAVAILABLE` (422, `details.lines`) / `PRICE_CHANGED` (409, the customer's `expectedTotalPaise` must equal the re-priced total) / `COD_NOT_ALLOWED` (422) → order group `MD-{CITY}-{YYYY}-{6}` (code collision retried in a savepoint) + one sub-order per shop (`{group}-{n}`, status `placed`, `suggested_shop_id` = pricing shop, address snapshot) + items with tax snapshot and the title in English and Hindi (`order_items.title` / `title_hi`, 0033; readers pick by locale, shops get both) + stock reservations (conditional updates; TTL `checkout.cod_reservation_minutes`, default 24 h) + audit row; the insert trigger writes the `placed` timeline event with actor customer and the live outbox pings the admin queue.
- Customer blocks (spec 08, built 2026-11-03): `orders`/`full` → 403 `ORDERS_BLOCKED`; `cod_only` → `COD_NOT_ALLOWED` (`reason: customer`). The public quote does not know the customer, so placement is the authoritative check.
- Not yet: server carts and merge, checkout sessions, COD OTP confirmation (coupons: built 2026-11-15, § Built: coupons; Coins redemption at the server: built, spec 20), the web cart on the API (the pay-online button already places API orders; see § Online payment).

## Online payment — Razorpay Standard Checkout (backend built 2026-11-12)

Plan `docs/superpowers/plans/2026-11-12-razorpay-checkout-backend.md`; user chose "backend now, pay button with the real checkout".

- **Quote:** `POST /v1/checkout/quote` returns `totalPaise` (cash on delivery, includes the COD fee) and `onlineTotalPaise` (paid online: no COD fee).
- **Place:** `POST /v1/orders {paymentMethod: 'online', expectedTotalPaise: onlineTotalPaise, …}` with `Idempotency-Key`.
  - It places the order like COD (re-priced, reserved, idempotent) with `payment_method = 'online'` and `payment_status = 'created'`, no COD fee, and stock held for `checkout.online_payment_minutes` (admin setting, 10–120, default 30).
  - It then creates the Razorpay order (`amount` = what is still payable: the live sub-orders; `receipt` = group code) and stores it in `payments` (unique provider order id; **one open Razorpay order per group**, `payments_one_open_per_group_uq`) **before** answering. When two place calls overlap, the first stored order wins and the other is never shown.
  - The answer carries `razorpay {keyId, orderId, amountPaise, currency}`. A retried place reuses the stored Razorpay order.
  - `422 PAYMENT_METHOD_UNAVAILABLE` while the keys are not set.
- **Checkout callback:** `POST /v1/payments/razorpay/verify {razorpayOrderId, razorpayPaymentId, razorpaySignature}`, for a signed-in, verified owner only (404 otherwise).
  - It checks `HMAC_SHA256(our order id + "|" + payment id, key secret)` in constant time (`400 SIGNATURE_INVALID`).
  - It then **fetches the payment from Razorpay**: only `captured`, for our order, the stored amount and INR, marks the order paid.
  - Answer: `{orderCode, outcome: paid | attempted | failed | unchanged | mismatch | unknown_order | needs_refund}`. `needs_refund` and `mismatch` are logged as errors here as on the webhook.
- **Webhook:** `POST /webhooks/razorpay`; 404 until `RAZORPAY_WEBHOOK_SECRET` is set.
  - It checks the raw-body HMAC (`X-Razorpay-Signature`) before parsing.
  - Each `x-razorpay-event-id` is recorded once (`webhook_events`).
  - It handles `payment.captured`, `payment.authorized`, `payment.failed` and `order.paid`, applied inline (one small transaction; pg-boss later).
- **Payment facts** (`applyRazorpayPayment`):
  - The payment row is locked, and the amount and currency must match (otherwise audit `payment.amount_mismatch`, no change; a CAPTURED mismatch is also audited `payment.captured_needs_refund` once per payment so ops refunds it; an open bill/roadside order whose amount no longer equals the payable is closed as `payment.expired_stale_amount` and replaced).
  - The state is monotonic through `paymentMachine`: a failure after paid is a no-op, and a failed UPI attempt can still be paid later. Since 2026-12-24 a failure after **authorised** (`attempted`) is one too: Razorpay captures or gives back an authorised payment, it never fails it, and webhooks have no fixed order, so that "failed" is an earlier try told late. The transition is gone from the machine, so workshop bills and roadside payments follow the same rule.
  - Events `payment_captured` / `payment_failed`.
- **Unpaid online orders:**
  - Cash on delivery for the same cart closes them at once (§ One cart, one order).
  - They never appear in the routing queue, and `routeOrder` refuses them (`409 AWAITING_PAYMENT`).
  - The worker cancels them after the payment window (system, reason `payment_not_completed`), puts the stock back, and marks the group and payment `expired`.
- **Bulk quote orders paid online (2026-11-16, spec 19):** accepting a quote offer with `paymentMethod: 'online'` places the same unpaid online order (negotiated prices, no COD fee, no coins or coupon) through `placeOrder`; the API then returns the handle of the group's single open Razorpay order (`ensureRazorpayOrder`) and `POST /v1/quotes/{code}/pay` returns it again later. Everything after that is this section unchanged: verify route, webhook, amount assert, expiry by the worker. The COD ceiling for quotes (`quotes.cod_cap_paise`) limits cash only.
- **Security review fixes (2026-11-12):**
  - A webhook event is recorded only together with its payment fact (one transaction), so a failed apply is retried.
  - Locks are taken group first, then payment (the expiry job takes orders, then group, then payments).
  - Cancelling the last live part of an unpaid online order expires the group and its Razorpay orders.
  - Money captured for an expired or cancelled order never completes it: outcome `needs_refund`, audit `payment.captured_needs_refund` (once per payment); since 2026-11-16 the payment is recorded as captured and a refund request (source `payment_after_close`) waits for finance approval (spec 05), except a second capture on an already paid group, which is only flagged.
  - Razorpay order `expire_by` is not set (not verified for the Orders API); the window is enforced on our side.
- **Final review fixes (2026-11-12):**
  - A capture extends the order's stock holds to `checkout.cod_reservation_minutes`, so a paid order keeps its stock until staff route it.
  - A capture on another Razorpay order of a group that is already paid is `needs_refund` (never an error loop).
  - Cancelling one part of an unpaid online order expires its open Razorpay order; the next payment asks only for the live parts.
  - The payment window is `checkout.online_payment_minutes` of the order's **city** (else global), the same value that set the stock hold. The expiry query decides the window in SQL, so a batch holds only due groups (no starvation); one group failing never stops the rest.
  - The Razorpay order is stored under the group lock (the lock a part cancel takes) after re-checking the payable amount: a part cancelled while Razorpay was creating the order makes the API start once more with the new amount (`PAYABLE_CHANGED`), never store the old total.
  - Production refuses to start with Razorpay keys but no `RAZORPAY_WEBHOOK_SECRET`.
  - The website: a retry of a paid attempt is a success; a closed window or changed details start a new order; once Razorpay took the money, a failed confirmation says "not confirmed yet" (it checks the order, which the webhook may have confirmed), never "choose cash on delivery".
- **Analytics (2026-12-24):** a payment the API confirmed as paid sends `purchase_submitted` once, as cash on delivery does, with the total from the API's order answer; nothing about ordering, paying or the screens changed (spec 12 "Links report").
- **Website:** checkout offers "Pay online" in real sign-in builds (`apps/web/src/lib/payments/pay-online.ts`); local test steps in `docs/runbooks/payments.md`.
- **Not yet:**
  - (built 2026-11-15) refunds for paid orders that are cancelled or rejected: a request that finance approves, spec 05 "Built: refunds"; captured-after-close payments (`needs_refund`) still only audit;
  - the hourly reconciliation job;
  - pg-boss processing of webhooks.

## Delivery charges (2026-11-14, user: "admin configurable per shop or per pincode")

- Each shop group's delivery charge is the covering shop's `shop_pincodes.shipping_paise` for the delivery PIN.
- It becomes **free** when the group subtotal reaches the free-delivery threshold, chosen in this order:
  1. the **PIN's** `pincodes.free_delivery_min_paise` (Admin → Settings → Service area);
  2. the **shop's** override (`shops.free_delivery_min_paise`, migration 0051, Admin → Partners → Shops → Profile);
  3. the city setting `checkout.free_delivery_min_paise` (city value, else global; none = never free).
- NULL means "no override, look further"; **0 means always free** at that level. Integer paise, ₹0–₹1,00,000
  (CHECK). Tests: `packages/db/test/pincodes.test.ts` "free delivery per PIN" (0 = free, threshold, NULL falls back).
- The first value set wins, even when a shop's value is higher than the city's (it is not the lower of the two).
  Shared rule `@mechdost/shared/free-delivery` (`freeDeliveryMinPaise`, `groupShippingPaise`; Zod-free). More tests:
  shared `free-delivery.test.ts`; db `checkout.test.ts` "free delivery per group" (shop over city, 0 = always free,
  PIN 0 beats a shop threshold, PIN null falls back to the shop).
- An inactive PIN (spec 15 "PIN codes") is not serviceable: the quote refuses it with `PINCODE_NOT_SERVICEABLE`.

## UI

Cart drawer (concept "Your cart" modal copy), checkout pages reuse concept "Checkout · Delivery details" and "Review your order" labels; shop-group blocks "Sold by {shop} · Delivery ₹x · {n} days"; coupon field; payment selector; COD OTP screen; confirmation "Order placed" with stepper.

- **A product's name says its brand once (2026-12-26, live cart "Exide Exide Epiq EPIQ35R").** Brand and name are joined only by `productFullName` / `brandToShow` (`@mechdost/shared/product-name`): the brand is left out when the name already begins with it (whole words, any case, punctuation ignored). Used for the quote's line name (cart, checkout), alerts and cart reminders, the assistant's cards and the web's own joins. A brand has no Hindi spelling in the database; the helper knows the one brand whose Hindi names start in Devanagari (Motul, 92 live names). The titles stored on NEW order lines (`checkout.ts`) and bulk quote lines (`quotes.ts`) use it too, so order pages, receipts, invoices and order messages follow. **Not changed:** orders and quotes already stored, and issued invoices.
- **A cart line keeps its height at any price (2026-12-26).** The price never wraps. The quantity stepper stands left and the price right (under 360 px beside the stepper: at the edge the floating help button covers it). **Remove is only a red bin icon at the top right of the line** (founder 2026-12-26: "the remove button can't we put it at top right as just the icon"), 44 px, named "Remove: {product}" for screen readers; the same on a line that is out of stock.

## Cart quantity and stock (2026-12-09, live bug)

- The server cart caps an add or set at what one shop can deliver now (and 99); the answer lists `capped` entries
  `{ sku, code: QTY_CAPPED, available }`. A pack nobody offers stays in the cart as `unavailable`.
- Every cart line is returned with `status` (`ok` | `qty_reduced` | `unavailable`) and `available`; nothing is hidden.
- The cart page lists every line: "Only N available" + "Reduce to N", or "No longer available" + Remove; checkout is
  blocked until fixed; the empty state is for a cart with no lines only; badge and page use `cartUnitCount`.
- The product page says "Only N available. We kept what is in stock." (en + hi) when an add is capped.
- Checkout still re-checks per PIN (quote issue, `CHECKOUT_UNAVAILABLE`). Tests: `packages/db/test/cart-stock-cap.test.ts`,
  `apps/api/test/cart-stock-cap.test.ts`, `apps/web/test/cart-never-hides-lines.test.ts`. Decision: 2026-12-09.

## Rules

Server re-prices every line from `shop_inventory` for the pincode; qty ≤ stock and ≤ per-SKU max; price change since add → notice; fitment warning with override; coupons: percent/flat/free-shipping, min subtotal, first-order, per-user and total limits, schedule, stacking off by default, allocation across lines (Fowler allocate); GST: CGST+SGST if shop state == ship state else IGST, inclusive maths from `data-integrity.md` §6; COD: cap per city (default ₹5,000), OTP confirm, fee optional, blocked for RTO-flagged customers/pincodes/categories; order codes `MD-{CITY}-{YYYY}-{6 base32}`; email + phone verified required to place.

## Edge cases

Stock drops between review and place → specific line error (concept copy "only {n} unit(s) available"); payment success but webhook late → "payment processing" state with reconciliation; duplicate place (double click/offline retry) → same idempotency key returns same order; address pincode becomes unserviceable → prompt to change; coupon exhausted at place → re-price and show.

## Notifications & events

`order.placed` (customer in-app+email; admin queue), `payment.captured`, `payment.failed`, `cod.confirmed`; outbox dedupe `order_placed:{id}`.

## Analytics

`view_cart`, `begin_checkout`, `add_shipping_info`, `add_payment_info`, `apply_coupon` (success/fail), `purchase` (server-side), `checkout_abandoned` (session expiry).

## Acceptance tests

Multi-shop split creates N sub-orders with one payment; parallel place with same key → one order; reservation expiry releases stock; GST split property tests; Razorpay webhook replay ×3 → one state change; amount mismatch flagged; COD above cap blocked.

## Open decisions

Payment methods at launch (register #1).

## P1/P2

Buy-X-get-Y and campaign budgets, MechDost Coins redemption (built, spec 20), click-and-collect, EMI/pay-later, abandoned-cart recovery, saved cards via tokens, gift cards (P2), express checkout (P2).

## Built: business purchase with a GSTIN (2026-11-13)

Design `docs/superpowers/specs/2026-11-13-buyer-gstin-design.md`, plan `docs/superpowers/plans/2026-11-13-buyer-gstin.md`.

- **Checkout:** an optional "This is a business purchase (GST invoice)" tick shows **GSTIN** and **Business name (as on GST)**. The GSTIN is normalised (spaces removed, upper case) and checked with the checksum (`isGstin`); errors show next to the fields. A GSTIN registered in another state than the delivery address shows a note, never an error: "This GSTIN is registered in {state}. Goods delivered in {deliveryState} are invoiced with {deliveryState} as the place of supply." State names come from the locale namespace `gstStates` (all GST state codes, English and Hindi).
- **API:** `POST /v1/orders` takes an optional `business: { gstin, businessName }` (`BusinessPurchaseSchema`, both or neither, strict); `GET /v1/orders/{code}` returns `business`; `POST /v1/checkout/quote` returns `deliveryStateCode` (the GST state code of the delivery PIN).
- **Data:** `order_groups.gstin` and `business_name` (snapshot), behind CHECKs for the GSTIN format, both-or-neither and a 2–120 character name (migration 0041). The idempotency hash includes them: the same key with a different GSTIN is `IDEMPOTENCY_MISMATCH`.
- **Shown back:** the order page, the admin's order card and the shop's order card show "GST invoice for {business} ({GSTIN})". **The shop sees it only after accepting** the order, like the other customer details (final review 2026-11-13); the API shop and routing reads do not carry it yet (to add at the data switch, with the same rule). The business name is marked as user text (Latin allowed on `/hi`). Every shop that can be routed is GST-registered (seller onboarding), so any shop can issue the B2B invoice once invoicing is built.
- **Not yet:** saving the GSTIN to the account for reuse (P1); B2B invoices (with invoicing).
- **Tests:** shared `business.test.ts`, db `checkout.test.ts` (business purchase), api `checkout.test.ts`, e2e `checkout-business.spec.ts` (5 tests × desktop and mobile: unticked, business purchase with the state note and the admin card, the Hindi note, untick after typing and one field alone, the shop seeing the GSTIN only after accepting); the Hindi crawl seeds a business purchase on its orders.

## Quantity where the product is (2026-11-14, user)

User: "after we click add to cart we should be able to add the quantity in there itself too just like swiggy or amazon". Once a product is in the cart, its "Add to cart" button (product cards, product page, comparison) becomes a stepper: − / "{n} in cart" / +. − at one shows a bin and removes the product, and "Add to cart" comes back; + stops at the 99-per-product limit; the header cart count follows every press; the change is announced to screen readers. Same cart store as the cart page (`setQuantity`, `removeFromCart`), so both always agree. Analytics: `add_to_cart` (qty 1 per +), `remove_from_cart`, `click` id `cart_qty_decrease`. Component `apps/web/src/components/catalogue/add-to-cart-button.tsx`; test `e2e/cart-stepper.spec.ts`. **Geometry (bug 2026-11-14: hovering + hid the count):** the stepper is exactly as tall as "Add to cart" (its outline is an overlay, not a border around the buttons); − and + are 44 px targets whose hover surface is an inset face; the count takes the space between them and clips; the words "{n} in cart" show from a 12rem stepper, the number alone below. Test `e2e/cart-stepper-geometry.spec.ts` (− / count / + never overlap at rest, hovering, focused, at 1 and at 99, card widths 360–1920 px, Hindi). **Focus and feedback (review 2026-11-14):** focus moves to "+" when "Add to cart" becomes the stepper and back to "Add to cart" when the bin removes the product; at 99 "+" stays focusable (`aria-disabled`) and says "Maximum 99 units per product."; every change is read out by one live region (`signal({ say })`, compare tray loader; "Removed from the cart" is `catalogue.cartRemoved`). A limit or refused save shows under the button on the product page and in the comparison table, and in the compare tray from product cards (`notify="tray"`), so a card's layout never changes. Styles are component classes in `globals.css` (`.cart-add`, `.cart-stepper`, `.cart-step`, `.cart-count`, `.cart-words`). Budget: `/shop` 179.5 KB gz of 180 — almost no headroom left on the shop list.

## Real API mode (2026-11-14, launch)

With `NEXT_PUBLIC_DATA_MODE=api` the cart and checkout use the API, not the browser demo:

- **Cart lines carry the SKU.** "Add to cart" stores it (`CartLine.sku`). Lines saved without one, from the demo, cannot be priced and are left out.
- **The cart page prices at the Raipur-centre PIN (492001).** It doesn't read the saved address, because that would pull the demo account store into `/cart`, which sits at 179.8 of its 180 KB JS budget. Checkout re-prices at the PIN the customer types.
- **Prices come from the API only.** `useCartPricing` (`apps/web/src/lib/use-cart-pricing.ts`) calls `POST /v1/checkout/quote` for the cart at the typed PIN. It re-quotes 250 ms after the cart or PIN changes and keeps the last good numbers on screen while it loads. Loading and error panels say so instead of showing ₹0.
- **Cart lines show the product photo (bug fix 2026-12-07).** Each quote line carries `photo: {path, alt, width, height} | null`: the product's cover photo, picked by the same SQL as the catalogue cards (first approved, not deleted photo by `sort`, `firstPhotoLateral` in `packages/db/src/repo/first-photo-sql.ts`, index `product_photos_product_live_idx`), joined in the quote's one query (no extra round trip per line); `alt` in the page language. The cart line renders it with `next/image` + `productPhotoLoader` in the fixed square thumb frame (`components/commerce/cart-line-photo.tsx`, `alt=""` because the name link sits next to it; the `next/image` part is `React.lazy`-loaded only when a line has a photo, so `/cart` first-load JS does not grow and the demo build never loads it), with the category placeholder as the hidden load-failure fallback and as the picture when there is no photo (demo catalogue, product without an approved photo, older API). The checkout summary lists names only, so it is unchanged. Tests: `apps/api/test/checkout.test.ts` "cart photo on quote lines", `apps/web/test/cart-line-photo.test.ts`.
- **Cash on delivery places the order on the API.** `POST /v1/orders` (`lib/orders-api.ts`) uses one idempotency key per attempt, so a retry never makes a second order. The key is renewed after a price or stock change.
  - API error codes become messages: sign in, verify email, price changed (re-quote), cart changed, COD not allowed, orders blocked. A PIN the API cannot serve shows on the PIN field.
  - On success: `purchase_submitted` with `demo: false`, the cart clears, and the customer goes to `/orders/{code}?new=1`.
- **Not in real mode:** coins (spec 20, later). Blocks are enforced by the API (`ORDERS_BLOCKED`), not the browser.
- **Response schemas:** `@mechdost/shared/checkout-api`.

Ruling (2026-11-14): the customer screens switch on `DATA_MODE` (prices and SKUs are catalogue data); the portals switch on `AUTH_MODE`. Launch flips both together. Mixed combinations are not supported.

## Built: saved addresses in the checkout (2026-11-15)

In real sign-in the address step offers "Use a saved address" (`components/account/saved-pickers.tsx`, lazy, `GET /v1/me/addresses`). The default address is picked once on load and fills name, phone, address and PIN (the PIN re-quotes the cart); "A different address" goes back to typing. An address whose PIN is not serviceable shows "We don't deliver here yet." The order body is unchanged (`address` is still sent in full and snapshotted on the order); the picker only fills the form. Not done: "save this address for next time" at checkout.

## Built: coupons (2026-11-15, design `docs/superpowers/specs/2026-11-15-catalogue-storefront-next-tier-design.md` item 2; migration `0064_coupons`)

Only admin creates and configures coupons (permission `coupons:write`, spec 08). Types **percent** (1–90, optional cap in paise), **flat** (paise) and **free delivery**; minimum order; start and end (typed in IST, stored UTC; **the end counts to the end of its minute**, so 11:59 pm is the whole last day, stored as 23:59:59.999, since 2026-12-25; an end saved before that gets its last minute with the next Save, but the end of a shop-funded coupon stays as the shop accepted it until staff change it); total and per-customer limits; first order only (implies one use per customer, CHECK); city (null = every city, needs an all-cities grant); name and conditions text in English and Hindi. Each coupon has a **funder**: `mechdost` or `shop` (+ the shop; free delivery cannot be shop-funded, CHECK).

**Order of discounts (fixed):** price → ONE coupon → MechDost Coins on what is left → COD cap on what the customer pays → COD fee only for cash on delivery. The pure maths is `packages/shared/src/coupon.ts` (no Zod; property-tested): percent rounds down then caps; flat never exceeds the eligible products; free delivery takes each group's delivery charge and nothing off products; **a shop-funded coupon looks only at its own shop's lines and the minimum order is measured on those lines**.

**Allocation rule:** the discount is spread over the eligible product lines in proportion to line totals by the largest-remainder method (floor shares, then one paise at a time to the biggest fractional remainder, ties to the earlier line). Line shares add up to the discount exactly and never exceed a line. They are stored in `order_items.line_discount_paise`; per sub-order in `orders.coupon_discount_paise` (+ `coupon_funder`); on the group `order_groups.coupon_code`, `coupon_discount_paise`, `coupon_snapshot` (rules as at placement + allocation per sub-order and SKU). CHECKs: `discount_paise = coupon_discount_paise + coin_discount_paise` on group and sub-order, `line_discount <= unit x qty`. GST stays on the gross line (same as coins): see Q114.

**Server path:** `POST /v1/checkout/coupon` (signed in, verified, 30/hour per user and 60/hour per IP) checks a code on the cart and answers the coupon's conditions, the saving and the new totals, or one reason code (`not_found`, `paused`, `not_started`, `expired`, `exhausted`, `user_limit`, `min_order`, `wrong_city`, `first_order_only`, `not_for_cart`, `shop_terms_pending`, `quote_order`). Nothing is counted. `POST /v1/orders` takes `couponCode`; `expectedTotalPaise` already has the coupon and then the coins taken off; the coupon is checked again on the re-priced cart inside the placing transaction (refusal: 422 `COUPON_INVALID`, `details.reason`; a wrong total: 409 `PRICE_CHANGED`). The request hash includes the code (upper-cased), so a retry with the same key is the same order and counts one use. Not allowed on bulk quote orders (422, reason `quote_order`; spec 19).

**Counting:** `redeemCoupon` runs after the coins and before any stock: a conditional UPDATE on `coupons.used_count` (live window and limit in the WHERE) and a conditional upsert on `coupon_user_usage` (never above the per-customer limit, repeated by a trigger). A parallel checkout that took the last use makes the other roll back whole. **Release:** when every sub-order of the group is cancelled or rejected (`transitionOrder`, group row locked first) the use goes back (total and per customer, once, `coupon_redemptions.released_at`). A partly cancelled order, a partial refund and a delivered order keep the use.

**Payouts:** a MechDost-funded discount is made good to the delivering shop on delivery (`shop_payout_entries.kind = coupon_discount`, once per order); a shop-funded discount is not (its payout is the lower amount). If the order is routed to a different shop than the funder, MechDost makes the delivering shop whole (the funder never pays for another shop's goods).

**Customer UI:** the checkout field (`components/commerce/checkout-coupon.tsx`) is lazy, real data mode only: "Have a coupon code?" opens a field; "Check code" shows the card with the conditions (what it gives, cap, minimum, end date, first order only, who funds it) and the saving **before** "Use this offer"; applied state with Remove; the total summary shows the coupon line before the coins line. Codes are never listed publicly (guessing is rate limited). Events: client `apply_coupon` (result, reason code, funder; the typed code is never recorded), server `coupon_redeemed`, `coupon_released`. Locale: namespace `coupons` (en + hi).

## "Add before checkout" (2026-11-15)

Under the cart: up to four suggestions from spec 11 (server rendered, lean cards, real data mode). The browser mirrors the slugs of the cart into the cookie `mechdost-cart-slugs` (slugs only) so the server can ask for them until the server cart exists.

## Built: server cart and merge at sign-in (2026-11-15, design item 3; migration `0067_photos_cart_wishlist`)

- **Tables:** `carts` (one **active** cart per customer: partial unique index `WHERE status = 'active'`) and `cart_items` (pack = variant id, quantity 1 to 99 by CHECK, each pack once). A line is a SKU and a quantity **only**: no price is stored, accepted or returned; prices, delivery, GST and stock come from the checkout quote (`quoteInternal`) when the cart is priced, so a client cannot name a price (the body is strict: a price field is a 400).
- **Superseded by "Several devices" below (same day):** the whole-cart `PUT /v1/me/cart` and the whole-cart push were removed because a stale copy could wipe another device's lines. What stays: tables, SKU-and-quantity-only, merge, limits.
- **API (real sign-in only):** `GET /v1/me/cart` (lines whose pack is no longer sold are deleted and reported once as `not_for_sale`), `PUT /v1/me/cart` (the cart is exactly these lines; up to 20), `POST /v1/me/cart/merge` (guest cart into the saved one). **Merge is idempotent: the larger quantity wins, never the sum**, so a retry or a second tab changes nothing; unknown SKUs (`unknown_sku`), unsellable packs (`not_for_sale`) and lines beyond 20 (`too_many_lines`) are dropped and listed in `dropped`. Writes lock the customer's user row, so two devices queue instead of racing past the limit. Limits: 240 replaces and 20 merges an hour per customer. The customer is the session; no id is in any URL.
- **Browser:** the browser cart stays the working copy (header, cards and cart page read it with no wait). `lib/cart-sync.ts` (loaded by dynamic import only when someone is signed in, real mode only): at sign-in or sign-up the guest cart is merged and the answer replaces the browser cart; on the first visit of a page load the server cart wins when it has lines (else the browser cart is sent up); every later change is sent after an 800 ms pause as "the cart is exactly these lines". Every later send waits for the merge. Failures are silent: the browser cart keeps working and the next change tries again. Two devices editing at once: **last change wins** (ruling 2026-11-15). The demo build is untouched.
- **Audit and events:** merge writes `audit_log` (`cart.merge`) and `cart_merged`; replace writes `cart_replaced` only (ruling: auditing every cart edit would be noise; the event store is the trail). Counts only, never prices.
- Not built: a server-priced cart view, abandoned-cart reminders, closing the cart when an order is placed (the `closed` status exists; checkout still clears the browser cart and the next sync empties the server cart).
- Tests: `packages/db/test/cart-wishlist.test.ts`, `apps/api/test/storefront.test.ts` (strict bodies, limits, idempotent merge, privacy, rate limit), `apps/web/test/storefront-next-tier.test.ts` (lazy-import guards, no price in the sync code).

**Shared devices (security review 2026-11-15, two MEDIUM findings fixed):** the browser cart remembers which account it was adopted for (`mechdost-cart-owner`); a cart adopted for another account is dropped, never merged or sent (only a genuine guest cart, or your own, merges). Sign-out (`lib/auth/sign-out.ts`, real mode) clears the browser cart and calls `resetCartSync` (owner, `started`, `known`, the push timer, the pending merge, and a generation counter that makes in-flight answers stale) and `resetWishlist`. The wishlist cache is tied to the account's uid: a different uid resets it, and answers that arrive after sign-out or for another account are discarded (also a failed change's "put it back"). Tests: `apps/web/test/storefront-session.test.ts` (11).

## Several devices at once (2026-11-15, user: "phone and laptop at the same time, nothing may be lost")

- **Ruling: per-line operations, not a versioned whole-cart PUT.** The server cart is the source of truth; the browser copy is a cache. API (real sign-in): `POST /v1/me/cart/lines/{sku}/add {qty}` (increment: adds from two devices **sum**, the line stops at 99), `PUT /v1/me/cart/lines/{sku} {qty}` (that line's quantity, last write wins **for that line only**), `DELETE /v1/me/cart/lines/{sku}` (idempotent; never creates a cart); each answers the whole cart with its `version`. Each is one conditional statement under the customer's user-row lock (`INSERT … WHERE cart has room OR line exists ON CONFLICT DO UPDATE …`), so 20 lines and 99 each hold under parallel requests (422 `CART_MAX_LINES` / `CART_LINE_UNAVAILABLE`). `PUT /v1/me/cart` no longer exists. Cost if wrong: two devices setting the same line in the same second keep the later value (a per-line version would change that).
- **Version and the cheap refresh.** Every effective change touches the cart row (a trigger moves `carts.version`; a no-op, a repeat add at 99, a remove of a missing line touch nothing). `GET /v1/me/cart?since=<version>` answers `{ unchanged: true, version }` (one indexed read) or the cart. The wishlist has the same `?since=` with a content fingerprint (sum of a hash of each product id), and add/remove stay idempotent.
- **Browser (`lib/cart-sync.ts`).** It remembers the last server snapshot it saw (`mechdost-cart-sync`: account, version, lines) and sends only the **difference between the cart now and that snapshot**, one line at a time (more of a pack = add of the difference, fewer = set, gone = remove), then adopts the whole cart each answer returns. Edits typed while a refresh runs are sent in the next round (bounded to 3). A page load or refresh with no local edits only reads the server cart and adopts it: a stale copy is never pushed. One function, `refreshCart(locale)` (calls queue), is what everything uses; `refreshStorefront` (cart + wishlist) is what the future live listener calls.
- **Freshness.** While a customer is signed in and the tab is visible: a check on mount and every **60 s**; hidden tabs do not poll; becoming visible or the window gaining focus checks at once (never twice within 5 s); opening the cart or checkout checks; a failure backs off (60 s, 2, 4, at most 5 minutes) and a success returns to 60 s (`lib/storefront-poll.ts`, the bell's pattern). Signed-out shoppers never poll. A poll never overwrites a pending local edit (edits are sent on top of the fresh cart). The same poll re-reads the wishlist; the account list reloads when the shared version moves.
- **After an order.** Placing a cash-on-delivery order, or an online order being paid, removes the ordered packs from the saved cart in the same transaction (`removeOrderedCartLines`; one ping), so the other device shows it on its next refresh and a stale browser copy cannot offer them again. (Checkout still prices the lines the browser sends; the browser sends what its refreshed cache holds.)
- **Live pings (server side built, listener not).** Triggers on `carts` (insert/update) and `wishlist_items` (insert/delete) write one `live_outbox` row on the customer's own `user:<id>` topic: kinds `cart` and `wishlist`, events `cart.changed` / `wishlist.changed`, ids and a version only (no SKU, slug or quantity). The relay already resolves `user` topics from Postgres and publishes to the RTDB inbox. Nothing in the browser listens yet (JS budget: /shop and /cart sit at 179.6 of 180 KB; no Firebase database SDK in this task). **Next step:** one lazy-loaded shared RTDB listener for the bell, shop offers, cart and wishlist calling `refreshStorefront` (and the bell's refetch).
- Tests: `packages/db/test/cart-multidevice.test.ts` (stale-copy scenario, sums, remove vs stale edit, parallel adds at the limit and on one pack, versions, one ping per real change and none for a no-op, order removes lines, wishlist fingerprint), `apps/api/test/storefront.test.ts` (two sessions over HTTP, `since` answers, pings), `apps/web/test/storefront-multidevice.test.ts` (fake server where another device changes it between snapshots; poll stops when hidden and resumes, focus, back-off), `storefront-session.test.ts` (wishlist refresh).
- Not built: a visible "your cart changed on another device" notice (the cart simply updates; no separate state to audit), a per-line version.

## Service bill payments (2026-11-15, workshops tier 3)

`payments` now has `purpose` (`order` | `service_bill`), a nullable `group_id` and `bill_id` (CHECK exactly one target); `refunds` gets `bill_id` (CHECK exactly one of `group_id` / `bill_id`). Same table, same checkout callback, same webhook (`applyRazorpayPayment` dispatches on the stored row), same amount and currency asserts (also against the bill total), same monotonic `paymentMachine`, same event dedupe. One open Razorpay order and one captured payment per bill (partial unique indexes). Details and the double-settlement rule: spec 06 "Built: workshops tier 3".

## Built: coupon follow-ups (2026-11-16; migration `0073_coupon_offers_reports`, renumbered at merge)

Plan `docs/superpowers/plans/2026-11-16-coupon-followups.md`; rulings in `docs/decisions.md` 2026-11-16 "Coupon follow-ups". All four "Not built" items of the section above are now built.

- **Public offers list** (`/offers`, Server Component, `GET /v1/offers?city&locale`, anonymous, 120/min per IP, cached 60 s, tag `offers`): lists coupons the admin marked **public** (`coupons.is_public`, off by default) that are live now (active, started, not ended, uses left, the customer's city or every city, shop-funded only when accepted by an approved shop), newest first, at most 50, text in the page language, end time in IST (Hindi: "भारतीय समय"). No usage numbers; an **automatic** offer shows "applied automatically" and never its code. The only client code is the copy button and an `offers_viewed` ping (JS budget unchanged for home, shop and product). Empty state: "No offers right now" with one action (Shop products); failed load: its own state with "Try again". Footer link under Shop (real data mode only).
- **Automatic offers**: a coupon with `auto_apply` (MechDost-funded only, CHECK) is applied at checkout with no code. Its code is an internal name: typing it is "not valid". Conditions reuse the coupon rules: minimum order, first order only, window, limits, city and an optional **category** (`category_id`, by slug in the form; the minimum, the percent and the per-line shares count only that category's lines and sub-categories; not for free delivery). **Stacking ruling: never.** A typed code and the best automatic offer compete, the larger discount wins, a tie goes to the typed code; a typed code that is invalid is refused even if an automatic offer exists. The preview (`POST /v1/checkout/coupon`, `code` now optional) answers `source: code|automatic` and `beaten` (what the loser would have given) and the screen says so. Re-priced only on the server (`chooseOffer`, shared by preview and placing); the client never sends an automatic offer, a stale total is 409 `PRICE_CHANGED` (also when an automatic offer ran out during payment). Snapshot on the group: `coupon_snapshot.automatic`, `.beaten`, `.categoryId`. Bulk quote orders never get an automatic offer.
- **Release after a whole-order refund**: when every sub-order of the group that was not cancelled or rejected has processed refunds of at least its total, the use goes back (total and per customer) once (`released_at`, the same function as cancellation; event `coupon_released` with `reason: order_refunded`). A partial refund keeps the use. The MechDost-funded payout owed to the shop is not reversed by this (out of scope).
- **Usage reports** (admin, `GET /v1/admin/coupons/{id}/usage`, `coupons:write`, city scope, 404 outside it): orders, released, uses kept (equals `used_count`), discount given (kept uses only, integer paise), unique customers, and IST days newest first with a day cursor. Index `coupon_redemptions_coupon_created_idx`. CSV: export dataset `coupon_usage` (one row per use, short hashed customer reference, no personal data).
- Not built: shop-funded automatic offers (a shop would have to accept terms), reversing the shop payout entry after a refund, scheduled campaigns beyond the offer window. (The home page has the first order offer since 2026-12-25, § First order offer.)

## Free-delivery hint at checkout (2026-11-16, QA pass 3 bug 7)

`POST /v1/checkout/quote` groups carry `freeDeliveryMinPaise` (the threshold the server applied: PIN, else shop, else city; null = never free). The checkout summary shows, for each group that still pays delivery, "Free delivery on orders from {shop} of {amount} or more" (`cart.freeDeliveryGroupHint`, en + hi, helper `freeDeliveryHints`). **Pass 4 (2026-11-16, Q196):** the cart page and the checkout fallback (no quote yet; demo) no longer print the city amount: `cart.freeDeliveryHint` is neutral, "Delivery charges depend on your PIN code and the shop. You will see them at checkout." (en + hi, no number). Tests: `packages/db/test/checkout.test.ts` "each group reports the free-delivery threshold", `apps/web/test/bugfix-qa-pass3b.test.ts`.

## Built: Order again (2026-11-22, audience entry design item 4; no migration)

- **What:** on a past order that is delivered, cancelled or rejected (every part closed), one button adds the same products and quantities to the cart. **Re-priced live**: the cart holds a SKU and a quantity only, so the old price is never read; the checkout quote prices it as for any cart. Lives only on the account orders list rows and the order page (spec 16 budget: the add-to-cart logic is `import()`ed on the press; no import reachable from the layout, home, `/shop` or `/cart`).
- **API:** `POST /v1/me/cart/reorder?locale=` body `{ orderCode }` (the order's public code `MD-{CITY}-{YYYY}-{6 base32}`, no part suffix; strict, so a price field is a 400). Actor-scoped: another customer's or an unknown code is a 404 and adds nothing. Per-customer limit 30 an hour (`cart_reorder`), on top of the per-user API limit. Answer `{ cart, added, already, missing[{ sku, name, reason }] }`; `name` is the product title on the order, localised (hard rule 10).
- **Rules** (`reorderCart` in `packages/db/src/repo/cart.ts`, shared fold with the guest merge): the same SKU on several parts is summed (cap 99); a line already in the cart keeps the **larger** quantity, so a second press changes nothing (idempotent per press, no key needed); the 20-line limit holds (`too_many_lines`); a pack no longer sold (`not_for_sale`, `unknown_sku`) is listed by name, never silently dropped. One audit row (`cart.reorder`) and the server event `order_again { orderId, added, missing }`. **Area availability** (stock/serviceability at the customer's PIN) is not checked here: the cart is area-free by design, so the checkout quote reports it per line as for any cart.
- **Web:** `components/account/order-again.tsx` (button, status region, closable panel), `lib/order-again.ts` (lazy runner: API call + cart sync in real mode, browser-cart fold in demo mode), `lib/order-again-core.ts` (pure demo fold). The result reads "N products added to your cart", "N were already in your cart", "Not added: <name> — no longer sold / your cart is full (20 products)", then a "Go to cart" link and Close.
- **Accessibility (design doc "Accessibility requirements" item 4):** native button, `aria-busy` + `disabled` + visible "Adding…" while one request runs (focus is put back afterwards); the accessible name carries the order code (visually hidden `: MD-…`); result in a polite `role="status"` region and a visible `<ul>` panel; panel has `data-panel-cancel` + the opener `data-disclosure-trigger` (Escape closes, focus returns, `PanelDismiss`); 44 px targets.
- **Tests:** `packages/db/test/cart-reorder.test.ts` (7), `apps/api/test/storefront.test.ts` "order again" (4), `apps/web/test/order-again.test.ts` (10: pure fold, where the button lives, lazy imports, a11y source contract, en + hi strings, strict event); state audit row `ORD-AGAIN` (delivered demo order `MD-RPR-2026-HND004`; sweep only, because the per-push core subset is at its cap of 100).
- **Performance and burst behaviour (QA 2026-11-22, bug 1: 1 to 3.6 s, 5 to 7.7 s in bursts, one 504):** the repo path did one statement per line (about 23 round trips for a 10-line order). Now a constant number: the fold decides in memory (the customer's row lock is held) and writes new and raised lines with **one** `INSERT … ON CONFLICT (cart_id, variant_id) DO UPDATE SET qty = excluded.qty WHERE cart_items.qty < excluded.qty` (SKU lookups were already one batched query). Every lookup is indexed (`order_groups.code` unique, `orders (group_id, sub_no)` unique, `order_items (order_id)`, `product_variants.sku` unique, `cart_items (cart_id, variant_id)` unique). The cart lock is taken only after the order is read, and the transaction sets `lock_timeout = 2s`: a press that cannot get the customer's row lock fails with **409 `CART_BUSY`** (SQLSTATE 55P03, "Your cart is being updated, try again") instead of queueing behind a burst until the 10 s request timeout; the web shows the normal "try again" message and a second press is safe (idempotent). Tests in `cart-reorder.test.ts`: "constant number of round trips" (ten lines cost the same as one), "bounds the wait", "409 CART_BUSY". PGlite is one connection, so the true two-connection race stays a CI / real-Postgres check.
- **Status line (QA bug 5):** the polite status text is composed with `joinSentences` (one stop per sentence, danda in Hindi), so "Nothing was added to your cart." no longer doubles its full stop.

## Copy: MechDost-first, Chhattisgarh (2026-11-22, user)

Customers never see that a shop fulfils the order: checkout, cart and order pages say "MechDost confirms your order" (stage "Confirming availability", "MechDost confirmed your order"); the order page does not show "Fulfilled by {shop}", the product page has no "Sold by" row, the cart free-delivery hint does not name the seller, and shop-funded coupons read as a MechDost offer. The seller's name and GSTIN go on the bill PDF only (Q221). Coverage copy says Chhattisgarh via `{region}` (`site.defaultRegion`); PIN checks keep their facts (4920 = Raipur). Guard: `packages/shared/test/customer-copy.test.ts`. See decisions 2026-11-22.

- **Sizes in the cart and order snapshot (2026-11-24, spec 02 "Sizes as variants"):** a cart line is one size (the server cart is keyed by SKU, the browser cart by `sku ?? slug`); two sizes of one product are two lines, each priced, stocked and reserved on its own (conditional decrement per `variant_id`). `order_items.variant_label` (migration 0084, nullable) and the " · <size>" suffix on `title`/`title_hi` are written at order creation only for products with more than one active size.

## "Your savings" estimate and snapshots (2026-11-26, personalisation phase 4)

- `POST /v1/checkout/quote` returns `savingsEstimate {mrpPaise, deliveryPaise, totalPaise, excludedLines}`: the
  printed-MRP saving of the priced lines plus the delivery charge the free-delivery threshold waives (coupon and Coins
  are chosen later and are not in it); `null` when Admin → Settings → Store "Show “Your savings”" is off.
- The cart summary shows one row "Estimated saving vs the maker's printed MRP" (admin-editable label, en + hi) with
  "Estimate, final after delivery." under it, only when the estimate is above ₹0. Server-computed in real data mode;
  the demo uses the demo catalogue's MRP. No "was ₹X" strike-through, no percentage.
- Placing an order snapshots `order_items.mrp_paise` and `orders.delivery_waived_paise` (spec 14 "Savings ledger").

### Per-order "You save" on every surface (founder 2026-12-12, decision 2026-12-13)

- Founder: "ok so we need to add a per order saving aswell that would show to the customers". The saving was already on
  the cart and the order page; it now also shows on the **checkout summary**, the **order list rows** and the
  **order-placed email**. **No migration**: `order_items.mrp_paise` (0101) already is the per-line MRP snapshot.
- One rule, one place: `savingsBreakdown` (`packages/shared/src/savings.ts`): per line (MRP − price paid) × qty only where an
  MRP exists and is above the price; coupon, Coins and waived delivery are separate components. Cart and checkout use the
  server quote's `savingsEstimate`; the checkout adds the coupon and Coins picked on that screen with
  `checkoutSavingsPaise`. Placed orders read the snapshot (order page: ledger when delivered, `groupSavingsTotals` /
  `orderSavingsForCustomer` before), never today's prices. Old lines without an MRP snapshot count nothing.
- **Checkout summary:** a success-tile line under the total, "You save ₹X on this order" (`savings.checkoutLine`, en + hi), hidden at ₹0
  and when the admin switch "Show Your savings" is off (real mode: no `savingsEstimate` in the quote). Event
  `savings_viewed {surface: 'checkout', state: 'estimate', band}`.
- **Order list rows (`GET /v1/orders`):** each row carries `savingsPaise` (0 when none or switched off); the row shows
  "You save ₹X" (`savings.listLine`) under its status line. Computed for the page in three queries (`groupSavingsTotals`).
- **Receipt email (`order_placed`):** placeholder `{saving}` after the total: "\nYou save: ₹X" / "\nआपकी बचत: ₹X" or empty.
- No new colours, no ticks, no strike-through. The cart label wording stays admin-editable (`savings.cart`); the checkout and list
  lines are locale-file strings.

## Cash-on-delivery eligibility (founder ruling 2026-11-26)

Founder: "cash on delivery would be only available on request if the admin approves it for that user or like only for
ustaad mechanics, not availble to everyone (make it admin configurable)"; addendum: "we wont really give cash on
delivery for one piece for normal users bc cash handling would be an issue". Decision: `docs/decisions.md`
2026-11-26 "Cash on delivery only on request". This supersedes "COD for every verified customer within the cap".

**Rule** (`packages/shared/src/cod-eligibility.ts`, pure; DB `packages/db/src/repo/cod-requests.ts`): per city, with
the global value as fallback (Settings → Payments):

| Setting                             | Default | Meaning                                                                            |
| ----------------------------------- | ------- | ---------------------------------------------------------------------------------- |
| `checkout.cod_everyone`             | off     | every customer, as before 2026-11-26 (turning it on shows a risk warning)          |
| `checkout.cod_approved_customers`   | on      | customers whose request staff approved (for that city)                             |
| `checkout.cod_ustaad_verified`      | on      | verified, active Ustaad members, not restricted, perks not frozen                  |
| `checkout.cod_ustaad_min_level`     | 0       | 0 Naya, 1 Pakka, 2 Bada, 3 Master                                                  |
| `checkout.cod_min_order_paise`      | 0       | eligible customers: smallest cash order (paid at the door, after coupon and Coins) |
| `checkout.cod_min_items`            | 1       | eligible customers: fewest pieces in one order                                     |
| `checkout.cod_request_reapply_days` | 7       | global: wait after a reject or revoke before asking again                          |

Order of checks (quote and placement): customer block → **eligibility** (everyone → signed in → approval here →
Ustaad) → PIN `cod_allowed` → cap (the lower of the city cap and an approval's personal cap, on what is paid at the
door) → minimum order → minimum pieces. Bulk quote orders skip eligibility and the minimums (Q-COD-2).

**API.** `POST /v1/checkout/quote` (still public) returns `cod: { allowed, reason: over_cap|pincode|null, capPaise,
eligibility: { eligible, via: everyone|approved|ustaad|null, reason, canRequest, capPaise }, cartReason, minOrderPaise,
minItems }`; with a bearer token the answer is the person's (checkout sends it, the cart page does not); guests get
`sign_in_required`; `Cache-Control: no-store`. `POST /v1/orders` with `paymentMethod: cod`: 422 `COD_NOT_ELIGIBLE`
(`details.reason`, `canRequest`), 422 `COD_NOT_ALLOWED` (`details.reason`: `customer | pincode | over_cap |
below_min_order | below_min_items`). Reasons: `sign_in_required | disabled | not_approved | request_pending | rejected |
revoked | expired | ustaad_not_member | ustaad_not_verified | ustaad_level_low`.

**Requests.** `GET /v1/me/cod?pincode=` (state + up to 20 requests), `POST /v1/me/cod/requests` `{pincode, reasonCode,
note?}` (strict; phone verified; 5 a day per customer; 409 `COD_ALREADY_AVAILABLE | COD_REQUEST_PENDING |
COD_REQUEST_TOO_SOON`, 422 `COD_REQUESTS_CLOSED | PINCODE_NOT_SERVICEABLE`), `POST /v1/me/cod/requests/{id}/withdraw`
`{version}` (foreign id 404). Reason codes: `no_upi_or_card | prefer_pay_on_receipt | business_cash_account |
regular_buyer | large_order | other`. Staff side: spec 08 "COD requests".

**Data** (migration `0109_cod_eligibility`): `cod_requests` (user, city, PIN, status, reason code, note ≤ 300,
decision by/at, reject reason code, staff note ≤ 500 never shown to the customer, personal cap paise, end date, revoke
by/at/reason code, version) with partial unique indexes "one pending per customer" and "one approval per customer and
city", CHECKs for every code list and for complete decisions; `cod_request_events` append-only. RLS deny-all.

**UI.** Checkout: the cash-on-delivery choice is disabled when it is not the customer's, with one line saying why
(`checkout.codNot_*`) and the one next action: "Request cash on delivery" (opens the lazy request panel), "Sign in",
"Get verified on Ustaad" or "Join MechDost Ustaad"; payment falls back to online. Account → Payments shows online
(always) and cash on delivery (available, why not, the same action) plus the request history with "Withdraw request".
Events: `checkout_cod_unavailable_shown`, `cod_request_opened` (client); `cod_requested`, `cod_request_withdrawn`,
`cod_request_approved`, `cod_request_rejected`, `cod_approval_revoked` (server). Demo: the browser store
`apps/web/src/demo/cod.ts` mirrors the rule; its "everyone" switch starts on (no online payment in the demo, Q-COD-3).

**Tests.** `packages/shared/test/cod-eligibility.test.ts` (rule matrix, machine), `packages/db/test/cod-requests.test.ts`
(defaults, one pending, CAS, history/audit/events/notice, revoke, expiry, withdraw 404, city scope, self-decision,
Ustaad, minimums, city override), `apps/api/test/cod-requests.test.ts` (HTTP, role leaks, strict bodies, rate limit),
`apps/web/test/cod-view.test.ts`, e2e `apps/web/e2e/cod-eligibility.spec.ts`.

**QA batch DC (2026-11-29).** `POST /me/cod/requests` limit (5 a day) counts created requests only (in the repository);
`eligibility.askAgainAt` (ISO) tells a turned-down customer when they may ask again (checkout and Account → Payments show
the date in IST); checkout treats every non-shop signed-in role as a buyer.

## Account › Payments uses the saved address (2026-12-02, audit batch A)

Real sign-in checks cash on delivery for the PIN of the customer's own saved delivery address (`GET /me/addresses`:
default delivery address, else the first). With none saved, the launch city's PIN is used and the line says so; the
request form starts with an empty PIN. Account lists (orders, service requests, quotes) page by cursor with "Show more".

## Built: order-placed receipt that prints, then tears itself (2026-12-04, founder approved receipt A)

The success screen after "Place order" is a paper receipt (reference `docs/design/upgrade-2026-12-04/c-moments-v2/`,
variant A). Where it shows:

- **Order page `/orders/{code}?new=1`** (demo cash on delivery, API cash on delivery): the receipt takes the place of
  the "Thank you! Your order is placed." banner; the timeline and the rest of the page are unchanged.
- **Online payment** (API mode, the inline "Payment received. Your order is placed." panel): the receipt appears under
  the panel once `GET /v1/orders/{code}` answers (`paid-receipt.tsx`, its own chunk); while it loads, if the read
  fails or the switch is off, the panel stays as before.

What it prints: "MechDost", the date, the order code, every item (page language; all parts of a multi-shop order) with
quantity and amount, delivery (Free at 0), MechDost Coins used, the total (placed total, integer paise formatted ₹), how
it is paid (Cash on delivery / Paid online / Online payment), the GST line for a business purchase (same wording as the
order page) and "Keep this receipt. Your order page shows every step." Delivery and Coins rows are printed only when
items + delivery − Coins equal the total; otherwise (a coupon or a cash-on-delivery fee the order answer does not
itemise) only items and the total (`apps/web/src/lib/receipt/model.ts`, tested).

Motion and sound: after the customer's own Place-order or Pay tap (`armReceipt()` runs synchronously in the submit
handler and opens the audio context inside the gesture) the paper feeds out in 7 steps with a motor whirr and a tick per
step (Web Audio, no files), curls slightly, tugs and snaps off along a zigzag edge, drops 6 px and settles as a card;
Save as PDF and Share fade in. A tap on the paper, the Skip button or Escape jumps to the end. A reload, the back
button or a pasted link, reduced motion, Save-Data or a 2 GB phone: the receipt simply appears, silently. The Sound
switch (`aria-pressed`) is remembered on the device (`localStorage md-sound`); default on, off with reduced motion.
Safari mixes the sound with the customer's music (`audioSession.type = 'ambient'`).

Actions: **Save as PDF** prints only the receipt (a copy in `#receipt-print-box`, everything else hidden in print);
**Share** uses `navigator.share` (title + "MechDost order {code} · Total {total} · {payment}", no link), else copies the
text; outcomes are announced in the receipt's status line.

Admin switch: `checkout.receipt_print_animation` (Admin → Settings → Orders, default on, global): off shows the plain
banner/panel as before; the API sends it as `receiptPrint` on `GET /v1/orders/{code}`; the browser demo keeps its copy
in the demo order rules (Admin → Settings in the demo). Files: `components/commerce/receipt-card.tsx` (markup, actions),
`receipt-engine.ts` (motion + sound, loaded with `import()` only), `receipt.module.css`, `lib/receipt/arm.ts`.
Tests: `receipt-model`, `receipt-arm`, `receipt-bundle` (no static import of the engine), `demo-store` (switch),
API `my-orders` (switch on the answer), e2e `order-receipt.spec.ts` (print → settle, reload without reprint, Skip
keeps focus, Sound remembered, Share copy fallback, print shows only the receipt, admin switch off = banner), the Hindi
gate crawls `/hi/orders/{code}?new=1`. State audit row `ORD-RECEIPT`.

**Failed online payment shake (2026-12-04, founder pick 5B):** when Razorpay reports a failed attempt (reason
`failed`), only the payment note under the form shakes once (360 ms, transform only); the note's text and its
`role="alert"` stay as they were, the Pay button does not move. Cancelled windows and the other reasons do not shake.
The service-bill "Pay online" note (spec 06) does the same. Admin switch `motion.wrong_code_shake` (spec 08); reduced
motion: no shake. Design system "Small touches 5B and 6B".

## Address in parts (2026-12-06)

The checkout address is the shared block (spec 01 "Address in parts"): house, street and area, landmark, PIN with
City and State from the PIN. `POST /v1/orders` gets house → `line1` (minimum 1 character now), street → `line2`,
landmark → `landmark` (both were already accepted and are part of the order's request hash and snapshot). A picked
saved address fills every part; the PIN still re-quotes as it changes. The browser demo's order keeps one line
`"house, street, landmark"`.

## Courier delivery to PIN codes outside our cities (2026-12-09, Open Chhattisgarh)

`POST /v1/checkout/quote` and `placeOrder` accept an active `remote` PIN (spec 15 "Open Chhattisgarh"): the offer is the
fulfilment city's best shop ignoring `shop_pincodes`, delivery = `checkout.remote_shipping_paise`, `quote.delivery =
{ mode: 'courier', daysMin, daysMax }`, COD refused (`cod.reason = 'pincode'`) unless `checkout.remote_cod_enabled`.
The order row carries `remote_delivery = true`. Switch: `orders.remote_pincodes_enabled`; off = `PINCODE_NOT_SERVICEABLE`
as before. Tests: `packages/db/test/open-chhattisgarh.test.ts`.

## Sell on order (2026-12-09, founder)

`quoteInternal` prices a line with no buyable shop offer from the admin price (PIN override, else city price, never above
MRP) when `catalogue.sell_on_order_enabled` is on and no shop holds any free stock for it. `QuoteLine.sellOnOrder`,
`QuoteGroup.sellOnOrder` (seller empty, `leadDays` = the promise's upper end). All such lines form one group keyed
`SELL_ON_ORDER_GROUP`; its delivery charge is `partners.default_shipping_paise`; GST intra-state (city state). A real
offer with too little stock for the quantity stays `insufficient_stock`. `placeOrder` inserts that group as an
unassigned sub-order flagged `sell_on_order` and **reserves nothing**; idempotency, totals and coupon/Coins allocation are
unchanged (the group's shop key is the constant). The cart/checkout shows "Some items are ordered for you… up to N days".
Tests: `packages/db/test/sell-on-order-orders.test.ts`.

### Sell on order: cart and rules (2026-12-09 review)

- **Cart:** `availability()` treats a sell-on-order pack (switch on for the city, a city price at or below MRP, no shop
  with free stock) as available up to `CART_MAX_QTY`, status `ok`; switch off = `unavailable`. Tests:
  `packages/db/test/cart-stock-cap.test.ts`.
- **No mechanic price** (and no bulk-quote or other negotiated price) on these lines; the cart note says "Mechanic prices
  do not apply to these items" (`cart.sellOnOrderNote`, en + hi).
- **GST** is split intra-state (CGST + SGST of the city's state) until a shop is chosen; a shop in another state would
  need the split redone at invoice finalisation (not built, Q-SOO-4).
- **Coupon and Coins** are shared out over the lines as for any order; a rejected part refunds that sub-order's own total
  (already net of both), checked by the mixed-cart prepaid test.

### Free delivery never applies to courier orders (2026-12-09, founder)

Founder, 2026-12-09: "No, always charge Rs 40 courier". A courier order (remote PIN) always pays
`checkout.remote_shipping_paise` per shop part: the free-delivery threshold (PIN override, shop, city setting) is not
applied to it, in the quote, in `placeOrder` and in sell-on-order lines; its group shows `freeDeliveryMinPaise: null`. A
Raipur (local) PIN keeps the threshold. Test: `open-chhattisgarh.test.ts` "always charges the courier fee".

## MRP-exempt bulk packs (2026-12-09)

The quote line of an MRP-exempt pack has `mrpPaise: null` and `mrpExempt: true`: no "% off", no MRP in the savings estimate
(the savings maths already skips a line without an MRP). `order_items.mrp_exempt_bulk` snapshots it and the order receipt
prints "Bulk pack · MRP not applicable · Not for retail sale" after the item (hi: "बल्क पैक · एमआरपी लागू नहीं · खुदरा बिक्री के
लिए नहीं"). Cart sellability and the sell-on-order checkout price accept the pack with no MRP. See spec 02.

## No-stock mode (2026-12-10)

With the admin switch `inventory.track_stock` off (the default; decisions 2026-12-10) the cart cap is `CART_MAX_QTY` for any
pack at least one eligible shop lists (no `QTY_CAPPED` for stock), the quote never reports `insufficient_stock` for a listed
pack, and `placeOrder` reserves nothing (no `reservations` rows, `on_hand` / `reserved` untouched). With it on, the stock cap,
`insufficient_stock` and the conditional reserve work exactly as before (`OUT_OF_STOCK` on a lost race). Tests:
`packages/db/test/no-stock-mode.test.ts`, `cart-stock-cap.test.ts`.

## Delivery date and total cost before checkout (2026-12-21, founder; research rules 27, 28, 40)

- **What:** on the product page (under the price, above Compare and Add to cart) and in the cart summary, a secondary control "Check delivery date and cost" -> **Deliver to [PIN] · Change**. The PIN is remembered on the device (`mechdost-delivery-pin`), but **only a PIN we deliver to** is kept, so a mistyped one never breaks the cart; the cart is priced at it (default PIN otherwise). Add to cart stays the one primary action.
- **Answer (all from `POST /v1/checkout/quote`, the same prices and PIN rules an order uses; no new endpoint):** the delivery day in words (`Get it by Wed, 23 Dec`, IST, Latin digits in Hindi; a sell-on-order part or a courier PIN gives the admin's window as `by 23-25 Dec`; a 1-day offer in the admin's one-day PIN list says `Delivery within 24 hours`), the delivery charge for this order or `Free delivery` (the PIN/shop/city free-delivery minimum; a "free over ₹X" hint when a minimum exists), the total with delivery (product page), `Cash on delivery available` when the quote allows it for this person and PIN, and `Pay online with UPI or card`. **Honest only:** no lead time on record, or a bare 1-day lead the admin list does not cover, gives **no date** ("We confirm the delivery day after you order."); a cart is as late as its slowest group; one unknown group gives no date.
- **Not serviceable / part unavailable for the PIN:** a clear message and one next action, **Ask us on WhatsApp** (message prefilled with the part and PIN). A failed call says "We could not check just now" with the form still there.
- **Quote additions (additive):** `istDay` (the server's IST day, the date counts from it, never the device clock), per group `leadDaysMin` (sell-on-order window start), `oneDay` (the group may say "within 24 hours": local PIN in `delivery.one_day_pincodes` and lead 1 day), and `freeDeliveryMinPaise` is now in the route's response schema. Pure maths in `packages/shared/src/delivery-estimate.ts` (`deliveryPromise`, `deliveryFee`, `istDayOf`), words in `apps/web/src/lib/delivery/text.ts`.
- **Code and weight:** `DeliveryCheck` (client, a button until used) loads `delivery-panel.tsx` on first use or when a PIN is remembered, so the page JS grows by the button only (spec 16). The box reserves 8.5 rem so nothing shifts (CLS). Real data mode only (`API_UI_PREVIEW=1` shows the button on demo data for budget runs and screenshots).
- **Not done:** prefill from the signed-in customer's default address (a sign-in read on every product page would add JS/requests; the device PIN covers a returning customer; queue if wanted).
- **Tests:** `packages/shared/test/delivery-estimate.test.ts`, `apps/web/test/delivery-text.test.ts`, `packages/db/test/sell-on-order-orders.test.ts` (quote fields).

## Cart reminders (2026-12-21)

The saved server cart now drives at most two reminders per abandoned cart (bell/push, then email or WhatsApp; quiet hours, stop on order or an emptied cart, the person's own switch in Account → Alerts). Rules and settings: spec 10 "Cart reminders and price / back-in-stock alerts". The `checkout_abandoned` event stays specified only: the sender reads the cart's last change, not a session.

## Sign in before the form (2026-12-23, founder)

Before: a signed-out buyer filled about eight fields and learned only from the last button that ordering needs an account; the typed form was then lost, and the sign-in page opened at a password a new buyer does not have. **Signing in stays required** (founder: no ordering with only a phone number).

- **The step.** In the real build (`NEXT_PUBLIC_AUTH_MODE=firebase`) a signed-out visitor with a cart sees one card instead of the form (`components/commerce/checkout-sign-in-step.tsx`, its own chunk): "Create account" is the one filled button, "Sign in" the second; the order summary stays beside it. Nothing can be typed before signing in. An empty cart shows the empty state as before.
- **Create account** goes to `/login?mode=signup&next=/checkout`, which opens at the phone step of the sign-up (spec 01); from there "Already have an account? Sign in" is one tap. Both ways come back to `/checkout`; the guest cart is merged as at any sign-in.
- **The demo build has no such step** (ruling): its orders are guest orders kept in this browser, and many demo browser tests order that way. The step is tested on the `.next-api` build.
- **The sign-in ends while the form is open** (password changed elsewhere, session revoked: `session-ended.ts`): the same card says "Sign in again to finish your order" and takes the focus. The browser's cart is cleared with the session; the account's own cart comes back with the next sign-in, and the checkout holds its place for up to 4 s instead of flashing "Your cart is empty".
- **What was typed is kept** (`lib/checkout-draft.ts`, `sessionStorage` key `mechdost-checkout-draft`): name, phone, house, street, landmark, PIN, GSTIN, business name; saved on input and when a field is left. **Never** the way to pay, the consent, the coupon or Coins. It fills the form again before the first paint of the fields and wins over the default saved address (which stays in the list). Half a PIN is not restored (the cart could not be priced with it).
- **Whose it is.** The entry carries the browser account's id. It is read back only for that account; every start of a session (`startSession`, demo and real) deletes another person's entry and hands one typed while signed out to the person who signs in; a tab that hears of another account from a second tab deletes it with the page it hides (`account-switch.ts`), and so does the checkout when it opens. Signing out (here, or in another tab: `signOutEverywhere` sets and removes `localStorage` `mechdost-signed-out`, which only a sign-out by hand does) and a placed order delete it. A session that ended elsewhere does not, whichever tab notices first (2026-12-24). After 30 minutes it is never used again and the next look deletes it (the form, the sign-in step, a new session); a tab nobody touches keeps it until it is closed. A tab in which something waits asks to sign in again even when another tab noticed the ended session (that tab emptied the shared cart, so this one would say "Your cart is empty"). So the account-switch privacy work (decision 2026-12-22) still holds: B is never shown what A typed.
- **A refused total is asked for again.** On `PRICE_CHANGED` the checkout now asks for the prices and the automatic offer again (before, the same stale total was sent on every press).
- **Cash after a closed online payment is an order of its own (2026-12-24, bug on main).** The checkout used one request key for both ways to pay, so the cash press got the unpaid online order back and the customer saw "Order placed" for an order that closed itself 30 minutes later. Now: one key per way to pay (going back to online continues the same unpaid order); the server refuses a key that belongs to the other way to pay (422 `IDEMPOTENCY_MISMATCH`: `order_groups.payment_method` is compared, the stored fingerprints stay valid); a cash answer that names an online order is a failure; and the order page says "Order placed" for an online order only once it is paid (`orderPlaced`).
- **The person's own prices everywhere (2026-12-24).** The coupon check and the quote that "Pay online" makes just before paying now price the cart as the order does, for the signed-in person. Before, with the mechanic price on, both used the regular prices and every press ended in `PRICE_CHANGED`.
- **PIN line.** "We deliver across Raipur (PIN codes starting 4920)" was false (Birgaon and Siltara start with 493, other towns go by courier). Now: "Enter your PIN code. We tell you here if we do not deliver there yet." The line under the field comes from the PIN check (`GET /v1/geo/pincode/{pin}`). The error is "We do not deliver to this PIN code yet." The cash-on-delivery wording is unchanged (founder).
- **Events (spec 12):** `checkout_sign_in_shown`, `checkout_sign_in_chosen`, `checkout_draft_restored`.
- **Tests:** `apps/web/test/checkout-draft.test.ts`, `checkout-sign-in-step.test.ts`; browser: `e2e/checkout-sign-in.api.ts` (`playwright.checkout.config.ts`, the real build with a mocked API, 390 and 1440, en and hi, light and dark; blocking in CI, job `web-real-mode`), `checkout-submit.test.ts`; state-audit row `API-CHK-SIGN-IN`.

## One cart, one order (2026-12-24, review of the checkout)

One cart could end as two live orders, one paid online and one cash: the online payment was closed or failed, the buyer chose cash (our own text suggests it), and the UPI money arrived afterwards; or the answer to a cash order got lost and the buyer paid online. Now `placeOrder` looks first (`settleSameCart`, `packages/db/src/repo/unpaid-orders.ts`), under the account's lock, before anything is priced.

| The account's own live order              | Compared with the new order on                          | What happens to the new order                                                                                          |
| ----------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| online, nobody paid (`created`, `failed`) | products and quantities only, **any** way to pay        | the old one is closed by the ordinary expiry, the new one is placed; money that still arrives goes to the refund queue |
| online, authorised (`attempted`)          | products and quantities only, **any** way to pay        | refused, 409 `PAYMENT_BEING_CONFIRMED`                                                                                 |
| online, paid                              | the whole request, the **other** way to pay, 30 minutes | refused, 409 `ORDER_ALREADY_PLACED`                                                                                    |
| cash on delivery                          | the whole request, the **other** way to pay, 30 minutes | refused, 409 `ORDER_ALREADY_PLACED`                                                                                    |

- **An open online order (second part, 2026-12-24):** the same products again are the same intent, whatever changed. Each of these made two live orders before: online again after a reload (the request key is lost with the page), cash after the address, name, phone or note was corrected, and the same with "business purchase" (GSTIN) ticked.
- **Another quantity, or one product more, is another cart.** Probably often a corrected one, but not certainly: the new order is placed and the unpaid one stays until it expires. It holds no money; if it is still paid, both orders live.
- **The whole request** (`request_hash`: products, quantities, address, contact, note, GSTIN) is compared with the old order's Coins and coupon put in: that order holds them. So a second order to another address keeps working right after a cash or paid one.
- **Products** are those of the parts still live. An open order whose whole request is the same counts too, also when a part of it was cancelled.
- **Live** = a part of it is not delivered, cancelled, rejected or returned. After that the same cart is a new order at once.
- **For how long:** an unpaid or authorised order as long as it is open (it ends by expiring, `checkout.online_payment_minutes`); a cash order for 30 minutes after it was placed, a paid one for 30 minutes after the money came (`SAME_CART_MINUTES`). Then the same cart is a new order.
- **Never** a bulk quote order, on either side. A refusal, also a later one (price, stock), undoes the closing. Paid in the very moment of the closing: refused as above.
- **What the customer reads:** "You already have an order for these products … Want more? Change the quantity." or "Your online payment for these products is still being confirmed", with a link to that order (`details.orderCode`). The cart stays.
- **A payment for an order that had closed** says that the money goes back once our team approves the refund, with a link to the order; before it promised "it shows on your order soon". The client reads this from the callback (`needs_refund`) or, when the webhook was faster, from the order's status (`expired`).
- **Only while stock is tracked** (`inventory.track_stock`, off on the live site): the price on the screen does not know that the buyer's own unpaid order will give its pieces back. After a reload the product can read "sold out", or a nearer shop's price applies once the pieces are free and the press answers `PRICE_CHANGED` again and again, until that order expires. To solve before tracking is switched on: price the cart of a signed-in person with their own unpaid holds counted as free.
- **Not covered:** the same way to pay twice when the first order is not open any more: cash twice after a reload (its answer got lost), and online again after a payment that arrived but whose confirmation the browser never got. Both make two live orders, as before.
- **Tests:** `packages/db/test/one-cart-one-order.test.ts`, `apps/api/test/payments.test.ts` ("one cart, one live order"), `apps/web/test/checkout-submit.test.ts`, `pay-online.test.ts`, browser `e2e/checkout-sign-in.api.ts`.

## First order offer (2026-12-23, founder; migration `0181_first_order_offer`, data only)

Founder: "we can build the 100 off the first order but keep it off for now and keep it admin configurable".

- **It is one ordinary automatic coupon** (§ Built: coupons, § coupon follow-ups), so price path, allocation, snapshot, invoice, refunds, payouts, release and the usage report are the existing ones. Nothing new was built for money. Migration 0181 seeds the row `FIRSTORDER`: flat ₹100, minimum ₹2,000, first order only, automatic, public, MechDost-funded, city Raipur, **paused**.
- **Admin → Coupons → FIRSTORDER** is the control: Resume / Pause turns it on and off; Edit changes the amount, the minimum, the city, the dates and the texts. The seeded name and conditions contain no number, so they stay true when the amounts change.
- **Exact rule for "first order"** (`had_order` in `packages/db/src/repo/coupons.ts`): the account has **no earlier order with a part in any status other than `cancelled`, `rejected` or `returned`** (`returned` = the parcel came back undelivered). So: a cancelled or rejected order does not count; an order below the minimum counts (it used up "first"); an order delivered and later refunded counts; a bulk quote order counts but never gets the offer itself; workshop and roadside jobs do not count. **The account's own unpaid online order does not count** while nobody has paid it (`created` or `failed`; next point). One whose payment is on its way (`attempted`: authorised) or done counts.
- **After a closed or failed online payment (2026-12-24, Q-FIRST-2).** The buyer reloads, changes the address or switches to cash: the offer is shown again, and placing the new order closes the unpaid one first, in the same transaction, by the ordinary expiry (`repo/unpaid-orders.ts`: sub-orders cancelled with `payment_not_completed`, stock, Coins and the coupon's use given back, group and payment `expired`). Only when the new order really gets a first order offer; never a bulk quote order; never another person's. If the old order is paid in that very moment, the new one is refused with `PRICE_CHANGED`. Money that still arrives for the closed order takes the existing way: audit `payment.captured_needs_refund` and a refund request (`payment_after_close`). Other limited coupons, and Coins, stay with the unpaid order until it expires, unless the same cart is ordered with cash (§ One cart, one order). When stock is tracked and the unpaid order holds the last pieces, it is closed before the stock is read, in a savepoint that is undone if the new order gets no such offer.
- **Two orders at the same moment:** placing holds one lock per account (`pg_advisory_xact_lock` on `place:<user>`, its first statement; it replaces the lock per request key, so it costs nothing extra). Two orders sent together run one after the other, so two different first order coupons can never both be used. Behind it stands the count itself: the conditional upsert on `coupon_user_usage` lets one through; the other is refused whole with 409 `PRICE_CHANGED`, and the checkout shows the new total. Never two discounts, never an order at a total the customer did not see.
- **Not combinable:** one offer per order, the larger wins (existing ruling). Coins come after it.
- **Mechanic prices:** a mechanic-price line is discounted only down to what the shop is paid, so a verified mechanic can get less than the full amount. The offer's conditions say so.
- **Where it is advertised:** the home page (since 2026-12-25, next section), the orange card on `/raipur` (spec 19), the cart and the offers page. All read `GET /v1/offers` (kept 60 s, tag `catalogue`): **off, or the API unreachable, or the demo build = no promise anywhere**. Every coupon change and every order makes the API clear that tag, and it expires at once, so a paused, edited or used-up offer is gone at the next visit. A coupon with an end date: the page prints it, and a copy made before the end does not show the offer after it (next section). The first visit after a pause can still get an old copy if the API's call to the website failed. `/raipur` shows only a running offer that fits its sentence (`lib/first-order-offer.ts`: automatic, first order, a rupee amount, every product). The page's description and social preview never mention it: search engines and chats keep that text after the offer ends.
- **At the checkout** it comes off by itself for a signed-in buyer who qualifies ("Launch offer −₹100", its last day under it), like every automatic offer. If it ends or stops applying while the page is open, the press is refused with `PRICE_CHANGED`, nothing is placed, and the screen says the offer by name is over (`coupons.auto_ended`) or does not apply any more (`auto_gone`) beside the new total.
- **Tests:** `packages/db/test/first-order-offer.test.ts` (seeded row, run twice, off, on, every status, several parts, race, own unpaid online order in every payment state, late money, two different offers, admin edit), `ustaad-ladder.test.ts` (with the mechanic price), `apps/web/test/first-order-offer.test.ts`, browser `e2e/first-order-offer.api.ts` (on and off again on `/raipur`) and `checkout-sign-in.api.ts` (the line and the total).

## The launch offer on the site (2026-12-25, founder; no migration)

Founder: "we can also start the 100rs off on first order offer, we can brand it as launch offer, it will expire on 5 january and u need to advertise it on the home page too". It is the coupon of the section above; staff rename it, give it its last day and switch it on (`docs/runbooks/launch-offer.md`). **No name, amount, minimum or date stands in the code or in the texts of the site.**

- **Home page, right below the hero** (`components/home/first-order-offer.tsx`, a Server Component in the `offer` section of the home layout; an admin moves or hides it, spec 08): the coupon's name, "₹X off your first order", the minimum, "Till 5 January" (day and month in India time; the hour only when the coupon ends before 11:59 pm; "Ends today" on the last day; the year when it is more than 300 days away), its conditions behind "Offer conditions", one button to the shop. The look is the founder's pick from the WhatsApp designs (the Ustaad with the tag, `ustaad-tag.tsx`): the drawing is `aria-hidden`, the heading beside it says the sentence once; an amount of any length is drawn small enough for the tag, and a name of up to 13 letters stands in the corner over it, a longer one in a row of its own. Only the coupon `firstOrderOffer()` accepts: automatic, first order, a rupee amount, every product.
- **When it ends** (`ends_at`, exclusive), four things, each enough for its case:
  1. The API lists it no more, and a page built after the end does not have it.
  2. **The worker tells the website at that moment** (`apps/api/src/offer-edges.ts`: one small read a minute, a timer to the exact moment, tag `catalogue`), so the next visit gets a page without it. The same when an offer starts.
  3. **A copy made before the end checks itself:** a line of script in front of the block marks `<html data-offer-over>` before the block is drawn (`OfferEndGuard`; home and `/raipur`), and the watcher does it for a page reached from inside the site and for one left open. **Left open with the block in view, nothing jumps:** it keeps its place, turns grey and says "This offer has ended" (`[data-over]`); below the screen it goes, and the next page has none. So no stale page promises the money at the button: a stored copy hides the block before it is drawn, an open one takes the promise back.
  4. The checkout asks the database's clock: at 23:59:59 it comes off, at 00:00:00 it does not.
- **When staff pause it or end it earlier**, the API tells the website at once (tag `catalogue`). Should that call fail, a page whose offers list is older than two minutes asks `GET /v1/offers` itself, once, and takes the block back the same way (`askStillRuns`); a fresh page asks nothing. The checkout refuses the old total with `PRICE_CHANGED` and says "… does not apply to this order any more".
- **What the minimum counts** is said where the conditions are (home block, offers page, checkout): the price of the products, without the delivery charge.
- **Who does not see it:** an account that ordered before and a shop account (it cannot buy). Decided before anything is drawn from marks on `<html>` (`md-ordered`, `md-partner`; globals.css `.first-offer`), so the page stays static for everybody. The mark is set when an order is placed on this browser and by `GET /v1/me/first-order` (`{ open }`, the same SQL rule as the checkout, `hadOrderSql`), asked once per tab by a signed-in browser while the offer runs. It is cleared at every sign-in and sign-out. Not known yet, or no answer: the offer is shown, and the checkout decides. On the first visit where the answer is "no", the block goes at once if it is still below the screen, else with the next page (nothing jumps).
- **The cart** (`components/commerce/cart-offer-card.tsx`): see "The launch offer on the shop and in the cart" below. Measured on the products without delivery, like the coupon's own minimum. Not for shop accounts, nor for mechanics: the cart shows regular prices, theirs can be lower, so the missing sum could be wrong.
- **After the order:** the order page and the receipt have a line with the offer's name and what it took off (`offer {title, discountPaise}` in `GET /v1/orders/{code}`), by the name it had when the order was placed, in both languages (`coupon_snapshot.title`, `titleHi`). Before, the items and the total did not add up and nothing said why. The PDF bill and receipt keep one line "Discount" (offer and Coins together); emails and WhatsApp messages name no discount (Meta would call an order update marketing).
- **An order placed before the end and paid after it keeps its discount:** the payment is compared with the order's stored total, not with the offer.
- **Money and abuse, checked 2026-12-25, no hole found:** once per account by the conditional upsert on `coupon_user_usage` under the account's advisory lock; one offer per order, then Coins on what is left (up to `coins.max_redeem_bp`); the discount is shared over parts and lines to the paisa, a rejected part refunds what was paid for it, and the use goes back only when no part is left.
- **Two orders at once, what is proven and what is not:** the test database (PGlite) has one connection, and the repo has no harness with two, so no test runs two placings really side by side. Proven instead, at the level of the statements: placing takes the advisory lock of the account as its first statement (read back from `pg_locks`), and the conditional upsert on `coupon_user_usage` refuses a second use with no check in front of it (`packages/db/test/first-order-offer.test.ts`).
- **Known limits, left as they are (2026-12-25):** the end on a stored page is read from the visitor's own clock, so a device with a wrong clock may show or hide the block wrongly (the checkout does not care); orders placed on `/hi` between 16:15 on 25 December and this release keep the offer's name in Hindi only.
- **Tests:** `packages/db/test/launch-offer.test.ts` (the last second and the first after it, for list, checkout and count; a checkout left open over midnight, over a pause, an earlier end and a higher minimum; a cart that falls below the minimum; paid after the end; two parts and their refunds; Coins; what the screens ask), `apps/api/test/offer-edges.test.ts`, `coupon-offers.test.ts`, `apps/web/test/first-order-offer.test.ts`, browser `e2e/first-order-offer.api.ts` (on and off, last day, a copy made before the end, an open page with the block below and in view, a paused offer on an old copy, who does not see it, the cart, every size with layout shift, contrast and cut text measured), `checkout-sign-in.api.ts`.

## The launch offer on the shop and in the cart (2026-12-25, founder; no migration)

Founder: "Can u make the offer properly branded on the shop or the cart page too, u can research on how popular and successful ecommerce websites do it". Research: `docs/research/offer-merchandising.md`. The look is the one he picked (the Ustaad with the tag, campaign colours); every name, sum and date is the coupon's (`GET /v1/offers`).

- **Shop, category and search pages:** a band **with the page's title** (`components/offers/offer-spots.tsx`, a Server Component): beside it from 1024 px, where it pushes nothing down, under it on anything narrower as one slim row (70 px, always three lines: the picture is smaller at 360 px and leaves under 340). Beside means that the title block breaks its lines where it would without the offer (globals.css `.offer-beside`): from 1280 px there is room for both, from 1024 the slim row stands beside the title and the paragraph goes under the two. Never right above the products: people read a picture there as the list's heading (Baymard). One link, to `/offers` with the conditions. Not sticky.
- **Product page:** one line near the price, "Launch offer · ₹100 off your first order, on products worth ₹2,000 or more". Text, not on a product nobody can order now. The page asks `GET /v1/me/first-order` like the other places: somebody who ordered before may open a product first.
- **Cart:** a card above the products (not on top of the order summary: on a low screen that one scrolls inside, and the checkout button would leave it) with the sum still missing, a bar and the same in words ("₹1,650 of ₹2,000 in products"). From the minimum on the offer is a line of the summary with its name, and card and summary say the same (next point). The card has one height in both states, so the summary does not move. An empty cart says it in one line; its one action stays "Shop products".
- **Whose total it is (founder, 2026-12-26):**

  | Who                                                                                              | Card at the minimum                                           | Line in the summary    | Total        |
  | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- | ---------------------- | ------------ |
  | Not signed in, or not known yet (loading, no answer)                                             | "₹100 off at checkout on your first order", "No code needed." | "₹100 off at checkout" | the full one |
  | Signed in, and the API said the next order is the first (`GET /v1/me/first-order`, once per tab) | "₹100 off your first order", "It is already in your total."   | "−₹100"                | lower by it  |
  | Ordered before, a shop account, a mechanic (the cart shows regular prices, theirs can be lower)  | no card                                                       | no line                | the full one |

  The full total is the rule and the lower one the exception: only the mark `<html data-first-order>` draws it, and every other mark speaks against it (globals.css `.offer-known`, `.offer-unknown`). Both sums and both sentences stand in one place, as large as the larger one, so nothing moves when the answer comes. The checkout asks the API again and has the last word.

- **While the prices load** the page keeps the height of a cart (`min-h-[75dvh]`): with one line there the footer came up into the view and left it again (layout shift 0.1 at 1280, there before the offer).
- **When it ends or is paused** the band goes like the home block. In an open cart the card, the line and the total change together and keep their places (`html[data-offer-ended]`).
- **Off-switches** (Admin → Settings → Catalogue, on by default): `catalogue.offer_on_shop_pages` (band and product line) and `catalogue.offer_in_cart` (card, line and empty cart). They travel with `GET /v1/offers` (`spots {shop, cart}`), so no page asks more than before; a save tells the website at once (tag `catalogue`). The offer itself goes on at the checkout.
- **Checkout:** the line of an automatic offer has the same yellow chip with its name.
- **The strip at the top of every page (founder 2026-12-26, version A of three: "I like the A"):** while the offer runs, one navy line: the coupon's name on the yellow chip, "₹100 off first order of ₹2,000+", an arrow; the whole line leads to the shop (click `strip_offer`). 40 px on phones, 36 px from 760 px. It comes from the coupon, so it goes by itself at the end, when staff pause the coupon, for an account that ordered before and for a shop account; the usual words then stand in the same box (`.strip-usual`), so the header does not move. No text has to be published or taken down for it.
- **Events:** `first_order_offer_viewed {surface: shop | product | cart, state}`; clicks `shop_offer_band`, `cart_empty_shop`.
- **Tests:** `apps/web/test/first-order-offer.test.ts`, `offer-spots.test.ts`, `apps/api/test/site-motion.test.ts` (the switches), browser `e2e/offer-shop-cart.api.ts` (phone and desktop).
