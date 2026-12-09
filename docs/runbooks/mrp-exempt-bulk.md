# MRP-exempt bulk packs (founder 2026-12-09)

Why: Legal Metrology (Packaged Commodities) Rules 2011, rule 26, exempts packs over 25 kg / 25 L and industrial or
institutional packs from the MRP; they should say "Not for Retail Sale". A pack flagged `mrp_exempt_bulk` can be listed,
priced and sold with no MRP; the site shows "Bulk pack · MRP not applicable · Not for retail sale" and never "% off". Decision
2026-12-09 (a legal-metrology adviser should confirm). Every other pack still needs an MRP and a price at or below it.

## In Admin (one pack)

Catalogue, open the product, Sizes tab: a pack whose net quantity is 25 L / 25 kg or more has "Mark as MRP-exempt bulk pack"
(needs `products:publish`). "Remove the MRP exemption" undoes it (the pack drops out of sale until it has an MRP). Set the
net quantity first (`ml` or `g`); an exempt pack's net quantity cannot be cleared or made smaller.

## The one-off tool (many packs)

```
pnpm db:mrp-exempt:mark --file <skus.txt> [--file ...] [--sku <SKU> ...] --staff-phone +91XXXXXXXXXX
pnpm db:mrp-exempt:mark ... --apply --yes
```

- A file is one SKU per line, or the "Lubricants row 126 GULF-... Rs 85,660.00" lines of the MRP report (the first token
  written like a SKU, with a dash, is taken). Lines starting `#` are skipped.
- Dry run by default (everything in one transaction that is rolled back). `--apply --yes` commits in one transaction.
- Add-only and audited (`variant.mrp_exempt_set`, reason `BULK_INSTITUTIONAL`) through the admin edit path; a pack under 25 L /
  25 kg, or an unknown SKU, is listed as REJECTED and left alone. Re-running is a no-op (`already`). The staff account needs
  `products:publish`. Exit code 1 when any pack was rejected. Needs `DATABASE_URL`; run it on the lead's machine only.

## Order of the production steps

1. Deploy and run migration 0155 (`pnpm db:migrate`).
2. Mark the packs: dry run, read the summary, then `--apply --yes`.
3. `pnpm db:shop:bulk-list --shop-gstin 22EAZPS6538G1ZZ --file ... --staff-phone ...` (dry run, then `--apply --yes`).
4. `pnpm db:prices:import --file ... --staff-phone ...` (dry run, then `--apply --yes`).
   Steps 3 and 4 refuse an unmarked pack with `MRP_MISSING` (nothing is forced).
