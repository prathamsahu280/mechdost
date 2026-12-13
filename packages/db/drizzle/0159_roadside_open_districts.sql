-- Roadside: districts and single PINs switched on while the state is open (founder 2026-12-10, "Pick districts in admin";
-- spec 22). Additive; the existing Raipur row gets Raipur, Durg, Dhamtari and the extra PINs (Rajim, Fingeshwar, Sikosa, Dondi, Khamaria, Mahasamund) by default.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "rsa_city_settings" ADD COLUMN "open_districts" text[] DEFAULT '{Raipur,Durg,Dhamtari}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "rsa_city_settings" ADD COLUMN "extra_pincodes" text[] DEFAULT '{493885,493881,493992,491222,491230,491338,493445}'::text[] NOT NULL;