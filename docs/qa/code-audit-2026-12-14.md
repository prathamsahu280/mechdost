# Code audit 2026-12-14 (recent risky code, last five days)

Founder 2026-12-14: "audit the code and database and stuff and look for stuff thats buggy". Scope: commits since 2026-12-09. Read
the code, looked for a failing case, fixed only what a test proved. Companion to `log-audit-2026-12-14.md` (logs and advisors).

## Result

One real bug (low severity), fixed with a test. Every other area was read to the line and held; the reasons are below.

| #   | Severity | Where                                                        | Bug                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Test                                                                                            | Fix                                                          |
| --- | -------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 1   | low      | `packages/shared/src/staff-wa-words.ts` `cleanParam` (l. 21) | Cut a value at 59 UTF-16 units. An emoji (or any astral character) straddling the cut left a lone high surrogate. The value goes into the WhatsApp outbox `payload` (jsonb), where Postgres refuses a lone surrogate, so the insert fails and, because staff alerts are queued inside the transaction of the change they announce, the change fails with it (a partner application with an emoji in the name near character 60, an item title the same way). | `packages/shared/test/staff-wa.test.ts` "never cuts an emoji in half" (red before, green after) | The cut drops a trailing high surrogate before the ellipsis. |

## Areas

1. **WhatsApp senders** (`whatsapp-send.ts`, `shop-notifications.ts`, `service-notifications.ts`, `refunds.ts`, `staff-wa-alerts.ts`, `notices.ts`,
   `assignments.ts`, `roadside-messages.ts`, `ustaad/whatsapp.ts`, `routes/whatsapp-webhook.ts`, `notify/staff-wa-button.ts`, `staff-wa-actions.ts`).
   Checked: every caller goes through `queueWhatsApp` (event switch, Meta approval per language, person's own switch); every dedupe key carries the
   entity, the version or the person, so a retry queues nothing and a second offer/version rings again; params carry codes, counts, item names, last four
   digits of a phone, never a GST number, customer name, address or full phone; the webhook verifies HMAC over the raw body in constant time before
   parsing, dedupes each tap on `webhook_events`, and the token is claimed with one conditional UPDATE (`issued`, not expired, same staff member) inside a
   transaction with the permission and city scope re-read at click time; a failing `routeOrder` runs in a savepoint, so a refusal never leaves a half-routed
   order. Found: bug 1 only.
2. **Refunds and payments** (`refunds.ts`). Checked: idempotency key unique with `ON CONFLICT DO NOTHING`; the reservation is one conditional UPDATE
   (`reserved + amount <= amount`, plus the CHECK); lock order request -> bill -> payment; integer paise; refunds go to the original method (`mode source`)
   or a staff-paid bank/UPI refund for COD, never to a wallet; WhatsApp "refund processed" is deduped per refund id. No read-then-write race found.
3. **Checkout savings** (`savings.ts` shared and db, checkout route, order list, email). The server is the only source (quote estimate, ledger,
   order snapshots); placed orders read the `order_items.mrp_paise` snapshot, delivered ones the ledger; reversal is floor-telescoping so partial refunds
   never reverse more than was saved; the admin switch `customers.savings_enabled` is honoured on the quote, the order list, the savings routes and the
   email. Nothing found.
4. **Area search** (`/v1/geo/localities`, `pincode-localities.ts`). The typed text is only a bound parameter and is folded to letters and digits
   before use; LIKE patterns are escaped anyway; q is 2 to 40 characters, limit at most 12; 90 per minute per IP; cache key is path plus normalised
   `q`, `limit`, `locale`; trigram GIN indexes exist. Nothing found.
5. **Cart and reorder** (`cart.ts`). Writes run under the customer's user-row lock; the stock cap uses `availability()` (track_stock aware through
   `freeStock`); `CART_MAX_QTY` and 20 lines hold in one conditional statement; reorder looks the group up by `user_id` and code, so a foreign code is 404.
   Nothing found.
6. **Admin overview counts** (`adminOverviewCounts`). Each queue is filtered by the caller's per-permission city scope (`scopeFilter`), a missing
   permission yields `null`, applications only for an all-cities grant, counts only (no contact details). Nothing found.
7. **Recently viewed and roadside mechanics.** The POST body is `.strict()`, at most 20 views, slug regex, consent required, one user-row lock; roadside:
   the mechanic routes derive the caller's application ids server-side (`mechanicIdsOf`), a foreign id is 404, paused or suspended mechanics are
   excluded from offers and from accept, the profile save checks ownership and the city switch. Nothing found.

## Considered and fine

- Staff button token spent after a refusal (`rejected`): by design, one tap one decision; the alert can be re-sent by the next version.
- A tap whose handler throws after the webhook row was written is not retried by Meta: the token stays `issued` (the claim rolled back) and the staff
  member can tap again.
- `queueRsaOfferWhatsApp` messages every role of the workshop: same audience as the bell.
- Cart `add` on a pack whose stock fell below the quantity already held lowers the line to stock: that is the stock cap, reported as `QTY_CAPPED`.
- Bell uses `applications:review`, the WhatsApp alert `partners:approve`: both are held by the same roles today; the tap re-checks `partners:approve`.
