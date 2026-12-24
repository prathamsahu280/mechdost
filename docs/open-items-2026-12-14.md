# Open items — audit of all docs and memory, 2026-12-14

Read-only sweep of `docs/questions-for-user.md` (QFU), the PENDING table and recent entries in `docs/decisions.md` (DEC),
`docs/progress.md` (PRG), `docs/specs/08-admin-console.md` (SPEC08) and the lead's memory reminders. Closed items are left
out. QFU's Open table was pasted four times that day. The line numbers this list gave are question ids since 2026-12-24; answered
questions are in `docs/questions/`.

## A. Founder decisions (most important first)

1. **Q-DCODE-WA-1** delivery code on WhatsApp: (a) keep it off WhatsApp (recommended), (b) authentication template, (c) utility "delivery PIN" template. Branch held (Q-DCODE-WA-1, Q100).
2. **Q-LADDER-1** mechanic price on parts: discount % (ready at 5 %), cities, from which level. Off everywhere (Q-LADDER-1).
3. **7-day credit (PENDING #25)**: after RBI digital-lending advice from a CA or lawyer. Built, off, ₹0 limit.
4. **Q-VOICE-1** "Speak to type" (audio goes to Google or Apple). Off (Q-VOICE-1).
5. **Courier PINs (Q-CG-1 to Q-CG-5)**: ₹40 charge and "3 to 6 days", COD for courier PINs, Hindi district names, the five 2022 districts, refusals.
6. **Sell on order (Q-SOO-1 to Q-SOO-7)**: shop price above the customer's price, one shop per order, delivery charge, GST split, mechanic discount, oversized packs, the "2–4 days" promise. Safe defaults live.
7. **Roadside**:
   - mechanic pay, cash-only, workshop routing, rating and photo shown to customers (Q-RSA-MECH-1 to 5);
   - auto-cancel time (Q-RSA-OPEN-1, default: never, staff re-alerted at 45 min);
   - check the district and PIN list (Q-RSA-DIST-1).
8. **Q-VPH-1** cut-out engine for owner vehicle photos: tap-to-cut, overnight HD, both, or paid Cloudflare. Related: year required, plate blur, AI renders, workshops seeing the owner's photo (Q-VPH-3/4/5/7).
9. **Q-USTAAD-WS-1** a workshop owner who is also an approved mechanic: keep access or refuse; also confirm the cleanup SQL.
10. **Ustaad of the Month (Q-UOTM-1 to 3)**, **Q-LADDER-2 to 4**.
11. **Q-BOTS-1** block AI and SEO scrapers in Caddy (one line).
12. **Q-WA-AI-1/2** open the WhatsApp AI auto-reply to all customers (tested on test numbers).
13. **Coins**: anti-farming guard and earn rate (Q-COINS-1, PENDING #19), Garage cost and fine constants.
14. **Q-STAFF-SESS-1** 30-day cap on staff sessions. **Q-LOC-1 to 3** area aliases, machine-made Hindi post-office names, admin screen. Staff-preview titles on /ustaad.
15. **Tax and legal**:
    - who issues the GST invoice (Q97, Q41, PENDING #9);
    - GST on coupons (Q114);
    - credit notes, second approver, second capture (PENDING #21 to #23);
    - account-deletion erase job (Q122);
    - COD bank-detail retention (Q115);
    - job-photo purge (PENDING #20);
    - "faulty labour" definition (Q111).
16. **Referral and promotions package** (Q31 to Q47, "अपने छोटू को लाओ"): on hold.
17. **Many smaller UX, wording and network items**: Q-NT, Q-SWA, Q-COD-2 to 4, Q109, delivery agents (Q-DA2 to 5, Q-DLV-W1 to W3, Q-DCP18/19), savings (QSV1 to 3), Mechanic Network blocks (Q-U1 to Q-U-JS1, Q-SIM-1 to Q-PP-F5), Garage AI questions (Q-GAR-1 to Q-GARAGE-AI-6), PENDING #1, #2, #5, #6, #11, #12, #14, #16 to #18, #26, #28 to #33.

## B. Founder actions outside the code

1. **Grievance Officer, 24x7 takedown contact and CIN** (Q-GRIEV-1, Q-U4, Q15b): needed before launch; the site says "To be announced".
2. **Meta Business verification and display-name approval** (Q-OTP-WA-META): blocks WhatsApp login codes and delivery-code templates.
3. **Private R2 bucket `mechdost-vehicle-photos`** plus the R2 token and `R2_*` keys (Q-AUDIT-1): owner photos are unavailable until then.
4. **`img.mechdost.com`** on Cloudflare (Q-R2-PHOTOS-1).
5. **Check the published Returns policy** has no return window (Q-RETURNS-DB-1).
6. **Template resubmits to Meta**:
   - Hindi "उस्ताद अड्डा" wording (Q-ADDA-WA-1);
   - "My Garage" name (Q-VEH-NAME-1);
   - Q-NT templates;
   - the two Hindi templates Meta marked MARKETING.
7. **Supabase "Enforce SSL"** (Q23); mechdost.com in Firebase authorised domains; support@ and grievance@ mailboxes (Q30, Q98); Resend domain (Q79); Firebase SMS budget alert (Q-OPS-3).
8. **Push notification keys** (Q103); Razorpay webhook refund events (Q107).
9. **Legal**:
   - "Genuine parts only" wording (Q110);
   - seller agreement text (Q77);
   - Mechanic Network counsel set (Q-UC1 to 7);
   - Garage AI data terms (Q-GARAGE-AI-1).
10. **CERT-In 180-day logs** (Q-UF1). **Real fix for Firebase password guessing** (Q-SEC-2): the lead still owes a recommendation. **Reset the WhatsApp app secret** (Q94).
11. **OEM photo permission** (Yamaha, Ola, Suzuki): deferred. **Regenerate the Higgsfield key.**
12. Optional: an external uptime monitor for `/ready`.

## C. Built but held / not shipped

1. Delivery code on WhatsApp: branch `worktree-agent-a170ebd3317bebe41`.
2. WhatsApp login codes: design only, waits on Meta.
3. 7-day credit: branch `worktree-agent-a03edc50102ca5c2d`.
4. Admin Option B: in progress; full-stack checks running.
5. **Built and off in production**:
   - Garage AI, Speak to type, mechanic price, credit;
   - owner vehicle photos (bucket missing);
   - seller agreement, shop photo uploads, COD switches, labour promise;
   - coin earn rate 0;
   - push (no key);
   - scraper block.
6. DB hang fix (max_pipeline + reply deadline + ops keep-warm + auto-heal): branch `fix/db-pipeline-deadline`, held after the transaction trial (see the 2026-12-14 decisions entry and progress).
7. Parked ideas: pull-cord theme switch, the motionsites demo, the design-upgrade restore tag (never pushed), 18 unmerged old branches to clean up.

## D. Planned work not started (builder work)

1. **Audit follow-ups**:
   - error fallbacks hide actionable codes;
   - idempotency race on Ustaad posts;
   - roadside opt-in can untick everything;
   - PaperPatch CHECK;
   - Ustaad media cap;
   - `rsa_bill_dispute` missing `rsaCode`;
   - B-H2 and B-H3;
   - zero-total online order.
2. **Nice-to-have WhatsApp templates**; the NOTIFY trigger on `notification_outbox`; a 24 h egress measurement.
3. **SPEC08 "Later" items**:
   - staff invite by email;
   - exports (events dataset, stored export files with a job, export history);
   - analytics rollups;
   - an `errors:read` permission;
   - editable business pages;
   - per-PIN courier control;
   - a shared field component;
   - rider stats.
4. **Mechanic Network screens** (Q-U-CE1 to 7, Q-U-DM1, Q-U-DW1 to 4, Q-SIM-4); **delivery pay and payouts**; **Garage refinements**.

## E. Unclear — needs confirming

1. Q-MX-4 / Q-USTAAD-WS-1 cleanup SQL run?
2. Q-PURGE-4 and the Firebase login deletion: done by the 2026-12-10 purge?
3. Vehicle catalogue migration 0139 and pass 2 applied?
4. `WA_ACTION_SECRET` and `USTAAD_SHARE_SECRET` set?
5. Q12-B and PENDING #7 (reverse geocoding): overtaken by the PIN polygons?
6. Q69, Q70, Q19 and Q23: superseded?
7. Q232: HP and BPCL drafts waiting for photos.
8. Q-DA1 and Q-QB-1: answered rows still in the Open table.
9. Delivery lapse test: needs one prepaid order.
10. Q-OPS-3: SMS budget alert created?
11. Other pending Meta templates.
12. Q-STMT-1: likely replaced by the reply-deadline work.
13. Q-SEC-2: recommendation owed.
14. Q-SIM-3 and Q-SIM-5.
15. The 10 held vehicle photos.
16. Dependabot and branch housekeeping.
