-- Sell on order (founder 2026-12-09): sub-orders and lines sold from the admin price with no shop offer. Small tables of flags;
-- no index (the admin list filters inside a city already narrowed by status). Default false keeps every old row as it was.
ALTER TABLE "order_items" ADD COLUMN "sell_on_order" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "sell_on_order" boolean DEFAULT false NOT NULL;