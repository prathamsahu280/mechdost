-- Visit order of the price / back-in-stock alert sweep (review follow-up 2026-12-21): the sweep reads open requests least
-- recently visited first, by (updated_at, id). Additive index only; apply by hand before the deploy (the code works without it, slower).
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "price_alert_subs_active_visit_idx" ON "price_alert_subscriptions" ("updated_at", "id") WHERE "status" = 'active';
