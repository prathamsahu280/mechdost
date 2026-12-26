# MechDost design system (extracted from the concept site)

> **2026-11-01 updates** (decisions.md "Web shell, design direction and demo"): the concept defines the theme; layouts may improve. Source of truth for values is `packages/ui/src/tokens.css` (Tailwind v4 `@theme`), contrast-tested in light and dark by `apps/web/test/tokens.test.ts`.
>
> - Text colour token is `ink`; `navy` is the brand dark surface (hero, announcement bar). Accessible adjustments: button `#d2461a`, muted `#5a6a7d`, link text `#bf3c12`, form borders `#7f8ea0`.
> - Dark theme: bg `#0a1424`, surface `#101d31`, ink `#e8eef5`, muted `#a3b3c7`, accent-soft `#3a1f14`/`#ffb38f`, focus `#ff8b59`; follows the device (`prefers-color-scheme`, live) until the visitor chooses; an explicit choice (`mechdost-theme`, toggle in the account menu when signed in and the footer) always wins (decisions 2026-11-27 night).
> - Breakpoints: `tab` 760px (grids), `nav` 1024px (full nav vs bottom tab bar).
> - Motion tokens: `--ease-out-soft`, `--duration-fast` 150ms, `--duration-base` 220ms, `--duration-slow` 420ms; utilities `animate-page-in`, `reveal`, `skeleton`, `press`; all disabled under reduced motion.
> - Product artwork: category illustration tiles until catalogue photos exist; floating assistant button bottom-right.

Source: `style.css`, `premium.css`, `simple.css`, `service-hub.css`, `service-workshop.css`, `launch.css`, `launch-refinements.css`, `admin.css`, `member.css` (copies in `concept/source/`). Screenshots in `screenshots/concept/` (desktop 1440, mobile 390).

## Fonts

- Headings: **Manrope** 600–800 (h1 800, letter-spacing −2.8px desktop; h2 800, −1.2px).
- Body/UI: **DM Sans** 400–700. Base 13–15px; helper text 10–12px; eyebrows 9–10px uppercase, letter-spacing 1.5–2px, bold.
- Admin/account pages in the concept used Arial; the rebuild uses Manrope + DM Sans everywhere.
- Load with `next/font` (swap). Hindi: Noto Sans Devanagari 400, 600, 700; until it arrives the device's Hindi font shows at the same width (`app/[locale]/hindi-font.css`; spec 16 "Hindi font without a jump").

## Colour tokens

| Token            | Value                                                                   | Use                                                                            |
| ---------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `--navy`         | `#101f34` (admin `#14263e`, member `#14243c`)                           | Headings, hero/discovery panels, primary dark surfaces, mobile tab active text |
| `--accent`       | `#ea5728` (buttons `#e65325`, logo `#e65a2b`)                           | Primary buttons, links, active tab underline, logo mark                        |
| `--accent-light` | `#ff8b59` / `#ffb99c` / `#ffad87`                                       | Hero `em`, eyebrows on dark, dots                                              |
| `--accent-soft`  | `#fff0e9` bg + `#bf3c12` text                                           | Current nav item, active booking step                                          |
| `--line`         | `#e4e8ee` (cards `#e1e5ec`, inputs `#cad6e3`)                           | Borders                                                                        |
| `--muted`        | `#657487` (also `#607185`, `#62738a`)                                   | Secondary text                                                                 |
| `--bg`           | `#f7f8fa` (admin `#f4f6f9`, member `#f5f7fa`)                           | Page background                                                                |
| `--surface`      | `#ffffff`                                                               | Cards, header, footer                                                          |
| `--surface-alt`  | `#eaf0f4` / `#eef3f7` / `#f1f5f8`                                       | Service intro band, tiles, callouts                                            |
| `--success`      | bg `#e8f5ed` text `#14683c` (tags `#eaf3ed`/`#285b3c`)                  | Status badges                                                                  |
| `--warning`      | bg `#fff3df` border `#efdbb5` text `#674e2d`                            | Hub notice                                                                     |
| `--private`      | bg `#fff5e9` text `#785128`                                             | Admin "private note" callouts                                                  |
| `--banner`       | bg `#fff1e8` border `#ffd9c2`                                           | Account banners                                                                |
| `--error`        | `#b42318` / `#a73419` / `#9a2d20`                                       | Form errors                                                                    |
| `--whatsapp`     | `#167b42` on `#eff8f2`                                                  | WhatsApp block                                                                 |
| Sidebar          | bg `#14263e`, text `#c2cede`, active `#263d58` + 3px accent left border | Admin/partner sidebar                                                          |

## Shape, depth, motion

- Radii: hero 24px (18 mobile); cards 14–16px; tiles 12–15px; buttons 9px; dialogs 18px; inputs 7–8px; pills 20–25px.
- Shadows: cards `0 4px 16px #101f3405`; hover `translateY(-4px/-5px)` + `0 16px 28px #101f3410`; dialog `0 20px 80px #102a4150`; header `0 2px 16px #101f3407`.
- Transitions 0.2s; respect `prefers-reduced-motion` (concept disables all transitions).
- Focus ring: `3px solid #e65325`, offset 3–4px, for buttons, links, tabs, cards and check/radio labels. **Text fields are the exception (founder 2026-12-10, updated 2026-12-13: no outline, no ring, but the border turns ink, "the orange highlight thing thats there on the input boxes please remove it from everywhere"):** input (not check, radio, range, file, colour, buttons), textarea, select and the combobox/searchbox/textbox roles draw no outline at all; focus shows as the field's own **border colour turning `--color-focus-field`** (one global rule in `globals.css`, not on `aria-invalid` fields, which keep their red border; a field with no border of its own sits in a `data-focus-host` wrapper that changes its border or an inset bottom line on `focus-within`; token `#101f34` light, `#e8eef5` dark; 3:1 or better on field and page, pinned by `tokens.test.ts` and `field-focus-neutral.test.ts`). The assistant's pill keeps its ink border. Error state stays a red border. Do not put `focus-visible:outline-focus` on a field.
- Focus never gets lost or hidden (2026-11-03, web-design-guidelines review): an inline disclosure whose trigger is replaced (cancel order/booking, block/lift a customer) uses `useDisclosureFocus` (`apps/web/src/lib/use-disclosure-focus.ts`): focus moves to its first field on open and back to the trigger on close; when the form closes the whole flow, focus moves to the outcome panel (`tabIndex=-1`, `role="status"`). Fixed bottom UI reserves `scroll-padding-bottom` (tab bar 76px, plus 13rem while the privacy banner is open), so a focused element is never fully hidden (WCAG 2.4.11). A reopened privacy banner returns focus to "Privacy choices".

## Layout and chrome

- `main` max 1600px, 5% side gutters (hero 3%). Section padding 55–65px desktop, 35–40px mobile.
- **Announcement bar** (navy, 9–10px letter-spaced): "MECHDOST · Product orders by confirmation · Workshop requests in Raipur" → becomes city-aware.
- **Header** _(superseded 2026-11-23 by "Site chrome v4" below)_ sticky white: brand (the MechDost logo SVG, see "Logo" below, + small "YOUR AUTOMOTIVE CONNECTION" tagline; replaced the `m↗` text mark 2026-11-16), nav links 13px/700 with 8px radius and `--accent-soft` current state: Home · Shop Products · Find Workshops · My Vehicles; "Account" text button; Cart pill (`#edf2f7`, count in accent).
- **Mobile (<760px)** _(superseded 2026-11-23: floating dock, see "Site chrome v4")_: nav hidden; fixed bottom tab bar (Home ⌂ / Shop ▦ / Find Workshops ⚙ / My Vehicles ◉), 21px icons, 9px labels, active `--accent-soft`; body padding-bottom 76px; `env(safe-area-inset-bottom)`.
- **Hero**: navy rounded panel, two columns (copy / imagery), eyebrow in `--accent-light`, h1 clamp(40px,4.8vw,70px) with `em` in `#ff8b59`, white search box with accent icon button, image label chip, rotated bike inset card with 6px white border.
- **Category tiles**: 6-up (3 tablet, 2 mobile), white 15px radius, 35px accent icon, label.
- **Product card**: white, 16px radius, 170–190px `object-fit: contain` image, `CATEGORY · BRAND` small caps, name 17–19px, spec, "From ₹x" 22–23px, `<details>` "Specification & fitment", "View product details", full-width accent "Add to Cart".
  - **Card foot (user ruling 2026-11-15):** secondary choices as a labelled checkbox on their own line ("☐ Compare", brand-coloured box via `accent-color`, ≥ 44 px label), then the action row with only the primary action ("Add to cart" or the stepper) at full width. Cards in a row are equally tall and nothing leaves the card. **No status or error text inside a card**: list-level questions and limits go to the shared floating surface (the compare tray), once, and every card follows one shared store.
  - **Quantity stepper:** same height as the button it replaces (outline drawn inside the box), 44 px − / + with an inset hover face, the count owns the middle and clips; words beside the number only when they fit.
- **Floating trays that ask:** a question about a floating list (e.g. "Start a new comparison with Batteries?") opens inside that tray, above its bar — not a modal, never stacked on another dialog. Title `h2`, primary + secondary button, Escape = the safe answer, focus moves in and back to the control that asked, the outcome is announced (one live region). Notices (list full, not saved, cart limits from cards) use the same surface with **OK**. One floating thing at a time: the assistant button steps aside while the tray asks; the tray never sits under it or under the privacy banner (measured heights `--consent-h`, `--tray-h`, also used for scroll padding).
- **Icon-only buttons** (where one is unavoidable): an accessible name with the visible word inside it, and the word as a tooltip on hover and keyboard focus. Prefer a visible word or a labelled checkbox for secondary card actions (ruling 2026-11-15).
- **Hot-path islands:** controls repeated on every card (add to cart, stepper, compare) keep their styles in `globals.css` component classes, not long class strings, to stay within the JS budget.
- **Comparison columns:** fixed slots per column (artwork ≤ 13rem wide, rating line, saving line — kept when empty — then the action at the foot), so every column's pieces line up.
- **Service hub**: two-column heading with 230px rounded photo; tabs with 3px accent underline; mode toggle (navy active); amber notice; 4-field search card; results list + sticky map card (`#e9f0f5`, 16px radius, 350px map); promise strip (3 columns).
- **Steps/progress**: `.booking-progress` pills (active `--accent-soft`); `.care-progress` chips (done `#d6f1df/#145733`); `.sd-progress` chips (done navy).
- **Dialog**: `min(600px,94vw)` (member 800px), 18px radius, head with 33px round close button; body forms grid gap 13px; `.help` 10px muted.
- **Toast**: fixed bottom centre, navy, 6px radius, 3.5 s.
- **Admin/partner shell**: 80px white header; 240px navy sidebar; main padding 40px 5%; h1 38px −1.3px; stat cards 3-up (34px numbers); white 14px panels 24px padding; tables 12px with `#edf2f7` headers; badges 6px radius; buttons 8px radius.

## Logo (2026-11-16, Q172)

- Files in `apps/web/public/brand/`: `mechdost-logo.svg` (light backgrounds), `mechdost-logo-dark.svg` (navy parts near-white), `mechdost-mark.svg` / `mechdost-mark-dark.svg` (the "D" with wrench and smile only), `favicon.svg`, `icons/*.png` (apple-touch 180, PWA 192/512 and maskable, favicon 32, email logo, share image), `source/logo-source.jpeg` (original). Regenerate PNGs with `node apps/web/scripts/make-brand-icons.mjs`.
- **Brand-asset colours (not UI tokens):** navy `#092349`, orange `#f67411`, dark-theme navy replacement `#f4f7fb`. The site accent stays `#ea5728` (decisions 2026-11-16).
- Header and footer: `BrandMark` (`components/site/header.tsx`) renders both artworks with width/height 160x29 (ratio 5.53:1), shown 26 px tall (header from 640 px: 30 px; footer: 26 px), width auto, inside a 44 px link (v4 chrome 2026-11-23: no tagline under the logo any more); CSS swaps light/dark. Alt text "MechDost" in both languages.
- Clear space: at least the height of the "D" counter's smile around the logo; do not recolour, stretch or add effects.

### QR codes (2026-12-24, decisions "Printed QR codes")

- Code: every part in the logo navy `#092349` on a plain white panel; no orange, gradient or picture inside the panel; white edge 5 modules; corner squares are squares with soft corners (radius 1.5 modules at most).
- Logo in the middle only at error level H, on a white plate of one fifth of the width at most; small prints use a code without logo (level Q).
- Print: the smallest square 0.7 mm, matt, never scaled down by the printer. Around the code: Hindi first, one line that says what scanning gives, `mechdost.com` once, nothing that looks like a payment code.
- Files, looks and the print rules: `docs/design/brand-kit-2026-12-24/READ-ME.txt` (main checkout, not committed).

## Site chrome v4 (user-approved 2026-11-23: "looks good … build this and push it after its done")

Reference prototype: the approved standalone page `topbar-c-v4.html` (header, account menu, notifications, cart, search palette, footer, phone dock). Decision entry: decisions.md 2026-11-23. Built in `components/site/{header,nav-links,search-trigger,header-search,footer,mobile-tab-bar,nav-icons,theme-toggle,language-switcher}.tsx`, `components/auth/account-menu{,-panel}.tsx`, `components/commerce/cart-pill.tsx`, `components/notices/*`. Icons are lucide line icons (1.9 stroke, 17-20 px); **no emoji in the header, footer, dock or their menus**.

- **New tokens** (all three theme blocks, contrast-tested): `--color-chip` (the white nav chip; `#243752` in dark), `--color-cart` (navy `#101f34`; accent button `#d2461a` in dark), `--color-cart-badge` / `--color-cart-badge-text` (`#d2461a` on white text; white with `#b93d16` in dark), `--shadow-float` (the glass bar, menus and dock: a soft 30px shadow plus a 1px ring). The glass is `bg-surface/80` + `backdrop-blur-[14px] backdrop-saturate-150`, so it follows both themes without its own token.
- **Header (from 1024px):** the outer sticky `<header>` is 78px tall (fixed, so nothing reflows); inside is a floating bar, max 1320px, 64px tall, radius 20px, gap 14px. It shrinks to 56px / radius 16px over the first 48px of scroll (CSS scroll-driven animation `header-shrink`; none under reduced motion or in browsers without it). Logo 30px tall (26px on phones). Segmented nav on a `--color-pill` track (radius 14, padding 4): items 40px high, radius 10, 13.5px/700, icon 17px + label (icon only from 1024 to 1279px; the label stays the accessible name and the title). The current page is `bg-chip` with two soft shadows and the orange dashed "tread" (`.nav-chip-active::after`: 18x3px, 4px dash / 2px gap), an accent icon and `aria-current="page"`; the chip moves between items by a colour cross-fade (CSS only). Tools on the right: search pill (40px, `pill` fill, "Search parts…" and a `/` key hint from 1280px, icon only before that), bell, avatar button, cart button.
- **Avatar and account menu:** a 40px radius-12 gradient tile (navy-sidebar-active to navy) with the initial. It opens a 270px menu (radius 16, `shadow-float`, padding 8): name and phone, then Profile & security, My orders, My vehicles, Saved items (real sign-in only: the Saved section does not exist in the demo build, so the row is not shown there; portal roles get one "Open your portal" row instead), a rule, the Dark mode switch (`menuitemcheckbox`, 36x20 switch), the other language (its own `lang`, a full page load), a rule, and **Sign out** last, in `--color-error`. Rows are 44px. WAI-ARIA menu: focus goes to the first row on open, arrows, Home, End and typeahead move, Escape closes and returns focus to the avatar, Tab or an outside tap closes. Signed out: a "Sign in" button (pill fill, person icon). The separate header theme toggle and sign-out button are gone; dark mode also lives in the footer.
- **Notifications:** bell 40px; the panel is 360px wide (full width under the bar on phones), radius 16, rows with a 34px `accent-soft` icon tile (order, workshop or price family), title, body, time and a "New" tag for unread; "Mark all as read" in the accent text colour.
- **Cart button:** navy (accent in dark) 40px radius-12 button with the cart icon, the word "Cart" and a fixed 24px count badge (99+ capped; the size never changes with the count). Under 640px it is a plain 40px icon button with an 18px badge on its corner (hidden at zero).
- **Search palette (design A, founder 2026-12-03; decisions 2026-12-03):** one native modal `<dialog>` (top layer, page inert, no page scroll). From 1024px a centred 880px palette 96px from the top (radius 24, `shadow-dialog`, scrim `navy/50` with a 6px blur): a 76px field row (accent search icon, 24px Manrope field, `Esc` cap, 44px close), a grouped list (56px rows: 40px icon tile or product photo, bold title with matched words in `accent-soft`, a 13px muted line, the price on products, Enter glyph and a 3px accent bar on the highlighted row) beside a 320px live preview on `surface-alt` (large photo or 72px icon tile, title, line, price, a 48px accent button), key hints in a 48px footer. Under 1024px a full-height sheet: 48px back button, 52px field on `pill`, the list only, categories as 3-column tiles. Group headers 12.5px bold muted, never options. Motion from 1024px only (`search-pop` 0.26s, `search-fade` 0.2s), none under reduced motion. A lazy chunk (hover, focus, tap or `/`).
- **Phone (under 1024px):** a compact bar, 56px (logo, search icon, bell, cart icon, avatar), 10px from the edges. The 48px search icon opens the search palette as a **full-screen sheet** (founder 2026-12-02; replaces the inline field over the bar of 2026-11-27, which the privacy banner and the dock crowded); Close, Escape or Back closes it and focus returns to the icon. The **floating dock** replaces the bottom tab bar: 4 tabs in a glass bar (92% surface with a 16px blur, so the muted labels keep 4.5:1 over the navy hero; radius 22, padding 6, 12px above the safe area, inset 14px, max 576px), 52px tiles, a 20px icon over an 11px label, the current tab an `accent-soft` tile with `accent-soft-text`. Body bottom padding 92px.
- **Footer:** one rounded (24px) card: the top row is the help card (WhatsApp tint, WhatsApp and Call buttons, 44px) beside five columns (Shop, Vehicle care, Your account, For business, **For partners**). The partners column is a softly tinted panel (`bg-bg`, ring, radius 16, pulled up 14px) with three rows "Apply as a seller / workshop / mechanic", each with a 28px `accent-soft` icon tile (store, wrench, person), and "How partnering works" (`/partners`). Below a rule: the logo, the account note and the company details (operator, GSTIN, registered office, grievance officer) on the left, the language and dark-mode buttons on the right; then the policy links, Privacy choices, credits and the copyright line. Columns: 2-up on phones, 3-up from 760px, 5-up from 1100px.
- **Not carried over from the prototype:** the sliding indicator animation (a CSS cross-fade instead), the mini-cart popover (the cart button links to /cart), the "2 active" order hint in the menu, and the brand tagline under the logo.

## Copy to preserve (examples; full lists in `concept/*.md`)

- Home: "FOR EVERY DRIVE. EVERY RIDE." / "Automotive essentials. _Local vehicle care._" / "SHOP AUTOMOTIVE ESSENTIALS — What does your vehicle need?" / "CARS, BIKES & SCOOTERS — Know the work. Approve the cost." / steps "01 Tell us what you need · 02 Review the estimate · 03 Confirm the next step".
- Shop: "SHOP AUTOMOTIVE PRODUCTS · INDIA — Explore products. Across India." / "Check price & delivery for your area" / "CAN'T FIND YOUR PRODUCT? — Let us help you source it."
- Workshops: "MECHDOST VEHICLE CARE — A nearby workshop. A clear estimate." / promise strip "See the scope · Approve the expense · Keep your history".
- Partners: "FOR PARTNERS — Build your business with MechDost." / "Apply as a seller · Apply as a workshop · Apply as a mechanic".
- Service desk: "DIGITAL SERVICE DESK — Your requests. Your estimates & bills." / "Your service. Your approval."
- Discovery: "Your next vehicle. _Explore every possibility._" / "Explore. Compare. Find your next drive."
- Account: "YOUR MECHDOST ACCOUNT — Welcome back." / "A home for your vehicle care."
- Admin: "RESTRICTED ACCESS — Your catalogue. Your control." / "MECHDOST OPERATIONS".

## UX rules (from ui-ux-pro-max + concept)

- Contrast ≥ 4.5:1; visible labels (no placeholder-only); errors next to fields; 44×44px touch targets; step indicators on multi-step flows; loading → success/error feedback on every submit; stable skeletons (no flashing spinners); bottom nav ≤ 5 items; predictable back; deep links for every order/request.
- Images: AVIF/WebP with srcset and exact `sizes`; width/height always; lazy below the fold; `priority` only on the hero; reserve space (CLS < 0.1).
- Charts (admin): bullet/KPI tiles for targets; label every range with text, never colour alone; legends + tooltips; keyboard focus reveals the same detail as hover.
- Product-type guidance: booking apps → trust blue/available green/booked grey states; marketplaces → category colours + success green; keep motion subtle (micro-interactions only).
- **No page feels like a reload (user 2026-11-16, decisions same date):** internal moves never reload the document; shared frames (portal side bars, account menu, tabs) stay mounted in a layout and only the changing part swaps; no jump to the top when switching sections; instant click feedback without blanking the frame; the change is announced. **Every opened form or panel can be closed** (Cancel, Escape, focus back to the opener).

## Additions 2026-11-01 (see decisions)

- **Surfaces (light, superseded by "Site-wide light lift (V9)" below):** page `#edf1f5`, alt surface `#e2e8ef`, card border `#d3dbe5`, layered card shadow; cards are always white on the tinted page.
- **Rating stars:** `--color-star` for the glyph only; the number beside it uses `ink`.
- **Product artwork:** blueprint plate (`.blueprint` utility) — navy, accent glow, 18px grid; brand chip top-left, SKU bottom-right.
- **Emoji:** _superseded 2026-12-02: no emoji as icons anywhere, see "Icons (2026-12-02)" below._ (Was: decorative emoji from `lib/emoji.ts`, deleted; retired from the chrome on 2026-11-23, from tiles, chips, empty states and policies on 2026-12-02.)
- **Map pins:** 32px teardrop in `accent-button` with a white 2.5px ring and a white line wrench (house for the address pin; `lib/map-glyph.ts`, 2026-12-02); selected = navy + accent halo + 1.22 scale; name tooltip in navy. Popups use surface/ink tokens and the accent "View & book" button.
- **Empty states (2026-11-01; icon 2026-12-02):** an icon tile (account lists 44px `md`, cart 80px `xl`, accent tone), one sentence in `muted`, one next action (`accent-soft-text` link or the primary button). Secondary shortcuts use quiet pill links. Account list empty cards use a dashed `line-card` border to read as "nothing here yet" rather than content.
- **Footer (2026-11-01):** help card + 4 link columns (2-up on phones, 4-up from 760px); column titles `ink` 14px extra-bold; links `muted` → `ink` on hover, 44px rows; legal row under a `line` rule with operator, GSTIN and registered office. **Policy row (2026-11-04):** the five policy pages (company & contact, privacy, delivery & payment, returns, workshop bookings) as a `nav` list under the legal block, `muted` → `ink` on hover, 44px targets; policy pages share `PolicySections` (one card per section with a 44px slate icon tile, the icon picked per section by the admin, 2026-12-02).
- **Coins (2026-11-01):** balance hero on the `.blueprint` plate (lucide coins line icon in `accent-light`, 44px Manrope number); coin lines in summaries use `success` with a minus sign; "no cash value" always stated near the balance.
- **Delivery code (2026-11-01):** customer card with a 2px `accent-button` border on `accent-soft`, 40px Manrope digits with wide tracking, safety line in `muted`; shop entry is a 4-digit numeric field beside the primary "Confirm delivery" button.
- **Partner status pills (2026-11-01):** Active `success-bg/success`, Paused `warning-bg/warning`, Suspended `pill/error`; paused banners use `warning-bg`, the suspended portal lock uses a card with an `error` border and the reason.
- **Policy notes (2026-11-01):** "No returns or exchanges" notes use `warning-bg/warning` with a bold lead and a link to `/policies/returns`.

## Hindi content (2026-11-02, CLAUDE.md hard rule 10)

User (2026-11-02, on `/hi/workshops`): "its in hindi but i still see quite some stuff in english … it shouldnt happen anywhere". On `/hi` **nothing user-visible is English** — UI copy, content data (products, workshops, services, shops, localities, company facts) and map labels.

- **Stays in Latin script:** brand and model names (Castrol, Exide, Shell Helix, "Activ 4T 20W40", XLTZ4A; vehicle makes/models such as Honda Activa, Maruti Suzuki Swift VXi); units and technical tokens (ml, km, kg, cc, psi, 20W40, 2W/4W, EV, AC, GST, GSTIN, PIN, OTP, UPI, MRP, SKU, SMS, SUV, OEM, API, JASO, SAE, ISI, VRLA, AGM, TPE); codes (MD-…, SR-…, REQ-…, QT-…, PA-…, SKUs, phone numbers, delivery codes); the brand **MechDost** (and WhatsApp); text people typed (reviews, chat messages, names, addresses, notes, staff reasons).
- **Transliterated:** business names (workshops, shops, the operator: "शंकर नगर ऑटो हब", "शौर्य इंटीग्रेटेड सर्विसेज़ प्राइवेट लिमिटेड") and localities ("शंकर नगर", "रायपुर"). Invoices and filings keep the registered English form.
- **Tone:** natural, simple Hindi as Indian shopping apps write it; common loanwords in Devanagari are preferred over textbook Hindi ("सर्विस", "इंजन ऑयल", "बैटरी", "पिकअप", "फ़िटिंग"). Durations in Hindi units ("30–60 मिनट", "2–3 घंटे"); weekdays short ("सोम–शनि").
- **Markup:** user-typed text carries `data-user-content`; text deliberately in another language carries `lang="en"` (language switcher, the English column of admin bilingual editors). Nothing else is exempt.
- **Allowlist:** `apps/web/test/hindi-allowlist.ts` is the single list (brands from the catalogue, product/vehicle models, technical tokens, photo-credit and map-data proper names, seeded people's names). Tokens with a digit and UPPER-CASE hyphenated codes are ignored by construction. Never add a generic English word to it — translate instead.
- **Map labels:** place/road/POI labels prefer `name:hi`, then the local OSM `name` (road refs such as NH30 are codes). Devanagari is drawn by the browser (MapLibre ≥ 6.15), no extra glyphs.
- **Gate:** `apps/web/e2e/real/hindi-coverage.api.ts` opens every `/hi` page of the build customers get (guest, customer, partner portals, Mechanic Network, admin; the list is `hindi-pages.ts` beside it), except My Vehicles and the delivery portal, with Hindi records and fails on English words, one test a page; `e2e/hindi-coverage.spec.ts` does the same on demo data, those two included, until demo mode is gone; `test/content-i18n.test.ts` and `test/map-styles.test.ts` cover the data overlays and map labels.

### Switch (2026-11-03)

On/off settings (admin Notifications) use a native checkbox with `role="switch"` and a visible text label. The track is 48×28 px, using `--color-line` when off and `--color-accent-button` when on. The thumb is white with a shadow. Focus uses the `--color-focus` outline on the visible track. A short "On / Off" text sits next to it, so state is never shown by colour alone. The whole label is the tap target (≥ 44 px).

### Privacy choice banner (2026-11-03)

Card (`rounded-card`, `border-line`, `bg-surface`, `shadow-dialog`) fixed above the mobile tab bar (full width with an 8 px inset) or bottom-right on desktop (max 28 rem). Heading 15 px Manrope extra-bold, body `text-sm text-muted`, then **two equal buttons** side by side (`border-ink`, `text-ink`, same size; never one filled and one quiet). Not a modal and never auto-dismissed. While it is open the page reserves its height at the bottom (`html[data-consent-open] body`, so every last control scrolls clear) and the floating assistant button is hidden (decision 2026-11-30, which replaced "rides just above it"); an open assistant sheet stands on top of the banner from 640 px (2026-12-02). Reopened from "Privacy choices" in the footer's legal area. Copy in `consent.*` (en/hi).

### Floating assistant button and forms (2026-11-16)

The "Ask MechDost" button steps aside (hidden, CSS only) on pages whose form has prices or controls along the right edge: mark the form `data-launcher-avoid`. Same family as the consent banner and compare tray rules: one floating thing at a time, and none over a price or a control.

On phones (under 1024 px) the button also hides while a form field in `main` has keyboard focus (CSS `:has(...:focus-visible)`), and for the whole page on a form marked `data-launcher-avoid-phone` (the roadside request form, whose cards run to the right edge; QA 2026-11-24). Not a JS observer (the button is in every first load) and not a right gutter (68 px of a 390 px screen). Audit row `RSA-FLOAT` checks it at 390 px.

### Page end: bottom room only for what is really there (2026-12-03)

Every page ends with room for the fixed things at the bottom of the window, and for nothing else (founder 2026-12-03,
/ustaad: "when we reach the end of the page it still scrolls extra so that the sidebar goes up"):

- **Where the "Ask MechDost" button is rendered** (the storefront, every page outside the portals): the button's safe
  zone, phones 144 px + safe area, from 1024 px 80 px (Q-LAUNCH-1 B).
- **Where it is not** (Mechanic Network, partner and admin portals, My Garage: `isPortalPath`): no safe zone. A portal
  with its own phone dock keeps the dock's height + 8 px (Mechanic Network 72 px + safe area, partner tab bar
  `--partner-tabbar-h` + 8 px); from 1024 px nothing. Keyed on the button's presence in the server HTML
  (`html:not(:has(.assistant-launcher)) body`, globals.css), so no flash and no JS.
- **Sticky side rails** keep their column to the page end (a section's own padding of up to 56 px is accepted): a
  shell's bottom padding goes in the content column, never
  under the grid, or the rail is pushed up at the end on any window shorter than rail + offset + that padding.
- **Bottom-sticky bars** at the end of a page rest where they rode (the Mechanic Network join bar: 72 px on phones,
  16 px from 1024 px), with no spacer under them.

The state audit's `pageend` check (`e2e/state-audit/page-end.ts`, on every row) enforces all three.

### "Ask MechDost" chat sheet (2026-12-02, founder: "smooth asf animation and better design")

`components/assistant/assistant-panel.tsx` + `.assistant-sheet` in `globals.css`. Non-modal dialog from 640 px, modal on phones (see Stacking below); Esc and the close button close it, focus returns to the launcher.

- **Geometry.** From 640 px: anchored bottom-right where the launcher sits (24 px from the edges from 1024 px, 16 px below), **408 px** wide (`min(408px, 100vw - 2rem)`), `min(680px, 100dvh - bottom - header)` tall (header allowance 124 px from 1024 px, 112 px below), never shorter than 18 rem unless the window is. While the privacy choice is open the sheet's bottom rises by `--consent-h` and it gets shorter: it stands **on top of** the banner, neither covers the other. Phones (< 640 px, founder 2026-12-02 "you don't need to make the chatbot full screen"): a **bottom sheet of 78 % of the screen** (`min(78dvh, visible height - 8 px)`) with rounded top corners and a **grab handle** (42 × 5 px, white 45 % on the navy header) over the page **dimmed but visible** (`bg-navy/55`, the same dim as the network sheets); a tap on the dim area or a drag down of more than 80 px (or a fast flick, ≥ 24 px at ≥ 0.5 px/ms) on the handle or header closes it; under the threshold it springs back, a cancelled pointer never closes (the close button and Esc stay; 2026-12-03). It stands on the on-screen keyboard (`--as-kb`) and, while the keyboard is up, grows to the visible area above it (`--as-vvh`), so the composer is never covered; safe-area padding under the composer. It covers the tab bar and, if open, the banner (Q-ASSIST-UI-1). Stacking: launcher and welcome card `z-40` < banner `z-50` < sheet `z-[55]` < header search palette and undo toast `z-[60]` (a modal search or an undo offer stays on top). Phones: modal (`aria-modal`, the page behind `inert`) and focus goes to the conversation, not the input, so the keyboard does not rise over the starter questions; from 640 px non-modal with focus in the input. **Touch screens (`pointer: coarse`, any width, founder 2026-12-03):** the input is never focused for the person — not on open, not after an answer, a 👍/👎, a chip or a Retry; after a send the input is left so the keyboard closes and the answer has the sheet; focus rests on the conversation log. Only a tap on the field opens the keyboard. Mouse and keyboard keep the input after a send. **Input focus indicator:** no orange ring on the chat input (it was drawn over the send button); the pill's border turns ink and doubles inside the pill (`.assistant-field`, inset box-shadow, far above 3:1 in both themes). Every other control keeps the one focus ring.
- **Anatomy.** Navy header: 40 px avatar, title (one line, truncates), subtitle as the one-line status (`assistant.subtitle`, kept ≤ 45 characters in English). Message area on `surface-alt`: assistant bubbles `surface` + `line-card` border + `shadow-lift`, 18 px radius with an 8 px (`radius-input`) corner at the avatar, a 28 px avatar once per run; user bubbles `accent-button` + white, corner at the right. "Quick answer" is an `accent-soft` tag; result cards have an icon tile per kind (product, workshop, order, service), title, subtitle and a chevron; the WhatsApp hand-off is a navy pill; thumbs sit on a hairline under the answer. Before the first question the **starter questions** fill the panel as full-width rows with a chevron (top-aligned from 640 px, next to the composer on phones); afterwards they come back as wrapping chips only under the built-in "try a suggestion" answer. Composer: the form is the pill (input border, `surface-alt`); the 44 px field (16 px text on phones so iOS does not zoom) and the round 44 px send button sit side by side inside it, never one over the other (state audit overlap rule); send is disabled until there is text; the automated-answers note under it.
- **Motion (WAAPI + CSS, transform and opacity only, no library).** Open: scale 0.9 → 1 and 16 px rise from the launcher corner on the `--ease-spring-snappy` curve (420 ms) with a 200 ms fade; phones slide up 340 ms. Close: 170 ms (phones 220 ms), accelerating, kept on its last frame until `hidden` lands. Messages rise 8 px in 260 ms; the typing dots bob in turn. `prefers-reduced-motion`: nothing moves, close is instant. The panel chunk is fetched when a pointer or focus reaches the launcher.

## Copy rules added 2026-11-22 (user)

- Customer copy never says an order goes through a shop or seller ("verified shop", "nearby shop", "Sold by", "shop accepted"); MechDost is the only named party. Shop wording stays in portals, admin, partner pages and the named legal exceptions (guard test `packages/shared/test/customer-copy.test.ts`).
- Coverage copy says Chhattisgarh (छत्तीसगढ़) through `{region}`; "Raipur" stays only as a fact (registered office, PIN checks, order codes, city data). The announcement bar reads "Workshop requests in Chhattisgarh".

### Portal scroll model (2026-11-24, user: "sometimes the sidebar goes down, sometimes the main site content ... in settings there are two of them")

One rule for every portal frame with a side bar (admin console, account area):

- **The page is the only vertical scroller.** Nothing inside a section scrolls in a box: no `max-h` + `overflow-y-auto` panes (lists, quote threads in admin, bulk previews). Tables that need it scroll sideways only. The one exception is a read-before-accept legal text box, marked `data-scroll="box"`.
- **The side bar** (from 1024 px) is `sticky top-24` under the site header with `max-h-[calc(100dvh-7rem)]` and `overflow-y-auto`: it never moves with the page and scrolls itself only when it is taller than the window (the real-sign-in admin bar has 23 sections). It carries `data-scroll="sidebar"`, which the UI audit's `scroll` check reads. The current item is brought into view inside the bar, never by scrolling the page. Focus rings inside it are inset so the bar's clipping never hides them.
- **No second sticky column.** The settings category list scrolls with the page (it used to stick as well, so two tall columns were stuck side by side and read as two scroll areas). The only other sticky element is the save bar at the foot.
- **Side bar content (admin):** sections grouped under headings Operations, Catalogue, People, Content, System (`lib/admin-nav-groups.ts`; the first group, Overview and Analytics, has no heading); one lucide line icon per section (18 px, stroke 1.9), no emoji; on phones the same list is a sideways strip with the headings hidden.

### Admin list pages (2026-12-14)

A converted admin list (Refunds, Support inbox, Roadside queue, Orders, Services, Partners, Catalogue products, Coins activity, Customers) reads top to bottom: sticky header (title, one line, count chips, ONE primary
button, More menu), the search and 3-4 filter chips (selected = accent-soft fill, never a tick; removable chips, Clear all, result count),
the table (status, identity, right-aligned numbers, age, kebab last; stacked cards under 760 px), and the row's detail in the right-hand side
panel with a sticky footer for the actions that decide the row. The primary header button only opens the first row's panel. Text fields
keep the ink focus border; no inline expansion, no stacked modals. A card whose detail is forms (Orders, Services) moves whole into the panel body; its
"cancel" and "reject" buttons sit in the sticky footer and open their forms in the body, one at a time. Side-by-side cards of different content (bar tiles, tables)
share rows through `.card-rows` with an explicit `--card-rows` (audit rule c-row-align); the admin shell's grid fills the window so the side rail ends with the page.
Catalogue rows carry a 48 px photo frame (`rounded-inset`, 1 px `line-card`, white, `object-contain`, `next/image` through the shop loader with `PHOTO_SIZES.thumb`;
an empty frame when there is no photo, the missing state is a word in the status cell and a chip). The search box of the filter bar may be a server search
(Customers: own id, label and placeholder, debounced, from 3 characters, not remembered). Money and coin columns are right-aligned; a name that is a person or
business stays in its own script (`data-user-content`). The admin shell keeps the bottom bar's height plus the safe area free under the last control on phones.

### Product card tools (2026-11-24, user: "the i button and heart button gets over the images")

The round ⓘ (quick details) and ♡ (save) buttons are no longer laid over the picture. They sit at the right end of the card's category line (`data-slot="card-tools"`), 40 px, with a line border instead of a shadow, and the category text takes the rest of the row (it wraps, never truncates). The picture is clean on every card (shop grid, related products, recommendations, home range). The row is 18 px taller than the old text-only category line; it is one of the card's eight shared grid rows, so cards in a row still line up. The UI audit's `offphoto` check fails if a tool button intersects the picture.

### WhatsApp wording (2026-11-24, user: "talk to real people on whatsapp doesnt sound as good")

Every control that opens a WhatsApp chat with MechDost says what it is for: "Contact support on WhatsApp" (Hindi: "WhatsApp पर सहायता से बात करें"). The trust strip reads "Contact support on WhatsApp / Chat with the MechDost team in English or Hindi". The footer button no longer repeats the number (the number is in the assistant note and the Company page); its screen-reader hint "Opens WhatsApp" stays after the visible words, so the accessible name always starts with the visible text (WCAG label-in-name). Admin-side WhatsApp wording (notifications) is unchanged.

### Settings workbench (2026-11-24)

Admin → Settings uses one pattern for any long settings page: a select (phones), pill tabs (tablet) or a side list (>= 1200 px) of categories; a search box; one white card per category holding divided rows (label 15 px bold, help `text-sm text-muted` of two lines at most with "More" for the rest, range/default 12 px, small `bg-pill` tags, control on the right from 760 px and below the text on phones); a sticky save bar (card with `shadow-float`, above the mobile tab bar) with the unsaved count, Discard and the single primary button. Controls: number input in a bordered group with the unit inside it (min 44 px high), the shared `Switch` (`components/ui/switch.tsx`, the 2026-11-03 switch above), a native `<dialog>` for the one confirm step. No new colours, fonts or radii. New settings categories are registry entries, not new layout.

### Roadside promotion (2026-11-24, user: "really hard to find")

Colours are existing tokens only. **Header item and tab:** siren icon (lucide `Siren`), `accent-soft` tile and `accent-soft-text` label when not current (a soft orange chip among the grey items); current uses the normal white chip / soft tile. The dock has five tabs (`grid-cols-5`, gap 2 px; inset 8 px, padding 4 px, no gap or tile padding so "Workshops" fits one line at 320 px) with one short word each; the fifth is "SOS" (hi "रोडसाइड"). Header labels show from 1440 px and never wrap (`whitespace-nowrap`; `not-sr-only` resets it, so "Sign in" has it too; nav tiles keep 10 px side padding so the logo is never squeezed), and the four main labels are the short tab words. **Home band** (`RoadsideBand`): `rounded-hero`, 1 px `accent/45` border on `accent-soft`, a 56 px `accent-button` tile with the white siren, `font-heading` 2xl title, body in `ink`, one primary `ButtonLink` (44 px); stacked under 760 px, a row from `tab`. **Card** (`RoadsideCard`, top of /workshops and above `/shop?q=` results for breakdown words): the same colours at `rounded-card`, a 44 px icon tile and one **outlined** 44 px link (`border-2 border-accent-button`, fills on hover), because those pages already have a primary action. Server components, no client JS.

### Size picker and "from" price (2026-11-24, user: sizes as variants)

A product sold in several sizes shows a **size picker** above the price: a "Size" legend, one line of help, then chips (`rounded-button`, 1 px `input-border`, 44 px high, 16 px side padding; the chosen chip `border-accent-button bg-accent-soft text-accent-soft-text`; focus uses the portal focus outline). They are native radios in one group (arrow keys move the choice). A size nobody can sell now has a **dashed** border, muted text and a second line "Out of stock" (or "Price on request" when it has no MRP); a size that fits the saved vehicle has a second line "Fits your <vehicle>" in success green. No new colour, font or radius. The price block below changes with the chosen size (same markup as a single size). Cards for such products show "from ₹X · N sizes" (17 px heading font) and a "Choose size" button in place of "Add to cart". The admin Sizes tab uses the portal card, field and button styles.

### Notice priority (2026-11-25, user: "give them a proper colour scheme like red for urgent")

Each notification row in the bell and the notification centre carries a priority (`urgent`, `action`, `info`, `success`; spec 10 has the list per kind). Existing tokens only, light and dark from the tokens:

| Priority | Left bar (4 px)    | Icon tile                              | Label text              | Icon (lucide)   | Label en / hi         |
| -------- | ------------------ | -------------------------------------- | ----------------------- | --------------- | --------------------- |
| urgent   | `bg-error`         | `bg-error/10 text-error`               | `text-error`            | `TriangleAlert` | Urgent / ज़रूरी         |
| action   | `bg-accent-button` | `bg-accent-soft text-accent-soft-text` | `text-accent-soft-text` | `ClipboardList` | Needs you / आपकी ज़रूरत |
| info     | `bg-muted`         | `bg-pill text-muted`                   | `text-muted`            | `Info`          | Update / अपडेट         |
| success  | `bg-success`       | `bg-success-bg text-success`           | `text-success`          | `CircleCheck`   | Good news / अच्छी ख़बर  |

- Never colour alone: bar + tile with its own icon + the visible text label in the meta line above the title ("Urgent · 12 Nov, 4:05 pm"); bar, tile and dot are `aria-hidden`.
- Unread: bolder title (`font-extrabold`), an 8 px accent dot and the "New" tag; read: normal weight title, row at 90% and the bar at 70%.
- A Remove (X) button, 44 px, sits beside the row link (a sibling, never nested). "Clear all read" and "Mark all as read" are quiet text buttons in the header.
- Undo toast: `bg-ink text-surface`, `shadow-float`, 44 px buttons (Undo underlined, Close), above the bottom tab bar under 1024 px, 20 s and paused while hovered or focused, Escape closes; announced by two always-present live regions (polite for "removed", assertive for an error; errors stay until closed). No modal.
- Empty state: "You’re all caught up" (hi "सब कुछ देख लिया गया है") with one next action per role.
- Measured contrast (WCAG formula): label and tile text 4.2:1 to 8.9:1 in both themes; full-strength bars 3.7:1 to 9.8:1 against the surface.

### Admin page patterns (2026-11-25, admin round 2, user: "admin ui can do a bit of improving")

A restyle of the real admin pages; no feature, control or data was added, and no font or radius is new, and the only new colours are the data-colour tokens listed under "Admin data colour". One set of shared pieces in `components/portal/admin-ui.tsx`, `admin-page-header.tsx` and `admin-overview-tile.tsx`:

- **Page header** (`AdminPageHeader`, rendered once by `AdminConsole` for every section, so the header is identical everywhere): title (`font-heading` 20 px, 24 px from tablet width; the same words as the side bar item), one line of what the screen is for (`portal.adminHeader_<section>`, en + hi, `text-sm text-muted`, max 42 rem), and the screen's **single primary action on the right** when it has one. A section places that action with `AdminHeaderActions` (a React portal into the header slot: the button keeps its state, handlers and the `data-disclosure-trigger` focus return). Today: Coupons "New coupon", Staff "Give access", Errors "Refresh". The heading has `id="admin-page-title"`; every section landmark points at it with `aria-labelledby`. Long Hindi words wrap (`overflow-wrap: anywhere`) and the action wraps under the text instead of leaving the screen. A section's own title/lead block was removed; its sub-headings (queues, panels) stay `h2`/`h3`.
- **Toolbar** (`AdminToolbar`): filters and search in one wrapping row under the header (a `role="group"` with a label). Existing filter rows keep their markup; new ones use this.
- **Card** (`adminCard`): `rounded-card border border-line-card bg-surface shadow-card`, padding 16 px (20 px from tablet width; the storefront and account keep `portalCard` at 20 px). One card style for every admin block.
- **Overview tiles** (`OverviewTile`): number first (`font-heading` 30 px, tabular), the label (14 px, wraps), and a link line "View" with an arrow to the queue the number counts (the whole tile is the link, min height 8 rem, the same height as its skeleton so nothing shifts). A tile with work waiting is tinted by what the number means (see "Admin data colour" below), has a coloured icon chip, and amber or red tiles say "Needs attention" in words (never colour alone). Grid: 2 columns phone, 3 tablet, 4 from 1280 px.
- **Status badge** (`StatusBadge`, mapping in `lib/admin-status-tone.ts`, unit-tested): `rounded-pill`, 12 px bold text, always words; seven tones (success `success-bg/success`, warning `warning-bg/warning`, danger `error-bg/error`, info `info-bg/info`, neutral `pill/ink`, muted `pill/muted`, accent `accent-soft/accent-soft-text`). A status code maps to a tone in one place (partner/shop/workshop status, customer block level, error level, queue states); an unknown code is neutral. Badges wrap inside a narrow cell, so a long Hindi label never widens a row.
- **Tables** (`AdminTable` + `adminTableClass`, `adminTh`, `adminTd`, `adminNum`): 14 px text, header cells `bg-pill` 12 px bold, rows divided by `line`, hover `bg-pill/60`, money and counts right-aligned with tabular numbers. The page never scrolls sideways: a wide table scrolls inside its own named, focusable box (WCAG 2.1.1). The box is `relative` so screen-reader-only text in the table (`.sr-only` is absolutely positioned) is clipped by the box instead of widening the page (2026-11-26, state audit API-ADM-USTAAD at 320 px); `ScrollRegion` likewise. **No sticky header** (accessibility review 2026-11-25): a box that scrolls sideways owns the sticky position, and clipping it instead would hide columns; the admin lists are short or paged, so this costs nothing today.
- **Empty, loading, error** (`EmptyState`, `AdminSkeleton`, `ApiListState`): empty = a dashed card with one sentence and at most one next action (the audit asserts one); loading = skeleton rows of the row height (`h-16`) with a screen-reader "Loading…" status, so lists do not jump; error = the existing alert with one "Try again". `ApiListState` (admin, shop and workshop lists) uses them.
- **Forms:** unchanged pattern, now documented once: label 14 px bold above the control, one help line 12 px muted, the error 14 px bold `error` with `role="alert"`, 4 px between parts; edit screens use the settings save bar (sticky card with `shadow-float`, unsaved count, Discard, one primary button). No shared field component yet (a render-prop that wires `aria-describedby` and `aria-invalid` is the follow-up; the existing screens set them by hand).
- **Density:** admin is a work tool: 16 px card padding, 14 px body, 12 px minimum text, row padding 8 px; targets stay 44 px on touch-first controls and at least 24 px elsewhere.

**Admin data colour (2026-11-25, user: "use more colours in admin ... to make the data more visible"; decisions.md "Admin data colour").** New tokens `error-bg`, `info-bg`, `info` (light and dark in `tokens.css`, in the tokens test). Meaning: amber = waiting or needs action, red = urgent, overdue, failed or money going out (refunds), blue = in progress, green = done, paid, delivered or order value, grey = cancelled or archived or an empty queue, navy = information. Always with words or an icon beside the colour. Overview tiles: soft tint, strong number, coloured icon chip (`OverviewTile`); badges from `statusTone`; analytics bars by measure (counts blue, money green, visitors orange); an overdue row sits on `error-bg`. Brand orange and navy stay the interface identity (buttons, focus, side bar).

## Vehicle segments (2026-11-25)

No new colours, fonts or radii. **Chips** (`segment-chips.tsx`): the same pill as the category chips but 44 px high (`min-h-11`), `accent-soft` when on, `line-card` border when off; label "Truck & bus (12)" in one string; the row sits under the category chips with a small "Kind of vehicle" label (the shop's only vehicle filter since the 2W/3W/4W select was retired, 2026-11-26), scrolls sideways inside its own box on a phone (no page overflow). **Card tag**: an `accent-soft` / `accent-soft-text` 11 px bold pill with `rounded-md` in the badge row under the picture, in normal flow (it wraps, so it can never overlap the info, save or edit buttons that live on the category line and picture corner); screen readers hear "Suitable for ..." before the name. **Home tiles** ("Shop by vehicle"): the category-tile look (rounded-tile, shadow-card, accent-soft round icon) laid out as a row (icon, name, description, count), three across from 640 px, one per row on a phone; icons are lucide line icons (2026-11-30; never emoji, 2026-12-02), the name carries the meaning. Light and dark use the existing tokens (contrast already covered by the tokens test).

### Delivery agent status strip (2026-11-27, spec 24)

The agent portal opens with the navy `blueprint` strip (existing utility): first name, vehicle, a white **Help** call
button and a white inset holding the shared `Switch` ("Take new jobs") with its state in words. Below it a 4-tab bar
(navy current tab). Countdown pills use `bg-pill`, turning `bg-warning-bg` under a minute. Job steps: a 4-segment
bar (`bg-accent-button` done, `bg-line` to do) with "Step n of 4". All targets 48 px. No new colours, fonts or radii.

### Ustaad Network shell (2026-11-27, UI upgrade U1)

Inside `/ustaad` the storefront chrome steps aside in the server HTML (`data-shell-compact` marker + `data-site-chrome`)
and one 56 px `bg-surface` header with a `border-line` bottom takes its place. The dock is a full-width 64 px bar
(`bg-surface`, `border-t border-line`) with a word under every icon (13 px; Hindi 14 px); the current tab shows a filled
icon, `text-ink` and a 3 px `bg-accent` bar on top (accent on surface ≥ 3:1). Story rings: unseen = 3 px accent stroke
with a 2 px surface gap, seen = 1.5 px `line` stroke, plus a 6 px accent dot under unseen names. Loading shapes appear
after 300 ms (`.skeleton-late`). Motion: `transform`/`opacity` only, token durations, off under reduced motion. Class
constants in `ustaad-nav.tsx`, `home-more.tsx`, `story-viewer.tsx`, `feed-list.tsx` and the layout are the one place to
restyle. No new colours, fonts or radii.

### Partner frame (2026-11-27 night, partner portals UI upgrade; decisions Q-PP-F1..F5)

- **Frame:** navy `blueprint` strip first (name, state in words with a dot, Help call 48 px); under 1024 px the tabs
  are a fixed bottom bar (52 px tiles, icon over a word, `accent-soft` current tile, like the storefront dock, which
  is hidden on `/partner/*`); from 1024 px a `navy-sidebar` rail with `navy-sidebar-active` for the current tab. Focus
  is never hidden under the bar (`html:has([data-partner-tabbar])` sets `scroll-padding-bottom` to
  `--partner-tabbar-h` = 65 px + safe area, plus 8 px). Tabs are links with `aria-current="page"`. Bar labels are
  12 px (13 px under `:lang(hi)`, `.partner-tab-label`); the 52 px tile height is unchanged. **Keyboard and focus
  (a11y pass 2026-11-28):** `LaneTabs` has 8 px padding and `scroll-px-2` so the 5 px focus ring is never clipped, and
  Left/Right (wrapping) plus Home/End move between lanes; after a tab the partner clicked, focus moves to the new
  tab's first visible `h2`/`h3` (`tabIndex -1`, a visible focus ring; Batch P, 2026-11-28; waits up to 3 s for a late
  tab body, never steals focus the partner already moved) and falls back to the page's `h1` (`tabIndex -1`, the
  frame's screen-reader-only tab name, or the layout's own `h1` when `heading={false}`), then the polite status (never
  on first load or back/forward); Hindi bar labels break inside their tile and the measured bar height sets
  `--partner-tabbar-h`; a `KpiTile` whose
  `href` has a `#hash` focuses the target element.
- **Offer timer:** the countdown text in Manrope 24 px tabular, the nav chip's tread dash as a draining bar
  (`.partner-tread`, `accent-button`; `.partner-tread-urgent`, `warning`, under a minute, with "Hurry" in words); the
  bar is `aria-hidden` and does not ease under reduced motion.
- **KPI tiles:** number first (28 px), label, icon chip in the admin data colour of its meaning (amber waiting, red
  urgent, blue in progress, green done/money, grey zero); "Needs you" in words; the compact one-row chip form while
  offers are open.
- **Charts:** own SVG only (Q-PP-F1, no Recharts): `DailyBars` in one hue per measure and `BulletBar` (accent bar,
  ink city-middle marker, both values written).
- No new colour, font or radius.

## Mechanic Network "Bench kit" (2026-11-28; network only, the storefront is unchanged — V9 site-wide is not approved)

Source: `docs/superpowers/specs/2026-11-27-ustaad-visual-language.md` § 3.3, 3.6, 3.7, 4, 5; decisions 2026-11-28.

- **Tokens added** (`packages/ui/src/tokens.css`, light + both dark blocks, contrast pairs in `apps/web/test/tokens.test.ts`):
  level metal sheen `--color-{naya,pakka,master}-{top,bottom}` (steel, brass, blackened steel; polished steel in
  dark), `--color-tag-edge-on-navy`, lift tones `--color-lift-{bg,sunken,track}`, `--color-navy-raised`
  (dark `#16294a`), shadows `--shadow-lift`, `--shadow-lift-chrome-{down,up}`, `--shadow-lift-deep`
  (light: hairline plus layered shadow; dark: a top-light inset edge, no drop shadows). Earlier: `zinc`, `brass`,
  `brass-text`, `surface-raised`.
- **Motion tokens:** `--ease-spring-snappy` (`linear()` spring, cubic-bezier fallback), `--duration-tap` 90 ms,
  `--duration-sheet` 260 ms, `--duration-swing` 420 ms. Rules: CSS only, `transform` and `opacity` only, every
  animation inside `@media (prefers-reduced-motion: no-preference)` or `motion-safe:`; 0 KB of new JS.
- **Motion M1–M6 as built:** M1 tick (`ustaad-tick` icon spring plus `ustaad-count-in` count roll, only after a tap
  via `data-ticked`), M2 tag swing (`ustaad-tag-swing` on the hole, sheet opens at 260 ms, no swing under reduced
  motion), M3 dock shift (one bar, `translateX(index × 100%)`, 280 ms spring), M4 new-posts pill (220 ms drop),
  M5 stamp press (`ustaad-stamp-press`, only when the answer became best on this screen), M6 story progress
  (6 s, 100 ms linear transition aligned to the timer tick).
- **Lifted surfaces** are all under `html:has([data-shell-compact])` (`globals.css`, "Bench kit lift" section): tinted
  page, floating post cards (16 px radius, `--shadow-lift`), framed photos (12 px inset, 12 px radius,
  `data-post-photo`), accent-soft pill behind the current dock icon, chrome on shadows not rules, navy panels
  (`data-navy-panel`) raised in dark, story gap in the page tone, `.ustaad-seg` tinted segmented control (no segmented
  control exists in the network yet; the class is ready).
- **Type and spacing in the network:** body 16 (Hindi 17) at 1.6 (`data-post-body`), author names 16/800, post padding 16,
  card gap 10, tag 26 px tall (Hindi 28 px) with 13/14 px text, grade lines 2 × 9 px at 90 %.

## Site-wide light lift (V9, applied 2026-11-28; founder: "Yes, whole site")

Light theme only; the dark tokens and dark rendering are unchanged (the tokens test pins the dark values). Token and shared-component changes, no layout redesign, CSS only (JS budget unchanged).

- **Page and well:** `--color-bg` `#eef2f7` (was `#edf1f5`), `--color-surface-alt` `#f5f7fa` (was `#e2e8ef`). Muted on them 5.47 / 5.73, ink 14.74 / 15.44.
- **One card treatment:** `--shadow-card` = hairline ring + layered lift (`0 0 0 1px #101f340d, 0 1px 2px #101f340f, 0 10px 28px -18px #101f3433`); hover adds the same ring. The 1 px `border-line-card` on a `.shadow-card` element takes `--card-edge` (`transparent` in light, `--color-line-card` in dark), so the width stays (no layout shift) and the shadow's hairline is the edge.
- **Selected state:** `--color-selected-bg` / `--color-selected-fg` = accent-soft `#fff0e9` / `#bf3c12` (4.88:1) in light; dark keeps its old chip pair `#243752` / `#e8eef5`. Used by the desktop nav's current item (the white chip is gone); filter chips, account and admin nav and the dock already used accent-soft.
- **Selected state (no ticks, founder 2026-12-13):** chips, filter pills, tabs, size/pack pickers, vehicle and scope choosers show "selected" with tokens only: accent-soft fill + `accent` border + `accent-soft-text` bold (filter chips, pickers), ink fill + surface text (segmented/radio filters), or the semantic pair with a 1 px inset outline (condition buckets). Never a check glyph, a `Check` icon or a `::before` tick. State is announced by `aria-pressed` / `aria-selected` / `aria-current` / `checked`. Contrast: `accent` against `surface`, `bg` and `accent-soft` is pinned at 3:1 in light and dark (tokens test). A tick is for done, verified, matched, copied and action buttons only; `apps/web/test/no-selection-tick.test.ts` enforces it.
- **Chrome:** `--shadow-header` is now hairline + soft shadow; new `--shadow-tab-bar` is its mirror, used by the partner bottom bar (its grey top rule is the transparent `--card-edge` in light). The shopper dock and header chip already float on `shadow-float` (no grey rule).
- **Image framing:** `--radius-inset` 12 px for the product card's picture (card 16, padding 12). Workshop cards have no picture, so nothing to frame.
- **Weight:** `.font-heading.font-bold` takes `--weight-heading-bold` (800 in light, 700 in dark; Hindi stays 700, the loaded Devanagari weight). Prices were already 800.
- **Segmented control:** `.seg` = tinted track (`--color-lift-track` `#e3e9f1`, muted 5.04) + white thumb on `[aria-pressed=true]` / `[aria-selected=true]` with the layered shadow; applied to the desktop nav track.
- **Partner lane tabs (V9 item 7):** `.lane-seg` (the nav) is the track, `.lane-tab[aria-current=page]` the white thumb, via `--lane-*` tokens. They resolve to today's outlined chips with a navy selected chip in dark (tokens test pins both). 44 px targets, focus ring and the count-in-words names are unchanged.
- **Layout-shift rule for client-loaded frames (LV-6, 2026-11-28):** a page whose body loads on the client (partner frame, notification centre) reserves one viewport of height (`min-h-dvh`) so the site footer starts below the fold and late data cannot shove it; a late-probed block (push "This device") renders its heading and a fixed `min-h` placeholder, never `null`. Do not hide the footer. Test: `apps/web/test/layout-shift-frames.test.ts`.
- Not site-wide (unchanged): level metals, stamp, Useful brass, floating-sheet feed.

## Item placeholder (2026-12-02, founder: "we need a good placeholder for items with no images")

Anything without a picture, and any product picture that fails to load, shows `ItemPlaceholder`
(`apps/web/src/components/ui/item-placeholder.tsx`; mapping and frames in `apps/web/src/lib/item-placeholder.ts`).
Replaces the navy "blueprint" product artwork (the `.blueprint` class stays for its other uses). Decision entry:
decisions.md 2026-12-02 "One placeholder for items without a picture".

- **Look:** sunken tile `surface-alt` with a 1 px inset `line` ring, in the picture's own frame (`PICTURE_FRAME`:
  `hero` square `radius-card`, `card` 4:3 `radius-inset`, `thumb` square `radius-inset`); a `surface` disc with a 1 px
  `line` ring holding one line icon in `muted` (disc `w-40` hero, 46 % up to 112 px card, 80 % thumb; icon 58 % of the
  disc; stroke 1 / 1.25 / 1.5); the brand in `muted` bold `text-xs` (hero `text-sm`) under the disc on card and hero.
  Nothing else: no text about the missing photo, no SKU, no emoji, no accent colour, no motion. Same in both themes
  through tokens (`muted` on `surface-alt` 5.7:1 light, 8.3:1 dark).
- **Icons (lucide geometry, inline SVG):** tyre, battery, lubricant, brake, filter, spark plug, lighting, chain,
  bearing, accessory (car care), tool, EV, part (hex nut, the generic one), workshop, 2W, 3W, 4W.
- **Which icon:** from the category slug (table → parent slug when passed → whole code words in the slug → generic part), never
  from a translated name. Vehicles: `vehiclePlaceholderKind('2W' | '3W' | '4W')`.
- **Accessibility:** `aria-hidden` when a name sits beside it; `label` makes it `role="img"` (product page with no
  photo: `catalogue.photoMissing`).
- **Broken picture:** product `<img>`s carry `data-img-fallback` with a `fallback` placeholder right after them; the
  head script `IMG_FALLBACK_SCRIPT` marks a failed image and `globals.css` swaps the two in place. New picture slots
  for products, workshops or vehicles use the same pair.

## Master–detail pattern (partner portals, 2026-11-28)

At ≥ 1024 px a partner list tab (shop Orders, workshop Jobs) is a two-column grid `22rem | minmax(0,1fr)`: compact selectable rows (rounded-card, `border-accent bg-pill` when open) and the open item beside them. Columns are fixed so the list never shifts when an item opens; the empty pane is one dashed card with one sentence. No new colour, font or radius. The layout is CSS only (`nav:` classes, one tree, so server HTML = first paint); only the list content is switched after hydration (`WideSwitch`, `isWideNow()` in `components/partner/wide-layout.tsx`). Kit: `MasterDetail`, `MasterRow` (`components/partner/master-detail.tsx`).

## My Garage page look (2026-11-29, decisions.md "My Garage is the full-screen page")

The one page that does not use the storefront look: `/garage` follows `docs/design/my-garage-2026-11-28/index.html`. Fonts Bricolage Grotesque 500/700/800 + Inter 400-700 (+ Noto Sans Devanagari for Hindi). Tokens `--g-night --g-panel --g-panel2 --g-edge --g-text --g-soft --g-faint --g-lamp --g-lamp2 --g-ok --g-warn --g-bad` in `apps/web/src/app/[locale]/garage/garage.css`, defined for light and dark (dark = the demo's colours). Shapes: panels 24 px, vitals 20 px, bay 28 px, sheets 28 px on top, buttons 16 px, 44 px minimum targets. Motion: roller shutter lift, vehicle roll-in, flip digits, lit road, confetti; all off under `prefers-reduced-motion`.

### My Garage bay with real photos (2026-12-02, demo v2)

The live bay (`.g-bay.gb`, classes `gb-*` in `garage.css`) follows the approved demo v2: light theme = a daytime bay (wall `#c5d0de → #9eacbf` with a `#101f341f` pegboard, a window `#fff8e8`, floor `#8391a5 → #5b687c`, lamp-off dim `#0a1222` at 52 %, bay text `#101f34`); dark theme = the night garage (wall `#141f33 → #0b1322`, floor `#0d1524 → #05080e`, dim `#02040a` at 80 %, text `#eef3fa`). Tokens `--gb-*`. Bay 430 px tall (440 from 1024 px), radius 24 px; the vehicle box is the 16:10 photo, `min(440px, 96%)` wide, standing 40 px above the bay's bottom edge on its own ground line. Lamp: shade `#3a4558 → #1d2533`, bulb `#fff3e3`, cord pull in `--g-lamp`. Headlight beams `#fff6dc`, tail lights `#ff2a1f`. Name and plate top left under the arrows. Under the bay one 44 px row: the photo credit line (12 px, `--g-soft`, underlined link, its height kept when there is no photo) and the Tilt switch (`aria-pressed`). A rail of 132 px vehicle buttons (16:10 mini photo or drawing, name, km) when there are two or more vehicles. Motion: shutter lift 0.95 s, roll-in 0.85 s + brake dip, lamp swing 1.4 s, light flicker 0.5 s, parallax 0.5 s; all off under reduced motion (the shutter is not drawn). No check points and no sound for now (decisions 2026-12-02).

### Bay lamp pull cord (2026-12-04, founder pick 8A of the small touches)

The bay lamp is switched by pulling its cord (`lib/pull-cord.ts`, `.gb-lamp[data-cord]` in `garage.css`): the whole
lamp stays one `<button aria-pressed>` ("Garage light: pull the cord" / "गैराज की लाइट: डोरी खींचें"). Drag it
down: the cord follows the finger for 40 px, then stiffens (0.3 per px, at most 90 px); past 28 px it is armed and
switches on release; a shorter one springs back and counts as a tap (a wobbly press still switches). Click, tap, Enter or Space give a 120 ms tug
(26 px). The cord springs back in 420 ms with follow-through (−6, 3, −1, 0 px, `cubic-bezier(0.22, 1, 0.36, 1)`);
the knob moves on its own (translateY) so it never stretches. Off is at once; on, the tube flickers for 500 ms
(0 → .85 → .1 → .9 → .3 → 1 on the bulb, cone and pool) while the bay is still half dim, then it is lit. No new
colours (the knob keeps `--g-lamp`). `aria-pressed`, the spoken line and the saved choice change on the press; only
the look follows the cord. The light is a visual preference on this device (`mechdost-garage-light`), restored
quietly (no flicker, nothing spoken). Reduced motion: instant. The lamp no longer swings with the cord (the demo's
variant A). Admin switch `garage.bay_light_cord` off = the earlier lamp exactly (tap, swing, nothing remembered).
Parked (founder): the same cord as the site's light/dark switch; `attachPullCord` takes any handle, line and knob,
so it can be reused without change.

## Mechanic Network medals and level emblems (2026-11-30, founder approved; network only)

Fixed metal colours, the same in light and dark (they are objects, like real medals), defined in
`apps/web/src/app/[locale]/ustaad/ustaad.css` and used only in the network: medal metals bronze `#8a4f22 → #f0c08e`,
silver `#7b8796 → #ffffff`, gold `#9a6a06 → #ffe08a` (conic sheen), enamel navy `#14305a` or orange `#b8380f`;
emblem metals steel, bronze, silver, gold and orange enamel (linear sheen). Text never sits on a metal: names, rules,
progress and the "You" mark use theme tokens (`ink`, `muted`, `brass-text`) on the page surface. Not-yet medals (founder
2026-12-13, replaces the dashed-outline rule) are drained to grey (`grayscale(1)`, artwork opacity 0.7, ribbon 0.35), carry a
lock in the disc and the words "Not earned yet" at full text contrast, no tick; emblems ahead stay outlined in `muted`. Motion (shine sweep, progress fill,
celebration rays, confetti, rise) is transform and opacity only and stops with `prefers-reduced-motion`. Decision:
`docs/decisions.md` 2026-11-30 "Mechanic Network redesign approved".

## Composer controls (sweep 2026-12-01)

One tap each: an attach/photo/camera icon opens the phone's picker itself (hidden input `click()` inside the tap) and a
mic/Voice/Speak control starts recording itself (`VoiceRecorder autoStart`; the voice-consent card still comes first on
first use). One-line message boxes auto-grow (`apps/web/src/lib/use-auto-grow.ts`: 44 px to 142 px, then scroll) and
keep their placeholder to one line in English and Hindi. Bottom sheets with a text field lift above the phone keyboard
(`apps/web/src/lib/use-keyboard-lift.ts`). Composer buttons and remove dots have a 44 px tap area. Bug catalogue
H20-H23; guard `apps/web/test/composer-sweep.test.ts`.

## Voice first on the Mechanic Network (2026-12-08, decisions "Mechanic Network: voice first")

Network typing screens only. The mic is the biggest control: the voice-note recorder's 96 px mic where a screen takes
voice notes; elsewhere a **Speak** button (`DictateButton`, speech to text into the field), 56 px: a `min-h-14`
`rounded-button` pill with the mic icon and the word ("Speak" / "बोलकर लिखें") between a field's label and the field,
full width on phones and fitted from 480 px, or a 56 px circle beside a one-line search box. `accent-button` with a
white icon and `shadow-float`; listening = `error-bg` / `error` with a Square icon and "Stop" / "रोको" (the recorder's
colours). Message and comment bars: the one mic/send slot is 56 px, photo stays 44 / 48 px. Create post: Speak is a
full-width accent tile (`min-h-24`, 32 px icon, `text-lg`) above two tiles. Existing tokens and radii only; no motion.
Admin switch `ustaad.media.voice_first` off restores the earlier sizes; the Speak buttons show only while
`ustaad.media.dictation` is on (ships off until Q-VOICE-1). Spec 23 § 10c.

## Icons (2026-12-02, decisions "No emoji as icons")

Founder: no emoji anywhere; SVG icons with a small smooth motion, "a lil modern design … easy to tell apart, eye-catchy
but doesn't hurt our eyes".

- **Never emoji as an icon or label.** Guard `apps/web/test/no-emoji-icons.test.ts` (web source, shared source, en / hi
  locale files). Typography (₹ → · × ✓ ★ ☆ ✕ ● ○ ⌘ © ™) is not emoji. People's own text (posts, comments, reviews,
  chats) may hold emoji.
- **Utility icons = plain lucide**, `aria-hidden`, 16 / 17 / 18 / 20 / 24 px (the c-icon scale), stroke 1.9, colour from
  the text (`currentColor`): buttons, inputs, menus, the account side menu, inline meta (pin before an area, lock before
  the delivery code, timer / tick / truck lines in admin order cards).
- **Style (Q-ICON-1 = direction 1, founder 2026-12-03): soft 3D squircle for category drawings.** The category's hue
  (`--color-cat-*`), lighter top (78 % hue + 22 % white) with a radial sheen, inner highlight, 2 px darker bottom lip,
  soft hue shadow (black in dark), white Phosphor fill glyph (sprite `public/icons/category-icons.svg`, MIT) with a 1 px
  cast shadow; our own front-facing tyre. Hover / focus: tile lifts 2 px, sheen fades in, glyph 1.06 / rolls 36° /
  turns −12°. Workshop services use the same tile: their icon name maps to a sprite drawing (`service-icon.tsx`) and their tone to a category hue (`data-tone`), never lucide (2026-12-20). Component `KindTile` (sprite `<use>`, hue and touch from CSS `data-kind`); `IconTile` for lucide tiles.
  Lucide tiles keep the calm tint below.
- **Content icons = the duotone icon tile** (`components/ui/icon-tile.tsx`): a tinted tile, a crisp line drawing, and a
  soft fill of the drawing's body (20 % opacity). Sizes: `xs` 24 px tile / 16 px drawing (chips, rounded-md), `sm` 32 /
  18 (headings, stat tiles, role chips, rounded-lg), `md` 44 / 24 (cards, empty states, policy cards, rounded-xl), `lg`
  56 / 32 (home category tiles, partners cards, rounded-2xl; exempt from c-icon as tile artwork), `xl` 80 / 40 (cart
  empty state, round). Drawings: our set (`ITEM_ICON_ART`: tyre, battery, oil can, brake disc, filter, spark plug,
  bulb, chain, bearing, spray bottle, wrench, EV plug, nut, workshop, 2W, 3W, 4W) or a lucide icon.
- **Tones:** `slate`, `amber`, `green`, `blue`, `teal`, `plum`, `rose`, `olive` (tokens `--color-tone-*` and
  `--color-tone-*-bg`, light + dark, line on tile ≥ 5.5:1), `accent` (accent-soft pair, sparingly: tools, workshop,
  services, cart), `neutral` (pill + ink). Category families: tyres slate, lubricants amber, batteries green, bearings
  blue, filters teal, spare parts plum, accessories rose, EV olive, workshop tools accent; vehicles 2W blue, 3W amber, 4W
  teal. Colour is never the only difference: each family has its own drawing.
- **Motion:** only the drawing moves (`.icon-art`), never the tile; transform and opacity only, CSS only. `appear` =
  settle-in once (`--duration-icon-in` 360 ms, ease-out-soft; stagger `--icon-stagger` 35 ms × index, capped at 8).
  Touch on hover **and** keyboard focus of the enclosing `.group` (`--duration-icon-touch` 280 ms, spring): `spin`
  30° (tyre, bearing, brake), `turn` −14° (wrench, nut), `fill` (fill 0.2 → 0.42 + 1.04 scale: battery, oil, bulb, EV),
  `lift` −1.5 px + 1.06 scale (the rest, lucide icons). All off under `prefers-reduced-motion`. Large lists never
  animate at once: chips and list rows have no `appear`.
- **Admin control:** home category tiles take an admin-picked drawing (Admin → Home layout, "Icon for …"); policy
  sections an admin-picked icon (Admin → Content → Policy pages, "Icon"); otherwise the category code / section decides.

## Order-placed receipt (2026-12-04, founder approved receipt A)

The one "peak-end" moment of the shop (motion rule 19): after the customer's own Place-order tap the receipt prints in
7 steps (110 ms move + 75 ms hold each, after 240 ms), curls up to 8 degrees, tugs (150 ms ease-in-out), snaps off
along a zigzag edge, drops 6 px and settles (440 ms ease-out `cubic-bezier(.32,.72,0,1)`); Save as PDF and Share fade
in 160 / 200 ms later. About 2.1 s in all, once per order: a founder-approved exception to rule 19's 600 ms. A tap on
the paper, Skip or Escape ends it at once. WAAPI on `transform`/`opacity` only (`receipt-engine.ts`, loaded with
`import()`); sound from Web Audio (whirr, tick, rip, snap; no files) only after the tap, with a Sound switch remembered
on the device. Reduced motion, Save-Data, a 2 GB phone, a reload or a pasted link: the card simply appears (220 ms
fade, instant under reduced motion), silently.

Tokens (light / dark): `--color-paper` #fffdf8 / #f3efe6 (paper stays light in dark mode), `--color-paper-ink`
#1d2633, `--color-paper-muted` #5a6a7d, `--color-paper-rule` #c9cfd8 (dashed item rules), `--color-printer` #16263d
(the slot). Contrast pairs in `apps/web/test/tokens.test.ts`. The order code on the paper is monospace (a receipt
convention, as in the approved sample). Header uses the success pair; buttons are the quiet outline buttons. Admin
off-switch `checkout.receipt_print_animation` (spec 03, spec 08).

## Coins moment (2026-12-04, founder approved coins v3 variant 4)

The second "peak-end" moment (motion rule 19), on the customer's order page: a delivered part that earned MechDost
Coins shows a small card (Delivered pill in the success pair, dashed divider, "You earned N MechDost Coins", Coins
balance, On the way +N · usable from {date} in the soft accent text, the `coinsRule3` line). The first time it is on
screen the pill's tick hands over to a minted coin (22 px; ridged copper rim, the real brand mark from
`public/brand/mechdost-mark.svg` struck into the face as a CSS mask, gloss that does not turn), which hops out
(380 ms fall with a 30 px arc), bounces once on the divider (200 ms, 10 px), rolls like a wheel (angle = distance /
radius, decelerating, up to 1.25 s) with a fading accent track, and drops into the On the way row (220 ms); "+N" shows
beside the number and settles into it (1.15 s, `cubic-bezier(.23,1,.32,1)`), and the number arrives from below (320 ms). About 2.5 s, once per
part: an approved exception to rule 19's 600 ms, like the receipt. WAAPI on transform/opacity only
(`coins-engine.ts`, loaded with `import()`). Sound (rolling rumble following the coin's speed, one clink; Web Audio,
no files) only right after the customer's own tap that delivered it, with the shared Sound switch (`md-sound`).
Reload, reduced motion, Save-Data, a 2 GB phone or the admin switch `orders.coins_earned_animation` off: the settled
card, silently. The coin's copper shades (#a53d10, #f7a873, #7a2a08, #b9481a, #ffc08f, #f08447, #c9531d, #ffd9bb,
#8a2e0a, #ffe4cc, #ec7a3f) are a decorative illustration with no text on it (aria-hidden), so they are not tokens and
need no contrast pair (decisions 2026-12-04). Coins never look like money: no rupee amount on the card.

## Small touches 5B and 6B (2026-12-04 founder picks, a-micro demo)

**5B: wrong code / failed payment: only the field shakes.** A wrong sign-in, sign-up, password-reset or staff code
shakes only the code field (`#login-otp`, one input with spaced digits, not six boxes): 0, −10, 10, −6, 6, −3, 0 px
in 360 ms, easing out (WAAPI on `transform`, `lib/shake.ts`). A failed online payment (Razorpay `payment.failed`, reason
`failed`) shakes only its note: the checkout note and the service-bill note; the Pay button never moves. A customer who
closes the payment window (`cancelled`), an expired code, a wait or a network error do not shake. The error text, its
`role="alert"` / live announcement, focus and the select-to-retype behaviour are unchanged. A second wrong try
restarts the shake. The founder's pick wins over motion rule 1 ("move the whole thing"): the title and the button stay
still so the eye lands on what is wrong. Delivery codes (partner surfaces, CSS-light) do not shake.

**6B: account menu grows from the avatar.** Opened by a tap or click, the header account menu scales 0.95 → 1 and fades
in over 180 ms from the avatar (transform-origin = the avatar's centre and bottom edge in the menu's own box, measured
on open, so phones where the menu spans the header also grow from the avatar; `lib/menu-grow.ts`). A tap outside, a
choice or the avatar closes it in 130 ms; it is `inert` while it leaves, and `aria-expanded` and focus change at once.
Opened or closed from the keyboard (Enter/Space on the avatar, Escape, Tab) it appears and goes at once (rule 18).
CSS only (`.acct-menu[data-grow]` in globals.css, `@starting-style` + transitions, so a quick re-open reverses from
where it is); the panel chunk sets `data-grow` / `data-leaving`; no new JS in the header.

**Switches:** `motion.wrong_code_shake` and `motion.account_menu_grow` (Admin → Settings → Store, default on, global).
Off = exactly the earlier behaviour. Reduced motion: nothing moves for either.

## Cart motion (2026-12-05, founder picks 1B and 2B of `docs/design/upgrade-2026-12-04/a-micro/`)

Small touches on adding to the cart, the shop's most frequent action, so both stay short and only answer the
customer's own tap (motion rules 4, 12, 18).

- **Photo into the cart (1B).** On the **first** add of a product (product cards, the product page; not the stepper's
  "+", not the cart page), a copy of the product photo, at most 88 px, lifts from the middle of the picture and arcs
  into the header cart: a quadratic curve bulging upwards by 30 % of the distance, scale 1 → 0.38 with a lift of up to
  25 % mid-air, opacity 0.6 over the last 8 %, 500 ms `cubic-bezier(0.45, 0, 0.25, 1)` after a 90 ms press
  (`--duration-tap`). On landing the cart squashes once (350 ms, 35 % strength, `ease-out`). A product without a loaded
  photo flies the round drawing of its placeholder. The copy is `position: fixed`, `aria-hidden`, `alt=""`, corner
  `--radius-inset`, ignores the pointer and removes itself; nothing flies when the picture or the cart is off screen
  (on phones the product page's picture is usually scrolled away above the buy box). The cart stays in the header at
  every width (the bottom dock has no cart), so the header cart is the only target. Engine `apps/web/src/lib/cart-fly.ts`
  (WAAPI, `import()` on the tap, warmed on `pointerdown`). Admin off-switch `catalogue.add_to_cart_animation`, a motion
  switch (`addToCartFlight`) in the shared registry `packages/shared/src/motion-switches.ts`, read with
  `motionOn('addToCartFlight')`; reduced motion = no flight.
- **Cart count (2B).** The header cart badge pops in when the count goes from 0 (scale 0.6 → 1 with a fade, 220 ms,
  `--ease-spring-snappy`) and bumps on every later change (1 → 1.15 → 1, 220 ms, `--ease-out-soft`); nothing when it
  goes to 0, and never on a page load (only changes after hydration count). When a photo is in the air the pop waits
  for its landing (press 90 + flight 500 ms at most), so the photo lands, the cart squashes and the number pops
  together; when the flight is skipped (picture off screen) the engine releases the pop at once (`afterLanding`). The
  number itself changes at the tap (screen readers hear the live message at once). WAAPI in the header cart pill
  (`cart-pill.tsx`, a few lines; the pill never changes size). Admin off-switch `cart.count_animation`, motion switch
  `cartCountBump`.
- **Both:** `prefers-reduced-motion: reduce` = no flight, no squash, no pop: the count and the stepper change at once.
  The switches are read at the moment of the change with `motionOn()` (`lib/motion.ts`: `<html data-motion-off>` from
  the API, the demo copy in browser storage), never during render.

## Small touches 4A, 4C, 7C (2026-12-04 founder picks, a-micro demo)

Each touch has its own admin switch on the motion registry (spec 08), on by default; off renders the markup from
before. CSS in `apps/web/src/app/[locale]/small-touches.css` (and `garage.css` for 4C); transform, opacity and colour
only; no layout shift; under `prefers-reduced-motion` the new state shows at once; no new colour, font or radius.

- **4A Saved (everyday Save buttons; `ui.save_tick_animation`). OFF by default since 2026-12-10, and never on the wishlist heart or any icon (founder: "when i click on the wishlist heart why the fuck does it show a right tick over that"); the text below describes the opt-in version for the account Save buttons only.** After a successful save the button keeps its size
  (label, spinner and tick stacked in one grid cell, `components/ui/save-tick.tsx`), turns to the success pair
  (`success` fill, `success-bg` text, both themes), the label blurs out (160 ms) and the check draws (240 ms, 40 ms
  late), "Saved" beside it; back to Save after 2 s. While the request runs a spinner replaces the label only after
  300 ms (CSS delay). The accessible name stays "Save" (the other layers are `aria-hidden`); the form's own status
  line still announces "Saved" (cleared first, so a second save is announced again). Used on: the profile form (real
  and demo), the product page "Save" wishlist button and the wishlist heart on product cards (icon only: the heart
  becomes a tick, no text; removing clears it at once). Not used where the form closes on save (address, vehicle
  forms), on autosaving checkboxes (notification choices) or on partner and admin screens (they stay CSS-light).
- **4C Vehicle added (My Garage; `garage.vehicle_added_animation`).** The one confirmation rare enough for a peak
  moment (adding an address or saving a profile is not). After "Park in bay" succeeds the Add sheet becomes the moment
  (`components/garage/g-added.tsx`, CSS in `garage.css` "Vehicle added"): a 64 px `--g-ok` ring springs in (420 ms,
  `--ease-spring-snappy`), the check draws from 120 ms (300 ms), a faint halo grows and fades from 200 ms, the title
  "Vehicle added" rises from 180 ms (260 ms), then the vehicle line (make model · plate) and one action "See it in
  your bay" from 240 ms; about 560 ms. Focus moves to the action, which the title and line describe. The action,
  Escape or the backdrop continue to the bay exactly as before (shutter, roll-in, confetti, "parked in bay" toast).
  An edit never shows it. Reduced motion: it simply appears.
- **7C Toast with Undo (`ui.undo_toast_timer_bar`).** Where a toast offers Undo (the bell and notification centre
  `UndoToast`, 20 s; My Garage "vehicle removed", 6 s) it rises in (260 ms transform, 200 ms fade,
  `--ease-out-soft`; the garage toast keeps its `translateX(-50%)`) and a 3 px `accent` bar (`--g-lamp` in the garage)
  inset 14 px from the corners runs down linearly over the real Undo time. The bar is the timer drawn: it pauses when
  the toast pauses (hover or focus on the bell toast; the garage toast never pauses, nor does its bar) and the time
  left carries on after a pause (`lib/undo-clock.ts`). `aria-hidden`, `pointer-events: none`; Undo and Close stay
  ordinary buttons in the tab order. Error toasts have no bar (they wait to be closed). Reduced motion: no rise and no
  bar. No exit animation (the toast leaves at once, as before).

## Admin shell (2026-12-13, spec 08 "Admin shell")

One side tree (264 px, sticky, own scroll) with collapsible workspaces; top bar 56 px; sticky section header (title, one line, queue chips, one primary action, tab row, filter row; one row since 2026-12-25, below); content cards use the admin card (16/20 px). Selection is fill (soft accent) or an underline, never a tick; text fields show focus by border colour only. Badges: warning tint for waiting work, info tint for running work, numbers tabular. Compact money (K, L, Cr) on Home. Calm mode folds paragraphs over 90 characters behind "Details". No new colour, font or radius.

**The laptop window (2026-12-25, spec 08 "Admin usability, stage 2").** Reference size 1280 x 575 px. Header on one row, 44 px: title 24 px, counts, purpose 13/18 px in at most two lines, one primary action, one "…" button. Tab row 44 px under it (14 px bold, open tab ink with a 2 px accent line, the others muted). 4 px above the header, 16 px between blocks, 8 px between a list's filters and the list. The interim filter box (288 x 40 px for a mouse) stands at the right end of the tab row. Side tree rows 32 px for a mouse, 44 px for a finger. The content's box at 200 px or higher. **Dates:** one bar on the pill tint, 44 px, chosen = accent-soft fill and extra bold. **Figure:** white card, label 14 px, number 30 px Manrope, change 12 px bold in two lines of room, green with an arrow when ahead, grey otherwise. **The one chart** has 112 px bars; every other chart keeps 160. **Ranked bars:** name and number in words over an 8 px bar on the pill tint (blue counts, orange visitors, grey reasons). **Facts:** one card, name over an 18 px number, four in a row. **Empty queue:** the dashed empty card with a sentence, one line of facts, one quiet button. **Status pill:** one line from 760 px. No new colour, font or radius.

**Home since 2026-12-25 (spec 08 "Admin usability, stage 1").** Order: Today, Needs attention, Waiting for you, In progress, Workspaces; 20 px between blocks. A figure of Today is a card that is one link: label 14 px muted, figure 30 px Manrope, change 12 px bold (green with an arrow when ahead, grey when behind, never red: the day is not over), seven bars 34 px high. The bars are the small sibling of `DailyBars`: today in the measure's colour (counts blue, money green, visitors orange), the days before in `input-border` grey (3:1), first day and "Today" under them; hidden from screen readers, the table behind "Show as a table" has the numbers. Attention rows: one line of 52 px on the warning tint, icon, name, count 24 px, two columns from 1024 px. Feed rows: 44 px, code, then facts. In progress: one quiet box per count, number first, so no arrow stands before the next number. The change line is two lines high on a phone from the start.

## Card rows align (2026-12-10, founder: "the headings and the contents of the cards next to each other arent at the same level")

Sibling cards in one visual row start their title, body, price, action and foot at the same top (within 2 px). A title that
wraps to two lines in one card pushes the body line of every card in that row down by the same amount; text stays
left-aligned and a title is never truncated to make this work.

- **One shared pattern:** a list gets `.card-rows` (globals.css, the generic form of `.card-grid`). Each `<li>`, and the one card
  element inside it marked `.card-rows-item`, spans `--card-rows` rows (default 2: title, body; set 3 for a foot or action row)
  as a CSS subgrid of the list's grid. The icon tile sits left across the rows (`row-span-2 self-start`), so it lines up with
  the first title line. Mark the parts `data-row="title|body|price|action|foot"` (headings and the first `p` after them are
  found without a mark). Under 1024 px, where cards stack, every card is its own row group and the rule has nothing to compare.
- **Link affordance:** a card that is one link hovers as a whole card (`hover:border-accent`); card titles carry no underline
  on any card (the audience band underlined only the hovered title). A title underline is only for inline text links.
- **Machine check:** state-audit rule `c-row-align` (P1, `e2e/state-audit/consistency.ts`, check `rowalign`, on every row at
  390/768/1440 in light and dark). Exemption only with `data-consistency-exempt="<reason>"`.
- Applied to: home "Who are you shopping for?" and the trust strip (see decisions 2026-12-10 "Card rows align" for the full list).

## Fits every screen (founder 2026-12-10, decisions "Fits every screen")

The header search dialog was cut off on a 100 % zoom laptop (a fixed 520 px body inside a `max-h` box with `overflow-hidden`).
Rule: **nothing may depend on a tall window.** Every page, dialog, sheet, menu and bar works from 360 x 640 up.

**Viewport matrix** (state audit, `STATE_AUDIT_FIT=WxH`, rules in `apps/web/e2e/state-audit/fit.ts`): 390x844, 768x1024,
1440x900 (default rows) plus 1280x720, 1366x768, 1536x730 (1920x1080 at 125 % scaling), 1280x600, 360x640, 390x664 (phone
with toolbars or keyboard), 1024x768 and 1920x1080. Key pages (home, shop, product, cart, checkout, roadside, admin home,
partner shop home) run the whole matrix; the other pages run 1366x768 and 390x664. Chromium plus WebKit for home and checkout.

**Dialog pattern.** A dialog, sheet, palette or popover is a flex column capped with `max-h-[calc(100dvh-<chrome>)]`
(`dvh`, not `vh`, so phone toolbars count): header and footer `shrink-0`, the body `min-h-0 flex-1 overflow-y-auto`
(`overscroll-contain`). Never a fixed inner height (`h-[520px]`) inside a max-height box, and never `overflow-hidden` on a
box whose content can outgrow it. The primary button lives in the footer or at the bottom of the scroll region, so it is
reachable by scrolling inside the dialog. Fixed bars (header, bottom tab bar, help bubble, cookie bar) keep the page's last
controls clear with bottom padding. Type stays on the fixed scale (no `clamp()` sizes invented).

**Floating layers and the end of the page (2026-12-13).** A fixed layer (compare tray, privacy banner, "Ask MechDost" button)
always covers something while the page scrolls under it; that is how a floating layer works, so the audit's `sweep-overlap`
rule counts a **fixed** panel only at the last scroll position, where nothing can move clear. The page therefore ends with
room for every floating layer: `main` and the footer clear the compare tray (`body:has([data-compare-tray])` padding,
`--tray-h`), the privacy banner reserves `--consent-h`, the launcher keeps its 80/144 px safe zone (`page-end.ts`
`allowedEnd` adds the tray's room). **Sticky** panels (a side menu, a map column) are counted at every position: they
stay over their column. Exempt by design: bars (header, docks), a wide sticky strip docked under the header (compare
table header row) and its cells, controls of another fixed layer, and visually hidden (sr-only) text.

**Gates (all in `fit.ts`, unit-tested):** `f-dialog-fit` (open layer inside the window, each control visible or reachable by
scrolling inside it), `f-hscroll` (no sideways page scroll), `f-clip` (nothing cut by a box that cannot scroll),
`f-sticky-cover` (no bar over a control at the end of the page), `f-above-fold-cta` (P2 note). Exempt only with
`data-consistency-exempt="<reason>"`.

## Recently viewed row (2026-12-13, founder picked look B)

One horizontal row inside a `bg-pill` `rounded-card` panel: tiles sized by the row's container (about 2.3 visible on a phone, 4 from 576 px, 5 from 768 px; 200 to 230 px on desktop), 2-line name, 16 px price, `rounded-tile` white surface, picture on top, one-line
name (13 px bold), price in the heading font. `scroll-snap-type: x mandatory`; the scrollbar is always visible (`.recent-rail`: thin, thumb
`--color-muted` on `--color-line`). Header: title, then Clear as a text link (no border or fill; `accent-soft-text` token, 5.4:1 on white and 4.9:1 on the page in light, 9.7:1 on the dark surface; underline on hover and focus; 44 px target) and no Pause button. On a hover-capable mouse the row drifts once, slowly, for at most 4 s
after it first comes into view (WCAG 2.2.2 five-second exemption); hover, press, click, wheel, focus or a key (anywhere on the page) stops it for the rest of the page view
(rules: `docs/decisions.md` 2026-12-13, no Pause button); reduced motion or a touch device = no drift (phones keep peek and swipe). Light and dark use tokens only.

### Person names (2026-12-13)

Names are shown exactly as typed: never `uppercase`, `capitalize` or a title-case helper on a name element (initials in avatar circles are the only upper-casing). Guard: `apps/web/test/person-name-casing.test.ts`.

### Wishlist heart motion (2026-12-15, founder: "pop with ring" and version "B. Heart instead of the bin")

Classes in `small-touches.css`, admin switch `catalogue.wishlist_heart_animation`, nothing under `prefers-reduced-motion`. Save: `wl-pop`
320 ms `cubic-bezier(.34,1.56,.64,1)` (scale .6 → 1.22 → 1) and `wl-ring` 420 ms ease-out (a 2 px accent ring, scale .5 → 1.5, opacity
.8 → 0); only after the person's own press that saves, never on load or on remove. Wishlist page: `wl-drain` 240 ms (the filled heart
empties and shrinks), then the row leaves after 200 ms (`grid-template-rows` 1fr → 0fr 260 ms, opacity 200 ms, 28 px slide); Undo reverses it with a
pop and no wait; the empty page's heart `wl-beat` 900 ms once after the card fades in (220 ms, 280 ms delay). The Undo bar is the shared
`UndoToast` (20 s). No tick anywhere; selection is colour only.

### Undo message position (2026-12-16, founder screenshot)

The shared Undo message (`undo-toast.tsx`: notifications, wishlist) is centred, 144 px above the bottom on phones (clear of the tab bars and the help button) and
**24 px from the bottom from `nav` (1024 px)**, where the tab bars go; it never covers the help button (right) at those widths. A class must never
touch `${` in a template (Tailwind does not see it as a word and never generates it: `lg:bottom-6${...}` was lost on the live site); put a space
before the `${`. Guard: `test/tailwind-class-before-expression.test.ts`; position: `e2e/wishlist-heart-api.spec.ts` ("the Undo message sits at the bottom", 390, 1024, 1277x632, 1440).

## WhatsApp welcome pictures (2026-12-17, founder approved)

Six 1200 x 628 PNG pictures (`apps/web/public/wa/welcome/`): `key` (customers), `garage` and `parts` (mechanics), each in English and Hindi. They are message art, not site UI, so they follow the brand tokens but are not read from `tokens.css`: navy `#101f34` / `#0b1727` (background), `#1b2535` and `#2b3545` (cards), `#f4f6f9` and `#ffffff` (text), accent orange `#f0834a`, warm yellow `#ffb02e` and cream `#fff0c9` (highlights). Type: Manrope 800 (Latin) and Noto Sans Devanagari 800 (Hindi), baked into the picture. The picture and the template text never carry the same words twice: the picture is a mood and a headline, the message says what happens. New pictures need the same size, PNG or JPEG (Meta takes nothing else) and a decisions entry.

## Service tiles, sheet and shine (2026-12-20, founder picked option E)

- **Tile**: a button, soft icon tile (lucide icon on a calm tone from the existing eight, `IconTile`) over a bold name; one size in every group (since 2026-12-25): `lg` icon, min height 124 px, 2 columns on phones, 3 from 760 px, 6 from 1024 px, so a group is one row on a computer. Radius `tile`, border `line-card`, `shadow-card`. No price, no tick: a selected chip (a tab, `aria-selected`) or vehicle option is the navy fill (`aria-pressed`), nothing else.
- **Sheet**: native `<dialog class="service-sheet">`; bottom sheet (radius `hero` on top) on phones, right-hand panel 460 px from 1024 px; grab bar only on phones; close button 44 px. Opens with a 0.28 s translate and fade (off under reduced motion). Contents: icon + name, one line, two fact boxes (Estimated cost, Usual time), "What is included" with dots, the estimate note, one primary button, one text link.
- **Shine** (`.btn-shine`, `ButtonLink variant="shine"`, `PRIMARY_SHINE`): a 45 %-wide white-to-transparent strip (peak 20 % white) crossing the button once per 6 s (about 1 s of motion, first after 1.2 s), `transform` only, `pointer-events: none`, removed under `prefers-reduced-motion` and when `data-shine="off"` is on an ancestor (admin switch `ui.button_shine`). One shine per screen, on the main booking action only; resting contrast is the normal primary button's.

## Campaign look: the launch offer (2026-12-25)

The home block of the launch offer follows the WhatsApp designs the founder picked ("I like the A and D"): flat, thick, like a sticker. Navy ground with a thick yellow lower edge, the Ustaad with the price tag on his moustache, the coupon's name in yellow with a solid orange shade, the last day on a yellow sticker, a button on a darker edge. Its yellow, the yellow's shade and the burnt orange are the tokens `--color-campaign` `#ffc233`, `--color-campaign-shade` `#e09a10` and `--color-campaign-burnt` `#b8390f`: for a campaign only, no other screen uses them without a decision. Contrast: navy on yellow 10:1, burnt orange on yellow 3.6:1 (large bold letters only, 19 px and more).

**In small places (2026-12-25, shop pages and cart):** `.offer-panel` (navy, 5 px yellow lower edge, tile corners), `.offer-chip` (the offer's name in navy on yellow, corners as an input, wherever its money is named), `.offer-bar` (the way to the minimum: yellow in a white 2 px frame; its width moves only when motion is allowed, never on load). The picture is `UstaadTagSmall`: the tag says the amount and "OFF" only, readable from 88 px. The shop's band is one slim row (58 px) under 1280 px and the taller one with the underlined conditions from there. In the slim row the picture is 72 px wide under 380 px and leaves under 340 px, so the words stay in three lines. The one button of the page keeps the accent colour; the offer never has a button of its own there.

## Form in a pop-up (2026-12-25: "Let MechDost choose")

`components/workshops/choose-dialog.tsx` is the pattern for a customer form that opens over a page. Existing tokens only.

- One native `<dialog>`: a bottom sheet (radius `hero` on top, at most 94 % of the height) on phones, centred from 760 px (640 px wide, radius `dialog`, `shadow-dialog`). Motion is the soft-ask sheet's (`.softask-sheet`), none under reduced motion.
- Three parts: a title row that stays (44 px icon tile, title 20 px Manrope, round 44 px close button), the fields that scroll, a footer that stays with **one** primary button. First one line that says what happens next. From 760 px the PIN code and the vehicle type share a row, and the small print stands left of the button.
- The title takes the focus on opening (no keyboard jumps up, no ring on a plain text: `data-dialog-title`). The page behind does not scroll and keeps its scrollbar's width, so nothing shifts.
- The outcome shows in the same pop-up: a title, the code, what happens next as a short numbered list (it is a sequence), one next step.
- Closing by mistake loses nothing. Back closes it.

**Chips that scroll sideways** (`.chip-row`): on phones the right edge fades over 40 px so the row reads as going on; the last chip clears the fade. From 760 px they wrap and nothing fades.

**A checklist without ticks** ("Finish your listing"): numbered circles and a word. Done = `accent-soft` fill and "Done", next = `ink` fill with `surface` figures (so it shows in the dark theme) and bold text, with us = `warning-bg` and "With MechDost", later = outline and muted text, its word for screen readers only.

**Folded side menu and calm Settings (2026-12-26, spec 08).** Rail: 44 px column, 44 px square icon buttons (20 px icons), count as a 10 px number on the warning
tint at the top right, the open page's group in accent-soft fill (colour, never a tick); names in a small tooltip to the right. Panel: 256 px, surface, float shadow,
fades in over 150 ms (not with reduced motion). A title that switches (category, page part) is the name with a chevron. Settings list: one card, four areas in two
columns, rows of at least 44 px (name 14 px bold, sentence 13/18 muted). Setting row: 12 px above and below, name 15 px bold, one sentence 14 px muted with a "More"
link (12 px, 24 px target), control on the right from 760 px. No new colour, font or radius.
