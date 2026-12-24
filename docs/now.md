# Now

State on 2026-12-24, 04:40 IST. **Rewritten at every release, never appended to, 450 words at most.** Old text goes; the history is in `progress.md`.

## Live

- `c6014a898` on https://mechdost.com since 2026-12-24, about 04:38 IST: demo mode removal stage 1 and the safe clean-up. Newest migration: 0178.
- Check: `gh run list --workflow deploy.yml --limit 1` is green, and `grep ^IMAGE_TAG= /opt/mechdost/.env` on the server names this commit.

## In flight

- `feat/checkout-signin-first-offer`: sign-in before the checkout form; first-order coupon FIRSTORDER, seeded paused by migration 0181. Review fixes in progress.
- `feat/settings-that-work`: Mechanic Network settings nothing read, made to work or removed.
- Demo mode removal stage 2, `chore/demo-removal-2`: JS budget, Hindi crawl and moved browser specs block on the build customers get. No customer change. Two live text bugs it found wait on `fix/hindi-crawl-findings`. Next: move the live code out of `src/demo`.
- Notes clean-up part 2: the old log entries moved to folders with this change. Left for the lead: the reading order in `CLAUDE.md` and the skills.

## Waits on the founder

Entries in `questions-for-user.md`, which starts with the ten to ask first; the default is in use meanwhile.

- Q-DEMO-1: still show the made-up site to partners? Default: it stays until the last stage.
- Q-DEMO-2: a JS limit for the 40 heavy pages? Default: none, CI prints them.
- Q-REVIEW-1: ask every buyer for a review? Default: yes, as built.
- Q-REVIEW-4: mention that request in the terms? Default: terms unchanged.
- Q-BOTS-1: block AI and SEO scrapers? Default: nothing is blocked.
- Q-USTAAD-WS-1: may a workshop owner who is an approved mechanic use the network? Default: yes.
- Q-OPTOUT-1: a separate WhatsApp switch for work messages? Default: one switch.
- Q-BOOST-1: policy wording on paid placement? Default: the "Sponsored" tag only.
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
