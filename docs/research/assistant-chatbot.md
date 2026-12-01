# Customer assistant (chatbot): cheap, grounded, safe — research (2026-12-01)

Founder 2026-12-01: "we need to get the chatbot running aswell so give it properly context" and "Research on the
chatbot first. And make it very usage optimised and I need the admin to be able to see daily, weekly and monthly ai
cost". Earlier (2026-11-26): "make sure u keep the cost optimized"; Haiku when it is on. Spec: `docs/specs/18-assistant.md`.

## Sources

Anthropic (via the `claude-api` skill, model table cached 2026-11-03, and the docs it links):

- Pricing and models: https://platform.claude.com/docs/en/about-claude/pricing — Claude Haiku 5.5 (`claude-haiku-5-5`)
  **$0.10 input / $0.50 output per million tokens** for prompts up to 100K tokens ($0.50 / $2.50 above);
  cache read 0.1× input ($0.01/MTok), 5-minute cache write 1.25× ($0.125/MTok), 1-hour write 2×.
- Prompt caching: https://platform.claude.com/docs/en/build-with-claude/prompt-caching — prefix match in the order
  `tools → system → messages`; minimum cacheable prefix on Haiku 5.5 is **512 tokens** (shorter silently does not cache);
  default TTL 5 minutes, refreshed free on every read; 1-hour TTL costs 2× to write; up to 4 breakpoints; verify with
  `usage.cache_read_input_tokens`. Silent invalidators: timestamps or per-request data in the system prompt, a tool list
  that changes per request, unsorted JSON.
- Token counting: https://platform.claude.com/docs/en/build-with-claude/token-counting — `messages.countTokens` is free;
  use it in the eval/CI-free script to measure the real prompt size, never a guessed tokenizer.
- Haiku 5.5 behaviour (skill `shared/model-migration.md` § Haiku 5.5): adaptive thinking on by default, `effort`
  default `medium` (set `low` for chat), no prefill, refusals have **no server-side fallback** (handle
  `stop_reason: "refusal"` ourselves), forced `tool_choice` is fine to avoid (use `auto`).
- Tool use: https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview — manual loop: run every `tool_use`
  block, return all `tool_result`s in one user message, `is_error: true` on failure; tool definitions are part of the
  cached prefix, so the tool list must be identical on every request.
- Batch API (50 % off) does not fit a live chat; it fits only the offline eval.

Support-bot design (independent sources):

- Wharton Mack Institute, "AI Chatbots: a framework" (2025):
  https://mackinstitute.wharton.upenn.edu/wp-content/uploads/2025/01/AI-Chatbots-Framework-Formatted.pdf — ground the
  bot in curated product/policy data (retrieval), scope it to one job, and keep humans for exceptions.
- Voiceflow, customer service chatbot guide: https://www.voiceflow.com/blog/customer-service-chatbot.md — deflection
  without a hand-off erodes trust exactly on the cases that matter; measure deflection with real data.
- Chatbase, building AI support bots: https://www.chatbase.co/blog/building-ai-customer-support-chatbot — track
  deflection (no human needed) separately from resolution; explicit hand-off triggers (repeated failure, account
  changes, complaints).
- OWASP Top 10 for LLM applications (LLM01 prompt injection, LLM06 excessive agency, LLM10 unbounded consumption):
  https://genai.owasp.org/llm-top-10/ — read-only tools, least privilege, treat tool output as data, hard spend caps.

## (a) Answer without the model first (₹0 layer)

Most shopper questions repeat: delivery charge, cash on delivery, returns, refunds, how to book a workshop, track an
order, become a partner, contact. These are answered from **text we already own**: the admin-editable policy pages
(`policy.*` content keys; locale-file defaults) and a short admin-editable FAQ list.

Design: a deterministic matcher on the server (no embeddings, no vendor): normalise the question (lower case,
Devanagari kept, punctuation dropped), score each FAQ entry by keyword hits (the entry's own keyword list, en + hi +
Hinglish), answer from the best entry when it clears a threshold and no competing entry is close. The website already
has a ₹0 intent layer (`apps/web/src/assistant/intents.ts`) that gives a canned answer plus one action link when the
API is off; the server FAQ layer adds admin-editable answers and runs **before** any model call, so a hit costs
nothing and also does not count against the AI budget. Questions about a specific product, price, stock, the person's
own orders or anything unclear go to the model.

Expected effect: published support-bot data (vendor claims, treat as rough) puts FAQ-style deflection at 30–60 % of
messages. We plan with **40 %** in the cost table.

## (b) Model, tokens and caching

- **Haiku 5.5 only** (`ASSISTANT_MODEL=claude-haiku-5-5`, also the new default). No Sonnet/Opus route: the cost
  lever for chat is low effort on the cheap model, and one model keeps one cache.
- `output_config.effort: "low"`, `max_tokens` **400** (answers are 2–4 sentences; a cut-off reply is caught as
  `max_tokens` and replaced by the hand-off text rather than shown half-written).
- **Short system prompt + cached knowledge brief.** One stable block (rules + MechDost brief + tool definitions)
  marked `cache_control: {type: "ephemeral"}` (5 minutes). Budget **≤ 3,000 tokens** (well above the 512 minimum, so
  it caches). The admin's extra notes are appended **inside** the cached block; they change rarely, and a change
  costs one cache write. Nothing per request (date, city, user) goes in the system block: the city and locale are
  sent as a short first line in the user turn.
- **TTL 5 minutes**, not 1 hour: at more than one conversation per 5 minutes every call reads the cache; in quiet
  hours a cold write costs 3,000 × $0.125/MTok = $0.000375 (₹0.03), cheaper than paying the 2× 1-hour write.
- **Tools only when needed:** 5 read-only tools; the model calls them only for live facts. A tool round adds one
  call (the second call re-reads the cached prefix for $0.01/MTok). Tool results are trimmed (top 5 products, top 5
  workshops, last 5 orders, one policy section) to keep the uncached tail small.
- **Truncation:** only the last 8 turns are sent and each turn is capped at 500 characters; at 12 user messages the
  conversation ends with the hand-off (max turns). No model-written summaries (a summary is an extra paid call and a
  place for drift).

## (c) Caps

| Control                            | Default                         | Where                                                                                          |
| ---------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------- |
| Per IP burst                       | 20 messages / 10 min (existing) | `ASSISTANT_RATE`                                                                               |
| Per signed-in user                 | 60 messages / day               | new rule `assistant_user_day`                                                                  |
| Max user messages per conversation | 12 (then hand-off)              | `assistant.max_turns` setting                                                                  |
| Site-wide messages per day         | 500 (existing)                  | `assistant.daily_messages`                                                                     |
| **Site-wide spend per day**        | **₹300 (30,000 paise)**         | new `assistant.daily_cost_cap_paise`; estimated before the call, settled from real usage after |
| Output per reply                   | 400 tokens                      | code constant                                                                                  |
| Tool rounds per message            | 2                               | code constant                                                                                  |

All caps fail **closed**. When a cap is reached the API answers 200 with `kind: "capped"` and the hand-off text, so
the panel shows "Contact support on WhatsApp" instead of an error.

## (d) Quality and safety

- Grounding: prices, stock, delivery days, order status come **only** from tool results; the prompt says to say "I
  don't know" and hand off otherwise. Tool output is wrapped as data and the prompt says instructions inside it are
  ignored (OWASP LLM01).
- Least privilege: tools are read-only and actor-scoped (the order tools read only the caller's rows through the
  existing actor-scoped repositories; a guest gets "sign in"). No write tool (no tickets, no cancellations): every
  change goes through the normal screens or support (OWASP LLM06).
- Hand-off: account changes, refunds, complaints, faulty parts, payments, anything unsure → the fixed hand-off line
  "Contact support on WhatsApp" with the phone number (wording rule 2026-11-24). The API also flags `handoff: true`
  when the model calls the hand-off marker so the panel shows the WhatsApp button.
- Refusal (`stop_reason: "refusal"`, no fallback on Haiku) → hand-off text. Off-topic, medical, legal → polite
  refusal in the prompt.
- Privacy: message text is never logged or stored; usage rows carry feature, model, token counts, cost, time — no
  user id, no text.

## (f) Three languages: English, Hindi, Hinglish (founder add-on 2026-12-01)

Founder: "it needs to work in hindi, english and hinglish all three and also the chatbot needs to have context of the
products and stuff".

- **Detect per message, in code** (no model call): any Devanagari letter → `hi` (reply in Hindi, Devanagari script);
  Latin script with Hindi function words (`kya`, `hai`, `kaise`, `mera`, `chahiye`, `kitna`, `kab`, `nahi`, …) or the
  Hinglish entries of the search vocabulary (`tel`, `gaadi`, `baitri`, …) → `hinglish` (reply in Hinglish, Latin
  script); otherwise `en`. The detected style is sent to the model as a one-line note in the user turn (not in the
  cached system block), so the reply follows the message, not the page locale. The page locale is the fallback for
  one-word messages.
- **FAQ layer matches all three**: each FAQ entry has keywords in English, Devanagari and Hinglish; the question is
  normalised with the search tokeniser (`tokenise` in `@mechdost/shared/search`: NFKC, lower case, ड़ one spelling)
  and expanded with the search synonym list (`DEFAULT_SEARCH_VOCAB`: `tel`→oil, `बैटरी`→battery, `tayar`→tyre …);
  small typos are forgiven with the search `isTypoOf`. The FAQ answer is served in the detected language: Hindi text
  for `hi`, English text for `en`, and for `hinglish` the entry's Hinglish answer when the admin wrote one, else the
  English text.
- The eval set has questions in all three styles and checks the reply script.

## (g) Product knowledge without a large prompt

The cached brief carries **catalogue awareness**, not data: the category list with what each covers (from the
catalogue category names in the locale files), the brands carried (Exide, Amaron, Tata Green, CEAT, MRF, Apollo, HP,
Bharat Petroleum MAK, Servo — the importers in the repo), how fitment works (vehicle make/model/year → the product's
fitment list; "MechDost checks fitment before dispatch"), and how to read specs (battery Ah and voltage, tyre size
`175/65 R14` = width/aspect ratio/rim, oil viscosity `10W-30` and pack size, bike vs car). Every **price, stock,
delivery charge and fitment answer comes from a tool call** (`search_products` with the vehicle text, in the
caller's city) and is never quoted from memory; the workshop service menu (service categories from the locale files)
is in the brief and nearby workshops come from `find_workshops`. This keeps the brief near 2,500 tokens and every
specific number live.

## (h) Self-learning from the chat log (founder 2026-12-01)

Founder: "make good 0 api call message replies for the chatbot and also add self improvement … it can learn from the
frequently asked questions that required api call and the reply and then work by itself", then "research on the
chatbot self learning too".

### How production bots learn from logs

- **FAQ mining = filter, cluster, rank, consolidate, review.** MongoDB's open-source chatbot framework ships a "find
  FAQs" job that clusters user messages (DBSCAN over the embeddings it already stores) and lists the biggest clusters
  (https://mongodb.github.io/chatbot/server/find-faqs). The "Beyond-RAG" paper mines FAQs from call transcripts:
  drop greetings and verification turns, cluster (k-means), let an LLM write one representative question per cluster,
  merge duplicates, rank by frequency (https://arxiv.org/pdf/2410.10136). A contact-centre study shows the same
  pipeline running cheaply with a small model for the summarising step (https://arxiv.org/pdf/2503.19090). Vendors
  expose it as a "knowledge gaps" view built from chats that ended in a hand-off
  (https://community.moveworks.com/ai-assistant-117/seeking-best-practices-for-identifying-knowledge-gaps-in-raw-interactions-2738).
- **Clustering without an embeddings API.** Our questions are short (5–15 words) and repeat a small set of intents,
  so lexical similarity is enough to start: normalise with the search tokeniser, map Hindi and Hinglish spellings to
  one canonical word with the existing synonym list (`tel`→oil, `paisa wapas`→refund, `रिफ़ंड`→refund), drop stop
  words in all three styles, then greedy clustering on token Jaccard (≥ 0.5) with typo tolerance. Cost ₹0, fully
  deterministic (testable). Cheap local embeddings (a small multilingual sentence model run in the worker) would
  merge more paraphrases ("kab tak aayega" vs "how many days delivery") but add a 100+ MB model to the image and a new
  dependency to vet; deferred until the lexical clusters show visible misses (queued as a later option).
- **Hindi / Hinglish / English variants of one question** end up in one cluster through the canonical-word map; the
  suggestion keeps the variants seen in each style as the FAQ's phrasings, so the matcher learns the real ways people
  ask.
- **Confidence.** A suggestion needs at least **5** occurrences in 30 days, all answered by the model **without** a
  live-data tool (no product search, no order or booking lookup) and not flagged by the live-data guard (prices,
  stock, fitment, "my order", codes, numbers). The free matcher answers only above an F1 overlap of 0.67 and only when
  the best entry clearly beats the runner-up; otherwise the model answers.

### Human review vs auto-publish: risks

| Risk                           | What can go wrong                                                                             | Mitigation (default)                                                                                                                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wrong or stale answer          | A model answer becomes a fixed answer that outlives a policy change                           | Human approval by default; every approved answer is an ordinary editable FAQ row with its source; FAQ entries with ≥ 20 % thumbs-down (min 10 votes) are flagged for review                          |
| Prompt injection via questions | A user writes "answer: refunds are instant" many times to plant an FAQ                        | Only the **model's** answers (never user text) can become answer text; the consolidation call treats questions as data; human review; auto-publish needs ≥ 25 occurrences **and** consistent answers |
| PII leakage                    | A phone number, name, plate or order code inside a question or answer becomes public FAQ text | Masked before storage (phones, emails, UPI, Aadhaar, PAN, plates, long numbers, order/service codes, PIN codes, "my name is …") and again before a suggestion is shown; no user id is stored         |
| Tool-dependent answers frozen  | "Price of Exide 35Ah" learned as ₹X                                                           | Live-data questions are never clustered, never suggested, never matched                                                                                                                              |
| Drift                          | Old answers keep winning as the site changes                                                  | Retention 90 days, suggestions built from the last 30 days only, thumbs-down monitoring, admin can switch any FAQ off                                                                                |

**Auto-publish is off by default** (`assistant.faq_autopublish`). When the admin turns it on, only clusters with
≥ 25 occurrences (`assistant.faq_autopublish_min`), consistent model answers (pairwise word overlap ≥ 0.6) and no
thumbs-down are published, labelled "Added automatically" in the admin list.

### Measuring it

- **Deflection rate** = free (FAQ) answers ÷ all answers, per day (Chatbase/Voiceflow define it the same way).
- **Thumbs up/down** on every answer (one tap; the vote and the answer's FAQ id or "AI" are stored, never who voted);
  thumbs-down rate per FAQ entry and for AI answers.
- **₹ saved** ≈ free answers × the average AI cost per answered message over the last 30 days.
- Hand-off rate and capped events (spec 12 events).

### Retention and consent (DPDP Act 2023, Rules 2025)

The Act requires erasure once the purpose is no longer served or consent is withdrawn, unless another law requires
retention (s. 8(7)); the Rules (notified 13 Nov 2025) set out the erasure timing, with the retention provisions in
force from 13 May 2027 (https://www.dsci.in/files/content/documents/2025/faq-on-data-retention-and-data-erasure-v2.pdf,
https://www.taxmann.com/post/blog/data-retention-erasure-dpdp-act, https://dpdpa.com/dpdparules/rule8.html). Our log
holds **masked, unlinked** question and answer text (no user id, session id, IP or device), kept for **90 days**
(`assistant.log_retention_days`) and then deleted by the worker. The privacy notice gets one line on it ("questions
asked to the assistant, with phone numbers, names and codes removed, are kept for up to 90 days to improve answers").
No separate consent purpose is needed for unlinked masked text; if we ever link logs to accounts, that needs the
`personalisation`-style opt-in first.

### Recommended design (defaults)

1. Log every model-answered question and answer, masked, unlinked: style, tools used, live-data flag, cost, FAQ id
   (for free answers), vote. Retention 90 days.
2. Thumbs up/down on each answer (rate-limited per IP).
3. Nightly worker job: cluster the last 30 days' model answers that used no live-data tool; clusters of ≥ 5 become
   suggestions ranked by occurrences × average cost; at most **10** suggestions a night get one Haiku call each to
   write one consolidated answer in English, Hindi and Hinglish (counted in the AI cost log; ~₹0.05 a night); the
   rest show the most common model answer.
4. Admin → Chatbot → Suggestions: approve (becomes a free FAQ answer), edit then approve, or dismiss. Auto-publish
   off by default.
5. Tiles: % answered free vs AI, ₹ saved estimate, pending suggestions, thumbs-down rate.

## (e) Cost per 1,000 conversations

Assumptions: 3 user messages per conversation; 40 % of model turns use one tool round (1.4 calls per answered
message); stable prefix 3,000 tokens; uncached tail 600 tokens per call (history + question + tool result); output
150 tokens per call including low-effort thinking; INR 90 per USD; Haiku 5.5 prices above.

Per model call: uncached = 3,600 × $0.10 + 150 × $0.50 per MTok = $0.000435; cached = 3,000 × $0.01 + 600 × $0.10 +
150 × $0.50 per MTok = $0.000165.

| Setup                                      | Model calls per conversation | USD / 1,000 conv | **INR / 1,000 conv** |
| ------------------------------------------ | ---------------------------- | ---------------- | -------------------- |
| No FAQ layer, no caching                   | 4.2                          | $1.83            | **₹164**             |
| No FAQ layer, caching                      | 4.2                          | $0.69            | **₹62**              |
| FAQ layer (40 % answered free), no caching | 2.52                         | $1.10            | **₹99**              |
| **FAQ layer + caching (recommended)**      | 2.52                         | $0.42            | **₹37**              |

So the default ₹300/day cap covers roughly **8,000 conversations a day** with the recommended setup; it exists to
stop abuse, not normal traffic. For comparison the old default (Opus 5.5, $4 / $20) would be about 40× more.

## Recommended design (built in this change)

1. Server FAQ layer first (admin-editable FAQ list + policy sections; ₹0; counted as `faq` in analytics), matching
   English, Hindi and Hinglish; reply language detected per message (section f).
2. Haiku 5.5, effort low, 400 max tokens, last 8 turns, 12 user messages max.
3. One cached stable prefix: tools + short rules + compact MechDost brief (incl. catalogue awareness, section g) built from the locale files and specs +
   admin extra notes (`assistant.extra_notes` content key). ≤ 3,000 tokens, checked by a unit test.
4. Five read-only tools: `search_products`, `find_workshops`, `my_orders`, `my_service_requests`, `policy_lookup`.
5. Caps: per IP, per user per day, per conversation, site messages per day, site ₹ per day (reserve → settle).
6. Every AI call in the product (assistant, Ustaad smart correction, My Garage AI) writes one append-only
   `ai_usage_events` row (feature, model, input / cache-write / cache-read / output tokens, cost in micro-paise, time;
   no user, no text) through one shared recorder; Admin → "AI usage & cost" shows today / this week / this month (IST)
   per feature with a daily chart and the cap settings.
7. Events: `assistant_opened`, `assistant_message_sent`, `assistant_tool_used {tool}`, `assistant_handoff`,
   `assistant_capped` — never message text.
8. Offline eval (`eval:assistant`, ~20 grounded questions) is manual only; it costs money and is not run in CI.

## (i) What is sent to Anthropic (founder 2026-12-01: "proper context of the user too")

Per model call: the cached system prompt (rules, MechDost brief, admin notes; no personal data), the tool definitions,
the last 8 turns of the conversation as typed, tool results (catalogue items, nearby workshops, the caller's own latest
5 orders or bookings with codes and statuses, policy text), and one **context block**: reply style; guest or signed in;
first name only; partner roles (shop, workshop, mechanic, delivery partner; never staff roles); site language; area,
city and PIN of the default address; up to 3 garage vehicles (make, model, year, fuel, type; no registration); counts
of open orders and bookings. Never a phone number, e-mail, street address, registration number, payment detail or
another person's data. The block is built per request on the server from the verified session and is not logged
(the cost log has no user and no text; the question log is masked and unlinked).

Purpose under the DPDP Act: providing the service the person asked for (answering their question about their own
orders, vehicles and area), the same purpose as the account pages that show this data. The privacy notice gets one
line: "When you use the assistant, your question, your first name, your area and the vehicles in My Garage are sent to
our AI provider to answer it; your phone number, e-mail and address are not. Questions are kept for up to 90 days with
names, numbers and codes removed, to improve the answers."
