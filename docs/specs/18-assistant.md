# 18 · MechDost assistant (floating chat)

Status: P0 static widget shipped 2026-11-01 · LLM backend P1 · Decisions: "Assistant" (2026-11-01)

## Goal

A floating "Ask MechDost" button on every page that answers common questions (products, workshops, bulk prices, order tracking, partners, contact) and hands off to the right page or to WhatsApp. Today the answers are static; later the same widget talks to an LLM through our API with MechDost context.

## Current implementation (static)

- `apps/web/src/components/assistant/assistant-launcher.tsx` — fixed button above the mobile tab bar (icon-only under 640px, pill with label above), `aria-expanded`/`aria-controls`; the panel code is lazy-loaded on first open.
- `assistant-panel.tsx` — non-modal dialog (`role="dialog"`, `aria-modal="false"`), focus moves to the input on open, Esc closes and returns focus to the launcher, messages list is `aria-live="polite"`, typing indicator, suggestion chips, 500-char input limit.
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
