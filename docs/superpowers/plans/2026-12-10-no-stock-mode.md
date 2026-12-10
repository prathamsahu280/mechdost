# No-stock mode (`inventory.track_stock`) - plan, 2026-12-10

Founder (2026-12-09): "make it so like we wont really ask for stocks of any shops , the stocks per shop is a no go for now so we will only ask for the products they sell and enable the selling okay?"

Design (brainstormed with the lead's accepted interpretation): one global admin setting, default off. Listing = product + price + on/off. Nothing runs out; nothing reserved or deducted. DB columns and CHECKs stay (no migration).

## Steps (done, in order)

1. Registry: `inventory.track_stock` (boolean, default false, globalOnly) in `packages/shared/src/settings.ts`; category Orders; en + hi label and help.
2. `packages/db/src/repo/stock-mode.ts`: `TRACK_STOCK` SQL fragment (one uncorrelated settings read), `freeStock(alias, cap)`, `stockTracked(db)`, `UNTRACKED_ON_HAND = 9999`.
3. Read paths: `BUYABLE_OFFER` (catalogue, admin prices, recommendations), cart `availability()` (cap `CART_MAX_QTY`), checkout quote lateral + `max_free`, quote line costs, routing ranking (own holds only count while tracking).
4. Write paths: `placeOrder` skips `reserveStock`; routing `moveReservations` releases foreign holds then returns; accept `holdEveryItem` commits holds at the shop and releases foreign ones; `takeFromShelf` is a no-op. `releaseExpiredReservations` unchanged (only old holds remain).
5. Listings: new offer without count gets 9999 while off; price request `onHand` optional; CSV plan/template ignore the stock column; bulk-list ignores `--on-hand`.
6. API: `trackStock` on inventory list and `/shop/me`.
7. UI: hide stock fields (shop prices, onboarding, new product, CSV card, admin offers), `ShopPauseToggle` replaces the stepper. Accessibility lead rules: native button, visible text label that changes with state, `aria-disabled` while saving, polite live status, 44 px target, alert for errors.
8. Tests: `packages/db/test/no-stock-mode.test.ts` (off: 0-stock listing buyable, cart 99, nothing touched; on: today; mixed both ways; new listing default), shared CSV, API inventory, registry, order-views. Test DBs track stock by default (`stockDefaults: true` for the real default).
9. Docs: decisions, CLAUDE.md rule 3, specs 03/04/07, runbooks, progress, learnings.

## Risks

- Default flips behaviour on deploy (intended). Existing active holds finish normally.
- Tracked-mode order, tracking turned off, accept: holds at the accepting shop commit (shelf decrements) - correct.
- Untracked order, tracking turned on, accept: re-hold from shelf or `STOCK_NOT_HELD`, admin reroutes.
