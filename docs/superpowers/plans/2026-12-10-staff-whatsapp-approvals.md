# Staff WhatsApp alerts and one-tap approvals (plan, 2026-12-10)

Goal: staff get a WhatsApp alert with everything needed to decide (new application, order to route, shop gave it back) and can
Approve or Route from the message, safely. Admin edits the texts; each person can opt out.

1. Shared: catalogue entries (`audience: staff_alert`, `action`), Meta copy (quick reply then View), locale texts and words
   (`notify-templates/*.json`), token constants (`staff-wa.ts`), word helpers (`staff-wa-words.ts`), analytics events.
2. DB: migration 0157 (tokens table, append-only events, `users.staff_wa_alerts`); `staff-wa-tokens.ts` (issue, withdraw, log),
   `staff-wa-alerts.ts` (recipients, payloads, fan-out via `queueWhatsApp`), `staff-wa-actions.ts` (tap handler); hook in `queueStaffNotice`;
   optional `channel` on `routeOrder`, `approveApplication`, `approveMechanicApplication`.
3. API: `WA_ACTION_SECRET`, token sign/verify, adapter sends button 0 quick reply and button 1 View, webhook handles `button` messages,
   `GET/PUT /admin/me/whatsapp-alerts`.
4. Web: grouped WhatsApp tab, audience labels, My account switch card, en + hi strings.
5. Tests first for each piece (token, claim race, sender mapping, scope, stale, paused shop, fan-out, dedupe, templates, catalogue).
6. Docs: decisions, specs 08, 12, 13, runbook, questions, progress, learnings.
