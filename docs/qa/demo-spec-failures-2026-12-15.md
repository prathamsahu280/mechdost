# Demo spec failures shared by main and admin-b-ship (2026-12-15)

These demo end-to-end tests fail on a fresh demo build of origin/main 6269cbbf2 and on admin-b-ship, with the same title, so the admin Option B branch did not cause them. They are a separate clean-up. Run: desktop project, retries 1, timeout 90 s, one worker (`docs/qa/demo-compare/`). Totals on main: 750 tests, 590 passed, 84 failed, 5 flaky, 71 skipped.

## compare-ui.spec.ts (31)

Likely cause: Compare tray and compare checkbox on shop cards (storefront compare feature, geometry and axe rules); fails on main with the same titles, so a storefront change on main, not admin.

- Hindi cards with another category in the tray > nothing outside its card in Hindi at 1280 px
- Hindi cards with another category in the tray > nothing outside its card in Hindi at 1920 px
- Hindi cards with another category in the tray > nothing outside its card in Hindi at 390 px
- Hindi cards with another category in the tray > nothing outside its card in Hindi at 560 px
- Tab can leave the question; Escape anywhere keeps the list and returns focus
- a question does not survive leaving the page
- another category asks once in the tray; "Start new" updates every card
- axe passes on /shop with the tray and its question open (dark)
- axe passes on /shop with the tray and its question open (light)
- cards with another category in the tray > no inline message and nothing outside its card at 1280 px
- cards with another category in the tray > no inline message and nothing outside its card at 1920 px
- cards with another category in the tray > no inline message and nothing outside its card at 390 px
- cards with another category in the tray > no inline message and nothing outside its card at 480 px
- cards with another category in the tray > no inline message and nothing outside its card at 560 px
- cards with another category in the tray > no inline message and nothing outside its card at 760 px
- cards with another category in the tray > no inline message and nothing outside its card at 768 px
- compare checkbox on cards > Space toggles it; the focus ring shows; the box is in the brand colour (dark)
- compare checkbox on cards > Space toggles it; the focus ring shows; the box is in the brand colour (light)
- compare checkbox on cards > checkbox inside the card, clear of the price and the action row at 1024 px
- compare checkbox on cards > checkbox inside the card, clear of the price and the action row at 1280 px
- compare checkbox on cards > checkbox inside the card, clear of the price and the action row at 1920 px
- compare checkbox on cards > checkbox inside the card, clear of the price and the action row at 360 px
- compare checkbox on cards > checkbox inside the card, clear of the price and the action row at 390 px
- compare checkbox on cards > checkbox inside the card, clear of the price and the action row at 480 px
- compare checkbox on cards > checkbox inside the card, clear of the price and the action row at 560 px
- compare checkbox on cards > checkbox inside the card, clear of the price and the action row at 760 px
- the product page asks the same way
- the tray never sits under the assistant button > full list with its category at 360 px (en)
- the tray never sits under the assistant button > full list with its category at 360 px (hi)
- the tray never sits under the assistant button > full list with its category at 390 px (en)
- the tray never sits under the assistant button > full list with its category at 390 px (hi)

## cart-stepper-geometry.spec.ts (7)

Likely cause: Product card quantity stepper geometry at 480 to 1024 px and the cart-limit message (storefront card).

- a cart limit on a card is told in the tray, not inside the card
- card stepper geometry > − / 1 / + never overlap at 480 px
- card stepper geometry > − / 3 / + never overlap at 480 px
- card stepper geometry > − / 99 / + never overlap at 1024 px
- card stepper geometry > − / 99 / + never overlap at 480 px
- card stepper geometry > − / 99 / + never overlap at 760 px
- card stepper geometry > − / 99 / + never overlap at 768 px

## small-touches.spec.ts (6)

Likely cause: Saved tick, vehicle-added moment, My Garage (motion and copy; the founder rule bans ticks, so the specs are probably stale).

- 4A Saved: the profile Save button becomes a tick > reduced motion: the tick shows at once, nothing transitions
- 4A Saved: the profile Save button becomes a tick > switch on: tick and "Saved" for a moment, the name stays "Save", the status line says Saved
- 4C Vehicle added: the peak moment in My Garage > Escape also continues to the bay
- 4C Vehicle added: the peak moment in My Garage > reduced motion: the moment appears without animating
- 4C Vehicle added: the peak moment in My Garage > switch off: parked in the bay at once, as before
- 4C Vehicle added: the peak moment in My Garage > switch on: the moment, focus on the one action, then the bay as before

## ustaad-d.spec.ts (6)

Likely cause: Mechanic Network feed and social (demo data or copy).

- Ustaad feed and social (workstream D web) > Comments sheet: reply in one level, Escape closes and focus returns to Comment
- Ustaad feed and social (workstream D web) > Composer: a text post with a tag, then a fix log needs its fields; axe clean
- Ustaad feed and social (workstream D web) > Home: stories, feed cards of every kind, like and save toggle with counts; axe clean
- Ustaad feed and social (workstream D web) > Post, tag and profile pages; follow toggles; teaser is a generic card without the shell
- Ustaad feed and social (workstream D web) > Story viewer: pause, next, close; focus returns to the ring
- signed out during the staff preview, the teaser is "page not found" and names nothing

## ustaad-ce.spec.ts (3)

Likely cause: Mechanic Network Q&A threads (demo data or copy).

- Ustaad Q&A (workstream C) > Asker marks the best answer on their own question
- Ustaad Q&A (workstream C) > Safety note on a brake question; answer by text
- Ustaad Q&A (workstream C) > Thread: best answer first with parts, Listen, Helpful once; axe clean

## audit.spec.ts (2)

Likely cause: Internal link crawl and shop filter sync (storefront; likely new pages or catalogue data).

- every internal link on every page resolves
- shop filters stay in sync and never jump > chips, dropdown, URL and results always agree, without scrolling or reloading

## chrome-fit.spec.ts (2)

Likely cause: Privacy banner against the cart checkout button at 320 and 390 px (storefront chrome).

- privacy banner leaves the last controls reachable > the cart's checkout button scrolls clear of the banner at 320 px
- privacy banner leaves the last controls reachable > the cart's checkout button scrolls clear of the banner at 390 px

## cod-eligibility.spec.ts (2)

Likely cause: Customer checkout request panel focus and its Hindi variant (customer checkout).

- Hindi: the checkout line and the request panel are in Hindi
- everyone off: a normal customer asks, an admin approves, cash on delivery is offered

## compare.spec.ts (2)

Likely cause: Compare tray floating and one-category rule (storefront compare).

- one category at a time: a battery starts a new comparison
- the compare tray floats in view while scrolling the shop

## delivery-agents.spec.ts (2)

Likely cause: Shop-side Decision saved and Ask to deliver ourselves (shop portal).

- delivery agents (demo) > failed delivery → back to the shop with the return code → customer sees the refund
- delivery agents (demo) > shop marks ready for pickup and asks to deliver itself; admin approves

## qa-regressions.spec.ts (2)

Likely cause: Lifecycle 5 admin and shop home for delivered orders; saved vehicle edit (customer account).

- account: a saved vehicle can be edited, and cancelling changes nothing
- lifecycle 5: delivered orders have a home for the admin and the shop

## seller-onboarding.spec.ts (2)

Likely cause: Shop portal prices and agreement accept (shop portal cards).

- seller agreement > the admin publishes the agreement and the shop accepts the current version
- shop prices > prices wait for approval; approved goes on sale, a rejected change takes it off sale

## consent.spec.ts (1)

Likely cause: Banner link to the privacy notice in both languages (copy or link target changed).

- the banner links to the privacy notice, in both languages

## order-lifecycle-navigation.spec.ts (1)

Likely cause: Lifecycle navigation by every role, first test: times out at the shop Confirm delivery step (shop portal).

- order lifecycle, navigated by every role > placed → offered → accepted → packed → out for delivery → delivered

## refunds-page.spec.ts (1)

Likely cause: Axe colour contrast on the hovered customer account bar link (nav-links).

- is in the account bar and the account menu, and is clean in Hindi

## roles.spec.ts (1)

Likely cause: Customer account: no My vehicles link after sign-in (landing changed 2026-12-02).

- account (spec 01) > vehicles and addresses can be added, made default and removed
