# Now

State on 2026-12-24, 09:50 IST. **Rewritten at every release, never appended to, 450 words at most.** Old text goes; the history is in `progress.md`.

## Live

- `298a2a4c2` on https://mechdost.com since 2026-12-24, about 09:40 IST. Newest migration: 0181 (174 applied).
- Shipped that day: demo removal stage 1, the clean-up, working Mechanic Network settings (0180), sign-in before checkout, coupon FIRSTORDER (0181, paused), one cart one order.
- Check: `gh run list --workflow deploy.yml --limit 1` is green, and `grep ^IMAGE_TAG= /opt/mechdost/.env` on the server names this commit.

## In flight

- Demo mode removal stage 2 (`chore/demo-removal-2`): the JS, Hindi and browser gates block on the real build (`plans/demo-mode-removal.md`). Not reviewed yet. Left of it: moving the live code out of `src/demo`.
- `fix/hindi-crawl-findings`, on top of it: two live text bugs the new Hindi crawl found, one of them in the booking form.
- Next for checkout: two narrow double-order cases (spec 03) and the two-tab sign-in bug.
- Left for the lead: the reading order in `CLAUDE.md` and the skills (a prepared patch waits for the founder's yes).

## Waits on the founder

Entries in `questions-for-user.md`, which starts with the ten to ask first; the default is in use meanwhile.

- Q-DEMO-1: still show the made-up site to partners? Default: it stays until the last stage.
- Q-DEMO-2: 40 of 58 pages are over 180 KB and not gated (account, garage, portals). Lighter, or an own limit? Default: only the twelve shop pages are gated.
- Q-REVIEW-1: ask every buyer for a review? Default: yes, as built.
- Q-FIRST-4: a budget or end date for FIRSTORDER before Resume? Default: none, and it stays paused.
- Q-BOTS-1: block AI and SEO scrapers? Default: nothing is blocked.
- Q-USTAAD-WS-1: may a workshop owner who is an approved mechanic use the network? Default: yes.
- Q-OPTOUT-1: a separate WhatsApp switch for work messages? Default: one switch.
- Q-PAYAUTH-1: switch on `payment.authorized` in the Razorpay webhook events. Default: off; money is safe either way.
- Q-SKF-2: which vehicles is VKWY 63000 for? Default: held back.
- Q-MOTUL-1: which discount off the MRP? Default: no customer prices.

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
