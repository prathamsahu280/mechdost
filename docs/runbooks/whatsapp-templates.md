# WhatsApp templates: submit, check and switch on (`pnpm wa:templates`)

Decision 2026-11-16 (see `docs/decisions.md`), Q173, spec 10. The catalogue is `packages/shared/src/whatsapp.ts`; the
text of each template (English and Hindi) is the whole file `packages/shared/src/notify-templates/{en,hi}.json` (not in the ICU locale files, which are precompiled at build time: spec 16 incident 2026-11-22); button labels
and sample values are `packages/shared/src/whatsapp-meta.ts`. The CLI is `apps/api/src/notify/wa-templates-cli.ts`.
Nothing is submitted to Meta unless you run `--submit --yes`.

## Variables (names only; never put values in docs or chat)

| Variable                       | Needed for             | Notes                                                                                          |
| ------------------------------ | ---------------------- | ---------------------------------------------------------------------------------------------- |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | `--status`, `--submit` | The WhatsApp Business **Account** id (not the phone number id). Digits only.                   |
| `WHATSAPP_ACCESS_TOKEN`        | `--status`, `--submit` | The existing sending token is reused if it also has `whatsapp_business_management`.            |
| `WHATSAPP_MANAGEMENT_TOKEN`    | optional               | A separate System User token with `whatsapp_business_management`; wins over the sending token. |
| `WHATSAPP_API_VERSION`         | optional               | Pinned Graph version, default `v23.0`.                                                         |
| `DATABASE_URL`                 | `--status --save` only | To store the statuses for the admin screen and the send gate.                                  |

## Partner approval template (founder 2026-12-10): awaiting submission by the lead

| Event key                      | Meta name                      | Purpose                                                         | Placeholders       | Button                                                           | Meta status       |
| ------------------------------ | ------------------------------ | --------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------- | ----------------- |
| `partner.application_approved` | `partner_application_approved` | A shop, workshop or mechanic application was approved (own one) | kind word, PA code | URL "Open dashboard" / "डैशबोर्ड खोलें" `https://mechdost.com/{{1}}` | not yet submitted |

English: "Your MechDost {{1}} application {{2}} is approved. Tap below to set up and start." Hindi: "आपका MechDost {{1}} आवेदन {{2}}
मंज़ूर हो गया है। सेटअप करके शुरू करने के लिए नीचे दबाएँ।" Samples: shop, PA-RPR-2026-7K3QWX; button sample `partner/shop`. Submit with
`pnpm wa:templates --submit --yes` (creates only the missing templates), then `pnpm wa:templates --status --save`, then switch the event on
in Admin -> Notifications. If Meta classes it MARKETING, keep the name rule in this file: a category cannot be changed, so make a `_v2`.

## Steps

1. `pnpm wa:templates` (same as `--dry-run`): prints every template in English and Hindi with its button and sample
   values and checks Meta's rules (name pattern, `{{n}}` numbering, one sample per variable, 1024 characters, no
   variable at the start or end, button label 25 characters, no offer wording). No network, no credentials. Exit code 1 if
   any template has a problem.
2. Set the variables above in `.env` (or the server's secrets).
3. `pnpm wa:templates --status`: lists what Meta has (name, language, status, category) and marks catalogue templates Meta
   does not have as `missing`. Read-only.
4. **Only after your go-ahead:** `pnpm wa:templates --submit --yes`. Creates the missing templates only (never edits or
   deletes one that exists), waits through Meta rate limits, prints each result. Meta then reviews them (minutes to a day).
   **Only some of them** (2026-12-25, when the founder approved one wording and not the rest): add
   `--only order_confirmed` (several: `--only name_a,name_b`). It limits `--submit`, `--status` and the dry run to
   these Meta names. An unknown or empty name stops the run with exit code 1 before Meta is asked. The run prints
   "Creating on Meta: ..." before it creates anything. Not together with `--save` or `--edit`. A template that sleeps on
   purpose still needs `--include`.
5. `pnpm wa:templates --status --save`: stores each template's status (`approved`, `pending`, `rejected` ...) in the
   `notifications.whatsapp_template_status` setting. From the first save, the app queues a WhatsApp message for an event
   only while Meta has **approved** that language of its template **and** staff switched the event on in
   Admin → Notifications. Admin → Notifications shows "WhatsApp approval: English …, Hindi …" on each card.
6. Global sending stays off (`WHATSAPP_ENABLED=off`) until you switch it on; see `docs/runbooks/deploy.md`.

## Catalogue (compare with what Meta approved)

All are category **UTILITY**, languages `en` and `hi`, no header or footer. `{{1}}` / `{{2}}` are positional.

| Event key                | Meta name                   | Purpose                                                      | Placeholders                          | Button (en / hi) → URL                                                          |
| ------------------------ | --------------------------- | ------------------------------------------------------------ | ------------------------------------- | ------------------------------------------------------------------------------- |
| `order.confirmed`        | `order_confirmed`           | Shop accepted: order confirmed, will be shipped              | `{{1}}` order code                    | Track order / ऑर्डर ट्रैक करें → `https://mechdost.com/orders/{{1}}`                 |
| `order.out_for_delivery` | `order_out_for_delivery`    | Parcel out for delivery (no code in the text)                | `{{1}}` order code                    | Track order / ऑर्डर ट्रैक करें → `https://mechdost.com/orders/{{1}}`                 |
| `order.rejected`         | `order_rejected_refund`     | Order could not be fulfilled; refund to original method      | `{{1}}` order code                    | View order / ऑर्डर देखें → `https://mechdost.com/orders/{{1}}`                      |
| `service.estimate_sent`  | `service_estimate_ready`    | Workshop sent an estimate to review per item                 | `{{1}}` service request code          | Review estimate / अनुमान देखें → `https://mechdost.com/service/{{1}}`               |
| `ticket.replied`         | `ticket_reply`              | Support replied to a request                                 | `{{1}}` ticket code                   | Open request / रिक्वेस्ट खोलें → `https://mechdost.com/account/support?ticket={{1}}` |
| `order.routed` (shops)   | `partner_new_order`         | New order for a shop; accept or decline within the timer     | `{{1}}` order code, `{{2}}` minutes   | none                                                                            |
| `rsa.accepted`           | `roadside_mechanic_on_way`  | Roadside: a mechanic accepted (no arrival code in the text)  | `{{1}}` roadside request code         | Track request / अनुरोध ट्रैक करें → `https://mechdost.com/roadside/{{1}}`            |
| `rsa.arrived`            | `roadside_mechanic_arrived` | Roadside: the mechanic reached the customer                  | `{{1}}` roadside request code         | Track request / अनुरोध ट्रैक करें → `https://mechdost.com/roadside/{{1}}`            |
| `rsa.bill_ready`         | `roadside_bill_ready`       | Roadside: the bill is ready (no amount in the text)          | `{{1}}` roadside request code         | See bill / बिल देखें → `https://mechdost.com/roadside/{{1}}`                       |
| `rsa.refunded`           | `roadside_refund_processed` | Roadside: the refund is processed                            | `{{1}}` roadside request code         | View request / अनुरोध देखें → `https://mechdost.com/roadside/{{1}}`                 |
| `rsa.offer` (workshops)` | `partner_new_roadside_job`  | New roadside request for a workshop; answer within the timer | `{{1}}` request code, `{{2}}` minutes | none                                                                            |

Roadside sample code `RSA-RPR-2026-6M4QZB`. Sample values sent to Meta: order `MD-RPR-2026-7K3QWX`, request `SR-RPR-2026-4H2MNP`, ticket `REQ-RPR-2026-9D5TXA`, minutes `10`.
The exact English and Hindi body of each is printed by the dry run. `mechdost_otp` (Authentication) is registered by hand
and is not part of this catalogue (WhatsApp OTP sending is not built, Q56).

Templates added to the catalogue later (for example quote events) appear in the dry run, this table and the admin screen
automatically; a new key without Meta copy fails typecheck until `META_TEMPLATE_COPY` has an entry for it.

## Partner delivery templates (spec 24): submitted 2026-11-29 (founder OK, 11:35 IST)

| Event key                    | Meta name                      | Purpose                                                          | Placeholders     | Meta status (2026-11-29) |
| ---------------------------- | ------------------------------ | ---------------------------------------------------------------- | ---------------- | ------------------------ |
| `delivery.offer`             | `partner_delivery_offer`       | A delivery job is offered to an agent                            | order code, mins | pending review           |
| `delivery.agent_application` | `partner_delivery_application` | The applicant's own reference (signed-in applicant's phone only) | reference code   | pending review           |
| `delivery.agent_invite`      | `partner_delivery_approved`    | Status update after staff approve the person's OWN application   | reference, hours | pending review           |

`partner_delivery_invite` and `partner_delivery_join` were auto-rejected by Meta (`INCORRECT_CATEGORY`: a cold invite
reads as marketing). Founder chose option 1 (decisions 2026-11-29): WhatsApp only after an application, worded as an
application status update; direct invites go by email or staff share the link. Run `pnpm wa:templates --status --save`
after Meta reviews; nothing is sent until a language is approved and the event is switched on in Admin → Notifications.

## Status check and new templates (2026-11-29 night, founder: "submit the new ones that we might need")

Live status read from Meta on 2026-11-29 (on the server; the token never left it). Every catalogue template exists.

| Meta name                                                                                                                               | en       | hi       | Category      | Note                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- | ------------- | ------------------------------------------------------------------------------------------------------------------- |
| `order_confirmed`, `order_out_for_delivery`, `order_rejected_refund`                                                                    | approved | approved | Utility       |                                                                                                                     |
| `service_estimate_ready`, `ticket_reply`, `partner_new_order`                                                                           | approved | approved | Utility       |                                                                                                                     |
| `quote_price_ready`, `quote_reply`, `quote_closed`                                                                                      | approved | approved | Utility       |                                                                                                                     |
| `quote_price_ending`                                                                                                                    | approved | approved | **Marketing** | Meta recategorised it (about 7.5 times the price). Replaced in the catalogue by `quote_price_reminder`; never sent. |
| `roadside_mechanic_on_way`, `roadside_mechanic_arrived`, `roadside_bill_ready`, `roadside_refund_processed`, `partner_new_roadside_job` | approved | approved | Utility       |                                                                                                                     |
| `roadside_mechanic_assigned`                                                                                                            | rejected | approved | Utility       | Old name, not in the catalogue (see the 2026-11-24 lesson).                                                         |
| `partner_delivery_offer`, `partner_delivery_application`, `partner_delivery_approved`                                                   | pending  | pending  | Utility       | Submitted 2026-11-29 morning.                                                                                       |
| `partner_delivery_invite`, `partner_delivery_join`                                                                                      | rejected | rejected | Utility       | `INCORRECT_CATEGORY`; dropped by the founder's ruling (WhatsApp only after an application).                         |

**Submitted 2026-11-29 ~23:45 IST (7 names, en + hi, all Utility, all pending review):**

| Event key               | Meta name               | Why                                                            | Placeholders                                    | Button                                   |
| ----------------------- | ----------------------- | -------------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------- |
| `quote.expiring`        | `quote_price_reminder`  | Utility replacement for the recategorised `quote_price_ending` | quote code                                      | Review quote → `/quotes/{{1}}`           |
| `service.proposed`      | `service_slot_proposed` | Workshop proposed a time and cost; the customer must accept    | request code                                    | Review proposal → `/service/{{1}}`       |
| `service.ready`         | `service_vehicle_ready` | Vehicle ready for pickup                                       | request code                                    | View request → `/service/{{1}}`          |
| `service.billed`        | `service_bill_ready`    | Final bill to check and pay                                    | request code                                    | See bill → `/service/{{1}}`              |
| `order.delivery_failed` | `order_delivery_missed` | A delivery attempt failed                                      | order code                                      | View order → `/orders/{{1}}`             |
| `garage.paper_due`      | `garage_paper_due`      | My Garage paper ending (Q-GAR-2)                               | paper name (fixed list, owner's language), date | Open My Garage → `/garage?vehicle={{1}}` |
| `garage.service_due`    | `garage_service_due`    | My Garage service or part check due (Q-GAR-2)                  | date                                            | Open My Garage → `/garage?vehicle={{1}}` |

The English and Hindi bodies are in `packages/shared/src/notify-templates/{en,hi}.json` (`pnpm wa:templates` prints them). **No sender queues the six new events yet** (catalogue only), and `quote.expiring` now waits for `quote_price_reminder` to be approved. Nothing is sent until a sender is wired (service, delivery-failed, garage), Meta approves the language, `pnpm wa:templates --status --save` has run and staff switch the event on in Admin → Notifications. The garage ones also wait for the founder's answer to Q-GAR-2.

**Added 2026-12-01 (founder Q-CS-1), not yet submitted:** `service.workshop_cancelled` -> `workshop_booking_cancelled`, utility, en + hi, no button, `{{1}}` request code ("Booking {{1}} for your workshop is cancelled. You do not need to work on this vehicle."). Sent to every person of the workshop when a customer or staff cancels a booking it holds. Submit after the merge (`--submit --yes` creates only the missing one), then `--status --save`, then switch the event on.

**Added 2026-12-01 (founder), not yet submitted:** the Mechanic Network five, utility, en + hi, static URL buttons (no variable in the URL, so no sample): `ustaad_verified`, `ustaad_verification_update` (`{{1}}` a fixed phrase), `ustaad_message_request` (`{{1}}` count), `ustaad_question_answered` (`{{1}}` count), `ustaad_account_notice` (`{{1}}` a fixed phrase). Submit after the merge (`--submit --yes` creates only the missing ones), then `--status --save`, then switch the five events on in Admin → Notifications. They send only through the cooldown policy (spec 23 § 12; decisions 2026-12-01); the dry run prints all ten texts.

**Added 2026-12-02 (founder: ops alerts on WhatsApp), not yet submitted:** `ops.system_alert` -> `ops_system_alert`,
utility, en + hi, audience `staff` (MechDost's own team), four variables `{{1}}` level (Critical / Warning / Resolved),
`{{2}}` what (fixed monitor name), `{{3}}` the reading ("92%", "15 min", "5 days left"), `{{4}}` the next step (fixed
phrase); static button "Open System health" -> `https://mechdost.com/admin/usage`. It is **not** an Admin ->
Notifications event: the ops alert sender and the GitHub outage watchdog send it directly to the numbers in
`OPS_ALERT_WHATSAPP_TO` / Admin -> System health (runbook `monitoring.md` "Ops alerts"). Submit after the merge:
`pnpm wa:templates` (dry run, check the four texts), then `pnpm wa:templates --submit --yes` (creates only missing
templates), then `pnpm wa:templates --status --save`. Until Meta approves it, the WhatsApp outcome is `failed` and the
email still goes.

**Added 2026-12-13 (founder: status report on WhatsApp), not yet submitted:** `ops.status_report` -> `ops_status_report`, utility,
en + hi, audience `staff`, nine variables: `{{1}}` time (HH:00 IST), `{{2}}` website status phrase, `{{3}}` to `{{6}}` visitors, sign-ups,
orders, roadside requests since the last report, `{{7}}` to `{{9}}` visitors, sign-ups, orders today; static button "Open analytics" ->
`https://mechdost.com/admin/analytics`. Sent directly by the worker (`apps/api/src/ops/status-report.ts`), not an Admin ->
Notifications event. Submit with `pnpm wa:templates --submit --yes`, then `--status --save`; until approved only the email goes.

**Not added (on purpose):** the rest of the Mechanic Network (likes, Kaam ka, follows, new posts, chat: bell only; spec 23), order delivered / cancelled and refunds for orders (email and the bell cover them; WhatsApp only where the person must act), partner application status for shops and workshops (email), shop offer reminders (`partner_new_order` plus the portal timer), cold rider invites (founder ruling 2026-11-29), WhatsApp OTP (`mechdost_otp`, Q56).
**Added 2026-12-13 (founder: "look if we need more messages"), not yet submitted:** six utility templates, en + hi, one variable
each (an order or request code): `order_refund_processed`, `service_refund_processed`, `service_request_closed` (customer, link
button), `partner_order_cancelled`, `partner_new_service_request` (partner, static "Open portal" button) and `staff_roadside_to_route`
(dispatcher alert, static "Open Roadside" button, no quick reply). Texts and the audit table: spec 10 "WhatsApp gap audit". Submit
after the founder sees the wording: `pnpm wa:templates` (dry run), `--submit --yes` (creates only missing ones), `--status --save`,
then switch each event on in Admin -> Notifications. Meta may recategorise `service_request_closed` or the refund ones as marketing
if it reads "closed ... payment" as a promo; if so make a `_v2` (a category cannot be edited). The already approved `partner_new_order`
(`order.routed`) was catalogue-only until now: it has a sender (`queueShopOrderRoutedWhatsApp`) and only needs the admin switch.

**Not added (on purpose):** the rest of the Mechanic Network (likes, Kaam ka, follows, new posts, chat: bell only; spec 23), order delivered and cancelled by the customer (email and the bell cover them; WhatsApp only where the person must act; order and service refunds were added 2026-12-13), partner application status for shops and workshops (email), shop offer reminders at half time (nice-to-have, spec 10 gap audit), cold rider invites (founder ruling 2026-11-29), WhatsApp OTP (`mechdost_otp`, Q56).

## Editing existing templates (`--edit`, 2026-12-08)

`--submit` never edits. When only one language's wording changes (for example the Hindi network name "उस्ताद अड्डा",
founder 2026-12-08), keep the names and edit in place: `pnpm wa:templates --edit ustaad_verified/hi,ustaad_account_update_v2/hi --yes`.
It reads each template's Meta id and posts the catalogue's current components to `/{template-id}` (the category is left
to Meta). Meta reviews the edit again (it may recategorise; check `--status`) and limits edits of an approved template
(about once a day, 10 times in 30 days). Run the dry run first, then `--status --save` once Meta approves.

**2026-12-08 (founder OK, "u can resubmit the template"):** the five Mechanic Network Hindi templates were edited:
`ustaad_verified`, `ustaad_verification_update`, `ustaad_message_request_v2`, `ustaad_answer_received_v2`,
`ustaad_account_update_v2` (हि: "मैकेनिक नेटवर्क" → "उस्ताद अड्डा"; button "नेटवर्क खोलें" → "अड्डा खोलें"; "नेटवर्क के उन
नियमों" → "अड्डे के उन उसूलों"). English unchanged.
Result: four went to `pending`; `ustaad_verification_update/hi` (Meta had classed it MARKETING) was **rejected
INCORRECT_CATEGORY**, and a second edit with `category: UTILITY` was refused (HTTP 400, code 100/3835031). Statuses saved
with `--status --save`, so Hindi sends of these five pause until approved (English unchanged). Fix for the rejected one:
a new name (`ustaad_verification_update_v2`, utility) in the catalogue, old name retired, then `--submit --yes` (needs a
deploy).
Done the same day (founder yes): `ustaad_verification_update_v2` submitted (en + hi, utility). Also
`ustaad_message_request_v3` (founder yes): Meta kept the English `_v2` in MARKETING, so the English body was reworded as
an account update ("Your MechDost Mechanic Network account has {{1}} new message request(s) waiting for your reply.")
and `_v2` retired. After Meta approves: `pnpm wa:templates --status --save`.
Status 2026-12-08 12:17 IST (saved to the new Supabase project after the move): English `ustaad_verified`,
`ustaad_answer_received_v2`, `ustaad_account_update_v2` approved and sending; still pending review: the Hindi of those
three, `ustaad_verification_update_v2` and `ustaad_message_request_v3` (en utility; hi provisionally MARKETING). None
rejected. Next check later the same day; if the Hindi v2/v3 finish as MARKETING, reword the Hindi bodies as plain
account updates under new names.

## If something fails

- `FAILED name/lang: HTTP 400, Meta code 100 ...`: Meta refused the payload; the message is printed (the token never is).
  Fix the text in the locale file, re-run the dry run, then `--submit --yes` again: it only creates what is still missing.
- `already exists`: Meta already has that name and language; nothing to do.
- Rate limits (HTTP 429, codes 4, 17, 613, 80008, 130429, 131056) are retried up to 4 times with 1, 2, 4 second waits.
- Meta may recategorise a template to Marketing (about 7.5 times the price). `--status` shows the category; check it before
  switching the event on.

## Roadside templates (2026-11-24): submit after the merge

Five new names (10 submissions, English and Hindi): `roadside_mechanic_on_way`, `roadside_mechanic_arrived`, `roadside_bill_ready`, `roadside_refund_processed`, `partner_new_roadside_job`. Nothing was submitted by the builder; the dry run is clean (30 templates, 0 problems). To submit, after the merge and once the variables above are set:

1. `pnpm wa:templates` (dry run, no network).
2. `pnpm wa:templates --status` (the five show as `missing`).
3. `pnpm wa:templates --submit --yes` (creates only the missing ones).
4. After Meta approves (minutes to a day): `pnpm wa:templates --status --save`, then switch the roadside events on in Admin → Notifications → WhatsApp.

**Lesson (2026-11-24):** Meta rejected `roadside_mechanic_assigned` (English) at once as `INCORRECT_CATEGORY` because its text said "your arrival code": wording about codes reads as an authentication message. Never mention a code, OTP or PIN in a utility template; link to the page that shows it. Renamed to `roadside_mechanic_on_way` without that phrase and resubmitted; the old name (English rejected, Hindi pending) is not in the catalogue and is never sent.

## Status check 2026-11-30 (evening) and senders wired

Read live from Meta on the server (token stayed there) and saved to the app (`--status --save` equivalent; the
response was fetched on the server and fed to the same CLI code locally, no token outside the server).

| Template                                                                                                                                  | en       | hi       | Note                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- | -------------------------------------------------------------------------------------------------------- |
| `partner_delivery_offer`, `partner_delivery_application`, `partner_delivery_approved`                                                     | approved | approved | Rider templates, approved since last night.                                                              |
| `service_slot_proposed`, `service_vehicle_ready`, `service_bill_ready`, `order_delivery_missed`, `garage_paper_due`, `garage_service_due` | pending  | pending  | Submitted 2026-11-29; senders now wired, off until approved and switched on.                             |
| `quote_price_reminder`                                                                                                                    | pending  | pending  | **Hindi shown by Meta as Marketing** while pending: check the category after review before switching on. |
| `garage_km_update` (new, 2026-11-30)                                                                                                      | pending  | pending  | Monthly "update your km" reminder; placeholder = date of the last reading; button opens the vehicle.     |
| everything else in the catalogue                                                                                                          | approved | approved | Unchanged; `roadside_mechanic_assigned` en stays rejected (replaced, never sent).                        |

**Senders wired 2026-11-30** (each stays off until Meta approves the recipient's language, `--status --save` has
run, and staff switch the event on in Admin → Notifications): `service.proposed`, `service.ready`, `service.billed`,
`order.delivery_failed`, and the My Garage reminders `garage.paper_due`, `garage.service_due`, `garage.km_update`
(founder's yes to Q-GAR-2; only owners who picked WhatsApp for reminders). A person who turned WhatsApp updates off
(`notification_preferences` whatsapp/transactional) gets none.

**After Meta approves:** run `pnpm wa:templates --status --save` (or the server-side equivalent above), then switch
each event on per language in Admin → Notifications → WhatsApp.

## Reworded 2026-12-01: three Mechanic Network templates (Meta classed them MARKETING)

Meta's review put `ustaad_account_notice` (en, hi), `ustaad_message_request` (en, hi) and `ustaad_question_answered` (hi) in MARKETING; the category cannot be edited, and this CLI never edits or deletes existing templates. They are replaced by new names and the old ones are retired (`RETIRED_WHATSAPP_TEMPLATE_NAMES` in `packages/shared/src/whatsapp.ts`; `--status` prints them as "not in catalogue", no event points at them). Leave them on the WABA unused (or delete them by hand in WhatsApp Manager; never reuse a name).

Source: Meta, WhatsApp "template guidelines" (https://developers.facebook.com/docs/whatsapp/updates-to-pricing/new-template-guidelines): UTILITY must be non-promotional and tied to the user's own order, account, service or transaction; anything vague, persuasive, or mixed with a prompt to engage defaults to MARKETING. So the new bodies state the fact, carry no "Good news" / "Tap below to see" wording, and the button is a plain "View ...".

| Event                      | New name (en + hi)          | en                                                                                                                                                           | hi                                                                                                                                                        |
| -------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ustaad.message_request`   | `ustaad_message_request_v2` | On the MechDost Mechanic Network, you have received {{1}} new message request(s) from mechanics. Button: View requests                                       | MechDost मैकेनिक नेटवर्क पर आपको मैकेनिकों से {{1}} नई मैसेज रिक्वेस्ट मिली हैं। Button: रिक्वेस्ट देखें                                                                       |
| `ustaad.question_answered` | `ustaad_answer_received_v2` | Your question on the MechDost Mechanic Network has received {{1}} new answer(s). Button: View answers                                                        | MechDost मैकेनिक नेटवर्क पर आपके सवाल पर {{1}} नए जवाब मिले हैं। Button: जवाब देखें                                                                                  |
| `ustaad.account_notice`    | `ustaad_account_update_v2`  | Update on your MechDost Mechanic Network account after a moderation review: {{1}}. This was done under the network rules you agreed to. Button: View details | MechDost मैकेनिक नेटवर्क पर आपके अकाउंट की मॉडरेशन समीक्षा के बाद अपडेट: {{1}}। यह कार्रवाई नेटवर्क के उन नियमों के तहत की गई है जिन्हें आपने स्वीकार किया था। Button: विवरण देखें |

Steps after the merge and deploy: `pnpm --filter @mechdost/api wa:templates --submit --yes` (creates the six missing), then `--status --save` straight away (so the stored status of these three events becomes pending and nothing is sent before approval), re-run `--status --save` once Meta approves, then run `pnpm --filter @mechdost/db exec tsx scripts/wa-enable-all.ts` so the admin rows show the new text. If Meta still says MARKETING, check the category column of `--status` and reword again with a `_v3` name.

## Staff alert templates (2026-12-10): submit with the existing script

Three new utility templates, each in en and hi, with a quick-reply button (Approve, or Route to suggested shop) and a View link:
`staff_application_new`, `staff_order_to_route`, `staff_order_back` (catalogue keys `staff.application_new`, `staff.order_to_route`,
`staff.order_back`). Dry run first: `pnpm wa:templates` (no Meta call; shows body, samples, the buttons). Then
`pnpm wa:templates --submit` with `WHATSAPP_BUSINESS_ACCOUNT_ID` and the management token set (only missing templates are sent).
After approval: `pnpm wa:templates --status --save`, then switch the three events on in Admin -> Notifications -> Alerts to staff.
New env `WA_ACTION_SECRET` (32+ random characters; API and worker; see `.env.example`): without it no staff alert is sent and no button works.
Rotating it cancels every button already sent. The webhook must also receive message events (it already does for support replies).

## Welcome template `account_welcome` (2026-12-15/16)

Submitted by the lead as UTILITY (en + hi, static button "Add your vehicle" / "अपनी गाड़ी जोड़ें" to `https://mechdost.com/garage?utm_source=whatsapp&utm_medium=notification&utm_campaign=welcome`). **Meta changed both languages to MARKETING on 2026-12-16 (still pending).** Do not resubmit. Run `pnpm --filter @mechdost/api wa:templates --status --save`: it now also saves Meta's category per template and language (`notifications.whatsapp_template_status.categories`). The welcome is sent only when the saved category is utility, or to a person who gave the marketing consent (fail closed; unknown counts as marketing), and only while the event is switched on in Admin -> Notifications (default off; `wa-enable-all` skips it). Because it is marketing it is billed at the marketing rate and is limited to opted-in people, which for new accounts is nobody until marketing consent is collected at sign-up (a product decision, not built).

## Plain welcome `account_ready` (2026-12-16)

Submitted by the lead as UTILITY (en + hi, name only, no button), pending. Catalogue entry `account.ready`; texts in `notify-templates` `account.ready`. Same rules as `account_welcome`: default off, switched on in Admin -> Notifications after a test, sent only after Meta approval, and only while its saved category is utility (or the person gave marketing consent). A new customer gets one welcome: `account.welcome` when allowed, else `account.ready`. `wa-enable-all` skips both.

## Utility picture welcome `account_ready_photo` (2026-12-20)

New name (never reuse a retired one). Image header (the key picture, the same file as `account_welcome_photo`), body with one `{{1}}` first-name parameter, footer `Reply "stop notifications" to turn these off`, one static URL button "Open my account" to `/account?utm_source=whatsapp&utm_medium=notification&utm_campaign=welcome` (Hindi `/hi/account?...`, button "मेरा खाता खोलें"). Texts: `notify-templates` `account.ready_photo`, `META_TEMPLATE_COPY`, `WELCOME_CHROME`. Check first with `pnpm wa:templates` (dry run, no Meta call). Image templates are not sent by `--submit`: submit it in WhatsApp Manager with an example picture, category UTILITY, en + hi. After approval: `pnpm --filter @mechdost/api wa:templates --status --save` (stores status and live category), then `pnpm --filter @mechdost/db exec tsx scripts/wa-enable-all.ts --dry-run` and without `--dry-run`: it now also creates and enables the `account.ready_photo` rows (the one welcome that starts ON; all other welcomes stay off) and re-enables nothing an admin turned off for other events beyond what that script always does, so read its dry run first. If Meta recategorises it to MARKETING, only people with the marketing consent get it (fail closed), and the plain `account_ready` is the fallback. Order of the customer welcomes: picture welcome, text welcome, `account_ready_photo`, `account_ready`.

## Rotating `DATA_INDEX_KEY` voids number opt-outs (2026-12-16)

The WhatsApp opt-out list (`whatsapp_optouts`) stores a keyed index of each number made with `DATA_INDEX_KEY`. Rotating that key makes every stored index unreadable: opt-outs of numbers WITHOUT an account stop matching (people could be messaged again after they said stop). Accounts keep their own switch (`notification_preferences`), which does not depend on the key. Before rotating, re-index: export the numbers is impossible (only digests are kept), so either do not rotate this key, or accept that and ask those people to send "stop notifications" again. Missing key at start: the API and worker exit in production, and an ops alert is sent if it is ever missing at runtime (WhatsApp updates are then not queued).

## 2026-12-16: three Hindi rewordings submitted (founder: "yeah do it")

Meta bills the Hindi `quote_price_reminder`, `ustaad_message_request_v3` and `ustaad_verification_update_v2` as MARKETING (about 86 paise instead of 12; none sent yet). Submitted in en + hi as UTILITY, all PENDING at 13:58 IST: `quote_price_reminder_v2`, `ustaad_message_request_v4`, `ustaad_verification_update_v3`. English unchanged; the Hindi reads as a plain account update. The catalogue keeps the old names until a new pair is approved in both languages and stays UTILITY; then switch the name and the Hindi body, retire the old name, and run `pnpm wa:templates --status --save`. The six rejected templates of this WABA are all retired or dropped names.

## Picture welcomes `account_welcome_photo` and `mechanic_welcome` (2026-12-17)

Submitted by the lead on 2026-12-17 05:30 with an image header (Meta upload handle of an example picture) and a static button, UTILITY, en + hi, pending. The script that did it: `welcome2.mjs` (scratchpad). Texts, footers and buttons: `notify-templates` `account.*`, `META_TEMPLATE_COPY`, `WELCOME_CHROME`. The six pictures live in `apps/web/public/wa/welcome/` (`key`, `garage`, `parts`, each `-en` and `-hi`, PNG under 200 KB; sources and generators in `docs/design/wa-welcome-2026-12-17/`). They must be reachable at `https://mechdost.com/wa/welcome/<name>.png` before a message is sent (Meta fetches the link). `wa:templates --submit` skips image templates and `--edit` refuses them: edit them in WhatsApp Manager. After approval: `wa:templates --status --save` (it stores the live category), then switch the events on in Admin -> Notifications after a test; if Meta moves either to MARKETING, only people with the marketing consent receive it (fail closed, also at send time).

## Names switched 2026-12-17: `quote_price_reminder_v2`, `ustaad_message_request_v4` (what `--status --save` must do)

Both are approved UTILITY in en + hi. `ustaad_verification_update_v3` was approved too but its Hindi is MARKETING: keep `ustaad_verification_update_v2` (retire nothing for it).
The approval gate reads the saved status of the EVENT (`notifications.whatsapp_template_status`, keyed by event and language), written by `wa:templates --status --save` from the template NAMES the running code maps to events. So:

1. **Deploy first.** Until the next save the stored status of `quote.expiring` and `ustaad.message_request` is still the old name's (approved), so the gate stays open and the sender already uses the new names, which Meta has approved: nothing is blocked in between.
2. **Right after the deploy run `pnpm --filter @mechdost/api wa:templates --status --save`.** With the new code it maps the new names, stores their statuses (approved, en + hi) and live categories, and lists the old names as "not in catalogue". A save made BEFORE the deploy (old code) is harmless: it still maps the old names. Never save with the new code while the new names are missing or pending on Meta: the events would be stored as missing and the gate would block them (fail closed).
3. Do NOT run `wa-enable-all` for this rename: it would switch events an admin turned off back on. The Hindi text shown in Admin -> Notifications for `quote.expiring` can be updated there by hand if wanted; the message itself is the Meta template.

## Cart reminder and alert templates (2026-12-21, catalogue only, NOT submitted)

Built with the cart reminders and price / back-in-stock alerts (spec 10). They exist in `packages/shared/src/whatsapp.ts`, `whatsapp-meta.ts` and `notify-templates/{en,hi}.json`, so `pnpm wa:templates` (dry run) lists them; each sends only after Meta approves its name, `--status --save` has run and staff switch the event on in Admin → Notifications → WhatsApp. The cart step also needs the setting `notifications.cart_reminder_whatsapp_enabled` (off).

| Event / template name                         | Category                      | Params               | Button                                        | Notes                                                                                                          |
| --------------------------------------------- | ----------------------------- | -------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `cart.reminder` / `cart_saved`                | MARKETING                     | `{{1}}` item count   | static: Open my cart (UTM `cart_reminder`)    | Only to people with the marketing consent and no verified email; footer names the "stop notifications" phrase. |
| `alert.price_drop` / `price_drop_alert`       | UTILITY (may be reclassified) | `{{1}}` product name | dynamic: See the price (`/shop/{{1}}` = slug) | The customer's own request; no price in the text (lock screen).                                                |
| `alert.back_in_stock` / `back_in_stock_alert` | UTILITY (may be reclassified) | `{{1}}` product name | dynamic: View the product (`/shop/{{1}}`)     | Same.                                                                                                          |

If Meta classes the two alerts MARKETING, they would reach only people with the marketing consent (the sender still needs `queueWhatsApp` gates); decide then whether to keep them.

## Mechanic Network staff alerts (2026-12-22, wording approved, not submitted yet)

Founder chose WhatsApp alerts for three Mechanic Network staff queues. UTILITY, en + hi, audience `staff_alert`. The founder
approved the wording and the submission on 2026-12-22; the lead submits after the review: `pnpm wa:templates` (dry run), then `--submit`. After
approval: `--status --save`, then switch the three events on in Admin -> Notifications -> Alerts to staff. Migration 0176 must be
applied first (the Publish / Remove tokens). The per-kind switches `notifications.staff_wa_ustaad_*` are on by default.

| Event / template name                                           | Params                                                | Buttons                                                                                                                  |
| --------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `staff.ustaad_held_post` / `staff_ustaad_held_post`             | name, city, reason, excerpt (≤ 60, masked), posted at | quick reply Publish / पब्लिश करें, quick reply Remove / हटाएँ, link Open to review / जाँच के लिए खोलें (section `holds`, static) |
| `staff.ustaad_held_post_photo` / `staff_ustaad_held_post_photo` | the same five                                         | the same three, plus an IMAGE header                                                                                     |
| `staff.ustaad_verification` / `staff_ustaad_badge_request`      | name, city, level, proof kinds, asked at              | link Open to review (section `verify`, static)                                                                           |
| `staff.ustaad_appeal` / `staff_ustaad_appeal`                   | name, city, report code, reason, filed at             | link Open to review (section `appeals`, static)                                                                          |

Button addresses (static; `/admin` is not linked directly because it answers 404 to anyone the server does not know as staff; the
path is percent-encoded exactly once, by `staffLogin` in `whatsapp-meta.ts`). Same pattern for `verify` and `appeals`:

- en: `https://mechdost.com/login?next=%2Fadmin%2Fustaad%3Fsection%3Dholds`
- hi: `https://mechdost.com/hi/login?next=%2Fhi%2Fadmin%2Fustaad%3Fsection%3Dholds`

**Depends on `feat/admin-hidden` being live**: the sign-in page forwards a staff member who is already signed in to `next`
automatically only from that release on. Someone signed out signs in and then lands on the section.

> **Apply migration `0177_staff_wa_held_post_photo` (after `0176_staff_wa_held_post_actions`) BEFORE the new API or worker starts.** The code
> writes `staff_whatsapp_actions.shown_media_id` in every staff token insert. Without that column the insert fails and rolls back the whole
> transaction it is in: **new orders waiting for routing and new partner applications would be lost**, not only the Mechanic Network alerts.
> Check: `select column_name from information_schema.columns where table_name = 'staff_whatsapp_actions' and column_name = 'shown_media_id';`
> must return one row before the deploy.

**Photo version, kept asleep** (`staff_ustaad_held_post_photo`; not submitted: no image-safety check on uploads yet, Q-U6). `--submit` skips it
unless you add `--include staff_ustaad_held_post_photo`. When it is used: the held photo is the header, uploaded to Meta by the worker at send time. `--submit`
uploads the review sample itself (Meta's resumable upload: app id from the token, session, handle), always the MechDost brand picture
`apps/web/public/brand/icons/og-image.png`, never member content. It has no switch of its own: it follows `staff.ustaad_held_post`.
Until Meta approves it (`--status --save`) those posts go as text. Migration 0177 must be applied first. Log line
`staff_wa_photo_fallback` with a code = one alert went as text.

English bodies:

- held post (both versions): "Mechanic Network post held for review: by {{1}} ({{2}}), reason: {{3}}. It says: {{4}}. Posted {{5}}. Tap Publish to show it, Remove to take it down, or Open to review to see it in full first."
- badge request (event `staff.ustaad_verification`): "Mechanic Network request to review: {{1}} ({{2}}) asked for the {{3}} badge and sent: {{4}}. Received {{5}}. Tap Open to review to check it and decide."
- appeal: "Mechanic Network appeal: {{1}} ({{2}}) appealed decision {{3}}, reason: {{4}}. Filed {{5}}. Tap Open to review to decide it (someone who took no part in the first decision)."

Hindi bodies are in `packages/shared/src/notify-templates/hi.json` (`staff.ustaad_*`).

**Refused name: `staff_ustaad_verification` (2026-12-22).** Submitted as UTILITY; Meta rejected both languages at once with
`INCORRECT_CATEGORY`, most likely because "verification" and "proof" read like an authentication (login code) message. The founder approved
new words, sent under the new name `staff_ustaad_badge_request`: same event, parameters and button. The old name is in
`RETIRED_WHATSAPP_TEMPLATE_NAMES`; never reuse it. **Not submitted yet**: the lead runs `pnpm wa:templates` (dry run), `--submit --yes`,
then after approval `--status --save` and switches the event on. Lesson: no "verification", "proof" or "code" in a utility template (nor
सत्यापन, सबूत, कोड).

## Partner rejection template (founder 2026-12-22, wording approved, not submitted yet)

| Event key                      | Meta name                      | Category | Placeholders                                     | Button                                                                                                           |
| ------------------------------ | ------------------------------ | -------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `partner.application_rejected` | `partner_application_rejected` | UTILITY  | kind word, PA code, reason words, support number | URL "Apply again" / "फिर से आवेदन करें" `https://mechdost.com/partners/apply/{{1}}` (hi: `/hi/partners/apply/{{1}}`) |

English: "Your MechDost {{1}} application {{2}} was not approved this time. Reason: {{3}}. If something has changed you can apply again, or call us on {{4}} for help." Hindi: "आपका MechDost {{1}} आवेदन {{2}} इस बार मंज़ूर नहीं हुआ। कारण: {{3}}। अगर कुछ बदला है तो आप फिर से आवेदन कर सकते हैं, या मदद के लिए हमें {{4}} पर कॉल करें।" Samples: shop, PA-RPR-2026-7K3QWX, "we do not serve your area yet", 7978776551; button sample
`seller`. Submit together with the three Mechanic Network staff templates (approved 2026-12-22; the lead submits after the review), then
`--status --save` and switch the event on in Admin -> Notifications.

## Messages of campaigns (2026-12-25)

Marketing messages an owner sends to many people (`docs/runbooks/whatsapp-campaigns.md`). They carry the mark `campaign` in the catalogue, have a footer that says how to stop, and no switch in Admin → Notifications. The dry run checks them like the others, without the rule against offer wording.

| Event key                  | Meta name                 | Purpose                                                          | Languages      | Button → URL                                                                                                                   | Last day       | Meta status                                                          |
| -------------------------- | ------------------------- | ---------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------- | -------------------------------------------------------------------- |
| `outreach.mechanic_invite` | `mechanic_network_invite` | Invites mechanics who gave us their number; names the ₹100 offer | Hindi only     | "अभी जुड़ें" `https://mechdost.com/hi/partners/apply/mechanic?utm_source=whatsapp&utm_medium=message&utm_campaign=mechanic-invite` | 5 January 2027 | submitted 2026-12-25, id 1917425666057484, waiting for Meta's review |
| `offer.launch`             | `launch_offer`            | The launch offer, for customers who agreed to offers             | English, Hindi | "Shop now" / "अभी ख़रीदें", see below                                                                                             | 5 January 2027 | with Meta since 2026-12-25                                           |
| `offer.launch_parts`       | `launch_offer_parts`      | The same words under the picture of parts                        | Hindi only     | as above                                                                                                                       | 5 January 2027 | see below                                                            |

**Two short invites (founder 2026-12-26, "the message kinda cuts off", "we can do A and B both"):** `outreach.mechanic_invite_ask` (Meta `mechanic_invite_ask`, "खराबी पकड़ में नहीं आ रही?") and `outreach.mechanic_invite_name` (Meta `mechanic_invite_name`, "आपका हुनर, आपका नाम!"), Hindi only, each with its own picture (`apps/web/public/wa/outreach/mechanic-{ask,name}-hi.png`, design `docs/design/wa-mechanic-short-2026-12-26/`) and `utm_content` (`ask`, `name`) to compare the clicks. Same `once` group as the first invite: nobody gets two. WhatsApp shortens a marketing text of more than about five lines to "Read more", also inside bold, so a marketing text has at most five short lines, none empty, no bold. A changed text of a template in use gets a new name: an edited one cannot be sent while Meta reviews it.

**A third one, by the name of the network (founder 2026-12-26: "are u even telling the mechanics about the mechanic network", then "This one seems to be the best one ... most clearly telling about it"):** `outreach.mechanic_invite_inside` (Meta `mechanic_invite_inside`, picture `mechanic-inside-hi.png`, link `utm_content=inside`): Ustaad Adda stands in the picture and in the first line. Its picture is also the header of the first invite from then on; a header picture is not part of what Meta approves. Since the evening of 26 December the first invite carries `outreach/mechanic-network` instead (how the network looks, headline "काम में अटके? उस्तादों से पूछिए").

Picture of the invite: `apps/web/public/wa/outreach/mechanic-invite-hi.png` (design A with the offer, `docs/design/wa-mechanic-invite-2026-12-25/header-A-offer-hi.png`). The words are pinned in `packages/shared/test/whatsapp-mechanic-invite.test.ts`. Check it alone with `pnpm wa:templates --dry-run --only mechanic_network_invite`.

**After 5 January 2027** the sender refuses the invite, because it names an offer that has ended. To go on inviting, a version without the offer line and with the picture `header-A-hi.png` needs its own entry and its own name at Meta (for example `mechanic_network_invite_v2`); a text Meta has approved is never changed under the same name. It carries the same group (`once: 'mechanic_invite'`), so whoever got the first version is left out: one invitation per number (founder, 2026-12-25).

## Launch offer `launch_offer` (2026-12-25, with Meta since that day) and `launch_offer_parts`

Founder: "make a nice lil template on WhatsApp, which is really eye catchy ... it's fine if it gets flagged as marketing"; picture and words picked the same day ("I like the A and D"). Catalogue entry `offer.launch`: MARKETING, en + hi, image header (design D: `apps/web/public/wa/offers/launch-en.png`, `launch-hi.png`, from `docs/design/wa-launch-offer-2026-12-25/`), a body without variables (`notify-templates/{en,hi}.json` `offer.launch`), the footer "Reply STOP to stop offers" / "ऑफ़र बंद करने के लिए STOP लिखें", one static button "Shop now" / "अभी ख़रीदें" to `/shop?utm_source=whatsapp&utm_medium=message&utm_campaign=launch-offer` (Hindi `/hi/shop?…`; Admin → Analytics → Links lists it as "WhatsApp message: launch offer").

- **Check, then submit only this one:** `pnpm wa:templates --dry-run --only launch_offer`, then `pnpm wa:templates --submit --yes --only launch_offer`. The CLI uploads each language's own picture as Meta's example.
- **`launch_offer_parts`** (catalogue `offer.launch_parts`, founder the same day: "submit it with the first one, hindi only"): the same Hindi words, footer, button and last day under design A, the number made of parts (`launch-parts-hi.png`). **Hindi only** (`languages: ['hi']`; a template without that field is en + hi): the CLI builds one language, and the send gate refuses English. The two pictures share the link tags, so Analytics counts their visits together. `pnpm wa:templates --submit --yes --only launch_offer_parts`.
- **NEVER send it after 5 January 2027.** The words name that day. The catalogue says so (`lastDay`), and the sender refuses the message from 6 January on, India time (`template_over`).
- **The words and the picture hold the coupon's numbers** (₹100, ₹2,000, 5 January), and Meta keeps the text as approved. Before each send compare them with Admin → Coupons. Changed or paused there = do not send.
- **Known wording gap, both templates:** they say "On an order of ₹2,000 or more" / "₹2,000 या ज़्यादा के ऑर्डर पर", but the minimum counts the products only, without the delivery charge. They are with Meta as they are; correct the words with an edit after the approval ("On products worth ₹2,000 or more" / "₹2,000 या ज़्यादा के सामान पर"). The home block, the offers page and the checkout say it exactly.
- **Send nothing before the release with campaigns is live** (migration 0183): only from then on a bare "STOP" ends offers for the number, which is what the footer promises (founder's ruling, 2026-12-25). "STOP NOTIFICATIONS" goes on ending every WhatsApp message.
- **It is a campaign, not an event:** `campaign: { audiences: ['consenting_customers'], once: 'launch_offer', onlyBefore: 'first_order', image }`, the same mark as the invite. Customers who ordered before are left out. An owner sends it from Admin → Notifications → Campaigns; there is no switch, and `wa-enable-all` leaves it out. Both pictures carry the same group, so nobody gets the offer twice. **`launch_offer` goes out (picture D, English and Hindi); `launch_offer_parts` is the spare** (2026-12-25). The sender takes its own picture and no other (`bad_image`), and only a language it exists in (`template_language`). The pictures must be live on mechdost.com first (Meta fetches them by address).
- Plain Cloud API sends of marketing templates end on 13 October 2027 (`docs/research/whatsapp.md`); the sender is fine until then.

## Workshop without its location (founder 2026-12-25, wording and submission approved)

| Event key                     | Meta name               | Category | Placeholders     | Button                                                                                                                                                            |
| ----------------------------- | ----------------------- | -------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workshop.listing_incomplete` | `workshop_add_location` | UTILITY  | application code | static URL "Add on website" / "वेबसाइट पर जोड़ें" `https://mechdost.com/partner/workshop?listing=finish` (hi: `/hi/partner/workshop?listing=finish`), through sign-in |

English: "Your MechDost workshop application {{1}} is approved, but customers cannot see your workshop yet because its location is missing. Stand at your workshop and send your location in this chat, or tap below to add it on the website."

Hindi: "आपका MechDost वर्कशॉप आवेदन {{1}} मंज़ूर हो गया है, लेकिन ग्राहक अभी आपका वर्कशॉप नहीं देख सकते, क्योंकि उसकी लोकेशन नहीं है। वर्कशॉप पर खड़े होकर इसी चैट में अपनी लोकेशन भेजें, या वेबसाइट पर जोड़ने के लिए नीचे दबाएँ।"

No header, no footer. Sample: PA-RPR-2026-7K3QWX. The value is the application's reference code, never the workshop's name. The first notice and the two reminders (after 3 and 10 days) use this one template. The founder said yes to these words and to the submission on 2026-12-25; the words are pinned in `packages/shared/test/workshop-add-location-template.test.ts`.

**Order:** the message promises that a location sent in the chat is taken, and the button opens the "Finish your listing" block. So: submit now with `pnpm wa:templates --submit --yes --only workshop_add_location` (Meta only reviews), but switch the event on in Admin → Notifications only after the release that carries both is live and `--status --save` says approved.

`mechanic_form_left`: sent only by the form reminder job (spec 10 "Mechanic form reminder"); off by default.
