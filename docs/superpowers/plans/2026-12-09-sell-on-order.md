# Sell on order Implementation Plan

> For agentic workers: implement task by task (TDD, one commit per task). Skills run: mechdost-advisor, brainstorming,
> writing-plans, domain-modeling, supabase-postgres-best-practices, drizzle-postgis-supabase, test-driven-development,
> hono, next-intl-hindi, accessibility-lead, website-testing, verification-before-completion. `grill-me` is not installed
> in this environment; its questions were answered in "Decisions taken" below.

**Goal:** a pack with an admin city price and no buyable shop offer is orderable ("sell on order"); admin routes the
order to a shop through the normal flow; if no shop can supply it admin rejects with a customer message and automatic
full refund.

**Architecture:** no new tables. The offer lateral in the catalogue gets a second, lazily evaluated branch (admin price
when no real shop offer). `quoteInternal` prices such lines from the admin price into one extra unassigned sub-order
(`suggested_shop_id` null, `orders.sell_on_order = true`, lines flagged). Routing ranks shops by brand/category
instead of stock; accept needs the shop's own price and commits nothing (no reservation exists).

**Spec:** founder decision 2026-12-09 (see `docs/decisions.md` "Sell on order"); specs 02, 03, 04, 08, 12.

## Global constraints

- Hard rule 3: state machine untouched; conditional UPDATEs with `version`; one active assignment; integer paise;
  snapshots on orders; gapless invoice numbers at finalisation unchanged.
- Hard rule 10: every new string in `en.json` and `hi.json`; Hindi coverage gate.
- Hard rule 8: switch and days are admin settings (`catalogue.sell_on_order_enabled` default true,
  `catalogue.sell_on_order_days_min` 2, `catalogue.sell_on_order_days_max` 4; city value else global).
- Hard rule 9/16: events `sell_on_order_routed`, `sell_on_order_rejected_no_shop`; `offer_kind` on product view and
  add to cart (`shop` | `on_order`).
- A real shop offer always wins; the switch off restores today's behaviour exactly.

## Decisions taken (defaults, queued as Q-SOO-1..7 in docs/questions-for-user.md)

1. Sell-on-order is derived (admin price + no buyable shop offer), not a stored flag on `admin_prices`; the Prices list
   and the offer can never go stale. (The import report says "saved as sell-on-order".)
2. Shop price above the customer price at accept: refused (`SHOP_PRICE_ABOVE_CUSTOMER`); admin reroutes or rejects.
3. All sell-on-order lines of a checkout form ONE sub-order (one shop supplies all); no splitting.
4. Delivery charge: `partners.default_shipping_paise` of the city; city free-delivery threshold applies.
5. GST place of supply: the city's state (shops of a city are in its state) until a shop is chosen.
6. No mechanic price, no stock reservation on these lines; a real offer with too little stock for the quantity stays
   `insufficient_stock` (not downgraded to sell-on-order).
7. COD allowed as for any order.

## Tasks

1. Migration 0152: `orders.sell_on_order`, `order_items.sell_on_order` (boolean not null default false); settings
   registry keys; analytics event types. Test: registry defaults.
2. Admin price: `setAdminPrice` allows NO_SHOP when the switch is on (import and admin screen share it); tests in
   `price-sheet-import.test.ts` + `admin-prices.test.ts` (saved, MRP rules still reject, shop floor still applies).
3. Catalogue: `offerLateral` second branch + `kind`; `CatalogueOffer.kind/leadDaysMin/leadDaysMax`; tests (listing,
   product page, shop offer wins, switch off, PIN override, no MRP).
4. Checkout: `quoteInternal` sell-on-order lines; `placeOrder` creates the unassigned sub-order, no reservation; tests
   (mixed cart, idempotency, totals/GST, flags, coupon group).
5. Routing: rank by brand/category, `routeOrder` for sell-on-order (no reservations), accept with shop prices, reject
   path + refund, events; tests (route accept deliver, no shop reject refund, two admins race, role leak).
6. API + web: DTOs, shop accept price form, admin order tag + filter, Admin Prices list, catalogue display, Hindi.
7. Docs, learnings, progress, questions.

## Review focus

- Two admins route the same order: one wins (version CAS).
- Shop price unset or above customer price at accept.
- Cart with a stocked line and a sell-on-order line of different packs.
- Customer response never contains `shop_unit_paise`.
- Switch turned off while an order is in flight: existing orders continue.
