# Photo safety scanning: options, cost, law and a recommendation

Researched 2026-12-22 for the founder's request "keep photos off and research the scanning". Research only: nothing was
built, signed up for, or sent to any service. The law section is information, not legal advice.

References like [S1] point to the source table at the end, with the URL and the date read. **Unconfirmed** means I could
not check it in a primary source.

## Summary

**There are two different problems, and no single tool solves both.**

1. **Nude, sexual or gory photos.** An ordinary paid scanner is built to find these. It will miss some.
2. **Known child-abuse images.** Only a match against a protected list of fingerprints ("hashes") finds these. Access is
   free but needs approval. AWS and Microsoft both say their ordinary scanners do not detect this material [S1][S5].

**Recommendation**

- **Step one, now: Amazon Rekognition in Mumbai.** Our server is already on AWS in Mumbai, so there is no new company to
  deal with and no outside approval to wait for. Every Mechanic Network photo is checked before anyone else can see it.
- **Step two, apply now: Shield by Project Arachnid** (Canadian Centre for Child Protection). It is free and made for
  website operators. Our server can send only the fingerprint, so the photo never leaves us [S13]. Our code already
  knows what to do on a match: block, seal, freeze the account, alert staff.
- **Step three, ask: India's Sahyog portal** (Home Ministry). News reports say it now takes platforms' child-abuse
  reports and shares fingerprints [S26][S27]. I could not confirm whether a company our size can join.
- **Keep held photos off WhatsApp, even after step two.** Fingerprint matching only finds images
  somebody has already listed.

**Monthly cost** at ₹92.37 per US$ (reference rate of 18 Dec 2026 [S30]). GST at 18% is my assumption.

| Photos per month | Step one, AWS Mumbai | With 18% GST | Step two, Arachnid |
| ---------------- | -------------------- | ------------ | ------------------ |
| 100              | ₹12                  | ₹14          | Free               |
| 1,000            | ₹115                 | ₹136         | Free               |
| 10,000           | ₹1,155               | ₹1,362       | Free               |

We have no record of how many photos members upload. I did not query the live database.

**What the founder must do**

1. Say yes to sending Mechanic Network photos to Amazon's scanner in Mumbai, and to one line about it in the privacy
   policy.
2. In the AWS console, allow our server to use this one scanner, and switch off Amazon's use of our photos to improve its
   AI. **The switch-off must come before the first photo.** Amazon's use of photos is on by default [S3][S4].
3. Send the Project Arachnid application in the company's name.
4. Name the person who reports to the police, and a backup. A Supreme Court order of October 2026 sets a **two-hour**
   limit (law section).
5. Take the lawyer questions below to a lawyer.

**Time to build (rough):** step one is about 1 to 2 hours of Claude's build-and-test time. Step two is about 1 hour once
the login arrives. I found no published approval time for Arachnid.

**Can step one ship without waiting for any approval?** Yes, no outside approval is needed. It still needs the founder's
yes and the two AWS settings.

**What step one does not do:** it does not identify child-abuse material. It is there to stop explicit
photos from being published, whoever is in them. We have not measured how many it catches.

## What we have today

Read from `origin/main` at `02e431fb9`.

The Mechanic Network was built with an empty socket for a scanner, in the right place:

- A photo goes to a private quarantine store. The server checks it, and calls the scanner **before** the photo is marked
  usable (`apps/api/src/ustaad/media/verify.ts`, interface in `apps/api/src/ustaad/safety/classifier.ts`).
- No scanner is connected. The socket answers "not checked".
- A fingerprint match already blocks the upload, moves the file to the evidence store, freezes the account, opens a
  two-hour task and alerts staff (`sealUstaadMediaEvidence`).
- A nudity score of 70 or more (setting `ustaad.mod.nsfw_hold_score_pct`) already holds the post and stops use as a
  profile photo.
- Media posts, stories and comments from new accounts wait for a person: accounts under 30 days old, or with fewer than 3
  visible media posts.

**Four gaps to close in step one**

| Gap                                                                                                 | Effect                                                                  |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| If the scanner fails, the upload fails with a server error and cannot be retried                    | A scanner outage would stop all Mechanic Network photo uploads          |
| "Not checked" does not hold a post by itself                                                        | Established accounts would publish unchecked photos during an outage    |
| Videos are not scanned. The cover picture is made on the member's phone and uploaded separately     | An innocent cover could hide a bad video                                |
| Photos in questions, answers, private messages and profiles are not covered by the new-account wait | Today a new account's photo there is not checked by a person beforehand |

The last row is from reading the code (`PREMOD_KINDS`); I did not test it on the live site.

### Other places that take photos

| Place                                                                    | Who sees it                                                     | Scan?                          |
| ------------------------------------------------------------------------ | --------------------------------------------------------------- | ------------------------------ |
| Mechanic Network posts, stories, comments, Q&A, messages, profile photos | Other members                                                   | **Step one**                   |
| Workshop job photos                                                      | The customer, and the public gallery if the admin setting is on | Next                           |
| Quote messages                                                           | Customer and workshop                                           | Next                           |
| Support ticket messages                                                  | Customer and staff                                              | Next                           |
| Product photos from shops                                                | Public, after staff approval                                    | Later; a person already checks |
| Delivery photos, agent documents                                         | Staff                                                           | Later                          |
| My Garage vehicle photos and papers                                      | The owner (staff may see vehicle photo thumbnails)              | Later                          |
| WhatsApp part photos, Garage AI reads                                    | Not shown to others; read by our AI provider                    | Later                          |
| Review photos                                                            | Feature not built                                               | Build it with the scan         |

These other places use a separate photo pipeline (`apps/api/src/photos/`) with no scanner socket.

## Comparison A: nudity, sexual content and gore

Prices are list prices before tax.

| Option                             | Price per 1,000                | Cost at 100 / 1,000 / 10,000   | Free tier                                       | Where it runs                             | Keeps or trains on our photos?                                    | Verdict                             |
| ---------------------------------- | ------------------------------ | ------------------------------ | ----------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------- | ----------------------------------- |
| **AWS Rekognition** [S1]–[S4]      | US$1.25                        | ₹12 / ₹115 / ₹1,155            | 1,000 a month for 12 months, new customers only | **Mumbai**                                | **Yes by default**, possibly in another region. An opt-out exists | **Choose this**                     |
| **Azure Content Safety** [S5]–[S8] | US$0.75                        | ₹0 / ₹0 / ₹693                 | 5,000 a month                                   | **South India**                           | No storage, no training                                           | Runner-up: new account, new company |
| Google Vision SafeSearch [S9]      | US$1.50                        | ₹0 / ₹0 / ₹1,247               | 1,000 a month                                   | Region not stated                         | Processed in memory, no training                                  | Possible; no stated India region    |
| Sightengine [S10]                  | US$29 a month for 10,000       | ₹0 / ₹0 / ₹2,679               | 2,000 checks a month, 500 a day                 | Region choice: Enterprise only            | Deletion on request; training use **unconfirmed**                 | Dearer, less private                |
| Hive (deploy.com) [S11]            | US$3.00                        | ₹28 / ₹277 / ₹2,771            | Limit of 100 requests a day on self-serve       | **Unconfirmed**                           | **Unconfirmed**                                                   | No                                  |
| Our own open model [S12]           | None                           | Server memory only             | Not applicable                                  | Our server                                | Nothing leaves                                                    | Later fallback only                 |
| Claude Haiku 5.5 [S29]             | About US$0.2–0.6 (my estimate) | About ₹2–6 / ₹18–55 / ₹185–555 | None                                            | No India region in our processor register | Anthropic terms, see our processor register                       | Not a purpose-built safety scanner  |

- **Why AWS over Azure, though Azure is cheaper and more private by default:** no new company, contract or account, and
  our server is already in the same city. If the opt-out cannot be set on our AWS account, use Azure.
- **Limits that affect the build:** Rekognition takes JPEG or PNG only, up to 5 MB when sent directly, and 5 requests a
  second by default in Mumbai [S2]. Our photos can be WebP, so the server sends a JPEG copy. Azure takes WebP up to 4 MB.
- **Speed:** neither AWS nor Azure publishes a response time that I could find. Measure it on our own photos.
- **Our own model:** the open models I checked cover nudity only, not gore, and their accuracy figures (96–98.6%) come
  from their makers' own tests. Our server has 1.9 GB of memory, almost all allocated, so only the smallest (22 MB)
  is realistic.
- **Video:** Rekognition charges US$0.12 a minute in Mumbai and needs the video in Amazon's storage. Ours is in
  Cloudflare. Cheaper: take a few still frames on our server and scan them as photos (₹0.12 each).

## Comparison B: known child-abuse images

| Option                                      | Cost                                            | Who can get it                                                                                                         | Does the photo leave us?                                                 | Verdict                                                               |
| ------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| **Shield by Project Arachnid** [S13][S14]   | Free                                            | Service providers with a legitimate business purpose, decided by the Centre. The form's location list includes "Other" | **No**, if we send a PDQ fingerprint. Full photo and video also accepted | **Apply first**                                                       |
| **Sahyog portal, India** [S26][S27]         | Not stated                                      | Built for platforms. Rules for small ones **unconfirmed**                                                              | Hash lists are shared with platforms, per news reports                   | **Ask I4C**; closest fit to Indian law                                |
| Microsoft PhotoDNA Cloud [S15]              | Free, monthly limit, no support                 | Case-by-case vetting                                                                                                   | Yes; Microsoft says it converts to a hash and does not keep the image    | Second application                                                    |
| Tech Coalition Pathways [S16]               | Free                                            | "Eligible companies worldwide"; includes a PhotoDNA licence                                                            | May allow hashing on our own server, **unconfirmed**                     | Alternative to the row above                                          |
| Cloudflare CSAM tool [S17]                  | Free                                            | Sites served through Cloudflare                                                                                        | Checks files as they are served                                          | **Does not fit:** ours are private and need a check before publishing |
| Google Content Safety API, CSAI Match [S18] | Free to approved partners                       | Interest form; countries not listed                                                                                    | Photo or a derived code; video fingerprints                              | Later, for video or unseen material                                   |
| Thorn Safer Match [S19]                     | From US$30,720 a year (about ₹2.4 lakh a month) | Purchase                                                                                                               | **Unconfirmed**                                                          | Too expensive                                                         |
| NCMEC hash lists, USA [S20]                 | **Unconfirmed**                                 | Eligibility for an Indian company **unconfirmed**                                                                      | Lists come to us                                                         | Not a first step                                                      |

- **How Arachnid works:** we send a fingerprint and get back `csam`, `harmful-abusive-material`, `test` or
  `no-known-match`, with "exact" or "near" [S13]. PDQ is an open method from Meta with a WebAssembly version [S21], so it
  can run on our server.
- **On a match, Arachnid only tells us.** I found no statement that it reports to Indian police for us. Reporting is ours.
- **Not published:** how long Arachnid keeps submitted photos, its terms for API users, limits, and approval time. Ask
  when applying. Sending only fingerprints avoids most of the first concern.
- **Two warnings.** Arachnid's separate "submit" call uploads the image, and Arachnid keeps it. Do not use that call
  without legal advice. Also, `harmful-abusive-material` is a wider group than child-abuse material, so ask the lawyer how
  to treat it.

## Proposed flow

1. The photo reaches the private quarantine store. Nobody else can open it.
2. **Fingerprint check** (step two). A match goes to "On a match" below.
3. **Ordinary scan** (step one). Four results:

| Result                                      | What happens                                                                                          | What the member sees        |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------- |
| Clean                                       | Publishes, unless the new-account wait applies                                                        | Normal post                 |
| Unsure (70 to 89), or gore of 70 or more    | Held. Staff see the label and a blurred preview first                                                 | "Being checked"             |
| Clearly explicit (90 or more on "Explicit") | Refused before publishing. No preview for staff. What we keep, and for how long, is a lawyer question | "This photo cannot be used" |
| Not checked (scanner down, or a video)      | Held and scanned later                                                                                | "Being checked"             |

4. Keep the new-account wait at least until step two is live.
5. **Videos:** hold every video for a person until our server can take its own still frames. Do not trust the cover
   picture sent by the phone.

The 90 is a starting point of mine, not a vendor figure. The scanner socket carries only one score today, so step one
must also pass the label. Tune both numbers on our own ordinary garage photos.

### On a match with known child-abuse material

1. **Block it** before it is published. This is built.
2. **Seal it.** No preview, no download, no copy, no WhatsApp, no e-mail. The alert carries only a code and the time.
3. **Freeze the account.** Built. Whether to tell the member why is a lawyer question.
4. **Report within two hours** at cybercrime.gov.in and to the local police or Special Juvenile Police Unit. Include the
   fingerprint, the time found and blocked, how it was found, and the account details. Never attach the image.
5. **Hand over the file only to the police**, by the method they give. Two people present, every step logged.
6. **Keep the sealed file and records at least 180 days**, and longer until the police or court release them.

**Who may look at it:** ideally nobody. There is a real conflict here. The October 2026 order expects "proper
verification" before removal when the match is not from India's own list [S23]. An Arachnid match is not from that list.
Until a lawyer answers, nobody opens the file and the match itself goes in the report.

`docs/runbooks/ustaad.md` § 6 says "forthwith" and has no two-hour limit. It needs an update.

## False alarms on normal garage photos

Amazon's labels are specific enough to separate most of these [S1].

| Normal photo                                | Label it may trigger                                   | What we do                                 |
| ------------------------------------------- | ------------------------------------------------------ | ------------------------------------------ |
| Shirtless mechanic in summer                | Bare Back, Exposed Male Nipple                         | Ignore                                     |
| Vest, shorts, bending over an engine        | Male Swimwear or Underwear, Partially Exposed Buttocks | Ignore                                     |
| Cut hand, burn, injury warning post         | Blood & Gore, Self-Harm                                | Hold, never refuse automatically           |
| Red oil, coolant or paint on hands or floor | Possibly Blood & Gore                                  | Hold; loosen it if tests show it is common |
| Blades, cutters, tools                      | Weapons                                                | Ignore                                     |
| Welding sparks, engine fire, smoke          | Explosions and Blasts                                  | Ignore                                     |
| Accident-damaged vehicle with no people     | No matching label listed (Crashes covers aircraft)     | Normal                                     |
| Cigarette or bottle in the background       | Smoking, Alcohol                                       | Ignore; ordinary rules apply               |

These label matches are my reading of Amazon's definitions, not test results.

- **Labels we act on:** everything under Explicit, plus Blood & Gore, Self-Harm and Corpses.
- **The ordinary scan never punishes anyone.** It only holds or refuses a photo. Only a fingerprint match freezes an
  account, and "near" matches need the lawyer's view.
- **Test only with ordinary garage photos.** Never collect or test with explicit or abusive images. Arachnid's answers
  include a `test` category, so ask them for their safe test file.
- **Watch two numbers:** share of photos held, and share of held photos staff then approve. If staff approve most of them,
  loosen the setting.
- **Members can appeal** through the appeal route that already exists.

## If the scanner is down

**Rule: never publish unchecked, never lose the upload.**

1. Wait a few seconds at most, then try once more.
2. If it still fails, accept the photo and hold the post as "being checked".
3. A background job rescans it and publishes it if clean.
4. Alert staff if photos wait too long, or if the monthly bill passes a limit we set.
5. The rest of the site carries on. Text posts are not affected.
6. An admin switch turns the scanner off. Off means every photo waits for a person, not that photos publish freely.

Fix the server-error gap before connecting any scanner.

## The law

Primary documents were read unless marked. How far each duty binds a company our size is for the lawyer.

| Source                                         | What it says                                                                                                                                                                                                        | What it means for us                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| **Supreme Court, 23 Sep 2024** [S22]           | A platform loses legal protection unless it does due diligence **and** follows the child-protection reporting rules. Telling NCMEC in the USA is not enough; Indian police must be told                             | Reporting in India is not optional                      |
| **Supreme Court, 15 Oct 2026** [S23], para 316 | Report within **two hours** of removing material not on India's list (6B). Verify it first (2H). Material matching India's list: remove at once, report weekly (2G, 5D)                                             | The two-hour clock. The "who verifies" question         |
| Same order, **every** platform                 | Grievance officer details on the home page (7A). A clearly named child-abuse report option within two steps (8A–8C). 24-hour acknowledgement with a number (9H). Monthly report (9K–9L)                             | Check each against our site                             |
| Same order, tools                              | The government must write rules on hash matching for **significant** platforms (1B) and on other tools for **every** platform (1C)                                                                                  | Scanning may become compulsory for us                   |
| **POCSO Act s.15, 19, 20, 21** [S22]           | Failing to delete, destroy or report such material, with intent to share it, is an offence. Anyone who knows of an offence must report. Failure: up to 6 months; up to 1 year for the person in charge of a company | Personal risk for whoever is in charge                  |
| **POCSO Rules 2020, Rule 11** [S24]            | Report to the Special Juvenile Police Unit, local police or cybercrime.gov.in. A platform must also hand over the material and its source                                                                           | We cannot simply delete it                              |
| **IT Act s.67B** [S22]                         | Publishing, sending, collecting or downloading it: up to 5 years and ₹10 lakh for a first offence                                                                                                                   | Why photos must stay off WhatsApp                       |
| **IT Rules 2021, as amended Feb 2026** [S25]   | Remove on a court or government order in **3 hours**; intimate images on complaint in **2 hours**; other banned content in **36 hours**. Keep removed content and records **180 days**                              | Matches our current settings (3, 2, 36 hours, 180 days) |
| Same rules, Rule 4(4)                          | Automatic detection is a duty for significant platforms (5 million users, per our own docs)                                                                                                                         | Not our duty today on this reading                      |
| **Data protection Act and Rules** [S28]        | We answer for what a scanning company does with the data (s.8(1)). A valid contract is needed (s.8(2)). Most duties start 18 months after the Rules were published in Nov 2025, so about May 2027                   | Processor register entry, contract, privacy line        |

**What happened next in court:** news reports say that on 10 December 2026 the government got until **March 2027** to
finish the procedure. They also say the Sahyog reporting module has been live since 27 November 2026 [S26][S27]. I did not
find the order itself. One report says the shared fingerprint list has worked since April 2026 [S27]; that is
**unconfirmed**.

## Questions for the lawyer

1. Does the October 2026 order bind us now, or only after the government issues its rules? Which parts apply at our size?
2. If a photo is blocked before anyone sees it, is that a "removal" that starts the two-hour clock?
3. For a match from a foreign list, must a person look at the image to "verify" it? Who, and how are they protected?
4. If the ordinary scanner refuses an explicit photo and nobody looks at it, do we have "knowledge" under section 19?
5. May we keep a sealed copy, for how long, and when must we delete it? Is Cloudflare storage acceptable, or must it be in
   India?
6. Is sending a photo to a scanner "transmitting" it under section 67B? Is sending only a fingerprint safer?
7. How exactly do we report and hand over a file in Raipur: portal, police station or Special Juvenile Police Unit?
8. Should we register on Sahyog, and does that satisfy the reporting duty?
9. Should an Indian company also report to NCMEC?
10. What do we tell the frozen member, and must a notice be shown for a photo that was never published?
11. How should we treat "near" matches and Arachnid's wider "harmful-abusive-material" group?
12. What must the privacy policy say, including for scanning companies outside India and for members under 18?
13. Is the Grievance Officer personally liable under section 21? How do we protect them?

These add to Q-U6 and Q-UC1 to Q-UC7 in `docs/questions-for-user.md`.

## Biggest uncertainties

1. **Who must verify a foreign-list match**, and whether anyone may open the file. Only a lawyer can settle this.
2. **Whether Project Arachnid will approve us, and how fast.** No criteria or times are published.
3. **Whether a small company can join Sahyog**, and whether its fingerprint list is really in use.
4. **False alarms on our own photos.** Nothing has been tested on real garage photos.
5. **Our photo volume.** Cost stays small at every level shown, so this does not change the recommendation.
6. **The AWS opt-out.** It is set through AWS Organizations [S4]. I did not check whether our account has that.

## Sources

All read on 2026-12-22.

| Ref | Source                                                                                                                                                                                                                                                                                                                                     | Notes                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| S1  | AWS moderation labels: https://docs.aws.amazon.com/rekognition/latest/dg/moderation-api.html                                                                                                                                                                                                                                               | Primary. States it does not detect CSAM                                    |
| S2  | AWS Mumbai prices: https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRekognition/current/ap-south-1/index.json · Free tier: https://aws.amazon.com/rekognition/pricing/ · Limits: https://docs.aws.amazon.com/rekognition/latest/dg/limits.html · Request rate: https://docs.aws.amazon.com/general/latest/gr/rekognition.html | Primary. Price list dated 2026-09-11                                       |
| S3  | AWS Rekognition FAQ, data use: https://aws.amazon.com/rekognition/faqs/                                                                                                                                                                                                                                                                    | Primary                                                                    |
| S4  | AWS AI opt-out policy: https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_ai-opt-out.html                                                                                                                                                                                                                     | Primary                                                                    |
| S5  | Azure Content Safety overview: https://learn.microsoft.com/en-us/azure/ai-services/content-safety/overview                                                                                                                                                                                                                                 | Primary. States it cannot be used to detect child exploitation images      |
| S6  | Azure prices: https://prices.azure.com/api/retail/prices · Free tier: https://azure.microsoft.com/en-us/pricing/details/content-safety/                                                                                                                                                                                                    | Primary                                                                    |
| S7  | Azure regions and limits: https://learn.microsoft.com/en-us/azure/ai-services/content-safety/region-availability                                                                                                                                                                                                                           | Primary                                                                    |
| S8  | Azure data privacy: https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/content-safety/data-privacy                                                                                                                                                                                                                             | Primary                                                                    |
| S9  | Google Vision: https://cloud.google.com/vision/pricing · https://docs.cloud.google.com/vision/docs/data-usage                                                                                                                                                                                                                              | Primary                                                                    |
| S10 | Sightengine: https://sightengine.com/pricing · https://sightengine.com/security · https://sightengine.com/faq/gdpr-content-moderation                                                                                                                                                                                                      | Primary                                                                    |
| S11 | Hive: https://deploy.com/pricing · https://docs.thehive.ai/docs/frequently-asked-questions-faq                                                                                                                                                                                                                                             | Primary. Its docs also mention an annual contract                          |
| S12 | Open models: https://huggingface.co/Marqo/nsfw-image-detection-384 · https://huggingface.co/Falconsai/nsfw_image_detection · https://huggingface.co/AdamCodd/vit-base-nsfw-detector · https://huggingface.co/Freepik/nsfw_image_detector                                                                                                   | Primary. Accuracy is self-reported                                         |
| S13 | Arachnid Shield API description: https://shield.projectarachnid.com/openapi.json                                                                                                                                                                                                                                                           | Primary. Version 1.1.0                                                     |
| S14 | Arachnid programme, form, privacy: https://projectarachnid.com/shield · https://projectarachnid.com/en/api/accounts/register/ · https://projectarachnid.com/en/privacy-statement                                                                                                                                                           | Primary. The privacy page does not mention Shield uploads by name          |
| S15 | PhotoDNA: https://www.microsoft.com/en-us/photodna/faq · https://www.microsoft.com/en-us/photodna/cloudservice · https://www.microsoft.com/en-us/photodna/termsofuse                                                                                                                                                                       | Primary. Terms dated May 2018                                              |
| S16 | Tech Coalition Pathways: https://technologycoalition.org/programs/pathways/                                                                                                                                                                                                                                                                | Primary                                                                    |
| S17 | Cloudflare CSAM tool: https://developers.cloudflare.com/cache/reference/csam-scanning/                                                                                                                                                                                                                                                     | Primary. No documentation found for scanning stored files                  |
| S18 | Google child-safety tools: https://protectingchildren.google/tools-for-partners/                                                                                                                                                                                                                                                           | Primary                                                                    |
| S19 | Thorn Safer Match: https://aws.amazon.com/marketplace/pp/prodview-dfwekn4bx4ake · https://safer.io/solutions/                                                                                                                                                                                                                              | Primary. Lowest price visible on the page                                  |
| S20 | NCMEC hash sharing: https://hashsharing.ncmec.org/npo · Reporting by foreign companies: https://www.missingkids.org/gethelpnow/cybertipline/cybertiplinedata                                                                                                                                                                               | Primary. 23% of registered reporters are non-US; hash-list rules not found |
| S21 | PDQ: https://github.com/facebook/ThreatExchange/tree/main/pdq                                                                                                                                                                                                                                                                              | Primary. A community Node package, `pdq-wasm`, exists and is not reviewed  |
| S22 | Supreme Court, 2024 INSC 716: https://api.sci.gov.in/supremecourt/2024/8562/8562_2024_1_1501_56073_Judgement_23-Sep-2024.pdf                                                                                                                                                                                                               | Primary, paras 254–259. Also my source for the POCSO and IT Act wording    |
| S23 | Supreme Court, 2026 INSC 1149: https://api.sci.gov.in/supremecourt/2026/41028/41028_2026_5_24_75330_Judgement_15-Oct-2026.pdf                                                                                                                                                                                                              | Primary, paras 203 and 316–318                                             |
| S24 | POCSO Rules 2020, Rule 11: https://indiankanoon.org/doc/3021296/ · https://indiankanoon.org/doc/184625848/                                                                                                                                                                                                                                 | Legal database copy, not the Gazette                                       |
| S25 | IT Rules, consolidated: https://www.meity.gov.in/static/uploads/2026/02/550681ab908f8afb135b0ad42816a1c9.pdf                                                                                                                                                                                                                               | Primary                                                                    |
| S26 | December 2026 hearing: https://khanlist.com/story/sc-gives-centre-more-time-to-frame-sop-for-removal-of-child-aa321d56 · https://flipit.money/flips/centre-informs-sc-that-sahyog-portal-allows-intermediaries-to-flag-child-abuse                                                                                                         | **Secondary.** The first cites Hindustan Times, which I could not open     |
| S27 | Hearing summary: https://news.tulsian.ai/news/regulation-legal/supreme-court-orders-cseam-reporting-mechanism.html · Portal: https://sahyog.mha.gov.in/                                                                                                                                                                                    | **Secondary.** The portal's public page does not mention this module       |
| S28 | DPDP Act 2023: https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf · Rules 2025: https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf                                                                                                                                     | Primary. Act s.8; Rule 1(4) and Rule 6                                     |
| S29 | Claude prices and image tokens: https://platform.claude.com/docs/en/about-claude/pricing · https://platform.claude.com/docs/en/build-with-claude/vision                                                                                                                                                                                    | Primary. The cost per 1,000 is my calculation                              |
| S30 | Exchange rate: https://www.msei.in/markets/Currency/Historical-Data/RBIReferenceRateArchives.aspx                                                                                                                                                                                                                                          | Seen in search results only. 92.3659 on 18 Dec 2026                        |
