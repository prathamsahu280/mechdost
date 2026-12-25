# Starting and ending the launch offer

The launch offer is the coupon `FIRSTORDER` (spec 03 "First order offer" and "The launch offer on the site"). Who: staff with `coupons:write` (marketing, super admin). No developer and no release is needed for any step below. Changes show on the website at the next page view.

**It runs since 25 December 2026, 16:15 IST**, switched on by the lead: "Launch offer", ₹100 from ₹2,000, Raipur, until 5 January 2027, 11:59 pm.

**Once, after the release with the home block** (the old form had stored the end as 23:59:00, one minute early):

1. Admin → Catalogue & offers → Coupons, row `FIRSTORDER`, **Edit**.
2. Change nothing. **Last day** must read `05-01-2027` and **Ends at** `23:59` (11:59 pm).
3. **Save coupon.** The row says "Live until 5 Jan 2027, 11:59 pm (IST)", the same as before the save.
4. Proof: `https://api.mechdost.com/v1/offers?city=RPR&locale=en` now has `"endsAt":"2027-01-05T18:29:59.999Z"` (before: `18:29:00.000Z`).

Without the screen: `updateCoupon` (`packages/db/src/repo/coupons-admin.ts`) with the row's `config_version` as `expectedVersion` and every field as it stands, `endsAtIst: '2027-01-05T23:59'`. Never an UPDATE by hand: it would leave no audit entry.

## Start it (another time)

1. **Admin → Catalogue & offers → Coupons.** On the row `FIRSTORDER` press **Edit**.
2. **Name (English)** `Launch offer`, **Name (Hindi)** `लॉन्च ऑफ़र`.
3. Check **Amount off** 100, **Minimum products** 2000, **City** Raipur, and that these three are ticked: "Show on the public offers page", "Apply automatically (no code)", "First order only".
4. **Last day** `05-01-2027`. Leave **Ends at** on 11:59 pm: that is the whole of 5 January. The line under the fields says "Set to end 5 Jan 2027, 11:59 pm (IST)".
5. **Save coupon**, then **Resume** on the row. The row now says **Live** and "Live until 5 Jan 2027, 11:59 pm (IST)".
6. Look at mechdost.com signed out: the block with the Ustaad and the yellow price tag stands right below the top picture, in English and on `/hi`. Put something in the cart: the line under the total says what is missing to the minimum.

Staff who have ordered with their own account, and shop accounts, do not see it. Look in a private window.

## Change or end it

- **Another amount, minimum, name or last day:** Edit, Save. Orders already placed keep what they were given.
- **A WhatsApp campaign does not follow the coupon.** Its words and picture are fixed (₹100, ₹2,000, 5 January). Before you pause the offer or change one of these, end its campaigns: Admin → Notifications → Campaigns → **End for good** (`whatsapp-campaigns.md`).
- **It ends by itself** after the last day: the row says "Ended 5 Jan 2027, 11:59 pm (IST)", the tag, the line in the cart and the card on `/raipur` are gone, the checkout takes nothing off. An order placed before and paid after keeps its discount.
- **The strip at the very top does not end by itself.** Its text ("Launch offer: ₹100 off …, till 5 Jan") stands in Admin → Site content → Announcement, in English and in Hindi. On 6 January, or when you pause the offer, empty both fields and publish; the built-in text comes back.
- **End it earlier:** Pause, with a reason.
- **Hide only the block on the home page**, or move it: Admin → Home layout, section "First order offer (only while its coupon runs)". The offer itself goes on at the checkout.
- **A limit:** "Total uses" under Edit. Empty means every new account until the last day.

## What it cost

Admin → Coupons → **Usage** on the row: orders, uses given back, discount given, customers, day by day.

## If something looks wrong

- **The tag is not there.** The row must say Live, public, automatic, first order only, an amount in rupees, no category; the home section must not be hidden; you may be signed in with an account that ordered before.
- **The tag is there but nothing comes off at the checkout.** The account ordered before (a cancelled order does not count), the products are below the minimum, or a typed code saves more. Only one offer applies to an order.
- **It is still there after the last day.** The website keeps pages for a minute and the worker clears them at the end (log line `offer_edge_website_refreshed`); a page also checks the end itself, by the clock of the phone or computer that shows it.
