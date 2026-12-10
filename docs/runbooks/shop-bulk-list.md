# Bulk-list a shop from the price sheet (2026-12-09)

Founder, 2026-12-09: "for that shop u can edit the products they sell and like enable all the products whos price was
in [the price sheet], they sell all this". Shop price = the sheet's website price; stock: "we wont maintain stocks as of
yet, we can just enable infinite selling" (practical infinity = **9999 on hand**, reserved untouched; stock rules stay
intact, see decision 2026-12-09 "Not tracking stock yet").

## Command

```
pnpm db:shop:bulk-list --shop-gstin 22EAZPS6538G1ZZ --file <sheet.csv> [--file …] --staff-phone +91… [--on-hand 9999] [--go-live]
pnpm db:shop:bulk-list … --apply --yes
```

- `--shop-gstin` or `--shop-id <uuid>` (exactly one). `--staff-phone`: an active staff account with `partners:write`
  covering the shop's city (never printed).
- CSVs are the same files `pnpm db:prices:import` reads (key `SKU`, price `New website price (₹)`; blank price rows are
  skipped; Excel must be saved as "CSV UTF-8").
- **Dry run by default**: one transaction, rolled back. `--apply --yes` commits the same in one transaction.
- Per row, through `saveShopOffer` as staff (the admin inventory edit's own path): creates the offer at the sheet price,
  `on_hand` = `--on-hand` (default 9999), active; an existing offer is updated only where it differs (price, stock, off →
  on); a row already equal is `unchanged`, so re-running changes nothing. Rejected, with a reason code and the row listed:
  `UNKNOWN_SKU`, `PRICE_ABOVE_MRP`, `PRODUCT_NOT_LIVE`, `MRP_MISSING`, bad or duplicate prices from the sheet reader.
  Audit rows `inventory.listed` / `inventory.updated` (before/after) and event `inventory_updated` per row.
- **Shop status is not touched** unless `--go-live` is given (then the normal one-time pending → approved check runs after
  the rows; the dry run shows the resulting status). Exit code 1 when any row was rejected.
- The customer price is separate: run `pnpm db:prices:import` afterwards (admin city price, must stay at or above the
  lowest shop price, so list the shop first).

## How a shop goes from pending to approved

Approving the application only creates the shop as `pending` (`approveApplication` -> `createShop`). There is no
"approve shop" button: `maybeGoLive` (`packages/db/src/repo/price-requests.ts`) flips it, once, to `approved` as soon as
all hold, and it runs after: a shop offer is created, a price request is approved, the delivery area is saved, the seller
accepts the agreement.

1. `partners.agreement_required` is off (default off) **or** the shop accepted the current agreement version;
2. at least one offer that is active and not admin-blocked;
3. at least one active delivery PIN on a PIN MechDost serves.

Bank or payout details, GST status and location are **not** conditions. After a bulk list with `--go-live` (or any later
admin edit that triggers it) a shop with PINs and the agreement setting off goes live. Check the setting in Admin ->
Settings -> Partners (and `agreement_versions` if on) before relying on it.

## The application's ticked products

The seller's tick-list is stored (`partner_application_products`) for the admin and routing categories only. By design
nothing turns it into offers: "prices are asked after approval" (spec 07), and every shop price is a price request or a
staff-set price. So 0 offers after approval is expected, not a bug.

## MRP-exempt bulk packs (2026-12-09)

An MRP-exempt bulk pack (see `mrp-exempt-bulk.md`) is listed by this tool with no MRP, at the sheet price (above zero). Run
`pnpm db:mrp-exempt:mark` before this tool; an unmarked pack without an MRP is still refused (`MRP_MISSING`).

## Stock tracking switch (2026-12-10)

`--on-hand` matters only while the admin switch `inventory.track_stock` is on. Off (the default) it is ignored: new listings
get 9999 by themselves and existing counts are left alone. Admin > Settings > Orders > "Track stock per shop" turns tracking on.
