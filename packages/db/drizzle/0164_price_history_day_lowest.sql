-- Price history keeps the day's LOWEST price (founder 2026-12-15, review): today's row may be lowered, never raised,
-- and a past day is frozen. Replaces the no-update trigger of 0101. Nothing else about the table changes.
CREATE OR REPLACE FUNCTION public.variant_price_daily_lower_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.day >= (now() AT TIME ZONE 'Asia/Kolkata')::date
     AND NEW.day = OLD.day AND NEW.variant_id = OLD.variant_id AND NEW.city_id = OLD.city_id
     AND NEW.mrp_paise IS NOT DISTINCT FROM OLD.mrp_paise AND NEW.offers = OLD.offers
     AND NEW.created_at = OLD.created_at
     AND OLD.min_price_paise IS NOT NULL AND NEW.min_price_paise IS NOT NULL
     AND NEW.min_price_paise < OLD.min_price_paise
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'variant_price_daily: only lowering today''s price is allowed (%)', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS variant_price_daily_no_update ON public.variant_price_daily;--> statement-breakpoint
CREATE TRIGGER variant_price_daily_lower_only BEFORE UPDATE ON public.variant_price_daily
  FOR EACH ROW EXECUTE FUNCTION public.variant_price_daily_lower_only();
