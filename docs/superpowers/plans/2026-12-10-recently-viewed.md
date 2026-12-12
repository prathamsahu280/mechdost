# Recently viewed restyle (demo options A and B) - plan, 2026-12-10

Founder (2026-12-10): "and also the recently viewed i think u can look for designs about it on the web and improve it too".
Standing feedback: restyle the real feature (no invented features, no copied look), theme stays, live local demo before shipping.
Research notes: session scratchpad `recently-viewed/research.md` (links; retailer patterns recalled, not re-fetched).

## Audit (today's feature)

Where: home (from 2 products), product page (other products), cart, `/shop` empty search state, `/account` (with the "Remember
products I view on this device" switch, signed in only). Lazy chunk (`recently-viewed-lazy.tsx`), cards rendered on the server
(`recentCards` server action, 64 px thumb rows in a container-based grid), Clear button, polite status, focus to the heading
after Clear. Max 10 items, newest first, device list in localStorage, account copy only with consent. Empty = renders nothing.

## What is built (demo only, production unchanged)

- `lib/recent-variant.ts`: `?rv=a|b|current`, remembered in localStorage `mechdost-rv-demo`, honoured only when
  `SHOW_DEMO_CONTROLS` (demo data + demo sign-in); production and the API build always render today's look.
- Look A "Rail": one row of tiles (picture, brand, name, price with struck MRP when above the price, availability wording),
  scroll-snap, prev/next buttons from 640 px (new keys `recent.prev` / `recent.next`, en + hi), natural Tab order.
- Look B "Panel": tinted panel with image-first tiles wrapping in container-based columns (picture, one-line name, price).
- Both: height reserved while cards load, lazy chunk unchanged, reduced motion respected, tokens only (rounded-tile / card /
  pill, bg-pill, text-ink). Clear, the account switch, tracking (`reco_*`, `recently_viewed_*`) and data are untouched.
- Not added (would invent): per-item remove, price-drop / back-in-stock badges, vehicle fit.

## Tests

`test/recent-variant.test.ts` (new); `recently-viewed-layout`, `personalisation`, `account-single-column`, `ui-consistency` still pass.

## Next

Founder picks A, B or today's. Then: make it the only look, remove the switch and the others, add the decisions entry, update
design-system.md and spec 17 (personalisation) copy, run the state audit rows for the chosen look.

## Update 2026-12-13

Founder picked B with a gentle drift, a visible scrollbar and a cap (see `docs/decisions.md` 2026-12-13). Switch, look A and the old grid removed; one row, drift rules in `lib/recent-drift.ts`, cap `RECENT_MAX` 20 / `RECENT_SHOW` 12.
