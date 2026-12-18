---
name: catalogue-import
description: Use when importing a brand or product list into the MechDost catalogue, applying a founder price sheet, or bulk-listing products for a shop — "import SKF/Motul/Exide...", "add these products", "price sheet", "db:import", "bulk list". Covers dry run first, confidential dealer prices, photos, Hindi names, GST defaults.
---

# Catalogue and price imports (MechDost)

Read first: `docs/runbooks/price-sheet-import.md`, the brand's `docs/catalogue/<brand>-import-status.md`, `docs/specs` catalogue spec, and the memory notes `motul-import-2026-12-17.md` and `skf-import-2026-12-17.md` for the latest worked examples.

## Commands (CLAUDE.md "Commands")

- Brand importers: `pnpm db:import:exide|amaron|tatagreen|ceat|mrf|apollo|hp|bpcl|servo --dir <folder>`. Options: `--plan-only` or `--dry-run`, `--skip-photos`, `--skip-photos-for <names|@list.txt>`, `--concurrency N`. Motul and SKF importers live on their own branches until merged (check `packages/db/package.json` for `import:motul` / `import:skf` before assuming).
- Founder price sheet: `pnpm db:prices:import --file <sheet.csv> [--file ...] --staff-phone +91... [--city RPR] [--apply --yes]`. CSV UTF-8, one per sheet, keyed on `SKU` and `New website price (₹)`.
- Shop listing: `pnpm db:shop:bulk-list` (script `packages/db/scripts/shop-bulk-list.ts`; read its header for flags).
- Photo backfill: `pnpm db:photos:backfill-800` (dry run default).

## Procedure

1. **Plan only / dry run first.** Run with `--plan-only` or `--dry-run`, then show the founder the summary (products, packs, categories, skipped rows and why, photo counts, price changes old to new). Apply (`--apply --yes`, or the importer's live mode) only after his OK. Write the status file `docs/catalogue/<brand>-import-status.md/.csv` for every import.
2. **Never import dealer, RBP or cost prices.** They are confidential: not in the DB, the status CSV, logs, commits or chat. Source files that hold them (for example `motul_price_list_dealer.csv`) are read only for what the importer needs. Customer price = MRP less the founder's stated discount, or his filled sheet price. If no discount is given, ask; do not guess.
3. **Photos.** Generic, wrong-product or unlicensed photos mean the product stays draft (never published). Use the placeholder and list it in the status file. Manufacturer photos need permission; check the brand's rules before reuse.
4. **Hindi names are required** for products, categories and any new content (hard rule 10); the `e2e/hindi-coverage.spec.ts` gate must still pass. Latin script only for brand, model, units, codes.
5. **HSN and GST defaults (18 % unless the source says otherwise):** engine and gear oils 2710, greases 3403, brake fluid 3819, coolant 3820, cleaners 3402, polishes 3405, additives 3811. Batteries and tyres keep the values their existing importers set. Money is integer paise, rates in basis points.
6. **Add-only and idempotent.** Seeds and importers insert what is missing; `--update` only refreshes rows no admin edited. Re-running must write nothing new. Never delete or overwrite admin edits.
7. **Audit.** Price rules are written as a staff account holding `prices:write` (`--staff-phone`, never printed) so `audit_log` shows `price.set`. Imports run in one transaction.
8. **Hidden categories** stay hidden (for example `bearings`; list kits under `spare-parts`). Check `docs/catalogue` notes for where each product type goes.
9. **Verify live:** counts in the DB equal the plan, sample product pages return 200 in English and `/hi`, prices on the site equal the sheet (spot-check 5 at random), search finds the new brand, and ask `bot-live-test` probes for two new products.
10. **Update docs in the same change:** the import status file, `docs/progress.md`, `docs/catalogue` index, and a learning line in the `mechdost-advisor` learnings.

## Rules of thumb

- Match by SKU or part number, never by name alone.
- A price below the dealer cost is the founder's call: report it, do not change it.
- Delivery assumptions, fitment text and "free delivery" thresholds are his decisions; queue questions in `docs/questions-for-user.md` with a safe default.
- Run heavy photo work on a machine with spare memory, not the office PC.
