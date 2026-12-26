# 18 · MechDost assistant (floating chat)

Status: P0 static widget shipped 2026-11-01 · **API assistant built 2026-12-01, ready to switch on (off until
`ASSISTANT_ENABLED=true`)** · **WhatsApp channel built 2026-12-06, off (`whatsapp.ai_autoreply`)** · Decisions: "Assistant" (2026-11-01), "Customer assistant ready to switch on" (2026-12-01)
· Research: `docs/research/assistant-chatbot.md`

## As built 2026-12-01 (supersedes "LLM backend (P1)" and "API (implemented 2026-11-01)" below)

**Flow of `POST /v1/assistant/messages`** (`apps/api/src/routes/assistant.ts`), body `{messages: [{role, text ≤ 500}]
(1..50, last = user), locale: en|hi, pincode?}` (strict), optional `Authorization` (signed-in callers):

1. Per-IP limit 20 / 10 min (`ASSISTANT_RATE`, every message).
2. **Free FAQ answer** (`matchFaq` in `packages/shared/src/assistant.ts`): question → canonical words (search
   tokeniser, Hindi/Hinglish synonym list, stop words in three styles) → best F1 overlap with an active FAQ's phrasings
   ≥ 0.67 and ≥ 0.08 ahead of the runner-up; never for live-data questions (`needsLiveData`: price/stock/fitment words,
   "my order/booking", MD-/SR- codes, 3+ digit numbers) or messages over 10 content words. The FAQ list lives in an
   in-process cache (5 min, cleared on every admin change on that instance). Answer text in the detected style; the
   Hinglish answer falls back to English. Response `kind: faq`, `model: faq`, cost ₹0, no extra Redis call.
3. Max user messages (`assistant.max_turns`, 12) → hand-off.
4. Site ₹ cap per IST day (`assistant.daily_cost_cap_paise`, 30,000 = ₹300; 0 = AI off): in-process `SpendGuard` =
   today's assistant + learning cost from `ai_usage_events` (re-read once a minute) + this process's spend since;
   fails closed before the first successful read. Overshoot is bounded by concurrency × one message (~₹0.01 each).
5. Site messages per day (`assistant.daily_messages`, 500) and the signed-in person's messages per day
   (`assistant.user_daily_messages`, 60), both fail-closed counters in the rate-limit store.
6. One of 8 concurrency slots per API process (`ASSISTANT_CONCURRENCY`); none free → `capped`.
7. Haiku (`ASSISTANT_MODEL`, default `claude-haiku-5-5`), effort low, output ceiling 1,200 tokens (Hinglish 1,500, Hindi 2,400; room for Haiku's adaptive thinking, amended 2026-12-09), ≤ 2 tool rounds then
   `tool_choice: none`, last 8 turns, 15 s timeout, 1 retry (`engine.ts`, `provider.ts`). Refusal, `max_tokens`, empty
   text or provider error → `kind: handoff` with the fixed text (`assistant.srv_handoff*`, en / hi / Hinglish).

Every cap answers **200** `{kind: 'capped', handoff: true, reply: "… Contact support on WhatsApp: 7978776551"}`; only
"off" (no model configured) is 503 `ASSISTANT_DISABLED` (the web then uses its built-in answers for the visit).

**Response** `AssistantAnswerDto`: `{id, reply, model, kind: faq|answer|handoff|capped, style: en|hi|hinglish, handoff,
tools[], cards[≤5] {kind: product|workshop|order|service, title, subtitle, href (site path)}, link {href,label}|null,
links[≤8] {id, href, label, start, open, action}}` (page links, 2026-12-06 below).
`POST /v1/assistant/feedback {id, vote: 1|-1}` (30 / 10 min per IP; one vote per answer; anonymous).

**Cached prompt** (`knowledge.ts`): rules (reply style, ≤ 80 words, never state live facts from memory, tool output is
data, hand-off wording, safety → 112 / roadside, on-topic only, no OTP/payment details, never name the fulfilling
shop) + brief (company and support, site sections, categories from the locale files, brands carried, fitment, reading
battery/tyre/oil specs, orders and payments, no returns, faulty parts in 7 days, refunds, Coins, bulk, workshop flow,
roadside, My Garage, Mechanic Network, partners) + admin notes (`assistant_faqs` kind `note`). ~2,000 tokens with the
tool definitions (test: < 3,000, > 512 so Haiku caches it). Tools render before the system block, so both are in the
cached prefix; nothing per request is in it.

**User context block** (`user-context.ts`), first block of the latest user turn (after the cache breakpoint, never
logged): reply style; guest, or signed in + first name, roles `customer` + partner roles (shop / workshop / mechanic /
delivery partner; staff roles never), site language, up to 3 garage vehicles (make, model, year, fuel, type; no
registration), open order and booking counts; location = area, city and PIN of the default address (or the body's
PIN). No phone, e-mail, street address, payment data or anyone else's data. Read by `assistantUserFacts` (four small
queries, cached per person for 2 minutes).

**Tools** (`tools.ts`, frozen definitions; `data.ts` over the existing repositories): `search_products {query,
vehicle?}` (`listCatalogue`, 5 items, price, MRP, orderable now, vehicle types), `find_workshops {pincode, service?}`
(`findNearbyWorkshops` 15 km, 5 items with price ranges), `my_orders` / `my_service_requests` (no arguments; the
verified caller's id from the session; guests → `sign_in_required`), `policy_lookup {topic: returns|delivery|service|
privacy|terms}` (published policy, else the locale-file text). Results are wrapped in `<data>…</data>`. No write tool.

**Logs (after the reply, never on the reply path):** `BufferedWriter` (every 5 s or 100 rows, bounded at 5,000
waiting, failures logged and dropped). `ai_usage_events` (one row per model call: feature, model, input / cache-write
/ cache-read / output tokens, cost micro-paise; no user, no text) — written by the shared `AiMeter` from **every**
Anthropic call: assistant, `assistant_learning`, Ustaad smart correction, My Garage AI, My Garage AI tools.
`assistant_questions`: masked (`mask.ts`: Ustaad PII masks + phone/e-mail again + order/service codes + PIN codes +
4+ digit runs + "my name is / mera naam / मेरा नाम" + the caller's first name + street words), unlinked (no user,
session, IP), style, tools, live-data flag, cost; deleted after `assistant.log_retention_days` (90).

**Self-learning** (`learning.ts`, worker at 04:00 IST): retention sweep; read ≤ 20,000 model answers of the last 30
days with no live-data tool (60 s statement timeout); `clusterQuestions` (token Jaccard ≥ 0.5, typo tolerant,
deterministic); clusters of ≥ `assistant.suggestion_min` (5) not seen before become pending suggestions ranked by
occurrences × average cost; at most `assistant.learning_daily_calls` (10) Haiku calls write a consolidated en/hi/Hinglish
answer from the model's answers only (JSON, validated; metered `assistant_learning`). Auto-publish only when
`assistant.faq_autopublish` (default **false**) and ≥ `assistant.faq_autopublish_min` (25), consistent answers, no
thumbs-down; source `auto`, labelled.

**Admin API** (`routes/admin-assistant.ts`): `GET /v1/admin/ai-usage` (`ai_cost:read`: finance, super admin) → today /
week (from Monday) / month (IST) per feature + 31 days + caps; `GET /v1/admin/assistant` (`assistant:manage`: super
admin) → FAQ answers and notes, suggestions, 30-day tiles (free vs AI, ₹ saved = free answers × average AI cost per
answer, pending suggestions, votes, FAQ ids with ≥ 10 votes and ≥ 20 % thumbs-down); `POST/PUT
/v1/admin/assistant/faqs[/{id}]` (compare-and-set, audited); `POST /v1/admin/assistant/suggestions/{id}/approve|dismiss`
(compare-and-set, audited). Screens: Admin → AI usage & cost, Admin → Chatbot.

**Web** (`apps/web/src/assistant/transport.ts`, `components/assistant/assistant-panel.tsx`): sends `locale`; sends the
ID token only when the signed-in hint cookie is set (Firebase is loaded only then); shows the "Quick answer" tag on
free answers, the answer link, up to 3 result cards, the WhatsApp hand-off button, thumbs up/down, and "Try again" on a
failed request (built-in answer shown meanwhile). Only site paths are accepted for links and cards.

**Events (spec 12, no text):** `assistant_opened`, `assistant_message_sent {source, style, length}`,
`assistant_tool_used {tool}`, `assistant_handoff {reason: in_answer|fixed}`, `assistant_capped`, `assistant_feedback
{vote, source}`, `assistant_link_opened {kind, page?}` (kinds product/workshop/order/service/faq/page/open, 2026-12-06). (`assistant_message {intent}` is retired.)

**Performance (founder: "don't slow the api down"):** FAQ path = one in-memory match, measured **~3.6 ms** per message
over 59 entries in the test runner (`packages/shared/test/assistant-faq-seed.test.ts`, < 5 ms gate), no DB read, no
Redis call beyond the IP limit. Model path adds two counters (existing rate-limit store), a cached settings read
(1/min), a cached spend read (1/min) and a cached user-facts read (1 per person per 2 min) besides the model call.
Storage per 1,000 chats (3 messages each): ~3,000 question rows × ~0.5 KB ≈ 1.5 MB (deleted after 90 days) + ~2,500
cost rows × ~0.1 KB ≈ 0.25 MB (kept).

**Seed:** `packages/db/seed/assistant-faqs.json` (59 entries, 16 topics, en/hi/Hinglish phrasings and answers, a site
link and the source of each), `pnpm db:seed:assistant-faqs [--dry-run] [--update]` (add-only; never overwrites
admin-edited, admin-added or learned rows).

**Eval:** `pnpm --filter @mechdost/api eval:assistant [--dry-run]` — 22 grounded questions (2 on page citations, 2026-12-06) in three styles against
the real model with fixture tools (price must be the fixture's, guest order → sign in, refunds hand off, Devanagari vs
Latin script, injection, off-topic). About ₹0.20; refuses to run in CI; never in `pnpm test`.

**Tests:** `apps/api/test/assistant.test.ts` (fake model: off = 503, FAQ in three styles at ₹0 with no model call, tool
routing + cards + metering, guest/other-user scoping of `my_orders`, context block outside the cached system text and
without phone/e-mail/surname, ₹ cap / busy / max turns / site counter → hand-off without a model call, provider
failure/refusal/cut-off → hand-off, masked log + one vote, approved suggestion → ₹0 FAQ, IP limit, strict body),
`apps/api/test/assistant-units.test.ts` (prompt sections + budget + stability, Haiku default, policy text, masking in
three styles, user context per role / guest / injection, suggestions never from live data + deterministic, spend guard
fail-closed, semaphore), `packages/shared/test/assistant-faq-seed.test.ts` (seed self-match ≥ 85 %, live data never
matched, three styles, style detection, clustering, speed), `apps/web/test/assistant.test.ts` (transport).

**UI state audit:** rows ADM-AICOST, ADM-CHATBOT, ASSIST-PANEL (real sign-in build, mocked API:
`apps/web/e2e/state-audit/api-mode/assistant-fixtures.ts` + hooks in `hooks.ts`). Accessibility review 2026-12-01 applied:
chat log is a focusable `role="log"` region, focus stays in the panel after retry and vote, Esc handled on the panel,
reduced motion respected, 12 px minimum text, 44 px chips, cards wrap long names; admin selected period/tab shown by
border and fill (not colour alone), one-tap failures announced, Approve/Dismiss name their suggestion, focus moves to
the result message after an editor closes, content fields carry their language (`lang`, `data-user-content`).

**Switch on:** apply migration 0138 → `pnpm db:seed:assistant-faqs` → `ASSISTANT_ENABLED=true` (the
`ANTHROPIC_API_KEY` is already on the server for smart correction; leave `ASSISTANT_MODEL` unset for Haiku) → restart
API and worker. Off: `ASSISTANT_ENABLED=false`, or ₹ cap 0 in Admin → Settings (free answers keep working).

## WhatsApp channel: AI auto-reply (2026-12-06, founder: "auto reply on the Meta WhatsApp we already have … just like the website chatbot but working properly")

Built on branch, **off by default** (`whatsapp.ai_autoreply` = off). Same engine as the web chat, no fork: the route's
pipeline moved into `apps/api/src/assistant/answer.ts` (`answerQuestion`), called by `POST /v1/assistant/messages`
(channel `web`) and by the WhatsApp reply job (channel `whatsapp`). Decision 2026-12-06; runbook
`docs/runbooks/whatsapp-ai-autoreply.md`.

**Live 2026-12-07, on for everyone** (founder; Meta webhook `messages` field and the app's subscription to the WhatsApp
account were missing and were added the same day). **Link button (founder 2026-12-07):** a page the reply points to
comes as one WhatsApp `cta_url` button (`pickWhatsAppButton`, `whatsapp-format.ts`): the page the person asked to open
("Open Roadside help") first, else the first page named; label ≤ 20 characters (else the page name, else no button);
only server-resolved site paths; that page's address leaves the text. Text over 1,024 characters goes without the
button (WhatsApp's interactive body limit). Test: `apps/api/test/whatsapp-buttons.test.ts`.
**Product preview (founder 2026-12-07):** a reply with a product card goes as text with `preview_url` on and that
product's address first, so WhatsApp shows the product page's link card (photo, name, description from its Open
Graph tags); page names in it then carry no address. Product answers get the preview, page answers the button
(WhatsApp cannot do both in one message). Product card titles no longer repeat the brand ("Exide Exide …"), and the
WhatsApp channel rule tells the model never to give the support number or send people to WhatsApp (they are on it).

**Typing indicator (2026-12-08, founder: "can we make the auto replies on whatsapp even faster?").** Measured live
(whatsapp_ai_replies, 2026-12-07 after the instant wake-up): about 2 s from the customer's send to our pick-up (Meta's
webhook delivery and whole-second timestamps; the LISTEN wake-up is live) and 1–5 s to answer (Haiku, cached prompt,
catalogue search before the model). The remaining lever is how it feels: once a message passes the switch and the 24-hour
window, the reply job marks it read and shows "typing…" (`POST /{phone-number-id}/messages` with `status: read` and
`typing_indicator`), fired without waiting so a slow or refused call never delays the answer
(`createWhatsAppTypingIndicator`, `WhatsAppAutoReplyDeps.typing`; tests in `whatsapp.test.ts`,
`whatsapp-autoreply.test.ts`). Never for skipped messages.
A real answer that mentions support is no longer a hand-off on WhatsApp (it paused the AI for 12 hours).
Tests: `whatsapp-product-preview.test.ts`, `whatsapp-autoreply.test.ts`.
**Speed (founder 2026-12-07):** the webhook wakes the worker's bridge at once (`pg_notify('wa_inbound')` on the live
LISTEN connection; 2 s tick as backstop, 10 s while LISTEN is ready, and an idle run is one read: egress 2026-12-08) and a routed message is answered at once (pickup 0.01 s measured). A WhatsApp
product question (`looksLikeProductQuery`, `apps/api/src/assistant/presearch.ts`) gets its catalogue search before the
model (2.5 s cap) and the results ride in the request context, so the model answers in one round, not two; its cards
are the reply's products when the model did not search itself. A saved FAQ answer's own link becomes the button.

**Search words from a chat message (founder 2026-12-08).** "just tell me how i can get hp lubricants" found nothing and
the model offered a BPCL MAK tractor oil as the "only close match": the pre-search sent the whole sentence to the
catalogue search, which needs **every** word to match (`buildSearchSql`, AND across words; right for the website's
search box, which stays unchanged). Now, in the assistant layer only (`apps/api/src/assistant/search-words.ts`):

- `productSearchWords` drops conversational words in English, Hinglish ("mujhe", "chahiye", "kaise", "milega",
  "bhai"…) and Hindi ("मुझे", "चाहिए", "कैसे", "मिलेगा"…) and keeps brand, product type, grade (20W-40), size and vehicle
  words; it is the pre-search query ("hp lubricants").
- `createAssistantData.searchProducts` tries at most 3 queries of 5 rows (`searchSteps`): as asked → its product
  words → for 2+ words, the one named brand inside the named category (brand + category filters, no words), else the
  brand / product-type / grade / size words. The first step with a match wins.
- **A named brand is a filter** (`namedBrands`: HP/HPCL/एचपी, BPCL/MAK/Bharat Petroleum, Servo/Indian Oil, Exide,
  Amaron, Tata Green, CEAT, MRF, Apollo; "150 hp" is horsepower): only that brand's products are returned or become
  cards, in `searchProducts` and again in the `search_products` tool. None of it → no cards and the note
  `named_brand_not_found`; the prompt says never to offer another brand as a "close match" unless asked for
  alternatives.
- **Nothing found for a product question on WhatsApp → a category button**: "See all lubricants" / "सभी लुब्रिकेंट
  देखें" / "Lubricants dekhein" (`assistant.srv_wa_see_category`, ≤ 20, category names from `categories.*`) to
  `/shop?category=<slug>` (tyres, lubricants, batteries, filters, bearings; `categoryOfSearch`, "oil filter" is a
  filter). `siteUrl` accepts exactly one query form, `?category=<slug>`. The prompt's page list names `all_products` "All
  products (the shop)" (the model had written "the All products Shop").
  Tests: `assistant-search-words.test.ts` (en / Hinglish / Hindi words, brands, categories, steps, prompt rule),
  `assistant-product-search.test.ts` (real catalogue search in PGlite: the founder sentence, Hinglish, "do you have servo
  oil", brand filter), `whatsapp-autoreply.test.ts` (the founder sentence end to end, Hinglish and Hindi pre-search
  query, another brand only → category button, one product → "View product" button), `whatsapp-list.test.ts`.

**Product list and pick (founder 2026-12-07).** When an answer has **two or more product cards** (the
`search_products` tool, up to 5, the engine's card cap), the reply is one WhatsApp **list message**
(`interactive.type: list`, `buildWhatsAppReply` + `productListRows`, `whatsapp-format.ts`): the answer text as body
(without the card lines), a "View products" button (`assistant.srv_wa_list_button`, ≤ 20) opening one section
("Matching products", `srv_wa_list_section`, ≤ 24) with one row per product: id `p:<slug>` (≤ 200, our own code),
title = brand + name (≤ 24, cut with "…"; a cut title moves whole into the description), description = price (≤ 72),
at most 10 rows. **The body is never a bare heading (founder 2026-12-09, "Matching products:" alone):** when the model's text is empty or only a label with a colon,
the body is a sentence built from what we know (`productListBody`, `list-body.ts`; `assistant.srv_wa_list_body_both|category|brand|generic`, en / hi / Hinglish): the brand and category the message named and the number of products, e.g. "Here are the 3 HP lubricants we have — tap \"View products\" to see prices and order."; a cut-off text with a whole sentence keeps that sentence. Row text is catalogue/partner text: `neutraliseLinkable`. Limits are enforced again in the sender
(`whatsAppMessage`, `notify/whatsapp.ts`). Body over 1,024 characters → plain text with the products as address lines
(the product-preview format below). **One product card** → the same product card as a tapped row, the model's sentence as
its intro (founder 2026-12-09; the earlier "View product" button, `srv_wa_view_product`, remains when the product cannot be read), and **no address in the text** (founder 2026-12-08); body over 1,024 characters → the old preview text. **List rows (2026-12-09):** title = the product name cut at a word (≤ 24), description = "₹price · pack · grade" (≤ 72, `cardSubtitle`); the section is named by the category (`categories.*`, else "Matching products"). A page-only answer → the page
link button (merge with main, founder 2026-12-07). When the customer taps a row, Meta sends `type: interactive` with `list_reply {id, title}`: the
webhook stores **only the id, and only when it is our form** (`parseWaPickId`, slug rule `^[a-z0-9][a-z0-9-]{0,119}$`);
any other id is never stored and the row title counts as typed text (normal answer path). The reply job answers a
`p:<slug>` message without the model: `AssistantData.productDetail` (`getCatalogueProduct`, city offers) → the
**product card** (founder 2026-12-09, after "HP HP Racer Synth 10W-30" and a bare button): an `interactive.cta_url`
message with a **header** (the cover photo as an https image link at 640 px, else the product name as a ≤ 60 character
text header), a body of at most 1,024 characters (trimmed from the last line): a friendly intro line (`srv_wa_card_intro`,
or the model's own sentence when the card answers a question), "_Name_" (`productCardTitle`: the brand is never printed
twice), one spec line (catalogue spec · pack), "Price: ₹389.50 ~MRP ₹450~" and "You save ₹60.50 (13%)" (all integer
paise; the saving only from 1 %, never when the MRP is not above the price), a delivery line from the offer's lead
days (`srv_wa_card_delivery_*`; a generic line when unknown), the payment note (`srv_wa_card_pay`), "Made for …" (≤ 160)
and the button "View & order" (`srv_wa_card_view`, ≤ 20, en / hi / Hinglish) to `https://mechdost.com/shop/<slug>`
(`/hi/shop/…` for Hindi accounts; the site's product page is `/shop/<slug>`, not
`/products/…`). The pick's language follows the account language (a row id has no words). A product that is gone →
the normal answer path with the slug's words. Same gates as every reply (switch, test list, 24-hour window, rate
limit). No schema change: a pick is a `text` job whose question is the row id (a typed "p:<slug>" is answered the
same way; public data only). Tests: `apps/api/test/whatsapp-list.test.ts`, `whatsapp-autoreply.test.ts` (list, pick,
forged id, gone product).

**Flow.** Meta → `POST /webhooks/whatsapp` (unchanged: HMAC on the raw body before parsing, each message stored once in
`webhook_events` by its Meta id) → the ticket bridge (worker, on every wake-up; backstop tick above) routes each message under the per-number
advisory lock (`routeWhatsAppInbound`, `packages/db/src/repo/whatsapp-ai.ts`) → the reply job (worker, at once when the bridge routes a message; backstop every 10 s, was 3 s,
`runWhatsAppAutoReplies`, `apps/api/src/assistant/whatsapp-autoreply.ts`) → one free-form text via Graph API
(`createWhatsAppTextSender`, `type: text`, `preview_url: false`; it has no template method). Never answered inside the
webhook request. pg-boss is not installed in the repo; like every other worker job the durable queue is a table
(`whatsapp_ai_replies`) claimed with `FOR UPDATE SKIP LOCKED`.

**Routing (bridge).** Ticket flow exactly as before when: the switch is off; the test list has numbers and this one is
not on it; the thread is paused; a staff member answered this person's ticket within the pause hours; the reply job
handed the message back. Otherwise: typed text → reply job (no ticket); media (image, audio, voice, video, document,
sticker, location, contacts) → "please type your question" job; reactions and system notes → nothing; a short message
asking for a person ("agent", "support", "human", "insaan se baat", "एजेंट", "सहायता"; ≤ 6 words,
`wantsHumanAgent`) → pause the thread, ticket the message, queue one acknowledgement. A new WhatsApp ticket now also
queues the staff bell notice `staff.new_ticket` (as web tickets do).

**Reply job, per message.** Re-check the switch and test list → Meta's 24-hour window from the message's own
timestamp (10-minute margin; outside → no reply, message to support) → acknowledgement / media reply (one per 10
minutes per thread) → per-number limit 20 / 10 min (`WA_NUMBER_RATE`, hashed key; over → no reply, message to support)
→ `answerQuestion` with the turns of the last 30 minutes of the thread: free FAQ, `assistant.max_turns`, the shared ₹
cap (`SpendGuard`, same `ai_usage_events` feature `assistant`), site messages per day (same `assistant_day` counter
as the web) and the person's messages per day (`assistant_user_day`, keyed by the account id, else the hashed number)
→ format → `sending` marker → send → finish. Any hand-off (the model's `[[handoff]]` marker or a support-number
mention, refusal, cut-off, provider error, max turns, any cap) pauses the thread for `whatsapp.ai_handoff_pause_hours`
(12) and hands the message to the existing ticket flow; the customer gets the model's words or the fixed "I've passed
this to the MechDost team. A person will reply here" (`assistant.srv_wa_handoff`, en / hi / Hinglish). A send error is
never retried (Meta may have delivered it): the job fails and the message goes to support. A job that throws before
sending is retried up to 3 times, then goes to support. A worker that dies mid-send leaves the job in `sending`; after
the lease (2 min) it is failed, never resent.

**Identity and privacy.** The number is matched to `users.phone` (active, not deleted, **phone verified**:
`phone_verified_at` set, security review 2026-12-07; an unverified match is an unknown number); a match gets
`my_orders` / `my_service_requests` for that account only (the tools take the user id from the server, never from the
model); unknown numbers get public answers only (the tools return `sign_in_required`). The per-request context block
(after the cached prompt) carries the channel rules: plain text, ≤ 60 words, no web addresses, hand-off wording +
`[[handoff]]`. The cached system prompt is identical on both channels.

**WhatsApp text** (`whatsapp-format.ts`): every address the model or an FAQ wrote is removed (`stripWrittenUrls`,
markdown links keep their words); bare host names and e-mail addresses in any text we did not build (model, FAQ,
partner shop/workshop names on cards, labels) are made plain (`neutraliseLinkable`, a linear deny-by-default tokeniser: input cut at 4,000 characters, invisible
format characters removed, IP addresses and host:port covered, after NFKC and after markdown marks are removed: URLs, `www.` and e-mail
addresses dropped, every dot followed by a letter in any script becomes a space, so "cheap-parts.xyz", "_evil.com",
"evil．com", "`evil`.com" and "эвил.рф" are all plain); WhatsApp's autolinker can only link our own addresses; page citations resolve through `resolvePageLinks` (allowlist, role aware) and become
"Name (https://mechdost.com/path)"; product / workshop / order cards and the FAQ link follow as lines; only
`WEB_BASE_URL` + a strict site path is ever sent; `**bold**` → `*bold*`; ≤ 1,500 characters. Language follows the
customer's message (`detectReplyStyle`; Hindi links under `/hi`).

**Data** (migration `0146_whatsapp_ai_autoreply`, NOT applied to the live database): `whatsapp_ai_threads` (one row
per number: `last_inbound_at`, `paused_until`, `pause_reason`, `lease_until`, version) and `whatsapp_ai_replies` (one
row per routed message, `event_id` unique = dedupe: kind text|media|handoff_ack, status
pending|working|sending|sent|skipped|failed, outcome code, style, Meta reply id, attempts; the customer's text and the
reply are cleared after 2 days, rows deleted after `assistant.log_retention_days`); `assistant_questions.channel`
(web|whatsapp). RLS on, no grants (worker only). Since 2026-12-25 Admin → Analytics → WhatsApp reads both tables: counts for analytics
staff, numbers in full for owners only, never a text (spec 12 "WhatsApp report").

**Admin** (Admin → Settings → Support, en + hi): `whatsapp.ai_autoreply` (switch, default off; turning it on asks for
confirmation), `whatsapp.ai_autoreply_test_numbers` (new setting kind `phones`: up to 10 numbers in +91… form; while
the list has numbers only they get AI replies; audit masks them), `whatsapp.ai_handoff_pause_hours` (1–168, 12). The
FAQ list, notes, caps and logs are the existing Chatbot ones.

**Analytics** (server events, spec 12): `whatsapp_ai_replied {source, style, known, tools, kind: text|list|pick}`, `whatsapp_ai_handoff
{reason: customer_asked|assistant|capped, known}`, `whatsapp_ai_skipped {reason, known}`; `userId` only for numbers that
match an account; never the number or text.

**Tests:** `packages/shared/test/whatsapp-autoreply.test.ts` (window, "agent", types, setting), `packages/db/test/
whatsapp-ai.test.ts` (off = as before, allowlist, dedupe, pause, staff in thread, media/reaction, hand back, dead
worker), `apps/api/test/whatsapp-autoreply.test.ts` (signed webhook → job → fake sender; off; allowlist; outside 24 h;
hand-off pause; "एजेंट"; own orders only; replay; rate cap; media throttle; failed send; format and sender).

## Page links and "take me there" (2026-12-06, founder screenshot)

The assistant answered "go to the Find workshops page (/workshops)" and could not "navigate me to that page". Now:

- **Prompt:** the brief lists pages as `id: name` (ids of `SITE_DESTINATIONS`), never paths; rules: cite a page as
  `[[page:id]]`, never write a path or URL; asked to go somewhere → one short sentence and `[[open:id]]` ("the app
  shows an Open button they tap"). Unit test: every id in the prompt is a registry id, no `(/path)` in the prompt.
- **API** (`resolvePageLinks` in `packages/shared/src/assistant-pages.ts`, called in `routes/assistant.ts` for model
  answers and free FAQ answers): citations and exact registry paths (with or without `/hi`, in brackets or not, whole
  token only) become the page name (`siteSearch.dest_<id>`, Hindi names for Hindi replies) in `reply`, plus
  `links: [{id, href, label, start, open, action}]` (≤ 8). `href` carries `/hi` on the Hindi site; `start` is where the
  name sits in `reply`; "Find workshops page (/workshops)" links the existing name and drops the bracket. `open` =
  `[[open:id]]`, or the first page when the question asks to go ("navigate", "take me", "open it", "le chalo",
  "khol do", "ले चलो", "खोलो" — `wantsToOpenPage`); `action` = "Open {page}" (`assistant.srv_open_page[_hinglish]`, en/hi).
  Unknown ids become their words; unknown paths, URLs, `javascript:` stay text and are never links. **Role aware:**
  admin pages never; partner portals only with that grant (`navRoles`); account pages only signed in; sign in only for
  guests — otherwise the name is plain text. Logs keep the resolved text.
- **Web** (`src/assistant/reply-links.ts`, lazy panel chunk only): `parsePageLinks` keeps a link only with a destination
  code id and a plain site path (`isSitePath`, also used now for cards and the FAQ link: `//host` was accepted before);
  `segmentReply` links the name in place only when it really is at `start`; `replyActions` gives one "Open {page}"
  button per open request (accent pill, 44 px, a tap — never automatic navigation) and a chip for a page that could not
  be linked in the text. Events `assistant_link_opened {kind: page|open, page}`; the FAQ link click is now tracked
  (`kind: faq`).
- **Tests:** `packages/shared/test/assistant-pages.test.ts` (screenshot answer, citations, `/hi`, unknown path / URL /
  `javascript:` / `//host` / longer path stay text, role matrix, open intent in three styles, cap), `apps/api/test/
assistant.test.ts` (model answer → name + link, "navigate me to that page" → Open in en and hi, role leak guest vs
  customer, FAQ text with a path), `apps/api/test/assistant-units.test.ts` (prompt ids), `apps/web/test/
assistant-reply-links.test.ts` (segmenter, unsafe hrefs, Open buttons, parseAnswer).
- Open: admin renames/hides and city gates not applied (Q-ASST-NAV-1).

## UI v2 (2026-12-02, founder: "better design", "smooth animation")

Chat sheet redesign, no API or engine change: 408 px sheet bottom-right from 640 px (on top of the open privacy banner), full-height keyboard-aware sheet on phones (modal there: page inert, focus on the conversation), starter questions filling the empty panel, bubbles with avatar runs, result cards with a kind icon, pill composer with an inside send button, WAAPI open/close from the launcher corner (reduced motion respected), panel chunk preloaded on launcher hover/focus. Rules and sizes: `docs/design-system.md` § "Ask MechDost" chat sheet; decision 2026-12-02. Guard tests: `apps/web/test/assistant-ui.test.ts`; state audit rows CHR-ASSIST, ASSIST-PANEL (descriptions updated).

## Goal

A floating "Ask MechDost" button on every page that answers common questions (products, workshops, bulk prices, order tracking, partners, contact) and hands off to the right page or to WhatsApp. Today the answers are static; later the same widget talks to an LLM through our API with MechDost context.

## Current implementation (static)

- `apps/web/src/components/assistant/assistant-launcher.tsx` — fixed button above the mobile tab bar (icon-only under 640px, pill with label above), `aria-expanded`/`aria-controls`; the panel code is lazy-loaded on first open (fetched early on pointer-enter/focus since 2026-12-02).
- `assistant-panel.tsx` — non-modal dialog (`role="dialog"`, `aria-modal="false"`), focus moves to the input on open (mouse/keyboard; the conversation log on phones and touch screens, 2026-12-03), Esc closes and returns focus to the launcher, messages list is `aria-live="polite"`, typing indicator, suggestion chips, 500-char input limit.
- `apps/web/src/assistant/intents.ts` — keyword intents in English, Hindi and Hinglish (word-start matching for Latin keywords; priority bulk → track → partner → workshop → shop → contact → fallback). Unit tests: `apps/web/test/assistant.test.ts`.
- `apps/web/src/assistant/transport.ts` — `AssistantTransport` interface; `staticTransport` returns an intent; the panel renders the translated answer + one action link (`assistant.*` messages in `packages/shared/src/i18n`).
- Analytics: `assistant_opened { path }`, `assistant_message { intent, length }` (no message text — may contain PII).

## LLM backend (P1)

- API: `POST /v1/assistant/messages` (Hono) — body `{ conversationId?, messages: [{ role, text }] (≤ 20, ≤ 500 chars each) }`, streaming response (SSE).
- Provider adapter `packages/assistant` with Anthropic and OpenAI implementations behind one interface; provider + model + key from Secret Manager (inbox **Q19**). The key never reaches the browser.
- Context: system prompt with MechDost policies, city coverage, live catalogue search tool (`search_products`), workshop finder tool (`nearby_workshops`), order lookup tool for the signed-in user only (`my_orders`, scoped by the actor — no cross-user data), escalation tool (`create_support_ticket`).
- Guardrails: per-user/IP rate limits (spec 13: 20 messages/10 min guest, 60/10 min signed-in), max tokens per reply, refusal of non-automotive tasks, no medical/legal/financial advice, never invents prices or availability (tools only), PII redaction in logs, conversation retention 30 days.
- Admin: prompt + FAQ snippets editable in the CMS (rule 8), transcript review with ratings, kill switch feature flag falls back to `staticTransport`.

## Acceptance tests

Static: intent table tests; e2e opens, answers a bulk question with a WhatsApp action, closes with Esc and restores focus, axe clean. LLM (P1): tool calls scoped to the actor (role-leak test), rate limit 429, kill switch, no secrets in client bundle.

## API (implemented 2026-11-01)

`POST /v1/assistant/messages` in `apps/api/src/routes/assistant.ts`: strict body `{ messages: [{ role: 'user'|'assistant', text: 1..500 }] (1..50, last = user) }` → `{ reply, model }`. Provider `apps/api/src/assistant/provider.ts` (Anthropic SDK; `ASSISTANT_MODEL` default `claude-opus-5-5`, server-side fallbacks, `effort: low`, cached system prompt from `context.ts`). Errors: 503 `ASSISTANT_DISABLED` (no `ANTHROPIC_API_KEY`), 502 `ASSISTANT_UNAVAILABLE`, 429 at 20 messages / 10 min per IP; 429 `ASSISTANT_DAILY_LIMIT` once the whole site has used the admin's daily budget (`assistant.daily_messages`, default 500, 0 = AI answers off; checked before the provider is called; 503 if the counter store cannot answer — security review 2026-11-14, Q91). The website falls back to its built-in answers on any of these. Turnstile on the assistant ships together with the web transport sending a token (requiring it on the API alone would silently switch the AI answers off). Only the last 20 turns are sent; message text is never logged. Tests: `apps/api/test/assistant.test.ts`. **Next:** web transport calling the API with fallback to the built-in answers on 503/errors.

## My Garage AI (built 2026-11-29, builder C; branch `worktree-agent-a497d605737892b73`, NOT merged)

Three signed-in routes on one of the caller's own vehicles, code in `apps/api/src/garage-ai/` and `apps/api/src/routes/garage-ai.ts`; research and cost model in `docs/research/my-garage-ai-features.md`. Off unless `GARAGE_AI_ENABLED=true` and `ANTHROPIC_API_KEY` are set (503 `GARAGE_AI_DISABLED`). Models: `GARAGE_AI_MODEL` (default `claude-haiku-5-5`) for everything, `GARAGE_AI_MODEL_STRONG` (default `claude-sonnet-5-5`) only to retry a paper read.

- `POST /v1/me/garage/{vehicleId}/papers/read` (multipart `file`): the shared upload door (`processPhoto`: type by bytes, EXIF dropped, size bound; never stored) then one vision call with structured output. The answer is a **suggestion** (`GarageAiPaperSuggestion`): kind, validFrom, validUntil, issuer, numberLast4, facts, per-field confidence, `needsReview`. Numbers are cut to the last 4 in code (`mask.ts`), fields below 0.8 confidence or failing a check (real date, 1990..now+40y, end after start) come back `null` and listed in `needsReview`; an Aadhaar number (model flag or 12-digit shape) is rejected 422 `PAPER_AADHAAR`, unreadable 422 `PAPER_UNREADABLE`. One Sonnet retry only when `kind` or `validUntil` is unsure and the vehicle budget allows it.
- `GET /v1/me/garage/{vehicleId}/summary?locale=en|hi`: Haiku writes sentences from the records (short refs R1..Rn mapped back to record ids); the server drops any sentence without a valid id; numbers in the output are masked again. Cached per (vehicle, records hash, locale) for 6 h; `not_grounded` for 5 min only.
- `POST /v1/me/garage/{vehicleId}/ask` `{question <= 300, locale}`: answered only from the records; no valid citation or `answerable:false` gives the fixed "I can't find that in your records" text (en/hi, from `garageAi.*` in the locale files); a diagnosis question gives the fixed inspection suggestion (`suggestInspection: true`).
- Guards (all fail closed): admin switches `garage_ai.{paper_read,summary,ask}_enabled`; per-person daily `garage_ai.{asks,paper_reads,summaries}_per_user_day` (20/10/10), charged BEFORE the site-wide `garage_ai.daily_site_calls` (1000); monthly per-vehicle cost cap `garage_ai.vehicle_month_cap_paise` (default 1000 = INR 10, IST month; estimate = tokens x price at INR 90/USD, reserved before each call); per-minute bursts (ask 3, paper 5, summary 20). Optional consent: when `GarageRecords.hasAiConsent` exists and is false, 403 `GARAGE_AI_CONSENT_REQUIRED`.
- Privacy: prompts, photos, questions and answers are never logged (log: feature, model, tokens, cost, ms). Events `garage_ai_paper_read`, `garage_ai_summary_viewed`, `garage_ai_asked` carry ids, codes, token counts and ms only. Consent notice and fixed answers: `garageAi.*` keys (en + hi).
- Wiring (at merge): `AppDeps.garageRecords` must be set to the actor-scoped garage repository (`GarageRecords`: `vehicleFor`, `recordsFor`, optional `hasAiConsent`); until then the routes answer 503.
- **Consent (2026-11-29, migration 0125):** the separate "Use AI on my vehicle records" consent is stored (purpose `garage_ai` in the append-only `consents` log, notice version `2026-11-29`, `GET|PUT /v1/me/garage/ai-consent`, switch in the Ask tab) and `createGarageRecords(db).hasAiConsent` reads it: no consent, no records read, 403 `GARAGE_AI_CONSENT_REQUIRED`; withdrawal is effective on the next call. The feature itself stays off until `GARAGE_AI_ENABLED` (Q-GARAGE-AI-1).
- Tests: `apps/api/test/garage-ai.test.ts` (HTTP, fake model: switches, caps, fail-closed, role-leak 404, citations, refusal, masking, events), `garage-ai-logic.test.ts` (masking incl. spaced and dotted numbers, paper rules, grounding, cost).

## My Garage AI, second batch (built 2026-11-29, builder G2; the founder's list of 2026-11-29 04:05)

Quote check, upsell guard, message draft, photo part check, voice job card. **All five are built and OFF**: each needs `GARAGE_AI_ENABLED=true` + the key, its own admin switch (`garage_ai.{quote_check,upsell_guard,message_draft,photo_check,voice_card}_enabled`, default **false**), the customer's `garage_ai` consent (also for workshop use: the customer's records are what is read; a booking is not that consent), and Q-GARAGE-AI-1. The voice card additionally needs `GARAGE_STT_PROVIDER=sarvam|openai` + its key (else 503). Code: `apps/api/src/garage-ai/{tools,tools-rules,provider-tools,prompts-tools,stt}.ts`, routes `routes/garage-ai-tools.ts`, shared DTOs `packages/shared/src/garage-ai-tools.ts`, repo `packages/db/src/repo/garage-ai-tools.ts`, UI `apps/web/src/components/garage-ai/*`.

**Rule for all five: the model reads, maps and rewords; every verdict, range, note, name and number is computed in code.** Wording shown to people is a fixed locale string chosen by a code (`garageAiTools.*`, en + hi), never model prose, so nothing can accuse a workshop. Input and output are masked (`mask.ts`), documents are fenced as data, nothing is saved except the append-only photo signal, and prompts, photos, audio, transcripts and answers are never logged.

- **Quote check** `POST /v1/me/garage/{vehicleId}/quote-check` (JSON `{text, locale}` or multipart `file` = photo or PDF up to 5 MB). Haiku vision reads the lines and maps each to a service key it was OFFERED (only keys with enough local data; anything else becomes null) and a catalogue part code. SQL (`typicalPrices`) gives p25 / median / p75 of `unit_paise` over APPROVED lines of decided estimates in the last 12 months in the person's city (their latest request's city, else `DEFAULT_CITY_CODE`), only for keys with at least `garage_ai.quote_min_samples` lines (default and floor **10**). Verdict in code: within / above / below with a 10 % tolerance, `not_enough_data` below the minimum, `no_price`. The UI shows the range with its sample size, the footer "prices vary by vehicle, part brand and labour", and a copy-a-question button (the person sends it). Only our own estimate lines are compared: catalogue MRP for parts is not used yet.
- **Upsell guard** (customer: notes ride on the quote check when its switch is on; workshop: `POST /v1/workshop/requests/{code}/upsell-check` reads the job's own estimate lines, words only, never prices). Rules in `tools-rules.ts`: `recently_done` (a service entry naming the part within 90 days or 1,500 km), `checked_good` (a check within 180 days with at least 60 % life left), `not_due_yet` (maker mark at least 1,500 km and 45 days away). **Safety-critical parts (brakes, tyres) get only `recently_done`**, never a "not needed" note. Each note cites a record id; notes never block anything.
- **Message draft** `POST /v1/workshop/requests/{code}/message-draft` `{channel: whatsapp|sms|email, language: en|hi|hinglish}`. Due work comes from the vehicle's reminders and part statuses; the template (`garageAiTools.draft*`) has `{{name}} {{vehicle}} {{work}} {{workshop}}` placeholders that code fills. Haiku sees only the template and may reword it; the reword is accepted only if it keeps exactly the same placeholders and adds no digit, link, rupee sign or `@` (else the plain template). **Sending is not built**: the answer is text to copy. Reason: no existing outbox template carries workshop-authored free text, and WhatsApp outside the 24-hour window needs a Meta-approved template; queued as Q-GARAGE-AI-3.
- **Photo part check** `POST /v1/me/garage/{vehicleId}/photo-check` and `POST /v1/workshop/requests/{code}/photo-check` (multipart `file`, `family` = tyre | brake | battery_terminal). Sonnet looks at one photo. Code enforces: unclear photo = `cannot_tell`; `looks_worn` needs a named wear observation; `looks_fine` needs a clear photo and no observation; doubt is always `cannot_tell` with "get it checked". The answer is `estimated: true`, stored in the append-only `vehicle_photo_signals` table (migration 0127, update blocked by trigger, RLS on with no policy). **No score, part status or reminder reads that table**, so it can never set a part to Good. The photo is not kept.
- **Voice job card** `POST /v1/workshop/requests/{code}/voice-card` (multipart `file` = webm, ogg or mp4 audio up to 3 MB; optional `seconds` is only a claim). `SpeechToText` interface (`stt.ts`): Sarvam adapter (`POST https://api.sarvam.ai/speech-to-text`, header `api-subscription-key`, model `saaras:v4`, `language_code=unknown`; the REST call suits clips under 30 s, longer needs Sarvam's Batch API: later) and OpenAI adapter (`/v1/audio/transcriptions`, `gpt-4o-mini-transcribe`), chosen by `GARAGE_STT_PROVIDER`. The transcript is masked, Haiku structures it into lines (catalogue part code or null, action, qty, short text). **There is no price field**; the mechanic confirms each line in the UI and copies the confirmed lines into the estimate. **Audio decision: never stored.** It is passed in memory to the vendor once and dropped; the lines and transcript exist only in that screen. Vendor terms: Q-GARAGE-AI-2.
- **Metering is measured, not trusted (security review 2026-11-29, MEDIUM x2).** Voice: the type is sniffed from the bytes and the length read from the container itself (`voice-audio.ts` reuses the Ustaad duration readers `mp4Check`/`webmCheck`/`oggFacts`); audio over 30 s is refused (`VOICE_TOO_LONG`), audio that cannot be sized or weighs more than 64 KB per second is refused (`VOICE_UNREADABLE`), another type is `UPLOAD_TYPE`; mp3 and wav are no longer accepted (a browser recorder writes webm, ogg or mp4). The client's `seconds` can only RAISE the billed length (`max(declared, measured)`), and when the speech adapter reports the duration it processed, the charge is reconciled to that. PDFs: pages are counted on the server from the file (`/Type /Page` objects and `/Count`); more than 3 pages is `PDF_TOO_LONG`, none countable (page objects packed in compressed streams) is `PDF_UNREADABLE`, both with en + hi words in the app (`garageAiTools.errPdf*`, `errVoice*`); the reservation is per counted page. **Every reservation is settled with the real usage**: after each model call the budget counter is credited the unused part (or charged the overrun) from the call's actual input and output tokens (`BudgetReservation.settle`, `RateLimiter.credit`, Redis `DECRBY` script floored at 0); a failed call is credited in full.
- **Security review round 2 (2026-11-29, three MEDIUM).** (1) PDFs: a regex count can be fooled, and no PDF library is added (offline store, supply-chain policy), so only a plain single-revision PDF is accepted: object streams, xref streams, `/Prev` or a second `%%EOF`, encryption, embedded files, JavaScript, hex-escaped names, two page trees, or a `/Count` that disagrees with the page objects are `PDF_UNREADABLE` ("send a photo"); the counted pages (at most 3) set the reservation and the real usage settles it. (2) Voice: the bytes-per-second ceiling is **8 KB/s (64 kbit/s)**, twice the 32 kbit/s mono Opus/AAC the recorder asks for (`audioBitsPerSecond`, about 4 KB/s) plus container overhead; `VOICE_MAX_BYTES` is 256 KB; padded audio is refused (`VOICE_UNREADABLE`) rather than truncated (a container cannot be cut without a re-encode). Both speech adapters return the vendor-reported duration (`duration`, `audio_duration`, `usage.seconds` or the last timestamp end, rounded up) and the charge is reconciled to it. (3) Failures are no longer fail-open: `GarageAiProviderError.billing` and `SpeechToTextError.billing` say whether the call may have been billed. Refund in full only when `none` (no connection, a 429, a 4xx); when the provider answered but the answer was unusable (`truncated`, `refused`, `bad_reply`) charge the reported usage; when it may have run (5xx, timeout, unknown) KEEP the whole reservation. For the voice card the speech cost stays charged whatever the structuring step does.
- **Security review round 3 (2026-11-29): the cost never rests on our PDF page count** (a regex count is a parser differential: a comment between `/Type` and `/Page` hides a page). A quote PDF is capped at **400 KB** (`PDF_MAX_BYTES`; over it is `PDF_TOO_LONG`, the same friendly words as too many pages, checked before any charge). The budget is reserved for the worst case, `PDF_MAX_PAGES` (3) pages of image tokens, whatever the file claims, then settled with the model's reported usage (credit or overrun). The structural refusals and the page count stay as extra refusal rules. Tests: a comment-hidden page tree (count is fooled, reservation is still the worst case), an oversize PDF, the reservation amount.
- **When a failed call is refunded or sent again (review 2026-12-22, `ai-usage/anthropic-send.ts`; assistant, My Garage AI, part photos).** Refunded only when no attempt can have run: a connection that never opened, or a 4xx. A timeout, a 5xx, or a connection lost after sending or half-way through the reply keeps the whole reservation. At most one resend, never of a call that may already be billed (timeout, lost connection); a 5xx is resent because we assume an error reply is not billed (not confirmed by Anthropic), except a 504 or a `timeout_error`, which are timeouts. Token counting is free: however it fails, the reservation goes back. The SDK's own retries are off (`maxRetries: 0`). A call lost without a usage report is not in the AI cost log.
- Caps (all fail closed): per person per day `garage_ai.{quote_checks,upsell_checks,message_drafts,photo_checks,voice_cards}_per_user_day` (10/30/30/10/30), the shared site daily number, the vehicle's monthly cap for customer features, and for workshop features a per-workshop monthly cap `garage_ai.workshop_month_cap_paise` (15,000 = INR 150; STT is reserved at the vendor's per-minute price).
- Events (spec 12): `garage_ai_quote_checked`, `garage_ai_upsell_checked`, `garage_ai_message_drafted`, `garage_ai_photo_checked`, `garage_ai_voice_card`: ids, codes, counts, tokens and ms only.
- UI: `<GarageAiSlot vehicleId locale />` (`components/garage-ai/slot.tsx`: summary, ask, paper read, quote check, photo check) is the mount for the My Garage page; the workshop job card gets `WorkshopAiPanel` (a closed `<details>`: voice card, message draft, estimate check, photo check), mounted in `workshop-portal-api.tsx` next to the inspection panel. Strings: `garageAiTools.*` (en + hi), added to the account and workshop `ClientMessages`.
- Tests (fake model and fake speech vendor only): `apps/api/test/garage-ai-tools-rules.test.ts` (verdicts, upsell rules, reword guard), `garage-ai-tools.test.ts` (switches default off, 401/403/404, consent, masking, codes held to the offered list, photo rules + signal row, message draft, upsell, voice incl. a lying `seconds`, over-long, padded and unreadable audio, vendor-duration reconciliation, a 10-page and an uncountable PDF, a 2-page PDF, settle credit and overrun, budget).

## My Garage AI, research applied (built 2026-11-29, builder G7; decision "My Garage AI research applied")

Evidence: `docs/research/my-garage-ai-how-to.md`. Everything stays OFF. Each item is code plus a model-free test.

- **PDF reader** (`garage-ai/pdf-reader.ts`, interface `PdfReader`, adapter `createPopplerPdfReader`, wired as `AppDeps.pdfReader`). The quote check no longer sends a PDF to a model. After the unchanged pre-checks (400 KB cap `PDF_TOO_LONG`, structural refusals `PDF_UNREADABLE`, more than 3 pages `PDF_TOO_LONG`, daily limits) and the worst-case reservation (3 page images), poppler reads pages 1 to 3: `pdftotext -f 1 -l 3 -layout` first; when the text layer is usable (`textLooksUsable`: at least 200 non-space characters, no U+FFFD, at least 90 % Latin/Devanagari/ASCII, and a vowel ratio of at least 0.2 for Latin text, which sends legacy-font gibberish such as Kruti Dev to images) the model gets the MASKED text, else `pdftoppm -f 1 -l 3 -png -scale-to 1568` and the model gets at most 3 PNG pages (`EstimateSource` kind `pages`; the old `pdf` source is gone). Failure (encrypted, damaged, timeout, over-large output, poppler missing) returns the reservation and answers `422 PDF_UNREADABLE` ("send a photo"). Limits: no shell, 10 s timeout, `prlimit --as=400000000 --cpu=10 --fsize=20000000` (else `ulimit`, none on Windows), PATH-only environment, `mkdtemp` directory removed in `finally`, 4 MB output ceiling, one PDF at a time per process, pages out of `out-N.png` only and each at most 3.5 MB. Image: `apps/api/Dockerfile` installs the pinned `poppler-utils` (runbook `deploy.md` "PDF reader (poppler)"). Tests: `test/garage-ai-pdf-reader.test.ts` (text rules, limit command lines, count_tokens pre-check; the real-poppler cases (3 of 40 pages, a 14,400 pt page within 1,568 px, garbage, no leftover temp dir) run ONLY when `pdftoppm` and `pdftotext` are on PATH and show as skipped otherwise (on this Windows development machine they are skipped; run `pnpm --filter @mechdost/api exec vitest run test/garage-ai-pdf-reader.test.ts` once on a machine with poppler, for example a CI runner or the server, before switching the quote check on)), `test/garage-ai-tools.test.ts` (fake reader: pages or text reach the model, never the PDF; unreadable gives the reservation back; no reader = `PDF_UNREADABLE`).
- **count_tokens guard.** `createStructuredCall({maxInputTokens})` calls the SDK's `messages.countTokens` with the exact payload first; over `ESTIMATE_MAX_INPUT_TOKENS` (9,000) is `GarageAiProviderError('too_large', billing 'none')` and `PDF_TOO_LONG`. Free; a failure of the count call is a provider error (fail closed).
- **Image size.** The three AI upload doors call `processPhoto(buf, { largeEdge: MODEL_IMAGE_EDGE })` (1,568), and `IMAGE_TOKENS_ESTIMATE` is 3,300 (1,568 x 1,568 / 750 rounded up: the worst image inside that box); test: a 4000 x 3000 upload reaches the model at 1,568.
- **Fair price** (`packages/db/src/repo/fair-price.ts` + `typicalPrices`): see the decision. Tests `packages/db/test/fair-price.test.ts` (rules) and `typical-prices.test.ts` (SQL: city scope, declined/old lines out, suspended workshops out, one chatty workshop, minimum). The verdict code (`compareUnitPrice`, 10 % tolerance) is unchanged. **Gap:** no labour/parts split because `estimate_items` has no kind (Q-GARAGE-AI-5).
- **Grounded Q&A** (`garage-ai/grounding.ts`, option B of the research): see the decision. Raw answer = `{answerable, refusal, answer, citations: [{record_id, quote}]}`. Checks in `groundAnswer(raw, set, locale, today)`: `verifiedCitations` (quote verbatim in the record the model was shown, case and spacing ignored, at least 3 characters, any invented citation refuses everything) and `answerFactsSupported` (dates in any common notation incl. Hindi month names, numbers incl. Devanagari digits and Indian grouping; allowed = numbers/dates of the cited records, their year/month/day parts, pairwise differences and sums, the total, days between cited dates and from today). Tests `test/garage-ai-grounding-checks.test.ts`.
- **Voice** (`stt.ts`): Sarvam sends `language_code=hi-IN`, `mode=codemix` and `keyterms` (up to 50 catalogue part names + brands, saaras:v4 only); `GARAGE_STT_HINDI_HINTS=false` restores auto-detect. Tests `test/garage-ai-stt-params.test.ts` (fake fetch, no vendor).
- **Shared with the Mechanic Network (2026-12-20):** the same `SpeechToText` adapter and `GARAGE_STT_*` / `SARVAM_API_KEY` config serve Speak to type on the Mechanic Network (`POST /v1/ustaad/dictation`, spec 23 § 10c). It does not use the garage AI switches or budgets: its own caps are `ustaad.media.dictation_per_member_day` and `ustaad.media.dictation_daily_minutes`, metered in seconds before the call. Only `sarvam` is accepted there (the notice names Sarvam).
- **Paper validators** (`paper-rules.ts`, called from `interpretPaperRead`): registration shape and state/UT list incl. BH series with OCR-confusion repair (O/I/S/B/Z, at most two changes, four-digit serial), validity span per kind, licence/insurance number shape, Devanagari date digits. The result is a draft: nothing is saved by the API, the UI says "check each field, then add them in Papers". Not built: comparing the paper's registration with the garage vehicle's (the AI vehicle facts deliberately carry no registration; queued with Q-GARAGE-AI-5). Tests `test/garage-ai-paper-rules.test.ts`.
- **Eval set** (`garage-ai/eval/qa-set.ts`, `grade.ts`, CLI `src/cli/garage-ai-eval.ts`, script `eval:garage-ai`): see the decision. Model-free tests `test/garage-ai-eval-set.test.ts` prove every correct answer (arithmetic included) passes the code checks and a wrong figure does not. The real run is manual only.

## Launcher always visible, pages end with a safe zone (2026-12-03, founder Q-LAUNCH-1 = A)

The launcher is always visible (no JS added to it). Every page ends with bottom padding equal to the button's footprint
(phones 144 px + safe area above the dock, from 1024 px 80 px), so the last row clears it. The state audit's
`launcher` check runs in every row (decisions 2026-12-02 "Audit batch A fixes" for the expected failures).

## Phones: 78 % bottom sheet (2026-12-02, founder)

Under 640 px the chat is a bottom sheet of 78 % of the screen over the dimmed page (grab handle; the dim area, a drag
down on the handle/header, the X and Esc close it), still modal and keyboard-aware (`--as-kb`, `--as-vvh`). Research
and rules: decisions 2026-12-02 "Ask MechDost on phones"; design-system § "Ask MechDost" chat sheet.

## Touch screens: no keyboard pop-ups, quiet input focus, swipe to close (2026-12-03, founder)

Founder's Android recording (live site): the keyboard rose after every answer and every 👍/👎 tap, the input's orange
focus ring was drawn over the send button, the keyboard stayed open after a send, and the sheet could not be dragged
down. Root cause of the pop-ups: `keepFocus()` (after the send and again when the answer arrived) and `vote()` called
`inputRef.focus()` on every device. Now (`apps/web/src/assistant/sheet-gestures.ts`, lazy panel only):

- `restingFocus`: on `(pointer: coarse)` the input is never focused programmatically; after a send focus moves to the
  conversation log (the keyboard closes); an answer arriving keeps a field the person tapped meanwhile; a vote or
  Retry hands focus to the log. Open on touch focuses the log. Mouse/keyboard unchanged (input after send and vote).
- Input focus shows on the composer pill (`.assistant-field`: ink border + 1 px inset ink shadow), the input's outline
  is removed (`html #assistant-input:focus-visible`); the send button is never covered. A log rested by script on touch
  carries `data-rest-focus` (no ring until a key press or blur), so the ring does not move onto the conversation. The state audit counts a
  `[data-focus-host]` container's box-shadow as the field's visible focus.
- Drag down on the grab handle or header: follows the finger (down only), closes past 80 px or on a flick (≥ 24 px at
  ≥ 0.5 px/ms), springs back otherwise; `pointercancel` never closes. Not from the message list (a list drag scrolls;
  the browser cancels the pointer there). × and Esc stay; Back unchanged.
- The repeated greeting in the recording ("Hi Suresh, welcome…" then "Hi Suresh, good to see you again…") is the
  model's answer to each "Hi" the founder typed, not a UI repeat; left as is.

Tests: `apps/web/test/assistant-touch.test.ts`, `apps/web/test/assistant-ui.test.ts`.

**The model provider fails (2026-12-22, WhatsApp and website).** An error, a timeout or a lost reply, never asked twice.
Code alone answers, so products go out only when the message is clearly shopping (`shopping.ts`, `readShopping`):

| The message                                                                                         | The customer gets                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clearly shopping, and the products show every size, number and brand written                        | the products (list, card or website cards) under `srv_found_products` / `srv_found_product`, or `srv_fit_check` when a vehicle model is named; always `srv_found_contact` with the support number, and the contact button on the website |
| Clearly shopping, but a size, part number, capacity or brand is on no product, or nothing was found | the miss flow's words and website link, with no product of another size or number                                                                                                                                                        |
| Stuck on the road or a puncture (`isStranded`)                                                      | the stored roadside answer with its link, then `srv_roadside_call` ("Or call MechDost on …")                                                                                                                                             |
| Anything else, or not sure                                                                          | as before: `srv_wa_no_agent` (tickets off), `srv_wa_try_again` (tickets on), `srv_handoff` with the contact button (website)                                                                                                             |

**What "clearly shopping" means:** every word is explained: a product, brand, size, part number, vehicle (the real vehicle
index), PIN with a delivery word, budget, a word of a found product's title, a buying phrase or a greeting. "My", "I", "you" count only inside a known phrase ("for my
Activa", "do you have"); "lagti" and "fits" only with a named model and "which". A budget, a rim size in inches, "air" filter
and a product line are checked on the card like a size. A statement ("battery acchi hai", "thanks for the battery") needs a question beside it. The last
three earlier messages must read as shopping or small talk too, and no message of the conversation may be a complaint or a
refusal (`salesAllowed`). To teach it a word, add it to the word lists **and** a row to the message table in
`assistant-provider-failure.test.ts` (never add a complaint list). No ticket and no pause in any of these cases
(`AnswerResult.unavailable`), whatever `whatsapp.ai_tickets` says. "agent" is recognised before the model runs, so it
still opens the ticket and pauses. Tests: `assistant-provider-failure.test.ts` (the message table),
`whatsapp-autoreply.test.ts`, `assistant-live-2.test.ts`, `anthropic-send.test.ts`.

**Tickets switch (founder 2026-12-07):** `whatsapp.ai_tickets` (default on; **off on the live site**). Off: no WhatsApp
support tickets and no pauses: "agent" and any hand-off get `srv_wa_no_agent` ("A person can't reply in this chat yet.
For help, call MechDost on {phone}…"), a handed-back message is dropped, and the next message is answered by the
assistant. `whatsapp.ai_handoff_pause_hours` now allows 0 (never pause). Test: `whatsapp-autoreply.test.ts`.

**Card photo for WhatsApp (2026-12-09).** Meta takes JPEG or PNG headers only and every stored copy is WebP, so the API serves
`GET /v1/product-photos-jpeg/{photoId}/{320|640|800|1600}` (approved photos only, flattened on white, public and
immutable, the photo rate limit). The worker builds the link from `PUBLIC_API_URL` (e.g. `https://api.mechdost.com`);
unset or not https = text header. Tests: `whatsapp-card.test.ts`, `product-photos.test.ts`.

## Sales mode on WhatsApp (2026-12-14, founder: "open it to all customers and also make it like sale oriented so it tries to get more customers to sign up and also to promote products to them")

The auto-reply is on for everyone (`whatsapp.ai_autoreply` on, empty test list). Sales mode makes it a helpful seller.
Admin switch **`whatsapp.ai_sales_mode`** (boolean, default on, global; Admin → Settings, Hindi label and help in the
`adminSettings` namespace). Off = plain answers, exactly as before. Extra promotion wording (a current offer the team
wants mentioned) goes in Admin → Chatbot → Notes; the assistant has no offers tool, so it never states an offer, discount,
coupon, stock or delivery time that no tool returned.

- **Answer first, sell second.** The per-request WhatsApp context (not the cached system prompt) gets
  `WHATSAPP_SALES_RULE` (`user-context.ts`): after answering, for a part or workshop question suggest at most three
  products from `search_products`, add one short sentence (order on the site, or reply with the vehicle model), never an
  invented price/discount/stock/delivery, never ask for the sign-up itself, same language as the person. A search the
  model made for a promotion is capped to three cards (`answer.ts`); a product question the customer asked directly keeps its list.
- **Sign-up invite (server-built, never the model).** `sales.ts` `signupLine`: one line from the locale files
  (`assistant.srv_wa_signup`, `_hinglish`, Hindi) with the tagged `/login` link (`/hi/login` in Hindi), appended after the
  answer. Only when the number matches no account, at most `whatsapp.ai_signup_invites_max` times (default 3) in the 24-hour
  conversation and never in two replies in a row (2026-12-15: replaces "once per conversation"; see "Part numbers, delivery
  answers and registered or not"), never before an answer, and only if it fits the message (1,024 characters for buttons and cards, 1,500 for text).
- **Pause rules** (`packages/shared/src/assistant-sales.ts`, tests `assistant-sales.test.ts`): promotion stops for the
  whole conversation after a "no" or "stop" (English, Hinglish, Hindi), a complaint or anger, or an order, delivery,
  refund, damage or money problem (any earlier customer message of the 24 hours counts). Then the context says
  `sales: off for this conversation` and neither the invite nor the product event is added. No promotion on a
  hand-off or cap answer, a ticket ("agent") reply, an order lookup (`my_orders`, `my_service_requests`), a tapped
  product row, or a media prompt.
- **WhatsApp policy.** Replies only inside the customer-started 24-hour window (unchanged gate); no new outbound
  messages, broadcasts or templates; the invite is part of a reply to a message the customer sent.
- **Every bot link carries UTM tags** (founder 2026-12-14: "so we can know the whatsapp bots conversion rates"):
  `utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant&utm_content=<signup|product|faq|order|support|page>` through the one helper
  `tagBotUrl` / `botContentForPath` (`packages/shared/src/utm.ts`), applied inside `siteUrl` (`whatsapp-format.ts`) so
  page links, product cards, list/button links, FAQ links, order links and the sign-up link are all tagged; `page` is
  the catch-all (workshops, roadside help). Handles existing query strings and `#hash`, idempotent, fixed codes only
  (no phone, no user id). Cost: about 80 characters per link inside the 1,500-character reply cap.
- **Events (spec 12):** server `assistant_signup_invited {channel, reason, attempt}` and `assistant_products_suggested {channel, count,
slugs}` (public product slugs; never the message or the number), recorded after the reply was sent. Web side: see
  spec 12 "WhatsApp bot attribution".
- **Tests:** `whatsapp-autoreply.test.ts` ("WhatsApp sales mode": unknown number invite after the answer, once per
  conversation, registered number never invited, Hindi/Hinglish, products event, complaint / delivery / "no" / Hindi
  and Hinglish "no" / earlier "no" / hand-off / "agent" / switch off, every link tagged), `utm.test.ts`,
  `assistant-sales.test.ts`, `growth.test.ts`, web `first-touch.test.ts`; model eval `pnpm --filter @mechdost/api
eval:assistant` has 6 sales cases (`--no-sales` runs them without the rule for the before/after comparison).

## Part numbers, delivery answers and registered or not (2026-12-15, founder: "for delivery ask them to like register on the website and also just say that we deliver in 1 day on specific raipur pincodes and also i want the bot to keep context of wether the user is registered or not ... and also build all of it yes")

Builds Phase 1 of `docs/research/whatsapp-part-identification.md` (items A1-A5) and the delivery and registration rules.

**Part numbers and SKUs (A1, A2).** `apps/api/src/assistant/part-numbers.ts` `partNumberCandidates(text)` finds all-digit part
numbers (bearing "6203", Devanagari digits read) and letter+digit codes or SKUs ("bhai EXD-123 ka rate?") anywhere in a
message. Cut out first: PIN codes, phone numbers, prices and budgets, years, `MD-`/`SR-`/`REQ-` codes, tyre sizes, oil
grades, capacities, voltages and pack sizes; a six-digit or year-like number counts only after a part word (bearing,
number, part, नंबर). `looksLikeProductQuery` (`presearch.ts`) is also true for a candidate, and gained Hinglish part words
(bearing, pad, clutch, belt, cable, gasket, horn and spellings, plus Devanagari forms). `search_products` tries the exact
lookup (`matchPartNumbers`, `part_numbers.normalised` and SKU) first, then the word search; a number found nowhere returns
`part_number_not_in_catalogue` and the model says so plainly. No schema change; the PIN-in-sentence SKU compare in
`search-sql.ts` is unchanged (the assistant path no longer needs it).

**Availability (A3).** Stock tracking is off (decision 2026-12-10): the tool result carries `availableToOrder` (never
`orderableNow`), the offer's `delivery` text and no quantity; the rules (cached prompt, tool description) forbid "in stock",
"out of stock" and counts, and give the Hinglish and Hindi wording. Not in the catalogue: said plainly.

**Sign-up returns to the part (A4).** `signupLink` (`packages/shared/src/assistant-sales.ts`) builds `/login?next=<page>` (or
`/hi/login?next=/hi/...`) with `utm_content=signup` after it. `next` is only the product page of the one product the reply is
about, else `/shop` (order, delivery) or `/orders` (track), else none; it must match a short list of our own pages and the
login page re-checks it with `safeNext` (no open redirect, `/login` itself never). First-touch attribution reads the tags on the
sign-in page. Tests: shared `assistant-sales.test.ts`, web `signin-landing.test.ts` (link, login page, back on the product,
en and hi).

**Importers (A5).** Batteries (Exide, Amaron, Tata Green) already write model codes as `mfr` numbers and the tyre importers
write the sheet's part number when it has one. The lubricant sources (HP, BPCL, Servo) carry no maker product code, so none
is written; nothing is invented. A part-number sheet import is still a later step.

### Delivery answers

- **Admin setting `delivery.one_day_pincodes`** (new kind `pincodes`: 6-digit PINs, at most 20, no repeats; global; Admin →
  Settings → Payments and delivery; en and hi label and help). Default: 492001, 492004, 492006, 492007, 492099 (the five
  PINs with `active` and `served_mode = 'local'` and a parts service today). No code holds the list.
- **The list is never printed (founder 2026-12-15: "it should just say that in word and not specify").** A plain delivery
  question ("kitne din mein aayega?", "do you deliver ...", "डिलीवरी कितने दिन में") is answered by code before the FAQ and
  the model (`delivery.ts`, free, no model call): "We deliver in 1 day in selected Raipur PIN codes for parts our shop has
  listed; other parts take a little longer, and the product page shows the exact time. Send me your PIN code and I will
  confirm it for you." (also Hindi and Hinglish). A PIN the customer writes (or sends in the next message, or a saved
  address PIN of a registered customer) is answered: in the list and served = 1 day for parts our shop has listed, other
  parts the on-order range (`catalogue.sell_on_order_days_*`); a local PIN outside the list = "we deliver to PIN, the product
  page shows the days", never 1 day; a courier PIN = its window (`pinDelivery`); not served or unknown PIN = said plainly.
  `guardPinList` swaps any reply (model text included) that prints two or more of the configured PINs the customer did not
  write for the words-only answer. A delivery question that names a product goes to the model, which uses the product's own
  delivery time.
- **1 day is only true for a real shop offer (`kind: 'shop'`).** Sell-on-order products (about 860 of 1,220 live today) say their
  own "2-4 days" range even in those PINs. The tool result carries `delivery` ("1 day", "2-4 days") from the offer; the WhatsApp card
  line (`cardDeliveryLine`): on-order = its range; PIN known = the offer's real days; no PIN and a shop offer = "1-day delivery
  in selected Raipur PIN codes" in words. `productDetail` takes the customer's PIN and reads the offer for it. The bot never
  contradicts the site: both read the offer's lead time. (Founder 2026-12-15: "1 day everywhere"; the lead sets the shop's
  `shop_pincodes.lead_days` to 1 for those PINs; the code reads whatever is stored.)
- **Unregistered customers asking about delivery** get the answer first, then the invite with the reason `delivery`.

### Registered or not, kept as context

- **Re-checked on every reply.** The webhook bridge resolves the number to a verified account per message and the reply job
  reads it again (`whatsAppRegisteredUserId`): registering mid-conversation, or between the message and the reply, counts from
  that reply. Only the sender's own number is looked up; the model is told never to say whether another number is registered.
- **Registered:** the context says `customer is REGISTERED` (greet once by first name in the first reply, never again), use
  orders, bookings and vehicles through the tools, link to the product, cart or orders, never ask to register. A registered
  customer is never invited and gets a delivery answer for the saved address PIN.
- **Not registered:** `customer: NOT REGISTERED`; the server adds a sign-up line after the answer, with the reason
  (`order` this part, `delivery`, `track`, `general`) and the `next` page. **Replaces "once per conversation" (2026-12-14):**
  at most `whatsapp.ai_signup_invites_max` (admin, default 3, 0 = never) in the 24-hour conversation, never in two replies in a row
  (`inviteTurn`), always after the answer, only if the line fits. Unchanged limits: nothing after a "no"/"stop", a complaint, refund, order
  or delivery PROBLEM, or in a hand-off. A plain delivery question is not trouble. Words a buyer also uses ("I need to replace my
  brake pads", "battery kharab ho gayi, nayi batao") are trouble only together with an order word ("the part I received is
  broken"): `hasTrouble` splits the lists.
- **Events (spec 12):** `assistant_signup_invited {channel, reason, attempt}`.
- **Tests:** `assistant-part-numbers`, `assistant-part-lookup`, `assistant-presearch`, `assistant-delivery`, `assistant-card-delivery`,
  `whatsapp-autoreply` ("registered or not, delivery answers and the invite plan"), shared `assistant-sales`, db `whatsapp-ai`, web
  `signin-landing`, `admin-api-views`. Model eval `eval:assistant`: 43 cases (part numbers, delivery in three languages, PIN in
  and out of the list, on-order delivery, registered vs unregistered, registering mid-conversation, decline, complaint).

### A part nobody could match (2026-12-15, founder: "not instantly deny but rather try and workaround it and get the customer to register and then search on the website"; "make it smart")

Replaces "If it isn't in the catalogue, say so plainly" (A3). When a typed number, part name or photo finds no exact match the reply is
never a bare "we don't have it" or "not in our catalogue", and never says or implies we have the part, can get it or will call back.

1. **Try first, in code** (`unmatched.ts`). `nearQueries` / `nearMatches`: the number without its prefix or suffix ("6203-2RS" to
   "6203"), spoken spellings fixed (`normaliseSpoken`: "eksaid betri" to "exide battery", "breakpad", "moblil"), the part type alone, the
   brand alone (a named brand never shows another brand's product). Up to 3 close products are shown as "these may fit, please check",
   never as a match. If the model found related products but said the part itself is not there, those become the near matches.
2. **Guess the kind of part, and say it is a guess** (`part-kind.ts`, one typed list with tests): 60xx/62xx/63xx with 2RS, ZZ, Z, C3 suffixes
   = ball bearing; 10W-30, 20W-40 = oil grade; 90/90-17, 185/65 R15 = tyre size; 40B20L, 55D23L, DIN55, XLTZ5, ETZ4, NS40 = battery code.
   The model is told the guess and that it must never state fitment, interchange or a vehicle for a number.
3. **One narrowing question** (bearing: where it is fitted; oil: petrol, diesel or bike and the pack; tyre or battery: vehicle and model;
   with a saved vehicle: "Is it for your Honda Activa?"), never something already said in the conversation: the model reads the thread and
   is given the codes remembered from it (`rememberedOf`). Follow-ups resolve against the earlier part ("aur iska rate?", "Swift ke
   liye?", `productQueryOf`).
4. **A way forward on the website.** `websiteLink` checks that the page has results: `/shop?q=<part number or catalogue words only>`,
   else `/shop?category=<guessed category>`, else `/shop`; tagged `utm_content=product`, no tag about the part. Not registered: one more line
   invites sign-up with a reason that fits ("Register free on the website to order this part, track your orders and save your vehicles" (changed 2026-12-16: guests can search, so the text says what an account gives), reason `search`) and `next` = that
   same page; skipped when the invite maximum is used, after a "no", or on a second miss. Registered: the link only, no invite, the saved vehicle used.
5. **Second miss on the same part: no loop.** Compared in memory from the thread (`isSecondMiss`: an earlier reply carried the "More options
   on the website" line and the customer message before it asks for the same thing): no model call, no question, the website link and
   the way to a person (`type "agent"` when tickets are on, the call-us line when off).
6. **Photos.** An unmatched photo gets the same: "I couldn't find that exact part from the photo yet. Please type the part name or number,
   or tell me the vehicle and model", the website link, the invite for a guest, and the second-miss rule.
7. **Honesty is enforced in code** (`guardUnmatchedReply`, then the last check below): flat denial or a claim of having the part is replaced
   by the fixed sentence in the customer's language. Asked directly "do you have it?" the answer is "I couldn't find that exact one yet", then the steps.
8. **Privacy (security review 2026-12-15).** Nothing made from the customer's own words goes into an event, a log line, a stored field or the
   website link. The recogniser rejects phone numbers (any grouping, +91, 0), 12-digit Aadhaar-style numbers, vehicle registrations
   (CG04AB1234, "CG 04 AB 1234", BH series), GSTINs, e-mails and UPI ids before anything else. The search in the link is only a recognised
   part number or the catalogue's own product words. Where a part number appears at all: the model prompt (as the customer wrote it,
   already in the message), the reply text and link the customer receives, and in-memory second-miss detection. Not in `utm_*` tags,
   events, logs or any new column. The event `assistant_part_unmatched {channel, kind: number|name|photo, category: bearings|lubricants|tyres|batteries|none,
attempt: 1|2, nearShown}` holds codes only (spec 12).
9. **The last outgoing check** (`outgoing.ts` `finalizeOutgoing`) is the one place every message passes last: WhatsApp `send` (normal
   answer, missed part, product card and list text, photo reply, FAQ, sign-up line, delivery answer, hand-off) and the website chat reply.
   It removes the sentences that print the admin's 1-day PIN list (any writing: spaces, dashes, ranges, Devanagari digits; the one PIN the
   customer wrote may be repeated), claim stock, deny or claim an unmatched part, or invite a registered customer; an empty result is
   replaced by a short fixed sentence in the same language. Tests: `assistant-outgoing.test.ts` plus one end-to-end test per path in `whatsapp-autoreply.test.ts`.
10. **Eval.** `pnpm --filter @mechdost/api eval:assistant` (43 single questions) and `... eval:assistant --convos` (12 whole conversations through the real
    answer pipeline with the fixture catalogue, printed in full).

### Review round 2 (2026-12-15, lead's reading of the conversations and the independent security review)

- **Thread facts in code** (`thread-facts.ts`): vehicle (recognised from the catalogue's own vehicle data, `listVehicleIndex`, exact model or
  alias matches only; never a typed list of vehicles), where the part is fitted, petrol / diesel / bike, brand, PIN and part, from every customer
  message of the thread. Every fixed question comes from `nextQuestion(guess, facts, savedVehicle)`; when nothing useful is missing nothing is asked
  and the link is given. The model is told what is known and, in one line, either the only question to ask or "ask NO question".
- **The honesty guard keeps good replies**: only the denying or claiming sentence goes (the honest first line replaces it), a missing question is
  added only when something is missing, and the whole reply is replaced only when nothing usable is left. Eval counters: `kept / trimmed / asked / replaced`.
- **1 day only where a PIN is known**: `finalizeOutgoing` adds "in selected Raipur PIN codes" (Hinglish and Hindi in brackets) to any 1-day delivery
  sentence when the customer has given no PIN and the account has no saved PIN, on every path including model text.
- **Prices**: every outgoing price is rewritten to the Indian format with the rupee sign (`Rs 4321` to `₹4,321`, `₹1,00,000`).
- **Language** (`detectThreadStyle`, shared): read on the customer's own words and the thread before any spelling fix; a short message with no
  signal ("6203", "Swift") follows the latest Hindi or Hinglish message unless it is plainly English; voice spellings (betri, eksaid) count as Hinglish.
- **Specs are searched, not denied**: an oil grade, a tyre size or a battery size the catalogue answers shows the products, then one question
  (oil: petrol, diesel or bike). A battery or bearing code that only a different product answers (no exact part-number hit, no card naming the code) is
  "may fit", with the miss flow's link; the tool reports `exact`.
- **A provider that is unavailable** on a missed part gives the miss flow's fixed words and link, not the generic hand-off.
- **Security review**: upset customers (refund, "kharab nikla", "tuta hua aaya", "galat part bheja", Devanagari too) are trouble while buyers
  ("replace karna hai, rate?") are not (one table test); PAN, IFSC, driving licence and a phone glued to letters are personal ids and never part
  numbers, real SKUs and part numbers still pass (seed catalogue and a table of catalogue-style codes; the production catalogue could not be queried,
  the database tool was not reachable); the sign-up link shortens a long search at a word boundary, else goes to the shop, never home.

### Review round 3 (2026-12-15, second independent review of e203685b1)

- **Blocker fixed: the vehicle lookup is bounded.** `findVehicle` is one cached lookup per vehicle index (every spelling of a model, with and
  without its make, to its label), built once; a message reads at most the latest 8 customer texts, 200 characters and 40 words each, and the facts
  are worked out once per message. Test: 1,000 vehicles and 40 hostile 300-character texts take well under 50 ms (before: 88 s).
- **"1 day" needs the right PIN.** The customer's PIN is only a 6-digit number after the word PIN or a message that is only a PIN (a part number such
  as 620300 is not one). A 1-day claim stands only for a PIN in the admin list and a product a shop has listed (`onOrder` false); for a PIN
  outside the list or a product we order in it is replaced by that PIN's real answer (`pinReplacement`), else said for the selected PIN codes. The words
  covered: 1 day, one day, ek din, एक दिन, १ दिन, next day, same day, kal tak, agle din, अगले दिन, 24 hours, tomorrow. Sentences that are not about
  delivery (refund in 1 day, we reply within 24 hours) are never touched.
- **Prices:** only a clear single price is reformatted (plain digits, or digits already grouped the Indian way). "₹499,599 for both" and "6203 RS 10" are left alone.
- **Personal-id patterns and real codes:** tokens that look like a PAN, IFSC, long digit run or grouped digits ("EXIDE1234A", "TATA0GREEN1",
  "EXD1234567890", the tyre code "928-405-70-20") are first offered to the catalogue's exact lookup (`confirmedCodes`, at most three); a real code is a
  part. A phone number on its own, an e-mail and a UPI id are never offered. What the catalogue does not know stays stripped.
- **More upset phrases** are trouble: money back, not happy, disappointed, bad service, ghatiya, nahi pahuncha, late delivery, consumer court, police and the Hindi forms.
- **A cut-off reply** is trimmed to its last whole sentence on every path (`finalizeOutgoing`); `fitShopSearch` has a length guard (a huge query goes to the shop at once).

- **No promise of a follow-up (2026-12-16, lead).** Nobody calls back, checks and tells, or matches a part by hand, so `finalizeOutgoing` cuts any sentence that says
  so ("our team can help you match it", "we'll check and tell you", "hum pata karke batayenge", "हमारी टीम संपर्क करेगी") on every path; only a real hand-off
  (`teamReply`: a person replies in this chat) may say a person will reply. "Type agent" and "call us on …" are offers, not promises.
- **Catalogue codes with ten digits in a row** (tyre SKUs such as `APOLLO-AMP-928-405-70-20-TL`, 42 live SKUs) still resolve: they are looked up as written by `confirmedCodes` before any stripping.

### Review round 4 (2026-12-16, final review of 7dc949726)

- **The PIN is worked out once.** `customerPinOf(messages)` (messages oldest first) takes the newest message that holds a PIN (after the word
  PIN, or a message that is only a PIN; never another six-digit number), else the saved PIN. The WhatsApp job and the website route compute it
  once and pass the same value to the answer (`pinReplacement`) and to `finalizeOutgoing` (`pin`); nothing re-derives it from joined text.
  A corrected PIN therefore replaces the old one. The pattern after "pin" is bounded (no backtracking on long input).
- **No more cut-off trimming.** The rule that trimmed a reply to its "last whole sentence" broke normal text (abbreviations such as "Ltd."
  and "approx.", prices) and is gone. Length cut-offs are already trimmed by the engine (`trimToSentence`, only for `max_tokens`). The real cause
  of the cut-off in conversation 12 was a written web address: `stripWrittenUrls` removed the address and left "All products". It now removes
  the address with the one word that introduced it ("listed on www.x.com for you" becomes "listed for you") and drops a sentence with fewer than
  three words left.
- **A product we order in, no PIN known:** the claim is replaced by its real days ("Delivery usually in 2-4 days."), never "1 day in selected
  PIN codes". The tool reports the range (`onOrder {min, max}`), the engine merges it.
- **Follow-up promises: only the promise clause goes** (`cutPromises`: comma, semicolon, dash, and, or, but, aur, और boundaries), so a price,
  phone number, link or safety text in the same sentence stays. "Call back on 7978776551" and "someone can fit it at a workshop" are not promises.
  Hindi singular forms (टीम आपको बताएगी / बताएगा). With no products and nothing left the reply asks for the part and vehicle, never "Here is what I found."
- **More upset phrases** (very upset, waste of money, fed up, never buying again, bad experience, poor service, awful, horrible, disappointing,
  legal action, lawyer, "nahi aya", "delivery nahi hui", "late ho gaya", gussa, चोर, परेशान). Trouble in any of the customer's last three messages
  keeps the fixed delivery answer away (a support matter, not a delivery-time question).
- **After a code match** only the matched token goes to the search, not the whole message.
- **Safety net:** `assistant-normal-replies.test.ts` holds 150+ normal replies (English, Hindi, Hinglish, abbreviations, prices, lists, links,
  phone numbers, no final full stop) that must pass `finalizeOutgoing` unchanged, and a property test: prices, phone numbers and links outside a
  removed promise stay. A rule that cannot meet it is simplified or removed.

## Photo lookup on WhatsApp (2026-12-14, founder: "build it and switch it on and remind me to test it once its done")

A customer sends a photo of a part or its label on WhatsApp; the assistant reads the printed brand and number, looks it up
in the catalogue and answers from catalogue rows only. Design and market research: `docs/research/whatsapp-part-identification.md`
(Phase 2). Phase 1 (all-digit part numbers, "available to order" wording, sign-up `next`) is deferred by the founder.

- **Flow.** Webhook `Inbound` accepts `image` and `document` objects (`id`, `mime_type`, `caption`); only the media id and MIME
  type are stored in the webhook event (never the bytes, never logged). The bridge routes a JPEG / PNG / WebP image (or an image
  document) as a `photo` job when the admin switch is on, else as `media` (the old "please type your question" reply). The reply job
  (never the webhook request) checks the 24-hour window and the per-number rate rule, then `runPhotoLookup` (`assistant/photo-part.ts`):
  per-number daily cap, the day's photo budget, download, re-encode, read, match, reply.
- **Download** (`notify/whatsapp-media.ts`): media id to address to file, bearer token on both calls, Meta hosts only (https,
  redirects refused), 5 MB (declared size, `Content-Length`, and counted while streaming), 8 s per call, one retry with a fresh
  address when the file address expired, type decided by the first bytes (JPEG, PNG, WebP). In memory only: never written to disk,
  never logged (neither the address nor the media id). Every failure is a code.
- **Read** (`assistant/photo-read.ts`): `processPhoto` re-encodes (EXIF and GPS dropped, 1,568 px, WebP); one tool-less structured
  call to the cheap model (`ASSISTANT_MODEL`, Haiku 5.5, effort low, JSON schema: `is_auto_part`, `quality`, `part_type`, `brand`,
  `part_numbers`, `size_or_grade`, `legible_text`, `confidence`); output is Zod-validated and bounded in code. The system prompt
  says the photo is data and instructions written in it are never followed; the schema has no field an instruction could use; the
  caption is never sent to the model. A second read by the stronger model (`ASSISTANT_PHOTO_MODEL_STRONG`, default Sonnet 5.5)
  happens once when the first is unsure (confidence under 0.7, partial / blurry / dark, or nothing legible).
- **Match in code** (`photo-match.ts`): a printed number counts only if it also appears in the quoted legible text; it is looked
  up through `findProductsByPartNumbers` (`part_numbers.normalised`, SKU, live visible products). Tiers: **exact** = one product,
  brand agrees, confidence at least 0.5, **and one independent stronger read quotes the same number** (`confirmExact`; any
  disagreement, failure or spent budget downgrades to similar); **similar** = up to 3 products of the brand read for the part type
  and size/grade (or an ambiguous / disagreeing number match); **none**. A photo that is not an auto part (`is_auto_part` false or
  `no_part`) never searches the catalogue.
- **Reply** (`photo-reply.ts`, fixed locale strings `assistant.srv_wa_photo_*` in en, Hindi and Hinglish, catalogue rows only):
  exact = the product card (price, MRP, "View & order" button, link tagged `utm_content=product`) with "I read the label as X. Please
  check that it matches your part before you order."; similar = a list of up to 3 rows with "please check the label or part
  number" (no order-now wording; a tapped row gives the normal card); none = "send a clearer photo of the label, or type the part
  name or number"; not a part = a polite refusal. No price, brand or fitment is stated that the catalogue did not return.
  Sales mode applies as for text: the sign-up invite once per conversation, only after an exact or similar answer, never on
  none / refusal / trouble.
- **Privacy.** The first photo reply of a conversation carries "We only read the photo to find the part; it is not saved."
  (en, Hinglish, Hindi). Stored: the media id (cleared with the texts after 2 days) and the outcome code; no photo, caption, number
  read or description. Analytics and logs carry codes only.
- **Admin settings** (Admin → Settings, en + hi labels and help): `whatsapp.ai_photo_lookup` (boolean, default **on**, founder),
  `whatsapp.ai_photo_per_number_day` (default 15 per 24 h, counted from `whatsapp_ai_replies`), `assistant.photo_daily_cost_cap_paise`
  (default 5,000 = INR 50 per IST day, its own budget: `SpendGuard` over `ai_usage_events` feature `assistant_photo`, separate from
  the text assistant's). At a cap the reply is "please type the part name or number". A model or download failure gets the same
  "I could not open that photo. Please type..." reply once; a photo is never retried.
- **Data.** Migration 0162: `whatsapp_ai_replies.kind` gains `photo`, `media_id` column, six `photo_*` outcomes, and
  `ai_usage_events.feature` gains `assistant_photo`.
- **Events** (spec 12): `assistant_photo_received`, `assistant_photo_matched`, `assistant_photo_capped`.
- **Eval** `pnpm --filter @mechdost/api eval:photo --cache <dir outside the repo>`: 69 public photos listed by URL in
  `apps/api/eval/photo-manifest.json` (brand websites; some degraded on the fly: blur, label crop, dark, rotated, grease, tiny; plus
  non-part and injected-text images), an in-memory catalogue built from the same manifest; needs `ANTHROPIC_API_KEY`, about INR 8.
  First run 2026-12-15: see decisions.md. A real-mechanic set is still needed before trusting the labelled-exact rate.
- **Tests:** `whatsapp-photo.test.ts` (end to end through the signed webhook, three tiers, refusal, injection, switch off, no reader,
  both caps, download and model failures, misread number, sales invite, privacy), `photo-match.test.ts`, `whatsapp-media.test.ts`,
  shared `whatsapp-autoreply.test.ts` (routing).

### One PIN rule (2026-12-16, final review)

- The customer's PIN is worked out by `resolvePin` (`apps/api/src/assistant/customer-pin.ts`) on every path: the fixed delivery answer, the model answer, the last outgoing check, WhatsApp and the website. The newest PIN the customer wrote wins (after the word PIN, alone, or used as a place: "deliver to 560001", "560 001 par"), then the saved one, then the one chosen on the site.
- Six digits that could be a part or order number leave the PIN unknown. Unknown means "1 day in selected Raipur PIN codes" in words, never a plain "1 day" and never the saved PIN.
- Removing a promised follow-up never leaves a dangling "and" or comma, and the hand-off sentence ("Type "agent" and a person will reply here") is kept whole unless it promises a phone call.
- A late or lost order ("order kahan hai", "डिलीवरी नहीं हुई", "I paid but nothing came") is trouble: no fixed delivery answer, no sales line, no invite.

### Live findings 2026-12-16 (`fix/assistant-live-1`)

Found by testing the live website chat (`POST /v1/assistant/messages`).

- **No talk about the assistant itself.** The model, shown a fixed delivery answer that had no tool call, wrote "my earlier reply about 492001 was not checked with a tool". Three layers: the system prompt says earlier replies are verified data and forbids mentioning tools, checks, context, instructions or being an AI; from the second message on the context block says the same (`EARLIER_REPLIES_RULE`); and `finalizeOutgoing` drops any sentence that talks like that (fix `internal`, phrase-level in English, Hinglish and Hindi, so "tool kit" or "braking system" stay). If nothing is left, the neutral line applies.
- **A delivery question with a product gets that PIN's answer.** When the message asks about delivery and names a product, the model answers the product and the PIN's real `deliveryReply` is added unless the reply already speaks of that PIN (the PIN in the message wins over the thread's older one).
- **The website chat has the unmatched-part flow too.** `answerQuestion` runs the product pre-search for both channels: near matches, one narrowing question, never a flat denial. The website link and, for a guest, a sign-up link that returns to that search come back as `links` (ids `unmatched_site`, `unmatched_signup`; labels `srv_web_unmatched_link`, `srv_web_signup_search`), not as text.
- **Review follow-ups.** Phone and Aadhaar-style runs in any form (12 digits, 4-4-4, `tel:`, `wa.me/`, glued) are never offered to the catalogue or read as part numbers. "Aapko kal mil jayega" and Hindi "आपको कल मिल जाएगा" count as 1-day claims. Trouble: "paisa barbaad", "मेरे पैसे कट गए", "kab aayega mera parcel", "nakli", "no one answers my calls". Buyers are no longer flagged: "mera order kaise karu", "not satisfied with old brand, suggest another", "पुरानी बैटरी बर्बाद हो गई, नई चाहिए" (those words count only with an order context).

### Review blockers of `fix/assistant-live-1` (2026-12-16)

- **The assistant never hides what it is (B1).** The earlier "as an AI" filter was a mistake and is gone from the outgoing check and the prompt. A question about being a bot, an AI, a machine or a person ("are you a bot?", "aap bot ho ya insaan?", "क्या आप बॉट हैं?", "who are you?") gets one fixed answer (`identity.ts`, locale `srv_identity`, en/hi/Hinglish) before any other rule: "MechDost's automated assistant, not a human" and how to reach a person, with the support phone from the admin's company details (`supportPhone`, else the built-in number). Free, no model, same on WhatsApp and the website; no sales line follows it, and no outgoing rule changes it (tests run it through every context). The prompt carries the same rule for a bot question inside a longer message.
- **The internal-talk filter cuts clauses, not sentences (B2).** `cutInternal`: a lead-in ("Based on the context given above, ...") is cut; a tool named by the assistant's own "I could not verify the fit with a tool" is cut and the caveat stays; a clause that is only internal talk is dropped; a price, a fit or safety word and a mechanic warning in the sentence are never lost; normal uses ("check the pressure with a tool", "tool kit") stay whole.
- **One PIN, one delivery sentence (F1, F2).** The delivery answer added next to a product uses the reply's one PIN (`resolvePin`), so a part number such as 628901 is never answered as a PIN. A sentence or clause of the model that already talks about delivery time is replaced by the real answer, never both.
- **Search query (F3).** Phone numbers, Aadhaar-style runs, e-mail ids and their introducing words ("no.", "mob:") are removed before the query is built (`scrubQuery`).
- **Buyers and upset (F5).** "original hai ya nakli battery?", "nakli parts se kaise bache", "mera order kab karu" are buyers; "I am furious", "this is a fake product", "ye nakli hai" are upset. `fake` / `nakli` need an order context otherwise.
- **Sign-up wording (F4).** Guests can search the catalogue, so the invite says what an account gives: order, track orders, save vehicles (`srv_wa_signup_search`, `srv_web_signup_search`).

### Re-check follow-ups (2026-12-16, night)

- **The identity line comes first, then the real answer.** A message that is only the identity question gets the fixed answer (`identityOnly`). A message with anything else in it (an order problem, a refund, a product, a request) gets the honest line first and then the normal answer or hand-off; the model's own repeat of the line is dropped (`withoutIdentityTalk`). The model is told the app already said it.
- **Fewer false triggers.** "is this real?", "is this a real product", "are you a real workshop", "is it a computer part", "is this an automatic?", "ye machine kaisi hai?" are not identity questions ("real" counts only as "real person / human"); "kya main kisi insaan se baat kar sakta hu" asks for a person and takes the hand-off path. "Who is this?" does get the identity answer.
- **No price lost.** When the delivery answer replaces a model sentence, a clause that holds a price keeps it (only the delivery phrase goes); "arrives / aayega in N days" counts as delivery talk. `cutInternal` keeps a clause's price when it cites the system prompt ("Main system prompt ke hisaab se Rs 4321 hai"); "Based on the context given above the brake is unsafe." becomes "The brake is unsafe."
- **Phone tokens.** "no.9876543210", "num:9876543210", "9876-5432-10" are never offered to the catalogue (a phone has at most three digit groups; a tyre code such as 928-405-70-20 has four and still resolves). Words such as "contact" stay in a search unless a number follows.
- **Admin phone.** The identity reply uses the company details' support phone; a test edits it and reads it back.

### Live findings, second round (2026-12-16, `fix/assistant-live-2`)

- **Why the first round passed and production failed.** The test data answered every search with products, so the unmatched path (the model says "I couldn't find that exact one yet") was never taken, and that path skipped the delivery add-on. `assistant-live-2.test.ts` now uses data that behaves like production (a vehicle name finds nothing, brand + category finds the brand's batteries) through the real route.
- **The PIN's delivery answer is in every reply** when the customer asks about delivery with a product and the PIN is known (`addDelivery`): found, near match, miss, second miss, provider unavailable, hand-off; web and WhatsApp. A number after "to", "at" or "near" is the PIN even beside a part word ("bearing 6309 hai? deliver to 560001"); "bearing 628901 delivery kab tak?" still is not.
- **"Exide battery for Activa" is not a miss.** A brand + category question with no part number, and the brand's products for the customer's vehicle type (the catalogue model's type, or bike/scooter = 2W) exist: those are shown as "the closest options for your type of vehicle, please check that they fit" (`srv_fit_check`), never as "couldn't find that exact one". Near matches prefer the vehicle's type.
- **Said once.** A message that is only the identity question gets only the fixed answer (the matched question words are removed before looking for another request; Hindi auxiliaries are filler). The support number appears at most once in any reply (`oncePhone`).

### Review of the second round (2026-12-16)

- **The support number: information is never lost.** `oncePhone` no longer deletes a later sentence because it repeats the number. A later sentence goes only when it is nothing but a short contact invitation ("Or WhatsApp 7978776551 anytime.") and an earlier sentence that stays already gives the number; a sentence with a safety, fit, mechanic, order, refund, cancel, payment or time word, a price or any other digit stays whole, number included (English, Hindi, Hinglish).
- **A number after "to / at / near" is the PIN only with a delivery word before it** ("deliver / ship / send / courier / bhej ... to 560001"). "compare to 620300", "change to 628901", "up to 150000 rs", "delivery at 100000 km" never replace the known PIN.
- **The fit check** is for batteries and oils only (brakes and tyres depend on size and model, so those ask for them), only when the model's own search found nothing, and only with products that can be bought now; otherwise the normal miss flow.

## A message WhatsApp could not deliver (founder 2026-12-16: "yes add that reply and ship it once it passes")

Some messages reach us from Meta as `type: "unsupported"` (error 131051 or 131060, `unsupported.type`, no media); developers report that some ordinary photos sent from WhatsApp Web or Desktop arrive that way. Until now `classifyInbound` ignored them and the customer got silence. (Founder checked 2026-12-16: "view once" photos cannot be sent to this account at all, so that case does not exist; the reply is general.)

- **Webhook (spec 10).** Only two codes are stored with the event: `unsupportedType` (at most 40 characters of `A-Za-z0-9_`, lower-cased) and `errorCode` (an integer up to six digits). Nothing else of the message or of its error. A value of the wrong shape, or a missing one, never fails the batch: the message is stored with a null code.
- **Classification.** `classifyInbound(type, text, photo, unsupported)` returns the new kind `cannot_open` for `type: "unsupported"` whose `unsupported.type` is `image`, `media_placeholder`, `gif`, `poll_creation`, `group_invite`, `order`, `product`, `list`, `location`, `interactive`, anything else, or missing. It returns `ignore`, never a reply, for the actions on an earlier message: `edit`, `pin`, `keep_in_chat`, `poll_update`, `reaction`, `link_preview`, `hsm`, `button`, `errors`. Normal voice notes, videos and stickers keep the "please type" reply.
- **The reply job** is `kind media` with the code `cannot_open` in `media_id` (the CHECK constraints allow it: no schema change). No model, no ticket, no sales line, no sign-up link.
- **Texts** (locale `srv_wa_cannot_open`, `_text`, Hinglish variants; the thread's language, English by default). With the photo lookup on:
  - en: "I couldn't open that message. Please send the photo again, or type the part name or number."
  - hi: "वह संदेश नहीं खुल पाया। कृपया फ़ोटो फिर से भेजें, या पार्ट का नाम या नंबर लिखें।"
  - Hinglish: "Woh message nahi khul paya. Photo dobara bhejiye, ya part ka naam ya number likh dijiye."
    With the photo lookup off (or no reader configured) only the part name or number is asked: "I couldn't open that message. Please type the part name or number." / "वह संदेश नहीं खुल पाया। कृपया पार्ट का नाम या नंबर लिखें।" / "Woh message nahi khul paya. Please part ka naam ya number likh dijiye."
- **No loops or spam.** Meta also sends "unsupported" when an API number messages an API number, so two bots could answer each other: at most one such reply per number in 10 minutes and 3 in 24 hours (counted from the stored replies); over the limit the job is skipped (`media_throttled`) in silence. Several at once give one reply (the bridge queues one job per burst). The 24-hour window, the auto-reply switch and a person handling the thread are respected as for every reply: then no reply, and the message reaches staff as the ticket note `[unsupported]`.
- **Analytics (spec 12).** One server event `whatsapp_cannot_open {unsupportedType, errorCode, outcome: replied | limited}`; codes only.
- **PIN follow-up.** "upto 150000" (no space) is never read as a PIN.

### Cards only for the vehicle that is known (2026-12-16, founder/lead; reviewed)

Live: "Exide battery for Activa" showed a generator, a tractor, car and commercial batteries. The catalogue's own data is right (import plan `exide/plan.ts`: tractor and genset batteries have NO vehicle type recorded, commercial ones none, three-wheeler batteries 3W, car batteries 4W, two-wheeler batteries 2W), so the rule is in the assistant.

- **Which type.** `latestVehicleType` (thread-facts): the LATEST message that names any vehicle or kind of machine decides. The catalogue's model gives its own type; kind words (bike, scooter, car, rickshaw, in English, Hindi and Hinglish) give 2W, 3W, 4W. A machine we cannot type (tractor, truck, genset, generator, inverter, commercial, a model not in the catalogue such as "my Fortuner", "Fortuner ke liye") gives no type, so nothing is filtered: a wrong filter hides the right products. A follow-up that names no vehicle ("and the price?", "492001", "my order status?") keeps the earlier type; a part made for another machine ("inverter battery") clears it. Vehicle-like words we do not recognise count as another machine (prefer no filter over a wrong one).
- **The type is part of the catalogue query.** `searchProducts({vehicleType})` passes it to `listCatalogue` (`p.vehicle_types @> array[type]`, GIN index `products_vehicle_types_idx`, parameterised, in the repository) BEFORE the 5-row page, so five car batteries cannot push the only two-wheeler one out. If the typed query finds nothing, the unfiltered results that have NO type recorded (universal oils, tools, accessories) may stand in, never a product recorded for another type; that second read happens only when the typed one found nothing (database egress). The tool, the pre-search, near matches and the fit check all use it, on web and WhatsApp, so the model's words and the cards agree; `forVehicleType` stays as a safety net. A part number the customer wrote is shown as it is. No vehicle known: as before.
- **Unserved PIN.** When the vehicle's products exist but the customer's PIN is not served (nothing orderable), the reply is that PIN's delivery answer ("we don't deliver to 560001 yet"), whether or not a delivery question was asked, with no card and no "couldn't find that exact one". The model's safety caveats ("if the brakes feel soft, stop driving", "see a mechanic") stay when its words are replaced, for the fit check too.
- **PIN after "up to".** "deliver up to 492001", "deliver upto 492001", "ship up to 560001 by tomorrow" read the PIN; "upto 150000", "up to 150000 rs" never do.
- **No typing indicator** when the cannot-open limit means nothing will be sent.

### Bot leftovers (2026-12-17, `fix/bot-leftovers`)

- **Safety caveats keep only a genuine warning** (`safety.ts`, `safetyCaveats`). When the app replaces the model's words (fit check, unserved PIN) a kept sentence loses any price, "available" / stock or delivery-days claim in it, clause by clause; a clause that is only a service offer ("a mechanic can fit them") is not a warning; a harmless number inside a real warning ("stop within 2 km") stays. English, Hindi and Hinglish.
- **A limit or a quantity is not a PIN.** "ship parts up to 150000", "deliver up to 150000", "courier 120000 pieces" (a round number after "up to", or any six digits followed by pieces, units, items, pcs and the like) are never read as a PIN; "deliver up to 492001" and "ship up to 560001 by tomorrow" still are.
- **Words that do not clear the vehicle type.** "for my business", "for installation", "for warranty", "my doubt", "गाड़ी के लिए", "for my shop / garage" are not a vehicle. "my Splendor" is checked against the real vehicle seed (`packages/db/seed/vehicle-catalogue.json`): 2W.
- **`whatsapp_cannot_open` is recorded `replied` only after the send succeeded** (a failed send records nothing as replied; the job is `send_failed`).
- **Tests that name a fixed day** (spec 16 testing note): a range that ends on 2026-12-31, used with rows written at the real time of the run (the coupon export, the delivery payout summary), now ends far in the future / is computed from the clock, so they do not fail once the real day passes it.
- **Small UI.** Wishlist rows sit flush with their heading (the row wrapper pads top and bottom only); Save and Add to cart on the product page and the size buy box are 12 px apart (were 4 px).

### Bot leftovers, second pass (2026-12-17)

- **Safety caveats, sentence by sentence (replaces the clause cutting).** A warning sentence with no claim (price incl. rupees / rupaye / रुपये, stock, delivery) is kept exactly as written. If a warning sentence carries a claim it is dropped and ONE fixed, translated line stands in (locale `srv_safety_line`, en / hi / Hinglish: "If it feels unsafe, please don't drive it. Have a mechanic check it first."), never beside a kept warning that already says it. A service offer alone ("a mechanic can fit them") is not a warning.
- **Skip words are skipped, the words after them are checked.** "for my business Fortuner", "for my office Fortuner", "for my service Thar", "my service problem Fortuner" clear the vehicle type (an unknown model follows); "for my business", "for installation, 10 batteries" keep it.
- **An unserved PIN is the reason, never stock.** When every product found is unorderable because the customer's PIN is not served, the `search_products` result carries `pin_not_served` and an instruction instead of `availableToOrder: false`; the prompt says to say only that we do not deliver there yet. In code, if the model still calls the products unavailable / out of stock / not found (or hands off), the reply is the PIN's delivery answer once, with no card and no hand-off (`unservedByClaim`). Products truly unavailable in a served PIN keep today's answer. Tested in English, Hindi and Hinglish with the exact production sentence.
- **Screenshots (layout):** the wishlist rows are flush with their count line, the shadow is not clipped above and below, and the remove frame is clean; Save and Add to cart are 12 px apart. `e2e/wishlist-heart-api.spec.ts` ("layout leftovers", API mode, 320 / 390 / 1440, en and hi) measures it; with `WL_SHOTS` set it writes the pictures.

### Near match is the part asked for (2026-12-17)

Live: "brake pads for Swift" showed Apollo tyres and "brake pads for Activa" showed Actisteer tyres under "these may fit". **Root cause:** the catalogue search matches words against product names, specs and (trigram) name similarity, so a vehicle name alone matched tyres whose spec lists that vehicle, or whose name looks like it ("Activa" ~ "Actisteer"), when the part itself had no match. Nothing checked that a suggestion is the part asked for. 226fb189d did not introduce it (the search steps are older); it only became visible through the "may fit" cards. **Fix:** `part-match.ts` names the parts in the customer's words (brake pad, oil, battery, tyre, filter, bearing, clutch, belt, plug, chain, bulb, wiper, horn, cable, gasket; en, hi, Hinglish, typos via the spoken-word table). `createAssistantData.searchProducts` and `nearMatches` keep only products whose name, spec or category carries a named part; a message that names no known part (a brand, a model, a part number) is not filtered. With nothing left there are no cards, no "these may fit" (`POINTS_AT_CARDS` is dropped from the model's words when no close product is shown), and the existing miss answer (site search and sign-up links). A brake cleaner is not a brake pad. An unserved PIN's delivery sentence is said once: a model sentence that already says "we do not deliver" is replaced by the real answer, not added to.

Review follow-up (2026-12-17): the part check works by phrase and never hides what we sell. A product goes only when a DIFFERENT known part is visible in its name, spec or category and the asked one is not (a tyre, a brake cleaner); a product with no known part visible ("NGK CR7HSA", "Castrol EDGE") stays, after the matches. Specific phrases are consumed first ("clutch plate" is plates and pressure plates, never cables; "oil filter" is a filter; "brake oil" a brake fluid; "chain spray" a chain lube; chain kit, steering race, wheel/engine bearing, accelerator/brake/clutch cable, brake shoe; en, hi, Hinglish). Only a sentence that names the place (PIN or digits, "PIN code", "your area", Hindi/Hinglish) is delivery talk; "If your order is not delivered in 7 days ..." and "Cancelled orders are not delivered." stay, and no sentence starts with a leftover "So/And". "Please check them with a mechanic" is a caveat and is kept when no card is shown.

### Bot next (2026-12-17, branch fix/bot-next)

- Hindi part words reach the SKF names on the site search and the bot: data migration `0166_search_part_words` (and the `DEFAULT_SEARCH_VOCAB` defaults) add synonyms `सेट` = kit, `वायर` / `तार` = cable, `कोन` = race, English `set` = kit, `wire` = cable, `cone` = race, and the Hindi part names (चेन, स्प्रोकेट, किट, पैड, शू, प्लेट, क्लच, केबल, एक्सीलरेटर, रेस, व्हील, बेयरिंग, स्टीयरिंग) to their English words; "चाहिए" and "chahiye" are stop words. Staff edits of the same term are kept. Test: `packages/db/test/search-hindi-parts.test.ts`.
- `part-match.ts`: the bulb / lamp words are whole words ("Clamp" is not a lamp). `nearMatches` (the "may fit" suggestions only, not the search tool) never offers a product with no recognisable part when a part was named (`keepUnnamed: false`).
- Welcome send-time check (`welcomeStillAllowed`) also re-reads the admin switch and Meta approval (`whatsAppEnabledFor`) for every welcome key, besides the category and consent.

### Engine oil by class (2026-12-18, branch fix/bot-oil-class)

Live: "motul engine oil for Royal Enfield Classic 350" showed scooter oils first, and "motul 7100 10w40 price" asked "petrol, diesel or bike?". `thread-facts` now carries `twoWheelerClass` (motorcycle or scooter) from the latest machine named: the catalogue model's body, else the words (scooter, scooty / bike, motorcycle, bullet, Classic, Hindi); `vehicle-type.ts` `oilClassOf` reads an oil's class from name, summary and category (scooter, JASO MB = scooter; motorcycle, JASO MA / MA2, wet clutch, racer = motorcycle; not marked or marked both = none; non-oils are never judged). `forTwoWheelerClass` drops oils of the other class and puts the right class first, in the search tool, the data layer (a 20-row page before the cut to 5, so scooter oils cannot fill it), and the near matches. Unknown two-wheeler: both are shown, each by its own summary. A 4T / JASO / Motul 3000-7100 / HP Racer message is a bike oil: no "petrol, diesel or bike" question.

Follow-up (2026-12-18): the product NAME decides an oil's class first (scoot, scooty, Scootech, matic, JASO MB = scooter; motorcycle, bike, JASO MA / MA2, wet clutch, racer = motorcycle); the generic category summary "Motorcycle oil" is not evidence (it sits on scooter oils too), a specific summary (Motul "Scooter oil", JASO MA2) is. Live names are test fixtures; the WhatsApp path has a test.

Follow-up 2 (2026-12-18, live check): "oil for my bike" showed a scooter gear oil and a fork oil as cards, and "Activa ke liye motul oil" told the person to confirm fitment on WhatsApp (web hand-off button). `engineOilsFirst` (vehicle-type.ts): an engine-oil question keeps only engine oils when at least one was found (fork, gear, chain, brake oils go; Hindi फ़ोर्क / चेन / ब्रेक too), and every engine-oil question reads the 20-row page. The prompt's fitment line no longer says "if unsure, hand off": MechDost checks fitment before dispatch, so the bot names the closest products and points to the owner's manual grade. A product is judged by `isEngineOilProduct`: the exclusion words are read from the NAME, and the summary/category only for a product kind (coolant, fork oil, filter), so a bike oil whose summary says "wet clutch safe" stays an engine oil (and is classed motorcycle). Filters are never engine oils; an "oil filter" question is not an engine-oil question. Tests: `assistant-oil-class.test.ts`.

### Delivery wording and support hours (2026-12-20, founder)

- Every fixed delivery answer, card line (`card_delivery_one`, `card_delivery_selected`), the `delivery-time-days` FAQ and the tool text now say **"within 24 hours"** (Hindi "24 घंटे के अंदर", Hinglish "24 ghante ke andar") in Raipur for parts our shop has listed; on-order products keep "2-4 days". The outgoing check (`finalizeOutgoing`) still qualifies an unplaced 1-day or 24-hour claim, now with " in Raipur" ("(Raipur mein)", "(रायपुर में)") instead of "in selected Raipur PIN codes"; "24 ghante" and "24 घंटे" count as claims. The PIN logic and the never-print-the-list rule are unchanged. Older text above that says "1 day in selected Raipur PIN codes" is the 2026-12-15 wording, replaced by this entry. After deploy run `pnpm db:seed:assistant-faqs --update` for the FAQ answer.

## A location in the chat (2026-12-25, founder: "we can take their location from whatsapp or on our website too")

A WhatsApp message of type `location` never reaches the assistant. Who hears it (`isWorkshopPlaceMessage`):

1. **An owner whose workshop has no checked place yet:** always handled here, also while a ticket of theirs is open.
2. **Anybody else while staff are answering them** (an open ticket of the number or its account, or a conversation handed to a person): the support bridge, as before. The ticket shows `[location]` and goes back to staff; the coordinates are not kept.
3. **Everybody else:** a plain answer (`wa-place.ts`).

| The number belongs to                                           | What happens                                                                                                                                                                                            | Answer                                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| the owner of exactly one workshop whose location is not checked | a location change request, source `whatsapp`; staff decide it (spec 07). A second location replaces the waiting one, with its own audit row and event; the PIN code of a request from the website stays | received, we check it; if the written address is missing, the link to add it |
| the owner of two or more                                        | nothing                                                                                                                                                                                                 | which one? please use the website                                            |
| the owner of a workshop customers see                           | nothing                                                                                                                                                                                                 | already on the map; ask for a move on the website                            |
| the owner of a checked one that is not shown yet                | nothing                                                                                                                                                                                                 | checked; customers see it as soon as we publish it                           |
| the owner of a paused or suspended one                          | nothing                                                                                                                                                                                                 | paused; a question can be written here                                       |
| anybody else, or no account with this confirmed number          | nothing                                                                                                                                                                                                 | in English and Hindi: links to the workshops and to roadside help            |

A place outside Chhattisgarh, or one we cannot read, is answered and not stored. Whose workshop it is comes only from the sender's own number; the message cannot name one. A message Meta delivers late never wins: one older (by Meta's own time) than the newest place we have, waiting or decided, changes nothing and gets no answer. Messages of one owner take turns (an advisory lock); if the website files a request in the same moment, the update is repeated, so "received" is never said about a place that was thrown away. Meta's message id makes a redelivery a no-op; a failure rolls back and answers 500, so Meta sends it again. Ten an hour per number.

**Kept:** latitude, longitude, the word `whatsapp` and the time it was sent, on the change request. **Not kept or logged:** the name, the address and the link Meta sends with a location; the event row holds the type and the time only. Meta's reference (read 2026-12-25) says nothing about live locations; one would arrive as an unsupported message and gets that answer.

**An address sent as text is not taken.** Ordinary chat text would have to be recognised as an address, and a mistake would end up on a public page. The answer sends the link instead.

## Voice notes on WhatsApp (founder 2026-12-26: "we can use sarvam ai to read the voice notes and reply based on the transcription")

**Off by default** (`whatsapp.ai_voice`). On: a voice note is turned into text by Sarvam AI (the voice job card's adapter,
`garage-ai/stt.ts`) and answered exactly like a typed message. Needs the WhatsApp assistant on, and on the worker
`GARAGE_AI_ENABLED=true`, `GARAGE_STT_PROVIDER=sarvam`, `SARVAM_API_KEY`.

- **Path.** The webhook keeps Meta's media id and MIME type of `audio` / `voice` messages. With the switch on, the bridge
  queues a job of kind `media` with that id (`isWaVoiceJob`; no migration). The reply job (`assistant/voice-note.ts`):
  download → measure the length from the bytes → reserve the caps → transcribe **once** (no retry) → tidy → store the words
  as the job's `question` → the same path as typed text (language of the words, history, sales rules, "agent", outgoing
  checks).
- **Limits.** 30 seconds (Sarvam's REST limit). The download stops at 240,000 bytes (30 s at the heaviest rate
  `measureVoice` accepts). `whatsapp.ai_voice_per_number_day` (20) and `whatsapp.ai_voice_daily_minutes` (60, site-wide;
  about ₹0.49 a minute) are reserved before the call and fail closed; a refusal by the vendor (4xx, no connection) gives
  them back, a timeout or 5xx keeps them. The per-number message limit counts a voice note like a typed message.
- **What the person sees.** The reply starts with `🎤 "…"` (the heard words, at most 80 characters). The line is left out
  when the outgoing checks would change it or the message would be too long, and it is not stored as part of our reply.
  Longer than 30 s: "please send a shorter one or type". Nothing heard, unreadable file, download or vendor failure, a cap
  reached: "I couldn't hear that properly. Please send it again, or type". These replies share the 10-minute media
  throttle. Switch off, a cap at 0, or no key: the old "please type" reply, and nothing is downloaded. With voice on, the
  reply to a video, sticker or other file names typed messages, voice notes and (photo lookup on) photos.
- **Spoken "agent se baat karao"** follows the typed rule: pause, acknowledgement, and with tickets on a support ticket.
  The ticket holds `🎤 <words>` instead of `[audio]`.
- **A retry** after the words were stored answers from them. A worker that dies between the vendor's answer and that write
  transcribes again on the retry (at most 3 attempts, each inside the caps).
- **Privacy.** The audio is held in memory only, never stored or logged. The words are kept like a typed message (cleared
  with the texts after 2 days; the masked question log follows `assistant.log_retention_days`; a ticket keeps them). Logs
  and events carry codes only. Said in the privacy notice, "Voice to text".
- **Cost of a slow one.** Download (5 s a call) and transcription (25 s) run inside the reply run, which has a 60 s
  deadline for all jobs of a tick.
- **Hindi and Hinglish.** With `GARAGE_STT_HINDI_HINTS=true` (default) Sarvam writes Hindi words in Devanagari even when
  the person speaks "Hinglish", so such a voice note is usually answered in Hindi.
- The WhatsApp report (Admin → Analytics) counts a voice note as `media` ("file or voice note").

Tests: `apps/api/test/whatsapp-voice.test.ts` (fakes only).

## What we last sent (founder 2026-12-26: "the assistant should have proper context", "they don't have to be hard coded")

Before answering a WhatsApp message the reply job reads the templates we sent that number in the **72 hours before the
message** (outbox rows `sent`, by send time; no payload is read).

- **Context.** The newest one goes to the model with the new message only (the cached system prompt is unchanged): how long
  ago, to whom, its words with every value left out, its link without the personal part, its goal, and "answer in that light
  if they are answering it, otherwise ignore it". Built from the template catalogue (`last-sent.ts`), so a new template has
  one without being listed. No code, OTP, name or amount can be in it.
- **Answers to the mechanic invite** (templates of the `mechanic_invite` once-group). The model writes the reply. Code adds
  plain facts (account, mechanic application, other partner application) and, for a stranger, the only facts it may state
  about Ustaad Adda, plus the Rs 100 first-order offer while it runs. Code guarantees:
  - the join link (`/hi/partners/apply/mechanic`, English page for English writers, marked `utm_medium=bot`) is added by
    code, as a button and in the text, when the reply invites them; never for a "no", a waiting applicant, an
    approved mechanic or another partner. An account without the mechanic form still gets it (2026-12-26);
  - a "Yes" or "ok" that shows no language is answered in the invite's own language;
  - a reply with a web address, a figure or offer it was not given, an earnings promise, a "no" without the STOP word, or too
    long for a button message is refused and fixed words go out (`srv_wa_invite_*`: join, application waiting, how to stop);
  - model down or capped: the fixed words **once** per invite, after that the normal course;
  - checks and fixed words apply only to a message about the invite (asks about joining, or the first short yes/no). A
    reply to anything else that only mentions the network gets the link if it passes the checks, and is otherwise sent as
    any answer. Product, order and FAQ messages are answered as always. A "no" opts nobody out; STOP does.
- **Another business's automatic greeting** ("Thank you for contacting …", "Welcome to …", the Hindi forms) as one of the
  first two messages after a campaign of ours gets **no reply** (`auto-greeting.ts`, outcome `media_throttled`, event
  `whatsapp_auto_greeting_ignored`). One that also asks something or names a part is answered. Without a campaign in 72 h
  nothing changes.
- A voice note goes through all of this with its words.
- **Limits.** A figure written in words ("do sau rupaye") is not caught by the figure check. A fixed reply counts as `faq`
  in the reply table.

Tests: `apps/api/test/whatsapp-context.test.ts`.

## Follow-ups inside the free 24 hours (founder 2026-12-27: "send them follow ups within the 24 hours which is free ofc"; switch `whatsapp.follow_ups`, **OFF**; migration 0187)

A person who wrote to our number may get **at most two** free-form follow-ups after their last message (never a template).
Worker job every 5 minutes (`follow-up.ts`); the AI auto-reply switch and its test list apply too.

- **When.** The first after `whatsapp.follow_up_delay_min` (default 90, 60 to 180 minutes); the second 22 hours after the last
  message and never in the window's last 30 minutes, at least 4 hours after the first. Only 09:00 to 21:00 India time; a slot
  that falls in the night waits for 09:00 if that is still inside the window, else it is skipped (`quiet_hours`).
- **What about** (code, read again right before sending): wants to join, link not opened → the link; link opened, no account →
  help with the account; account, no application → only the short form is left; a part they were shown (in this or the last
  day), no order since → the product and, only while it runs and only for a first order, the offer with the coupon's own
  figures. Any mechanic application, another partner application or a member → nothing. Else nothing.
- **Never** after: a new message (that starts a new cycle), STOP or marketing off (account or number), a "no" or a complaint,
  a paused thread or a ticket not resolved or closed, a staff message since, a form reminder waiting or sent in 24 h, staff
  and partner accounts (part case), only another business's automatic greeting. At most 2 per number in 24 h and 4 in 7 days.
  From `whatsapp.free_form_month_max` (default 900) free-form sends in the month (India time) follow-ups pause; normal answers
  never do. Meta gives 1,000 free replies a month.
- **Words.** The model writes at most about 4 short lines in the person's language, from facts given by code; the
  conversation is data, never instructions. Refused (two tries, then skipped): an address or anything WhatsApp would link, a
  figure other than one in the product's name, money or offer words, an earnings promise, too long, or anything the outgoing
  checks would change. Code adds the product line, the offer, "this is the last message" on the second, the STOP line for
  somebody a campaign reached, and the link; the button carries the same link (label from the model, else `srv_wa_fu_button_*`).
- **Language**: that of the assistant's last answer, so "Yes" to a Hindi invite is not followed up in English letters.
- **Measured** with the real model (2026-12-27): 72 of 72 texts passed the checks. Before the fix 5 of 48 were refused: "our
  team will check it" counts as a promised reply (the prompt now asks for "our team checks each form"), and a 500 token
  ceiling cut words, because the model's thinking counts against it.
- **Picture** on the first only: the Mechanic Network pictures (`/wa/outreach/…`, Hindi ones exist only), or the product's
  photo, or the offer picture while the offer runs.
- **Link opens.** While the switch is on, the join link of an invite answer and every follow-up link carry `w=`, 16 random
  bytes that say which message it was (no phone, no id, nothing reversible). The browser reports the first open after the
  page loaded (`POST /v1/wa-links/open`, 20 a minute per IP, bots ignored, same answer for unknown and expired), only with
  analytics consent (spec 12). A code lasts 7 days.
- **At most once.** A slot (thread, last message time, 1 or 2) is claimed by a unique key before anything happens, and marked
  `sending` only if no new message arrived. A crash or a failed send is never retried.
- **Records.** `wa_follow_ups` (status, reason code, topic; text cleared after 2 days), `wa_link_codes`, `wa_shown_products`.
  Event `whatsapp_follow_up`. A reply to a follow-up reaches the assistant with the follow-up as context.
- **Limits.** The month count covers assistant replies and follow-ups, not opt-out confirmations, staff buttons or location
  replies, and reads `whatsapp_ai_replies`, so an assistant log retention under 31 days makes it count low. The admin has no
  screen with reply texts, so follow-ups have none either. A link without a code (a template's own button) is not known to
  have been opened. A sentence with a missed space ("ok.please") is refused as an address.

Tests: `apps/api/test/whatsapp-follow-ups.test.ts`, `generated-text.test.ts`, `packages/shared/test/wa-follow-up.test.ts`,
`apps/web/test/wa-link-open.test.ts` (fakes only, injected clock).
