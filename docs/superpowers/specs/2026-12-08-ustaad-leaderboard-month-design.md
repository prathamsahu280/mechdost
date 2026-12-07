# Area leaderboard and Ustaad of the Month: design (2026-12-08)

Builder D of the founder batch 2026-12-08 (decisions "Mechanic Network: Hunar Points …"). Brainstorming ran with no
live user: the founder's rulings and the lead's brief are the approved request; my own calls are marked **(call)**;
open items are in `docs/questions-for-user.md` (Q-UOTM-1 … 4). Research: `docs/research/ustaad-recognition.md`.

## Intent

Local pride ("Raipur ke top Ustaad") and a monthly thank-you that costs little and is never cash. Success: members
check their rank, the admin picks a winner in one screen, and the winner's name and photo never go public without
their own yes.

Non-goals: member nominations, a newcomer award, offline felicitation (queued); a global (all-cities) board; any
cash prize. Anti-goals: a board that shames the bottom (only the top `size` ranks are listed, plus the viewer's own
rank); a reward that turns Hunar into money (Hunar stays unspendable, spec 23 § 9.1).

## Approaches (monthly totals)

1. **Rolled-up monthly table kept by a trigger on the ledger** (chosen): `ustaad_hunar_monthly (member_id, month,
points)`; `AFTER INSERT ON ustaad_izzat_ledger` does one `INSERT … ON CONFLICT DO UPDATE points = points + delta`
   (no read-then-write; append-only ledger means insert is the only path). Board read = one indexed range per city.
   Backfilled from the ledger in the migration.
2. Sum the ledger per request (`sum(delta) where created_at in month`): simple, but the cost grows with the ledger and
   runs for every viewer.
3. Nightly job writing a snapshot: cheap reads, but "today's" Hunar shows tomorrow and needs a worker schedule.

All-time = `ustaad_member_counters.izzat` (already kept by `recordIzzat`).

## Leaderboard rules

- Month = IST calendar month of the ledger row's `created_at`. A reversal lands in the month it is written
  (it subtracts from the current month) **(call; documented)**.
- Listed: `status = 'active'`, `restricted_mode = 'none'`, `verification_state = 'verified'`, `official = false`
  (staff / MechDost accounts), latest `ustaad_directory` consent granted, points ≥ `ustaad.leaderboard.min_hunar`.
  Sponsored and MechDost-authored content already earn 0 at the ledger (locked). Banned / left are not `active`.
- Order: points desc, then member id asc (uuid v7 = joined earlier) — stable, distinct ranks **(call)**.
- City tabs: cities with at least one active member, from data (never hard-coded); default the viewer's city.
  Area: the viewer's PIN (`pincode`), label from `area_label`/`area_label_hi`; `?pin=` for another PIN in the city.
- Size: `ustaad.leaderboard.size` (default 50, 10–200) ranks at most, 20 a page, cursor = position. The viewer's own
  rank is returned even when outside the page or the size (null when not listed, with the reason code).
- Cache: the ranked list per (city, period, month, pin) in the existing per-instance `TtlCache`, 60 s; blocks are
  removed per viewer after the cache (a gap in ranks, never a re-number).
- Switch `ustaad.leaderboard.enabled` (default on): off = 404 on the API, entry links hidden.

## Ustaad of the Month

- `ustaad_month_awards`: one row per (city, month), **unique (city_id, month)**; `member_id`, `coins`,
  `coin_entry_id`, `post_id`, `public_consent` (`asked|granted|declined`), `snapshot` jsonb (rank, Hunar, best answers,
  helpful %, active days at pick time), `picked_by`, `note`, `version`.
- Shortlist (admin, city-scoped, `ustaad:read`): the closed month's board members (or the current month, marked
  "not over yet"), with monthly Hunar, best answers in the month, helpful % (helpful votes ÷ answers in the month),
  active days, strikes in the month; **excluded** when they have an active strike or a sanction this month, won within
  `ustaad.month.no_repeat_months` (default 6, 0 = off), or have fewer active days than `ustaad.month.min_active_days`
  (default 0 = off). Size `ustaad.month.shortlist_size` (10).
- Pick (`ustaad:recognition`, super admin only by default, Q-UOTM-1): only a closed month (or the current month when
  `ustaad.month.allow_current` is on, default off), member must be on the shortlist; one transaction: insert the award
  (unique index = one winner), Coins grant (`kind = adjust`, reason code `ustaad_of_month`, amount
  `ustaad.month.coins` default 500, idempotency key `uotm:<city>:<month>`, staff = the picker; discount-only, spec 20),
  badge award `ustaad_of_month` (badge row seeded, rule kind `staff_award`, the evaluator skips it), appreciation post
  (MechDost-authored by the earliest active `official` member of the network; skipped with a reason when none exists,
  retry endpoint), notice `ustaad.month_winner` (outbox), `ustaad_events`, `audit_log`, analytics.
- Consent: new purpose `ustaad_public_recognition` (append-only `consents`). The winner sees one card on network home
  ("You are Ustaad of the Month! May MechDost show your name and photo?") → yes/no. Until yes, the post and the image
  show initials and no photo; on yes, the post body is rewritten with the name (conditional update) and the image
  shows the name and photo. A later withdrawal goes back to initials.
- Badge on the card: "Ustaad of the Month · Nov 2026" from the awards (each month listed), on the member card and
  profile.
- Instagram image: Next.js route `app/api/ustaad-month-image/route.tsx` (`next/og`, already part of Next; fonts from
  `@fontsource/*` already in the lockfile, added to `apps/web`), 1080×1350 and 1080×1080; the admin's browser fetches
  it with its bearer token; the route reads `GET /v1/admin/ustaad/month-awards/{id}/share` with that token (the API
  checks the permission) and renders. Caption en + hi from the same API answer (locale-file templates).
- History page `/ustaad/month` (members): past winners per city, newest first, names per consent.

## Left to the builder

Copy in en + hi locale files; admin section placement; tests per spec 23 § 20 style.
