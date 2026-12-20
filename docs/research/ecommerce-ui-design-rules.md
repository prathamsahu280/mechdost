# E-commerce visual UI rulebook — MechDost (research 2026-12-21)

Asked by the founder: "do the same study for the ui too" (after `ecommerce-ux-rules.md`). This is the **visual** layer: layout, hierarchy, type, colour, icons, imagery, cards, price, buttons, forms, motion, states, trust, navigation, admin density. It adds to `design-system.md` and `ecommerce-ux-rules.md` and does not repeat them. Rules are written to fit the existing theme (navy `#101f34`, accent `#ea5728`, Manrope + DM Sans, Noto Sans Devanagari, soft 3D category tiles + lucide utility icons, no ticks for selected state, calm UI, one primary action). **No new colours, fonts or radii are proposed.**

## Summary

1. Visual quality in shops is mostly hierarchy and consistency, not decoration: one biggest thing per screen, ≤ 3 sizes, grouped by space (NN/g).
2. The buy box (price, fit, delivery, one button) must win the first mobile screen of a product page; trust facts sit beside it, not below the fold.
3. For Hindi, bigger size and looser leading than Latin; we already set `lang(hi)` line-height 1.65 and h 1.3 — keep every new component inside that.
4. Our biggest visual risks are not the theme but **consistency drift** (icon families mixed), **mobile first-screen clutter** (privacy card ≈ 30 % of a 390 px screen, shop hero + filter form before products) and **missing priority hints on LCP images**.
5. Evidence quality: NN/g, web.dev, Baymard free pages were fetched 2026-12-21 (strong). Baymard's automotive 2026 page is a paywalled summary: it confirms only that product lists/pages fall short on comparison cues and that pricing visibility is a strength. Material/Apple/WCAG numbers and Indian-app patterns are from standards and public knowledge, not re-fetched (W3C and Material pages blocked/empty in the fetch tool) — marked **[std]** / **[obs]** (observation of public apps, directional).

Sources fetched: https://www.nngroup.com/articles/visual-hierarchy-ux-definition/ · https://www.nngroup.com/articles/dark-mode/ · https://web.dev/articles/optimize-lcp · https://baymard.com/blog/automotive-parts-ux-benchmark-2026

---

## 1. Layout & grid

1. **Use one spacing scale (4/8 px steps) and one gutter per breakpoint; space between groups > space within groups.** Why: proximity does the grouping so borders can stay rare (NN/g visual hierarchy). Source: https://www.nngroup.com/articles/visual-hierarchy-ux-definition/. **MechDost check:** grep for arbitrary `p-[..px]`/`gap-[..]` values in new components; main uses 5 % gutters (design-system).
2. **Mobile product grids: 2 columns max at 390 px, 3 only for icon/category tiles; list view for items with long titles.** Why: part names are long (e.g. "Amaron Pro 55B24LS"); truncating to 1 line hides the fitment words. [obs: Flipkart, Boodmo]. **Check:** `/shop` cards at 320 and 390 px — name shows ≥ 2 lines, no clipped model number.
3. **Reserve space for everything that loads late (images, price, badges): CLS < 0.05.** Source: https://web.dev/articles/optimize-lcp (render delay) + project budget. **Check:** every `<img>` has width/height (all 4–25 per page do — verified in live HTML).
4. **Fixed layers are budgeted: header + one bottom layer (tab dock) + at most one floating tray.** The privacy card, tab dock, SOS and assistant button together can cover half a 390 px screen. [obs: first-visit screenshot `icons-shop-390-light.png`]. **Check:** first-visit 390 px screenshot: visible content area ≥ 50 %.
5. **Cap line length 45–75 characters for reading text; Hindi 35–60.** [std, Bringhurst/WCAG 1.4.8 advisory]. **Check:** policy and product-description blocks `max-w-prose`.

## 2. Visual hierarchy & the buy box

6. **One biggest element per screen; at most 3 text sizes in a group; at most 2 large elements.** Why: "make the most important element biggest"; reserve saturated colour for key items. Source: https://www.nngroup.com/articles/visual-hierarchy-ux-definition/. **Check:** product page first screen = photo, title, price, one accent button; nothing else in accent fill.
7. **Order of the buy box top→bottom: title, fit state, price (+ MRP/saving), delivery promise, stock, quantity, primary button, then secondary links (bulk price, compare, share).** Why: Baymard finds pricing visibility is where auto-parts sites do well and comparison cues where they fail (https://baymard.com/blog/automotive-parts-ux-benchmark-2026). **Check:** product page at 390 px: the button is reachable without scrolling past the policy text.
8. **Sticky mobile add-to-cart bar once the in-page button scrolls away: price + one button, 56–64 px high, above the tab dock, never under the assistant button.** [obs: Amazon.in, Flipkart, Myntra]. **Check:** live HTML has 2 `sticky` + 5 `fixed` elements per page; test whether a sticky buy bar exists on PDP (could not verify — rendered client-side) and that dock + sticky bar do not stack to > 120 px.
9. **Primary action uses the accent button colour only for the one action that advances the task; everything else is outline or text.** Source: design-system rule 2 + NN/g. **Check:** no screen with two filled accent buttons; cards: "Add to cart" filled, compare is a checkbox (already ruled 2026-11-15).
10. **Make the fitment verdict a coloured-and-worded chip near the title ("Fits your Splendor"), not buried in a spec table.** Colour never alone (word + icon shape). [Baymard auto-parts; obs: Boodmo, Koovers]. **Check:** PDP has a fit chip once a vehicle is saved; spec accordion for details.

## 3. Typography incl. Devanagari

11. **Body ≥ 16 px on phones for reading text and form inputs (prevents iOS zoom); Hindi body 16–17 px.** Why: Devanagari glyphs have small x-height and matras above/below. [std; Google Fonts Noto Sans Devanagari guidance]. **Check:** the CSS has `lang(hi)` sizes 12/14 px for small UI — audit that the 12 px rule is only for eyebrows/captions, never for prices or buy-box facts.
12. **Hindi line-height 1.5–1.7 for body, ≥ 1.3 for headings; never negative letter-spacing or uppercase.** Why: conjuncts and matras clip at tight leading. **Check:** live CSS already has `lang(hi) body{line-height:1.65}` and headings 1.3 with `letter-spacing:0` — follows. Verify Manrope's negative tracking (−2.8 px h1) is reset under `lang(hi)` (it is for h1–h3).
13. **Use one Devanagari font family with weights matching the Latin ones; subset and `font-display: swap`; preload only the two used weights.** **Check:** live CSS loads `Noto Sans Devanagari` @font-face (9 faces) plus Manrope 18 / DM Sans 6 faces — count weights actually used; Latin brand names inside Hindi text fall to DM Sans/Manrope (fine).
14. **Numerals: use Latin digits and ₹ everywhere in prices (Indian shoppers read them natively); apply tabular figures in price columns/tables.** [obs: Flipkart, Amazon.in Hindi]. **Check:** `font-variant-numeric: tabular-nums` on cart/price tables and admin tables.
15. **Truncate with line-clamp on 2 lines, never single-line ellipsis on product names; use `text-wrap: balance` on headings and `pretty` on paragraphs.** Live CSS has both. **Check:** product-name class uses `line-clamp-2` (or 3 in Hindi).
16. **Type scale: ≤ 6 steps; Manrope only ≥ 18 px or in numbers/prices; DM Sans below.** Source: design-system + NN/g (≤ 3 sizes in a group). **Check:** grep for `text-[13.5px]`-style one-offs in components added after 2026-11-23.

## 4. Colour, contrast & dark mode

17. **Text ≥ 4.5:1, large text and graphics/UI-component boundaries ≥ 3:1, both themes.** WCAG 1.4.3 and 1.4.11 [std] https://www.w3.org/TR/WCAG22/. **Check:** `apps/web/test/tokens.test.ts` covers tokens; add every new tone/badge pair to it (don't style with raw hex).
18. **Never use colour alone for state (selected, fit, stock, error).** WCAG 1.4.1; NN/g ("don't rely on colour alone"). Our no-ticks rule means selection = colour **plus** weight/border/position change. **Check:** selected chip differs by border width or fill luminance ≥ 3:1 from unselected, not hue only.
19. **Dark mode: offer it, follow the OS by default, do not make it the default for reading-heavy pages; avoid pure black/white; dim saturated accents.** Why: NN/g found light mode wins on acuity/proofreading for normal vision; dark mode helps some low-vision users and is preferred by many. Source: https://www.nngroup.com/articles/dark-mode/. **Check:** our dark bg `#0a1424` (not black), accent lifted to `#d2461a` on buttons — follows; test product photos on white keep a white/neutral plate in dark mode so they don't look cut out.
20. **Red/green are not the only discount/stock signal; pair with text ("In stock · 3 left").** Colour-blindness ~8 % of Indian men [std]. **Check:** green savings and amber low-stock chips carry words.
21. **Accent orange is for action and active nav; status colours (green/amber/red) only for status.** Mixing them makes "everything shouts". **Check:** workshop/price badges on home don't use accent-soft for decoration.

## 5. Icons & illustration consistency

22. **One icon family per role, written down:** (a) lucide line, stroke 1.9, `currentColor`, for utility/UI; (b) soft-3D `KindTile` for category/kind drawings; (c) duotone `IconTile` for content cards. Never put a line icon inside a 3D tile, or a 3D tile next to a line icon in the same row. Source: design-system "Icons" rulings (Q-ICON-1, 2026-12-03); founder complaint (recent outline-vs-3D mix). Principle: Material and Apple both stress one icon style per context [std]. **Check:** home category row, shop category chips and footer must use the same tile type per row; `icons-home-*.png` / `icons-shop-*.png` screenshots show category tiles as 3D in lists — confirm nothing in the same band is outline.
23. **Icon size ladder 16/17/18/20/24 only; touch target around it ≥ 44 px.** Source: design-system c-icon scale; WCAG 2.5.8 (24 px min) [std]. **Check:** guard test exists for emoji; add one for off-scale icon sizes.
24. **Icon + word for primary navigation and any non-universal symbol; icon-only only for search, cart, close, menu, back.** NN/g icon-usability [std]. **Check:** bottom dock shows icon + word (yes, per screenshot).
25. **Spot illustration only in empty states and onboarding, one style (the tile family), max one per screen.** **Check:** empty cart uses 80 px `xl` tile — keep; do not add stock illustrations.
26. **Brand logos of part makers (Amaron, Exide, Motul) appear as official marks only with permission; otherwise text brand names in a neutral chip.** [obs: Boodmo shows maker logos; legal note in `remind-oem-photo-permission`]. **Check:** brand chip is text in Manrope 600.

## 6. Product imagery

27. **Part photos on a neutral (white / very light) plate, `object-fit: contain`, fixed square or 4:3 ratio, 8–12 % padding, consistent angle.** Why: lists with mixed backgrounds look chaotic and hurt comparison, which Baymard names as the auto-parts weak spot. [Baymard auto-parts; obs: Amazon.in, Boodmo]. **Check:** shop cards mix manufacturer white-bg photos and our cut-outs — normalise plate colour (`surface` with a faint inner border).
28. **Gallery: ≥ 3 images for key parts (front, label/spec, in-use/size), swipe + thumbnail dots on mobile, tap to zoom; first image is the LCP element.** [Baymard gallery guidance; obs: Flipkart, Myntra]. **Check:** PDP shows how many photos? (live HTML has 11 `<img>` incl. logos; verify real photo count).
29. **LCP image: not lazy, `fetchpriority="high"` on one image only, in initial HTML, AVIF/WebP, correct `sizes`.** Source: https://web.dev/articles/optimize-lcp. **Check (verified):** PDP has `<link rel="preload" as="image" fetchPriority="high" imageSrcSet=…/320 …/640>` — follows. Home/shop pages: 0 `fetchpriority` and 0 `srcset` in `<img>` tags (images may be CSS/preload-driven) — check what the home LCP element is.
30. **Show a size/scale cue for parts (pack size, "per litre", dimensions) as text beside the photo.** Part images have no scale. **Check:** unit price and pack text exist on cards (per ux-rules #16).
31. **Placeholder = blurred LQIP or the category tile, never a grey box with a spinner.** **Check:** `next/image` blur placeholder on lists.

## 7. Cards & lists

32. **A card has one hit area (whole card → PDP) and one inner action; nothing inside is a second tiny link.** Baymard: 28 % of mobile sites have unclear tap areas. Source: https://baymard.com/blog/mobile-ecommerce-search-and-navigation. **Check:** compare checkbox and heart sit ≥ 8 px apart, each ≥ 44 px.
33. **Equal-height cards, fixed slots (photo, brand, name 2 lines, price row, stock line, button) so rows align; empty slots keep their height.** Already ruled for comparison columns (design-system). **Check:** `/shop` row at 1440 px — buttons share a baseline.
34. **Cards use border or shadow, not both heavy; one elevation level per page, floating layers get the larger shadow.** NN/g cards [std]. **Check:** `shadow-lift` only on hover/float.
35. **List density: 2-col grid mobile, 3-4 col ≥ 760 px, 5 ≥ 1280; show count "Showing X of N".** **Check:** shop uses "Showing 24 products".

## 8. Price, MRP, discount & badges

36. **Selling price largest and darkest; MRP smaller, muted, strikethrough; saving as "Save ₹X (Y %)" text in green-on-tint; one currency symbol format `₹1,234`.** [obs: Amazon.in, Flipkart, Meesho]; India's price-display norms (MRP is the legal ceiling). **Check:** live shop HTML has 38 `line-through` uses and 127 `₹`; home shows 8 line-throughs — good; confirm 0 `%`-off labels (found none: we show ₹ saving only) is deliberate.
37. **Show only real discounts: MRP strikethrough only where MRP is the printed MRP; no inflated "was" prices.** The 1 Jan 2027 E-Commerce Amendment Rules (30-day price) — `promotions-referrals.md`. **Check:** price history data backs every strikethrough.
38. **Badge system: ≤ 4 types (Offer, Low stock, Fits your vehicle, New), one shape (pill 20–25 px radius), max 2 badges per card, never overlaid on the photo's key area.** [obs: Flipkart "Assured", Myntra tags clutter]. **Check:** count badges on a single `/shop` card.
39. **Delivery chip ("Delivery in 1–3 days · Raipur") in the same row each time, plain text + icon, not a banner.** Quick-commerce apps (Blinkit "8 min", Zepto) put delivery time on the card [obs]. **Check:** PDP shows delivery estimate near the button.
40. **Free-delivery progress in cart is a thin bar with one sentence, not a modal or banner.** **Check:** cart.

## 9. Buttons & CTAs

41. **One filled primary per screen/section; secondary = outline; tertiary = text link. Height 44–48 px (56 px for the sticky bar), radius 9 px per tokens, label sentence-case verb ("Add to cart", "Book a slot").** Source: design-system rule 2; Material 48 dp / Apple 44 pt [std]. **Check:** home hero has one accent button; workshops page one.
42. **Disabled buttons stay readable (≥ 3:1) and say why, or stay enabled and validate on press.** NN/g forms [std]. **Check:** checkout button.
43. **Polish allowed on the main booking button: a calm shine/sheen (founder likes it) — one per page, 2.5–4 s loop or on hover only, transform/opacity only, off under reduced motion.** Source: founder preference; design-system motion tokens. **Check:** only the booking CTA has it; no shine on cards.
44. **Press feedback within 100 ms: scale 0.97–0.98 or tint, never layout shift; loading state replaces the label in place with the same width.** Material/HIG motion [std]. **Check:** `press` utility used on all buttons; width stable.
45. **Sticky bottom CTA and dock never both fully visible: the dock hides while the sticky buy bar shows (or the bar sits above it).** **Check:** PDP at 390 px.

## 10. Forms visual design

46. **Labels above fields, always visible (no placeholder-as-label); inputs ≥ 44 px high, 16 px text, visible 1 px border ≥ 3:1 (we use `#7f8ea0`).** Source: WCAG 1.4.11; NN/g [std]. **Check:** checkout/sign-in at 390 px.
47. **Errors: text under the field, with icon and the fix ("Enter 6 digits"), summary at top only on submit, focus moves to the first error.** **Check:** pin / phone fields.
48. **Group related fields (address) in one card, ≤ 6 visible fields per step, one column on mobile.** Baymard checkout [ux-rules]. **Check:** checkout.
49. **Segmented chips for ≤ 5 choices (vehicle type, payment), select for ≥ 6; selected state = fill + weight (no tick).** founder rule. **Check:** chips use accent-soft fill + border change.

## 11. Motion & feedback

50. **Durations: micro 100–150 ms, standard 200–250 ms, large/sheet 300–400 ms; ease-out for entering, ease-in for leaving; only transform and opacity.** Material 3 motion [std]; our tokens 150/220/420. **Check:** no animation on `width/height/top`.
51. **Motion explains cause→effect (item flies to cart, sheet slides from the trigger); nothing loops except a loading indicator and the one CTA sheen.** NN/g animation [std]. **Check:** no autoplay ambient motion on shop/PDP; heavy 3D only on showcase pages (memory rule).
52. **Respect `prefers-reduced-motion` and keep content visible without JS animation.** WCAG 2.3.3 [std]. **Check:** tokens disable all (design-system).
53. **Optimistic feedback for add-to-cart/wishlist: change the control instantly, announce via live region; toast only for failures.** **Check:** cart count updates in header immediately.

## 12. Empty, loading, error states

54. **Skeletons match the final layout (same card height) and appear after 150–300 ms; no spinner-only screens.** CLS + perceived speed (web.dev) [std]. **Check:** `loading.tsx` only on dynamic routes (rule in decisions); shop list has a card skeleton.
55. **Empty state = one icon tile, one sentence, one next action; search no-results offers spelling fix, categories and WhatsApp.** Baymard: 88 % of mobile no-results pages give no help (https://baymard.com/blog/mobile-ecommerce-search-and-navigation). **Check:** try "zzzz" on `/shop`.
56. **Error pages keep the header/search; say what happened and what to do; no stack text.** **Check:** 404 & 500.

## 13. Trust visuals

57. **Trust strip near the buy box: 3 short facts with icons (Genuine part · Pay online or COD · GST invoice), not a wall of logos.** Baymard: trust cues at the doubt point. [obs: Amazon.in, Meesho]. **Check:** PDP strip present?
58. **Payment marks (UPI, Visa, Razorpay "Secure") at checkout only, greyscale ≤ 24 px high.** **Check:** cart/checkout footer.
59. **Real human proof beats badges: workshop photos, review count with rating, "verified" with a plain definition.** [obs: Urban Company, GoMechanic]. **Check:** `/workshops` cards show photo, rating count, distance and what "verified" means.
60. **Legal identity (GSTIN, address, support number) visible in footer and on checkout — already present.** **Check:** follows (GSTIN/address in footer HTML).

## 14. Navigation incl. bottom bar

61. **Bottom bar: 4–5 items, icon + word 12–13 px (Hindi 13–14 px), current = filled tint pill + stronger weight, ≥ 48 px high, safe-area padding.** Material/HIG [std]; ours 5 tabs incl. SOS. **Check:** `icons-shop-390-light.png` shows icon+word, active pill — follows; the dock is a floating glass card (v4) — check it does not hide content bottoms (scroll-padding 76 px exists).
62. **Category grid on home: ≤ 8 tiles, 2×4 on mobile, tile = 3D icon + 1–2 word label; "All categories" last.** [obs: Blinkit, Instamart category grids]. **Check:** home category band.
63. **Header: logo, search (full width on mobile), cart with count; everything else in menu.** ux-rules #3,#5. **Check:** 390 px header shows search _icon_ only (screenshot) — ux-rules wants full-width field; search sits second row on the shop page only.
64. **Breadcrumb or back chevron on PDP; breadcrumb text ≥ 13 px, 44 px hit rows.** **Check:** PDP.

## 15. Admin / dashboard visual density

65. **Admin: dense but scannable — 13–14 px text, 40 px row height, sticky table header, zebra or hairlines (not both), status as pill with word, numbers right-aligned with tabular figures.** [std: Material data tables]. **Check:** admin tables share one `DataTable` look.
66. **KPIs: ≤ 6 stat cards above the fold; one chart type per question; colours from tone tokens; every chart has a text alternative or table.** **Check:** admin analytics.
67. **Admin and customer UI share tokens but not density: admin may use the 13 px scale and 8 px radii (design-system admin shell); never import customer card shadows.** **Check:** no `shadow-lift` in admin.

---

## Top 15 visual gaps on mechdost.com (live check 2026-12-21)

Evidence: curl of `/`, `/shop`, `/shop/amaron-pro-55b24ls`, `/workshops`, `/cart`, `/hi` (HTML + the two CSS chunks) and local screenshots `icons-shop-390-light.png`, `icons-home-390-dark.png` (the home dark shot is a 390×13687 full page, too small to judge detail). Client-rendered parts could not be read from HTML.

| #   | Item                                               | Verdict                       | Evidence                                                                                                                                                                                                                           |
| --- | -------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Hindi typography (leading, heading tracking reset) | **Follows**                   | CSS: `lang(hi) body{line-height:1.65}`, headings 1.3 with `letter-spacing:0`, Noto Sans Devanagari loaded                                                                                                                          |
| 2   | Hindi small-text sizes                             | **Partly**                    | `lang(hi)` rules set 12 px and 13–14 px for some UI; need check that no price/fit text is 12 px                                                                                                                                    |
| 3   | PDP LCP image priority                             | **Follows**                   | `<link rel=preload as=image fetchPriority=high imageSrcSet=…/320,/640>` in head                                                                                                                                                    |
| 4   | LCP/priority on home & shop                        | **Could not verify**          | 0 `fetchpriority` and 0 `srcset` on `<img>` in home/shop HTML; may be preload-driven or CSS tiles; test with a trace                                                                                                               |
| 5   | Image dimensions (CLS)                             | **Follows**                   | every `<img>` in all 6 pages has width/height; logos lazy-loaded (fine, not LCP)                                                                                                                                                   |
| 6   | First-screen clutter on mobile (first visit)       | **Not**                       | screenshot: privacy card covers ~30 % of 390×900 plus top bar + dock; shop hero text + 2-field search form before any product                                                                                                      |
| 7   | Icon-family consistency                            | **Partly**                    | rules exist and 3D tiles + line utility icons are separated in the screenshots; no guard test for mixing within one row; footer/dock uses line icons beside 3D category tiles in the same page (allowed by role, but needs a lint) |
| 8   | Dock design (icon+word, active pill, SOS tinted)   | **Follows**                   | screenshot; 5 tabs, active soft pill, SOS accent-coloured                                                                                                                                                                          |
| 9   | Header search on phones                            | **Partly**                    | 390 px home/shop header shows icon-only search (screenshot); ux-rules asks for a visible field                                                                                                                                     |
| 10  | Price display (₹, MRP strikethrough)               | **Follows / partly**          | 127 `₹` and 38 `line-through` on shop; no `% off` anywhere (only ₹ saving) — fine legally, but Indian shoppers scan for %; optional                                                                                                |
| 11  | Sticky mobile add-to-cart on PDP                   | **Could not verify**          | 2 sticky + 5 fixed elements are chrome (header, dock, privacy, SOS, assistant); PDP body is client-rendered — check in browser                                                                                                     |
| 12  | Product-photo plate consistency                    | **Could not verify**          | photos come from `api.mechdost.com/v1/product-photos/…` at 320/640 widths; mixed backgrounds not checkable from HTML; check shop grid screenshot                                                                                   |
| 13  | Dark mode quality                                  | **Follows (partly verified)** | tokens contrast-tested; bg `#0a1424`, not black; dark logo swap present; product photos on white plate unchecked                                                                                                                   |
| 14  | Badge/delivery chip discipline                     | **Could not verify**          | cards render client-side; design-system says tags exist; count badges per card in a browser                                                                                                                                        |
| 15  | Trust strip near the buy box                       | **Partly**                    | GSTIN/address/WhatsApp/call in footer and FAQ on home (follows); no evidence in HTML of a trust strip beside the PDP button                                                                                                        |

## Top 5 visual changes

1. **First-visit mobile calm (M):** collapse the privacy card to a one-line bar (two equal buttons stay) until the visitor scrolls or taps, and move the shop hero's search form into the header search (`/shop` shows products within the first screen). Fixes #6 and #9. No new tokens.
2. **Icon-family guard + audit (S):** extend `no-emoji-icons.test.ts` with a test that a given row/tile band uses one icon component type (KindTile vs lucide) and an allowed size ladder; fix any leftover mix on home/shop. Fixes #7, the founder's recent complaint.
3. **PDP buy-box pass (M):** fit chip → price/MRP/saving → delivery chip → one accent button → 3-fact trust strip; sticky 56 px buy bar on phones that hides the dock. Fixes #11, #15, #14.
4. **Part-photo plate (S–M):** one neutral plate colour + padding + `object-contain` for every product photo in cards, gallery and dark mode; check home/shop LCP image has `fetchpriority="high"` on the first card only. Fixes #4, #12, #13.
5. **Hindi small-size floor (S):** a test that fails when `lang(hi)` text in price/fit/button/labels falls below 13 px (and body below 16 px on phones); raise the offending 12 px rules. Fixes #2.
