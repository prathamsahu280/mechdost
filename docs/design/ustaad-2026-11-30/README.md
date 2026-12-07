# Mechanic Network redesign proposal (2026-11-30)

> **Names since 2026-12-08:** "Izzat" in this proposal is now **Hunar Points** (Hindi **हुनर**), and the Hindi network
> name is **उस्ताद अड्डा**; Hindi tab words changed too (spec 23 § 18). The prototype keeps the old words as a record.

Founder on the live network (video 2026-11-30): "not up to the mark … the likes comment tab … is horrible … the UI can
improve a lot". This is a **proposal for approval**; no product code changed. Prototype: `index.html` (open it in a
browser; the strip on top switches English/Hindi and light/dark). Published privately as an Artifact for review.

Kept from the approved design (spec 23, design doc, decisions U1/U4): dock Home · Ask · + Create · Jobs · Me, the
Chhotu → Naya → Pakka → Bada → Master ladder, Izzat (not spendable), "Kaam ka" (useful), request-only messages with a
hidden phone, the no-money safety line on jobs, smart correction suggest/auto/off. MechDost tokens: navy, accent,
brass; Manrope headings, DM Sans body, Noto Sans Devanagari.

## What changes, per screen, and why

| Screen          | Now (live)                                                                                | Proposal                                                                                                                                                                                                                                                                                                        | Why                                                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Post action bar | Five boxed columns, the count stacked over the word ("0 / Comment"), a green WhatsApp box | One quiet "tool strip": icon + count on one line; like pops with a small burst, "Kaam ka" turns the spanner and floats "+1 Izzat"; Share is a WhatsApp-green text button, not a box                                                                                                                             | Founder: "horrible". One-line counts are how every feed people already use reads; the reward lands where the tap happened |
| Post card       | Same card for every kind, kind pill tiny                                                  | Each kind gets its own body: fix log as numbered Problem → Reason → Fix steps with part/time/voltage facts; tip as a quoted brass card; poll with filled bars; photos as a 1 + 2 mosaic with "+2"; PDF as a file card                                                                                           | A fix log is the network's most valuable content (problem × vehicle × fix); it should read like a job card                |
| Social proof    | None                                                                                      | "Ramesh and 17 others found it kaam ka" with three faces                                                                                                                                                                                                                                                        | Shows that respected Ustaads vouched, which is what juniors trust                                                         |
| Replies sheet   | (founder: "the comment tab doesn't look good")                                            | Bottom sheet with grab handle, Best first / Newest, the best answer pinned in a brass frame with who chose it, threaded replies with a rail, voice notes as play + waveform + length, composer "Reply as Suresh · Pakka Ustaad" with a hold-to-talk mic                                                         | Q&A is the core loop; the best answer must be the first thing seen                                                        |
| Home            | Empty grey circles while stories load; "Questions waiting" said "none"                    | Stories row with ringed unseen / grey seen and "Your story"; a designed empty state ("No stories yet today…"); a waiting question card with Answer and "Not my line"; shortcuts show counts ("3 new", "5 near")                                                                                                 | The live row looked broken; a waiting question gives a reason to open the app daily                                       |
| Profile         | Buttons wrapped into two uneven rows                                                      | A navy ID card (rank in brass, verified, 4 stats, skills); one row Follow · Message · more; tabs Posts / Best answers / About                                                                                                                                                                                   | One primary action, and the card doubles as the WhatsApp ID card look                                                     |
| Me              | Long stack; tapping a choice hid the dock (live bug)                                      | ID card with live Izzat, "N mechanics you helped this week", metal level emblems (Chhotu steel → Naya bronze → Pakka silver → Bada gold → Master enamel; the current one lit with YOU), three meters that fill, a medal case, My choices as a segmented control + switches with a "Saved." note; the dock stays | Progress at a glance; the dock never disappears                                                                           |
| Medals          | Flat cards marked "Not yet"                                                               | Collectible medals: ribbon, metal rim (bronze / silver / gold), navy or orange enamel, one icon each; speciality steps Shuru → Pakka → Mahir = bronze → silver → gold with progress to the next step; locked = dashed outline + progress, never greyed (spec 23 U4); tap to shine                               | Founder: "more flashy … rewarding"                                                                                        |
| Moments         | None                                                                                      | Full-screen celebration for medal earned, best answer chosen (+10 Izzat) and level up (after staff approval): rising medal or shield, rays, confetti, Share and Done                                                                                                                                            | Spec 23 already sends `ustaad.badge_earned` / `ustaad.level_up` with a "celebration sheet in app"                         |
| Photos          | Could not open photos on live                                                             | Tap a photo: full-screen viewer, swipe between photos, pinch to zoom (1–3×), swipe down to close, "2 / 4" counter, arrows and Esc for keyboard                                                                                                                                                                  | Founder bug                                                                                                               |
| Header          | "Mechanic Network" + icons                                                                | Same, title never wraps; message dot for unread                                                                                                                                                                                                                                                                 | Small fix                                                                                                                 |

## Interactions

- **Double-tap to like** (post text or photo): the second tap must land within **300 ms** and **24 px** of the first,
  and each tap must move under **10 px** and last under **400 ms**, so a scroll or a long press never likes. Taps on
  buttons, links, poll options, inputs and video controls are ignored. A double tap only ever likes, never unlikes; the
  like button is the keyboard and screen-reader way and toggles both ways. A big heart bursts where the finger was.
- **Photo tap vs double tap:** a single tap on a photo opens the viewer only after the 300 ms double-tap window; a
  double tap inside the window likes instead. In the viewer a double tap also likes the post.
- **Tool strip motion:** like = pop + small burst; Kaam ka = spanner turn + "+1 Izzat to <author>" (helpful_received
  +1 goes to the author); save = bookmark fills; share = quick lift; replies = sheet springs up. Counts tick.
- **Pull to refresh** on Home (touch): a wrench follows the finger and spins; new posts slide in. A "1 new post" chip
  appears when someone posts while you read.
- All motion is transform and opacity; no blur on scroll; with reduced motion every state changes at once.

## Engagement loops, and why each is honest

| Loop                         | What the member sees                                                                      | Honest because                                                                                                                                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Answer → Izzat               | Posting a reply shows "+2, answer sent to Sonu" and the Izzat chip ticks                  | Spec 23 § 9.1 ledger default `answer_posted` +2                                                                                                                                               |
| Helped someone               | When the asker marks it kaam ka: "You helped Sonu", +1, and the weekly helped count ticks | `helpful_received` +1; the weekly count is the existing rolling 7-day number (decision U4)                                                                                                    |
| Best answer → medal progress | Celebration "+10 Izzat"; the speciality medal bar moves (24 / 40 to Mahir)                | `best_answer` +10; speciality steps are the spec rules (Pakka 10, Mahir 40 best answers)                                                                                                      |
| Medal earned / level up      | Full-screen moment, Share to WhatsApp                                                     | Only spec 23 seed badges (Battery expert, Two-wheeler doctor, Helping hand, First post, Pehla sawaal, Pehla jawab, Founding Ustaad; Wiring wizard is off); level up only after staff approval |
| Fresh posts / live replies   | "1 new post" chip, a reply count ticking, "Live" dot while the author reads               | Real events only in the build; the prototype simulates them on a timer                                                                                                                        |

No streaks, no fake counts, no loss framing, no nagging. Izzat is never spendable (locked).

## Research (feed cards, reactions, reply sheets)

Quick search, 2026-11-30 (snippets read, full texts not opened):

- Nielsen Norman Group, "Bottom sheets": a partial overlay suited to phones for temporarily important content that
  stays dismissible; grab handle collapses it; Back must dismiss it (https://www.nngroup.com/articles/bottom-sheet/).
  The replies sheet follows this (handle, close button, Escape/Back, scrim tap).
- Material Design, bottom sheets: don't open a tall sheet full screen, it pushes the top out of reach
  (https://m1.material.io/components/bottom-sheets.html). The sheet stops at 86 % height.
- eBay Playbook, bottom sheet: never open a sheet from a sheet (https://playbook.ebay.com/design-system/components/bottom-sheet).
  Profile and photos open as pages, not stacked sheets.
- ThePrint on voice-led services for informal workers: voice notes and WhatsApp are their main channel
  (https://theprint.in/ground-reports/voice-based-banking-for-low-literate-indians/2610584); Microsoft Research on
  voice content for low-literacy users in Bangalore (https://microsoft.com/en-us/research/wp-content/uploads/2016/02/CHI201120Sambasivan20et20al.pdf).
  This is why voice stays first-class in replies (play + waveform + length, hold-to-talk composer).

No single app's look is copied: the tool strip, fix-log card and brass best-answer frame are MechDost's own.

## Questions for the founder (to approve)

See the report in the conversation; once approved, the build follows this prototype screen by screen.
