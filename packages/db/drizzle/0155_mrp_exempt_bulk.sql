-- MRP-exempt bulk packs (founder 2026-12-09). Legal Metrology (Packaged Commodities) Rules 2011, rule 26: packs over
-- 25 kg / 25 L and industrial or institutional packs need no MRP. Default false keeps every old row as it was.
ALTER TABLE "product_variants" ADD COLUMN "mrp_exempt_bulk" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "product_variants" ADD COLUMN "mrp_exempt_reason" text;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_mrp_exempt_bulk" CHECK (not "product_variants"."mrp_exempt_bulk" or coalesce("product_variants"."net_unit" in ('ml','g') and "product_variants"."net_qty" >= 25000, false));--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_mrp_exempt_reason" CHECK ("product_variants"."mrp_exempt_bulk" = ("product_variants"."mrp_exempt_reason" is not null) and ("product_variants"."mrp_exempt_reason" is null or "product_variants"."mrp_exempt_reason" = 'BULK_INSTITUTIONAL'));--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "mrp_exempt_bulk" boolean DEFAULT false NOT NULL;
