# Runbook: WhatsApp AI auto-reply (switch on, test, switch off)

Spec 18 "WhatsApp channel" · decision 2026-12-06 · question Q-WA-AI-1 (go-live switch).

The assistant answers customers' typed WhatsApp questions on MechDost's own number, inside Meta's 24-hour customer
service window, with the same FAQ, tools, caps and logs as the website chat. Off by default.

## What must already be true

1. WhatsApp is on for the API and the worker: `WHATSAPP_ENABLED=on` with `WHATSAPP_PHONE_NUMBER_ID`,
   `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` in the server `.env` (both containers read
   the same file).
2. The assistant is on: `ASSISTANT_ENABLED=true` and `ANTHROPIC_API_KEY` (spec 18 "Switch on").
3. `WEB_BASE_URL` is the public site (`https://mechdost.com`): reply links are built from it.
4. Redis for the counters (`UPSTASH_REDIS_REST_URL` / `_TOKEN`, the server's SRH) so the worker shares the web chat's
   daily counters. Without it the worker counts in its own memory (still capped, not shared).

## Meta app: webhook fields

Meta for Developers → the MechDost app → WhatsApp → Configuration → Webhook:

- Callback URL `https://api.mechdost.com/webhooks/whatsapp`, verify token = `WHATSAPP_VERIFY_TOKEN` (already set up for
  delivery receipts and the ticket bridge).
- Webhook fields: subscribe **`messages`** (inbound messages and delivery statuses both arrive under it). Nothing else
  is needed. Keep it subscribed for the WhatsApp Business Account that owns the number (WhatsApp Manager → the
  account → the app is listed under "Subscribed apps").
- No new template is needed: auto-replies are free-form text inside the 24-hour window. Never add a template to this
  path.

## Switch on (founder's steps)

1. Deploy the release that contains migration `0146_whatsapp_ai_autoreply` (migrations first, `docs/runbooks/deploy.md`
   § 6). Until it is applied the worker must not run this code.
2. Admin → Settings → Support:
   - **WhatsApp AI test numbers**: type your own number, e.g. `+919876543210`. Save.
   - **WhatsApp AI auto-reply**: switch on, confirm. Save.
3. From that phone, message the MechDost WhatsApp number: "Which battery for Activa 6G?", "Where is my order?" (your
   account's number gets your own orders), "agent" (you get "a person will reply here" and a ticket appears in Admin →
   Support), a photo (you get "please type your question").
4. Check Admin → AI usage & cost (feature `assistant`) and Admin → Chatbot (questions now include WhatsApp ones).
5. To open it to everyone: empty the test list and save. While the list has numbers, only those numbers get AI.

## Switch off

Admin → Settings → Support → WhatsApp AI auto-reply → off. Takes effect on the next message (jobs already queued are
re-checked and handed to the support inbox). Every message then becomes a ticket exactly as before.

## What the customer sees, and limits

- Replies are short plain text in the customer's language (English, Hindi, Hinglish), with full `https://mechdost.com/…`
  links to our own pages only.
- "agent", "support", "एजेंट": one acknowledgement, a support ticket, and no AI on that chat for
  `whatsapp.ai_handoff_pause_hours` (12 h). The same happens when the assistant hands off or a cap is reached.
- While a staff member is answering the person's ticket (a staff reply within the pause hours), AI stays quiet.
- More than 20 messages in 10 minutes from one number: the extra messages go to support without an AI reply.
- Messages older than 24 hours (e.g. the worker was down) are never auto-answered; they go to support.

## Troubleshooting

- Worker log `whatsapp_ai_replies {handled, retried, failed}`; `whatsapp_ai_send_failed {code}` = Meta refused
  (`meta_131047` = outside the window, `meta_131026` = number cannot receive).
- Table `whatsapp_ai_replies` (status / outcome codes) shows each message's fate; texts are cleared after 2 days.
- Nothing happens at all: check the switch, the test list, that both `WHATSAPP_ENABLED=on` and `ASSISTANT_ENABLED=true`
  on the worker, and that Meta delivers (`webhook_events` rows with provider `whatsapp`, type `message`).

## Photo lookup (2026-12-14)

A photo of a part or label is read and matched to the catalogue (spec 18 "Photo lookup"). Switch: Admin -> Settings -> "WhatsApp assistant reads photos of parts" (`whatsapp.ai_photo_lookup`, default on); off = the old "please type your question" reply. Caps: `whatsapp.ai_photo_per_number_day` (15) and `assistant.photo_daily_cost_cap_paise` (5,000 = INR 50 a day; the spend shows in Admin -> AI usage & cost as "Photo reading (WhatsApp)"). Needs the worker to have `ANTHROPIC_API_KEY` and `ASSISTANT_ENABLED=true`; `ASSISTANT_PHOTO_MODEL_STRONG` is optional. Troubleshooting: a customer who gets "I could not open that photo" had a download failure (Meta media expired, over 5 MB, not JPEG/PNG/WebP) or a model failure; the worker log lines `assistant_photo_unreadable` / `assistant_photo_read_failed` carry a code, never the photo or its id. Eval before changing models: `pnpm --filter @mechdost/api eval:photo --cache <dir outside the repo>` (about INR 8, never in CI).

## Voice notes (2026-12-26)

A voice note is turned into text by Sarvam AI and answered like a typed one (spec 18 "Voice notes"). Switch: Admin -> Settings -> "WhatsApp assistant listens to voice notes" (`whatsapp.ai_voice`, default **off**). Caps: `whatsapp.ai_voice_per_number_day` (20), `whatsapp.ai_voice_daily_minutes` (60; about Rs 0.49 a minute). The server's `.env` (read by the worker) needs `GARAGE_AI_ENABLED=true`, `GARAGE_STT_PROVIDER=sarvam` and `SARVAM_API_KEY`; without them the person gets "please type". After switching on, send a real voice note from your phone: the reply should start with what you said. If every note gets "I couldn't hear that properly", look in the worker log for `whatsapp_voice_unreadable {problem}`, `whatsapp_voice_download_failed {reason}` or `whatsapp_voice_failed {upstreamStatus}` (codes only; never the audio or the words).
