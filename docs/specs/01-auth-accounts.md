# 01 · Auth & accounts

Status: decided · Phase 1 · Decisions: `decisions.md` → Authentication, Customer account (P0 details)

## Goal

Phone-verified sign-up, then phone-or-email + password sign-in (decision 2026-11-01), one-time email verification, and a calm account area that holds profile, addresses, vehicles, orders, bookings, support, notifications and privacy controls.

## Roles

customer, seller_owner/staff, workshop_owner/staff, mechanic (later), staff roles (admin/ops/support/finance/catalogue/city_manager).

## User stories

- As a visitor I can browse and fill a cart without an account.
- As a customer I sign up once with my phone (OTP), then give my name, email and a password (typed once, with an eye to look at it; 2026-12-24); I verify my email once.
- As a returning customer I sign in with my phone number **or** email and my password.
- If I forget my password I choose: a code to my phone, or a reset link by email (single use, 30 minutes).
- As a customer I can change phone (OTP to old and new) or email (re-verify) and set language (English/Hindi).
- As a customer I manage addresses (pincode-first, "use my current location" via reverse geocoding and typed-address autocomplete (provider from the Raipur bake-off, pending #7), full written address, label, contact), vehicles, wishlist, notification preferences, consent, and can deactivate or request deletion.
- As a partner I sign in the same way (password); my role and partner id come from admin approval.
- As staff I sign in with my password **plus a code sent to my phone** every time; TOTP replaces the SMS code once staff beyond founders exist.

## Flow & states

1. `/login`: phone → Firebase sends OTP (Auth Emulator in dev, test OTP 123456) → verify → if new user: name + email screen → `email_verification_sent` → banner until link clicked (`email_verified_at`).
2. API `POST /auth/session` exchanges the Firebase ID token; `users` row auto-provisioned; claims `{role, partner_id, city_ids}` set via Admin SDK on approval events.
3. Gates: browse/cart = none; checkout/booking/partner/staff actions require `phone_verified_at AND email_verified_at`.
4. Sessions: Firebase refresh tokens; server keeps `sessions` (device, ip, city, last_seen) for the P1 device list; sign-out-all revokes refresh tokens.

## Data

`users` (id uuid v7, firebase_uid UNIQUE, name, phone E.164 UNIQUE WHERE deleted_at IS NULL, phone_verified_at, email citext UNIQUE WHERE deleted_at IS NULL, email_verified_at, language, role, status active|deactivated|deleted, deactivated_at, deleted_requested_at, created_at, updated_at, version), `addresses` (user_id, label, contact_name, contact_phone, line1, line2, landmark, pincode, city_id, state, lat, lng (PostGIS point), is_default_shipping, is_default_billing, deleted_at), `vehicles` (user_id, type 2W|3W|4W, make, model, variant, year, fuel, registration, odometer_km, last_service_km, last_service_at, is_primary, deleted_at), `vehicle_history`, `consents` (user_id, purpose, granted, version, at, source), `notification_preferences` (user_id, channel, category, enabled), `wishlist_items`.

## API

`POST /auth/session`, `GET/PATCH /me`, `POST /me/phone/change` (two OTPs), `POST /me/email/change`, `GET/POST/PATCH/DELETE /me/addresses`, `GET/POST/PATCH/DELETE /me/vehicles`, `GET/PUT /me/notification-preferences`, `GET/PUT /me/consents`, `POST /me/deactivate`, `POST /me/deletion-request` (creates support ticket; staff confirms), `GET /me/sessions` (P1), `DELETE /me/sessions/:id` (P1). All rate-limited (OTP send 5/phone/hour, 20/IP/hour).

**Implemented (2026-10-31, `apps/api`):** `GET /v1/me` (auto-provisions the `users` row from the verified token via `ensureUser`: phone verified on first sign-in, email verified when Firebase reports `email_verified`, email change resets verification, phone/email owned by another active account → 409 `IDENTITY_IN_USE`; audit entries record field names only, never values) and `PATCH /v1/me` (name, language; `.strict()` body with `version` for optimistic locking → 409 `STALE_PROFILE`). Only `phone` sign-in-provider tokens are accepted. `requireVerified` middleware returns 403 `VERIFICATION_REQUIRED` with `{ phoneVerified, emailVerified }` for checkout/booking/partner/staff routes. Deactivated accounts → 403 `ACCOUNT_DEACTIVATED`; disabled Firebase users → 403 `ACCOUNT_DISABLED`; bad/expired/revoked tokens → 401 `TOKEN_INVALID|TOKEN_EXPIRED|TOKEN_REVOKED`.

## UI

Concept: `/account` views (screenshots `05-page-account*.png`, `06-mobile-account.png`); keep eyebrow "YOUR MECHDOST ACCOUNT", h1 "Welcome back." / "A home for your vehicle care."; account nav: Orders · Service requests · My vehicles · Addresses · Wishlist · Support · Notifications · Privacy · Profile. Mobile bottom tabs unchanged. OTP input follows the `modern-web-guidance` sms-otp-form pattern (autocomplete=one-time-code, 6 boxes, resend timer 30 s).

## Rules & validations

Phone E.164 (+91 default), email RFC + citext uniqueness, name 2–100 chars, pincode `[1-9][0-9]{5}` must exist in `pincodes`, max 10 addresses, max 10 vehicles, registration format optional validation (IN state code pattern), odometer ≥ last service km.

## Edge cases

OTP exhausted → cooldown with clear copy; phone already registered as partner staff → merge prompt; email already used → cannot proceed, link to login; GPS denied → manual pincode; deletion with open orders/refunds → blocked with reason; deactivated user signing in → reactivate prompt within 30 days.

## Notifications & events

`user.signed_up`, `user.email_verified`, `user.phone_changed`, `user.deactivated`, `user.deletion_requested` → in-app + email; analytics `sign_up`, `login`, `otp_failed`, `address_added`, `vehicle_added`.

## Acceptance tests

Signup e2e (emulator), email gate at checkout, phone change double-OTP, cross-user address access returns 404, rate limit returns 429 with Retry-After, deletion request creates ticket and blocks with open order.

## Open decisions

Vehicle fields may change (register #5).

## P1/P2

Registration-number lookup (Vahan), saved cards (gateway tokens), referral (rewarded in MechDost Coins, spec 20; no wallet), recently viewed, data export, device sessions UI, customer 2FA (P2), loyalty tiers (P2).

## Demo implementation (2026-11-01)

`/login` (`components/auth/login-flow.tsx`) and `/account/{section}` (`components/account/account-area.tsx`) run on `apps/web/src/demo/session.ts` until Firebase is linked: same three steps, code 123456, seeded role logins (decisions 2026-11-01). Max 10 vehicles / 10 addresses, one default address. Acceptance tests: `e2e/roles.spec.ts`.

## Password sign-in (decision 2026-11-01)

**Flows.** Sign-up: phone → OTP → name, email, password → account (customer). Sign-in: identifier (phone or email) + password → session; staff → + phone code. Forgot: choose phone (OTP → new password → signed in) or email (generic "if an account uses …" message → link, single use, 30 min → new password → sign in).

**Production.** Firebase Auth holds the password (email/password provider linked to the phone user at sign-up via `linkWithCredential`; scrypt). `POST /v1/auth/password {identifier, password, turnstileToken}`: resolve phone/email → account (constant work for unknown ones), verify the password server-side (Identity Toolkit `accounts:signInWithPassword`), enforce limits, return a Firebase **custom token** → client `signInWithCustomToken`. Reset by phone: client phone sign-in → `updatePassword`. Reset by email: `sendPasswordResetEmail` (custom action URL on our domain, 30-minute expiry). API accepts `phone` and `custom` tokens only; `ensureUser` never creates an account without a verified phone.

**Rules.** 8–64 characters (graphemes), blocklist (common, brand, name/phone/email), no composition rules, show/hide, paste allowed; same error for unknown account and wrong password; growing waits instead of a lock, per typed identifier (visible) and per account (hidden: phone and email share one guess budget, answered like a wrong password): 3 free tries, then waits after the 3rd miss of 2 s, 5 s, 15 s, 30 s, 60 s, 120 s, capped at 5 min from the 9th (from the cap the form suggests a reset), 24 h from the 100th miss in a row (NIST ceiling; "Reset your password to sign in"); a phone-code reset or any fresh session of the account skips the waits (3 times a day per account; the try still counts), so no stranger can hold the owner out; a sent token is always verified (same work on every path); after 5 wrong-password answers in a row the form offers the phone-code reset inline (decision 2026-12-03, Q-SEC-3) (+ per-IP limit, Turnstile on every try); waits and limits fail closed without Redis; all sessions revoked when the password changes; minimum 8 decided 2026-11-01 (Q22); new-device sign-in sends a code to the phone (P1); every event audited (`auth.password_failed`, `auth.locked`, `auth.password_reset_requested|completed`) without the identifier in clear text.

**Built (2026-11-09, server side):** `POST /v1/auth/password {identifier, password, turnstileToken}` (`apps/api/src/routes/auth.ts`):

- Identifier: Indian mobile however typed (spaces, dashes, +91, 0, 091) or email (`@mechdost/shared/auth` `parseSignInIdentifier`); account lookup `findPasswordAccount` (deleted accounts never found; email case-insensitive).
- Order of checks: per-IP limit (60/hour) → Turnstile (`TURNSTILE_FAILED` 400) → waits (`apps/api/src/auth/signin-throttle.ts`, Q-SEC-3 2026-12-03: one atomic take of two counts per try, after the same lookup for known and unknown identifiers, before the password check. Visible count per typed identifier (keyed hash): a try inside its wait → `ACCOUNT_LOCKED` 429 + `Retry-After` + `details.retryAfterSeconds`, not counted, the wait does not grow, Firebase not asked. Hidden count per account (user id; a stand-in for unknown identifiers): a try inside its wait → the ordinary `INVALID_CREDENTIALS` 401 after the usual Firebase call against the non-existent address, so nothing links the account's phone and email; a success clears the account's count and those of its phone and email; a fresh Firebase session of the same account (≤ 5 min, revocation checked; the sign-in after a phone-code reset, the staff second call) skips and clears the wait; schedule `SIGNIN_WAIT_STEPS` in `@mechdost/shared/auth`; parallel guesses cannot slip past, security review 2026-11-09) → Firebase password check (Identity Toolkit `signInWithPassword`, server side; an unknown account is checked against a fixed non-existent email, so both cost the same) → `INVALID_CREDENTIALS` 401 for both, audited as `auth.password_failed` (every miss) / `auth.locked` (a typed identifier's count reaches 9, the 5-minute cap, or 100; the account's count reaches 100 on the try that crossed it; nothing extra per held try) with the account id (if any) and a truncated IP, never the identifier.
- Limits and Turnstile **fail closed**: store or Cloudflare or Firebase not answering → `AUTH_UNAVAILABLE` 503 (also when `FIREBASE_API_KEY`/`TURNSTILE_SECRET_KEY` are not set).
- Result: `{status:'signed_in', customToken}` → client `signInWithCustomToken`. **Staff** (any platform/city grant, `isStaffGrant`): the password alone returns `{status:'staff_code', phone}`; the client signs in with a phone code and repeats the call with that phone ID token as Bearer (same account, code ≤ 5 min old → `STAFF_CODE_MISMATCH` 403 / `STAFF_CODE_EXPIRED` 401) → custom token with the `staff_2fa` claim.
- **Staff routes** (middleware `authenticate`): staff grants count only for a `staff_2fa` session inside its **staff window** (decision 2026-12-09): it stays open while the person keeps using the site and ends after `staff.session_idle_days` (default 7, admin 1 to 14) without activity, and never later than `staff.session_max_days` (default 30, admin 1 to 90, Q-STAFF-SESS-1) after the staff sign-in (`auth_time`). Activity is the device-list row's `last_active_at` (refreshed at most hourly on the session-load path, so no extra table and no extra per-request query); an ended window is **stored** on the row (`user_sessions.staff_ended_at/_reason`, migration 0152) the first time a request sees it, together with its audit row in one statement, so raising the admin's days later, browsing, or a device-session resume on the same row (`resumeSession` sets last-active but never clears the stored end) cannot bring it back; only a new staff sign-in (a new row) opens a new window. A window nobody has used since it lapsed is not stored until it is next seen. Settings changes (days) apply to windows not yet stored within the ~60 s session-cache period on every instance. A staff token with no device row keeps the old 12 h limit. The first request that sees the end writes one audit row `auth.staff_session_expired` (unique per session by a partial unique index on `audit_log`, so racing requests or instances write one) (entity `user_session`, `after.reason` `idle_expired`|`max_age_expired`); the sign-in itself stays (customer access) and the screen asks "Sign in again for staff access". Start is audited as `auth.staff_signed_in`. Revocation does not wait for the window: role removal, password change, sign-out everywhere and suspension end it within the session-cache period (60 s) or at once on the instance that made the change. Tests: `apps/api/test/staff-session.test.ts`, `packages/shared/test/auth.test.ts`; any other session of a staff member keeps its customer/partner grants, and a staff permission answers `STAFF_2FA_REQUIRED` 403. So a phone code alone (sign-up, phone reset) never opens the admin side.
- Firebase Admin init: `apps/api/src/auth/firebase-app.ts` (runbook `docs/runbooks/firebase.md`). Tests: `apps/api/test/auth-password.test.ts` (10, incl. 10 parallel guesses → ≤ 5 reach Firebase), `packages/shared/test/auth.test.ts`, db `identity.test.ts` § findPasswordAccount.
- **Web side (built 2026-11-09):** `components/auth/login-flow.tsx` runs the same screens in two modes, `NEXT_PUBLIC_AUTH_MODE` (`lib/auth/mode.ts`, Q69 default: demo unless set to `firebase`). Real mode loads `lib/auth/firebase-client.ts` (only `@firebase/app` + `@firebase/auth`) and `lib/auth/turnstile.ts` by dynamic import on the sign-in page only (page JS budgets unchanged). Sign-up: phone code (invisible reCAPTCHA, badge inline, 60 s timeout if the challenge is closed) → name, email, password → email/password linked to the phone account, verification email sent, name + language saved with `PATCH /v1/me` → "Your account is ready" step. Sign-in: Turnstile token → `POST /v1/auth/password` → custom token; staff: code to the phone the API names → second call with the phone token. Forgot: phone code → `updatePassword`; email → Firebase reset email (Firebase's link lasts **60 minutes**, not 30: ruling 2026-11-09). After any real sign-in, `adoptRealAccount` mirrors `GET /v1/me` into the browser account so the account, cart and portal screens (still on browser data) work; real staff land on admin, everyone else on the account area until the partner portals move to the API.
- **Accessibility (review 2026-11-09: forms, live regions, keyboard; 13 serious findings fixed):** errors next to their field, form-level errors above the button; focus moves after render, and only when it moves does the field's description carry the message, otherwise one always-mounted alert/status region reads it (repeats re-read); busy buttons stay focusable (`aria-disabled`) and slow work is announced after 0.7 s; field-less steps focus their heading; forms are named by their step heading; the resend button never unmounts and the countdown is not a live region; pasted codes are reduced to 6 digits; hidden username field for password managers; email/phone carried into the reset steps; Turnstile challenge sits before the button and is labelled when shown; password toggle has a fixed name with `aria-pressed`.
- **Real mode tested end-to-end (2026-11-09)** on the Firebase Auth Emulator: `e2e/real-auth.spec.ts` (sign-up → verify-email step → account; password sign-in by email and by phone; one generic answer; reset by phone code; reset by email) — runbook `docs/runbooks/firebase.md` § End-to-end. Found and fixed by it: a linked or changed password turns the Firebase session into a `password` sign-in, which the API refuses → sign-up and the phone reset finish with an API sign-in (custom token); the profile row has no email right after sign-up → the API asks Firebase (`emailOf`); the bot check could wait forever on a blocked network → gives up after 20 s (not while a visible challenge waits). Sign-out now also signs out of Firebase (`lib/auth/sign-out.ts`).
- **Verify-email reminder (built 2026-11-09, real mode):** the account hero pill shows the true state ("Email verified" / "Email not verified yet", icon follows the word; `lib/auth/use-email-status.ts` asks Firebase, re-checks when the tab becomes visible, and tells the API at once when verified); until then a "Verify your email" card at the end of the overview (no layout shift above it) sends the link again (`aria-disabled` busy button, one polite status line). If the card disappears under focus, focus moves to the pill; otherwise a quiet status says it is verified. Tested in `e2e/real-auth.spec.ts` (resend, open the emulator link, verified after reload). Accessibility review: `.a11y-history/2026-11-09-verify-email`.
- **Verification lag on other tabs/devices (SIM-LEAD-1, 2026-11-29):** the ID token keeps the old `email_verified` until refreshed. The card has "I've verified — check again" (`emailStatus`: user reload, forced token refresh, `/v1/me`; still unverified says so in the same polite status line); focus re-checks only while not verified and at most once per 60 s; the tab that applies the link pings the other tabs of the browser (BroadcastChannel, `storage` fallback) via `lib/auth/email-verify-sync.ts`, which has no Firebase import. API gates keep their fresh-token retry on `VERIFICATION_REQUIRED`.
- Not yet: staff two-step in the browser e2e (covered by API tests; needs a staff grant in the test database), nonce CSP for the Turnstile/reCAPTCHA scripts (spec 13, before real mode goes live).

**Analytics.** `login_<role>`, `login_password_failed`, `signup_otp_sent`, `sign_up`, `reset_otp_sent`, `password_reset_phone`, `password_reset_email`, `password_reset_link`.

**Demo** (`apps/web/src/demo/session.ts`, `demo/passwords.ts`, `components/auth/login-flow.tsx`): same screens on the browser store; PBKDF2-SHA-256 + salt (WebCrypto), the same growing waits (per identifier) and single-use reset links in localStorage; demo password `Raipur@2026`, code `123456`; the email route shows an on-screen "demo inbox" instead of sending mail. Acceptance tests: `e2e/roles.spec.ts` "sign-in (spec 01 …)" — generic error, lockout, sign-up password checks, plain text never stored, both reset routes, staff two-step, safe `next`.

## Sign-in speed and landing (2026-12-02, founder)

Founder: "signing in and 2 step verification is still slow and the customers after signing in should land at the home page right". Production `auth_timing` medians (7 days) before: password sign-in total 3.1 s (`apiMs` 2.2 s incl. the browser's Firebase token exchange, `finishMs` 0.55 s = `/v1/me`); staff code step 6.0 s (`codeConfirmMs` 3.0 s Firebase, `apiMs` 2.3 s); SMS send 9.2 s (Firebase reCAPTCHA Enterprise + SMS, not ours).

- **No password hash of ours.** Firebase Auth holds the scrypt hash (decision 2026-11-01); the API asks Identity Toolkit `accounts:signInWithPassword`. There is no cost parameter for us to tune or rehash; the OWASP hash-cost check does not apply.
- **Custom tokens are signed in-process** from the mounted service-account key (`/run/secrets/firebase-admin.json`), never IAM `signBlob` (`apps/api/test/custom-token-local.test.ts`: no network, < 200 ms incl. key load).
- **`POST /v1/auth/password` path** (`apps/api/src/routes/auth.ts`). Outside calls one after another, before → after: customer 7 → 5 (global flood + guest limits side by side; per-IP limit beside Cloudflare and the account lookup; failure count; Firebase password check; clearing the failures beside the device row); staff second call 9 → 5 (also Firebase's revocation check of the phone token beside the password check, and the one-code-once count beside clearing the failures). The decision order is unchanged: per-IP 429 → Cloudflare → failure count (before Firebase is asked) → password → staff code checks. The profile (row, blocks, trade status) is read beside the password check and used only after it passed. DB round trips on the path: lookup 2 (users + grants), then profile 3 side by side, device row 1, staff audit 1 beside it, applicant link 1 beside it (+1 grants reload only when a shop was just linked).
- **Answer carries the profile.** `signed_in` now includes `me` (the `GET /v1/me` view, `routes/me-view.ts`), so the browser navigates right after `signInWithCustomToken` with no `/v1/me` call. Consequences: a **deactivated** or **fully blocked** account is refused at sign-in (`403 ACCOUNT_DEACTIVATED` / `ACCOUNT_BLOCKED`, no token minted; before it got a token and `/v1/me` refused it); an **approved seller applicant** is linked to their shop at sign-in (`linkApplicantOwner`, as `authenticate` does), so `me` already has the shop role. If clearing the failures, the staff audit or the link fails, the device row is removed (no phantom device) and the answer is 503.
- **Server-Timing** on successful answers only (`signed_in`, `staff_code`): `rl` limits, `bot` Cloudflare, `db`, `pw` Firebase password check, `stf` staff phone-token check, `sess` device row, `tok` token signing, `total` (stages that ran side by side each count their own time). Not on failures: the split could tell a known account from an unknown one. Exposed to the browser through CORS; also logged as `auth_signin_timing`. The browser adds it to `auth_timing` (`srv*` props, spec 12) and times the token exchange separately (`exchangeMs`, part of `apiMs`).
- **`authenticate` cache miss** (first request after every sign-in): after the profile row, grants (after the applicant link), blocks and the device-row check run side by side.
- **Target.** Server path p50 < 400 ms is reachable only if Cloudflare siteverify + Firebase `signInWithPassword` from the AWS box stay near ~150 + ~250 ms; those two must stay in order and are not ours. Read `srvBotMs`/`srvPwMs` after deploy before promising more.
- **Landing** (`apps/web/src/lib/auth/landing.ts`, `afterSignInPath`): a same-site `next` (checkout, booking, network, admin…) wins for every role, re-checked with `safeNext` (no other origin, `//`, backslash or control characters) and never the sign-in page itself; otherwise customers land on `/` (`/hi` in Hindi), partners on their portal, staff (after the code step) on `/admin`. New accounts land on the home page too (founder 2026-12-02, Q-LAND-1 "Yes"); the home page shows them a welcome + verify-email reminder (below). Tests: `apps/web/test/signin-landing.test.ts`; e2e `real-auth.spec.ts` and `roles.spec.ts` now expect the home page after a password sign-in or phone reset.
- **Home welcome + verify-email reminder (2026-12-02, Q-LAND-1):** `components/home/welcome-reminder.tsx` (loaded by `welcome-reminder-lazy.tsx` only on a device marked by `lib/auth/welcome-flag.ts` at real-mode sign-up: Firebase uid + time, 30 days). Shown to that account while its email is not verified, until closed (per device) or verified. Fixed card above the assistant button; title with the name, the `verifyEmailBody` sentence, one link "Verify email" to `/account#verify-email-title` (the full card: send again, check again), a close button. Texts from the server (`lib/welcome-labels.ts`). Tests: `welcome-flag.test.ts`, `welcome-reminder-budget.test.ts`; audit row `API-HOME-WELCOME`; e2e sign-up steps expect the home page and the reminder.

### Sign-in speed pass 2 (2026-12-02, branch perf/signin-2step; decisions 2026-12-02 "pass 2")

Corrects "SMS send … not ours" above. After pass 1: customer password ≈ 2.6 s (`srvBotMs` 487, `srvPwMs` 334, `exchangeMs` 1291); staff password step 10.5–11.6 s (`smsSendMs` 8–10 s); staff code step ~6 s.

- **reCAPTCHA Enterprise warmed** (`lib/auth/firebase-client.ts` `warmRecaptcha`): the project enforces Enterprise for phone sign-in, and then Firebase never uses the v2 verifier we warmed; its first send per page fetched the reCAPTCHA config, loaded and started `enterprise.js` and only then sent. `initializeRecaptchaConfig(auth)` now runs once per page at the first touch of the sign-in form (sends nothing). The v2 warm-up stays as the AUDIT/refusal fallback. `captchaWarmState()` feeds `auth_timing.captchaWarm`.
- **Staff code step opens at once** (`lib/auth/background-send.ts`): when the API answers `staff_code` (password verified), the step opens and the SMS send runs behind it. Lead while sending: `auth.staffLeadSending`; then the usual `staffLead` and a polite `auth.staffCodeSent`. A failed send shows the usual error and enables "Send again" at once. The code check waits for the newest send; "Back" drops a late answer; resends go through the same slot. Firebase sends are queued in `sendPhoneCode` (one at a time; they share the verifier and the confirmation).
- **Warm API connections** (`apps/api/src/auth/keepalive-http.ts`): siteverify and `signInWithPassword` go over one `node:https` keep-alive agent (60 s idle; one retry only for a socket the server had closed while idle). `POST /v1/auth/warm` (no body, 204, no state; outside calls at most once per 20 s per process) is called by the sign-in page at the first touch and later focus (every 15 s at most, `lib/auth/warm-api.ts`). Measured from Raipur: siteverify cold 487–663 ms vs warm 39 ms.
- **Unchanged on purpose:** Cloudflare still decides before the failure count and the password check (running them side by side would let anyone lock or hammer an account without passing the check); the token exchange still finishes before navigating (Bearer tokens only, `session-ended-race`); the staff code confirm stays in the browser (a server-side code check was declined by the founder on 2026-12-03, Q-SIGNIN2).
- **Expected:** customer ~2.6 → ~2.0 s (warm `srvBotMs` ~40 ms); staff password step on screen ~11 → ~2.5 s (`codeStepMs`), SMS send ~2–5 s faster when `captchaWarm=ready`. Measure with the spec 12 `auth_timing` query.

### Staff code step: code complete → admin (2026-12-03, branch perf/signin-confirm; decisions 2026-12-03 "Staff confirm speed")

Founder video (live site, before pass 2): the code was filled by SMS autofill and "Checking…" was still up 3.5 s later. "Checking…" stays until the admin page replaces the sign-in page (the busy state is kept while `leaving`), so the landing is part of it. The round trips, in order (estimates from the pass-2 medians: `codeConfirmMs` ~3 s, `apiMs` ~2.3 s incl. `exchangeMs` ~1.3 s; landing never measured):

| #   | Step                                                                                                                                        | Before                  | After                                                                                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | Auto-submit on the 6th digit (`use-auto-submit-code.ts`, also on SMS autofill)                                                              | 0 (existed)             | 0                                                                                                                                                                                                                                                                                                                                                   |
| 1   | Wait for the SMS send the code belongs to                                                                                                   | ~0 (not measured)       | ~0, now `sendWaitMs`                                                                                                                                                                                                                                                                                                                                |
| 2   | Firebase confirm: Google `accounts:signInWithPhoneNumber` + `accounts:lookup` + saving the session                                          | ~3 s (`codeConfirmMs`)  | unchanged (Q-SIGNIN2); now split `fbVerifyMs` / `fbLookupMs`                                                                                                                                                                                                                                                                                        |
| 3   | `getIdToken()` of the fresh phone session                                                                                                   | 0 (cached, not forced)  | 0                                                                                                                                                                                                                                                                                                                                                   |
| 4   | `POST /v1/auth/password` with the phone token + staff challenge (API: password check beside the revocation check, DB; Server-Timing `srv*`) | ~1 s                    | no change expected (the connection was just used; the warm call at step open is usually a no-op under its 15 s throttle)                                                                                                                                                                                                                            |
| 5   | `signInWithCustomToken`: Google `accounts:signInWithCustomToken` + `accounts:lookup` + saving                                               | ~1.3 s (`exchangeMs`)   | unchanged (must finish before navigating, `session-ended-race`); now `fbTokenMs`                                                                                                                                                                                                                                                                    |
| 6   | `router.push('/admin')`: route payload + admin chunks, never prefetched for staff (pass 2 prefetched only the customer landing)             | est. 0.5–2 s on a phone | prefetched when the code step opens (`router.prefetch(afterSignInPath({ role: 'admin' }))` + the `admin-api` chunk); `router.prefetch` defaults to `PrefetchKind.AUTO` (Next 16 `prefetchRoute`: PPR strategy, i.e. the static shell; with no `loading.tsx` on `/admin`, how much of the payload that covers is not verified on the deployed site)  |
| 7   | On `/admin`: `admin-api` chunk, then `GET /v1/me` before any section shows (skeleton)                                                       | est. 0.3–0.8 s          | 0: the frame starts from the access lists of the sign-in answer (`lib/auth/signin-me.ts` keeps only `permissions` + `allCitiesPermissions`, memory only, 15 s, cleared on sign-out; `initialAccess` / `accessAfterRefresh` in `admin-nav-permissions.ts`); `/v1/me` still runs behind it and replaces it (a failed refresh keeps the seeded access) |
| 8   | The section's own data                                                                                                                      | after 7                 | starts at once                                                                                                                                                                                                                                                                                                                                      |

Nothing about the checks changes: the second factor, the API's checks of the phone token (same account, ≤ 5 min, once) and its permission checks on every admin call are as before; the seeded access is the API's own `meView` from that sign-in and only decides what the menu shows. The client claims are not read. Tests: `apps/web/test/staff-confirm-speed.test.ts`. Queued: dropping the SDK's `accounts:lookup` of the throwaway phone session (one Google round trip, ~0.3–0.6 s) by checking the code with one direct Identity Toolkit call from the browser (Q-SIGNIN3).

## My vehicles: edit (2026-11-14, user)

User: "in my vehicle theres no option to edit the already added vehicles". Each vehicle card has Edit (pencil) beside Remove; the edit form opens in place of that card, prefilled (type, make, model, year, fuel, registration, odometer), with Save and Cancel — one form open at a time. Same checks as adding. Demo store `updateVehicle`; API `PATCH /me/vehicles/:id` when the account area moves to the API. Analytics `click` id `vehicle_edited`. Test `e2e/qa-regressions.spec.ts` "account: a saved vehicle can be edited".

## Sign-up offers checkbox (2026-12-20, founder)

The profile step of sign-up (name, email, password) has an unticked checkbox "Send me offers and deals on WhatsApp" with the line "Turn off any time in Account." (en + hi, `auth.offersOptIn`; "At most two a week." left the line on 2026-12-24, founder; the limit itself is unchanged). Never pre-ticked. The choice is sent with the first name save (`PATCH /v1/me`, optional `offersOptIn`, only with a name; ignored on any later save), since 2026-12-24 before the password is linked. A box changed between two presses of "Create account" is then saved like the switch in Account. Ticked records the marketing consent (append-only row, source `signup`); the details, the consent rule and the events are in spec 10 "Utility picture welcome and occasional WhatsApp opt-in cards" and spec 12.

## Email verification to order (setting, 2026-11-14)

User: "make it admin-configurable".

- **Customers:** placing orders (COD or online), payments, service bookings and reviews need a verified **phone**. A verified **email** is needed only when the admin switches on `customers.require_verified_email` (site-wide, off by default).
- **Staff and partners:** they still need both (`requireVerified`).
- **Implementation:** API middleware `requireCustomerVerified` (`apps/api/src/middleware/auth.ts`). Tests: `apps/api/test/auth.test.ts`, "customers order with a verified phone; email only when the admin requires it".
- **Website:** it never blocks on its own. It shows "verify your email" only when the API answers `VERIFICATION_REQUIRED`.

## Built: saved addresses, vehicles and profile on the API (2026-11-15; design `docs/superpowers/specs/2026-11-15-account-api-design.md`)

- **No schema change.** `addresses`, `vehicles` and `users.language` already carried version, soft delete and the one-default partial unique indexes; no migration.
- **Routes** (`apps/api/src/routes/account.ts`, signed-in customer only, own rows only): `GET/POST /v1/me/addresses`, `PATCH/DELETE /v1/me/addresses/{id}`, `POST /v1/me/addresses/{id}/default` (`kind` shipping|billing), `GET/POST /v1/me/vehicles`, `PATCH/DELETE /v1/me/vehicles/{id}`; deletes take `?version=`. `PATCH /v1/me` now uses the shared `ProfilePatchDto` (name NFKC + cleaned, 2 to 60 characters, too long is refused, not cut; `language` en|hi).
- **Repository** `packages/db/src/repo/account.ts`: every function takes the session's user id (a foreign or deleted id is 404), edits and deletes are compare-and-set on `version` (stale = 409 `STALE_VERSION`), creates take a `users` row lock so two racing requests cannot pass the limit of 10 (`LIMIT_REACHED`, 422). The PIN must exist in `pincodes` (`UNKNOWN_PINCODE`, 422); city and state are derived from it (never sent by the client, bodies are strict). A PIN outside a live city (or switched off) saves, and the address answers `serviceable: false` so checkout can say "we don't deliver here yet". The first address becomes the default shipping address; setting another default clears the old one in the same transaction. Registration is normalised (upper case, no spaces or dashes, 4 to 12 letters/digits); the same number twice for one customer is 409 `DUPLICATE_REGISTRATION`.
- **Audit and events:** every change writes `audit_log` (`address.created|updated|default_set|deleted`, `vehicle.created|updated|deleted`, `user.profile_updated`) and a server event in the same transaction (spec 12); never the contact name, phone, address text or registration number.
- **Limits:** 10 live addresses and 10 vehicles per customer; writes 60 an hour per customer (`ACCOUNT_WRITE_RATE`) on top of the global per-user limit.
- **Shared:** `@mechdost/shared/account` (Zod-free constants and normalisers) and `account-api` (strict request and response schemas).
- **Website** (real sign-in, `AUTH_MODE === 'firebase'`; the demo keeps its browser copy): `components/account/account-api-sections.tsx` (lazy) renders addresses, vehicles and profile from the API; a stale save reloads the list and says so; empty states offer one action. Profile edits also update the browser account used for the greeting. Strings: namespace `accountApi` (en + hi).
- **Not built:** a map pin picker in the address form (the API accepts `lat`/`lng`; the form does not ask yet), phone/email change (re-verification flow), account deletion (support flow, spec 09), billing-default control in the UI (API has it).
- **Tests:** `packages/db/test/account.test.ts`, `apps/api/test/account.test.ts`, `packages/shared/test/account.test.ts`; UI state audit rows `ACC-VEHICLES-DATA`, `ACC-ADDRESSES-DATA` (none / one / limit / long Hindi text).

## Account deletion request (2026-11-15, support next tier item 7)

Built as a support request: `POST /v1/support/deletion-request` (spec 09 "Account deletion request"; the route lives in the support stack, not under `/me`, so it shares the ticket guards and limits). The request is blocked while the customer has an open order, service job or refund, and support confirms it as a step of its own (`customers:block`). **The deletion itself (what is anonymised, what is kept) is not built**: Q122. `users.deletion_requested_at` is stamped when the request opens.

## Privacy (built 2026-11-15, catalogue tier 2 item 6; migration 0068)

- **Where:** Account -> Privacy (`/account/privacy`, real sign-in builds). Routes (all `/v1/me/...`, signed in, `account:read` to read, `account:write` to change, user id from the session): `GET /me/privacy`, `PUT /me/privacy/consents/{purpose}` `{granted}`, `POST /me/data-exports`, `GET /me/data-exports/{id}/download`.
- **Consents per purpose:** only purposes that change what MechDost does today are shown: `marketing` (offers in the bell and push) and `analytics` (page and click events from this browser). `location`, `share_with_partner` and `whatsapp` stay in the database list and appear when a feature uses them. A grant or withdrawal is a new row in the append-only `consents` table (trigger `consents_append_only`; source `account_privacy`; notice version `MARKETING_NOTICE_VERSION` / `CONSENT_NOTICE_VERSION`); a repeat of the same answer writes nothing. Effective at once: marketing switches the promotional notice preferences off (the same path as Account -> Notifications), analytics also saves the choice in this browser, which stops sending events. Events: `consent_changed` (analytics) and the existing `marketing_consent_changed`.
- **Data download:** `data_export_requests` (one active per person by partial unique index; one new request per 24 h, a failed one does not count). The worker builds JSON (profile, addresses, vehicles, consents, notification preferences, orders with lines, service requests, support request headers, reviews, coins; 500 rows per list, `truncated` names cut lists; never other people's data, staff notes, password hashes or payment instruments) into the row (max 2 MB, otherwise `failed` / `too_large`). The "private, short-lived link" is the authenticated download route: owner only (foreign id 404), valid 24 h, `Cache-Control: private, no-store`, then the worker clears the file (status `expired`). `audit_log` rows `data_export.requested|ready|failed|downloaded` (no content); events `data_export_requested|ready|failed|downloaded`. Rate limit: 5 requests/hour/person.
- **Account deletion:** the Privacy page only has the entry point. It links to Account -> Support with `topic=account_deletion` (`apps/web/src/lib/privacy-hooks.ts`, `ACCOUNT_DELETION_HOOK`), because the deletion request is the support ticket kind from "Support next tier" (spec 09), which is not on this branch. No second deletion system was built. Queued as Q140.
- **Not built:** deletion itself (staff-confirmed, spec 09), `users.deletion_requested_at` stays unused, purposes `location`/`share_with_partner`/`whatsapp` in the UI, export of support message text, a staff view of a person's export history.

**Personalisation consent (2026-11-26, shopping personalisation phase 2; migration 0102):** a third purpose `personalisation` ("Remember what I view on all my devices", opt-in, notice `2026-11-26`). Granted: the API keeps the last 20 viewed products (2026-12-13; the row shows the newest 8) (`recently_viewed`); withdrawn: the rows are deleted in the same transaction; the data export lists them (`recentlyViewed`). The row is one horizontal strip of image tiles (about 2.7 / 5 / 6 visible by width); on a hover-capable mouse it drifts once for at most 4 s after it first scrolls into view (the WCAG 2.2.2 five-second exemption, so there is no Pause button) and hover, press, click, wheel, focus or a key stops it for the page view (decision 2026-12-13). The account overview shows the recently viewed list with Clear and the device switch "Remember products I view on this device". Sign-out forgets the browser list.

## Built: Account → Wishlist (2026-11-15)

A new account section `wishlist` (real sign-in only; `lib/sections.ts`): saved products newest first with photo, brand, name and a remove button; empty state with "Browse the shop". See spec 02. At sign-in or sign-up the guest cart is merged into the saved cart (spec 03).

**Signed-out account (2026-11-29, founder: "this looks very ugly"):** a signed-out visitor sees one centred card: icon, "Sign in to see your account", one line, one Sign in button returning to the same section (plus the guest support link on Support). No "Welcome back." intro (the layout hands the intro to `AccountFrame`, which shows it only to a signed-in person) The "On this device" orders/services/quotes block shows under the card only for lists that loaded with at least one row (a demo-mode guest order or quote); never a loading or error box, and nothing when empty. `/account/vehicles` is a 308 to `/garage`.

**Account frame (2026-11-16):** `app/[locale]/account/layout.tsx` holds the heading, `ClientMessages` and `AccountFrame` (signed-out card, partner pointer, section bar); `/account` and `/account/[section]` render `AccountSectionBody` only, so switching sections never remounts the frame or reloads (decisions 2026-11-16; `e2e/no-reload-navigation.spec.ts`).

## Sign-in error messages (QA pass 4, 2026-11-16)

- Signed in with an account that has no name: the sign-in page says "You're already signed in." (`auth.alreadySignedInNoName`) with the same account link, never "signed in as ." (like `account.helloNoName`).
- Phone-code send failures are mapped by the pure `phoneSendFailFor(code)` in `lib/auth/auth-errors.ts`: `auth/invalid-phone-number` -> phone field error; `auth/invalid-app-credential`, `auth/missing-app-credential`, `auth/captcha-check-failed` -> security-check message (`errBotCheck`); `auth/too-many-requests`, `auth/quota-exceeded` -> `errTooManyCodes`; `auth/network-request-failed` -> `errNetwork` ("check your connection"); anything else (incl. `auth/operation-not-allowed`) -> `errSend` ("We could not send the code. Try once more, or call …", 2026-12-24). The partner status check has the matching `statusErr_network`.
- **One silent second try** (2026-12-25; since 2026-12-01 only for a refused reCAPTCHA token). A send that fails in a way that may pass is tried once more after 0.7 s with a new verifier on a fresh host (`sendWithOneRetry` and the list `MAY_PASS` in `lib/auth/phone-send.ts`, event `auth_code_retry`), for every caller of `sendPhoneCode`. The screen gets one answer, so no error shows between the two.

  | Tried once more                              | Why                                                                       |
  | -------------------------------------------- | ------------------------------------------------------------------------- |
  | no code at all                               | a script of Google that did not load or answer                            |
  | `auth/network-request-failed`                | no answer, or one that could not be read                                  |
  | `auth/internal-error`                        | a fault, not a refusal                                                    |
  | `auth/internal-error-encountered.`           | Google's words for its error 500 (the SDK makes a code out of them)       |
  | `auth/the-service-is-currently-unavailable.` | Google's words for its error 503                                          |
  | `auth/invalid-recaptcha-token`               | the check refused an old or used token; a new verifier gets a new one     |
  | `auth/captcha-check-failed`                  | the same; not when the person closed the check or it timed out after 60 s |
  - _Every other code is told at once_, above all limits (`auth/too-many-requests`, `auth/quota-exceeded`), a refused number, region or project, `auth/invalid-app-credential` (it may be Google's verdict on the visitor) and any code with a number in it (`auth/error-code:-39`). `test/auth-phone-send-retry.test.ts` holds this table and the code equal.
  - _What is counted:_ one request of the person. Our server hears `requested` once, and `send_failed` with the last code only when the second try failed too (`request_count`, "Who asked for a code"; the row has room for one code). `auth_code_failed` and Sentry name both codes.
  - _Time:_ both tries share 60 s; the second gets what the first has left, and there is none with less than 10 s left. If the second one runs out of that time, the person hears why the first one failed.
  - _The step decides_ (`lib/auth/code-step.ts`): Back, "Change number" and leaving the page give a running send up at once: the screen is free, and there is no second try. The abort ends our waiting, not Firebase's SDK: while Google's check of that send is still running, its SMS can still go out, and one Google had already accepted arrives. A new send to **another** number goes at once; to the **same** number it waits until the old one has ended or its minute is up, so the SMS that arrives last holds the code that fits. "Resend code" pressed after a failure is itself the second try.
  - _Two codes:_ if the first try did reach Google, two codes arrive and only the last fits. The wrong-code message says "Use the latest code sent to your phone." (also right after "Resend code").
  - _A send always answers._ The SDK's verifier throws from every method once it is cleared; it is let go before it is cleared, so a dead one can never fail the sends after it.

- A warmed verifier older than 90 s is replaced at send time; `invalid-/missing-recaptcha-token` and `recaptcha-not-enabled` show the bot-check message instead of the generic one (2026-12-01).
- Every failed step (since 2026-12-24 not only send and confirm) records `auth_code_failed` with its code and is reported to us for every visitor (spec 12). Tests: `apps/web/test/auth-send-errors.test.ts`.

## Change password, Security card, header Sign out (built 2026-11-22, user request, Q213)

- **Where:** Account -> Profile has a **Security** card under the profile form (real sign-in builds; the demo has no Firebase account, so the card is not shown there). Two blocks: **Change password** (current, new, confirm; show/hide on each) and **Delete my account** (the request link, moved here from Account -> Privacy; it still opens the one deletion request in Account -> Support, staff confirm, nothing is deleted from the page).
- **How it works (changed 2026-11-29, see "Change password: keep other devices" below):** the browser sends `{ currentPassword, newPassword, signOutOthers }` to `POST /v1/me/password`; the API re-proves the current password, applies the shared password rules, sets the new password with the Admin SDK and hands this browser a new session. (Until 2026-11-29 this was client-side re-authentication + `updatePassword`.) Firebase is imported on submit only. Pure checks and error mapping: `lib/auth/password-change.ts` (unit-tested).
- **Errors:** wrong current password (`auth/wrong-password`, `auth/invalid-credential`), weak (`auth/weak-password`), too many attempts (`auth/too-many-requests`), requires recent login (sign out and in, then retry), no connection, unavailable. Success: "Password changed."
- **Sessions:** Firebase ends every session of an account on a password change, this device's too (verified on the Auth Emulator 2026-11-29). Since 2026-11-29 the person chooses whether the other devices stay signed in: see below. (Before: "Firebase ends the other sessions; no extra endpoint.")
- **Sessions: stale "Signed in as" fixed, "Sign out of all devices" (founder 2026-11-28 23:05; research `docs/superpowers/specs/2026-11-28-sessions-devices-research.md`).**
  - _Bug and fix (real mode)._ The site keeps its own saved session (`demo/session`) beside the Firebase one. When Firebase ends its session elsewhere (password change on another device, staff role removed, account disabled, "sign out of all devices") the site session used to stay: pages said "Signed in as ..." while every API helper failed with `AUTH_REQUIRED` and "Try again" could never work. Now `lib/auth/session-ended.ts` clears the site session once, without a reload (`forgetAccountOnDevice()` in `lib/auth/sign-out.ts`, the same local clean-up the sign-out button runs) and sets a one-shot note (`lib/auth/session-ended-flag.ts`, `sessionStorage`) that `SessionEndedNotice` shows above the sign-in card ("You were signed out on this device. Sign in again to continue." / Hindi): `PortalGuard`, the login form, the account signed-out card. Two triggers: (1) `currentIdToken()` reports "no Firebase user" **only after `authStateReady()`** finished and only when the site session says signed in (so a page that just loaded, or a sign-in that has not yet written the site session, never triggers it); (2) an API 401 with code `TOKEN_REVOKED` seen by `admin-api` / `orders-api` (loaded on a 401 only) also signs the local Firebase user out. A new sign-in clears the note. No new Firebase import anywhere (JS budget). Tests: `apps/web/test/session-ended.test.ts`, `session-ended-race.test.ts` (regression for this bug). **2026-11-29 (live bug, founder: plain signed-out /account looked broken):** the note stored a bare `'1'` kept until the next sign-in, so one ended session kept "You were signed out on this device" on every signed-out page of that tab. It now stores the end time and shows only for 5 minutes (`SESSION_ENDED_FRESH_MS`); an old `'1'` counts as stale. Regression tests in `session-ended.test.ts` ("the note is one-shot, not sticky").
  - _Sign out of all devices._ Account -> Profile -> Security, real sign-in only (the demo has no Firebase account, so the section is not rendered there). One line of help, a quiet button, an inline confirm (focus lands on "Keep me signed in"), busy state, errors in a polite live region; on success the normal local sign-out runs (`signOutEverywhere()`, which signs out this device only, hence it follows the API call). API `POST /v1/me/sessions/revoke-all` (`apps/api/src/routes/sessions.ts`): signed in (revocation checked), 5 per hour per user, `PasswordAuthority.revokeSessions(uid)` (503 `UNAVAILABLE` when the deployment has none, nothing written), drops the caller's cached session, then `recordSessionsRevoked` writes `audit_log` `auth.sessions_revoked` (actor = entity = self) and the server event `account_signed_out_all` in one transaction. Other devices are out within about a minute (the 60 s session cache), then show the note above. Includes this device (Q-SES-2); the device list (separate builder) will add per-device and "all other devices" actions. Tests: `apps/api/test/sessions-revoke-all.test.ts`, `apps/web/test/sign-out-all.test.ts`.
- **Analytics (spec 12):** `click` ids `password_change_ok`, `password_change_failed_<wrong_current|weak|rate|recent|network|unavailable>`, `password_change_invalid_<reason>`; no password or personal data.
- **Header Sign out:** signed in, a coloured "Sign out" button sits at the top right next to the account link (`components/auth/account-link.tsx`; accent-soft fill, accent-button border, 44 px, icon + text from 640 px except 1024-1279 px, name always accessible). It loads the sign-out code on the click, goes home and shows a short status ("You are signed out."). Account -> Profile and the partner card keep a Sign out button in the same coloured style.
- **Tests:** `apps/web/test/password-change.test.ts`, `account-security-signout.test.ts`, `signed-in-header-fit.test.ts`, `site-chrome-fit.test.ts`; state-audit row `API-ACC-SECURITY`.

## Change password: keep other devices signed in unless they opt out (founder 2026-11-29; research `docs/superpowers/specs/2026-11-28-sessions-devices-research.md` § 7; migration 0119)

Founder: "a password change shouldn't end a sign in unless they opt: sign out of other devices during the password change".

- **UI** (Account -> Profile -> Security, change-password form): after the three password fields, a checkbox **"Also sign out of my other devices"**, **unchecked by default** (`name="signOutOthers"`), with one help line that follows the box: unchecked "Your other phones and computers stay signed in.", checked "They will need the new password." (`account.pwSignOutOthers`, `pwKeepHelp`, `pwOthersHelp`; en + hi). After a successful change the device list reloads (window event `mechdost:devices-changed`). New failure message `pwFail_same` (server-side "different from current"). Click ids `password_change_ok_keep` / `password_change_ok_others`; server event `account_password_changed { signOutOthers }` (spec 12).
- **API `POST /v1/me/password`** (`routes/password.ts`; signed in, revocation checked, strict Zod body `ChangePasswordBody`): wrong current password 401 `INVALID_CURRENT_PASSWORD` (counted before the check on the account's hidden sign-in count, shown here as a visible wait because the caller is that account, a session signed in within 5 minutes skips it (the same daily escape budget), fail closed, 429 `ACCOUNT_LOCKED` + `Retry-After` inside a wait; a right current password clears it; Q-SEC-3 2026-12-03, was a separate 5-per-15-minutes count), new password refused 400 `WEAK_PASSWORD` (shared policy `packages/shared/src/password-policy.ts`, also used by the forms) or `SAME_PASSWORD`, 409 `NO_PASSWORD`, 5 changes per hour per account, 503 without a password authority. Answer `{ status: 'changed', customToken }`; `Cache-Control: private, no-store`. Audit `auth.password_changed { signOutOthers, revokedOthers }` (no password data) and the server event, in one transaction.
- **Unchecked (default): other devices stay.** Firebase ends every session on a password change (including those of devices that stay), so each live device row **that was still a valid Firebase session just before the change** is stamped (`created_at`/`rotated_at` at or after Firebase's boundary read before the change, or stamped with that boundary; the caller's row always; older live rows are ended `password_changed`, security review 2026-11-29) `user_sessions.survives_change_at` = Firebase's `tokensValidAfterTime` of this change, and the device **resumes**: the browser keeps its **resume secret** (`localStorage` `mechdost-device-key`, `lib/auth/device-key.ts`, saved from the `resumeKey` in the response body of a password sign-in, a password change and a resume, **never from a token**: the token claim `mds` is only a public session id; cleared on sign-out and on refusal) and when Firebase reports its session ended (`currentIdToken` finds no user, or a 401 `TOKEN_REVOKED` / `SESSION_ENDED`) it calls `POST /v1/auth/resume { key }` (`routes/auth-resume.ts`) before the site session is ended, single-flight across tabs (Web Locks).
- **Resume rules**: row live and stamped; the stamp equals Firebase's current `tokensValidAfterTime` (a reset, "sign out of all devices", a later change or a role removal moves it, so none can be undone; such a row is ended `password_changed`); account `active`, no `full` block, not disabled in Firebase; last active within 30 days (else ended `idle_expired`). One conditional UPDATE rotates the key and spends the stamp (race: one winner, others 409 `RESUME_RETRY`). An old key shown again after a 60 s grace ends the row (`resume_replay`, audited `auth.session_replay_detected`); inside the grace it is `RESUME_RETRY` (two tabs). Success is audited `auth.session_resumed`. **Staff**: the resumed token never carries `staff_2fa` (same for the device that changed the password), so staff powers stay withheld until a fresh phone code. Every refusal is the same 401 `RESUME_REFUSED`. Limits per IP 60/h and per key 10 per 15 min, fail closed.
- **Checked: other devices end.** Every other live row is revoked `password_changed` (resume refused, 401 on their next call), this device keeps its row (new key, new Firebase session via the custom token).
- **Forgot password keeps signing out everywhere** (decision: a reset is often used after a takeover). A reset by phone code or email is a Firebase-side change that stamps nothing, so no device can resume; the "password changed" notice path (page call and sign-in catch-up) ends the device rows made before the change and not stamped with it (`revokeSessionsPredatingChange`), and a resume of an unstamped row is refused.
- **Security review 2026-11-29 (migration 0121):** (1) only rows valid in Firebase just before the change are stamped (above), and role removal ends device rows in its own transaction (fails closed); (2) the claim is `user_sessions.public_id`, the secret is separate and body-only; rows made before 0120 (no public id) still work as before through the old claim-key fallback but cannot resume, and upgrade on their next password change.
- **Notice email** unchanged (`tokensValidAfterTime` still moves; the browser still calls `/auth/password-changed`).
- **Limits** (documented): sessions without a row (phone-code sessions, sign-ins from before the device list) cannot resume and end on any password change; the request that discovers an ended session is not retried automatically; a crash between Firebase and the database leaves other devices to sign in again.
- **Tests**: db `user-sessions-resume.test.ts` (stamp, race, replay lookup, predating revoke), api `password-change-resume.test.ts` (keep and resume, sign out others, wrong password and its own limit, weak/same, hourly limit, staff, rotation and replay, race, Firebase moved on, deactivated/disabled/idle, reset path, per-IP limit), web `device-key.test.ts`, `session-ended-resume.test.ts`, `password-change.test.ts`, `account-security-signout.test.ts`.

## Shop accounts cannot buy (built 2026-11-22, user request)

- **Rule:** a signed-in account holding `seller_owner` or `seller_staff` (shared `isSellerAccount`) never orders on the website. Browsing the catalogue stays.
- **API (spec 13):** `forbidSellers` (and `forbidSignedInSellers` for the guest-public checkout quote) answer **403 `SELLER_CANNOT_ORDER`** on cart writes (`POST/PUT /me/cart/*`: add, merge, re-order), `POST /checkout/quote` (when signed in), `POST /orders`, `POST /checkout/coupon` and customer `POST /quotes/*` (ask, message, accept, pay). Reads stay. A seller who also holds a MechDost staff role is blocked too. Workshop accounts are **not** sellers and are unaffected.
- **Web:** for a shop account (`useIsSeller`) add to cart / stepper hide, the cart shows the note instead of Checkout and the bulk-quote link, Checkout shows the note and a "Continue shopping" link, the product page shows the note (`cart.sellerCannotOrder`, English and Hindi).
- **Tests:** `apps/api/test/seller-cannot-order.test.ts` (owner, staff, seller + staff role, customer, support staff, guest), `apps/web/test/seller-no-buy.test.ts`.

## Email links (2026-11-23, changed 2026-11-24)

Verification and reset links open `/auth/action` on our domain (`components/auth/email-action.tsx`, pure helpers `lib/auth/email-action.ts`; the page also still handles `verifyAndChangeEmail` and `recoverEmail` links). Resetting through a Firebase code is the right mechanism: Firebase Auth holds the password and the API checks it with `signInWithPassword`. Events in spec 12; tests `apps/web/test/email-action.test.ts`, `apps/web/e2e/email-action.spec.ts`.

## Account emails: sent by our API (decision 2026-11-24)

Firebase refuses a custom action URL for the project (`EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`), so Firebase's own mail is not used. The API makes the one-time code with the Admin SDK and sends the email through the outbox and Resend (spec 10, templates `auth_verify_email` and `auth_password_reset`, English and Hindi); the link is `{WEB_BASE_URL}/auth/action?mode=…&oobCode=…&lang=…` (`/hi/…` for Hindi). Runbook: `docs/runbooks/firebase.md` "Email links on mechdost.com".

**Password-changed notice (decision 2026-11-24, revised after the security review).** After a reset (`/auth/action`), a signed-in change (Account, Security) or a phone-code reset, the page calls `POST /v1/auth/password-changed {email, locale}` (best effort, `keepalive`, never blocks or fails the change). The API never trusts the call: it asks Firebase (`getUserByEmail`) for the account record. Firebase moves `tokensValidAfterTime` on every password change or reset (it ends other sessions); the Admin SDK does not expose `passwordUpdatedAt`, so that is the record used, and it only counts when it is within the last 10 minutes (and not in the future) and not within 10 seconds of `metadata.creationTime` (a new account is not a change). The mail goes to the address on the Firebase record, never the one in the request. `auth_password_changed` is queued once per change (dedupe key `auth_password_changed:{uid}:{changedAt ms}:email`) through the outbox; the answer is always `200 {status: accepted}` for an unknown address, a stale change, a repeat or a Firebase failure (same 600 ms minimum duration as the reset). Limit, fail closed: 20 requests per IP per hour (429 past it). There is deliberately no per-address budget (an attacker could use it up just before a takeover and so hide the change from the owner), and only a found change is remembered, for 30 s, so repeat calls do not each ask Firebase; "nothing changed" is never remembered. No Turnstile: the caller has just proved control of the address, nothing in the request creates a mail that Firebase's own record does not justify, so the most an attacker can cause is one mail per real change. The address is length-limited (254) before it is trimmed.

**Sign-in catch-up.** The page call can be blocked or never made, so the first successful password sign-in (`POST /v1/auth/password`, after the answer is ready, fire and forget, failures only logged) asks Firebase for the account's record by uid and queues the same notice with the same dedupe key when the change is within the last 10 minutes. There the creation guard is the whole window (sign-up sets the password just after creating the account, and its first sign-in must not read as a change). One mail per change whichever comes first. Known limits: any other event that moves `tokensValidAfterTime` (a staff role removal revokes sessions) inside the window, plus a call or sign-in, would also announce a change; the mail goes only to the account's own address and says what to do if it was not them. A takeover older than 10 minutes by the time of the first sign-in is not announced. No server-side password change exists today (staff sign-in checks a password, never sets one).

- **Turnstile in the browser across forms (fix 2026-11-24):** the check started early in one form (sign-in, on first touch) is reused only while that same container is on screen; after a switch (sign-in → "Forgot password" → reset by email, or to sign-up) a fresh check runs in the current container. Test `apps/web/test/turnstile-stale-widget.test.ts`.
- `POST /v1/auth/password-reset-email {email, locale, turnstileToken}` (public): per-IP 10/hour, Turnstile (`TURNSTILE_FAILED` 400), per-address 3/hour (hash of the lower-cased address, counted before any lookup). The answer is always `200 {status:'accepted'}`: unknown address, address over its limit and a Firebase or database failure all look the same (failures only in the log), and every answer takes at least 600 ms. Limit store or Cloudflare down: `AUTH_UNAVAILABLE` 503 (fail closed). Only an existing account gets a mail.
- `POST /v1/auth/verification-email {locale?}` (signed in): 5/hour per account. The address is read from the caller's Firebase account (never from the request); already verified or no email: `200 {status:'not_needed'}`, else `{status:'sent'}`. Firebase failing: 503.
- Sign-up: after the API has signed the person in again (linking turns the Firebase session into a `password` one, which the API refuses) the web asks for the verification mail; a failed send is not fatal, the account area offers "send again". The forgot-password email form carries the Cloudflare check.
- Not built: email change (`verifyBeforeUpdateEmail`), because the app has no such screen; the action page already handles `verifyAndChangeEmail`.
- Tests: `apps/api/test/auth-emails.test.ts` (link building through the real mail sender, same answer for unknown addresses, limits, sign-in required), `packages/shared/test/email-action-link.test.ts`, `email-templates.test.ts` (en and hi), `apps/web/test/auth-email-requests.test.ts`.

## Note 2026-11-24: sign-in screen-reader regions

The assertive alert region is cleared whenever the form-level error clears (step change, new submit, code resent), so an old error is never re-read on the next step. Test: `apps/web/test/login-announcer.test.ts`.

## Codes submit themselves (user, 2026-11-25)

"If the code entered matches you can directly accept it without having them to click the submit button." Only the server can say a code is right, so every fixed-length code field submits **by itself, once per distinct complete value**: typed, pasted ("123 456", "123-456", a whole SMS) or autofilled (`autocomplete="one-time-code"`, `inputmode="numeric"`, `pattern`). One shared hook, `lib/auth/use-auto-submit-code.ts` (pure rules in `lib/auth/auto-submit-code.ts`, test `apps/web/test/auto-submit-code.test.ts`).

- Never while a request runs (the Submit button or an earlier auto-submit), never again for a value already tried (right or wrong); editing the field and completing it again tries again; the hook waits while `ready` is false (an unsolved check) and then sends once.
- Wrong code: the existing error shows, focus stays in the field and the text is selected, so typing replaces it. Right code: continues exactly as Submit would.
- The Submit button stays visible (fallback, keyboard and screen-reader users) and shows its busy state during the auto-submit. "Checking code…" goes to the live region (login) or an `sr-only` status line (portal, partner status).
- WCAG 3.2.2 (On Input): a helper line under the field says so beforehand: "We check the code as soon as you enter all 6 digits." (`auth.codeAutoHint`, `shopTier2.statusCodeHint`, `portal.deliveryCodeHint`; en + hi).
- Analytics: `code_submitted { kind: signup|reset|staff|partner_status|delivery, auto, path }` (spec 12); never the code.
- **Forgot password by phone is now two steps**: `forgot-otp` (code only, auto-checked; a right code opens the phone session) then `forgot-password` (new password, set under that session, then the API sign-in). The code used to be sent together with the new password, which a code that checks itself cannot do. Demo: the accepted code is kept in memory and replayed to the demo store with the password.
- Fields and decisions: login sign-up code, staff code, reset code: auto. Partner application status code (`partner-status.tsx`): auto. Shop order **delivery code** (4 digits, `shop-portal*.tsx`): auto, no extra confirmation step exists; each try, auto or not, counts toward the 5-attempt lock. Not changed: account phone/email change (no code field exists: email changes use a link), reset and verify links (no typed code), partner invite (token in the URL), guest support reference + key (two variable-length alphanumeric fields, not one fixed code).
- **Staff code speed (2026-11-25, user: "took more than 30 seconds")**: the password step used the early Cloudflare token and the staff step re-used the same container, so no early check ran and the check began only after the code was confirmed. Now consuming a token clears the early-check record, steps that sign in again (`staff`; until 2026-12-24 also `signup-profile` and `forgot-password`, where the SMS code now does; `startsEarlyCheck`) start a new check as they open, and the staff step runs the bot check beside `confirmPhoneCode`. Expected: code step about 1.4 s (was 20-30 s when the check ran cold), password step unchanged at 1.0 s.
- **Staff sign-in, one bot check (2026-11-25, user: password step "Checking…" ~14 s, code step ~10 s, first try "couldn't finish the security check")**:
  - **Challenge.** `POST /v1/auth/password` takes `turnstileToken` (optional now) and `staffChallenge` (optional). The first staff call (Cloudflare passed, password right, staff, data keyring configured) answers `{status:'staff_code', phone, staffChallenge}`. The challenge is `base64url(payload).base64url(HMAC-SHA256)`, key derived from the keyring's index key (`staff-challenge-v1`), payload `{u: users.id, f: firebase uid, p: phone, exp: +300 s, n: random nonce}` (`apps/api/src/auth/staff-challenge.ts`). Nothing is stored when it is issued.
  - **Second call.** With the phone ID token as Bearer and the challenge, Cloudflare is not asked when: the Bearer is present, the signature is ours, it has not expired, the account found by the identifier is staff and matches `u`, `f` and `p`, and its nonce is counted for the first time (rate store rule `staff_challenge_once`, limit 1, window 360 s, **fails closed**: a use is atomic, a replay or a concurrent twin gets `TURNSTILE_FAILED`). Anything else falls back to the Cloudflare token as before; neither gives `TURNSTILE_FAILED` 400. Everything after is unchanged: per-IP limit, the waits (a wait set between the two calls is skipped with the fresh phone token, Q-SEC-3), the password check, phone token (`STAFF_CODE_MISMATCH` / `STAFF_CODE_EXPIRED` / `STAFF_CODE_USED`), `staff_2fa` claim. A challenge is consumed even if the password then fails (a new bot check is the price of a retry; the client falls back to Cloudflare by itself).
  - **Web.** `passwordSignIn` sends `staffChallenge` instead of a token; if the API says `TURNSTILE_FAILED` the existing retry runs a Cloudflare check (`attemptWithProof`, `createChallengeSlot` in `sign-in-retry.ts`; the challenge is taken only after the phone code is confirmed, so a mistyped code keeps it; test `staff-challenge-client.test.ts`). The staff step starts no early Cloudflare check while it holds a challenge. Without a keyring (development) no challenge is issued and the old two-check flow stays.
  - **No false failure.** `turnstile.ts` no longer gives up at 20 s: a widget that is still working is waited for up to 60 s (a visible challenge: until the person is done); after 8 s **from the button press** (not from the early check started while typing) a calm line "Still checking your browser…" (`auth.stillChecking`, en + hi) shows and is announced in the polite live region; a widget `error-callback` or `expired-callback` still fails at once (retried once silently as before).
    **Changed 2026-12-24** (founder: 44.6 s of "Still checking" and nothing to press): a check that is silent 5 s after the press gets a second, **visible** one beside it (labelled "Security check", announced, `challengeShown: true`), and the first token counts. The slow one is not thrown away. Cause: the check started while typing never answered and the button waited until its 60 s were over (replayed on the old code: 44.7 s). Each check has a widget of its own now; Cloudflare's script gets 15 s, then the next press downloads it again; "Still checking…" is only said while the script is not there. `turnstile-never-silent.test.ts`.
  - **Warm SMS.** `warmRecaptcha` (`firebase-client.ts`) makes and renders the invisible reCAPTCHA verifier on first touch of the sign-in or phone forms; `sendPhoneCode` reuses it. Warming sends nothing: Firebase asks reCAPTCHA for a token and sends the SMS only inside `sendPhoneCode`, which the staff step calls after the API verified the password. Side effect: the reCAPTCHA script and its inline badge now load on the sign-in, sign-up-phone and forgot-phone forms in real mode for every visitor (on first touch), not only staff.
  - **Timing.** One `auth_timing` event per attempt (spec 12). Tests: `apps/api/test/auth-staff-challenge.test.ts`, `apps/web/test/turnstile-slow-check.test.ts`, `warm-recaptcha.test.ts`, `auth-timing.test.ts`.

## Devices: "Where you're signed in" (built 2026-11-28; research `docs/superpowers/specs/2026-11-28-sessions-devices-research.md`, migration 0117)

Founder-approved 2026-11-28 (option C, rough place yes, "its fine even if its not the very correct city").

- **Table `user_sessions`** (one row per password sign-in; data model in spec 14 "Data model note: sessions and devices"). The raw
  session key is 256 random bits (base64url) and exists only in the person's Firebase token as the custom claim `mds` (not a
  reserved Firebase claim; custom-token claims persist into every refreshed ID token, like `staff_2fa`). The row keeps its
  SHA-256 hash. `POST /v1/auth/password` inserts the row just before minting the custom token, for customers and for the
  staff phone-code step (the first staff call, password only, writes no row). If the row cannot be written the person still
  signs in (an "earlier sign-in"); if the token cannot be minted the unissued row is deleted.
- **Device label**: the User-Agent is read once at sign-in by a dependency-free parser (`packages/shared/src/devices.ts`) into
  three codes (device kind mobile/tablet/desktop/other, browser Chrome/Safari/Firefox/Edge/Samsung/Opera/other, OS
  Android/iOS/Windows/macOS/Linux/other). The raw string is never stored. Shown as "Chrome on Android" (brand names stay
  Latin on /hi; Hindi word order "Android पर Chrome").
- **Rough place**: DB-IP City Lite (MMDB, CC BY 4.0) read with the `maxmind` reader at sign-in only, in memory. Optional env
  `GEOIP_CITY_DB`; absent or unreadable = no place, everything else works. The client address comes from the existing
  trusted-proxy rule (`clientIp`, `TRUSTED_PROXY_HOPS`), nowhere else. Stored: country code, state name, city name (English).
  **The IP address is never stored.** Display: English "Near Raipur, Chhattisgarh" (state only when there is no city, nothing
  when there is no match); Hindi: the state from the `gstStates` Hindi names (region name mapped to its GST code in
  `devices.ts`), the city only when the cities table has a Hindi name for it (`cities.name_hi`), otherwise the city is left
  out on /hi. Labelled approximate; the DB-IP attribution line shows whenever a place is shown.
- **Auth middleware** (`apps/api/src/middleware/auth.ts`): the claim is part of the session-cache key. On a cache miss, a
  token with the claim must find a live row of the same user, else 401 `SESSION_ENDED`. Tokens without the claim (sign-up
  phone-code sessions, sign-ins from before this release) keep working: "Sign-ins from before today may not be listed", ended
  only by Sign out of all devices. No extra query per request: the row is read on the cache-miss path only;
  `last_active_at` is refreshed by a conditional UPDATE at most once an hour, and a failure there is logged, never fails the
  request. **A device signed out elsewhere is out within about a minute** (the 60 s session cache).
- **API** (`apps/api/src/routes/devices.ts`, all signed in, `private, no-store`): `GET /v1/me/devices` (own live rows, at most
  50, newest activity first, current flagged; the hash is never returned), `POST /v1/me/devices/:id/sign-out` (404 for anyone
  else's or unknown id, 409 `CURRENT_DEVICE` for this device), `POST /v1/me/devices/sign-out-others`,
  `POST /v1/me/devices/current/sign-out` (best effort; the normal sign-out calls it, helper
  `apps/web/src/lib/auth/end-current-device.ts`). Rate limit 60 writes per hour per person plus the per-route user limit.
  Audit rows `auth.device_signed_out`, `auth.devices_signed_out_others`. Repository `packages/db/src/repo/user-sessions.ts`
  (`revokeAllUserSessions(db, userId, reason)` is exported for "Sign out of all devices"; removing a staff role calls it with
  `staff_role_removed`). Since 2026-12-25 it also ends the person's push devices, and so does a password reset; signing
  out other devices from this list does not (spec 10 "Push stops with the sign-in").
- **Web**: `components/account/devices-card.tsx`, lazy, after the Security card, real sign-in only: kind icon, "Chrome on
  Android", "Near ...", "Active now / 3 hours ago / 2 days ago" (IST dates beyond 30 days), "This device" badge without a
  button, inline confirm per device, one "Sign out of all other devices" with confirm, one polite status region, empty state
  with one action, earlier-sign-ins note linking to Security. Strings `devices.*` (en + hi). Events `account_devices_viewed`,
  `account_device_signed_out`, `account_devices_signed_out_others` (spec 12).
- **Privacy notice** gains the "Where you are signed in" section (device type, approximate place and last active are kept for
  security; no IP address), en + hi, `policies.privacy.devices*`.
- **Tests**: shared `devices.test.ts` (parser, place text en/hi, state codes), db `user-sessions.test.ts` (constraints,
  ownership, races, last-active), api `devices-api.test.ts` + `geoip.test.ts` (role leak, 404/409, SESSION_ENDED, legacy
  tokens, rate limit, hourly bump and failure), `admin-people.test.ts` (role removal marks rows), web `devices-card.test.ts`.

## My Garage v3: data and API (built 2026-11-29, migration 0123; design `docs/superpowers/specs/2026-11-29-my-garage-design.md`)

- Rules live in `packages/shared/src/garage/` (`codes.ts`, `rules.ts`, `dto.ts`, `analytics.ts`; subpath `@mechdost/shared/garage`): `partLifeLeft`, `partStatus`, `paperStatus`, `healthScore` (parts 50, papers 25, servicing 25; coverage gate 50% of catalogue weight; renormalised; at least 2 components; a safety part at or below 10% caps the total at 60), `nextServiceDue`, `servicingCompliance`, `garageReminders`, `kmPerMonth`, `isSuspectOdometerJump`, `garageSegment`. Unit tests carry the research worked examples A to D (`packages/shared/test/garage-rules.test.ts`).
- Tables (spec 14): `garage_parts` (catalogue per segment, admin-editable, `confidence` verified / verified_secondary / md_default), `garage_paper_rules` (lead days), `vehicle_papers`, `vehicle_part_checks` (append-only), `vehicle_service_logs`, `vehicle_odometer_log` (append-only) + `vehicle_odometer_reviews`, `vehicle_record_flags`, `garage_reminder_prefs`, `garage_reminder_state`, `garage_reminder_sends`; `vehicles` gains `colour`, `purchase_month`, `body_style` and (0132) `setup_strip_hidden_at`; media owner kind `vehicle_paper`.
- API (all the caller's own vehicles; a foreign id is 404): `GET /v1/me/garage`, `GET /v1/me/garage/full` (every vehicle's full `GarageDto` in one answer, `GarageFullDto`, 2026-11-29: the web's single load; same batched loader, sequential queries), `GET /v1/me/garage/{vehicleId}` (`GarageDto`), `POST|PATCH|DELETE .../papers[/{paperId}]`, `POST|GET .../papers/{paperId}/photo` (WebP, metadata stripped, private bucket, signed URLs from `/v1/garage-photos/{mediaId}/{thumb|large}`), `POST .../part-checks`, `POST|DELETE .../service-logs`, `POST .../odometer`, `POST .../flags`, `POST .../reminders/{key}/done|snooze`, `GET|PUT /v1/me/garage/reminder-prefs`.
- Papers store the printed valid-until date as printed and only the last four characters of a number. Owner rows are "Added by you"; workshop rows are "Verified by workshop"; neither side edits the other's rows, the owner can flag a workshop row.
- Odometer: monotonic per vehicle over _trusted_ readings. A reading the owner flagged, staff voided, or a workshop reading more than max(5,000 km, 3x the 30-day pace) above the last trusted reading (stored as `suspect`) does not count until staff confirm it. One workshop reading per service request (the vehicle-received one); an inspection may repeat it but not change it (409 `ODOMETER_ALREADY_SET`). The vehicle's odometer only moves up, except when its current reading is flagged or voided (then it falls back to the best trusted reading or what it showed before). `voidOdometerReading` (repo only, admin screen later) records staff void / confirm decisions.
- Reminders: daily sweep in the worker (`runGarageReminderSweep`), see spec 10.

## My Garage integration (2026-11-29, builder E)

- The web reads the API through the shared Zod schemas (`GarageListDto`, `GarageDto`, `ReminderPrefsDto`) and turns the answer into the screens' view model in `apps/web/src/lib/garage/from-api.ts` (pure, tested). Calls (all under `/v1`): ONE read of all vehicles `GET /me/garage/full` (was the list plus one call per vehicle) + `GET /me/garage/reminder-prefs` + `GET /me/garage/ai-consent`; odometer `POST /me/garage/{id}/odometer`; paper add `POST .../papers`, edit `PATCH .../papers/{paperId}` (with `version`), photo `POST .../papers/{paperId}/photo`, copy link `GET .../papers/{paperId}/photo`; service log `POST .../service-logs` (labour and parts in rupees, the title is the note or the work listed); reminders `POST .../reminders/{key}/done|snooze` (snooze 7 days); channels `PUT /me/garage/reminder-prefs` (saved WhatsApp and SMS choices are kept; "earlier than usual" = lead days 60/30/14/7); flag `POST .../flags` (target `part_check`, the check id of the card).
- Papers: insurance is two cards (`insurance_tp` third-party, `insurance_od` own-damage; own-damage only shown once added). Facts show as text ("₹4,85,000", "35%"); the form sends paise and a percent.
- What the server does not send is left empty, not made up: the next service only while it is due, spend split only from bills that carry labour and parts.
- `?vehicle=<id>` on `/account/garage` selects that vehicle (reminder notices link there). Labels: `garage.part_<code>` (every catalogue code, en + hi from the seed), `garage.paper_<kind>`, `garage.fact_<code>`; unknown codes fall back to the API's names.
- Workshop inspection (spec 06): the panel sends `measurementValue` (mm, volts or percent), buckets are the shared condition codes; errors in words: 404 not found, 403 forbidden, 409 `JOB_CLOSED`, `INSPECTION_STATE`, `ODOMETER_ALREADY_SET`, 422 `ODOMETER_BELOW_LAST`, `UNKNOWN_PART`/`PART_NEEDS_BUCKET`.
- Job arrival floor: `assertOdometerNotBelowLast` uses trusted garage readings when the job has a saved vehicle (a suspect, flagged or voided reading on an earlier job no longer blocks the next arrival).
- Garage AI (spec 18): the records adapter (`apps/api/src/garage-ai/db-records.ts`) reads only the owner's own garage; record text comes from codes, dates, km and catalogue names, the few free-text bits (job title, workshop name) are one line, 80 characters, control characters and delimiters removed, long numbers masked; the prompt fences records in `<<<RECORDS ... RECORDS>>>` and says they are data, not instructions. Settings `garage_ai.*` (8) are in Admin, Settings, Limits.

## My Garage customer-side gaps (2026-11-29, builder F; migration 0125)

- **The card shows what the server knows.** `PartHealthDto.measurement` carries `limit` (the part's replace-at value in the same unit, from the catalogue's `limit_x100`; null when the part has none: "replace at 1.6 mm"), and `GarageVehicleDto.odometerAt` is the instant of the newest odometer log row (null when never recorded; "Updated today / N days ago"). `from-api.ts` maps both.
- **Delete my own service entry.** History shows "Remove" on an entry the owner logged (`ServiceLogDto.version` is set for `log:<id>` rows and null for a MechDost job `sr:<id>`, which is never removable). Tap opens one inline question ("Remove this entry from your history? Yes, remove / Keep it", focus on Keep, no dialog); `DELETE /v1/me/garage/{vehicleId}/service-logs/{logId}?version=` (conditional on the version: stale = 409, foreign or deleted = 404) writes `audit_log` and the server event `garage_service_log_deleted`; focus returns to "Log a service". Click id `garage_service_removed`.
- **Email reminders.** The daily sweep also queues an email through the email outbox (`queueEmail`, templates `garage_paper_due`, `garage_part_due`, `garage_service_due`, en + hi, button opens `/account/garage?vehicle=<id>`) when the owner's reminder channels include `email` (the default set includes it; a person who unticked it gets none). The bell and push are written when `in_app` or `push` is chosen, so an email-only choice sends only the email. One step is one claim in `garage_reminder_sends` (unique dedupe key), the email's own outbox key is per vehicle and step (a re-run never mails twice), and the email counts inside the weekly cap (one message per vehicle per week, except a paper on or after its expiry day). Only the account's address is used (verified when `customers.require_verified_email` is on); staff can switch each template off per language (Admin, Notifications, Emails). WhatsApp stays off: reminders carry the vehicle name (free text), which a utility template may not, so no template is mapped or submitted.
- **AI consent ("Use AI on my vehicle records").** Purpose `garage_ai` (DPDP) in the existing append-only `consents` log (the CHECK gained the value in migration 0125; Account to Privacy still shows only its three purposes). `GET|PUT /v1/me/garage/ai-consent` (`{granted}`, strict body, the person from the session): off until given, a repeated answer writes nothing, every change is one dated row under notice version `GARAGE_AI_NOTICE_VERSION` (2026-11-29) plus the `consent_changed` event. `createGarageRecords(db).hasAiConsent` reads it, so the AI routes answer 403 `GARAGE_AI_CONSENT_REQUIRED` for anyone who has not opted in and stop at once on withdrawal. The Ask tab carries a labelled switch (text `garageAi.consentBody`: records go to an AI service outside India, not used to train, withdraw any time) with a polite status line; the tab still says "Coming soon" until `GARAGE_AI_ENABLED` is on. Click ids `garage_ai_consent_on|off`.
- **Per-model interval overrides.** Table `garage_part_overrides` (make and model as typed plus `make_key` / `model_key` = lower case letters and digits only, optional model-year range, part code, km and/or month interval, confidence, source note, `active`, `version`; unique per model, year range and part). `loadCatalogue(tx, segment, vehicle)` replaces the stated intervals for a matching vehicle (a bounded year range beats an open one; a vehicle without a year matches only open ranges) and the part shows the override's confidence, so life left, replace-by, the service interval and the reminders all use it. Seeded add-only from `packages/db/seed/garage-part-overrides.json` by `pnpm db:seed:garage-parts`: Royal Enfield Classic 350 (engine oil, oil filter, air filter 10,000 km / 12 months; spark plug and brake fluid 20,000 km / 24 months) and TVS Jupiter (air filter 12,000 km, spark plug 12,000 km, CVT belt 24,000 km), all `verified` from the maker pages in `docs/research/my-garage-parts-health.md` (the Jupiter PDF was only seen through a search excerpt: re-confirm). **The admin editor is not built yet** (spec 08; rows change by seed only).

## My Garage (web UI, 2026-11-29, design `docs/superpowers/specs/2026-11-29-my-garage-design.md`)

"My vehicles" became **My Garage** / **मेरा गैराज** (section key `garage`, route `/account/garage`; `/account/vehicles` and
`/hi/account/vehicles` redirect permanently in `next.config.ts`; header nav, tab bar, footer and account menu say "My Garage").
The add / edit / remove vehicles form is unchanged and lives in the garage's "Add or edit vehicles" panel (opener
`data-disclosure-trigger="garage-manage"`, closer `data-panel-cancel="garage-manage"`).

- **Page** (`components/garage/*`, lazy chunk, namespace `garage` in `ClientMessages`): bays (vehicle switcher), header band
  (name, plate chip, flip-digit odometer with "Update km", next service, papers needing action, score ring with Parts / Papers
  / Servicing bars and a "How is this worked out?" disclosure showing the actual sum, renormalised weights and the cap), and
  tabs Overview · Parts · Papers · History · Reminders · Ask (WAI-ARIA tabs, arrow keys). The band is navy in both themes.
- **Overview:** "Needs your attention" sorted by urgency (due before watch, then soonest) with one primary action "Book a
  service" (links to `/workshops`, location first); 12-month cost (labour / parts / insurance, ₹ per km); going well / needs
  work from dated checks only.
- **Road ahead** (Overview, from the approved demo's km ruler): the next service and the parts' replace-by km as a lit road
  with lamps, nearest first, "in N km" (`roadAhead()` in `view.ts`). The header band keeps the demo's night-garage mood: navy
  in both themes, an orange work-light glow and a lit floor line.
- **Accessibility (2026-11-29 pass):** a form that opens takes focus on its first field and returns focus to its opener on
  close; the chosen tab scrolls into view in the sideways tab strip; status chips never wrap; the "watch" bar uses brass
  (visible in dark). axe (wcag2a/2aa/21aa/22aa) over every tab at 390 and 1440, light and dark, en and hi: no violations.
- **Parts:** one card per part (life bar, chip with words, measurement in words, replace-by, "Last checked N days ago",
  "Verified by workshop · name" vs "Added by you", flag action on workshop rows), filter chips All / Due / Watch / Good / Not
  checked with counts, "Not checked yet" for never-checked parts (no made-up number).
- **Papers:** one card per kind (days left, valid until, masked number `•••• 1234`, key facts, one action, "View copy" via a
  signed URL); add/edit form (date, issuer, last 4, insurance facts, photo with preview, 5 MB image limit) and the note
  "Keep official copies in DigiLocker or mParivahan. Copies here are for reminders."
- **History:** MechDost jobs (verified, with the SR code) and owner entries in one timeline; "Log a service" form.
  On /hi a MechDost job and a workshop part check show the workshop's Hindi name (`ServiceLogDto.workshopHi`,
  `PartHealthDto.workshopNameHi`, from `workshops.name_hi`, English when it has none; 2026-12-03). Requests booked
  with a typed vehicle (no saved vehicle) are not in any vehicle's history.
- **Reminders:** tick off or snooze 7 days, each with WHY text; channels in-app / push / email are real opt-ins, WhatsApp and
  SMS show "Coming soon" (no fake toggles); lead days standard / early.
- **Ask:** "Coming soon" card wired to `aiEnabled` (from the API, or the `askEnabled` prop); no fake answers.
- **Print:** "Print / Save as PDF" prints a plain record of the selected vehicle (`#garage-print`, `@media print`; masked
  numbers).
- **Data:** `lib/garage/types.ts` (DTO names mirror `packages/shared/src/garage`), `view.ts` (pure helpers, unit-tested),
  `demo.ts` (sample garage per saved demo vehicle: scooter or car template), `api.ts` (`/v1/me/garage*`), `use-garage.ts`
  (demo store or API; every save reloads in API mode). Loading reserves the height (no layout shift); empty state has one
  action ("Add your vehicle"); error has "Try again".
- **Tests:** `test/garage-view.test.ts`; state-audit rows `ACC-GARAGE-DATA`; existing source guards (client messages, panel
  dismiss, Hindi crawl).

### My Garage: staff review (2026-11-29)

Staff can remove a workshop entry the owner flagged (or keep it) from Admin → My Garage (spec 08). A removed part check disappears from the owner's Parts and score (a `vehicle_part_check_reviews` row; the check itself stays for the audit trail); a removed odometer reading stops counting and the vehicle falls back. The owner is told in the bell (`garage.flag_kept` / `garage.flag_voided`); the workshop is told when one of its entries was removed (`garage.entry_voided`). Staff also edit the parts catalogue and the paper lead days there.

## My Garage v4: the full-screen page /garage (2026-11-29, builder G1; founder rulings)

Founder, 2026-11-29: "my garage looks nothing like the html u gave", "my garage should only open my garage thingy", "wait so yesterday i fucking told you to go with our my garage design"; answers 13:45: "Full-screen like the demo", theme "Demo look in light and dark". The v3 features, data layer and API are unchanged; only the shell and the look changed.

- **Route and shell:** `/garage` (and `/hi/garage`), `app/[locale]/garage/{layout,page,garage.css}`. It is not an account section (`garage` left `ACCOUNT_SECTIONS`). The layout renders the name-free marker `data-garage-shell`; `globals.css` hides every `[data-site-chrome]` (announcement strip, site header, footer) under it, `isPortalPath` includes `/garage` so the bottom tab bar, assistant, compare tray and cart pill stay out. Its own top bar (`g-top.tsx`): back to MechDost, title with "n of 10 bays", language switch (full load, like the footer), "add vehicle". Theme follows the site (no toggle).
- **Redirects:** `/account/garage`, `/account/vehicles` (and `/hi/...`) permanently to `/garage`; the query (`?vehicle=<id>`, from reminder notices) is kept by Next. Header nav "My Garage", tab "Garage", footer and account-menu links point to `/garage`.
- **Look:** the demo `docs/design/my-garage-2026-11-28/index.html` in dark, the same pieces in light (the bay stays a dark, lit room in both). Bricolage Grotesque + Inter (decisions 2026-11-29). Scoped tokens `--g-*` and the site tokens the reused panels read live in `garage.css` under `.garage-root`.
- **Pieces (all from the real view model, `lib/garage/page-model.ts`):** numbered bays with the roller shutter, swipe and arrows (`g-bay`); 2x2 vitals: flip-digit odometer, next service with ring, insurance, PUC (`g-vitals`); health score ring with Parts 50 / Papers 25 / Servicing 25 and "How is this worked out?" (`g-health`); road ahead with stops grouped by km (`g-road`); next up with a typical Raipur cost (a rough guide, constants in `page-model.ts`, Q-GAR-COST) and one button; shelf of oil, battery, tyres linking into the shop narrowed by the vehicle's segment (the catalogue has no per-model fit, so it does not claim one); spends with 12 monthly bars, year-on-year delta and the labour/parts/other split from the service log (`g-ledger`); service log tabs All / MechDost jobs / Logged by you, log a service, delete own entry; wheel date picker sheet (the shared `DateWheel`: only the real days of the month; the Papers tab form uses the same wheel, 2026-11-30) that names the fine (`FINE_RUPEES`, Q-GAR-FINE) and saves the paper; add vehicle sheet (3 steps, paint colour kept on this device, confetti; since 2026-12-04 the sheet first turns into a short "Vehicle added" moment with one "See it in your bay" button, admin switch `garage.vehicle_added_animation`, design-system "Small touches 4A, 4C, 7C"); odometer sheet (+100/+500/+1,000, milestone confetti); set-up ring card; details pill tabs Parts / Papers / Reminders / Ask (existing panels, lazy); print / save as PDF; "Add or edit vehicles" in a sheet (the existing forms).
- **AI mount:** `components/garage-ai/slot.tsx` exports `GarageAiSlot({ vehicleId, locale })` (stub: "Coming soon"); the consent switch stays on the page above it.
- **States:** hydrating = skeleton; signed out = the only place that says "Sign in"; a failed load = "We could not load your garage" with Try again (never "sign in again").
- **Events (spec 12):** see "My Garage v4 events".

## "Sign in again" only when it is true (2026-11-29, founder bug report)

- A signed-in person was shown "Sign in again" for hiccups. Rules now (`apps/web/src/lib/auth/token-outcome.ts`, decision 2026-11-29): the API helpers (`orders-api` `authed`, `admin-api`, quote, photos, shop tools, support thread, delivery, the pay flows) get a token through `currentIdToken`; when it is empty they read `missingToken()`: `AUTH_REQUIRED` only when Firebase finished restoring, found no user and no device key was left to try (or it was refused); `NETWORK` for a failed token refresh (retried once after 400 ms), an unreachable resume (offline, 5xx, 429) or a flaky connection. `auth/user-token-expired` and `user-disabled` are real sign-outs. A 401 `TOKEN_EXPIRED` refreshes the token and repeats the call once; a GET answered 0/502/503/504 is repeated once; POST/PUT/PATCH/DELETE never. `useSignedOut` no longer treats a token that could not be fetched for a network reason as signed out. The site session is cleared (spec above, bug 2026-11-28) only on a confirmed missing user or a refused resume, never on a resume that could not connect.
- Tests: `apps/web/test/token-outcome.test.ts`, `authed-resilience.test.ts`, `session-ended-resume.test.ts`.

### My Garage: loading, account menu and audit fixes (2026-11-29, builder G8)

- **One call.** `GET /v1/me/garage/full` returns `{vehicles: GarageDto[]}` (primary first) for the signed-in customer only (the repository takes the user from the session; a customer with no vehicle gets `[]`). It uses `loadGarages` (queries one by one, never `Promise.all`, guard `packages/db/test/garage-no-parallel-db.test.ts`). Same auth and `apiPerUser` rate limit as the other `/me/garage` reads. The old list and per-vehicle routes stay. Tests: `apps/api/test/garage.test.ts` ("the whole garage in one call": equals each per-vehicle answer, a stranger sees none, 401 signed out), `apps/web/test/garage-loading.test.ts` (the web asks exactly `/me/garage/full`, `reminder-prefs`, `ai-consent`).
- **Loading state** (founder screen recording 2026-11-29 18:37): the skeleton draws the real layout (400 px bay block, the 2x2 vitals, two card blocks) in `.g-wrap`: one centred 440 px column below 1024 px, two columns from 1024 px. After 8 s (`SLOW_LOAD_MS`) it becomes "Still loading… / Try again" (`garage.g_slowTitle`, `garage.retry`; en + hi); "Try again" reloads and restarts the wait. No endless skeleton.
- **Account menu** says "My Garage" / "मेरा गैराज" (`chrome.menuGarage`, click id `menu_garage`, replaced `menu_vehicles`/`menuVehicles`) and links to `/garage` only (never `/account/vehicles`). The footer and header nav already pointed to `/garage` ("My Garage" / "Garage").
- **Road ahead** stops take lanes (`roadLanes` in `page-model.ts`) so close stops never overlap; the idle confetti canvas is `hidden` outside its burst; the odometer button's name comes from its content (no `aria-label`); part cards wrap their chip under the name when narrow; the spends bars scroll sideways on a narrow card (26 px tap targets).

## My Garage fix batch (2026-11-29 night, from the live simulation)

- `GarageDto.nextService` {dueKm, dueDate, status} from the last service on record, any status.
- Vehicle create/patch take `bodyStyle` (`scooter` | `motorcycle`, two-wheelers only); `VehicleDto.bodyStyle` (null = not said; segment then guessed from the model).
- Reminder channels default to none (opt-in each).
- Papers score: mean over the four core papers once any is added (missing = 0).
- Garage page: Ask tab only while AI is on; "My vehicles" sheet with confirm + 6 s Undo for remove; one add/edit form (any year, variant, body, odometer, fuels by type). A new vehicle starts with nothing chosen (founder 2026-11-30): Next stays unavailable, with a "Choose … to continue" line linked to it, until step 1 has a type and a make and step 2 a model, a year and a fuel (`addStepMissing` in `lib/garage/page-model.ts`); a new type clears make, model and a fuel the type does not offer; a new make clears the model; no fuel is auto-picked (every type offers two or more). Editing keeps the vehicle's values.

## My Garage: paint on the account, monthly km reminder, rolling odometer, set-up strip (2026-11-30, founder)

- **Paint on the account** (Q-GAR-PAINT answered: "save the vehicle colour to our account instead of the device"). `vehicles.colour` holds a paint id (`GARAGE_PAINTS`: orange, blue, white, black, red; CHECK `vehicles_colour_paint`, migration 0130 replaces the free-text length check; production had no colour values). `VehicleCreateDto`/`VehiclePatchDto` take `colour`, `VehicleDto` and the garage answer carry it. The drawing uses the account paint, else one still saved on the device, else a steady default (`paintIndex`); on the first real-mode load a device paint moves to the account once for vehicles without one (`paintsToMove`, one compare-and-set patch each). Server event `garage_paint_saved {vehicleId, paint}`.
- **Monthly "update your km"**: reminder kind `km` from `garageReminders` when the newest odometer reading is `KM_UPDATE_DAYS` (30) days old or older (never for a vehicle without any reading); `refCode` = the IST month, so the sweep sends it at most once a month and a tick-off lasts the month; same opt-in channels (bell/push, email) and weekly cap as the other reminders (spec 10). On the page: the reminder row "Time to update the km" and an "Update your km" card at the top of the right column (last reading and date) whose button opens the odometer entry; it goes once ticked off, snoozed or after a new reading.
- **Rolling odometer**: the six digits are 0–9 strips that roll to the new reading after a save or a bay switch (0.9 s, 60 ms stagger by column), not on the first paint; the reading is screen-reader text beside it; reduced motion = no roll; fixed cell size (no layout shift).
- **Set-up strip after parking** (simulation r2): "Finish setting up" with the steps still to do (add the km this month, an insurance or PUC date, choose reminders), each one tap away (odometer sheet, insurance paper sheet, Reminders tab); gone once done or hidden. Hiding is kept on the account since 2026-11-30 (`vehicles.setup_strip_hidden_at`, migration 0132; `PATCH /me/vehicles/{id}` with `setupStripHidden: true`, versioned; the first time is kept) and also on the device (`md-garage-setup-strip-v1`) for the browser demo and an instant hide.
- Tests: shared `garage-rules.test.ts` (monthly km reminder), db `garage-reminders.test.ts` (once a month, not while fresh), db `account.test.ts` (paint kept, event, CHECK), web `garage-paint.test.ts`, `garage-prompts.test.ts`, `garage-vehicles.test.ts` (paint sent on add and edit).

## My Garage leftovers (2026-11-29 night, second batch)

- **Parts done at a logged service (I1).** `ServiceLogInput.partsDone` (part codes, at most 20, once each). Each code becomes an owner part check (`source = owner`, condition **good** = 85 % life on the service day, at the entry's km or the current odometer) in the same transaction as the log, under the vehicle row lock; a code the vehicle does not track refuses the whole entry (`UNKNOWN_PART`, nothing half-saved). No schema change. The log form shows the vehicle's parts as chips ("Parts done at this visit", the usual service parts first: engine oil, oil filter, air filter, spark plug, brake pads); ticked names lead the entry's items. Server event `garage_service_logged` gains `partsDone` (count); click `garage_log_part_toggle`. Tests: shared `garage-service-log-input.test.ts`, db `garage.test.ts` (owner-logged service), web `garage-view.test.ts` (`markPartsDone`, `partsDoneChoices`), `garage-from-api.test.ts` (`serviceLogBody`).
- **Earlier garage request (I7).** In real mode, on `/garage` the garage request starts as `use-garage.ts` loads (before hydration and the first effect); the first load takes it (`primeGarage` / `takePrimedGarage`, 10 s window, same locale, a failed early answer is asked again). Test `garage-prime.test.ts`.
- **Print sheet (I8).** A4 with 14 mm margins; header "MechDost · Vehicle record" with the vehicle (make, model, variant), plate masked to its last four, year, fuel, odometer, score and the print date; the four core papers always (added or "Not added") plus any other added paper; only checked parts (life %, date, "Added by you") and a count of the rest; the service log with column headers; a column shows only when a row has a value. `printModel` in `view.ts` (tested).
- **Motion polish** (founder: "cooler designs and animations"): the work light strikes (short flicker, opacity) when a bay opens; switching bays glides the vehicle in from the side you moved to; the right-hand cards rise in one short sequence on the first paint; a ticked option settles with a small press. Transform and opacity only, all off under reduced motion.
- **Last bay (I14):** the bay last opened is remembered on this device (`md-garage-bay-v1`, a convenience only); a `?vehicle=` link wins.
- **Names and widths:** a My vehicles row is named by its visible text (name, year · fuel · km, plate); names wrap on words (no "…"); under 400 px Edit and Remove sit under the row. Road stops show "label km" with a space (their name starts the same). Spend bars contain their hidden names (`relative`), the shelf strip may shrink (`min-width: 0`): the page no longer scrolls sideways at 320 px.
- **Audit:** state-audit row `ACC-MYGARAGE-VEHICLES` (the My vehicles sheet, opened by "Manage vehicles"; one / limit / long Hindi; full audit only, the per-push subset stays at its cap).
- **Keyboard and the Ask placeholder (sweep 2026-12-01):** every My Garage sheet (`GSheet`: odometer, add vehicle,
  job, paper, My vehicles) lifts above the phone keyboard (`useKeyboardLift` sets `--g-kb` / `--g-vvh` from
  `visualViewport`; `garage.css` under 640 px) so the field being typed in stays visible on Android. The Ask-about-this-
  vehicle placeholder is now one line: "When did I last change the oil?" / "ऑयल आख़िरी बार कब बदला?". Guard:
  `apps/web/test/composer-sweep.test.ts`.

## My Garage bay with real photos (2026-12-02, founder-approved demo v2)

- **What the bay is:** the approved demo v2 on real data (`components/garage/g-bay.tsx`): a ceiling lamp on a pull cord (`<button aria-pressed>`) that dims the bay and lights the vehicle's own headlights (beam) and tail lights; a roller shutter that rolls up on open and between vehicles (lifts once the next photo has decoded, at most 600 ms); swipe, the arrows, the arrow keys on the focused bay and a rail of the saved vehicles switch bays; each vehicle drives in nose first and dips as it brakes; parallax wall and floor; pointer tilt on desktops and opt-in device tilt (the Tilt switch; iOS asks inside the click; no reading within 1 s says why); floor reflection, contact shadow, the lamp's sheen and the lamp-off shade masked to the photo. Daytime bay with a window in light theme, the night garage in dark. Transform and opacity only; reduced motion turns every animation and the shutter off.
- **Pull cord (2026-12-04, founder pick 8A of the small touches; admin switch `garage.bay_light_cord`, default on):** the lamp is switched by pulling its cord: drag it down (armed past 28 px, switches on release; a shorter one springs back and counts as a tap, so a wobbly press still works: WCAG 2.5.7) or click / tap / Enter / Space (a 120 ms tug). `aria-pressed`, the event and the spoken line change on the press; the look follows the cord (420 ms spring back; switching on, a 500 ms tube flicker before the bay is lit). The light is a visual preference kept on the device (`localStorage` `mechdost-garage-light`, `lib/garage/bay-light.ts`), never account data, restored quietly on the next visit. Reduced motion: instant. Off: the lamp as before (tap, swing, nothing remembered). The answer carries `GarageFullDto.bayLightCord` (missing = on); demo copy `demo/garage-rules.ts`. Reusable cord logic `lib/pull-cord.ts` (the light/dark theme switch on the cord is parked). Tests: `test/pull-cord.test.ts`, `test/garage-photos-switch.test.ts`, API `garage.test.ts` ("says whether the bay lamp is pulled by its cord"), e2e `e2e/garage-cord.spec.ts`.
- **Which vehicles get a photo:** an exact catalogue make + model + type match (`photoFor` in `content/vehicle-photos.ts`); 30 models today. Others keep the drawing (same lamp, shutter and switching, no lights). Admin switch `garage.vehicle_photos_enabled` (spec 08) arrives as `GarageFullDto.vehiclePhotos` (missing = on); demo mode is always on. More photos (2026-12-08): proposals wait in manifest `candidates[]` until the founder approves them on the review sheet (Q-GAR-PHOTO-2); only approved, promoted, runner-processed and QA'd photos get a mapping here (`docs/runbooks/vehicle-photos.md`).
- **Credits:** under the bay "Photo: <author>, <licence> · edited" linked to the Commons page (the line keeps its height for vehicles without a photo, so nothing shifts); the public page `/photo-credits` (footer) lists every photo with author, source, licence and changes; CC BY-SA ones say the edited cut-out is shared under the same licence.
- **Robustness (code review 2026-12-02):** a photo that fails to load falls back to the drawing for the rest of the visit (no broken image, no credit line); the tilt answer shows inside the bay (no layout shift); every timer and the device-tilt listener are cleared when the garage closes; a saved paint never remounts a photo or replays the roll-in; the roll-in starts with the lifting shutter; the focused bay is described by "Use the left and right arrow keys to switch vehicles" (`garage.g_bayKeys`, en + hi); the Tilt switch shows only where the browser has motion sensors.
- **Not built (founder 2026-12-02):** tap-on-parts check points and part cards (positions kept in the data module, status helper `lib/garage/bay-model.ts` ready), and any sound. Planned: real sounds and a "start the vehicle" interaction.
- **Images:** `<picture>` AVIF then WebP at 640 / 1280 px, `sizes` 92vw (420 px from 1024 px), width 1280 height 800, the current photo `fetchpriority="high"`, rail minis 640 px WebP `loading="lazy"`. The mask and reflection reuse the file the browser picked (no second download).
- **Tests:** `test/vehicle-photos.test.ts` (mapping both ways, exact match only, admin switch, credit per photo, coordinates in range, check points ≥ 9 % apart), `test/garage-bay-model.test.ts` (check-point status from real data, lights SVG), `test/garage-photos-switch.test.ts`, API `garage.test.ts` ("says whether vehicle photos are on"), db `vehicle-photos-manifest.test.ts`. Audit row `ACC-MYGARAGE-BAY` (photos / no photo, lamp on / off, 320–1440, both themes, en + hi).

## My Vehicles: the name again, and real photos on the parts shelf (2026-12-06, founder)

The page at `/garage` is called **My Vehicles** / **मेरे वाहन** again (header, tab bar "Vehicles" / "वाहन", account
menu, title, search, emails, notices, WhatsApp copy, assistant); the URL, keys and ids stay `garage`. The admin console
section keeps "My Garage" (admin only). The shelf "Parts for your {type}" shows a generic, brand-free studio picture per card (oil, battery, tyre for the vehicle's type, a random variant per page view; decisions 2026-12-09, runbooks/shelf-images.md), not a product photo and with no catalogue request. Test `apps/web/test/garage-shelf-images.test.ts`.

## Vehicle picker (founder 2026-12-01)

Every form that asks for a vehicle uses one picker (`apps/web/src/components/vehicles/vehicle-picker.tsx`): the form's
vehicle-type chips, then a searchable **make** combobox (popular makes first) and a **model** combobox (popular first,
years shown, Hinglish- and typo-tolerant search: "splender", "dezire", "एक्टिवा"), then an optional year and fuel. The
last option of each list is **"Other / not in the list"**: it opens a text field; the typed names are stored as before,
flagged `vehicle_custom = true`, and counted in the admin queue "Vehicles people typed". Signed-in customers see their
My Garage vehicles first as one-tap chips (plate masked "CG04 •• 1234") plus "Another vehicle". If the list cannot load,
the picker becomes two text fields (the form never blocks). WAI-ARIA combobox pattern (input keeps focus, arrows,
Enter, Escape, polite match count). Data: catalogue ids (`vehicle_make_id`, `vehicle_model_id`) + the text snapshot;
the API checks ids (exist, active, same type) and stores the catalogue names. Catalogue and sources:
`docs/research/vehicle-catalogue.md`; decision 2026-12-01.

Here: My Garage "Add vehicle" step 1 is the type and the picker (make + model; the hard-coded popular list is gone);
edit opens a typed vehicle under "Other" with its names filled in. `POST/PATCH /v1/me/vehicles` take `vehicleMakeId`,
`vehicleModelId`, `vehicleCustom`; the answer carries `vehicleModelId`.

## My Vehicles: "Add vehicle" v2 and the owner's own photo (2026-12-08, founder)

Founder (2026-12-08, with a screen recording): "we need to get more images for my vehicles so people can add it and
also we need to improve the ui of add vehicles in my vehicles"; "give the users an option so that they can add their
own image and then we get the cutout out of it". Approved design:
`docs/superpowers/specs/2026-12-08-my-vehicles-add-and-photos-design.md` (§ 1 add flow, § 3 upload and storage, § 4
bay display). The cut-out engine is **not chosen yet** (Q-VPH-1): every own photo is shown framed until it is.

**Add vehicle: two screens** (`components/garage/g-add.tsx`, `g-find.tsx`, `g-thumb.tsx`; replaces the 3-step wizard
with its two half-width make/model comboboxes):

- **FIND:** one search over make **and** model (`GET /v1/vehicles/index`, below; searched in the browser with
  `searchVehicleIndex`, `packages/shared/src/vehicle-index.ts`): "activa 6g", "thar", "honda shine", "maruti swift
  dzire", "एक्टिवा 125", typos ("actva 6g"). Ranking: a model named in the query beats models that only share the make;
  ties put current models before discontinued ones, then popular, then the admin's make order. Optional scope chips
  (All · Scooter / bike · Auto · Car) are a radio group and only filter (Q-GAR-ADDPRESET: nothing is preset). Empty
  query: **Popular vehicles** tiles (All = 5 two-wheelers, 1 auto, 3 cars; a type = 9 of it). Rows and tiles show the
  vehicle on the bay's studio floor: the reviewed photo (160 px `public/vehicles/<slug>-160.webp`) or the body drawing
  in muted ink. 8 rows on phones and 10 on desktop, then "Show more" (no inner scroll box, nothing overlaps the footer).
  The last row is always **"Can't find it? Add “<query>” yourself"**. Escape clears the query first, then closes.
- **CUSTOM** (the "Add it yourself" path): type, scooter or motorcycle (2W), make (a text field with the type's makes as
  suggestions; pre-filled when the query starts with a make or alias, `customFromQuery`), model (the rest of the
  query); stored as before: `vehicleCustom: true`, counted in "Vehicles people typed".
- **CONFIRM:** the big picture (16:10), the name with **Change** (back to FIND, the query kept), **Year** chips of that
  model (every year when it was sold 8 years or fewer, else the last 6 + "Other year"; `yearChoices`), **Fuel** only
  when the model has two or more (a single fuel is taken from the catalogue), **More details (optional)** (variant,
  paint, number plate, odometer; closed by default) and **Add your photo (optional)** (only with real data and the
  admin switch on), then **Park in bay**, the only primary button, in a footer that stays at the bottom of the sheet.
  The year message shows only after a press of Park in bay, next to the Year group, and focus moves to the first year
  chip. An edit opens CONFIRM directly with the vehicle's values.
- **Sheet:** full height on phones (`min(92dvh, visual viewport − 8px)`, the keyboard lift kept), a 760 px dialog on
  desktop (`GSheet wide`, `.g-sheet-in[data-wide]`); the other garage sheets keep 460 px.
- **Keyboard / screen reader:** WAI-ARIA 1.2 combobox (input keeps focus; ↑/↓, Home/End on an active row, Enter
  picks; `aria-activedescendant`; result count in a polite live region), popular tiles are buttons in a list, scope
  chips a radio group with arrow keys, Year/Fuel are fieldsets with legends, errors tied with `aria-describedby`,
  focus goes to the heading on CONFIRM and to the search on FIND, 44 px targets (rows 64 px), reduced motion = no slide.
  Brand and model names are Latin `lang="en"` on /hi; the make shows its Hindi name where the catalogue has one.
- **Browser demo:** the index is a built-in list of the 270 popular and photographed models
  (`content/vehicle-index-demo.json`, generated from the seed catalogue; dynamic import, demo builds only). If the index
  cannot load, FIND says so and offers "Add it yourself".

**Index endpoint:** `GET /v1/vehicles/index` (public): every active model with its make (`VehicleIndexDto`, about 42 KB
gzip), per-IP limit `vehicles_ip` 120/min, 2-minute instance cache, `Cache-Control: public, max-age=300,
stale-while-revalidate=3600`, ETag (304). Fetched once per page view, warmed when "Add vehicle" is pressed.

**Own photo** (owner only; admin switch `garage.own_photos_enabled`, default off until the private R2 bucket exists (2026-12-09); real data mode only):

- From CONFIRM ("Add your photo (optional)", uploaded right after the vehicle is parked) or later from the bay tool
  **Vehicle picture**. Take photo (`capture="environment"`) or choose from the phone; preview in the 16:10 frame;
  "Which way does the front point?" (left / right: the roll-in direction; pixels are never mirrored). The phone
  redraws it first (upright, ≤ 1600 px, WebP/JPEG, no EXIF/GPS); the API checks the first bytes, refuses HEIC/GIF/SVG/
  other files, re-encodes to WebP (1280 px + 320 px thumbnail, every metadata tag dropped) and stores it in a
  **private** Cloudflare R2 bucket; it is read only through 10-minute signed links. Limits: 8 MB, 10 uploads per
  account and 3 per vehicle per day (429 with a friendly line). One live photo per vehicle; a new one replaces it.
- **Bay:** the fallback ladder own cut-out → own photo (framed) → catalogue photo → drawing (`pictureShown`). Without a
  cut-out the photo is a pinned **photo card** on the bay's 16:10 canvas, floor line and contact shadow, with a soft
  vignette; the lamp-off shade dims it. A cut-out (once an engine exists) uses the catalogue photos' stage (reflection,
  contact shadow, masked sheen and shade; no lamp beams). Credit line: "Your photo". The rail uses the thumbnail.
- **Vehicle picture sheet** (`g-picture.tsx`): radio list with thumbnails — Best available / My photo, background
  removed (once a cut-out exists) / My photo / Catalogue picture (when the model has one) / Drawing — saved with the
  vehicle's version (409 → "changed on another device"); Replace photo and Delete photo (after a confirmation) in the
  same sheet.
- Staff can hide a photo with a reason (spec 08); the owner is told in the bell. Workshops never see it (Q-VPH-7).

Tests: shared `vehicle-index.test.ts` (ranking table, "every model is found by make + model" over the 997 seed models,
popular mix, year chips, custom pre-fill, analytics scrub, picture ladder); web `vehicle-picker-wiring.test.ts`,
`panel-dismiss.test.ts`, e2e `e2e/garage-add.spec.ts` (keyboard-only add, phone tile + year error + footer, custom path,
760 px dialog, Escape, Hindi) and the add-sheet step of `e2e/hindi-coverage.spec.ts`; API tests in
`apps/api/test/vehicle-photos.test.ts` and `vehicles.test.ts` (see spec 13/14 notes).

## Wrong code: the code field shakes (2026-12-04, founder pick 5B)

A wrong sign-up, sign-in, password-reset or staff code shows the same "That code is not right." error as before and
shakes only the code field once (360 ms, transform only, `lib/shake.ts`); an expired code, a wait or a network error
do not shake. Admin switch `motion.wrong_code_shake` (spec 08); reduced motion: no shake. The header account menu
grows from the avatar on a tap (pick 6B, `motion.account_menu_grow`); keyboard behaviour of the menu is unchanged.
Tests: `apps/web/test/shake.test.ts`, `menu-grow.test.ts`, e2e `shake-menu-motion.spec.ts`.

## Address in parts (2026-12-06, decision "Address in parts")

Every address form asks for **Flat / house no., building** (required), **Street, area / locality** (required, 3+
characters), **Landmark (optional)** and the **PIN code**; **City** and **State** fill in from the PIN (read-only,
`GET /v1/geo/pincode/{pin}`, spec 15) and are never typed. One component, `components/ui/address-fields.tsx`, strings
`addressForm` (en + hi), autocomplete `address-line1` / `address-line2` / `postal-code` / `address-level2` /
`address-level1`. Saved addresses: house → `line1` (minimum 1 character now, `ADDRESS_HOUSE_MIN`), street → `line2`;
no migration. An older one-line address opens split at its first comma (`partsFromSaved`,
`packages/shared/src/address-parts.ts`); without a comma the whole line is the house and it saves without a street.
The browser demo keeps one line `"house, street"`. Tests: `packages/shared/test/address-parts.test.ts`,
`apps/web/test/address-fields.test.ts`, `apps/api/test/pincodes.test.ts` (route), e2e `roles.spec.ts` (account) and
every checkout spec (house + street boxes).

## Staff: Admin → My account (2026-12-08, founder)

Staff reach their own profile, password, devices and access in **Admin → My account** (spec 08), not in `/account`
(which stays customer-only and sends staff to their portal). Same API as the customer profile (`/v1/me`,
`/v1/me/password`, `/v1/me/devices`, `/v1/me/sessions/revoke-all`) plus `GET /v1/me/access` (own staff roles, cities,
last two staff sign-ins). A password change returns a token without the staff claim, so staff sign in again with the
phone code (the card offers it). Ending a device or "all other devices" drops the caller's cached sessions on that API
instance at once (SESSION_ENDED on the ended device's next request; other instances within the 60 s cache), which also
ends a staff session there. The profile card is now `components/account/profile-api.tsx` with slots (Security card,
email hint, phone note, cards between, heading level); the customer page fills the Security slot with the deletion
request (`customer-profile.tsx`, `deletion-request.tsx`).

### Owner photos: security review follow-ups (2026-12-09)

After staff hide a photo, the owner cannot add a new photo of that vehicle for `garage.own_photo_hidden_block_days`
(default 30) unless staff allow it; the add flow and the Vehicle picture sheet say "A photo of this vehicle was removed
by MechDost. You can add a new one later." A "My photo" choice falls back to the best available picture after a hide.
Deleting a vehicle or the account erases its photos (hidden ones too); hidden photos' files are deleted 90 days after
the hide. A busy server answers "Many photos are being added right now. Try again in a moment." (503, Retry-After).
Decision 2026-12-09; tests `apps/api/test/vehicle-photos.test.ts` (security review block), `photo-queue.test.ts`,
`support-deletion.test.ts`.

## WhatsApp updates at sign-up (2026-12-15, spec 10)

The sign-up phone step carries one static line (`auth.whatsappNote`, en + hi): order updates come on WhatsApp; reply "STOP NOTIFICATIONS" ("नोटिफिकेशन बंद करो") or turn them off in Account at any time. No extra tick box. When the account gets its verified number (`provision`, or `ensureUser` when an existing account gets or changes its number), an earlier "STOP NOTIFICATIONS" from that number is applied: the account starts with WhatsApp updates off (linking can only turn them off). The welcome message is queued when the profile step saves the first name (spec 10); abandoning after the code gets nothing.

Signed-out walls (2026-12-18): `/quotes/new`, `/roadside` and `/garage` show a short "what you will need" list above the single sign-in button (`GuestNeeds`; decisions 2026-12-18).

## `/login?mode=signup` (2026-12-23)

The sign-in page opens at "Create your account" (phone step) instead of the password form, for a link that says "Create account" (the checkout's first step, spec 03). `next` works as before and survives the whole sign-up. That step then offers "Already have an account? Sign in" where the ordinary flow says "Back to sign in". Without the parameter nothing changed.

- **Also used by the mechanic and workshop application pages (2026-12-26):** signed out, "Create account and apply" is the first button, "Sign in" the second. "Forgot password" offers "Create account" with the number carried over and no code sent (`sign-in-dead-ends.api.ts`).

## The end of sign-up is never a dead end (2026-12-24, incident; decision "A sign-in never fails because the browser could not save it")

**What happened.** A new customer pressed "Create account" three times and read "Sign-in isn't working right now"; a new SMS code failed too. Google and our API had accepted every step. Firebase's SDK saves the signed-in user in the browser's database (IndexedDB) and gives up after 2.5 s; it then throws `auth/internal-error`, as if the sign-in had failed.

- **Where the sign-in is kept** (`lib/auth/steady-store.ts`): the SDK's own store, plus one rule: what the database does not take is kept in `localStorage` (`mechdost-auth-copy:…`). While a copy exists it is the truth, later saves go to it at once, and the first save the database takes removes it. A sign-out the database does not take leaves a "signed out" mark there, so the next page load cannot bring the account back. Only a person's own sign-in makes a copy: a refreshed token never does, because its tab may have slept while the account changed. A sign-in or sign-out in another tab always wins over this tab's refreshed token, late save or late clean-up. Browsers whose database works never get a copy.
- **Order at the end of sign-up** (`lib/auth/sign-up-end.ts`): profile row, then **name, language and offers choice**, then email + password linked, then the API sign-in, then the profile again. Nothing typed can be lost by a later step. The email is stored by the API with the first right password (`POST /v1/auth/password`, when our row has none), so signing in with the email works even if the browser never finished.
- **The token exchange** is tried for about ten seconds (0.5, 1.5, 3 and 5 s apart) with the same token, on every code except a definite refusal or a limit; no try starts later than 12 s after the first. A name the API did not take before is saved with the next sign-in to that number on the same page. Requests to our API give up after 20 s. Work longer than 8 s shows "Still working…".

| What fails                                                          | What the person sees                                                                            |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| The browser cannot save the sign-in                                 | Nothing: about 5 s longer (waits of 2.5 s), then signed in                                      |
| The exchange, or the API, after the password is linked              | "Sign in" with the number filled in and "Your account is ready. Sign in with your password."    |
| The API before the account exists                                   | "Check your connection…"; the same button works again                                           |
| The confirmed number ran out (page open too long)                   | The phone step, number filled in: "Please confirm your mobile number once more…"                |
| The email belongs to someone else, or a weak password               | The message at that field                                                                       |
| The bot check (sign-in; after a code only when the code is too old) | "Please press the button again"                                                                 |
| A code that nobody could check (no connection, an error at Google)  | "We could not check the code. Get a new one with "Resend code"", and the resend is open at once |
| New password set (forgot password), sign-in failed                  | "Sign in" with the number filled in and "Password changed…"                                     |
| Staff code accepted, sign-in failed                                 | "We could not finish the sign-in. Tap "Resend code"…"                                           |
| A part of the page did not download                                 | "Check your connection…"; the next press downloads it again (before, every later press failed)  |

- **Show password:** the eye stays 2 px inside its field, focus ring included (founder 2026-12-24; audit rule `inside` for `data-inset-control`).
- **No SMS:** when the 30 s are over the code step says "Didn't get the code?" beside "Resend code"; after the second resend it shows the support number and the WhatsApp chat (`auth.noCodeHelp`; click ids `login_no_code_call`, `login_no_code_chat`).
- **Still open:** a signed-in person who loads a page while the database is held is told "You were signed out on this device" (before this change too); signing in again works. And text typed before the page's code has started is cleared (seen on the iPhone engine).
- **Which message:** "Check your connection" only for a connection that was really lost (`net/lost`, `auth/network-request-failed`); any other refusal says sign-in is not working, with the support number. A second press with another email after the password is set goes to "Sign in" (`auth/provider-already-linked`).
- **Tests:** `e2e/sign-up-never-stuck.api.ts` (`playwright.sign-in.config.ts`, in the release pass: a second tab holds the database while a customer signs up, types a code, signs out), `steady-store.test.ts`, `sign-up-end.test.ts`, `password-set-save-failed.test.ts`, `auth-failure.test.ts`, `turnstile-never-silent.test.ts`, API `auth-password-email-save.test.ts`. Run **by hand**, not in the release pass: the same suite on the iPhone engine (`SIGN_IN_BROWSER=webkit`) and the test that a failed step is reported (build with `STATE_AUDIT_PUBLIC_KEYS=1`, run with `SIGN_IN_REPORTS=1`). **Every update of `@firebase/auth` runs that suite:** the store overrides methods the SDK calls internal.

## Lighter sign-up (2026-12-24, founder: "we might have too many checks bro")

A new customer passes Google's robot check and the SMS code, then gives a name, an email and one password, and is in. Two things left the last step, and one was added behind it. Name and email stay required ("no we need to ask for the email thats fine").

### A confirmed SMS code is the proof

`POST /v1/auth/password` takes the ID token of the phone-code session (as Bearer) **instead of** a Cloudflare token, when all of this holds (`phoneProof` in `routes/auth.ts`):

- no `turnstileToken` was sent (one that was sent decides, as before);
- the token verifies, its provider is `phone`, and the code was confirmed at most 10 minutes ago (`PHONE_PROOF_MAX_AGE_SECONDS`);
- what was typed is the very number in the token, and the account behind it has the token's uid;
- the account is not staff. Shop and workshop people are let in: they sign up and reset like customers;
- this code session vouched at most four times before (`phone_proof`, 5 in 10 minutes, keyed by uid and sign-in time, fails closed).

Otherwise Cloudflare is needed exactly as before (`TURNSTILE_FAILED`). Everything after the proof is unchanged: per-IP limit, waits, password check, status of the account, device row.

- **Firebase is not asked whether the token is revoked.** Setting the password ends every session of the account, the code's own too, so the answer would always be "revoked" (seen on the Auth Emulator, 2026-12-24: `auth_time` lies before the new `validSince`; the session after the link is a `password` one, which our verifier refuses). The staff code and the wait escape still ask, so a revoked token opens neither.
- **Web.** The token is kept from the moment Google accepts the code, in memory only, and offered for nine minutes (`phoneProof()` in `firebase-client.ts`); a sign-out drops it. The steps `signup-profile` and `forgot-password` start no Cloudflare check (`vouchedByCode`). A refused proof (too late, a staff number, an older API) runs the check once, on the same step.
- **A reset by phone ends the same way.** It is the same call after the same code, the API cannot tell the two apart, and whoever holds the code has just set the password: a robot check there protects nothing. Staff who reset still pass Cloudflare and then their staff code.
- **On the Auth Emulator the proof is always refused**, because the Admin SDK checks revocation on every verify there. Sign-up then uses the Cloudflare test key, as before.
- **Tests:** API `auth-phone-proof.test.ts`; web `phone-proof-client.test.ts`, `sign-in-retry.test.ts`; browser `e2e/sign-up-never-stuck.api.ts` (Cloudflare cannot be reached and the sign-up ends signed in), `e2e/sign-in-dead-ends.api.ts` (staff reset).

### The password once

One "Create password" field with the eye and the helper text, at sign-up, in the reset by phone and in the reset by email link (`login-flow.tsx`, `email-action.tsx`). Account → Security → Change password keeps its second field. Guard: `password-once.test.ts`.

### Who asked for a code

Founder: "if a number requested for a code we should be aware of it right??". The SMS goes from the browser through Google, so our server used to hear of a number only when its code was right.

- **Reports.** `sendPhoneCode` and `confirmPhoneCode` tell `POST /v1/auth/code-attempts` each step: `requested`, `sent`, `send_failed`, `confirm_failed` (with the code of the failure; one that is not on our list is kept as `auth/other`), `confirmed` (`lib/auth/code-report.ts`). Sign-up, reset and staff codes; not a partner looking up an application. Fire and forget: the SMS never waits, and sign-in works when a report fails. The six digits are never sent.
- **What is believed.** The first four are claims by anybody: they can only move an attempt forward. `confirmed` counts only with the token of the session the code made, and then the number is the token's, never the request's. `finished` is written by the sign-in itself (`POST /v1/auth/password`), for the account's own number. It means that our API let the person in: a browser that then cannot finish (the incident above) lands on "Your account is ready. Sign in with your password." and still counts as finished; that failure is seen as `auth_code_failed {stage: exchange}` and in Sentry.
- **One row** per number and kind (`auth_code_attempts`, spec 14). Steps within 30 minutes of the last one belong to the same attempt; a request after that starts a new row.
- **When the account is signed in** the attempt is finished and the number is taken out of all its rows; they point to the account.
- **30 days** after the first request a row is deleted, finished or not (worker, every hour). The privacy page says so (`policies.privacy.codesBody`).
- **Staff** see the unfinished sign-ups in Admin → Customers (spec 08). Rights, masking and limits: spec 13.
- **Not built:** a WhatsApp message to staff when a sign-up fails (follow-up).
- **Tests:** shared, db and api `code-attempts.test.ts`; web `code-reports.test.ts`; browser `e2e/sign-up-never-stuck.api.ts`, `e2e/real/unfinished-signups.api.ts`.
