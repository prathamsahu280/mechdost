ALTER TABLE "pincodes" ADD COLUMN "served_mode" text DEFAULT 'local' NOT NULL;--> statement-breakpoint
ALTER TABLE "pincodes" ADD COLUMN "fulfilment_city_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "remote_delivery" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "pincodes" ADD CONSTRAINT "pincodes_fulfilment_city_id_cities_id_fk" FOREIGN KEY ("fulfilment_city_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pincodes_fulfilment_city_idx" ON "pincodes" USING btree ("fulfilment_city_id");--> statement-breakpoint
CREATE INDEX "orders_remote_queue_idx" ON "orders" USING btree ("placed_at") WHERE "orders"."remote_delivery";--> statement-breakpoint
ALTER TABLE "pincodes" ADD CONSTRAINT "pincodes_served_mode_valid" CHECK ("pincodes"."served_mode" in ('local','remote'));--> statement-breakpoint
ALTER TABLE "pincodes" ADD CONSTRAINT "pincodes_remote_shape" CHECK ("pincodes"."served_mode" = 'local' or ("pincodes"."city_id" is null and "pincodes"."fulfilment_city_id" is not null));