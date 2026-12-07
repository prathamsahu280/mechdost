# Research: leaderboards and "Ustaad of the Month" (2026-12-08)

Task: founder batch 2026-12-08 (decisions "Mechanic Network: Hunar Points …"): area leaderboard (monthly + all-time
Hunar, city and area) and Ustaad of the Month. Web research, 12 pages opened; pages that refused automated fetches are
marked "snippet" and carry less weight. Not legal advice.

## Findings

### Stack Overflow (reputation leagues, serial-vote reversal)

- Reputation "leagues" per site with a time window; the sidebar highlights the best **new** users of the window,
  because new users who earn rep from peers keep a young community alive (stackoverflow.blog 2010).
- A **daily automated job** plus staff reviews reverse serial votes (many votes from one user on another in a short
  time). The receiver sees a neutral "voting corrected" event; deliberate manipulators get timed suspensions.
- An arXiv study of reputation gaming lists voting rings (in one thread and across threads), revenge voting and linked
  accounts; signals: closed groups that mostly answer and accept each other, answers within minutes, rep jumps far above
  peers. Advice: keep vote-level metadata and review whole rings.

### Reddit helper programmes

- r/help "Helper" → "Expert Helper" flair from comment karma in the help subreddit. Criticised because karma is not
  the same as genuinely helpful (TechCrunch 2023). Lesson: raw votes are a weak proxy; weight best answers.

### Discourse (snippet)

- "New User of the Month" badge for two newcomers a month, counting likes weighted by who gave them (accounts older
  than a month).

### Duolingo leagues

- Weekly leagues of 30 matched on study habits and time zone, promotion and demotion, illegitimate XP removed, opt-out
  by making the profile private (Duolingo blog). The small, matched pool makes winning feel possible.
- A qualitative study (forum posts + 15 interviews) reports harms: XP farming, stress, demotion despite meeting goals,
  "herding" into cheating, learning loss.

### Strava Local Legend

- The title goes to whoever completes a segment **most often in 90 days, regardless of speed**; only public
  activities count; members can opt out. Consistency and local presence over raw performance.

### Research on leaderboards and motivation

- Na & Han (2023, Internet Research): people kept at the top grow complacent and chase easy points; people kept at the
  bottom try harder, then give up. Recommendations: relative views with neighbours, regular resets, nobody sits at #1
  forever, avoid frustration.

### Indian gig-worker recognition

- **Urban Company** Partner Awards: 40+ partners felicitated, shortlisted on engagement and customer connection; meant
  to recur across cities; also performance-linked stock.
- **Ola "Heroes of Ola"**: monthly, city by city, from customer feedback; non-cash recognition, a ceremony with
  families invited, stories shared publicly. No consent process described for names and photos.
- **Zomato**: zone-level Top 10 awards and goods/voucher prizes (snippet for some), no cash.
- Common pattern: per city, felicitation, family pride, goods rather than cash. None documents consent: our explicit
  opt-in before using a name or photo publicly goes further, and is what DPDP asks for.

## What we built (core) and why

| Choice                                                                               | Rests on                                  |
| ------------------------------------------------------------------------------------ | ----------------------------------------- |
| Per-city winner per IST month; area tab next to the city tab                         | Ola, Zomato, Strava, Duolingo small pools |
| Monthly board resets each month; all-time beside it                                  | Na & Han (resets), Stack Overflow leagues |
| Viewer sees their own rank even off the page                                         | Na & Han (relative view)                  |
| Only verified, active, unrestricted, consenting members; staff/official accounts out | Strava (opt-in public), DPDP consent      |
| Shortlist shows monthly Hunar, best answers, helpful %, strikes; admin decides       | Stack Overflow / Reddit (votes ≠ help)    |
| Strike or restriction this month removes from the shortlist                          | Stack Overflow suspensions, arXiv         |
| Non-cash reward: discount-only Coins, badge, appreciation post                       | Ola, Zomato, Urban Company; spec 20       |
| Name and photo public only after the winner's own consent; initials otherwise        | DPDP; Duolingo/Strava opt-outs            |

## Extras (proposed; built behind admin switches or queued)

1. **No repeat winner within N months** (setting `ustaad.month.no_repeat_months`, default 6, 0 = off): built; keeps
   the award reachable (Na & Han).
2. **Minimum active days in the month** (setting `ustaad.month.min_active_days`, default 0 = off): built; a burst of
   farming cannot win (Strava, Duolingo harms). Active day = an IST day with a Hunar ledger row.
3. **Runner-up mentions** (switch `ustaad.month.runner_up_mentions`, default off; up to 2 names in the appreciation
   post, badge-free, coin-free): built as a switch (Zomato, Urban Company).
4. **Member nominations** (members suggest, admins decide, no self-nomination): queued, Q-UOTM-2.
5. **"Rising Chhotu" newcomer award** (first 90 days): queued, Q-UOTM-3 (Stack Overflow new users, Discourse).
6. **Vote-anomaly cleaning before ranking** (drop same-pair serial votes): the nightly ring check of spec 23 § 14
   already exists; a monthly re-check before the shortlist is queued with Q-UOTM-2.
7. **Felicitation moment** (city manager visits the garage, family welcome): an offline idea for the founder, Q-UOTM-3.

## Sources

- https://stackoverflowteams.com/help/serial-voting-reversed
- https://stackoverflow.blog/2010/09/04/customizing-stackexchange-com/
- https://arxiv.org/html/2111.07101v2
- https://techcrunch.com/2023/08/24/reddit-mod-helper-program-update-moderation-protest/
- https://meta.discourse.org/t/weekly-or-monthly-best-new-user-badge/60065 (snippet only)
- https://blog.duolingo.com/duolingo-leagues-leaderboards/
- https://duolingo.deconstructoroffun.com/mechanics/leagues
- https://ar5iv.labs.arxiv.org/html/2203.16175
- https://support.strava.com/hc/en-us/articles/360043099552-Local-Legends
- https://www.emerald.com/insight/content/doi/10.1108/intr-12-2021-0897/full/html
- https://www.urbancompany.com/blog/highlights-from-the-very-first-urban-company-partner-awards
- https://olacabs.com/media/in/press/ola-launches-heroes-of-ola-a-multi-city-program-to-recognize-outstanding-driver-partners
- https://indiantelevision.com/mam/zomato-celebrates-its-exceptional-delivery-partners-distributes-30000-rewards-in-less-than-a-week/
