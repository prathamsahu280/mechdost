# Instagram marketing for @mech.dost — research and plan (2026-12-24)

Account: https://www.instagram.com/mech.dost/ (new, professional). Owner's choices (2026-12-24): ₹0, organic only; the owner makes the posts, with AI; Hindi and Hinglish with English captions; the website link to Instagram is a teammate's task, not part of this.

**Ready to use:** the playbook with all 32 posts (scripts, AI prompts, Hindi and English captions), profile texts and reply templates: [`docs/marketing/instagram-playbook.html`](../marketing/instagram-playbook.html) (one file, open it in a browser). Launch Monday 2026-12-28; nine posts in three days, then four Reels and two carousels a week until 2027-01-26.

## What posts may claim

Checked on the live site and `rules-in-force.md` on 2026-12-24.

- **No workshop booking posts yet.** `GET /v1/workshops` returned 0 workshops for 492001 and 492099; both approved workshops are unpublished. Start when the first one is public.
- **Roadside help:** ask operations first whether a mechanic is available in Raipur. Text says "mechanic or workshop".
- **Delivery:** all of Chhattisgarh. "Within 24 hours" only for Raipur and parts a shop lists; elsewhere 2 to 4 days.
- **Cash on delivery** is never promised: approved customers and verified mechanics only.
- **No returns or exchanges**; faulty, damaged or wrong parts go through support.
- **Coins** are never called a wallet or cash. The coupon FIRSTORDER is paused, so no post mentions it.
- **Prices** stay out of images: they change and old posts stay up. Exception for Reels (owner, 2026-12-26): a real screen of mechdost.com may show its price. Record it again when the price changes, and do not post it after an offer on the screen has ended.
- **Name:** "Mechanic Network" in English, "उस्ताद अड्डा" in Hindi.
- **People:** a mechanic's or shop's name, face or video only with written consent.
- The support WhatsApp number runs the assistant on the Cloud API: link to it with `wa.me`; do not connect it inside Instagram or Business Suite without checking first.

## How reach works

- Watch time in the first seconds, shares and saves matter more than likes; three to four Reels a week beat bursts; reposts and other apps' watermarks lose reach ([Hootsuite](https://blog.hootsuite.com/instagram-algorithm/), [Reels](https://blog.hootsuite.com/instagram-reels/)). Mostly marketing blogs: check against our own Insights.
- At most five hashtags per post since December 2025 ([Business Today](https://www.businesstoday.in/technology/news/story/no-more-hashtag-stuffing-instagram-limits-hashtag-usage-to-just-5-per-reel-and-post-507444-2025-12-19)). Clear words in the name, caption and cover do the search work.
- The profile grid is 3:4; upload 1080 × 1440 ([Buffer](https://buffer.com/resources/instagram-grid/)).
- Public posts of professional accounts can appear in Google since July 2025 ([Metricool](https://metricool.com/instagram-indexing-on-google/)), which also helps the "mechdost" search.
- Trial Reels show a Reel to non-followers first; sources disagree on the threshold (200 or 1,000 followers), so it is a month 2 item.
- Business accounts get a limited music library: own voice or Meta Sound Collection, no film songs.

## AI content

- **Instagram (2026-12-02):** AI content that could pass for a real photo needs the AI label; without it the post is not recommended to new people. The label itself does not cut reach. Drawings and cartoons are exempt ([TechCrunch](https://techcrunch.com/2026/12/02/instagram-cracks-down-on-undisclosed-realistic-ai-generated-content/)).
- **ASCI guidelines of 2026-09-17**, in force three months after publication, so treat them as in force. Banned even with a label: fake testimonials or endorsements, exaggerated results, places that do not exist shown as real. Label needed: AI people, invented situations that affect how the product is understood ([Lex Orbis summary](https://conventuslaw.com/report/india-analysing-ascis-guidelines-on-labelling-synthetically-generated-content-in-advertising/); the ASCI text itself was not read, and label size and placement are not known).
- **Our rule:** AI makes drawings only, in brand colours and without text; words are added in Canva. Products use real photos, people are real. Changed for Reels (owner, 2026-12-26): realistic AI scenes and talking animals are fine with the AI label on; never a made-up customer, review or product photo. Voices: Sarvam text to speech. Music: Mixkit or FreePD, licence kept with the file.
- Paid or gifted creator posts carry an upfront label (`promotions-referrals.md`, ASCI).

## Tools (free plans)

| Job                    | Tool                | Limit found (changes often)                                           |
| ---------------------- | ------------------- | --------------------------------------------------------------------- |
| Drawings               | Gemini app          | About 50 images a day reported (March 2026); no free video found      |
| Carousels, covers      | Canva Free          | About 20 AI uses a month reported                                     |
| Video                  | Edits (Instagram)   | Free for now. CapCut is blocked in India                              |
| Scheduling, inbox, FAQ | Meta Business Suite | Free; first-message reply, up to 5 FAQs, comment-to-message (desktop) |
| Results                | Instagram Insights  | Free; Metricool Free (20 posts a month) optional                      |
| Not needed now         | ManyChat            | Free plan reported to stop at 25 contacts a month                     |

Official pages were not all readable; most limits come from third-party guides.

## Posting from Claude Code (owner 2026-12-24: Buffer and Metricool, each the fallback of the other)

- Both official connectors are added in the owner's own Claude Code config for this project (`https://mcp.buffer.com/mcp`, `https://ai.metricool.com/mcp`), not in the repo. Each person signs in through the browser with `/mcp`; no password or key goes in a chat or a file.
- **Buffer is first:** free, 3 channels, 10 posts waiting per channel, refilled as they go out. Schedules images, Reels and Stories and takes files from disk up to 100 MB ([Buffer docs](https://developers.buffer.com/guides/integrations/mcp.html)). Carousels are not named there: test one first.
- **Metricool is the fallback:** free, 1 brand, 20 scheduled posts a month, less than the 32 of the plan ([limits](https://help.metricool.com/mcp-limits-and-plan-requirements-h72jg)). How it takes media is not documented.
- **A post lives in one tool only.** Before moving a failed post to the other tool: check Instagram that it is not live, delete it in the first tool, then schedule it in the second. Otherwise it goes out twice.
- The owner approves every batch before anything is scheduled. Never `shareNow` and never delete without a yes.
- If both fail: Meta Business Suite by hand. By hand in any case: Story polls and other stickers.

## Measuring

- Bio links carry `utm_source=instagram&utm_medium=social&utm_campaign=bio…`. The site already counts them as `social` (`packages/shared/src/growth.ts`) and keeps them to sign-up and order (`first-touch.ts`), for visitors who allow analytics. See Admin → Growth.
- Starting targets for 2027-01-26 (our guess, not a benchmark): 32 posts, 300–500 local followers, 1 in 100 viewers shares or saves, 50+ bio link taps. Reset after two weeks.
- Weekly: Sunday make and schedule six posts; Friday read Insights and repeat the best one.

## Month 2

Trial Reels; an ad test of ₹150–300 a day for seven days on the best Reel, Raipur only; creators in Raipur, Durg and Bhilai; a weekly workshop Collab once workshops are public. Spending needs the owner's yes.
