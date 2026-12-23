-- One review request per delivered order or paid workshop booking, and honest counts (growth item 10, founder 2026-12-21; spec 10
-- "Review request", spec 02 "Honest counts"). Additive: one new table (no backfill on purpose: only deliveries after the code is live
-- are ever asked), two widened CHECK lists (a new kind and a new preference category; existing rows stay valid) and one partial index.
-- Apply by hand BEFORE the code ships. Without it a delivery and a review still go through (savepoints), but nobody is asked and the
-- switch in Account -> Alerts cannot be saved. One DO block, so it lands whole or not at all however it is run, never with the new
-- table open before its RLS; safe to run twice (not after a later migration that widens the same two lists: it would narrow them).
-- Locks, all held to the end of the block: ACCESS EXCLUSIVE on `engagement_sends` and `notification_preferences` while their rows are
-- checked (nobody reads or writes them meanwhile); SHARE on `orders` while the index is built and SHARE ROW EXCLUSIVE on `order_groups`,
-- `service_requests`, `users` and `cities` for the foreign keys (reads go on, writes wait). These tables are small, so that is well
-- under a second. It gives up after 5 s if a lock is not free; then run it again.
DO $$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  CREATE TABLE IF NOT EXISTS "review_requests" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"kind" text NOT NULL,
  	"order_group_id" uuid,
  	"service_request_id" uuid,
  	"user_id" uuid NOT NULL,
  	"city_id" uuid NOT NULL,
  	"status" text DEFAULT 'waiting' NOT NULL,
  	"completed_at" timestamp with time zone NOT NULL,
  	"due_at" timestamp with time zone NOT NULL,
  	"bell_sent_at" timestamp with time zone,
  	"email_sent_at" timestamp with time zone,
  	"opened_at" timestamp with time zone,
  	"opened_from" text,
  	"closed_at" timestamp with time zone,
  	"close_reason" text,
  	"version" integer DEFAULT 1 NOT NULL,
  	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  	CONSTRAINT "review_requests_kind_valid" CHECK ("review_requests"."kind" in ('order','service')),
  	CONSTRAINT "review_requests_one_purchase" CHECK (("review_requests"."kind" = 'order' and "review_requests"."order_group_id" is not null and "review_requests"."service_request_id" is null) or ("review_requests"."kind" = 'service' and "review_requests"."service_request_id" is not null and "review_requests"."order_group_id" is null)),
  	CONSTRAINT "review_requests_status_valid" CHECK ("review_requests"."status" in ('waiting','asked','reminded','closed')),
  	CONSTRAINT "review_requests_closed_explained" CHECK (("review_requests"."status" = 'closed') = ("review_requests"."closed_at" is not null and "review_requests"."close_reason" is not null)),
  	CONSTRAINT "review_requests_close_reason_valid" CHECK ("review_requests"."close_reason" is null or "review_requests"."close_reason" in ('reviewed','opened','dismissed','opted_out','refund','faulty_item','order_changed','test_account','account_inactive','no_channel','switched_off','expired')),
  	CONSTRAINT "review_requests_opened_from" CHECK (("review_requests"."opened_at" is null) = ("review_requests"."opened_from" is null) and ("review_requests"."opened_from" is null or "review_requests"."opened_from" in ('bell','email'))),
  	CONSTRAINT "review_requests_order_group_id_order_groups_id_fk" FOREIGN KEY ("order_group_id") REFERENCES "public"."order_groups"("id") ON DELETE restrict ON UPDATE no action,
  	CONSTRAINT "review_requests_service_request_id_service_requests_id_fk" FOREIGN KEY ("service_request_id") REFERENCES "public"."service_requests"("id") ON DELETE restrict ON UPDATE no action,
  	CONSTRAINT "review_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action,
  	CONSTRAINT "review_requests_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action
  );
  CREATE UNIQUE INDEX IF NOT EXISTS "review_requests_order_uq" ON "review_requests" USING btree ("order_group_id") WHERE "review_requests"."order_group_id" is not null;
  CREATE UNIQUE INDEX IF NOT EXISTS "review_requests_service_uq" ON "review_requests" USING btree ("service_request_id") WHERE "review_requests"."service_request_id" is not null;
  CREATE INDEX IF NOT EXISTS "review_requests_due_idx" ON "review_requests" USING btree ("due_at","id") WHERE "review_requests"."status" in ('waiting','asked');
  CREATE INDEX IF NOT EXISTS "review_requests_user_idx" ON "review_requests" USING btree ("user_id");
  CREATE INDEX IF NOT EXISTS "review_requests_city_idx" ON "review_requests" USING btree ("city_id");
  CREATE INDEX IF NOT EXISTS "orders_city_delivered_idx" ON "orders" USING btree ("city_id","delivered_at") WHERE "orders"."status" = 'delivered';
  ALTER TABLE public.engagement_sends
    DROP CONSTRAINT IF EXISTS engagement_sends_kind_valid,
    ADD CONSTRAINT engagement_sends_kind_valid
      CHECK (kind in ('cart_reminder','price_drop','back_in_stock','review_request'));
  ALTER TABLE public.notification_preferences
    DROP CONSTRAINT IF EXISTS notif_pref_category_valid,
    ADD CONSTRAINT notif_pref_category_valid
      CHECK (category in ('transactional','promotional','reminders','price_alerts','cart_reminders','review_requests'));
  ALTER TABLE public.review_requests ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.review_requests FROM anon, authenticated;
  CREATE OR REPLACE TRIGGER review_requests_bump_version BEFORE UPDATE ON public.review_requests
    FOR EACH ROW EXECUTE FUNCTION public.bump_version();
  CREATE OR REPLACE TRIGGER review_requests_touch_updated_at BEFORE UPDATE ON public.review_requests
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
END
$$;
