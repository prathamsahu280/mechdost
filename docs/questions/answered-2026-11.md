# Questions answered in November 2026

Moved out of `docs/questions-for-user.md` on 2026-12-24, newest answer first. The words of the entries are the old ones. Added on that day: the headings, the line under each heading, labels such as "Needed for:", and answers that point to an entry of the decisions or progress log. "Above" and "below" in a text mean the old table. A later decision may differ: `docs/rules-in-force.md` says what holds today.

### Q-U-ELIG: Who may use the Mechanic Network

Info, answered 2026-11-30 · asked 2026-11-30 · **answered 2026-11-30**

Mechanic Network access = workshops (owner + staff) and approved mechanics;
test accounts linked, test posts kept for now. Built (decisions 2026-11-30).

### Q-GAR-2: WhatsApp for garage reminders?

Asked 2026-11-29 · from "My Garage v3 (builder A, 2026-11-29)" · **answered 2026-11-30**

**Q-GAR-2 — ANSWERED 2026-11-30: yes, garage reminders go on WhatsApp too** (wired; see decisions 2026-11-30). Original question: **WhatsApp for garage reminders.** Email is built (2026-11-29: `garage_paper_due|part_due|service_due`, en + hi, to owners who kept the email channel on; please read the texts in Admin, Notifications, Emails). WhatsApp is not mapped: a reminder names the vehicle (free text), which a Meta utility template may not carry.

Default: no WhatsApp until you approve a code-only wording (for example "A paper of your vehicle needs attention, open My Garage") and a Meta template. **Update 2026-11-29 night:** on your "submit the new ones that we might need", `garage_paper_due` (paper name from the fixed list + date) and `garage_service_due` (date) were submitted to Meta without the vehicle name (wording in `docs/runbooks/whatsapp-templates.md`). Still not sent: the sender is not wired; say yes to wire it once Meta approves.

### Q-GAR-PAINT: Vehicle paint colour

Decision, P2 · asked 2026-11-29 · from "Admin → My Garage (builder, 2026-11-29)" · **answered 2026-11-30**

**Vehicle paint colour.** **Answered 2026-11-30 (founder): "yes we can save the vehicle colour to our account instead of the device".** Built: `vehicles.colour` holds a paint id (migration 0130), the vehicle create/patch API takes `colour`, and a paint saved on a device moves to the account once.

### Q-GAR-ADDPRESET: Add flow pre-selection

Decision, P2 · asked 2026-11-29 · from "My Garage fix batch (2026-11-29 night)" · **answered 2026-11-30**

**Add flow pre-selection.** The demo opens "Add vehicle" with TVS Jupiter, 2024, petrol already picked; the simulation found this leads to wrong saves.

Default used: kept as in the demo. Change to nothing pre-selected? **Answered 2026-11-30: "start it empty"** (built: decisions 2026-11-30 "Add vehicle starts empty").

### Q-DA1: Submit the two delivery WhatsApp templates to Meta?

Authorization · P1 · asked 2026-11-27 · **answered 2026-11-29**

**Submit the two delivery WhatsApp templates to Meta?** `delivery.agent_invite` and `delivery.offer` (spec 24, runbook `whatsapp-templates.md`).

Default meanwhile: not submitted; agents get the email and the bell only.

Needed for: Delivery agents

Default until it was answered: Not submitted

Answer: Yes, submitted 2026-11-29; the invite was refused and replaced. See Q-WA-INVITE; approved by 2026-11-30, progress "WhatsApp senders wired".

### Q218: "Add my vehicle to my garage"

Discuss (user, 2026-11-23) · P2 · asked 2026-11-22 · **answered 2026-11-29**

**"Add my vehicle to my garage".** User 2026-11-22, up for discussion: My Vehicles exists (spec 01/06); clarify what "my garage" should add (vehicle profiles with service history, reminders, fitment filter, documents?).

Answer: Built as My Garage. decisions 2026-11-29 "My Garage v3 adopted (founder, Q218-B)".

### Q-SES-4: A password change keeps the other devices signed in

Asked 2026-11-29 · **answered 2026-11-29**

**Q-SES-4 - DONE 2026-11-29 02:00 (founder request, built on branch `worktree-agent-a9031843c304260b0`, not merged):** "a password change shouldn't end a sign in unless they opt: sign out of other devices during the password change." Built as `POST /v1/me/password` with an unchecked "Also sign out of my other devices" and a device resume (decision 2026-11-29). Forgot password keeps signing everything out. Nothing for you to decide; two things to know: staff must enter a phone code again after changing their password, and phone-only legacy sign-ins (from before the device list) end on any change.

### Q-WA-INVITE: The rider invite was refused as marketing: reword it?

Asked 2026-11-29 · **answered 2026-11-29**

**Q-WA-INVITE — ANSWERED 2026-11-29 (founder: option 1)** — was: Founder OK'd submitting WhatsApp templates (2026-11-29 11:35). Submitted 6:
`partner_delivery_offer` en/hi and `partner_delivery_application` en/hi are pending Meta review;
`partner_delivery_invite` en/hi was REJECTED with `INCORRECT_CATEGORY` (Meta reads "invited to join" as marketing).
Options: (a) reword as a follow-up to the person's own application ("Your MechDost delivery agent application moved
ahead. Finish joining: ...") and resubmit as utility under a new name (cheap, only for people who applied);
(b) resubmit as marketing (needs marketing opt-in, costs several times more per message).

Default: (a), and invites to
people who never applied stay email/SMS-free until decided.

### Q218-B: My Garage: which parts to build first?

Asked 2026-11-28 · **answered 2026-11-29**

**Q218-B — ANSWERED 2026-11-29 04:15 (founder):** build My Garage v3 (design `docs/superpowers/specs/2026-11-29-my-garage-design.md`, decisions 2026-11-29).

Earlier wording: **Q218-B (Decision, P1) My Garage build scope** (demo `docs/design/my-garage-2026-11-28/index.html`, research
`docs/superpowers/specs/2026-11-28-my-garage-research.md`): which parts to build first? Default proposal: (1) service
book from real orders/jobs + fits shelf + km update, (2) road-ahead service due with admin rules, (3) papers expiry +
reminders, (4) spend; plate lookup later.

### Q-U-B9: Reports grouped per item

Asked 2026-11-29 · **answered 2026-11-29**

**Q-U-B9 — BUILT 2026-11-29 (builder G5, migration 0129; the founder approved "all ranked improvements") Reports
grouped per item.** One queue item per item and reason with N reporters (`ustaad_report_reporters`; the clock stays
from the first report; every reporter hears the outcome).

Default of "not built" was withdrawn: it was a lead blunder.

### Q-U-G15: Promotion targeting

Asked 2026-11-29 · **answered 2026-11-29**

**Q-U-G15 — BUILT 2026-11-29 (G5) Promotion targeting.** Cities and vehicle types (none ticked = everyone) set with
the same `ustaad:promotions` permission, plus a live English and Hindi card preview in the form.

### Q-U-G14: Members and joins counter

Asked 2026-11-29 · **answered 2026-11-29**

**Q-U-G14 — BUILT 2026-11-29 (G5) Members/joins counter.** Members now, joined today / 7 / 30 days, active this
week, per city in the caller's scope, at the top of Admin → Ustaad → Members.

### Q-U-B12: Takedown item picker

Asked 2026-11-29 · **answered 2026-11-29**

**Q-U-B12 — BUILT 2026-11-29 (G5) Takedown item picker.** Search by the author's handle or words, choose the item;
no id to paste. A person is acted on from Members (a takedown removes content).

### Q-U-P29: The limit of photos per post

Info · asked 2026-11-29 · **answered 2026-11-29**

`ustaad.posts.max_photos` is capped 1-10 in settings; the composer follows the live value (built).

Answer: Built, as the text says.

### Q-U-LEAD8: ReCAPTCHA badge

Asked 2026-11-29 · **answered 2026-11-29**

**Q-U-LEAD8 — BUILT 2026-11-29 (G5) reCAPTCHA badge.** The inline badge is hidden and Google's required sentence
with its Privacy Policy and Terms of Service links is shown under the sign-in form and the application-status phone
step, in English and Hindi (`auth.recaptchaNotice`).

### Q-DC-2 (2026-11-29): How applicants get their reference

Asked 2026-11-29 · **answered 2026-11-29**

**Q-DC-2 — ANSWERED 2026-11-29 02:15 (founder):** "we can give them their code … send it on whatsapp and email … if the
same user is logged in … the application status page … without the code since its their account". Build (lead
ruling to keep the enumeration fix): signed-in applicant → application linked to the account (OTP-proved phone),
code shown + "Track my application" in the account; signed-out applicant → same "received" screen, code sent to the
typed email (Resend, now) and WhatsApp (when the channel is on); never shown on a signed-out screen.
**Changed 2026-11-29 ~14:20 (founder "Ask them to sign in to apply"):** the signed-out path is retired; riders sign in to apply (spec 24 "Rider applications need sign-in", built, branch not merged).
**BUILT 2026-11-29** (branch not merged): spec 24 "Rider application reference". Still yours: submit the WhatsApp
template `partner_delivery_application` to Meta when you approve templates (`pnpm wa:templates`, dry run first).

### Q-GAR-5: Admin screens for My Garage

closed 2026-11-29 · asked 2026-11-29 · from "Admin → My Garage (builder, 2026-11-29)" · **answered 2026-11-29**

the admin screens for the catalogue, paper lead days, flags and odometer review are built (spec 08 "My Garage").

Earlier wording: **Q-GAR-5 (Info) Admin screens.** Editing the catalogue, paper lead days, flags, odometer void / confirm and the per-model interval overrides (`garage_part_overrides`, seeded with Royal Enfield Classic 350 and TVS Jupiter; re-confirm the Jupiter figures against the TVS PDF) have repo functions and tables but no admin screens yet (spec 08).

Earlier wording: **Q-GAR-5 (Info) Admin screens.** Editing the catalogue, paper lead days, flags and odometer void / confirm have repo functions and tables but no admin screens yet (spec 08).

### Q-GAR-SHELF: "Fits your vehicle" shelf

Decision, P2 · asked 2026-11-29 · from "Admin → My Garage (builder, 2026-11-29)" · **answered 2026-11-29**

**"Fits your vehicle" shelf.** The catalogue has no per-model fit data, so the shelf links to oil, battery and tyres narrowed by vehicle type. Real per-model fit (and example prices like the demo) needs fit data in the catalogue.

Answer: "Link to shop for now". decisions 2026-11-29 "My Garage v4 approved for release".

### Q-PIN-1 (2026-11-29): Four PINs without a boundary

Asked 2026-11-29 · **answered 2026-11-29**

**ANSWERED 2026-11-29: keep the 2025 map; customers can edit the PIN (decisions.md).** Four live PINs have no boundary. 492006, 492007, 492011 and 492017 are absent from the 2025 Department of Posts polygons (and 492002, 492005 are tiny rectangles). Until polygons exist, a person there still sees the nearest-PIN choices.

Default used: choices. To fix: upload an outline per PIN in Admin → PIN areas, or tell us the post office's own map. Also check with the local post office whether 492006/492007 were merged into 492012/492014/492004 (research README, "Ten most important conflicts").

### Q234: Mechanic Network Saved: three choices

ANSWERED 2026-11-28 (decisions.md): posts only; constants; no offline · P2 · asked 2026-11-28 · **answered 2026-11-28**

**Mechanic Network Saved: three choices** (design `docs/superpowers/specs/2026-11-28-mechanic-network-saved-design.md`). (a) "Send to my WhatsApp" for saved questions, jobs and lessons needs a public-safe link for those kinds (posts already have the teaser link) — build it? (b) Make the collection limit (20) and the suggested names (Wiring / Part prices / Tips) admin settings? (c) Let members keep voice notes / videos on the phone for offline use?

Needed for: Saved upgrade (spec 23 § 21i)

Default until it was answered: (a) posts only; (b) code constants; (c) no

### Q-STT-1: Automatic captions and summaries for voice notes and videos

Asked 2026-11-27 · from "Voice and video text alternatives (2026-11-27 night, spec 23 § 10b)" · **answered 2026-11-28**

**Q-STT-1 (Decision, P2) **ANSWERED 2026-11-28 — see decisions.md** — automatic captions and summaries for Hindi/Hinglish voice notes and videos.** Today the
author types them; nothing is transcribed. Research (builder, 2026-11-27; most Hindi accuracy figures are
vendor-reported, no independent Hinglish or Chhattisgarhi numbers exist, so a 50-clip bake-off on real garage audio
comes first):

- **Sarvam AI Saaras v3** (Indian company): ₹0.49 per audio minute pay-as-you-go
  (https://www.sarvam.ai/api-pricing); vendor WER ~19 % on IndicVoices with mid-sentence Hindi-English handling
  (https://www.sarvam.ai/speech-to-text); an independent paper puts Hindi WER at 14.5 % vs 13.8 % for the open
  IndicConformer (https://arxiv.org/pdf/2608.08235). India data-residency terms still to be read.
- **OpenAI gpt-4o-mini-transcribe** ~$0.003/min, gpt-4o-transcribe / whisper-1 ~$0.006/min
  (https://www.neowin.net/news/openai-announces-next-generation-audio-models-to-power-voice-agents/); no published
  Hindi WER; processed in the US.
- **Deepgram Nova-3** $0.0052/min (https://deepgram.com/pricing); **Google Chirp 3** ~$0.016/min and **AWS
  Transcribe** ~$0.024/min (https://awesomeagents.ai/pricing/transcription-api-pricing/); Azure lists 5 free hours a
  month (https://azure.microsoft.com/en-in/pricing/details/speech). No neutral Hindi numbers for these.
- **Self-hosted Whisper** (faster-whisper large-v3-turbo; GPU speed in
  https://github.com/SYSTRAN/faster-whisper/issues/1030): no per-minute fee and audio never leaves our server, but on
  the 4-vCPU AWS box it would run about real time and compete with web/API (estimate); a GPU box (~$380/month)
  costs more than an API at our volume.
- **Summary step:** Claude Haiku 4.5 at $1/M input, $5/M output (https://www.anthropic.com/news/claude-haiku-4-5)
  ≈ $0.0007 per summary (estimate).
- **Estimated monthly cost** (Sarvam + Haiku): ≈ ₹550 at 1,000 minutes, ≈ ₹5,500 at 10,000 minutes;
  gpt-4o-mini-transcribe + Haiku ≈ ₹350 / ₹3,200.
  **Recommendation:** bake-off of Sarvam Saaras v3, gpt-4o-mini-transcribe and self-hosted large-v3-turbo on 50 real
  clips; if Sarvam wins and its DPDP terms are acceptable, run it as a **suggestion** the author edits before posting
  (behind the `ustaad_voice` consent and a new purpose line), never auto-published. Needs: a Sarvam account/key and the
  founder's yes to send voice to a processor. **Default meanwhile:** author-typed only, no provider wired.

Answer: No automatic captions now. decisions 2026-11-28 "Founder answers to the queued questions".

### Q-QB-1: Review the starter list of banned words first?

Asked 2026-11-27 · from "Ustaad / Mechanic Network member batch B (builder, 2026-11-27 night; spec 23 § 21i)" · **answered 2026-11-28**

**ANSWERED 2026-11-28 — see decisions.md** Banned-words starter list (`packages/db/src/ustaad/starter-lists.ts`): founder/legal review before
`pnpm db:seed:ustaad-starter` runs on production.

Default: run it as is; admins edit in Admin → Ustaad.

Answer: The list stays as seeded. decisions 2026-11-28 "Founder answers to the queued questions".

### Q-QB-4: Location data in video files

Asked 2026-11-27 · from "Ustaad / Mechanic Network member batch B (builder, 2026-11-27 night; spec 23 § 21i)" · **answered 2026-11-28**

**ANSWERED 2026-11-28 — see decisions.md** Video metadata rule relaxed (SIM-F6): `udta`/`meta` without location markers are accepted; needs the
lead's security review.

Default: ship with the marker check (`©xyz`, `loci`, `location`, `gps`, case-insensitive).

Answer: Not checked at all: "Don't check at all". decisions 2026-11-28 "Founder answers to the queued questions".

### Q-DC-B11-LIVE: Run the live test of a lapsed rider offer?

Asked 2026-11-28 · **answered 2026-11-28**

**ANSWERED 2026-11-28 — see decisions.md** Offers that pass their deadline on the staff side (DC-B11): the worker now logs a heartbeat every
10 min and a `sweep_stuck` warning, and the sweep is running live (heartbeat seen 01:51, lastDue 0). The real proof
needs one live offer to lapse: switch `delivery.agents_enabled` on for Raipur with a 2-minute offer timeout, offer a
test order to rider 06, let it lapse, check the job returns to "Needs an agent", then switch everything back. Needs
your OK because it switches rider delivery on city-wide for ~10 minutes.

Default meanwhile: not run; the heartbeat
and `sweep_stuck` warning will show any stall.

Answer: Run it. decisions 2026-11-28 "Founder answers to the queued questions"; it ran later, see Q-DC-B11-RUN.

### Q-SES-1: Sessions: fix "Signed in as", sign out of all devices, device list

Asked 2026-11-28 · **answered 2026-11-28**

**Q-SES-1 - ANSWERED 2026-11-28 23:05 ("ok go ahead, build them in parallel"): A + B built now, device list in parallel. (Decision, P1) Sessions** (research `docs/superpowers/specs/2026-11-28-sessions-devices-research.md`):
fix the stale "Signed in as" (A, bug) and add "Sign out of all devices" (B) now, device list (C, new table + auth
change) after?

Default: research only until you answer.

Earlier wording: **Q-SES-1 - ANSWERED 2026-11-28 23:05 (A + B now, C approved) Sessions** (research `docs/superpowers/specs/2026-11-28-sessions-devices-research.md`):

### Q-SES-2: Does "Sign out of all devices" include this one?

Asked 2026-11-28 · **answered 2026-11-28**

**Q-SES-2 - ANSWERED 2026-11-28 23:05: includes this device. (Decision, P2)** Until the device list exists, "Sign out of all devices" also signs out this device
(Firebase cannot keep one). With the list: "all other devices".

Default: as described.

### Q-SES-3: Show a rough location in the device list?

Asked 2026-11-28 · **answered 2026-11-28**

**Q-SES-3 - ANSWERED 2026-11-28 22:55, built as C in decision 2026-11-28 "Device list":** yes, show a rough location ("any major app shows that"; "its fine even if its not the very correct city"). DB-IP
City Lite on the API, place name only (IP never stored), labelled approximate (research § 6).

### Q-U-CE2: The employer's list of applicants

2026-11-26, Ustaad Jobs · asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **answered 2026-11-27**

the employer's applicants screen needs `GET /ustaad/jobs/mine` and
`GET /ustaad/jobs/{code}/applications` (card, status, phone only when shared).

**Default meanwhile:** no applicants
screen; employers can pause, reopen, fill or close their job.

Answer: Built: the list is on the job page. See the update in Q-SIM-4.

### Q-SIM-1: A third staff test account?

Asked 2026-11-27 · from "Ustaad QA simulation (2026-11-27, plan `docs/qa/ustaad-simulation-plan-2026-11-27.md`)" · **answered 2026-11-27**

**Answered 2026-11-27 (founder): add a third staff account.** Account 08 granted community_manager (RPR); it decides appeals the other two cannot. add a third staff test account next time? Two staff accounts cannot finish a ban appeal or an unban
(the second-approver rule needs a third person); tonight those steps stop at the expected `FOUR_EYES` refusal.

### Q-SIM-2: Keep or purge the test content?

Asked 2026-11-27 · from "Ustaad QA simulation (2026-11-27, plan `docs/qa/ustaad-simulation-plan-2026-11-27.md`)" · **answered 2026-11-27**

**Answered 2026-11-27 (founder): keep the test content.** test content is KEPT for the founder's morning review (founder 2026-11-27); afterwards keep any as
starter content or purge all?

Default: keep until the founder decides.

### Q-COD-1: Live online payment before cash on delivery by approval ships

Asked 2026-11-27 · from "Q-COD-1 … 5: cash on delivery only on request (founder ruling 2026-11-26)" · **answered 2026-11-27**

~~**Q-COD-1** — live online payment before this ships.~~ **Closed 2026-11-27 (founder):** production already runs
Razorpay **live** keys (server `.env` checked: `rzp_live`). The lead's overnight "test keys" claim came from stale
decisions entries (2026-11-14, Q75) and was wrong; ordinary customers pay online, COD by approval ships as ruled.

### Q-DC-1 (2026-11-27): Test orders for the delivery simulation

Asked 2026-11-27 · from "Delivery + COD live simulation (plan `docs/qa/delivery-cod-simulation-plan-2026-11-27.md`) — answered 2026-11-27 15:10" · **answered 2026-11-27**

**Founder: yes** — the agent chains use account 01's four paid test orders of 2026-11-16, routed only to Sharma
Auto Parts (test shop, owner account 02). No refund is ever approved.

### Q-DC-2 (2026-11-27): Refunds during the simulation

Asked 2026-11-27 · from "Delivery + COD live simulation (plan `docs/qa/delivery-cod-simulation-plan-2026-11-27.md`) — answered 2026-11-27 15:10" · **answered 2026-11-27**

Moot for the run: refunds are only read, never approved (plan F4).

### Q-DC-3 (2026-11-27): WhatsApp templates off during the simulation

Asked 2026-11-27 · from "Delivery + COD live simulation (plan `docs/qa/delivery-cod-simulation-plan-2026-11-27.md`) — answered 2026-11-27 15:10" · **answered 2026-11-27**

**Founder: switch the four order WhatsApp templates (en + hi) off for the run** and back on right after
(Firebase test numbers may belong to strangers on WhatsApp). Email still sends.

### Q-DC-4: Turnstile test secret during the simulation

Asked 2026-11-27 · from "Delivery + COD live simulation (plan `docs/qa/delivery-cod-simulation-plan-2026-11-27.md`) — answered 2026-11-27 15:10" · **answered 2026-11-27**

Lead: the API already runs the Cloudflare always-pass test secret (since 12:3x), so sign-ins keep working
after the bypass ends at 16:57; the real keys are restored when the run ends.

### Q-DC-5: The "everyone" switch for cash on delivery

Asked 2026-11-27 · from "Delivery + COD live simulation (plan `docs/qa/delivery-cod-simulation-plan-2026-11-27.md`) — answered 2026-11-27 15:10" · **answered 2026-11-27**

Lead: "everyone" COD is not switched on (open the switch, read the warning, cancel).

### Q-DC-6: How many e-mails the simulation sends

Asked 2026-11-27 · from "Delivery + COD live simulation (plan `docs/qa/delivery-cod-simulation-plan-2026-11-27.md`) — answered 2026-11-27 15:10" · **answered 2026-11-27**

Default kept: ≤ 10 emails, then outbox rows only.

### Q-DC-7: The ₹1 Racer4 listing

Asked 2026-11-27 · from "Delivery + COD live simulation (plan `docs/qa/delivery-cod-simulation-plan-2026-11-27.md`) — answered 2026-11-27 15:10" · **answered 2026-11-27**

**Founder: the ₹1 Racer4 listing is his deliberate payment test price** — not a bug.

### Q-PP-F1: Partner charts: Recharts or our own?

Decision · asked 2026-11-27 · from "Partner portals UI upgrade (design `docs/superpowers/specs/2026-11-27-partner-portals-ui-upgrade-design.md` § 14) — 2026-11-27" · **answered 2026-11-27**

add Recharts (about 50–90 KB gz in a lazy chunk; it is in CLAUDE.md's stack list but not
installed) for the partner charts, or keep our own drawn SVG charts like the admin?

**Default meanwhile:** our own
SVG charts, no new dependency.

Answer: Our own SVG charts. decisions 2026-11-27 (night) "Founder: improvements approved".

### Q-PP-F2: Split the shop and workshop portals into tabs?

Decision · asked 2026-11-27 · from "Partner portals UI upgrade (design `docs/superpowers/specs/2026-11-27-partner-portals-ui-upgrade-design.md` § 14) — 2026-11-27" · **answered 2026-11-27**

split the shop and workshop portals into tabs (Today · Orders/Jobs · Stock & prices ·
Numbers · My shop/workshop), with the same content in new places?

**Default meanwhile:** yes, as designed.

Answer: Yes, split into tabs. decisions 2026-11-27 (night) "Founder: improvements approved".

### Q-PP-F3: New-order sound: on by default after the first tap, or off until the partner turns it on?

Decision · asked 2026-11-27 · from "Partner portals UI upgrade (design `docs/superpowers/specs/2026-11-27-partner-portals-ui-upgrade-design.md` § 14) — 2026-11-27" · **answered 2026-11-27**

new-order sound: on by default after the first tap, or off until the partner turns it on?

**Default meanwhile:** off until the partner taps "Turn on order sound".

Answer: On by default. decisions 2026-11-27 (night) "Founder: improvements approved".

### Q-PP-F4: Hide the shop header and footer on partner pages?

Decision · asked 2026-11-27 · from "Partner portals UI upgrade (design `docs/superpowers/specs/2026-11-27-partner-portals-ui-upgrade-design.md` § 14) — 2026-11-27" · **answered 2026-11-27**

on partner pages, hide the storefront announcement bar, phone search bar and customer
footer so the work starts ≈ 180 px higher (the Ustaad upgrade proposes the same inside `/ustaad`)? **Default
meanwhile:** keep them; the page intro moves into the partner strip.

Answer: They stay. decisions 2026-11-27 (night) "Founder: improvements approved".

### Q-PP-F5: Build the rider's per-day numbers next?

Decision · asked 2026-11-27 · from "Partner portals UI upgrade (design `docs/superpowers/specs/2026-11-27-partner-portals-ui-upgrade-design.md` § 14) — 2026-11-27" · **answered 2026-11-27**

build the small rider per-day stats API (P1) for a "delivered per day" chart next?

**Default meanwhile:** later (P1).

Answer: Build it now. decisions 2026-11-27 (night) "Founder: improvements approved".

### Q-UI-1: Bottom bar tabs of the network

Asked 2026-11-27 · from "Ustaad UI upgrade (design doc `docs/superpowers/specs/2026-11-27-ustaad-ui-upgrade-design.md` § 9) — 2026-11-27 night" · **answered 2026-11-27**

**ANSWERED 2026-11-27 — see decisions.md** Bottom bar tabs: keep today's (Home · Discover · Create · Learn · Me) or Home · Ask · + · Jobs · Me?

Default meanwhile: keep today's.

Answer: Home, Ask, Create, Jobs, Me. decisions 2026-11-27 (night) "Founder: improvements approved".

### Q-UI-2: A weekly "you helped N mechanics" note (no streaks)?

Asked 2026-11-27 · from "Ustaad UI upgrade (design doc `docs/superpowers/specs/2026-11-27-ustaad-ui-upgrade-design.md` § 9) — 2026-11-27 night" · **answered 2026-11-27**

**ANSWERED 2026-11-27 — see decisions.md** A weekly "you helped N mechanics" note (no streaks)?

Default: neither.

Answer: Yes, a weekly note, no streaks. decisions 2026-11-27 (night) "Founder: improvements approved".

### Q-UI-3: A second reaction "Kaam ki baat / Useful" beside Like?

Asked 2026-11-27 · from "Ustaad UI upgrade (design doc `docs/superpowers/specs/2026-11-27-ustaad-ui-upgrade-design.md` § 9) — 2026-11-27 night" · **answered 2026-11-27**

**ANSWERED 2026-11-27 — see decisions.md** A second reaction "Kaam ki baat / Useful" beside Like?

Default: Like only.

Answer: Yes. decisions 2026-11-27 (night) "Founder: improvements approved".

### Q-UI-4: Automatic captions and summaries later?

Asked 2026-11-27 · from "Ustaad UI upgrade (design doc `docs/superpowers/specs/2026-11-27-ustaad-ui-upgrade-design.md` § 9) — 2026-11-27 night" · **answered 2026-11-27**

**ANSWERED 2026-11-27 — see decisions.md** Auto-captions / suggested summaries through an outside speech service later (amends the spec 23 "no speech-to-text" ruling; see Q-STT-1 research)?

Default: author-written captions and summaries only.

Answer: No, typed by the author. decisions 2026-11-27 (night) "Founder: improvements approved".

### Q217: Delivery agent section

Answered 2026-11-26 · P1 · asked 2026-11-22 · **answered 2026-11-26**

**Delivery agent section.** User 2026-11-22: "we need to add a delivery agent section too … will discuss it tomorrow". New role/portal for delivery riders (assigned deliveries, pickup from shop, delivery code entry, proof, earnings?).

Default: not built until discussed.

Answer: decisions 2026-11-26 "Delivery agents (Q217): design approved".

### Q219: Mechanic forum

Answered 2026-11-26 · P2 · asked 2026-11-22 · **answered 2026-11-26**

**ANSWERED 2026-11-26: the Ustaad Network, spec 23 (see Q-U1 to Q-U6 below).** **Mechanic forum.** User 2026-11-22, up for discussion: a community for mechanics (questions/answers, tips, moderation, Hindi, linked to the mechanic role in spec 17 § E?).

### Q-segments: retire the old 2W/3W/4W "Vehicle type" select on the shop? (2026-11-25, default: keep both)

Asked 2026-11-25 · **answered 2026-11-26**

The shop now has the new vehicle chips ("Kind of vehicle": two-wheeler, three-wheeler, car & SUV, light commercial, truck & bus, tractor & farm, construction & OTR, not a vehicle) and still the older "Vehicle type" dropdown (bikes 2W / autos 3W / cars 4W). They overlap for bikes and cars.

Default used meanwhile: keep both (the dropdown also drives saved-vehicle fit). Decide whether to remove the dropdown once the chips are live and staff have tagged the untagged general products.

**ANSWERED 2026-11-26 (founder): "yes we can replace the old vehicle type drop down".** Built: the select is gone, old `?vehicle=` links redirect to the matching chip (2W → two-wheeler, 3W → three-wheeler, 4W → car & SUV). Correction to the note above: the dropdown never drove saved-vehicle fit — "Fits your vehicle" on multi-size products compares the saved vehicle's type, make and model with each size's fitment and is unchanged (spec 02 "Vehicle type select retired").

### Q-U2: speech-to-text provider (withdrawn 2026-11-26)

Asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **answered 2026-11-26**

Withdrawn by ruling: voice notes are posted as they are; no speech-to-text, no transcripts, no voice search.

### Q-U3: smart-correction LLM provider and key (Input + Decision, P1, default: Claude Haiku class, word list until a key exists)

Asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **answered 2026-11-26**

Choose the provider (default Anthropic, a small cheap Claude Haiku-class model; alternative Google Gemini free tier)
and provide the API key and model id as server env values (`SMART_CORRECTION_PROVIDER`, `SMART_CORRECTION_MODEL`,
`ANTHROPIC_API_KEY` or `GEMINI_API_KEY`). Please also confirm the provider's data terms (retention, no training on our
data); the provider is a data processor under DPDP and is not India-hosted (masking of phone numbers, plates and
names happens before every call).

Default meanwhile: the word-list engine only.

Answer: Anthropic, Claude Haiku. decisions 2026-11-26 "Claude key for Ustaad smart correction".

### Q-U-D2b: set `USTAAD_LOCATION_SECRET` on the server (Input, P2, default: unset, no distance bands)

Asked 2026-11-26 · **answered 2026-11-26**

Discover can show a rough distance band ("under 2 km", "2–5 km"…) to other mechanics, never a number (SR-29). It needs
one random server key of 32+ characters in the API's `.env` (`openssl rand -hex 24`), kept stable afterwards. Default
meanwhile: unset, so Discover shows no distance bands.

Answer: Set on the server. progress 2026-11-26 "end of afternoon session (handover)".

### Q-U-D2: Set the share secret on the server

2026-11-26, Ustaad share links, Input · asked 2026-11-26 · **answered 2026-11-26**

set `USTAAD_SHARE_SECRET` on the server (`openssl rand -hex 24`,
`docs/runbooks/deploy.md`).

**Default meanwhile:** unset, so "Share on WhatsApp" answers "not available right now"
(503); everything else in the feed works.

Answer: Set on the server. progress 2026-11-26 "end of afternoon session (handover)".

### Q233: HP pack sizes

Answered 2026-11-25 (user ruling: researched packs through --packs, see decisions) · P2 · asked 2026-11-25 · **answered 2026-11-25**

**HP pack sizes.** The HP site and scrape list no pack sizes and no prices (the "Pack sizes" column is empty on all 363 rows). Each HP product therefore has one variant "Standard pack" at price on request (net quantity 1 piece, so no price per litre). Can you send the pack sizes (and MRPs) for the HP range, or should the admin add them per product?

**Default meanwhile: one "Standard pack", price on request.**

### Q231: Show product data sheets (PDS) on product pages?

Decision · P3 · asked 2026-11-25 · **answered 2026-11-25**

**ANSWERED 2026-11-25: no.** **Show product data sheets (PDS) on product pages?** The HP and BPCL MAK imports keep each maker's data sheet link privately in `spec.sourceDocs` (never shown; no downloads feature was built).

**Default meanwhile: no.** If yes, the link opens the maker's own PDF.

### Q229: Make the crawler blocklist admin-editable (hard rule 8)

Decision · P3 · asked 2026-11-24 · **answered 2026-11-25**

**ANSWERED 2026-11-25: no, stays in code.** **Make the crawler blocklist admin-editable (hard rule 8).** robots.txt now asks 12 AI-training scrapers and 7 SEO-tool crawlers to stay out; the list is in `apps/web/src/lib/crawler-blocklist.ts`, so changing it needs a deploy. An admin setting needs `robots.ts` to read a cached API value (revalidated on save).

**Default meanwhile:** the in-code list. Also: the privacy notice should mention IP addresses in the 30-day visitor log (decisions 2026-11-24).

### Q200: AI answer-engine crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended)

Decision · P2 · asked 2026-11-17 · **answered 2026-11-24**

**AI answer-engine crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended):** allow them (CarDekho does: answers in ChatGPT/Perplexity can cite and link MechDost) or block them (Boodmo blocks GPTBot)?

**Default meanwhile: allowed, like every crawler** (`robots.txt` has no special rule).

Answer: Asked to stay out: robots.txt names 12 AI crawlers, these four among them. decisions 2026-11-24 "Photo cache, crawler rules, visitor log".

### Q216: Roadside assistance

Answered 2026-11-24 · P1 · asked 2026-11-22 · **answered 2026-11-24**

**Roadside assistance.** User 2026-11-22: "the roadside assistance you need to add that too". Spec 17 § D sketches it (tyre, starting, breakdown, towing; live location; ETA; provider network; pricing/dispatch; "My assistance requests"). To settle: who responds (our workshops / mechanics / a partner like ReadyAssist), coverage area and hours, pricing (fixed call-out fee + parts?), payment timing, live tracking yes/no.

Default meanwhile: not built; design discussion first.

Answer: Built as roadside assistance, phase 1. decisions 2026-11-24 "Roadside assistance, phase 1".

### Q223: Tata Green photos and text

Decision · P1 · asked 2026-11-24 · **answered 2026-11-24**

**Tata Green photos and text (2026-11-24).** The scrape README says tatagreenbattery.com states its text and images belong to TATA AutoComp GY Batteries and may not be reproduced without written permission, "use the photos for internal reference only". The importer is built (`pnpm db:import:tatagreen`), but publishing their photos on mechdost.com is the user's call: get written permission or a dealer/distributor media kit first. Photo rule (user 2026-11-24): never remove or paint out watermarks, URLs, copyright text or logos; a photo that carries one is left out (`--skip-photos-for`). **Answered 2026-11-24: user: "use the photos, its fine".** Contact sheets reviewed: no watermark, URL or copyright text on any photo; 3 site placeholder images left out by hash. Closed.

### Q225: Roadside refunds: auto-approve?

Answered 2026-11-24 · P2 · asked 2026-11-24 · **answered 2026-11-24**

**Roadside refunds: auto-approve?** The design says a cancelled roadside request refunds the advance "automatically". Decision 2026-11-15 says every refund waits for finance approval, so phase 1 raises the refund request automatically but finance still approves. Should roadside refunds (admin cancel, total below advance) skip approval?

Default meanwhile: approval first, copy never promises an instant refund.

Answer: **Answered (user, 2026-11-24): roadside refunds keep the approval step**, like every refund.

### Q226: Roadside WhatsApp and email messages

Answered 2026-11-24 · P2 · asked 2026-11-24 · **answered 2026-11-24**

**Roadside WhatsApp and email messages.** Phase 1 sends bell and push notices only (accepted, arrived, bill ready, refunded; offer to the workshop). WhatsApp needs Meta-approved templates and email needs catalogue templates in both languages. Which events should also go by WhatsApp and email?

Default meanwhile: bell and push only.

Answer: **Answered (user, 2026-11-24): build both**; email and WhatsApp templates are in the catalogue, nothing is sent to WhatsApp until Meta approves (runbook whatsapp-templates).

### Q228: CEAT tyres with a price only in the site's hidden data: use it as the MRP?

Answered 2026-11-24 · P2 · asked 2026-11-24 · **answered 2026-11-24**

**CEAT tyres with a price only in the site's hidden data: use it as the MRP?** 115 CEAT tyres show no price on their page but CEAT's site data holds one. **Answered (user, 2026-11-24): no.** They stay "price on request"; the hidden price is kept privately in `spec.ceatPrice.siteData` (never shown, never the MRP). Recorded in `decisions.md` (2026-11-24, CEAT and MRF tyre imports).

### Q227: Roadside: should the customer approve the bill before paying?

Answered 2026-11-24 · P2 · asked 2026-11-24 · **answered 2026-11-24**

**Roadside: should the customer approve the bill before paying?** The model is that the mechanic enters the total and the customer pays the rest. **Answered (user, 2026-11-24): no.** Safeguards instead: a per-city bill limit, an optional "Question this bill" support request (off by default), a cash-mark alert to ops.

### Q230: Roadside promotion: OK to ship the navigation change?

Check (screenshots) · P1 · asked 2026-11-25 · **answered 2026-11-24**

**Roadside promotion: OK to ship the navigation change?** The header gets a "Roadside help" item, the dock a fifth tab "SOS", the home a band right after the hero, /workshops a card at the top, search a "Roadside help" suggestion and the footer a link, all only where the city has roadside. The four main header labels became the short tab words and the tab labels one short word each so everything fits (1440 px header, 320 px dock). Screenshots (390 and 1440 px, light and dark, en and hi) are in the agent report.

**Default meanwhile:** as built. **Answered 2026-11-24 (user): approved** ("alr the roadside thingy looks good"), short labels included.

### Q221: Seller identity vs "never show the shop" (user ruling 2026-11-22)

Answered 2026-11-23 · P1 · asked 2026-11-22 · **answered 2026-11-23**

**Seller identity vs "never show the shop" (user ruling 2026-11-22).** Customer screens, emails and policies no longer name the shop. The E-Commerce Rules 2020 expect a marketplace to give the buyer the seller's name, address and GSTIN.

Default meanwhile: the seller's details appear on the GST bill / invoice PDF only, and the Terms (`policies.terms.whoBody`) say "the seller's details are on your bill". Question: is MechDost the seller of record (then the invoice is MechDost's and a shop is only a supplier), or a marketplace with independent sellers (then the bill must name them)? Please confirm with your CA. **Answered (user 2026-11-23): seller details never on the bill; the bill shows MechDost only (decisions 2026-11-23).**

### Q69: Real sign-in or the partner demo: a switch

Decision · P1 · asked 2026-11-09 · **answered 2026-11-22**

Real sign-in vs the partner demo (2026-11-09): the shop, workshop and admin demo screens run on browser data tied to the demo logins, so a real Firebase account has no demo shop behind it. Proposal: a switch `NEXT_PUBLIC_AUTH_MODE` — **firebase** (real customer sign-up, sign-in, password reset, email verification on `mechdost-dev`) for local work and the real launch, **demo** (today's role logins, code 123456) for partner demos until the portals move to the API. _Default meanwhile: the switch, demo on any deployed demo, firebase locally._

Answer: Real sign-in is on, live. decisions 2026-11-22 "Real mode switched on".

### Q70: Storefront data, API or demo: a switch

Decision · P1 · asked 2026-11-10 · **answered 2026-11-22**

Storefront data while the shop moves to the real backend (2026-11-10): the shop pages, cart and checkout must switch together, or a shopper sees one price on the product page (the nearest shop's offer) and another in the cart (the demo price). Proposal: a switch `NEXT_PUBLIC_DATA_MODE` — **api** (catalogue, search, cart, checkout and orders from the API; needs real sign-in) and **demo** (today's browser data). Turned on only once cart and checkout are on the API too.

Needed for: Storefront / deploy

Default until it was answered: `demo` until cart + checkout are built; `api` locally for development and tests

Answer: Real data is on, live. decisions 2026-11-22 "Real mode switched on".

### Q213: Change password inside the account

Build · P2 · asked 2026-11-22 · **answered 2026-11-22**

**ANSWERED 2026-11-22 (built): "Change password" inside the account.** Today a signed-in user can only reset through "Forgot password?" (phone code or email). Build Account → Security → Change password (current + new, re-auth, all sessions signed out)?

Default: build it next in the queue.

### Q171: Build the real-sign-in configuration in CI?

Decision · P1 · asked 2026-11-15 · **answered 2026-11-16**

CI builds only the demo configuration, so a bug that breaks the real-sign-in build (firebase + api) is not caught until the day production switches (found 2026-11-15: the wishlist heart broke that build; fixed). Add a CI job that builds `NEXT_PUBLIC_AUTH_MODE=firebase` + `NEXT_PUBLIC_DATA_MODE=api` on every push (about 3 more build minutes per push)? **Answered by default 2026-11-16 (nobody objected): yes, added** as the `web-real-mode` job in `.github/workflows/ci.yml` (build only).

### Q172: The MechDost logo file

Input · **Answered 2026-11-16** · asked 2026-11-15 · **answered 2026-11-16**

**ANSWERED 2026-11-16: user said "you can put the logo yourself, it is in the Downloads, convert it to svg".** Built: traced SVGs (`apps/web/public/brand/`), light + dark variants, icons, manifest, header/footer/email use the logo; the logo keeps its own colours (navy `#092349`, orange `#f67411`), the site accent stays `#ea5728` (decisions 2026-11-16). If you later have a vector master, send it and the files are swapped. **Logo** (user sent the MechDost logo image in chat, 2026-11-16: navy "D" with a wrench and an orange smile, "Mech" navy, "Dost" orange). Please put the original file in the repo (`apps/web/public/brand/`, SVG preferred, else a large PNG; plus a light/white version for dark mode if you have one). Note: the logo orange looks like about `#f47b20`, the site accent is `#ea5728`.

Default meanwhile: keep the current mark until the file arrives; then use the logo as supplied, keep `#ea5728` for buttons, and make a white version for dark mode (decisions entry when done).

### Q173: WhatsApp templates from here

Authorization · P1 · asked 2026-11-15 · **answered 2026-11-16**

**WhatsApp templates from here.** I can add a CLI (`pnpm wa:templates`) that reads the template catalogue in the repo and submits missing ones to Meta (WhatsApp Business Management API), then lists each one's status (approved/pending/rejected). It needs, in `.env` / the server's secrets (I will not read or print them): `WHATSAPP_BUSINESS_ACCOUNT_ID` and a system-user token with `whatsapp_business_management` permission (the sending token may already have it). Submitting creates templates on your Meta account, so I show the list first and submit only when you say go. Also: please tell me the names (and languages) of the templates Meta approved, so I can match them to the catalogue. **CLI built 2026-11-16 (not merged yet):** (1) `pnpm wa:templates` prints every template in English and Hindi and checks Meta's rules, with no network and no credentials; the list is in `docs/runbooks/whatsapp-templates.md`. (2) Put `WHATSAPP_BUSINESS_ACCOUNT_ID` (the WhatsApp Business Account id, digits) in `.env`; the sending token `WHATSAPP_ACCESS_TOKEN` is reused if it has `whatsapp_business_management`, else add `WHATSAPP_MANAGEMENT_TOKEN`. (3) `pnpm wa:templates --status` (read-only) shows what Meta has; add `--save` to store the statuses so Admin → Notifications shows them and only approved templates are ever queued. (4) Only when you say go: `pnpm wa:templates --submit --yes` creates the missing ones (never edits or deletes). Since you already registered the English ones by hand, they are skipped; compare their wording with the runbook table. Still needed from you: the go-ahead, and the template names/languages Meta approved (or run `--status` and read it).

Default meanwhile: submit nothing.

Answer: Yes: "u can submit the 14 missing whatsapp templates to meta". decisions 2026-11-16 "WhatsApp go-ahead and real-API test sends".

### Q193: Quote WhatsApp templates for Meta

Input · P2 · asked 2026-11-16 · **answered 2026-11-16**

**Quote WhatsApp templates for Meta.** Four utility templates were added to the catalogue (`quote_price_ready`, `quote_reply`, `quote_price_ending`, `quote_closed`; bodies in English and Hindi in the locale files, spec 10). They are submitted with the others once the template CLI exists (Q173).

Default meanwhile: nothing is sent; the events stay off in Admin → Notifications.

Answer: Yes: the four quote templates were part of the 14 submitted. decisions 2026-11-16 "WhatsApp go-ahead and real-API test sends".

### Q194: Bill PDFs attached to emails

Decision · P2 · asked 2026-11-16 · **answered 2026-11-16**

**Bill PDFs attached to emails** (user 2026-11-16: "for the bills emails cant we just attach the bill pdfs right there?"). Yes — Resend supports attachments; we need a server-side PDF of the bill (service bill, order receipt), generated when the "bill ready" / "delivered" / "payment received" email goes out. GST tax invoices with gapless numbers also wait for Q97 (who issues: MechDost or the shop); until then the PDF is labelled "bill" / "receipt". **Built 2026-11-16 on a branch (not merged): the four emails (`service_bill_ready`, `service_completed`, `order_delivered`, `payment_received`) carry a Bill/Receipt PDF in the customer's language; pdfkit chosen (Devanagari shapes correctly; ruling in decisions.md 2026-11-16, spec 10). Still for you: nothing blocks it. Two small notes: Hindi text copied out of the PDF comes out in glyph order (it looks right and prints right), and a "Download bill" button on the web pages is not built (say if you want it).** Original default: build it next, after the real-API pass bug fixes; vet the PDF library against the dependency policy first. Verified in a real mailbox 2026-11-16 (user: "the pdf was attached").

### Q195: API rate limit per IP vs shared mobile IPs

Decision · P1 · asked 2026-11-16 · **answered 2026-11-16**

**API rate limit per IP vs shared mobile IPs** (real-API pass 3, 2026-11-16: five signed-in sessions from one PC got `429 Too many requests` on `/v1/me`, cart, notifications). The global limit is 600 requests/min **per IP**; in India many mobile users share one carrier IP (CGNAT), so a busy evening could block real customers. Proposal: count signed-in requests per account (e.g. 300/min each) and keep a per-IP flood guard at a higher ceiling (e.g. 3000/min); anonymous traffic stays per IP; sign-in/OTP limits unchanged.

Default meanwhile: unchanged (600/IP) until you say yes.

Answer: Yes: per account when signed in, per address for guests. decisions 2026-11-16 "API rate limits per account for signed-in visitors".

### Q196: Free-delivery text on the cart page

Decision · P2 · asked 2026-11-16 · **answered 2026-11-16**

**Free-delivery text on the cart page** (QA pass 3 bug 7, 2026-11-16). The charge rule is unchanged: per shop group, threshold = the PIN's value, else the shop's, else the city setting (spec 03 "Delivery charges"). The checkout summary now names the threshold that applied to each shop group. The cart page, which has no PIN or shop yet, still says "Free delivery on orders from {city setting}", which can differ from a shop or PIN override. Options: (a) leave it (default), (b) reword it to "Free delivery from {city setting} at most shops", (c) hide it on the cart and show it only at checkout. Not changed now because `/cart` is 0.2 KB under the JS budget. **Answered by default 2026-11-16 (QA pass 4):** the cart and the checkout fallback now say "Delivery charges depend on your PIN code and the shop. You will see them at checkout." (no amount); the per-group threshold hint stays at checkout. Revise if you want the city amount back.

### Q106: UI state audit: also run it on real sign-in screens?

Decision · P2 · asked 2026-11-15 · **answered 2026-11-15**

ANSWERED BY IMPLEMENTATION 2026-11-15: the real-sign-in screens now run in an API-mode audit on a mocked API (typed fixtures parsed with the shared schemas, signed-in Firebase user seeded in the browser, no emulator, no database), chunk G of the audit, manual only (runbook ui-test-catalogue § 9.7). Nothing to decide unless you want a seeded emulator + Postgres run too (slower, tests the real API).

Needed for: UI state audit coverage

Default until it was answered: Covered by the mocked-API audit; DB/API suites cover the server side

### Q113: GitHub Actions stopped running jobs

Authorization · **Answered 2026-11-15** · asked 2026-11-15 · **answered 2026-11-15**

**Answered: the user made the repository public "just for now" (Actions free). Secret scan of the full history before relying on it: no `.env` ever committed; every key-shaped string is a test fake or a `.env.example` placeholder. Revisit (spending limit, or self-hosted runner off the prod server) before making it private again.** Original: GitHub Actions stopped running jobs (2026-11-15 ~06:08 IST): "recent account payments have failed or your spending limit needs to be increased" (Billing & plans).** CI and **deploys are blocked**; production still runs the 14a15a9 build (emails, refunds, account API). Not deployed yet: bell + push, trust wording, home service, admin tiers 1–2, job photos, shop tier 1 (their migrations are already applied and are backwards compatible — checked). Options: (a) fix billing / raise the Actions spending limit (fastest); (b) make the repo public (Actions free); (c) a self-hosted runner on the AWS server; (d) authorise a one-off manual deploy from this PC (build + push images to GHCR + compose pull on the server). Default meanwhile: keep building and gate locally (`pnpm check` + local `next build` budget measure); nothing deployed until you choose.

### Q140: The Privacy page's deletion link

Decision · P1 · asked 2026-11-15 · **answered 2026-11-15**

**Resolved at merge 2026-11-15 (not a user question):** the Privacy link now opens the support tier 2 deletion request (`DELETION_SECTION_ID`, test `apps/web/test/privacy-deletion-link.test.ts`). Original: Account deletion (catalogue tier 2, item 6): the Privacy page only links to Account -> Support with `topic=account_deletion` (`apps/web/src/lib/privacy-hooks.ts`), because the support ticket kind from "Support next tier" is not on this branch. When that branch merges, swap `ACCOUNT_DELETION_HOOK` for its route (or make the support screen read `topic`).

Default: the link opens the support section and the customer types the request.

### Q102: "100% genuine" + seller clause

Asked 2026-11-15 · **answered 2026-11-15**

Answer: Yes: "genuine parts only" clause in the seller agreement; confirmed fake → product pulled, seller can be suspended. Wording admin-editable. Decisions 2026-11-15 (second answers).

### Q104: COD refunds

Asked 2026-11-15 · **answered 2026-11-15**

Answer: UPI ID or bank details on the support ticket, stored encrypted; same finance approval queue; paid by hand, marked paid with the UTR.

### Q105: 30-day labour promise

Asked 2026-11-15 · **answered 2026-11-15**

Answer: Yes, admin-configurable (on/off + days, off by default); shown on workshop pages and bills when on.

### Q95: smoke test

Asked 2026-11-14 · **answered 2026-11-14**

Answer: User: "we can do the emulator test on real backend". The test writes accounts and an order to the launch database. Append-only event and audit tables refuse DELETE, and orders and users are protected by foreign keys, so cleanup = a data reset **before** real products and shops are added (pending the user's OK).

### Payments at launch

**Answered 2026-11-14**

Answer: COD + Razorpay; **test key for now**, live keys later. Needs `NEXT_PUBLIC_RAZORPAY_KEY_ID` (test key id) as a repository variable, Razorpay keys in the server `.env`, and the webhook secret (Q75).

### First super admin

**Answered 2026-11-14**

Answer: User will say later which phone.

### First catalogue

**Answered 2026-11-14**

Answer: User will send the product list and a vendor (shop); I prepare the CSV import and the seller invite.

### Delivery at launch

**Answered 2026-11-14**

Answer: Own delivery only; courier hand-over later.

### PIN codes at launch

**Answered 2026-11-14**

Answer: All Raipur PIN codes, and admin-configurable (agent building it).

### WhatsApp login codes

**Answered 2026-11-14**

Answer: SMS only (Firebase) for now; WhatsApp only for updates.

### Q75: Razorpay webhook

Asked 2026-11-12 · **answered 2026-11-14**

Answer: **Done (test mode):** the user added the webhook in the Razorpay test dashboard. URL `https://api.mechdost.com/webhooks/razorpay`; events `payment.captured`, `payment.failed`, `order.paid`; secret from the local `.env`, also set on the server. Live mode needs its own webhook and secret later.

### Workshops at launch

**Answered 2026-11-14**

Answer: User will add 1–2 workshops later.

### Monitoring

**Answered 2026-11-14**

Answer: Both now: Sentry (errors) and PostHog (analytics). User creates the projects and shares the keys.

### Staff at launch

**Answered 2026-11-14**

Answer: Only the owner (super admin) at first.

### Q96: Raipur PIN codes

Asked 2026-11-14 · **answered 2026-11-14**

Answer: As loaded: 19 city PINs active, district towns loaded but off, 492006/492007 kept active as aliases, Kumhari out. All switchable in Admin → Settings → Service area.

### Monitoring regions

**Answered 2026-11-14**

Answer: PostHog EU cloud (server-side forwarding, no browser script) and Sentry in the EU region (de.sentry.io).

### Admin views of analytics/errors

**Answered 2026-11-14**

Answer: A built-in Admin → Analytics page from our own event store and orders (no PostHog embed), and an Admin → Errors panel listing Sentry issues server-side with a read-only token.

### Local vs production monitoring

**Answered 2026-11-14**

Answer: User: keep the local `.env` identical (same Sentry DSNs, same PostHog key). Local test events and errors therefore land in the production projects.

### Verified email to order

**Answered 2026-11-14**

Answer: Admin-configurable setting; default **off** (phone OTP is enough to order or book; email optional, verified when given).

### Launch type

**Answered 2026-11-14**

Answer: Soft launch on Monday. The user will provide Razorpay **live** keys; until then test keys are allowed only through `RAZORPAY_ALLOW_TEST_KEYS`.

### Coin adjustments

**Answered 2026-11-14**

Answer: Super admin only, never to their own account, with a daily cap per customer (admin setting).

### Coin earning guard

**Answered 2026-11-14**

Answer: Decide when enabling; earning stays off (0) and the settings refuse to turn on until a guard is chosen.

### Coins on shop orders

**Answered 2026-11-14**

Answer: The shop sees "MechDost Coins −₹X (paid by MechDost)" on the order; the amount is recorded as owed to the shop in a payout ledger.

### Orders near closing time

**Answered 2026-11-14**

Answer: Treat as closed when the acceptance window would pass closing: deadline = next opening + grace.

### Delivery code

**Answered 2026-11-14**

Answer: Keep the code, and also send it by WhatsApp once an authentication template is approved (Q100).

### Shop gives up an accepted order

**Answered 2026-11-14**

Answer: Back to admin to reroute (before packing, with a reason; counts against the shop's score). Today it cancels the order, so this needs building.

### Price access

**Answered 2026-11-14**

Answer: Only super admin and catalogue manager see shop prices, set customer prices and approve seller price requests (RBAC changed).

### Q7: Email (Resend)

Asked 2026-10-31 · **answered 2026-11-14**

Answer: Key was in the local `.env` and is now on the server (user approved). The DNS records for mechdost.com (DKIM, SPF on the sending subdomain) exist. Order and service emails send.

### Customer self-cancel

**Answered 2026-11-14**

Answer: Configurable separately for online-paid and for COD orders; both off by default (cancel through support).

### Shop working hours

**Answered 2026-11-14**

Answer: Each seller sets their hours, and admin can edit them. Routing shows open/closed and suggests open shops. Routing to a closed shop waits until it opens, plus a configurable grace (default 60 min).

### Hindi product names

**Answered 2026-11-14**

Answer: I translate them; the user reviews the CSV before import.

### Grievance officer + CIN

**Answered 2026-11-14**

Answer: User will say later; the support contact stays the grievance contact meanwhile (not fully compliant with the E-Commerce Rules).

### Earning model (#9)

**Answered 2026-11-14**

Answer: Decide later; launch with the price margin (admin customer prices vs the shop's price).

### Delivery charges

**Answered 2026-11-14**

Answer: Admin-configurable per shop and per PIN: the shop's charge per PIN, free delivery, or free above an amount. Chain: PIN override ?? shop override ?? city setting (agents building it).

### COD cap

**Answered 2026-11-14**

Answer: Admin-configurable, default ₹5,000. Already the setting `checkout.cod_cap_paise`.

### Q90: email squatting

Asked 2026-11-14 · **answered 2026-11-14**

Answer: "if a person has added an email then another person cant add it" — keep today's rule: first to add an email keeps it (unique in Firebase and in `users.email`); no verify-before-link change.

### Q92: Cloudflare

Asked 2026-11-14 · **answered 2026-11-14**

Answer: "we wont put cloudflare infront of the site just yet" — not now; Node 24.22.3 images done. Revisit before marketing traffic.

### Q89: demo seller onboarding

Asked 2026-11-14 · **answered 2026-11-14**

Answer: Built (default "build in the demo next session"): an onboarded seller application becomes a demo shop and the applicant's phone account becomes its owner on sign-in, as the API does; spec 07 § Demo: approved sellers reach their shop.

### Q93: Firebase admin key on the server

Asked 2026-11-14 · **answered 2026-11-14**

Answer: "its here in my local pc right just push it there too" — the local `mechdost-dev` key (the server's project) copied to `/opt/mechdost/firebase-admin.json` (600, uid 1000), mounted at `/run/secrets/`; production config accepts keys only from there; verified from the API image.

### Q85: cart on sign-out

Asked 2026-11-14 · **answered 2026-11-14**

Answer: No: the cart and the compare list stay on sign-out.

### Q86: demo controls

Asked 2026-11-14 · **answered 2026-11-14**

Answer: Yes: hide the demo "advance" / "demo reply" / "demo offer" controls before launch (launch checklist); done 2026-11-14: `SHOW_DEMO_CONTROLS` in `lib/data-mode.ts` hides them, and the account "stored on this device" note, whenever real data or real sign-in is on.

### Q34: who can refer

Asked 2026-11-01 · **answered 2026-11-13**

Answer: Admin-configurable; default **any signed-up customer**.

### Q33: referral unlock

Asked 2026-11-01 · **answered 2026-11-13**

Answer: Admin-configurable trigger and hold; default: referral coins unlock when the **friend places an order** (taken back automatically if that order is cancelled or refunded).

### Q32: referral caps

Asked 2026-11-01 · **answered 2026-11-13**

Answer: Admin-configurable; defaults **5 a month, 25 a year**.

### Q31: referral rewards

Asked 2026-11-01 · **answered 2026-11-13**

Answer: **Admin sets every reward**; no defaults (0 until configured).

### Q62: Meta Business AI

Asked 2026-11-01 · **answered 2026-11-13**

Answer: **No**: our assistant (spec 18, Q19) + human support.

### Q61: Meta billing

Asked 2026-11-01 · **answered 2026-11-13**

Answer: Already set up by the user.

### Q60: display name/badge

Asked 2026-11-01 · **answered 2026-11-13**

Answer: Already set up by the user.

### Q59: partner alerts

Asked 2026-11-01 · **answered 2026-11-13**

Answer: **Yes** to shop and workshop WhatsApp alerts (new orders, booking requests); accepting stays in the portal. User: consent not needed as a separate step — recorded as one opt-in line in the partner application/agreement (Meta requires opt-in for business-initiated messages).

### Q57: template languages

Asked 2026-11-01 · **answered 2026-11-13**

Answer: **English only at launch** — a deliberate user exception to hard rule 10 for WhatsApp templates; Hindi templates later.

### Q56: OTP channel

Asked 2026-11-01 · **answered 2026-11-13**

Answer: **Both WhatsApp and Firebase SMS** for sign-up codes; the order/fallback will be given later. Needs the custom-token sign-in design before WhatsApp OTP ships.

### Q55: WhatsApp budget

Asked 2026-11-01 · **answered 2026-11-13**

Answer: **Admin sets** the monthly alert/cap in settings (no default cap).

### Q54: WhatsApp marketing

Asked 2026-11-01 · **answered 2026-11-13**

Answer: **Yes, from launch** (opt-in recipients only, Meta Marketing Messages rules).

### Q52: business verification

Asked 2026-11-01 · **answered 2026-11-13**

Answer: Done by the user.

### Q51: Meta Business portfolio

Asked 2026-11-01 · **answered 2026-11-13**

Answer: Exists.

### Q50: WhatsApp number

Asked 2026-11-01 · **answered 2026-11-13**

Answer: Already set up by the user (details with the Meta information).

### Q82: admin catalogue screen

Asked 2026-11-13 · **answered 2026-11-13**

Answer: **Build it now**, before the website switch (includes Q26 PIN prices with nearest-shop suggestions).

### Q73: row-level security

Asked 2026-11-11 · **answered 2026-11-13**

Answer: **Keep deny-all**: only the API talks to the database; a test proves the public roles read nothing.

### Q67: security releases

Asked 2026-11-03 · **answered 2026-11-13**

Answer: **Yes**: checked official security fixes of core frameworks may skip the 3-day wait (exact version, documented exception, removed once 3 days old).

### Q64: Hindi map roads

Asked 2026-11-02 · **answered 2026-11-13**

Answer: **Show the local (English) road name** when OSM has no Hindi name.

### Q27: satellite imagery

Asked 2026-11-01 · **answered 2026-11-13**

Answer: Keep the current (Esri) imagery **if it is free** for this use; otherwise report back before launch.

### Q12: address search

Asked 2026-10-31 · **answered 2026-11-13**

Answer: Keep **OpenStreetMap** for now; Claude researches free providers that are better for Raipur addresses.

### Q76: fitment depth

Asked 2026-11-12 · **answered 2026-11-13**

Answer: **Vehicle type only** (as built): "For two-wheelers", never "Fits your vehicle".

### Q10: vehicle master

Asked 2026-10-31 · **answered 2026-11-13**

Answer: **Not needed yet**: type-level fitment only.

### Q78: invited sellers' phone

Asked 2026-11-13 · **answered 2026-11-13**

Answer: **Trust the admin's entry**: the phone the admin typed counts as verified (no OTP for invited sellers).

### Q15b: CIN + grievance officer

Asked 2026-11-01 · **answered 2026-11-13**

Answer: **Admin enters them later** in the console (placeholders until then; launch checklist item).

### Q1: post-purchase

Asked 2026-10-31 · **answered 2026-11-13**

Answer: At launch: **service reminders, disputes and order chat** (exchanges stay no, 2026-11-01).

### Q74: COD WhatsApp confirmation

Asked 2026-11-11 · **answered 2026-11-13**

Answer: Time to confirm: **set by the admin** (setting, default 2 hours). No reply → admin **"call the customer" queue**; nothing is cancelled automatically.

### Q66: COD fee

Asked 2026-11-03 · **answered 2026-11-13**

Answer: **Off by default**, admin-configurable, can be set **per PIN code**. When on, the shop collects it and passes it all to MechDost (deducted at the weekly payout); MechDost invoices it with GST.

### Q65: customer blocking

Asked 2026-11-02 · **answered 2026-11-13**

Answer: **Super admins only** (as today).

### Q29: suspension speed

Asked 2026-11-01 · **answered 2026-11-13**

Answer: **Within 60 seconds** is acceptable (today's session cache); no per-request Redis check.

### Q28: partner enforcement

Asked 2026-11-01 · **answered 2026-11-13**

Answer: Pause end date **optional** (auto-resume if set). **No fixed ladder**: the admin picks warn/pause/suspend each time. Offboarding by **one admin**. Claude drafts the suspension/notice/appeal clauses; the user's lawyer reviews.

### Q24: coins earning

Asked 2026-11-01 · **answered 2026-11-13**

Answer: Earned on: % of each delivered order, first-order bonus, workshop bookings, referrals; the admin sets every % and amount. Usable automatically after **8 days** (admin-configurable). Expiry **180 days** (admin-configurable).

### Q11: earnings and payouts

Asked 2026-10-31 · **answered 2026-11-13**

Answer: Shops: MechDost keeps the **margin** between the admin's PIN price and the shop's approved price (no separate commission). Workshops: a **flat fee per completed booking** (admin-set). Payouts **weekly**.

### Q26: pricing

Asked 2026-11-01 · **answered 2026-11-13**

Answer: **Admin sets the customer price per PIN code**, with suggestions based on the nearest shops' prices (replaces "nearest shop's price"). The admin's PIN price is what the customer sees.

### Q25: claims and cancel

Asked 2026-11-01 · **answered 2026-11-13**

Answer: Faulty/damaged/wrong item: support ticket within **7 days** of delivery. Cancelling: **only through support** (no customer self-cancel button; change from the built flow).

### Q71: launch scope

Asked 2026-11-11 · **answered 2026-11-13**

Answer: "Everything built so far": parts and full workshop booking together at launch, plus whatever else is ready (coins, bulk quotes, assistant).

### Q17: hosting

Asked 2026-10-31 · **answered 2026-11-13**

Answer: Superseded: Docker on the user's AWS server (decisions 2026-11-13 "Hosting"); no Google Cloud or Vercel needed.

### Q5: Turnstile

Asked 2026-10-31 · **answered 2026-11-13**

Answer: Widget for mechdost.com + localhost; secret in the local and server `.env`, site key in the local `.env` and the GitHub variable `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.

### Q4: Upstash Redis

Asked 2026-10-31 · **answered 2026-11-13**

Answer: Database in ap-south-1 (Mumbai); URL + token in the local `.env` and the server `.env` (given in chat: rotate the token when convenient).

### Q81: go live

Asked 2026-11-13 · **answered 2026-11-13**

Answer: Done with the user: security group 80/443, Elastic IP 13.207.157.3, deploy key (user-approved), server `.env`, DNS (A @/api, CNAME www), `DEPLOY_ENABLED=true`. https://mechdost.com live; the API waits on Q4/Q5.

### Q80: comparison data

Asked 2026-11-13 · **answered 2026-11-13**

Answer: "yes go ahead with option 1": attribute list per category in code, values edited by the admin (decisions 2026-11-13 "Product comparison").

### Q2: Payment methods at launch

Asked 2026-10-31 · **answered 2026-11-12**

Answer: Cash on delivery + Razorpay at launch (user integrated Razorpay).

### Q8: Razorpay test keys

Asked 2026-10-31 · **answered 2026-11-12**

Answer: Razorpay test keys received; kept in `.env` only. Webhook secret still to come (Q75).

### Q72: Tooling fixes

Asked 2026-11-11 · **answered 2026-11-11**

Answer: Approved ("implement the tooling fixes"): shared `.claude/settings.json` (attribution off, deny secret reads, hooks), commit-msg + secret-file git hooks, CI build/e2e/Node 22. Global settings and plugins stay with the user.

### Q3: Firebase

Asked 2026-10-31 · **answered 2026-11-09**

Answer: Dev project `mechdost-dev` (Phone + Email/Password, SMS India only). Still to do for launch: a production Firebase project and `mechdost.com` in the authorised domains.

### Q68: A pre-commit hook for Prettier?

Asked 2026-11-04 · **answered 2026-11-04**

Answer: Yes — pre-commit hook `.githooks/pre-commit` (Prettier on staged files) enabled with `git config core.hooksPath .githooks`; tested: an unformatted file was refused.

### Q49: WhatsApp provider

Asked 2026-11-01 · **answered 2026-11-02**

Answer: "i want the cheapest option": Meta WhatsApp Cloud API direct (no BSP fee or markup); MSG91 for SMS only.

### Q6: Map tiles key

Asked 2026-10-31 · **answered 2026-11-01**

Answer: Withdrawn — OpenFreeMap vector tiles need no key.

### Q13: Supabase MCP: read-write or read-only?

Asked 2026-10-31 · **answered 2026-11-01**

Answer: Leave as is: Supabase MCP stays read-write on the dev project only.

### Q14: GitHub plugin

Asked 2026-10-31 · **answered 2026-11-01**

Answer: Leave as is: GitHub plugin not configured; plain git push.

### Q15: GSTIN and registered address

Asked 2026-10-31 · **answered 2026-11-01**

Answer: GSTIN 22ABVCS4888H1ZL and address confirmed; CIN + grievance officer name later (open as Q15b).

### Q16: Which "ux superpower" skill?

Asked 2026-10-31 · **answered 2026-11-01**

Answer: Yes, obra/superpowers.

### Q18: When Redis is down: let requests through or refuse them?

Asked 2026-10-31 · **answered 2026-11-01**

Answer: Yes: general API fails open, OTP send/login fails closed.

### Q20: Bulk quotes: minimum and discount limits

Asked 2026-11-01 · **answered 2026-11-01**

Answer: 10 units minimum, no value threshold; price decided by negotiation — no discount cap, no second approver.

### Q21: Demo data before the public launch

Asked 2026-11-01 · **answered 2026-11-01**

Answer: Demo off before public launch, date TBD; ask again before going live.

### Supabase plan

**Answered 2026-11-01**

Answer: Stay on the free plan for now; revisit before launch.

### Q22: password length

Asked 2026-11-01 · **answered 2026-11-01**

Answer: Minimum 8 characters (plus blocklist, lockout, code on new devices in Phase 1).

### Coins payout

**Answered 2026-11-01**

Answer: Coins can never be paid out or withdrawn; they only give discounts (already spec 20).

### Realtime transport

**Answered 2026-11-01**

Answer: User asked to research alternatives to Supabase Realtime (own API/SSE, Firebase). Research in `docs/research/realtime-alternatives.md`; transport not final until it lands.

### Domain

**Answered 2026-11-01**

Answer: User bought mechdost.com; production domain recorded (decisions).

### Q48: realtime transport

Asked 2026-11-01 · **answered 2026-11-01**

Answer: "yeah go with firebase": Firebase Realtime Database thin pings via outbox relay, polling fallback, own SSE as plan B.
