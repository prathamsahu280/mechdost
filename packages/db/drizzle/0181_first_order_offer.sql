-- The first order offer (founder 2026-12-23: "we can build the 100 off the first order but keep it off for now and keep it admin
-- configurable"; spec 03 "First order offer"). DATA ONLY: one row in `coupons`, no schema change, no lock beyond that insert. It is an
-- ordinary automatic coupon (same rules, counters, snapshot and release as every other one) and it is PAUSED: nothing is given and
-- nothing is advertised until an admin presses Resume in Admin -> Coupons, where the amount, the minimum order and the city are edited.
-- Number: 0181, after 0180 (`feat/settings-that-work`); it was 0179 until then, before it ever shipped.
-- Apply by hand before or after the code: the code only reads the public offers list, so without this row there is simply no offer.
-- Safe to run twice: the id and the code are fixed, a second run (also after an admin renamed, edited or switched it on) changes nothing.
-- City: Raipur. A brand-new database has no cities yet when migrations run; the row is then for every city, still paused.
INSERT INTO "coupons" (
  "id", "code", "title", "title_hi", "terms", "terms_hi", "kind", "value", "min_subtotal_paise", "starts_at", "usage_limit_per_user",
  "first_order_only", "city_id", "funder", "is_public", "auto_apply", "active", "paused_reason"
) VALUES (
  '01790000-0000-7000-8000-000000000001',
  'FIRSTORDER',
  'First order offer',
  'पहले ऑर्डर का ऑफ़र',
  'A first order means no earlier order on the same account. A cancelled order does not count. With mechanic prices the saving can be lower. It does not add up with another offer.',
  'पहला ऑर्डर यानी इसी अकाउंट से इससे पहले कोई ऑर्डर नहीं हुआ। रद्द हुआ ऑर्डर नहीं गिना जाता। मैकेनिक दाम पर बचत कम हो सकती है। यह किसी दूसरे ऑफ़र के साथ नहीं जुड़ता।',
  'flat', 10000, 200000, now(), 1,
  true, (SELECT "id" FROM "cities" WHERE "code" = 'RPR'), 'mechdost', true, true, false,
  'Off until you switch it on (founder, 2026-12-23)'
) ON CONFLICT DO NOTHING;
