# Mechanic Network: approved prototype vs live (2026-11-30)

Prototype: `docs/design/ustaad-2026-11-30/index.html` (founder-approved). Live: web `d5074f76` + the fixes below.
Method: the prototype's markup and CSS (Home `#s-home`, `postHTML()`, `.proof`, `.shortcuts`, `.feedtabs`) read
against `apps/web/src/app/[locale]/ustaad/page.tsx`, `components/ustaad/home/home-live.tsx` and
`components/ustaad/feed/post-card.tsx`; live layout checked with the local api-mode state audit (`API-USTAAD-FEED-`,
320–1920 px, light/dark, en/hi, long text). Founder requests in this round: the social-proof line, hashtags as plain
text, "the feed of it too and the home page of it", and the Home tile row bug.

## Feed (post card)

| #   | Prototype                                                                             | Live before                                                                 | Status                                                                                          |
| --- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| F1  | Hashtags plain accent text `#SelfStart`                                               | grey pills                                                                  | **Built** `d5074f76`                                                                            |
| F2  | "Ramesh and 17 others found it kaam ka" with up to 3 faces                            | none                                                                        | **Built** (usefulBy API: never the viewer, blocked, muted or left; followed first)              |
| F3  | Header: name alone on line 1; rank plate + verified tick + "5 h · Golbazar" on line 2 | rank tag next to the name, time (+ vehicle segment) below, no tick, no area | **Built** (post author gains `verified`, `areaLabel`; same public facts as the member card)     |
| F4  | Kaam ka float "+1 Izzat to <author>"                                                  | same (false: a post's Kaam ka never touches Izzat, spec 23 § 21i-U2)        | **Corrected** to "+1 kaam ka for <author>"; founder to decide if post Kaam ka should earn Izzat |
| F5  | "Live · Ramesh is reading replies"                                                    | none                                                                        | **Not built** (founder dropped it 2026-11-30)                                                   |
| F6  | Kind tag (POLL / FIX LOG / TIP) on every post kind                                    | tag only for templates (fix log, tip, …); a plain poll has none             | **Built** (`kindPoll`, plain polls)                                                             |
| F7  | Photos as a 3-up mosaic with "+2" on the last                                         | carousel strip                                                              | Open (needs a layout decision: the carousel is what the swipe viewer opens from)                |
| F8  | Poll footer "126 votes · 2 days left"                                                 | votes + closed/open state                                                   | **Built** ("2 days left" / hours / minutes, `pollTimeLeft`, en + hi)                            |

## Home

| #   | Prototype                                                                                                  | Live before                                                                     | Status                                                                                                              |
| --- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| H1  | Shortcut tiles all one size, count as a small line under the label ("3 new", "5 near", blank on others)    | count line only on Ask/Jobs; the Jobs tile dropped out of the row (founder bug) | **Fixed** as a badge on the icon (row stays one line at every width); prototype's text line is the alternative      |
| H2  | 4 tiles: Questions, Jobs, Learn, Dukaan                                                                    | 5: Ask, Jobs, Dukaan, Learn, More                                               | Open (More holds the other sections; keep unless the founder wants 4)                                               |
| H3  | Feed heading row: "Work from the garages" with For you / Following as a segmented control on the right     | tabs on their own row under the heading                                         | **Built** (switch on the heading row, wraps on phones)                                                              |
| H4  | Waiting card eyebrow "WAITING FOR AN ANSWER · 2 KM AWAY", note "Sonu · Chhotu · 18 min ago · 1 voice note" | eyebrow without distance                                                        | **Built**: asker rank ("Sonu · Chhotu · 18 min ago · voice note"); **not built**: distance (needs member locations) |
| H5  | Desktop right rail                                                                                         | rail widened the page 450–580 px with one job (long title)                      | **Fixed** (one 0-minimum column)                                                                                    |
| H6  | Pull to refresh with a wrench                                                                              | same                                                                            | Same                                                                                                                |

## Not in the prototype, kept live

- The "pin your garage" card and the rules link on Home (product requirements).
