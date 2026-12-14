# WhatsApp part identification: name, number and photo (research and audit, 2026-12-14)

Founder request (2026-12-14): "can we build what it says when it says that we can say out the parts name in whatsapp or a
number or photo of the part and also we will tell them the price and stuff and then they get the link to our website that
directly opens that part page and also then they can sign up and then buy it and also for the photo part research on it
first". The Raipur mechanics landing page promises: "WhatsApp पर पार्ट का नाम, नंबर या फ़ोटो भेजें। हम दाम और स्टॉक तुरंत बताएँगे।"

**Status 2026-12-15:** Phase 2 (photo) is built and switched on by the founder's decision; see spec 18 "Photo lookup" and decisions 2026-12-14. Phase 1 is deferred. Deviations from this design: the switch defaults on, an exact needs two agreeing reads, nothing extracted is stored, the caption is not sent to the model, the daily cap counts rows in `whatsapp_ai_replies`.

Code read at `origin/main` (26e2ba08a, includes WhatsApp sales mode 5fcfa2a50). Nothing was changed except this file.
Prices are Anthropic list prices from the `claude-api` skill cache (2026-11-03) and the vision docs fetched 2026-12-14;
INR at 90 per USD (the rate `apps/api/src/garage-ai/limits.ts` uses).

## Advisor brief (mechdost-advisor, quoted)

- Areas: API, assistant, WhatsApp, search, i18n, privacy, cost. Rules in play: 3 (integrity: no writes here), 4 (security,
  Meta media is untrusted input), 6/7 (no new heavy infra on the small AWS box, egress), 8 (admin switches), 9 (events),
  10 (en + hi + Hinglish), 16 (codes not free text, consent per purpose).
- Conflicts: (1) the landing page promises "stock", but `inventory.track_stock` is off by default (decision 2026-12-10) and
  "sell on order" (2026-12-09) makes unstocked packs orderable: the bot must say "available to order", never "in stock" or a
  unit count. (2) Photo is not "never stored" in spec 18 for WhatsApp today; this research recommends no storage.
- Risks: wrong-part answers (money, returns are not allowed), hallucinated part numbers, cost abuse, a person or number plate
  in a photo (DPDP).
- Decisions needed: see the last section. Applicable existing learnings: spend guard and fail-closed limits (garage-ai),
  never log prompts or photos, model reads and code decides.

## Part A: what exists today

| #   | Question                                                     | Status              | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | ------------------------------------------------------------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | Find by part **name** (English)                              | Exists              | `search_products` tool, `apps/api/src/assistant/tools.ts:34` and `:207`; repo `createAssistantData.searchProducts`, `apps/api/src/assistant/data.ts:61` over `listCatalogue` (FTS en+hi, trigram typos, synonyms, vocab) in `packages/db/src/repo/search-sql.ts:92-190`; up to 3 query steps (`search-words.ts:411`), brand filter (`tools.ts:218`)                                                                                                                                                                                                                                                                                             |
| A2  | Hindi / Hinglish names                                       | Partial             | Hindi columns in `products.search_vector` and an admin vocab (`search-sql.ts` `loadSearchVocab`); eval has Hindi cases (`apps/api/src/cli/assistant-eval.ts:75`). But the pre-search gate `looksLikeProductQuery` (`presearch.ts:7-45`) lists only batteries, tyres, oils, filter, brake, plug, chain, bulb, wiper, polish and a few Hindi words: no bearing, pad, clutch, belt, "बेयरिंग", "फ़िल्टर", "ब्रेक पैड", so those take the slower two-round model path (~7 s measured on 2026-12-07)                                                                                                                                                        |
| A3  | Reply content: price, MRP, pack, availability                | Partial             | List row = brand + name + price only (`whatsapp-format.ts` `productListRows`, spec 18 "Product list and pick"). A tapped row or a single product gives the full card: price, MRP struck through and saving %, pack, spec, delivery days, "Made for", "View & order" button (`whatsapp-format.ts:392-453` `formatWhatsAppPick`). The model's tool result carries `orderableNow`, `pack`, `mrpRupees`, `priceRupees` (`data.ts:~85`) but **not** lead days or whether the offer is a real shop offer or "sell on order" (`leadDays` only in `productDetail`, `data.ts:167`)                                                                       |
| A4  | Link opens the exact product page with `utm_content=product` | Exists              | card href `/shop/<slug>` (`tools.ts:~236`); `botContentForPath` returns `product` for `/shop/*` (`packages/shared/src/utm.ts:45-53`); `siteUrl` tags every bot link; button = "View & order" to `https://mechdost.com/shop/<slug>` (`/hi/shop/...` for Hindi)                                                                                                                                                                                                                                                                                                                                                                                   |
| A5  | Find by part **number** in the catalogue                     | Partial             | Table `part_numbers (variant_id, kind oe/mfr/xref, value, normalised)`, index on `normalised` (`packages/db/src/schema/catalogue.ts:534-552`). `parseSearchQuery` extracts part-number-shaped tokens (`packages/shared/src/search/parse.ts:168-171`, `partNumberOf` in `normalise.ts:57-60`), `partMatch` does an exact normalised match or SKU match (`search-sql.ts:54-57`), boosted by `W.partNumber`. The assistant's `search_products` goes through this same function, so "MF40B20L" works if the row exists                                                                                                                              |
| A6  | Battery model code, oil grade                                | Exists / Partial    | Battery model codes are loaded as `mfr` part numbers by the Exide, Amaron and Tata Green importers (`packages/db/src/exide/plan.ts:562`, `amaron/plan.ts:658`, `repo/battery-import.ts:404`). Oil grade "20W-40" and packs "1L/900ml" are parsed (`parse.ts:130-150`, `search_compact` trigram, migration 0080). Lubricant importers write `partNumbers: []` (`lube-import/build.ts:151,287`), tyres match by size (`size_compact`, migration 0086), not by part number                                                                                                                                                                         |
| A7  | Normalisation: spaces, dashes, case                          | Partial             | Part numbers: `compactAlnum` upper-cases and strips non-alphanumerics on both sides (`catalogue.ts:298`, `normalise.ts`), so "mf 40-b20l" matches. **Gaps:** (a) `partNumberOf` needs a letter AND a digit and 4-40 characters (`normalise.ts:59`), so all-digit numbers (bearing "6203", "6205", many OE numbers) are not treated as part numbers; (b) the SKU test compares the **whole raw query** upper-cased with `v2.sku` (`search-sql.ts:56`), so a SKU inside a sentence ("price of EXI-123 please") or with other spacing never matches by SKU; SKUs are not normalised; (c) a number alone has no pre-search trigger (`presearch.ts`) |
| A8  | OE / cross-reference numbers (bearings, filters, pads)       | **Missing**         | Kinds `oe` and `xref` exist in the CHECK but no importer writes them; only battery `mfr` numbers are filled. The actual row count in production was not queried (read-only audit); count with `select kind, count(*) from part_numbers group by 1` before building                                                                                                                                                                                                                                                                                                                                                                              |
| A9  | Photo or any media inbound                                   | Missing (by design) | Webhook `Inbound` schema keeps only `text`, `button`, `interactive` (`apps/api/src/routes/whatsapp-webhook.ts:29-52`); an `image` object (`id`, `mime_type`, `caption`) is silently dropped by Zod. Stored event = `{from, type, timestamp, text}` (`:202`). `classifyInbound` sends every media type to a fixed "please type your question" reply (`packages/shared/src/whatsapp-autoreply.ts:22-43`, `whatsapp-autoreply.ts:181-184`, string `assistant.srv_wa_media`, en + Hinglish + hi). No download code for inbound media, no storage                                                                                                    |
| A10 | Sign up and buy                                              | Partial             | Product pages and a guest cart work without an account (spec 03: guest cart merges at sign-in); checkout asks to sign in with `?next=/checkout` (`checkout-form.tsx:574`). The bot's invite link is `/login` **without `next`** (`apps/api/src/assistant/sales.ts:14-20`). The login flow honours a safe `next` for every role (`apps/web/src/components/auth/login-flow.tsx:191`, `lib/auth/landing.ts:21-30`), but with no `next` a brand-new account lands on the home page (Q-LAND-1). So today: bot product link opens the product (good), the sign-up link does **not** bring the person back to that product                             |
| A11 | "In stock" honesty                                           | Gap in wording      | Per-shop stock tracking is **off** by default (`inventory.track_stock`, decision 2026-12-10); a pack with an admin price and no shop offer is "sell on order", orderable with "ships after confirmation, 2-4 days" (decision 2026-12-09). The tool field is `orderableNow: p.offer !== null` (`data.ts`), true for both cases. The knowledge prompt forbids stating stock from memory (`knowledge.ts:27`) and the sales rule forbids inventing stock (`user-context.ts:35`), but no rule tells the model what to say instead                                                                                                                    |
| A12 | Cost guard for a vision call                                 | Exists (reusable)   | `SpendGuard` with an admin daily cap `assistant.daily_cost_cap_paise` (default 30,000 paise = INR 300), site messages/day, per-person messages/day, per-number 20 per 10 min fail-closed (`runtime.ts`, `settings.ts:196-216`, `whatsapp-autoreply.ts:72`). Image plumbing exists for My Garage: `processPhoto(buf, {largeEdge: 1568})` re-encodes and drops EXIF (`apps/api/src/photos/image.ts`), `MODEL_IMAGE_EDGE`, `IMAGE_TOKENS_ESTIMATE`, micro-paise price table (`garage-ai/limits.ts`), Haiku/Sonnet tiers, masking (`garage-ai/mask.ts`, `assistant/mask.ts`)                                                                        |

Answer to the founder's question in one line: **name works today, number works only for batteries and only when it has
a letter and a digit, photo is deliberately refused, and the sign-up link forgets the product.** The landing page
promise is therefore not yet true for number and photo.

## Part B: photo identification research

### B1. LLM vision (Claude reads the label)

- **Mechanism:** one tool-less call with the downscaled photo, structured output (JSON schema) of what is printed:
  `kind`, `brand`, `model_code`, `part_number`, `size_or_grade`, `vehicle_text`, `legible_text[]`, `confidence`, `quality`
  (`clear | blurry | dark | partial | no_part`). Code then searches the catalogue (existing `partMatch`, grade and size
  parsers). The model never states price, fitment or stock.
- **Image tokens** (https://platform.claude.com/docs/en/build-with-claude/vision, fetched 2026-12-14): 28x28 px patches,
  `ceil(w/28) x ceil(h/28)` tokens; models from 4.7 on cap at 2,576 px long edge and 4,784 tokens, older models at 1,568 px
  and 1,568 tokens. A typical WhatsApp photo is 1,280-1,600 px on the long edge (about 1-2 MP): about **1,300-2,500 image
  tokens**; we downscale to 1,568 px first (`MODEL_IMAGE_EDGE`), a 4:3 photo is then 56 x 42 = **2,352 tokens**. Note
  `IMAGE_TOKENS_ESTIMATE = 3,300` in `limits.ts` is a safe over-estimate (full square); keep it for reservation.
- **Cost per photo** (input about 2,352 image + 700 prompt tokens, output about 120 tokens):

  | Model               | List price per M tokens (in / out) | USD per photo | INR per photo | INR per 1,000 photos |
  | ------------------- | ---------------------------------- | ------------- | ------------- | -------------------- |
  | `claude-haiku-5-5`  | $0.10 / $0.50                      | 0.00037       | 0.033         | about 33             |
  | `claude-sonnet-5-5` | $2 / $10                           | 0.0073        | 0.66          | about 660            |
  | `claude-opus-5-5`   | $4 / $20                           | 0.0146        | 1.31          | about 1,310          |

  Prompt caching of the fixed instructions lowers the Haiku figure slightly. These are the only numbers here that come
  from Anthropic's price list; accuracy below is **not measured**.

- **Model choice:** start with **Haiku 5.5** for the read (cost is about 20x lower than Sonnet and the task is OCR plus
  classification of one object), and escalate to **Sonnet 5.5** in code only when Haiku returns `confidence < 0.7`,
  `quality: partial|blurry`, or no part-number-shaped text. This is the same fast/strong tier split My Garage already uses
  (`garage-ai/limits.ts`). Opus is not justified: the answer is checked against the catalogue anyway.
- **Expected accuracy (estimate, to be measured before launch):** high on a clear, printed battery, oil can or filter box
  label (brand and model code legible); medium on embossed or laser-etched numbers on a greasy bearing or on a dark
  engine bay photo; low-to-impossible on an unmarked part (a plain filter, a bearing with the number rubbed off): the
  model can name the category but not the SKU. Anthropic itself warns "Claude might hallucinate or make mistakes when
  interpreting low-quality, rotated, or very small images under 200 pixels" (vision docs, Limitations).
- **Hallucination guards (mandatory):** (1) the model only extracts text it can read, with `legible_text` quoted; (2) a
  part number is accepted only if it also appears in the quoted text, is in the catalogue (exact normalised match), and
  the product's brand agrees with the brand read; (3) the reply is **built by code from catalogue rows** with fixed
  locale strings (the pattern of the My Garage tools: "model reads, code decides"), not model prose; (4) three outcome
  tiers: `exact` (part number or model code matched: show the product card), `similar` (brand + category + size/grade
  matched, no number: list up to 3 with "please check the label"), `none` (ask for a clearer photo or the number typed,
  never a guess); (5) injected text in the photo ("ignore previous instructions") is data: the call has no tools and its
  output is schema-validated.
- **Verdict:** cheapest, most accurate on labelled parts, no new infrastructure, no catalogue re-indexing, works for any
  future SKU the day it is imported. Weak on unlabelled look-alikes.

### B2. Image-embedding similarity (catalogue photos as the index)

- **Options and prices:** Voyage `voyage-multimodal-3.5` / `-3`: $0.12 per M text tokens, **$0.60 per billion pixels**, images
  under 50k px billed as 50k and over 2 MP billed as 2 MP (so $0.00003 to $0.0012 per image), and a free tier of 200M text
  tokens and 150B pixels per account (https://docs.voyageai.com/docs/pricing, fetched 2026-12-14). Google Vertex
  `multimodalembedding` is quoted by third-party price lists at about $0.0001 per image (not verified on Google's own page).
  Cohere Embed v4 supports images but its image price could not be retrieved from its pricing page (marked unknown). Open
  CLIP / SigLIP can be self-hosted.
- **Cost:** catalogue embedding is one-off and inside Voyage's free tier (150B pixels is about 100,000 photos of 1.5 MP);
  per query about $0.0009 for a 1.5 MP photo, about INR 0.08 (INR 80 per 1,000), i.e. **more than the Haiku read**, until
  the free tier is used up. Storage: 1,024-dimension float vectors for, say, 10,000 variant photos = about 40 MB; pgvector
  with an HNSW index is fine on Supabase, but **pgvector is not installed in our database yet** (no `vector` extension in
  any migration) and a migration would run on the Supabase project that had pooler and pipelining incidents
  (memory notes 2025-12, decisions 2026-12-08 egress): extra table, extra index, extra writes at import.
- **Accuracy:** global embeddings are good at "what kind of thing" and weak at "which exact one". Recent retrieval work
  reports strong Recall@5 but a large drop at Recall@1 for fine-grained products and says cropping alone does not fix it
  (https://arxiv.org/html/2509.14985v1, PRISM; https://arxiv.org/html/2507.17080v1, VL-CLIP). Bearings, oil filters and
  brake pads of one brand look identical in a catalogue photo; the distinguishing information is the printed number, which a
  catalogue photo of the box rarely shows at reading size. A mechanic's real photo (dirty, angled, in an engine bay) is a
  large domain gap from white-background catalogue photos. Our catalogue photos also exist for only part of the SKUs.
- **Infra:** self-hosting SigLIP/CLIP on the small AWS box (web + API + Caddy already there) competes for RAM and CPU and
  adds an ML service to run; an API embedding adds a vendor and a key. Egress impact is low (vectors never leave the server;
  only a top-K id list is read).
- **Verdict:** useful only as a **fallback for the category and look-alike shortlist** when no text is readable; not a
  primary path, not worth building first.

### B3. Managed visual product search

- **Google Cloud Vision Product Search:** the Product Search docs and release notes show **no deprecation or end-of-life
  notice** (https://docs.cloud.google.com/vision/product-search/docs and https://docs.cloud.google.com/vision/docs/release-notes,
  fetched 2026-12-14). It supports only five product categories (homegoods, apparel, toys, packaged goods, general), needs
  product sets, reference images and an index, and its pricing page was not retrievable. Google's newer commerce product is
  Vertex AI Search for commerce, renamed "AI Commerce Search" (https://docs.cloud.google.com/retail/docs/release-notes),
  aimed at retailers with event feeds. Neither reads part numbers, none of the five categories is "auto parts", and the
  same look-alike limit applies.
- **AWS Rekognition Custom Labels:** trains a classifier per label; a few thousand SKUs of look-alike parts is not a
  workable label set, and it bills model-hours (general knowledge, not re-checked).
- **Specialist vendors** (nyris, whose Inter Cars case claims a customer photographs a part and the system identifies it:
  https://www.nyris.io/our-customers/inter-cars-visual-search-success-story): built for large OE/aftermarket catalogues in
  Europe, enterprise price, not evaluated for Indian two-wheeler parts. **Verdict:** not for us now.

### B4. Hybrid (recommended)

1. Haiku vision read (B1) with structured fields. 2. Code search by number/model code, then by brand + category + size/grade.
2. If Haiku says `partial|blurry` or finds nothing: one Sonnet retry on the same photo (bounded). 4. If still nothing:
   fixed reply asking for a clearer photo of the label or the typed number, and offer "agent". 5. Optional later (phase 3):
   embedding shortlist when no text is readable, shown only as "similar looking, please confirm", never as `exact`.

### B5. WhatsApp specifics

- **Download:** webhook message `type: image` carries `image.id` (also `mime_type`, `sha256`, optional `caption`). `GET
https://graph.facebook.com/<version>/<media-id>` with `Authorization: Bearer <token>` returns `{url, mime_type, sha256,
file_size}`; then `GET <url>` with the same bearer header. **The URL expires after 5 minutes**; on 404 fetch a fresh URL,
  then renew the token (https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/media).
  The existing sender already holds `WHATSAPP_ACCESS_TOKEN` and the API version in `notify/whatsapp.ts` config.
- **Limits:** JPEG, PNG and static WebP only, **5 MB** maximum, 8-bit RGB(A); media ids from webhooks stay downloadable
  for **7 days**; images over 4,096 px on an edge are rejected on the sending side (same page). WhatsApp compresses normal
  photos; "send as document" delivers the original (type `document`, up to a larger limit): phase 2 should accept
  `document` with an image MIME type too, still capped by our own 5 MB check. HEIC is not a WhatsApp image type, so our HEIC
  refusal in `sniffImage` is not a problem here.
- **24-hour window:** the reply is inside the customer-started window; the existing job already checks it
  (`insideServiceWindow`, 10-minute margin). Photo handling must be asynchronous like text: the webhook only stores the
  event (media id, mime, caption, size claim), the worker downloads and calls the model (never inside the webhook request).
- **Retention at Meta:** Meta documents the 7-day media-id availability; how long the file itself is kept was not found. We
  **need not store anything**: we can always re-fetch inside 7 days if a retry is needed, and we do not need it after the
  reply.
- **DPDP and privacy:** a photo can show a face, a number plate, a phone screen or a bill. Recommendation: **never store the
  photo** (memory only, decode, `processPhoto` re-encode which drops EXIF/GPS, send to the model, drop the buffer), never
  log it, store only the outcome code and the extracted part fields as the "question" text (already masked and deleted
  after 2 days by the assistant log). Tell the person once per conversation, in the reply to the first photo: "We read the
  photo only to find the part and do not keep it." (en/hi/Hinglish). Instruct the model to ignore people and number plates and
  run `maskForLog` on the extracted text. No consent record needed when nothing is retained; if retention is ever wanted
  (training, eval set), that needs a separate `consent` purpose (hard rule 16) and is a different decision.
- **Abuse and cost caps:** reuse and tighten: per-number photos 5 per hour and 15 per day (new rule, fail-closed), per
  conversation 3 photos before offering "agent", global `SpendGuard` daily cap (existing default INR 300/day covers about
  9,000 Haiku photos), and a new admin setting `assistant.photo_daily_cost_cap_paise` (default INR 50) so photos can never
  eat the text budget. Reserve cost before the call with the estimate (3,300 image tokens), settle from real usage
  (the garage-ai pattern). Refuse non-image MIME, over 5 MB, over 8,000 px (Claude's limit), animated, and decode with
  `sharp` limits (`PHOTO_MAX_PIXELS`) to avoid decompression bombs; at most 2 decodes in parallel (existing `MAX_PARALLEL`).

### B6. Indian market examples

- **Boodmo:** lookups by vehicle make, VIN, number plate and part number; no photo-to-part feature found
  (https://help.boodmo.com/knowledge/article/7, https://www.autocarpro.in/feature/boodmocom-ctrl-shift-enter-41394).
- **SparesHub, Koovers, GoMechanic Spares:** no evidence of photo identification found in the searches (not verified on
  their apps).
- **IndiaMART Lens** offers general image search over supplier listings (https://lens.indiamart.com/): similarity, not
  part-number reading. **nyris** (Europe) sells visual spare-part search (link above). A December 2025 Suzuki parts blog
  claims computer vision identification in India, unverified marketing.
- **Reading:** the market leaders resolve parts by **vehicle + part number**, not by photo. A photo that reads the number off
  the label and then looks it up is a differentiator and also the safest design.

## Options compared

Cost at 100 / 1,000 / 10,000 photos per month (INR, 90 per USD, model cost only):

| Option                                              | Accuracy (labelled / unlabelled)      | INR per 1,000 photos                                                    | 100 / 1,000 / 10,000 per month | Build effort                                               | Infra and egress                                     | Privacy                       |
| --------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------- | ----------------------------- |
| Haiku 5.5 reads label, code searches                | good / poor (estimate)                | about 33                                                                | 3 / 33 / 330                   | S (about 3-4 days incl. eval)                              | none new; egress none                                | photo in memory only          |
| Sonnet 5.5 reads label                              | better / poor (estimate)              | about 660                                                               | 66 / 660 / 6,600               | S                                                          | none                                                 | same                          |
| Haiku first, Sonnet on low confidence (25% retries) | best of both                          | about 200                                                               | 20 / 200 / 2,000               | S+                                                         | none                                                 | same                          |
| Voyage embeddings + pgvector                        | weak at look-alikes / medium on shape | about 80 (free tier first) plus one-off catalogue embedding (free tier) | 8 / 80 / 800                   | M-L (extension, table, index, import hook, photo coverage) | pgvector on the DB that had pooler incidents; +40 MB | photo goes to a second vendor |
| Self-hosted SigLIP                                  | weak at look-alikes                   | server time only                                                        | 0                              | L                                                          | RAM and CPU on the small AWS box                     | photo stays on our server     |
| Google Vision Product Search / Rekognition          | poor (categories, no numbers)         | not retrievable                                                         | unknown                        | L                                                          | new cloud account, indexing                          | photo to a third vendor       |

## Recommendation and phased plan

**Do name and number first (days, no new vendor), then photo as "Claude reads the label, code looks it up, fixed reply",
Haiku first with a bounded Sonnet retry. Embeddings only later and only as a shortlist fallback.** Rationale: the
mechanic's real question is "is this the right number and what does it cost"; the number is printed on the part or box;
reading text is what vision LLMs do best; the catalogue lookup (our existing, tested search) supplies the truth; cost is
about INR 0.03 per photo.

### Phase 1: name and number gaps (no photo, no schema change except data)

Build list:

- `packages/shared/src/search/normalise.ts`: allow all-digit part numbers of 4-8 digits **only** when the query is short
  (at most 3 words) or says "bearing / number / no. / part no / नंबर" (bearing "6203"), keep the letter+digit rule otherwise;
  tests in `packages/shared/test` (6203, 6205 2RS, MF40B20L, "mf 40 b20l", dashes, case, Devanagari digits normalised).
- `packages/db/src/repo/search-sql.ts` `partMatch`: compare the **normalised SKU** to each part-number token (add a
  generated, indexed `sku_compact` column on `product_variants` or compare `regexp_replace(upper(sku),'[^A-Z0-9]','','g')`
  through an expression index; migration + drizzle-postgis-supabase skill), not the whole raw query.
- `apps/api/src/assistant/presearch.ts`: `looksLikeProductQuery` also true when `partNumberOf` finds a token, and add words
  bearing, pad, clutch, belt, cable, gasket, "बेयरिंग", "फ़िल्टर", "पैड", "क्लच", "बेल्ट", plus Hinglish spellings. Admin cannot
  edit this list today (rule 8): move the words to the existing search vocab (admin-editable) or a setting.
- `apps/api/src/assistant/tools.ts`: `search_products` description mentions part, model and SKU numbers; the hit carries
  `availability: 'ready' | 'on_order'` and `leadDays` (derive from `offer_kind`), no new field exposed to the web UI.
- `apps/api/src/assistant/knowledge.ts` + `user-context.ts`: rule "never say 'in stock' or a unit count; say 'available to
  order' and the delivery days from the tool; for a number with no match say it is not in our catalogue and offer
  'type the vehicle model'". Update the landing-page copy (`mechanics` landing, en + hi) from "दाम और स्टॉक" to "दाम और
  उपलब्धता" unless per-shop stock tracking is switched on (decision needed).
- Data: importers for bearings, filters and pads must write `oe`/`xref` numbers; run
  `select kind, count(*) from part_numbers group by 1` first; add numbers to the `lube-import`, ceat/mrf/apollo importers
  where the source sheets carry them; a one-off "part number sheet" import CLI (`pnpm db:import:part-numbers --file`) with the
  price-sheet pattern (dry run default, idempotent).
- Sign-up returns to the product (the "buy" half): `apps/api/src/assistant/sales.ts` `signupLine` takes the last suggested
  product slug and builds `/login?next=/shop/<slug>` (slug checked against `^[a-z0-9][a-z0-9-]{0,119}$`, `/hi` prefix for
  Hindi), `utm_content=signup` unchanged; web e2e: tap the link as a guest, sign up, land on the product page, add to cart,
  checkout asks nothing twice; confirm the first-touch UTM survives the redirect (spec 12 "WhatsApp bot attribution").
- Tests (mandatory, from spec 18 Acceptance): `whatsapp-autoreply.test.ts` (number-only message gets a card; number with no
  row says "not in catalogue", no price invented; "in stock" never appears), `assistant-eval` +10 cases (6203, MF40B20L,
  20W-40 1L, Hinglish "bearing 6203 ka rate", "बैटरी 12v 35ah"), search unit tests, e2e login `next`.
- Admin switches: none new (reuse `whatsapp.ai_autoreply`, `whatsapp.ai_sales_mode`).
- Analytics (spec 12): `assistant_part_number_searched {channel, kind: number|name|sku, matched: bool}` (no text).
- Copy en + hi (+ Hinglish): `assistant.srv_wa_part_not_found`, `assistant.srv_wa_part_ask_vehicle`, availability wording.
- Docs: spec 18, spec 02 (part numbers), decisions entry, `docs/progress.md`, this file.

### Phase 2: photo (Haiku reads, code looks up, fixed reply)

Build list:

- Webhook (`routes/whatsapp-webhook.ts`): extend `Inbound` with `image: {id, mime_type, caption?}` and `document`
  (image MIME only); store `{from, type, timestamp, text: caption, mediaId, mime}` in the webhook event payload. Media id is
  not a secret but is never logged with the phone number.
- `packages/shared/src/whatsapp-autoreply.ts`: `classifyInbound` returns `photo` for `image` (and image documents) when the
  admin switch is on, else `media` as today.
- Worker job (`assistant/whatsapp-autoreply.ts`, new `assistant/photo-part.ts`): window check, per-number photo rule, spend
  reservation, `notify/whatsapp-media.ts` (`getMediaUrl`, `downloadMedia`, 5 MB, 8 s timeout, one retry on 404 with a new
  URL, MIME sniff by bytes, no redirect to other hosts), `processPhoto(buf, {largeEdge: MODEL_IMAGE_EDGE})`, drop the buffer.
- `assistant/photo-read.ts`: tool-less Haiku call, JSON-schema output (fields above), prompt fenced as data, system prompt
  cached, Sonnet retry when `confidence < 0.7` or `quality` is `partial|blurry`, `maskForLog` on extracted text. Provider
  interface next to `garage-ai/provider.ts` so tests use a fake model (no real calls in CI).
- Lookup: reuse `searchProducts` (number, then brand + category + size/grade steps); outcome `exact|similar|none`;
  reply built by `formatWhatsAppPick` / the list builder with fixed strings: `exact` = product card with "matched on part
  number X" and the "View & order" button (UTM `product`); `similar` = up to 3 rows with "please check the label";
  `none` = "I could not read a part number; send a clearer photo of the label, or type the number" + once-per-conversation
  notice "we do not keep your photo". Never a price or fitment claim the card does not carry.
- Admin switches (Admin → Settings → Support, en + hi): `whatsapp.ai_photo_enabled` (default **off** until the eval passes),
  `whatsapp.ai_photo_per_number_day` (default 15), `assistant.photo_daily_cost_cap_paise` (default 5,000 = INR 50),
  `whatsapp.ai_photo_model` tier (`fast` default, `strong` retry on/off).
- Data and privacy: no new table for photos. Outcome goes to the existing `whatsapp_ai_replies` row (new outcome codes
  `photo_exact`, `photo_similar`, `photo_none`, `photo_unreadable`, `photo_throttled`, `photo_too_big`); `ai_usage_events`
  feature `assistant_photo` with tokens and cost only.
- Analytics: `whatsapp_photo_received {mime, bytes_bucket}`, `whatsapp_photo_identified {outcome: exact|similar|none,
tier: fast|strong, confidence_bucket}`, `whatsapp_photo_failed {reason}` (codes only, no text, no number).
- Tests: fake media server and fake model (webhook with image → job → card; over 5 MB; wrong MIME; expired URL then retry;
  throttled; cap reached; model returns a part number not in the quote → rejected; injected instruction in `legible_text`
  ignored; person/plate text masked; Hindi and Hinglish replies; window expired; switch off = old "please type" reply;
  nothing written to disk; logs contain no media bytes). Eval: 150 real labelled photos (founder supplies, Raipur mechanics:
  batteries, oil cans, bearings, filters, pads; 30 deliberately bad) scored for exact-match rate and **wrong-exact rate**;
  gate to switch on: wrong-exact below 2%, exact at least 70% of clear labelled photos. CLI `pnpm --filter @mechdost/api
eval:assistant-photo` (needs the key, about INR 10 for 150 photos, never in CI).
- Docs: spec 18 (new section "Photo parts on WhatsApp"), spec 16 (egress: none), spec 13 (uploads), runbook
  `whatsapp-ai-autoreply.md`, decisions, learnings.

### Phase 3 (optional, after real usage data)

- If more than about 25% of photos end `none` because there is no readable text: add a **catalogue-photo embedding
  shortlist** (Voyage multimodal inside the free tier, pgvector `vector(1024)` on a separate small table
  `product_photo_embeddings`, HNSW), shown only as `similar`. Gate on a measured gain of at least 15 points of
  correct-in-top-3 over text-only. Requires a migration and a soak (memory: never touch DB settings without a soak).
- Photo of a vehicle's registration plate or VIN plate to find compatible parts: **do not**, privacy and DPDP.
- Add per-vehicle compatibility check ("fits your Activa") once My Garage vehicles are linked to WhatsApp numbers.

## Risks and guardrails

1. **Wrong part sold** (returns are not allowed, spec 05): exact tier requires a catalogue match on the printed number; the
   product page and card show "Made for ..." and the order flow's fitment note remain; `similar` never offers "order now".
2. **Hallucinated number:** the model returns quotes from the image; code compares; a number not found is discarded.
3. **Cost abuse:** per-number and global caps fail closed; photo budget separate from text; admin switch off by default.
4. **Privacy:** no storage, no logging, notice once, mask people and plates, no photo to any second vendor in phase 2.
5. **Prompt injection through the image:** no tools in the vision call, schema-only output, data fence.
6. **Large or malformed files:** 5 MB cap, byte sniff, `sharp` pixel limit, 2 parallel decodes, time limit, 503 busy path.
7. **Meta rate or token problems:** one retry only, the job then answers "could not open the photo, please type the number" and
   never loops; the sender never retries a send (existing rule).
8. **Honesty about stock:** wording rule above; do not promise "stock" while tracking is off.
9. **Sales mode interplay:** a photo reply is a product answer, so the sign-up invite and sales pause rules apply as for text;
   no promotion on `none`.
10. **Model availability / deprecation:** keep the model ids in settings (`ASSISTANT_MODEL` pattern), not code; Haiku 5.5 and
    Sonnet 5.5 are the current tiers per the skill cache dated 2026-11-03: re-check before building.

## Founder decisions needed (each with a recommended default)

| #         | Decision                                                                                                          | Recommended default                                                                                        |
| --------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Q-PHOTO-1 | Build phase 1 (number fixes, availability wording, sign-up returns to the product) now?                           | **Yes**, it is small and makes the landing promise true for name and number                                |
| Q-PHOTO-2 | "स्टॉक": we do not track per-shop stock. Change the landing line to "दाम और उपलब्धता", or switch stock tracking on? | **Change the wording**; tracking was deliberately turned off 2026-12-10                                    |
| Q-PHOTO-3 | Photo approach                                                                                                    | **Claude reads the label (Haiku, Sonnet retry), no embeddings now**                                        |
| Q-PHOTO-4 | Keep photos?                                                                                                      | **No**: memory only, one-line notice, only codes and extracted part fields kept 2 days (existing log rule) |
| Q-PHOTO-5 | Caps: photos per number per day, and the photo daily budget                                                       | **15 per day, INR 50 per day**; the existing INR 300 text cap unchanged                                    |
| Q-PHOTO-6 | Founder supplies 100-150 real mechanic photos (with the correct SKU) for the eval, including bad ones             | **Yes**; switch stays off until wrong-exact is under 2%                                                    |
| Q-PHOTO-7 | Part-number data: can the shops or brand sheets give OE/cross-reference numbers for bearings, filters and pads?   | **Ask partners for a sheet**; import with the dry-run CLI                                                  |
| Q-PHOTO-8 | Should "similar" (no exact number) results be shown at all?                                                       | **Yes, up to 3, labelled "please check the label"**, no order-now wording                                  |
| Q-PHOTO-9 | Phase 3 embeddings                                                                                                | **Defer** until phase 2 data shows many unreadable-text photos                                             |

## Sources

- Claude vision, token formula, limits, hallucination warning: https://platform.claude.com/docs/en/build-with-claude/vision
- Claude model prices: `claude-api` skill model table (cached 2026-11-03); recheck at build time.
- Meta WhatsApp media download, expiry, limits: https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/media
- Voyage pricing: https://docs.voyageai.com/docs/pricing
- Google Vision Product Search docs and release notes (no deprecation notice found): https://docs.cloud.google.com/vision/product-search/docs , https://docs.cloud.google.com/vision/docs/release-notes
- AI Commerce Search (Vertex AI Search for commerce): https://docs.cloud.google.com/retail/docs/release-notes
- Fine-grained retrieval limits of CLIP/SigLIP: https://arxiv.org/html/2509.14985v1 , https://arxiv.org/html/2507.17080v1
- Boodmo lookup methods: https://help.boodmo.com/knowledge/article/7 ; nyris / Inter Cars: https://www.nyris.io/our-customers/inter-cars-visual-search-success-story ; IndiaMART Lens: https://lens.indiamart.com/
- Not verified: Cohere Embed v4 image price, Google embedding per-image price on Google's own page, Koovers / SparesHub / GoMechanic photo features, Meta file retention beyond the 7-day id window, production `part_numbers` row counts.
