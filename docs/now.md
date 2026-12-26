# Now

State on 2026-12-24, 14:00 IST. **Rewritten at every release, never appended to, 450 words at most.** Old text goes; the history is in `progress.md`.

## Live

- `e9391f978` on https://mechdost.com since 2026-12-24, 12:20 IST. Newest migration: 0181 (174 applied).
- Shipped that day: demo removal stage 1, the clean-up, working network settings (0180), sign-in before checkout, FIRSTORDER (0181, paused), one cart one order, the booking form's texts.
- Check: `gh run list --workflow deploy.yml --limit 1` is green, and `grep ^IMAGE_TAG= /opt/mechdost/.env` on the server names this commit.

## In flight

- Sign-up hotfix, then `feat/lighter-signup` (migration 0182 first).
- Demo removal stage 2 (`chore/demo-removal-2`): reviewed, fixes under way; CI before the merge, then part (a).
- Links report ("Links" tab in Admin, Analytics): on `main`, **to be shipped** (founder, 25 December). Staff-made links later.
- WhatsApp report, beside it: on `main` too.
- Admin usability 1 and 2 (menu folds, calm Settings): on `main`. 3 (`feat/admin-usability-3`: records in the search, a price in two steps): pictures to the founder first.
- Launch offer: the coupon is **live** until 5 January; home block, shop and cart on `main` (`runbooks/launch-offer.md`).
- WhatsApp campaigns: on `main`; the templates wait for Meta, nothing is sent before the founder's go.
- QR designs (`docs/design/brand-kit-2026-12-24`, not committed): phone test before printing.
- Next for checkout: two double-order cases, two-tab sign-in.

## Waits on the founder

In `questions-for-user.md` (the ten to ask first stand at its start); defaults are in use.

- Q-LINKS-3: an own campaign name for poster 4? Default: unchanged.
- Q-QR-1: which QR designs and Instagram picture? Default: nothing printed.
- Q-DEMO-1: still show the made-up site to partners? Default: it stays.
- Q-DEMO-2: 40 of 58 pages are over 180 KB and not gated. Lighter, or an own limit? Default: twelve shop pages gated.
- Q-REVIEW-1: ask every buyer for a review? Default: yes, as built.
- Q-BOTS-1: block AI and SEO scrapers? Default: no.
- Q-USTAAD-WS-1: may a workshop owner who is an approved mechanic use the network? Default: yes.
- Q-PAYAUTH-1: switch on `payment.authorized` in Razorpay. Default: off; money is safe.
- Q-SKF-2, Q-MOTUL-1: VKWY 63000's vehicles; Motul's discount. Default: both unsold.

## Release routine

1. Work on a branch, docs in the same change.
2. Someone who did not write it reviews it.
3. Full web lint, typecheck, `pnpm test:affected`, the JS table.
4. Migrations by hand, before the push.
5. Push to `main`; GitHub tests everything, then deploys.
6. Check the live site, then rewrite this page.

Details, and the browser tests before a release: `runbooks/deploy.md` § 4.4.

## Where to look

- Rules: `rules-in-force.md`, then the task's `specs/NN-*.md`.
- Why something was decided: search `decisions.md`, and before 2026-12-11 `decisions/<month>.md`.
- What was built: search `progress.md`, and before 2026-12-11 `progress/<month>.md`.
- What was asked: `questions-for-user.md` has the open questions, `questions/answered-<month>.md` the answers.
- Where notes disagree: `plans/notes-contradictions.md`.
- Everything else: `README.md`.
