# WhatsApp campaigns: one message to many people, in batches

Built 2026-12-25 (founder: "We can make it in batches every hour so we send like 100-200 every hour"). What it does and why: `docs/specs/10-notifications.md`, "WhatsApp campaigns"; rulings: `docs/decisions.md`, 2026-12-25. Code: `packages/shared/src/whatsapp-campaign.ts` (the rules), `packages/db/src/repo/wa-campaign-*.ts`, `apps/api/src/notify/wa-campaigns.ts`, `apps/api/src/routes/admin-campaigns.ts`, screen `apps/web/src/components/portal/admin-campaigns/`.

**One number carries everything we send on WhatsApp**, order updates and staff alerts too. If many people block or report a campaign, Meta limits that number for all of it. That is why a campaign starts with 50 people, goes on in small batches and stops itself early. Do not raise the batch size to be done sooner.

## Before the first campaign

1. **Migration `0184_wa_campaigns` by hand, before the code is deployed** (`deploy.md` § 6). Without its column every "STOP" on WhatsApp is answered with an error and comes again.
2. Deploy.
3. **Tick four webhook fields** in the Meta app (App dashboard → WhatsApp → Configuration → Webhook fields), beside `messages`: `account_update`, `phone_number_quality_update`, `message_template_status_update`, `user_preferences`. Without them a campaign still stops by Meta's error codes and by the rating, which is asked before every batch, but an hour later; and a person who switches our offers off inside WhatsApp is noticed only at the next message (error 131050).
4. The message must be approved by Meta in the language it goes out in, and that approval saved here: `pnpm wa:templates --status --save` (`whatsapp-templates.md`).

## Who may be on an imported list

People who gave us their number themselves. The basis `number_given_to_us` covers **an invitation to join MechDost, once per number and message**. It never covers promotions, repeated ones least of all: an offer goes to customers who said yes, which is the other audience. The program holds you to that; the sentence "How the numbers were collected" has to be true. What we promise is on the policy pages: such an invitation says how to stop, and we stop at once.

**Check the live policy pages once after the release** (`/policies/privacy`, `/policies/terms`, English and Hindi): "We may also invite mechanics and workshops …". When it is missing, a text published in the admin stands in front of the built-in one. Then open Admin → Content → Policy pages, that page and language, add the sentence, set "Last updated" to the day, and publish. No campaign to an imported list before the line is there.

## Run a campaign

1. **Admin → Notifications → Campaigns → New campaign.** Owners only. Choose the message, who gets it, why we may write to them, and write in one sentence how the numbers were collected. This makes a draft; nothing is sent.
2. **The list.**
   - Customers who agreed to offers: press **Make the list**.
   - A list of numbers: open the file in Excel, save it as "CSV UTF-8 (Comma delimited)" outside the repository, and run the command the page shows. It is a dry run and prints counts only:

     ```
     pnpm db:outreach:import --campaign <key of the page> --file "C:\path\list.csv" --phone-column "Mobile Number"
     ```

     Read the counts, then run it again with `--apply --yes`. It needs `DATABASE_URL`, `DATA_ENCRYPTION_KEYS`, `DATA_ENCRYPTION_KEY_ID` and `DATA_INDEX_KEY` with the server's values; without them it refuses, because it could not tell who wrote STOP. Delete the CSV file afterwards.
3. **Read the message on the page**, in both languages, and the estimated cost.
4. **Send a test to me.** It goes once to your own confirmed number. Tap its button.
5. **Start.** The first batch (the pilot, 50 people at most) goes out within a minute or two, or when the hours begin (10:00 to 19:00).
6. **Look again after an hour.** The second batch starts only when the pilot went through.

### What the import leaves out

| Line                                               | Meaning                                                                                                                                                                                                                   |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| not a mobile number for certain                    | Not ten digits from 6 to 9, a foreign number, or a landline. Nobody is written to on a guess.                                                                                                                             |
| of these read like a landline of Chhattisgarh      | `0771…`, `7752…`: mobile numbers can begin like that too (77, 78). If you know that the column holds only mobiles, add `--keep-lookalikes`. Numbers with a 0 in front or a gap after the area code stay out all the same. |
| said STOP                                          | On our opt-out list, by a STOP, a STOP NOTIFICATIONS, or Meta's own switch.                                                                                                                                               |
| have an account, have applied                      | They know us already; an invite would be wrong.                                                                                                                                                                           |
| got or will get this message from another campaign | The same message never goes to a number twice, for one year, also after the list was deleted.                                                                                                                             |

## The numbers on the page

- **Still to go:** not written to yet. **Going out now:** in the batch of this hour; it is spread over 50 minutes.
- **Sent:** Meta took it. **Delivered** and **Read** are parts of it, as far as the phone tells. **Failed:** see "Why messages failed".
- **Said stop:** wrote STOP, or switched our offers off in WhatsApp. **Left out:** has an account by now, or the campaign ended first.
- **What the button brought:** visits and sign-ups through the button's link, only from visitors who allowed analytics. The same figures stand in Analytics → Links. The messages stand in Analytics → WhatsApp under their own name.

Phone numbers are never on the page, in its answers, in the history, in events or in the logs.

## When it pauses by itself

The owners get an urgent notice in the bell, and a push notice where they turned push on. The page says why. Nothing more goes out until an owner presses **Resume**.

| What the page says                             | What happened                                                                 | What to do                                                                                                                                                                |
| ---------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Too many messages of the last batch failed     | More than 8 % of the batch (Settings → Notifications)                         | Read "Why messages failed". Mostly "Not on WhatsApp": the list is old. Resume, or raise the share in Settings if you accept it. Many "blocked" or "switched off": end it. |
| Meta says this number sends too much right now | 4, 80007, 130429, 131048, 131064                                              | Wait a day. 131048 means people reported us: end the campaign and change the message.                                                                                     |
| Meta reported a policy problem                 | 368, 130497, 131031, 132007                                                   | WhatsApp Manager → Account quality. Do not resume before it is settled.                                                                                                   |
| Something is wrong with our Meta account       | 3, 10, 33, 190, 200 to 299, 131005, 131042, 131045, 131057, 131063, 133010    | 131042 is the payment method; 190 is the access token. Order updates fail too, so do this first.                                                                          |
| The message itself was refused                 | 100, 131008, 131009, 132000, 132001, 132005, 132012, 132018, or our own check | The text at Meta and in the code differ, or the picture is missing. Fix it, test it, resume.                                                                              |
| Meta lowered the quality rating of our number  | The rating is yellow or red, or Meta flagged the number                       | Wait until it is green again (Meta looks at the last seven days). Do not start another campaign meanwhile.                                                                |
| Meta restricted our WhatsApp account           | `account_update`                                                              | WhatsApp Manager → Account quality.                                                                                                                                       |
| The last day of this message is over           | Its words name an offer that has ended (`lastDay`)                            | The campaign has ended. The message needs new words and a new name at Meta.                                                                                               |
| The message is no longer approved by Meta      | The saved approval changed                                                    | `pnpm wa:templates --status --save`, then look at the message in WhatsApp Manager.                                                                                        |

**It ends for good** when Meta pauses or switches off the message itself (132015, 132016, or `message_template_status_update`): the text brought too many blocks. Write another one under a new name.

**It waits, without a pause,** outside the hours, on days left out, and when Meta's daily limit has no room: a campaign uses 70 % of it at most, order updates counted, because Meta refuses all our messages at the limit.

**One person's failure never pauses it:** 131026 not on WhatsApp, 131049 this person got many offers lately, 130472 a WhatsApp experiment, 131056 too many to one person. 131050 (switched our offers off) and 130403 (blocked us) count as "said stop", for every campaign after it too.

**Never sent twice.** If nobody knows whether a message arrived (a lost connection, a restart), it counts as failed and is not repeated, also after a pause and in a later list.

Source of the codes: Meta, "Error codes" of the Cloud API (`developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes`), read 2026-12-25; the webhook fields: the reference pages of `account_update`, `phone_number_quality_update`, `message_template_status_update` and `user_preferences` there, same day. They change: compare before a large campaign.

## Stop everything now

- One campaign: **Pause** (can go on) or **End for good**. Messages of the running batch that have not left yet are taken back.
- All of WhatsApp, order updates too: `WHATSAPP_ENABLED=off` on the server and a restart of the worker.

## The numbers are deleted

30 days after a campaign ended (Settings → Notifications), the worker deletes its list and blanks the numbers in the list of sent messages. An imported campaign nobody touched for 30 days ends by itself, so that its list goes too. What stays: the counts, the history, and for a year a keyed code of each number that was written to, from which nobody can read the number.

## A new message for campaigns

One entry in the catalogue and the usual files; `launch_offer` is the example:

1. `packages/shared/src/whatsapp.ts`: the entry, with `category: 'marketing'` and `campaign: { audiences: ['consenting_customers'], image: 'offers/launch' }` (without `image` for a message without a picture), and `header: 'image'` when it has one. `languages: ['hi']` when it exists in one language, `lastDay: '2027-01-05'` when its words name something that ends.
2. The words in `packages/shared/src/notify-templates/en.json` and `hi.json`; the button in `META_TEMPLATE_COPY` (`whatsapp-meta.ts`) with a fixed address that carries `utm_source=whatsapp&utm_medium=message&utm_campaign=…`; a footer that says STOP.
3. The picture as `apps/web/public/wa/<image>-en.png` and `-hi.png`, and the same files in `SAMPLE_IMAGE` (`wa-templates-cli.ts`), so that the command can show them to Meta; the site must be deployed before the first send, because Meta fetches it from there.
4. A line in `KNOWN_LINKS` (`tracked-links.ts`) and in `EVENT_LABEL` (`notify-labels.ts`, with its name in both languages).
5. `pnpm wa:templates --dry-run --only <Meta name>`, show the founder the words, then `pnpm wa:templates --submit --yes --only <Meta name>`.
