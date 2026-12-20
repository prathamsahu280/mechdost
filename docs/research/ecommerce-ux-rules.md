# E-commerce UX rulebook — MechDost (research 2026-12-20)

Asked by the founder: "study more ui ux rules for e commerce websites". Read this before any UI change on the storefront. Each rule has: the rule, why (finding), source, and a **MechDost check** (what to look at in our site). It adds to `design-system.md` (UX rules), `ecommerce-baseline.md` (features) and `dark-patterns-audit-2026-11.md`; it does not repeat them. `docs/research/product-list-loading.md` was named in the brief but does not exist in the repo.

## Summary

Most online shops still fail on the basics. Baymard's 2025–26 benchmarks rate 59% of checkouts, 52–64% of product pages, 58–78% of product lists and 46–64% of search as "mediocre" or worse. The wins are not clever: show the full price and delivery date early, let people buy without an account, keep forms short, make filters and search forgiving, show trust facts where the doubt happens. For MechDost the extra weight sits on three things: **fitment confidence** (will this part fit my vehicle?), **low-data mobile speed** and **Bharat trust** (COD, UPI, Hindi, WhatsApp, a human to call). Our site already does many of these (per-litre price, MRP + saving, GST line, policy on the product page, Hindi parity, bulk-price link). The biggest gaps are in fitment (no vehicle picker on the shop/home), the total-cost promise on the product page, and filters/sort depth.

Evidence quality: Baymard free articles and benchmarks (strong; deep guidelines are paywalled, so some rules rest on headline stats), web.dev case studies (vendor-reported), Indian payment stats (vendor reports, conflicting — treated as directional). "Could not verify" is used where the fetched HTML cannot tell.

---

## 1. Home & navigation

1. **Show what the store sells in the first screen.** 42% of mobile sites did not let testers tell what kind of store they were on (2015 mobile benchmark, old but the failure is basic). Baymard also advises showing ≥ 40% of product types on the home page. Source: https://baymard.com/blog/mobile-ecommerce-search-and-navigation · https://baymard.com/learn/ecommerce-ux-best-practices. **MechDost check:** `/` hero must say parts + workshop in one glance; we mix mechanics/fleet/jobs tiles into the home — are shoppers confused?
2. **Do not auto-rotate carousels; never hide vital items only in slides.** 52% of mobile sites use one; testers miss content. Source: https://baymard.com/learn/ecommerce-ux-best-practices. **Check:** none found in the HTML (no carousel/swiper/embla). Keep it that way.
3. **Make search the most visible control on mobile.** About half of users prefer search to navigation; search is the fallback when menus fail. Source: https://baymard.com/blog/ecommerce-search-query-types. **Check:** header has "Search parts… /"; confirm it is a full-width field, not an icon, at 390 px.
4. **Keep category trees shallow and non-overlapping; parent categories must be pages.** Split at ~10 children; ≥ 10 products at the leaf. Source: https://baymard.com/learn/ecommerce-ux-best-practices. **Check:** 9 top categories on `/shop` (fine); "Spare parts" 332 car items — is there a second level?
5. **Cart link in the top-right with an icon and a count.** Source: same Baymard list (#607). **Check:** header shows "Cart 0, no items" — verify icon + badge on mobile; we also have a bottom tab bar.
6. **Ask for the vehicle early and remember it.** Baymard's 2026 automotive benchmark: the best parts sites have prominent vehicle-based finders that limit results to compatible parts; the weak point is confident decision-making after that. Source: https://baymard.com/blog/automotive-parts-ux-benchmark-2026 · https://inchoo.net/ux-ui-design/automotive-parts-website-design-challenges/. **Check:** is "Add your vehicle" on home and `/shop` header? (HTML shows only a "Kind of vehicle" segment filter and "My Vehicles" nav.)
7. **Avoid chat that auto-opens or sticks over content on mobile.** Source: https://baymard.com/learn/ecommerce-ux-best-practices (#940). **Check:** "Ask MechDost" and SOS float on mobile — verify they never cover Add to cart or autocomplete (Baymard: floating elements shrink the suggestion list).

## 2. Category / list & filters

8. **Offer all essential filters and sorts.** 51% of sites miss one of price, rating, colour, size, brand; 69% miss one of price, rating, best-selling, newest sorts. Source: https://baymard.com/blog/current-state-product-list-and-filtering. **Check:** `/shop` sort has only Popular / price low→high / price high→low; no brand, price-range, rating or newest in the fetched HTML (could be client-rendered — verify in browser).
9. **Auto-parts filters: vehicle, brand, spec (grade, capacity, size), price, in stock, fits-my-vehicle.** Compatibility and attribute searches fail on 39–44% of sites. Source: https://baymard.com/blog/ecommerce-search-query-types. **Check:** oil grade (5W-40), battery capacity, tyre size as filters.
10. **Show applied filters as removable chips with a "Clear all".** 20% of sites don't show an applied-filters overview. Source: https://baymard.com/blog/current-state-product-list-and-filtering. **Check:** word "Clear" never appears on `/shop` HTML.
11. **Allow multiple values per filter; show a count per option.** 14% fail multi-select. Source: same. **Check:** segment filter shows counts (good); test multi-select for brand.
12. **Keep filters inside a bottom-sheet on mobile, not a separate page.** Testers bounced between list and a separate filter UI. Source: https://baymard.com/blog/mobile-ecommerce-search-and-navigation. **Check:** apply a filter at 390 px and watch for a full reload or scroll-to-top.
13. **Use "Load more" (with Back keeping position), not infinite scroll or hidden pages.** Source: https://baymard.com/learn/ecommerce-ux-best-practices (#501). **Check:** a "Load more" string exists; test Back from a product page.
14. **Show the total count above the list ("Showing 24 of N").** Source: same (#531). **Check:** `/shop` says "Showing 24 products" — is it the total or the page size?
15. **Fold size/pack variants into one list card; show "from ₹X".** 42% of sites list every variant separately. Source: https://baymard.com/blog/current-state-product-list-and-filtering. **Check:** we do ("from ₹156 · 3 sizes", Choose size). Good.
16. **Show unit price (per litre/per piece) when pack sizes differ.** 67% of sites don't. Source: same. **Check:** ₹/litre present on oils. Missing on single-size batteries is fine.
17. **Each list card: image, brand, name, price/MRP/saving, stock, rating count.** Rating + number of ratings together. Source: https://baymard.com/learn/ecommerce-ux-best-practices (#441). **Check:** cards have no ratings (no reviews yet) — hide the slot, do not show "0".
18. **Tap targets ≥ 44 px, clear card hit area.** 28% of mobile sites have unclear list tap areas. WCAG 2.2 minimum is 24 px (2.5.8), our rule is 44. Source: https://baymard.com/blog/mobile-ecommerce-search-and-navigation · https://www.w3.org/TR/WCAG22/#target-size-minimum. **Check:** Compare, heart, i and Add to cart sit close together on the card.

## 3. Search

19. **Exact matches first: SKU, part number, model number.** 12% of sites still fail exact searches; users type OE/part numbers. Source: https://baymard.com/blog/ecommerce-search-query-types. **Check:** search "MOTUL-115299" and "42B20R", "VKWD 6022".
20. **Support synonyms, abbreviations and misspellings (and Hindi / Hinglish).** 54% fail abbreviations/symbols; 69% give no good suggestions for near-misspellings. Source: same + https://baymard.com/research-articles/mobile-ecommerce-search-and-navigation. **Check:** "इंजन ऑयल", "engin oil", "5w40", "bike tyre 90/90-17".
21. **Compatibility queries ("oil for Swift 2015") must work.** 44% fail. Source: search-query-types article. **Check:** search "Splendor clutch plate" (our SKF title includes the bike names — good).
22. **Autocomplete: 4–8 suggestions on mobile, bold the predicted part, categories styled differently, no sticky elements covering the list.** 80% of sites have it, 19% get details right. Source: https://baymard.com/blog/autocomplete-design. **Check:** open search at 390 px with the chat button visible.
23. **Never show a dead-end "no results".** 88% of mobile no-results pages gave no help. Offer: spelling fix, nearby categories, "Ask on WhatsApp", request-this-part form. Source: https://baymard.com/blog/mobile-ecommerce-search-and-navigation. **Check:** search a nonsense string and a part we do not stock.
24. **Search should also answer non-product questions** (delivery, returns, COD). 34% of testers did this; 66% of sites fail. Source: search-query-types article. **Check:** search "return", "cod", "gst invoice".

## 4. Product page

25. **Fitment is a fact, not a hope.** Show "Fits your [vehicle]" / "Does not fit" / "Check fit" against the saved vehicle, top of the buy box, and compatibility cross-links (56% of sites don't link compatible items). Keep one authoritative fitment record, never infer. Source: https://baymard.com/blog/mobile-ecommerce-search-and-navigation · https://www.clerk.io/blog/5-ways-vehicles-parts-ecommerce-profitable · https://inchoo.net/?p=4147. **Check:** PDP says "Not sure it fits? Our team checks fitment before dispatch." and lists "Suitable for Car & SUV" only; list cards say "Fitment not listed" — honest, but no vehicle check yet.
26. **Show part numbers (OE, brand, cross-reference) near the title and make them copyable/searchable.** Buyers verify against old parts and other sites. Source: https://www.zigpoll.com/content/what-are-the-best-practices-a-ux-manager-should-follow-to-improve-the-online-shopping-experience-for-car-parts-customers (agency source, medium confidence). **Check:** "Part reference MOTUL-115299" sits low under Specification; move up for parts.
27. **Show total cost near the buy button, including delivery.** 67% of sites don't; 39–40% of abandoners cite extra costs; 12% couldn't calculate total up front. Source: https://baymard.com/blog/current-state-ecommerce-product-page-ux · https://baymard.com/blog/cart-abandonment-rate. **Check:** PDP says "Price includes GST. Delivery is calculated at checkout." Better: "Free delivery" or "₹X to your PIN" after the PIN is known.
28. **Show a delivery date, not "N days".** 41–48% of checkouts show speed only; 83% skip a cutoff countdown. Delivery time is also the #2 abandonment reason (20%). Source: https://baymard.com/blog/current-state-of-checkout-ux · https://baymard.com/blog/cart-abandonment-rate. **Check:** PDP shows "Delivery in 1 day in selected Raipur PIN codes" — needs a PIN box and a real date; SKF pages show "Ships after confirmation, usually 2–4 days".
29. **Summarise the return/refund policy on the PDP.** 44% of sites fail; 60% of shoppers look for it on the PDP; 13–15% abandoned over returns policy. Plain words, summary first. Source: https://baymard.com/blog/current-state-ecommerce-product-page-ux. **Check:** PDP has "No returns or exchanges. Faulty parts are handled by our support team. Read the policy." Present and honest; make "what happens if it is wrong/faulty" a visible one-liner (replace or refund).
30. **Price block: price, MRP struck through, saving %, GST note, per-unit price. Be able to prove the MRP.** Indian dark-pattern rules ban false urgency and drip pricing. Source: https://pib.gov.in/PressReleasePage.aspx?PRID=1983994 · https://www.mondaq.com/article/1844140/ccpas-guidelines-on-dark-patterns-an-overview. **Check:** we show "MRP ₹3,639, Save 20%" plus "Price history" link — good.
31. **Stock and availability before add-to-cart, in words.** NN/g: shoppers should not learn "sold out" after adding. Source: https://www.nngroup.com/articles/ecommerce-product-pages/. **Check:** "In stock" shown; define what happens for "ships after confirmation".
32. **3–5 images per product; at least one in context or scale; a zoom view.** 80% of list sites give < 3 thumbnails; 42% judge size from images. Source: https://baymard.com/learn/ecommerce-ux-best-practices (#740) · https://baymard.com/blog/current-state-ecommerce-product-page-ux. **Check:** many catalogue items have one pack shot or the placeholder; count images per PDP.
33. **Collapsed vertical sections, not horizontal tabs.** 29% still use tabs. Source: https://baymard.com/research-articles/current-state-ecommerce-product-page-ux. **Check:** PDP uses Highlights → Specification → More-in-category: good.
34. **One unique, always-reachable Add to cart.** Sticky on mobile with white space, not full-width over content. Source: https://baymard.com/learn/ecommerce-ux-best-practices (#791). **Check:** could not verify sticky behaviour from HTML; test at 390 px.
35. **Reviews: show count + average, verified-buyer tag, sort/filter, negative reviews visible, owner replies.** 89% never reply to negative reviews. Source: https://www.nngroup.com/articles/ecommerce-product-pages/ · https://baymard.com/blog/current-state-ecommerce-product-page-ux. **Check:** PDP shows "No reviews yet" and how to review after delivery. Fine at launch; add an empty-state trust line (brand-genuine, GST bill, support number).
36. **Let guests save/compare without an account.** 89% don't let guests save. Source: same. **Check:** "Compare" and heart exist; test heart as a guest.
37. **Keep the same facts for every variant and every product of a type.** Source: NN/g product pages. **Check:** sizes of one oil have equal spec rows.
38. **Add-to-cart gives a visible, persistent confirmation with "Continue shopping" and "View cart".** Source: NN/g product pages. **Check:** test; also announce to screen readers.
39. **Show seller/dispatch info and country of origin.** Required by the E-Commerce Rules; builds trust. Source: https://pib.gov.in/PressReleasePage.aspx?PRID=1983994. **Check:** "Country of origin India" present; add seller/shop name after routing.

## 5. Cart

40. **Never surprise: show subtotal, GST, delivery, COD fee, coins discount lines in the cart.** Extra costs are the top UX cause of abandonment (39–40%). Source: https://baymard.com/blog/cart-abandonment-rate. **Check:** empty cart tested only; with an item, is delivery shown before checkout?
41. **Quantity with − / + buttons and a number field; remove and "save for later".** 95% don't use buttons + field (body figure; list says 61%). Source: https://baymard.com/blog/current-state-of-checkout-ux. **Check:** test with an item at 390 px.
42. **Recommend only what fits (oil → filter, battery → fitting).** Compatible cross-sells help; irrelevant ones hide key information. Source: https://baymard.com/blog/product-page-suggestions · NN/g. **Check:** cart recommendations use the saved vehicle.
43. **Empty cart: one next action and category shortcuts.** Source: our rule 2 + Baymard cart. **Check:** `/cart` empty: "Shop products" + categories — good.
44. **Keep the cart on sign-in and across devices after login; warn on price/stock change.** Source: NN/g error messages (preserve input). **Check:** decisions say the cart belongs to the device; confirm it merges at login.

## 6. Checkout & payment

45. **Guest checkout first; account after the order.** Forced account = 18% abandon; 47% of sites don't make guest prominent; 56% don't defer account creation to the confirmation. Source: https://baymard.com/learn/reduce-cart-abandonment · https://baymard.com/blog/current-state-of-checkout-ux. **Check:** phone + OTP once is our sign-up (decision); try to keep it inline in checkout, not a separate page.
46. **Ask for the minimum: ideal 12–14 form elements; average US checkout shows 23.** 17% abandoned for length. Source: https://baymard.com/blog/cart-abandonment-rate. **Check:** count fields in our checkout; GSTIN only behind "I need a GST bill".
47. **Pincode-first address; autofill city/state; hide address line 2/landmark behind a link; allow GPS fill.** Source: https://baymard.com/blog/current-state-of-checkout-ux. **Check:** checkout is prefilled from account (decisions) — test the first-time guest.
48. **Explain why you need the phone number** (delivery call, WhatsApp updates). 68% are reluctant; 47% of sites never explain. Source: same. **Check:** one line under the phone field.
49. **Mark optional fields as "optional" (and required ones).** 32% of testers missed a required field when only optional fields were marked. Source: same. **Check:** mark both or use one convention.
50. **Inline validation, on blur, with a plain fix ("Enter 10 digits"). Keep what the user typed.** 31% of sites have none; 98% don't adapt messages. Source: https://baymard.com/blog/inline-form-validation · https://www.nngroup.com/articles/error-message-guidelines/. **Check:** test a bad phone/PIN in Hindi too.
51. **Input masks and the right keyboard (`inputmode=numeric`, `autocomplete`).** 64% don't mask phone-like inputs. Source: https://baymard.com/blog/current-state-of-checkout-ux. **Check:** PIN and phone fields.
52. **Offer UPI first (intent/QR + collect), cards, netbanking, and COD where allowed; show them before the pay step.** 9% abandon for too few methods; 19% don't trust the site with card data. COD stays large in India (reports range 45–65% of orders by count, ~6% by value) and UPI ~40%; many buyers use COD for the first order, then prepaid. Source: https://yourstory.com/2024/12/d2c-brands-cash-delivery-delivery · https://razorpay.com/blog/cash-on-delivery-e-commerce-india/ · https://baymard.com/blog/cart-abandonment-rate. **Check:** cart page says "Pay online or cash on delivery" (good); show Razorpay/UPI logos and COD limit/fee **before** checkout.
53. **COD: say the cap, the fee and the OTP/WhatsApp confirmation up front.** Source: our decisions + Razorpay guide above. **Check:** PDP shows no COD/UPI line at all.
54. **Collapse completed steps into summaries; show a step indicator and the order total on every step.** 72% don't collapse steps. Source: https://baymard.com/blog/current-state-of-checkout-ux. **Check:** checkout steps at 390 px.
55. **Place-order button names the action and the total ("Pay ₹2,911"); disable on submit; never double-charge.** Source: our data-integrity rules + Baymard. **Check:** idempotency key present (decided); label wording.
56. **No pre-ticked boxes, no hidden add-ons, no fake urgency.** Rule 4(9) of the E-Commerce Rules; CCPA self-audit advisory June 2025. Source: https://www.mondaq.com/article/1844140/ccpas-guidelines-on-dark-patterns-an-overview. **Check:** `dark-patterns-audit-2026-11.md` is the baseline.
57. **Failed payment: keep the cart, say what happened, offer retry, UPI app switch, or COD.** 10% abandon on declined card. Source: https://baymard.com/blog/cart-abandonment-rate. **Check:** test with Razorpay test failure.

## 7. Post-purchase

58. **Order confirmation shows the code, items, total, delivery estimate, what happens next ("shop confirms within 15 min").** Source: NN/g + our flow. **Check:** receipt A is approved (design system); add the "what next" line.
59. **Send WhatsApp + in-app updates at each milestone, short and in the user's language.** WhatsApp requires opt-in, per-category consent and an easy opt-out; users who are surprised block you. Source: https://whatsappbusiness.com/hi/policy/. **Check:** opt-in box at checkout (unticked) and in Account → Notifications.
60. **Delivery code is shown only to the customer, with an explicit "share only when you have the parcel" line.** Source: our decision 2026-11; fraud-prevention practice. **Check:** order page.
61. **Order tracking: one page, plain status words, a timeline, a phone/WhatsApp contact; also for guests via code + phone.** Baymard: highlight open orders, update status at each milestone. Source: https://baymard.com/learn/ecommerce-ux-best-practices (#873, #922). **Check:** "Track an order" in the footer.
62. **Make the faulty-part claim easy from the order page (reason code + photo).** No-returns model needs a visible, fast support path. Source: https://baymard.com/blog/ux-tips-reduce-ecommerce-return-rates. **Check:** ticket entry on order detail.

## 8. Account

63. **Save vehicles in the account ("My Vehicles") and use them everywhere.** Source: https://inchoo.net/?p=4147. **Check:** vehicle context in search, list, PDP, cart.
64. **Do not enforce complex password rules; allow phone OTP login.** Strict rules cause up to 19% of returning users to abandon checkout. Source: https://baymard.com/blog/cart-abandonment-rate (via search summary, 2025). **Check:** our password-or-OTP login.
65. **Dashboard puts open orders first.** Source: https://baymard.com/learn/ecommerce-ux-best-practices (#873). **Check:** `/account`.
66. **Reorder in one tap with a price/stock recheck.** Source: our baseline. **Check:** order list.

## 9. Trust & policies

67. **Put company identity, GSTIN, address, phone and WhatsApp on every page footer.** Source: E-Commerce Rules; shoppers go to the footer for policies (20% of sites lack a standalone link). Source: https://baymard.com/blog/footer-needs-return-shipping-links. **Check:** footer has GSTIN, address, policies; make "Delivery & payment" and "Returns & refunds" labels stay stand-alone.
68. **Show genuine-product proof: authorised-source line, GST invoice with every order, warranty terms.** Counterfeits are the biggest auto-parts fear in India. Source: general market knowledge (no study found); treat as hypothesis. **Check:** "100% genuine parts, Bill with every order" on home; repeat on the PDP.
69. **A human in reach: WhatsApp + call on every page.** Source: Bharat first-order COD/trust pattern (Razorpay guide above). **Check:** present in the footer panel; add to the PDP and checkout.
70. **Never use fake scarcity or fake social proof.** Source: CCPA Dark Pattern Guidelines 2023. https://www.mondaq.com/article/1844140/ccpas-guidelines-on-dark-patterns-an-overview. **Check:** no "only 2 left" without real stock.

## 10. Mobile & performance

71. **Core Web Vitals pay back: Vodafone LCP −31% → sales +8%; Redbus CLS 1.65 → 0 and faster TTI → mobile conversion +80–100%; Nykaa LCP −40% → +28% organic traffic from tier 2/3; Lazada LCP 3× → +16.9% mobile conversion.** Source: https://web.dev/case-studies/vitals-business-impact (vendor-reported). **Check:** our budgets (LCP < 2 s, CLS < 0.05) are the gate; test `/shop` on a throttled Android profile, not only desktop.
72. **Design for connectivity, compatibility, cost: keep data use low, optimise images, queue requests, support offline basics.** Many of these users are in India. Source: https://developers.googleblog.com/en/building-for-billions/ · https://design.google/library/connectivity-culture-and-credit. **Check:** page weight: `/shop` HTML is 560 KB (uncompressed) — measure compressed transfer and image bytes on 4G.
73. **Mobile is 30–50% of e-commerce traffic; in India it is most.** Test with thumbs: bottom bar, reachable primary action. Source: https://baymard.com/blog/mobile-ecommerce-search-and-navigation. **Check:** primary actions in the bottom 40% of the screen.
74. **Lists lazy-load images; only the hero is `priority`.** Source: web.dev. **Check:** 25 of 25 images on `/shop` lazy — confirm the first row is not lazy (LCP).

## 11. Hindi / vernacular

75. **Offer Hindi at the top of every page, remember the choice, and translate content, not only chrome.** Flipkart reports 95% of users who chose Hindi kept it; Meesho added 8 languages after Hindi reached 20% adoption. Source: https://techcrunch.com/?p=1876436 · https://meesho.io/blog/meesho-adds-8-new-vernacular-languages-to-its-platform. **Check:** `/hi` is fully translated (home and PDP text checked); the language switch is in the footer only — add to the header.
76. **Support Hinglish in search and speak plainly; use symbols and images where reading is hard.** Google advises minimising text input for low-literacy users and using visual cues. Source: https://design.google/library/connectivity-culture-and-credit. **Check:** Hindi search of Latin brand names.
77. **Devanagari needs larger line height and no truncation of long words.** Source: our `next-intl-hindi` skill. **Check:** `/hi` product cards at 320 px.
78. **Keep brand names, units and codes in Latin (as agreed).** Source: CLAUDE.md rule 10. **Check:** `/hi/shop` — only brand names appear in Latin (verified from HTML).

## 12. Accessibility

79. **Contrast ≥ 4.5:1 in both themes; focus visible; targets ≥ 44 px (WCAG min 24).** Source: https://www.w3.org/TR/WCAG22/. **Check:** axe in CI covers it.
80. **Errors: text near the field, not colour alone, announced to screen readers; modals only for severe errors.** Source: https://www.nngroup.com/articles/error-message-guidelines/. **Check:** checkout error states.
81. **Never rely on hover; support keyboard for autocomplete (arrows, Enter).** Source: https://baymard.com/blog/autocomplete-design. **Check:** keyboard run on search.

## 13. Notifications & opt-in prompts

82. **Ask only after value is shown (after the first order, or when tracking an order), never on first page load.** Cold prompts get declined; on iOS a decline can't be undone. Soft-ask first (vendor claims 2–3× better, treat as directional). Source: https://documentation.onesignal.com/docs/en/prompt-for-push-permissions · https://www.plotline.so/blog/how-to-improve-push-notification-opt-in-rates. **Check:** WhatsApp updates box at checkout (unticked), a gentle card on the order page, and one reminder later.
83. **Opt in per category (order updates, offers, service reminders); say what and how often; one-tap stop.** Source: https://whatsappbusiness.com/hi/policy/. **Check:** each category a separate toggle; "STOP" works.
84. **Frequency: transactional always; marketing at most ~1 a week, never repeat a declined prompt in the same session; back off after 2 declines (30–90 days).** Source: practitioner guidance; set our own cap in settings. **Check:** admin-editable cap (hard rule 8).
85. **No pre-ticked consent; consent text in the user's language; record time/version (DPDP).** Source: E-Commerce Rules 4(9) via https://www.mondaq.com/article/1844140/ccpas-guidelines-on-dark-patterns-an-overview. **Check:** consent record exists (decisions).
86. **Reply in the 24-hour WhatsApp window freely; outside it only approved templates.** Source: https://whatsappbusiness.com/hi/policy/. **Check:** template list per event.

## 14. Workshop / service booking

87. **Location first, then price/time.** Show verified workshops near me, with distance, rating, next slot. Source: our flow; Baymard "show lowest full cost near the buy section" applies to services too. **Check:** `/workshops` starts with "What does your vehicle need?" (good).
88. **State cost honestly: "Cost after inspection" is acceptable only with a typical range or "estimate before any work".** Source: Baymard total-cost finding. **Check:** every service says "Cost after inspection" — add a typical range where known.
89. **Pick-a-service as a short list with common choices first, "Not sure? Describe the problem" as the escape.** Source: Baymard "symptom searches" (37% fail). https://baymard.com/blog/ecommerce-search-query-types. **Check:** yes, present.
90. **Show what is included, usual time, and "you approve every line".** Source: trust principle. **Check:** present, strong point.
91. **Allow booking with a phone number only.** Source: guest checkout logic (Baymard) — our deferred item. **Check:** noted in memory as deferred; raise it.

---

## Top 15 gaps to check on mechdost.com

Verdicts are from the fetched HTML of `/`, `/shop`, `/shop/motul-8000-perfomax-5w-40`, `/workshops`, `/cart`, `/hi`, `/hi/shop` on 2026-12-20. No logins, forms or orders. ✅ follow · ⚠️ partly · ❌ not followed · ❓ could not verify.

| #   | Rule                                                           | Verdict | Evidence                                                                                                                                                                     |
| --- | -------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Vehicle picker at the top that filters parts and drives "fits" | ❌      | No "select your vehicle" on `/` or `/shop`; only a "Kind of vehicle" segment (Two-wheeler 305 …) and a "My Vehicles" nav link.                                               |
| 2   | Fitment verdict on PDP and list                                | ⚠️      | PDP: "Not sure it fits? Our team checks fitment before dispatch." and "Suitable for Car & SUV". List: "Fitment not listed" on some cards. Honest, but no per-vehicle yes/no. |
| 3   | Total cost incl. delivery near the buy button                  | ⚠️      | PDP: "Price includes GST. Delivery is calculated at checkout." No delivery fee or PIN box.                                                                                   |
| 4   | Delivery date, not days; PIN check on PDP                      | ⚠️      | "Delivery in 1 day in selected Raipur PIN codes"; SKF items "Ships after confirmation, usually 2–4 days". No date, no PIN input in HTML.                                     |
| 5   | Full filters and sorts                                         | ❌      | `/shop` has category, vehicle kind, sort (Popular, price low/high). No brand, price range, rating, newest, in-stock, no "Clear". ❓ client-side controls may add more.       |
| 6   | Payment methods shown before checkout                          | ⚠️      | `/cart` says "Pay online or cash on delivery." PDP has no UPI/COD/Razorpay or COD limit line.                                                                                |
| 7   | Return/fault policy on PDP                                     | ✅      | "No returns or exchanges. Faulty parts are handled by our support team. Read the policy." Add "replace or refund" wording.                                                   |
| 8   | Price block (MRP, saving, per unit, GST)                       | ✅      | "₹2,911 · MRP ₹3,639 · Save 20% · ₹831.71 per litre · Price includes GST" + "Price history".                                                                                 |
| 9   | Reviews and social proof                                       | ⚠️      | "No reviews yet" with how to review. Honest; no substitute trust line (genuine, bill, rating of brand).                                                                      |
| 10  | Images: 3–5 per product with zoom                              | ❓      | 9 `<img>` on the PDP, 8 lazy; cannot tell how many belong to the product gallery vs cards.                                                                                   |
| 11  | Hindi parity and switch visibility                             | ✅/⚠️   | `/hi` and `/hi/shop` are in Hindi (only brands/units in Latin). The language switch ("हिंदी") sits in the footer, not the header.                                             |
| 12  | Human help in reach                                            | ✅      | "Contact support on WhatsApp" and "Call us" in a panel on every page.                                                                                                        |
| 13  | Opt-in for WhatsApp updates and soft prompt                    | ❓      | Not visible without checkout/account. Privacy choice banner appears on first load (analytics only).                                                                          |
| 14  | Search quality (part no., Hindi, no-results help)              | ❓      | Search is client-side; not tested. Test list in rules 19–24.                                                                                                                 |
| 15  | Guest checkout / phone-only booking                            | ❓      | Cannot verify without a checkout; booking without sign-up is deferred (memory). Sign-in link is in the header.                                                               |

Also seen: no auto-rotating carousel in HTML (✅); structured data on PDP (Product/Offer/Breadcrumb) and FAQ on home (✅); `/shop` has no JSON-LD (list pages don't need it); no `hreflang` tags found in the HTML (SEO gap for en/hi, not UX).

## Top 5 changes (impact vs effort)

1. **Vehicle picker + "Fits / Check fit" badge** — one saved vehicle drives list, PDP, search and cart. Biggest conversion and trust lever for parts. **Effort: L** (needs fitment data; start with the vehicle catalogue + brand-level rules, show "Check fit" otherwise).
2. **Delivery & total-cost line on the PDP and cart** — PIN box, estimated date, delivery fee or "Free", COD fee/limit, UPI/COD badges. Targets the #1 abandonment cause. **Effort: M**.
3. **Filter/sort upgrade on `/shop`** — brand, price range, spec filters (grade, capacity, size), in-stock, newest, applied-filter chips with Clear all, mobile bottom-sheet. **Effort: M**.
4. **WhatsApp opt-in + soft-ask flow** — unticked box at checkout, a calm card on the order page, per-category toggles, a frequency cap in admin. **Effort: S–M**.
5. **Search that survives real input** — part numbers, Hindi/Hinglish, misspellings, and a no-results page with "Ask on WhatsApp". **Effort: M** (Meilisearch is planned; synonyms + a no-results block are S now).

## What this research did not cover

Shopify Polaris and Amazon/Flipkart UI documentation (no usable public checkout guidance found); NN/g's trust article (page not found); Baymard's paywalled guideline text (we used headline benchmarks); direct India-specific Baymard notes (none exist); causal data for "fits your vehicle" conversion (none found). Indian COD/UPI numbers are vendor reports and conflict by 10×, depending on whether they count orders or value. Re-run the live checks after the next release.
