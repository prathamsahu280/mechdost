# Price sheet import (`pnpm db:prices:import`)

Founder 2026-12-06: the lead hands the founder an Excel sheet of every live product (one sheet per category). The
founder fills **New website price (₹)**; this command sets those prices as the admin **city price** of each pack,
exactly as the admin price screen would (decision 2026-12-06 "Price sheet import").

## Columns

| Column                                                                         | Used for                                                              |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `SKU`                                                                          | The key (`product_variants.sku`). Never edit it.                      |
| `New website price (₹)`                                                        | The new customer price in rupees. Leave blank to keep the price.      |
| Brand, Product, Model/Size, Category, Pack, MRP (₹), Current website price (₹) | Reading aid only; MRP is checked against the database, not the sheet. |

The header row is found by the two names above in the first 20 rows of each sheet (case, spaces and punctuation
ignored, so `NEW WEBSITE PRICE (?)` after a lossy save still matches). A file without both headers is not read: it is
listed, counted in the summary and the exit code is 1 (no readable file = stop before the database). Prices accepted: `770`, `770.00`, `770.5`, `₹770`, `Rs. 770`, `1,376`; at most two decimals, never
rounded; zero, negative and text are rejected.

## Steps

1. In Excel, for each category sheet: **File → Save as → "CSV UTF-8 (Comma delimited)"** (one CSV per sheet; the file
   name becomes the sheet name in the report). `.xlsx` is refused on purpose: no xlsx reader passes the dependency
   policy today (decision 2026-12-06).
2. Dry run (default, writes nothing; the whole check runs in a transaction that is rolled back):

   ```
   pnpm db:prices:import --file "C:/path/Batteries.csv" --file "C:/path/Tyres.csv" --staff-phone +91XXXXXXXXXX [--city RPR]
   ```

   `--staff-phone` is a staff account holding `prices:write` for that city (super_admin, catalogue_manager); every
   change is audited as that account (`audit_log` action `price.set`). The phone is never printed.

3. Read the report: **WOULD SET** (old → new), **REJECTED** grouped by reason, and the summary
   `set / already at that price / blank / rejected`. Exit code is 1 whenever anything was rejected.
4. Apply: the same command plus `--apply --yes`. All valid rows are committed in **one** transaction; rejected rows
   are left unchanged and listed again. Fix them in the sheet and re-run: rows already at their price are reported
   as "already at that price" and write nothing (idempotent).

## Rejection reasons

| Code               | Meaning / fix                                                                                                     |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `BAD_PRICE`        | Not a rupee amount above zero with at most two decimals.                                                          |
| `NO_SKU`           | A price on a row without a SKU.                                                                                   |
| `DUPLICATE_SKU`    | The SKU appears more than once with different prices (same price twice is fine).                                  |
| `UNKNOWN_SKU`      | No pack has this SKU (was it edited?).                                                                            |
| `MRP_MISSING`      | The pack has no MRP; set it in the admin catalogue first.                                                         |
| `MRP_EXCEEDED`     | Above MRP (never allowed, Legal Metrology).                                                                       |
| `BELOW_SHOP_PRICE` | Below what every shop delivering there is paid; MechDost would lose money (raise it or ask the shop).             |
| `NO_SHOP`          | Only with the sell-on-order switch off: no shop delivers this pack with stock (saved as sell on order otherwise). |
| `STALE_PRICE`      | Someone changed the price while the import ran; re-run.                                                           |

## Safety

- Same rules and code path as the admin screen (`setAdminPrice` in `packages/db/src/repo/admin-prices.ts`):
  compare-and-set on `admin_prices.version`, integer paise, audited.
- Only the city price (`pincode` null) is set; PIN overrides are untouched and still win where they exist.
- Run it from a machine with the production `DATABASE_URL` in the root `.env` only after the dry run looks right.
- Code: `packages/db/src/price-sheet.ts` (reader), `packages/db/src/repo/price-sheet-import.ts` (staff check and
  import), `packages/db/scripts/import-prices.ts` (CLI). Tests: `packages/db/test/price-sheet-parse.test.ts`,
  `packages/db/test/price-sheet-import.test.ts`.

## Sell on order (founder 2026-12-09)

A row whose pack no shop stocks used to be refused as `NO_SHOP`. With `catalogue.sell_on_order_enabled` on (the default)
it is now **saved** as the admin city price and the pack becomes orderable ("sell on order": admin finds a shop after the
order). The dry-run/apply report marks such rows `[sell on order: no shop stocks it yet]` and the summary counts them
("N as sell on order"). Still refused: `MRP_MISSING`, `BAD_PRICE`, `MRP_EXCEEDED`, `BELOW_SHOP_PRICE` (when a shop exists), unknown or
duplicate SKUs. Switch the setting off and `NO_SHOP` refuses again. The saved rows are listed under Admin → Catalogue → Sell on
order. Deploy order: migration 0153 first, then API + worker + web, then re-run the sheet (dry run first). After the import the
priced products (shop or sell on order) list first in the shop, each group in the daily mix; turning the switch off later
only stops new sales on order, open orders keep flowing.

## MRP-exempt bulk packs (2026-12-09)

A pack flagged MRP-exempt (25 L / 25 kg or more, Admin, Catalogue, Sizes, or `pnpm db:mrp-exempt:mark`, runbook
`mrp-exempt-bulk.md`) is priced by this import with no MRP: the row needs a price above zero and nothing else. Mark the packs
first; an unmarked pack without an MRP is still refused (`MRP_MISSING`). Every pack that has an MRP still must not exceed it.

## Stock tracking switch (2026-12-10)

The price import never touches stock. Shops are not asked for stock while `inventory.track_stock` is off (default); see
decisions 2026-12-10 and `shop-bulk-list.md`.
