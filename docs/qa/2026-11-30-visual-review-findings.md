# Visual review by eye — 2026-11-30

Founder: "check those screenshots and see". The UI state audits and both visual-review captures were green on
770a5763, so this pass looks for what geometry rules cannot catch: odd hierarchy, mixed icon styles, states that
read wrong, unfinished-looking areas.

**Sources:**

- Demo visual review run 46310980941 (afe7412f), all 5 shards: 488 shots. They cover the guest storefront, the
  signed-in customer account, the shop and workshop portals and admin, at 390 and 1440, light and dark, en and hi.
- Api visual review run 46366661450 (770a5763), shard 8 only: 563 Mechanic Network and admin Ustaad scenes. The other
  api shards (about 1 GB) were not downloaded on this connection; the signed-in My Garage scenes are in them and were
  reviewed live on 2026-11-29 and 2026-11-30 (docs/qa/2026-11-29-my-garage-simulation.md, …-r2.md).

Contact sheets (12–25 shots each) were viewed first; single shots were cropped and opened where something looked off.

## How to read these screenshots

The captures are full-page. Fixed and sticky layers (bottom dock, "Ask MechDost" button, sticky headers) are stamped at
the scroll position where the capture ended, so they appear painted over mid-page content. Examples: the product price
under the dock at 390 px, and a second MechDost header inside the quote card. These are **capture artefacts, not
bugs**; on a phone the dock sits at the bottom of the screen. They are not listed below.

## Findings, ranked

| #   | Sev    | Page                                              | Width / theme / lang | Shot (artifact path)                                                        | What is wrong                                                                                                                                                                                                                                                                    | Fix                                                                                                                                                                                                                   |
| --- | ------ | ------------------------------------------------- | -------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Medium | Account overview, "Your savings"                  | all                  | `visual-review-2/customer/account__1440-dark-hi.png`                        | With one delivered order whose items had no printed MRP, the card shows a celebration layout: two large green "₹0" tiles ("You saved ₹0 this year"). It reads like a bug.                                                                                                        | **Fixed:** with delivered orders but nothing counted, one plain line ("No saving against a printed MRP yet this year."), the order count and the "no printed MRP" note. No green tiles.                               |
| 2   | Low    | Shop portal, new-order card                       | 390 + 1440, all      | `visual-review-3/shop/partner_shop__390-*.png`                              | The ✅ on "Accept order" and the ⏱️ on "24 h left to accept" sit glued to the text ("✅Accept order"): the trailing space of the emoji span collapses inside an inline-flex button or pill. The emoji also clash with the lucide line icons used everywhere else in the portals. | **Fixed** in both the demo and the real portal: lucide `Check` and `Timer` icons with a gap.                                                                                                                          |
| 3   | Low    | Product page                                      | all                  | `visual-review-1/guest/shop_castrol-activ-4t-20w40-900ml__1440-dark-en.png` | The trust lines above (in stock, delivery, fitment check) use lucide icons; the "No returns or exchanges" line used a 🚫 emoji, so the set looked mixed.                                                                                                                         | **Fixed:** lucide `Ban` icon in the error colour, aligned like the lines above.                                                                                                                                       |
| 4   | Low    | Account overview stat tiles                       | 1440                 | `visual-review-2/customer/account__1440-*`                                  | Three stat tiles (orders, service requests, bulk quotes) sit in a 4-column grid, leaving an empty slot on the right.                                                                                                                                                             | **Fixed** (founder 2026-11-30): the tiles share the row at every width (columns = number of tiles).                                                                                                                   |
| 5   | Low    | Admin on phones                                   | 390, all             | `visual-review-5/admin/*__390-*`                                            | Every admin page ends with the customer footer: the green "Have a question? Talk to MechDost / WhatsApp" card and the shop link columns. Staff don't need a customer support card.                                                                                               | **Fixed** (founder 2026-11-30): below 760 px, /admin and /partner end with a slim footer (privacy, privacy choices, copyright, language, theme). The partner portals showed the same shop footer, so they got it too. |
| 6   | Low    | Admin page header on phones                       | 390                  | same                                                                        | Four rows before any content: announcement bar, header, "Operations console" title, "Signed in as … / Sign out". The section strip only appears below the fold on short phones.                                                                                                  | **Fixed** (founder 2026-11-30): below 760 px the announcement bar is hidden on staff pages and the title sits in the sign-out row: two rows before the console.                                                       |
| 7   | Info   | Home, category tiles and trust strip              | all                  | `visual-review-1/guest/home__1440-dark-hi.png`                              | Category tiles, vehicle-kind tiles and the second trust row use emoji; the first trust row and all chrome use lucide icons. This follows the 2026-11-01 / 2026-11-23 decisions (emoji allowed in tiles, not in chrome), but the home page shows both styles side by side.        | **Fixed** (founder 2026-11-30): category tiles, vehicle tiles, trust strip and order route use lucide line icons; an admin-saved emoji still wins per category.                                                       |
| 8   | Info   | Recently viewed, compare and product placeholders | all                  | `visual-review-1/guest/cart__1440-dark-hi.png`                              | In the demo build the product art has text baked into the image ("Castrol", "CAS-ACT4T-0900"). At the 64 px recently-viewed thumbnail the two labels sit on top of each other.                                                                                                   | Demo data only: real products use photos, so nothing changed.                                                                                                                                                         |
| 9   | Info   | `/notifications`                                  | demo                 | `visual-review-2/customer/notifications__*`                                 | Shows "Page not found" in the demo build.                                                                                                                                                                                                                                        | By design: the centre exists only in real sign-in builds (page comment). The demo capture list could drop it.                                                                                                         |

No English on the /hi pages reviewed, apart from the allowlisted brands, codes and user-written text. No broken
images, no dark-mode contrast problems beyond the above, and no horizontal scroll.

## Pages that look best (reference)

- Product page at 1440, dark: clear price block, trust lines, spec table and reviews.
- Cart at 1440: two columns, a calm summary and an honest saving note.
- Workshop profile (Telibandha Car Clinic) at 390: navy hero card and a readable service menu with prices.
- Service request page (SR-…HND104): the numbered status timeline with per-line estimate approval.
- Mechanic Network Discover and Saved at 390: tidy cards, chips and empty states.

## Second pass: api shards (2026-11-30 afternoon)

Downloads run at about 6 MB a minute here, so shards were taken one at a time and deleted after review.

- **api-1** (customer account sections, login, notifications, admin, guest pages, service and workshop scenes):
  - The workshop portal on phones showed the shop footer with the WhatsApp help card, the same as admin. **Fixed** by
    the staff chrome change (`/partner` below 760 px).
  - Account overview at 390 and 1440 showed the three tiles with an empty slot. **Fixed** (tiles fill the row).
  - Low, not changed: the workshop name card on the partner home sets a very long shop name (stress case) at hero size,
    five lines on a phone. Real names are shorter; revisit if partners register long names.
  - Error states ("We couldn't load this", "Could not load notifications") are the capture's unmocked calls; their
    layout reads fine.
- **api-7** (Mechanic Network feed, create, profile, story viewer, sheets): same scenes as the first pass; nothing new
  beyond capture artefacts (sticky header and tab bar painted mid-page in full-page shots).
- **Not reviewed:** api-2 to api-6 (about 630 MB). They include the signed-in api My Garage scenes. Owed on a faster
  connection, or after the next visual-review run, with the 2026-11-30 garage batch live.

## Third pass: api run 46430377583 on b81e3fe7 (live redesign, 2026-11-30 night)

Shards reviewed: api-2 (account devices, deletion, notify-me, privacy, security; service pay, bill and reschedule;
admin Mechanic Network console, support tools, recommendations, demand, service routing; workshop "My workshop"),
api-3 (shop portal, tiers, offers, staff, slips, stock step; order refund lines; admin refund queue; workshop calendar
and master-detail), api-4 (admin on phones: garage, shops, coins, queue, errors, analytics, usage; workshop
performance; partner status), api-5 (product gallery and viewer, quote thread, wishlist; admin policies, company,
coupons, settings, reviews, quotes, content, photos, layout), api-7 (the redesigned Mechanic Network: feed, profile,
Me and medals, post sheets, create, story viewer, attest, partner status, tag pages). Not reviewed: api-1, api-6,
api-8 (time).

| #   | Severity | Where                                | Width / theme / lang | What                                                                                                                                                                         | Status                                                                                                                 |
| --- | -------- | ------------------------------------ | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1   | High     | Mechanic Network Home, quick actions | 390 and 1440, all    | `API-USTAAD-FEED … feed_kinds_counts_shown`: the Ask tile with a count ("1") is taller than the other four tiles (the founder's live report).                                | Handed to the Home/Feed helper (fix in progress on `redesign-gaps`).                                                   |
| 2   | Medium   | Feed and profile post cards          | all                  | Posts say "3 comments" / "3 कमेंट" while the sheet and post page say "Replies" / "जवाब".                                                                                       | Handed to the Home/Feed helper (post card copy).                                                                       |
| 3   | Low      | Account, "Where you're signed in"    | 390                  | A wrapped meta line started with the separator ("· Active 2 days ago").                                                                                                      | **Fixed** on `vr-fix` (3b88134a): non-breaking space before the dot, guard test.                                       |
| 4   | Low      | Screenshot set                       | —                    | The demo visual review never captured `/garage`, so My Garage (signed in) was never in any screenshot set; the api model has no My Garage rows either (demo `ACC-MYGARAGE`). | **Fixed** on `vr-fix` (37233ff3): `/garage` added to the customer pages. Review it on the next demo visual-review run. |
| 5   | Low      | Shop portal header card              | 390                  | A very long shop name (stress case) runs six lines at hero size.                                                                                                             | Not changed (stress data; real names are short). Same as the second pass.                                              |
| 6   | Info     | Me, medal case                       | all                  | Every medal shows the same rule text.                                                                                                                                        | Fixture only (`ustaad-social-fixtures.ts` gives every badge one rule); real badges carry their own.                    |
| 7   | Info     | Profile and post author plates       | all                  | The profile card says Naya Ustaad while the same member's posts show Pakka Ustaad.                                                                                           | Fixture mismatch, not product.                                                                                         |
| 8   | Info     | Floating "Ask MechDost", tab bar     | all                  | Painted over content mid-page.                                                                                                                                               | Full-page capture artefact (fixed elements), as before.                                                                |

Looked right: the admin pages on phones (slim staff footer, compact header), the service bill and request timeline,
the redesigned Me page (ID card, level ladder, medal case), the profile ID card with one action row on phones and two
columns on desktop, the network Home on desktop (left nav, waiting-question rail), Hindi throughout (English only in
user-written posts and brand names).
