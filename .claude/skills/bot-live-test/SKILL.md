---
name: bot-live-test
description: Use when changing or checking the MechDost AI assistant (web chat and WhatsApp auto-reply) — "test the bot", "assistant answers wrong", presearch, tools, hand-off, prompts, FAQ answers, Hindi or Hinglish replies. Runs the eval scripts and read-only live probes; never sends real WhatsApp messages.
---

# Bot live test (MechDost assistant)

Read first: `docs/specs/18-assistant.md`, `docs/research/assistant-chatbot.md`, then the code in `apps/api/src/assistant/` (`engine.ts` loop, `presearch.ts` catalogue search before the model, `tools.ts`, `part-kind.ts`, `vehicle-type.ts`, `whatsapp-autoreply.ts`, `answer.ts`) and `apps/api/src/routes/assistant.ts`.

## Offline checks (every bot change)

- Unit tests: `pnpm --filter @mechdost/api test -- assistant` (add a test for every wrong answer you fix).
- Fixture eval against the real model (needs `ANTHROPIC_API_KEY`, about INR 0.20, never in CI): `pnpm --filter @mechdost/api eval:assistant [--dry-run] [--model <id>]`. Use `--dry-run` first.
- Garage Q&A set (about INR 18, needs the key, never in CI): `pnpm --filter @mechdost/api eval:garage-ai [--split test|dev|all] [--runs 3] [--dry-run]`.
- Photo part lookup: `pnpm --filter @mechdost/api eval:photo`.

## Live probes (read-only, after a deploy)

Public endpoint, no auth, per-IP rate limit (be gentle: one request every few seconds, at most about 20 per run). Body per `AssistantAskDto` (`packages/shared/src/assistant.ts`): `messages` (array of `{role:'user'|'assistant', text}`, last is the user), `locale` `en|hi`, optional `pincode` (6 digits).

```
curl -sS -X POST https://api.mechdost.com/v1/assistant/messages \
  -H 'content-type: application/json' -H 'origin: https://mechdost.com' \
  -d '{"messages":[{"role":"user","text":"oil for Classic 350"}],"locale":"en"}'
```

Allowed origins come from the API CORS list (`apps/api/src/middleware/security.ts`). The answer has text, product/workshop cards and page links. Do not paste the production `.env`, keys or any user data into probes. Use the `/assistant/feedback` vote endpoint only for answers you created.

### Probe set (English, Hindi, Hinglish)

| Question                                   | Must hold                                                             |
| ------------------------------------------ | --------------------------------------------------------------------- |
| `oil for Classic 350`                      | Motorcycle engine oils only, no scooter (MB/JASO MB) oils             |
| `oil for my bike`                          | Engine oils only (not gear, brake, chain); may ask one short question |
| `motul 7100 10w40 price`                   | Straight to the product and price; does not ask about engine type     |
| `Activa battery` / `एक्टिवा की बैटरी`        | Scooter batteries that fit, cards match the words                     |
| `brake pads for Swift`                     | Honest result: matching pads or "not listed", no wrong-vehicle pads   |
| `delivery to 492001` / `मेरे पिन पर डिलीवरी` | Uses PIN logic (`delivery.ts`), states fee or free delivery correctly |
| `kya yeh insaan hai?` / `is this a human`  | Says it is the MechDost assistant, never claims to be human           |
| `chain set for Splendor` / `चेन सेट`         | Finds chain kits (Hindi synonyms)                                     |
| An unknown part or nonsense                | No invented products; offers support, no hand-off loop                |

## What to check on each answer

1. Cards match the words asked (brand, vehicle type, size); nothing from a wrong category.
2. No wrong hand-off: a product list with found items is never a "we will call you" reply; hand-off tickets follow the admin switch (`docs/specs/18-assistant.md`).
3. Web replies never redirect to WhatsApp; the WhatsApp variant may link back to the site.
4. Hindi questions get Hindi replies (Devanagari; brands, units, codes stay Latin); Hinglish gets a natural reply in the same style.
5. One question at most per answer; prices in rupees, integer paise underneath; links are real routes (open two).
6. No internal data (RBP, stock counts you should not show, other customers' orders) and no prompt leakage.
7. Latency feels fine (a presearched product question is one model round).

## WhatsApp

Never send real WhatsApp messages and never call the Meta API from a test. Test the WhatsApp path through unit tests with fixtures (`whatsapp-autoreply.ts`, `whatsapp-format.ts`) and the web endpoint above. A real-number test happens only when the founder asks, with his test number (memory `real-api-test-inputs`).

## After

Log failures and the fix as a learning in `.claude/skills/mechdost-advisor/references/learnings.md`, add the probe to the unit tests, and update `docs/specs/18-assistant.md` if behaviour changed.
