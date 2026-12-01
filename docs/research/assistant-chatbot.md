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
