# Research: My Garage "Papers" tab (insurance, PUC, RC, road tax, DL, fitness, permit)

Date: 2026-11-29. Scope: India, launching in Raipur, Chhattisgarh; mostly 2-wheelers, then cars and 3-wheelers.
Status: research input for a spec. Not legal advice.

**How to read the confidence tags.** Each rule has a source and a tag:

- `[Official]` read on an official page or a gazette text found by search.
- `[Press]` reported by reputable news or a government broadcaster, but the gazette text was not read by me.
- `[Aggregator]` insurer or fintech explainer. Use only as a pointer, never as a rule.
- `[Unverified]` I could not confirm it. Needs a human check before it ships.

Several official PDFs (egazette.gov.in, morth.gov.in) could not be read as text during this research (certificate error, compressed PDF). Anything that rests on them is tagged `[Press]` or `[Unverified]`. Admin-editable rule data (decision: hard rule 8) is therefore the right design: rules will change again, as PUC just did.

---

## 1. Validity rules per paper and vehicle type

### 1.1 PUC (pollution under control certificate)

The PUC rules changed this month. This is the single most important finding.

| Vehicle class (BS-VI)                              | Age from first registration | PUC validity |
| -------------------------------------------------- | --------------------------- | ------------ |
| Non-transport (private 2W, cars)                   | up to 6 years               | 3 years      |
| Non-transport                                      | over 6 up to 10 years       | 1 year       |
| Non-transport                                      | over 10 years               | 6 months     |
| Transport (taxi, goods, auto-rickshaw, commercial) | up to 6 years               | 2 years      |
| Transport                                          | over 6 up to 10 years       | 1 year       |
| Transport                                          | over 10 years               | 6 months     |
| BS-IV                                              | any                         | 6 months     |
| BS-I, II, III (older)                              | any                         | 3 months     |

- Notified 13 Nov 2026 as an amendment to Central Motor Vehicles Rules, 1989 (reported as the "Sixteenth Amendment" Rules 2026; substitutes rule 115(7), adds 115(7A)). Sources: All India Radio, <https://newsonair.gov.in/govt-revises-puc-certificate-validity-extends-renewal-intervals-for-bs-vi-vehicles-for-six-months/> `[Press]`; Autocar Pro, <https://www.autocarpro.in/news/morth-revises-puc-certificate-validity-by-vehicle-age-and-emission-norms-136027> `[Press]`; gazette 8711 GI/2026, <https://egazette.gov.in/WriteReadData/2026/278040.pdf> (a search snippet showed the 115(7A) table and the transition proviso; I could not open the file) `[Unverified]`.
- **Transition:** certificates issued before the amendment commenced move to the new period only at their first renewal after commencement (same sources).
- **Renewal timing:** renewed within 10 days before expiry, the new certificate runs from the old expiry date; renewed after expiry, it runs from the renewal date (AIR and Autocar Pro above).
- **Before this change:** PUC was 12 months for BS-IV/BS-VI and 6 months otherwise, and a new vehicle needed no PUC for the first year after registration (rule 115(7)). Source for the old regime: PIB, <https://www.pib.gov.in/PressReleasePage.aspx?PRID=1737647&reg=48&lang=2> `[Official]`; first-year rule quoted via the search summary of CMVR rule 115(7) `[Unverified]`.
- **Open questions (do not hard-code):**
  1. Whether the first-year exemption for a new vehicle still exists in the new text (the table is "from first registration", which can be read either way).
  2. Whether the "3 years" applies to BS-VI petrol 2W only or all fuels (none of the sources mention fuel type; CNG/EV: EVs are generally exempt from PUC, not confirmed here).
  3. States and testing centres may lag. Odisha still states 1 year for BS-IV/BS-VI, <https://odishatransport.gov.in/content/Pollution-Testing-Fee/1> `[Official]`. Chhattisgarh's practice was not found.
- **Practical rule for the app:** the PUC certificate itself prints a "valid up to" date. Store that date (the user types it). Do not compute expiry from a rule. Use the rule table only to suggest a default when the user enters the test date, and always let the user override.

### 1.2 Insurance

- Third-party (TP) liability insurance is compulsory for every motor vehicle used in a public place (Motor Vehicles Act 1988, s.146). Own-damage (OD) and personal-accident add-ons are optional (PA cover for the owner-driver is mandatory with TP in the IRDAI standard policy). Source: PIB MV Amendment 2019 summary, <https://static.pib.gov.in/WriteReadData/userfiles/MVA.pdf> (could not read the text; use for pointer only) `[Unverified]`.
- Long-term cover: the Supreme Court (July 2018) required 3-year TP for new cars and 5-year TP for new 2-wheelers. IRDAI implemented it from 1 Sep 2018 as either a long-term package (TP + OD for 3/5 years) or a bundled cover (TP 3/5 years + OD 1 year). Source: Business Standard, <https://www.business-standard.com/article/economy-policy/irdai-proposes-3-yrs-insurance-cover-for-cars-5-yrs-for-two-wheelers-122120701291_1.html> `[Press]`.
- Caveat: IRDAI later withdrew some long-term OD+TP packages and then proposed (Dec 2022) allowing them again. The current IRDAI circular was not found. Source of the withdrawal report: <https://www.business-standard.com/article/pf/how-withdrawal-of-long-term-motor-cover-will-benefit-the-consumers-120072100101_1.html> `[Press]`. Treat "5-year TP for new 2W, 1-year OD" as the common current pattern, and make the user enter the real policy start and end dates.
- **Design consequence:** one vehicle can have two live dates: TP end date and OD end date. The reminder should key off the earliest that matters. Store both optionally (TP end is the legal one).

### 1.3 Registration certificate (RC)

- Non-transport vehicle: RC valid 15 years from first registration, then renewable for 5-year periods (Motor Vehicles Act s.41; renewal at the RTO needs a fitness check). Source summary: Bihar govt presentation, <https://betastate.bihar.gov.in/file_2/FileUpload/2024/Sep/13-Sep-2024/29/DyPage/788e6d19-c050-4997-a68e-d7fb3a5f70db.pdf> `[Official, secondary]`.
- Transport vehicle: validity is tied to the fitness certificate, see 1.6. I did not confirm a separate RC validity rule for transport vehicles `[Unverified]`.
- Registration date is on the RC. Compute RC end date = first registration + 15 years (non-transport), but again let the user override, because renewals shift it.

### 1.4 Road tax (Chhattisgarh)

- Private 2W and cars: one-time (lifetime) tax at registration. New motorcycles 4% of cost per the state schedule as reproduced at <https://www.casemine.com/act/in/5a9ccc2e4a93265347811fe3> `[Official text, secondary host]`. One aggregator says 5% (<https://www.policybazaar.com/rto/road-tax/chhattisgarh/>) `[Aggregator]`; the statute reading (4%) is better supported. Not needed for reminders.
- Commercial vehicles and 3-wheeler passenger vehicles (auto-rickshaw): periodic tax (quarterly, half-yearly or annual) depending on category and weight or seats; late payment penalised per month. Sources: <https://www.bankbazaar.com/tax/chhattisgarh-road-tax.html>, <https://cars24.com/article/road-tax-in-chhattisgarh> `[Aggregator]`. State schedule and the 2023 amendment notice: <https://cgtransport.gov.in/GadgetPDF_File/281_26062023.pdf> `[Official, not read]`.
- **Design consequence:** for private vehicles, road tax is "Paid (lifetime)" with no date. For commercial/3W commercial, it needs a "tax paid up to" date. Ask the vehicle type first.
- **Needs a human check:** the exact Chhattisgarh tax regime for 3-wheelers (private e-rickshaw, goods 3W) and EV concessions. Do not guess.

### 1.5 Driving licence (DL)

- Non-transport licence: valid for 20 years or until the holder turns 50, whichever is earlier; transport licence: 5 years (Motor Vehicles Act s.14, as amended). Sources: Delhi transport dept, <https://transport.delhi.gov.in/hi/node/3093> and Supreme Court judgment excerpt, <https://api.sci.gov.in/supremecourt/2015/23437/23437_2015_Judgement_27-Mar-2018.pdf> `[Official]`. Age 50 confirmed by two sources, a fintech blog says 40: ignore it.
- The old 30-day grace after expiry was removed by the 2019 amendment, per the Delhi High Court (2026): <https://www.verdictum.in/court-updates/high-courts/delhi-high-court/delhi-police-anr-v-sudheer-kumar-2026dhc4271-db-motor-vehicles-amendment-act-1610955> `[Press]`. Renewal after expiry runs from the renewal date. I found no one-year grace in any source; do not promise any grace in copy.
- After age 50 the licence is renewed for 5-year blocks (s.15; exact slabs not verified) `[Unverified]`.
- Also: a licence is per person, not per vehicle. "Papers" must therefore be owner-level (My Garage profile) as well as vehicle-level.

### 1.6 Fitness certificate and permit (commercial, 3-wheelers)

- Transport vehicle fitness certificate (Form 38): new vehicle 2 years; per a Bihar govt presentation, then 2-yearly up to 8 years and yearly after. Sources: CMVR rule 62 text on the CG transport site, <https://cgtransport.gov.in/Notification/CMVR_1989.pdf> `[Official, not fully read]`; Bihar summary above `[Official, secondary]`. Rule 62(1)(b) was substituted in 2022 (<https://morth.gov.in/sites/default/files/notifications_document/3GSR 272(E) 5 April 2022 transport vehicle fitness ATS.pdf>), so the exact schedule needs checking `[Unverified]`.
- Fitness testing moved to Automated Testing Stations (ATS) for transport vehicles. Same 2022 notification above.
- Non-transport vehicles: fitness at RC renewal (15 years, then every 5). A 2026 MoRTH gazette (3314 GI/2026) concerns non-transport fitness certificates, text unreadable here, flagged `[Unverified]`: <http://morth.gov.in/backend/documents/uploaded/1782123397_zNerG3jr1S.pdf>.
- Permit: duration five years from issue or renewal (Motor Vehicles Act s.81); delayed renewal can be condoned and then takes effect from the old expiry date. Source: <https://devgan.in/mva/section/81/> (bare-act mirror) `[Official text, secondary host]`. Temporary and special permits have shorter, document-specified dates.
- Chhattisgarh auto-rickshaw permit rules: not found `[Unverified]`.

---

## 2. What a reminder should be based on, and default lead days

Base the reminder on the **printed expiry date on the document**, entered by the user. Do not derive it from vehicle age or BS norm, because (a) rules just changed, (b) early renewals, grace and transitional rules shift the date, (c) a wrong computed date creates false "all good" status, which is worse than no date.

| Paper                           | Based on                   | Default lead days (first, second, last)                                 | Why                                                           |
| ------------------------------- | -------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| Insurance (TP, and OD if given) | policy end date            | 30, 7, 1                                                                | a lapse is illegal and voids cover; renewals are quick online |
| PUC                             | certificate "valid up to"  | 15, 5, 1 (30 days if validity is 6 months or less is too early; use 15) | test takes minutes; with 6-month cycles 30 days is noisy      |
| RC                              | RC validity date (renewal) | 90, 30, 7                                                               | RTO visit and fitness check needed                            |
| Road tax (commercial only)      | "tax paid up to"           | 15, 7, 1                                                                | late penalty accrues monthly                                  |
| Driving licence                 | licence validity date      | 90, 30, 7                                                               | renewal needs appointment, and no grace after expiry          |
| Fitness certificate             | certificate valid up to    | 30, 15, 3                                                               | needs ATS slot booking                                        |
| Permit                          | permit valid up to         | 60, 30, 7                                                               | RTO process, condonation uncertain                            |

Make these defaults per paper type, stored as admin-editable settings (hard rule 8), and let each user choose 1 to 3 reminder steps per paper. Send at most one message per paper per day; never send a reminder after the user marks it renewed.

---

## 3. Fields to store, with privacy minimisation

DPDP Act 2023 and the Digital Personal Data Protection Rules 2025 apply. The Rules were notified 14 Nov 2025 with phased commencement: Rules 1, 2, 17 to 21 immediately; consent-manager rule (4) in Nov 2026; the main fiduciary duties (notice, consent, security, retention) after 18 months (about May 2027). Sources: PIB document, <https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf> `[Official, not read]`; summaries <https://www.scconline.com/blog/post/2025/12/26/digital-personal-data-protection-rules-2025-key-highlights/>, <https://yourstory.com/2025/11/digital-personal-data-protection-dpdp-rules-2025-rollout-over-18-months> `[Press]`. Build to the 2027 standard from day one (decision 16: consent per purpose).

Principle: store only what a reminder and a clear display need. Prefer typed enums over free text (decision 16).

| Paper           | Store                                                                                                                                                                                                                            | Do not store                                                                                        |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Common          | `vehicle_id`, `paper_type` (enum), `status_source` (manual/upload), `valid_from` (date, optional), `valid_to` (date, required for reminders), `reminder_steps_days` (int[]), `renewed_at`, `created_at`, `updated_at`, `version` | full-resolution copies unless the user chooses to attach one                                        |
| Insurance       | insurer name (picklist plus other), policy type enum (TP only / package / OD), `tp_valid_to`, optional `od_valid_to`, `policy_number_last4`                                                                                      | full policy number in clear text, premium, nominee, IDV unless needed                               |
| PUC             | testing centre name (optional), certificate `valid_to`, `certificate_number_last4`                                                                                                                                               | emission readings                                                                                   |
| RC              | `registration_number` (already in garage), `registration_date`, `rc_valid_to`, fuel enum, vehicle class enum, `bs_norm` enum (optional)                                                                                          | owner name, chassis and engine number in clear (store last 4 if needed for matching), owner address |
| Road tax        | tax type enum (lifetime/annual/quarterly), `paid_to`                                                                                                                                                                             | receipt amounts beyond integer paise if the user wants history                                      |
| Driving licence | holder name (the user), class enum, `dl_valid_to`, `dl_number_last4`                                                                                                                                                             | full DL number, DOB, address, blood group, photo                                                    |
| Fitness         | `fitness_valid_to`, centre                                                                                                                                                                                                       | test report                                                                                         |
| Permit          | permit type enum, `permit_valid_to`, `permit_number_last4`                                                                                                                                                                       | route details beyond a short label                                                                  |
| Uploaded file   | storage path, MIME type, size, `uploaded_at`, owner id                                                                                                                                                                           | anything with Aadhaar                                                                               |

Rules:

- **No Aadhaar, ever.** Not the number, not a DL/RC/insurance image that contains it unredacted without a warning and redaction prompt. Aadhaar-number storage is restricted by the Aadhaar Act and its regulations; do not add it. Source for the general constraint: UIDAI, <https://uidai.gov.in/en/ecosystem/authentication-devices-documents/about-aadhaar-paperless-offline-e-kyc> `[Unverified, pointer]`.
- Mask document numbers in the UI (show last 4), keep the full number out of logs, analytics and notifications. Analytics events carry ids and enums, not numbers (decision 16, spec 12).
- Uploaded images: private bucket, signed URLs, owner-only, deletion on request and on account erasure, retention stated in the notice. Strip EXIF location.
- Consent for purpose "send me renewal reminders" is separate from consent for offers (insurance or service marketing). Do not share papers data with partners or insurers without a separate, withdrawable consent.
- Registration number is personal data when linkable to a person. Treat the garage as personal data.

---

## 4. Official digital sources and whether a private app may fetch them

### 4.1 Summary table

| Source                                            | Can MechDost use it today without government approval?                      | Needs approval?                           |
| ------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------- |
| Manual entry of dates by the user                 | Yes                                                                         | No                                        |
| User uploads a photo/PDF                          | Yes (store privately)                                                       | No                                        |
| User downloads from DigiLocker and uploads        | Yes                                                                         | No                                        |
| OCR of the user's own upload to prefill dates     | Yes, with user review; on-device or a vendor with a DPDP-compliant contract | No                                        |
| DigiLocker Requester API (pull docs with consent) | No                                                                          | Yes: register as a Requester Organisation |
| Vahan / Sarathi / mParivahan bulk or API data     | No                                                                          | Yes, and policy is in flux                |
| PUC database (puc.parivahan.gov.in)               | No scraping                                                                 | Via Vahan data policy                     |
| Insurer or IIB/insurance-database APIs            | Only via a commercial agreement                                             | Yes (per insurer or aggregator)           |
| Scraping Parivahan/Vahan/e-Challan pages          | **Never.**                                                                  | Not allowed                               |

### 4.2 DigiLocker

- Requester Organisations are registered businesses onboarded onto the DigiLocker platform through a designated senior authorised representative, using the organisation's official email domain. Steps: apply online, get API key, develop host APIs, integrate, test and audit, go live. A registered Indian mobile number and an India-based server are mandatory. Sources: DigiLocker Terms of Use for Requesters (June 2025), <https://cf-media.api-setu.in/resources/DigiLocker-Terms-of-User-Requester-june-2025.pdf> `[Official]`; FAQ, <https://www.digilocker.gov.in/assets/FAQ%20DL%20EL_onboarding.pdf> `[Official]`; API spec, <https://entity.digilocker.gov.in/assets/img/Requester%20-%20Entity%20Locker%20API%20Specification_28_11_24.pdf> `[Official]`; API Setu, <https://api.apisetu.gov.in>.
- The requester must obtain explicit, informed user consent before accessing any document, and must not store, cache or reproduce data beyond the transaction unless law requires it (requester terms above, as summarised by search; confirm clause numbers).
- Consequence: even with approval, MechDost could not keep a DigiLocker-fetched RC or licence copy for later reminder use unless the terms allow storing the derived expiry date. Needs a written answer from DigiLocker before design depends on it.
- I did not find confirmation that vehicle documents (RC, DL, insurance, PUC) are all exposed to requesters, only that MoRTH is an issuer. Check the API Setu catalogue at onboarding `[Unverified]`.
- Practical plan: v1 does not call DigiLocker. It deep-links the user to DigiLocker/mParivahan ("Open DigiLocker") to keep the official copy, and the user types or uploads dates.

### 4.3 Vahan, Sarathi, mParivahan

- mParivahan is a citizen app by the transport ministry. No sanctioned third-party API for private apps was found.
- History of bulk data sharing: MoRTH's 2019 Bulk Data Sharing Policy (about INR 3 crore a year for Vahan/Sarathi access; 32 government and 87 private recipients reported to Parliament) was scrapped on 4 June 2020 after privacy criticism. Sources: Deccan Herald, <https://www.deccanherald.com/national/transport-ministry-to-junk-bulk-data-policy-to-share-reports-on-data-of-vehicle-registrations-dls-853270.html>; Inc42, <https://inc42.com/buzz/govt-scraps-vehicular-bulk-data-sharing-policy-will-share-analysis>; IFF, <https://saveourprivacy.in/blog/bulk-data-sharing-policy-scrapped-is-an-incremental-victory-that-requires-follow-up-action-saveourprivacy> `[Press]`.
- 18 Aug 2025: MoRTH issued a "Policy for Data Sharing from the National Transport Repository" with four modes (API, portal, bulk, citizen), covering Vahan, Sarathi, e-Challan, eDAR, FASTag. Source: <https://morth.nic.in/sites/default/files/circulars_document/Data-Sharing-policy-20082025-merged.pdf> `[Official, not read]`; summary <https://indianinfrastructure.com/2025/08/21/morth-announces-policy-on-data-sharing-from-national-transport-repository/> `[Press]`.
- Reports say sharing with private entities stopped from 1 Oct 2025 after Vahan/Sarathi/PUC data was found on sale online (IFF, <https://internetfreedom.in/less-than-2-for-your-name-and-home-address-how-vahan-and-sarathi-data-is-being-sold-online/>; TechEnclave summary, <https://techenclave.com/news/items/iff-nic-says-vehicle-data-sharing-with-private-entities-ended-on-1-october>) `[Press]`. Current status in Nov 2026 is **unknown**; check MoRTH circulars before planning anything.
- Many "RC lookup" APIs sold by private vendors exist. Their legal basis is unclear and they sit in the same data that was reported sold. Do not use them for v1 (data-source provenance risk under DPDP: MechDost would be the fiduciary).

### 4.4 Insurer, PUC databases

- No public insurer API. Insurance status is in the IIB/insurer systems and surfaces in Vahan and DigiLocker. Access is by commercial integration only `[Unverified]`.
- PUC: the national PUC portal <https://puc.parivahan.gov.in/puc/> is for testing centres and citizen look-up; no sanctioned third-party API found. Do not scrape.

---

## 5. Legality of showing a digital copy

- Rule 139 of the Central Motor Vehicles Rules was amended on 2 Nov 2018 (G.S.R. 1081(E)): documents such as RC, insurance, fitness, permit, driving licence and PUC can be shown in electronic form. MoRTH issued a letter dated 8 Aug 2018 and a Standard Operating Procedure asking states to accept documents presented through DigiLocker or mParivahan. Sources: MoRTH advisory page, <https://morth.gov.in/print/2762> `[Official]`; MoRTH SOP, <https://morth.gov.in/sites/default/files/circulars_document/Standard_Operating_Procedure.pdf> (PDF not readable here; content from press: Autocar Pro, <https://www.autocarpro.in/news-national/morth-issues-sop-for-submitting-documents-digitally-41619> `[Press]`); Rule 139 reference, <https://openforge.gov.in/openforge/digilocker.php> `[Official]`.
- The SOP (per press): officers verify via the DigiLocker QR code, which works offline; where the DigiLocker/mParivahan copy does not show a current validity status (insurance, tax, permit, PUC), the paper document must be carried.
- **A photo or PDF held inside MechDost is not the DigiLocker/mParivahan electronic document.** The SOP and the rule name those platforms. Our app must not claim a copy is legally valid. Required copy: "Keep your official copies in DigiLocker or mParivahan. This is a reminder copy only."
- A 2019 MoRTH advisory notes drivers were fined for showing digital copies. Source: <https://www.scribd.com/document/508924139/Advisory1-23-09-19> `[Unverified copy]`.

---

## 6. Fines worth naming in reminders

Rule: keep copy factual and soft ("can attract a fine"), name one number per paper, link to the official source, and review each year. Never put a fine in a push notification title.

| Paper           | Offence and section                    | Amount                                                                                              | Confidence and source                                                                                                                                                                                                                                                                                                                      |
| --------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Insurance       | Driving without insurance, s.196       | Fine up to INR 2,000 and/or up to 3 months for a first offence (was INR 1,000)                      | `[Press]` <https://updates.manupatra.com/roundup/contentsummary.aspx?iid=23383>, <https://autocarindia.com/car-news/motor-vehicles-amendment-act-2019-comes-into-force-413978>                                                                                                                                                             |
| Driving licence | Driving without a valid licence, s.181 | Up to INR 5,000 (was INR 500)                                                                       | `[Official]` PIB, <https://static.pib.gov.in/WriteReadData/userfiles/MVA.pdf> (summary statement seen in search result; PDF itself unreadable)                                                                                                                                                                                             |
| PUC             | Pollution standards offence, s.190(2)  | As amended in 2019: up to 3 months and/or up to INR 10,000 (disqualification of licence for repeat) | `[Unverified]`: not found in any source I could read; one aggregator says INR 500 (<https://www.bajajgeneralinsurance.com/blog/motor-insurance-articles/amendments-in-motor-vehicles-act.html>) `[Aggregator]`. Many states notify lower compounding fees. **Do not name a PUC fine in copy until verified.** Use "can attract a penalty". |
| Registration    | s.39                                   | not verified                                                                                        | skip                                                                                                                                                                                                                                                                                                                                       |
| Permit/fitness  | s.192A etc.                            | not verified                                                                                        | skip                                                                                                                                                                                                                                                                                                                                       |

- s.199B allows states to raise fines by up to 10% (per one explainer, <https://www.slideshare.net/slideshow/motor-vehicles-amendment-act-2019/248520073>) `[Aggregator]`. No Chhattisgarh-specific fine schedule was found; confirm with transport.cg.gov.in before naming any state number.
- A tool for the team: compounding amounts are set by the state; Chhattisgarh's list was not found `[Unverified]`.

---

## 7. Recommended status rules and reminder schedule

Status is computed from `valid_to` in IST calendar days (decision: business days in IST):

| Status                           | Rule                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------- |
| **Due** (expired)                | `valid_to` is before today (IST). Show "Expired N days ago".                              |
| **Watch**                        | `valid_to` within the paper's first lead window (see 2; global fallback 30 days)          |
| **Good**                         | `valid_to` beyond the lead window                                                         |
| **Not added** (neutral, not red) | no date entered                                                                           |
| **Not needed** (neutral)         | e.g. PUC for a vehicle inside its exemption or EV, road tax for private lifetime vehicles |

- Do not show "Due" for a paper the user never added. A blank is "Add", not a warning.
- Reminder schedule default: three steps per paper (table in 2), each sent once, plus "expired today" on the day after `valid_to`, then one weekly nudge for 4 weeks, then stop. Quiet hours 21:00 to 08:00 IST.
- When a user adds a new date later than the old one, cancel pending steps and reschedule.
- Overall vehicle status is the worst paper status. Hindi copy for every state (hard rule 10).

---

## 8. Design implications for MechDost

1. **Manual entry and upload only for v1.** No Vahan, Sarathi, DigiLocker pull or scraping. Add a "Open in DigiLocker" and "Open mParivahan" button for the official copy.
2. **Permanent notice** on the Papers tab and on any uploaded copy: "Keep official copies in DigiLocker or mParivahan. Copies here are for reminders only." (EN + HI.)
3. **Store the printed expiry date**, never a computed one. Rules in the app (PUC table, 15-year RC, lead days) only suggest defaults and are admin-editable data with an effective-from date, so a rule change like Nov 2026 needs no deploy.
4. **Paper set depends on vehicle class**: 2W/private car: insurance, PUC, RC, and DL (owner-level). Commercial / 3W commercial: add road tax (periodic), fitness, permit. Private lifetime road tax shows as "Paid (lifetime)", no reminder.
5. **Insurance has two dates** (TP, optional OD); the legal reminder uses TP.
6. **Privacy by default**: last-4 numbers only, no Aadhaar, no DOB/address, private storage with signed URLs, EXIF stripped, separate consent for reminders vs marketing, delete on request. Treat the registration number as personal data.
7. **Reminder copy**: name at most one fine (insurance INR 2,000 and licence INR 5,000 are the best supported); do not state a PUC amount until verified; always link the source.
8. **Status**: Due / Watch / Good plus neutral "Add" and "Not needed"; computed in IST; vehicle status is the worst paper.
9. **Events** (spec 12): `paper_added`, `paper_updated`, `paper_reminder_sent`, `paper_marked_renewed`, `paper_upload_added`, with ids and enums only.
10. **Revenue hook, calmly**: an expired or Watch PUC or insurance can offer one next action ("Book a PUC check nearby"), consistent with the one-primary-action rule. Never block the tab behind it.
11. **Items to queue for the founder** (`docs/questions-for-user.md`): (a) verify the Nov 2026 PUC text and first-year exemption on egazette/MoRTH, (b) verify s.190(2) fine, (c) confirm Chhattisgarh road tax for 3W and EV, (d) whether to apply for DigiLocker Requester status (needs company, India server, audit; storing derived dates must be confirmed), (e) current status of MoRTH data sharing.

## Source index (quick)

Official/gov: <https://newsonair.gov.in/govt-revises-puc-certificate-validity-extends-renewal-intervals-for-bs-vi-vehicles-for-six-months/> · <https://www.pib.gov.in/PressReleasePage.aspx?PRID=1737647&reg=48&lang=2> · <https://morth.gov.in/print/2762> · <https://morth.gov.in/sites/default/files/circulars_document/Standard_Operating_Procedure.pdf> · <https://openforge.gov.in/openforge/digilocker.php> · <https://cf-media.api-setu.in/resources/DigiLocker-Terms-of-User-Requester-june-2025.pdf> · <https://www.digilocker.gov.in/assets/FAQ%20DL%20EL_onboarding.pdf> · <https://entity.digilocker.gov.in/assets/img/Requester%20-%20Entity%20Locker%20API%20Specification_28_11_24.pdf> · <https://morth.nic.in/sites/default/files/circulars_document/Data-Sharing-policy-20082025-merged.pdf> · <https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf> · <https://static.pib.gov.in/WriteReadData/userfiles/MVA.pdf> · <https://cgtransport.gov.in/Notification/CMVR_1989.pdf> · <https://cgtransport.gov.in/GadgetPDF_File/281_26062023.pdf> · <https://puc.parivahan.gov.in/puc/> · <https://odishatransport.gov.in/content/Pollution-Testing-Fee/1> · <https://api.sci.gov.in/supremecourt/2015/23437/23437_2015_Judgement_27-Mar-2018.pdf> · <https://transport.delhi.gov.in/hi/node/3093>.

Press/secondary: Autocar Pro, Business Standard, Manupatra, Deccan Herald, Inc42, IFF, SCC Online, YourStory, Verdictum (links above).
