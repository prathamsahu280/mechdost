# 01 · Auth & accounts

Status: decided · Phase 1 · Decisions: `decisions.md` → Authentication, Customer account (P0 details)

## Goal

Phone-verified sign-up, then phone-or-email + password sign-in (decision 2026-11-01), one-time email verification, and a calm account area that holds profile, addresses, vehicles, orders, bookings, support, notifications and privacy controls.

## Roles

customer, seller_owner/staff, workshop_owner/staff, mechanic (later), staff roles (admin/ops/support/finance/catalogue/city_manager).

## User stories

- As a visitor I can browse and fill a cart without an account.
- As a customer I sign up once with my phone (OTP), then give my name, email and a password (twice); I verify my email once.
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

**Flows.** Sign-up: phone → OTP → name, email, password, confirm → account (customer). Sign-in: identifier (phone or email) + password → session; staff → + phone code. Forgot: choose phone (OTP → new password + confirm → signed in) or email (generic "if an account uses …" message → link, single use, 30 min → new password + confirm → sign in).

**Production.** Firebase Auth holds the password (email/password provider linked to the phone user at sign-up via `linkWithCredential`; scrypt). `POST /v1/auth/password {identifier, password, turnstileToken}`: resolve phone/email → account (constant work for unknown ones), verify the password server-side (Identity Toolkit `accounts:signInWithPassword`), enforce limits, return a Firebase **custom token** → client `signInWithCustomToken`. Reset by phone: client phone sign-in → `updatePassword`. Reset by email: `sendPasswordResetEmail` (custom action URL on our domain, 30-minute expiry). API accepts `phone` and `custom` tokens only; `ensureUser` never creates an account without a verified phone.

**Rules.** 8–64 characters (graphemes), blocklist (common, brand, name/phone/email), no composition rules, show/hide, paste allowed; same error for unknown account and wrong password; 5 failures / 15 min per account → 15-minute lock (+ per-IP limit, Turnstile after 3 failures); lockout and limits fail closed without Redis; all sessions revoked when the password changes; minimum 8 decided 2026-11-01 (Q22); new-device sign-in sends a code to the phone (P1); every event audited (`auth.password_failed`, `auth.locked`, `auth.password_reset_requested|completed`) without the identifier in clear text.

**Built (2026-11-09, server side):** `POST /v1/auth/password {identifier, password, turnstileToken}` (`apps/api/src/routes/auth.ts`):

- Identifier: Indian mobile however typed (spaces, dashes, +91, 0, 091) or email (`@mechdost/shared/auth` `parseSignInIdentifier`); account lookup `findPasswordAccount` (deleted accounts never found; email case-insensitive).
- Order of checks: per-IP limit (60/hour) → Turnstile (`TURNSTILE_FAILED` 400) → identifier lock (every attempt counted atomically before the password check, the 6th in 15 min per identifier hash refused, a success clears the count — in effect 5 failures lock it, known or unknown → `ACCOUNT_LOCKED` 429 + Retry-After; parallel guesses cannot slip past, security review 2026-11-09) → Firebase password check (Identity Toolkit `signInWithPassword`, server side; an unknown account is checked against a fixed non-existent email, so both cost the same) → `INVALID_CREDENTIALS` 401 for both, audited as `auth.password_failed` / `auth.locked` with the account id (if any) and a truncated IP, never the identifier.
- Limits and Turnstile **fail closed**: store or Cloudflare or Firebase not answering → `AUTH_UNAVAILABLE` 503 (also when `FIREBASE_API_KEY`/`TURNSTILE_SECRET_KEY` are not set).
- Result: `{status:'signed_in', customToken}` → client `signInWithCustomToken`. **Staff** (any platform/city grant, `isStaffGrant`): the password alone returns `{status:'staff_code', phone}`; the client signs in with a phone code and repeats the call with that phone ID token as Bearer (same account, code ≤ 5 min old → `STAFF_CODE_MISMATCH` 403 / `STAFF_CODE_EXPIRED` 401) → custom token with the `staff_2fa` claim.
- **Staff routes** (middleware `authenticate`): staff grants count only for a `staff_2fa` session at most 12 h old (spec 13 absolute staff session); any other session of a staff member keeps its customer/partner grants, and a staff permission answers `STAFF_2FA_REQUIRED` 403. So a phone code alone (sign-up, phone reset) never opens the admin side.
- Firebase Admin init: `apps/api/src/auth/firebase-app.ts` (runbook `docs/runbooks/firebase.md`). Tests: `apps/api/test/auth-password.test.ts` (10, incl. 10 parallel guesses → ≤ 5 reach Firebase), `packages/shared/test/auth.test.ts`, db `identity.test.ts` § findPasswordAccount.
- **Web side (built 2026-11-09):** `components/auth/login-flow.tsx` runs the same screens in two modes, `NEXT_PUBLIC_AUTH_MODE` (`lib/auth/mode.ts`, Q69 default: demo unless set to `firebase`). Real mode loads `lib/auth/firebase-client.ts` (only `@firebase/app` + `@firebase/auth`) and `lib/auth/turnstile.ts` by dynamic import on the sign-in page only (page JS budgets unchanged). Sign-up: phone code (invisible reCAPTCHA, badge inline, 60 s timeout if the challenge is closed) → name, email, password → email/password linked to the phone account, verification email sent, name + language saved with `PATCH /v1/me` → "Your account is ready" step. Sign-in: Turnstile token → `POST /v1/auth/password` → custom token; staff: code to the phone the API names → second call with the phone token. Forgot: phone code → `updatePassword`; email → Firebase reset email (Firebase's link lasts **60 minutes**, not 30: ruling 2026-11-09). After any real sign-in, `adoptRealAccount` mirrors `GET /v1/me` into the browser account so the account, cart and portal screens (still on browser data) work; real staff land on admin, everyone else on the account area until the partner portals move to the API.
- **Accessibility (review 2026-11-09: forms, live regions, keyboard; 13 serious findings fixed):** errors next to their field, form-level errors above the button; focus moves after render, and only when it moves does the field's description carry the message, otherwise one always-mounted alert/status region reads it (repeats re-read); busy buttons stay focusable (`aria-disabled`) and slow work is announced after 0.7 s; field-less steps focus their heading; forms are named by their step heading; the resend button never unmounts and the countdown is not a live region; pasted codes are reduced to 6 digits; hidden username field for password managers; email/phone carried into the reset steps; Turnstile challenge sits before the button and is labelled when shown; password toggle has a fixed name with `aria-pressed`.
- **Real mode tested end-to-end (2026-11-09)** on the Firebase Auth Emulator: `e2e/real-auth.spec.ts` (sign-up → verify-email step → account; password sign-in by email and by phone; one generic answer; reset by phone code; reset by email) — runbook `docs/runbooks/firebase.md` § End-to-end. Found and fixed by it: a linked or changed password turns the Firebase session into a `password` sign-in, which the API refuses → sign-up and the phone reset finish with an API sign-in (custom token); the profile row has no email right after sign-up → the API asks Firebase (`emailOf`); the bot check could wait forever on a blocked network → gives up after 20 s (not while a visible challenge waits). Sign-out now also signs out of Firebase (`lib/auth/sign-out.ts`).
- **Verify-email reminder (built 2026-11-09, real mode):** the account hero pill shows the true state ("Email verified" / "Email not verified yet", icon follows the word; `lib/auth/use-email-status.ts` asks Firebase, re-checks when the tab becomes visible, and tells the API at once when verified); until then a "Verify your email" card at the end of the overview (no layout shift above it) sends the link again (`aria-disabled` busy button, one polite status line). If the card disappears under focus, focus moves to the pill; otherwise a quiet status says it is verified. Tested in `e2e/real-auth.spec.ts` (resend, open the emulator link, verified after reload). Accessibility review: `.a11y-history/2026-11-09-verify-email`.
- Not yet: staff two-step in the browser e2e (covered by API tests; needs a staff grant in the test database), nonce CSP for the Turnstile/reCAPTCHA scripts (spec 13, before real mode goes live).

**Analytics.** `login_<role>`, `login_password_failed`, `signup_otp_sent`, `sign_up`, `reset_otp_sent`, `password_reset_phone`, `password_reset_email`, `password_reset_link`.

**Demo** (`apps/web/src/demo/session.ts`, `demo/passwords.ts`, `components/auth/login-flow.tsx`): same screens on the browser store; PBKDF2-SHA-256 + salt (WebCrypto), lockout and single-use reset links in localStorage; demo password `Raipur@2026`, code `123456`; the email route shows an on-screen "demo inbox" instead of sending mail. Acceptance tests: `e2e/roles.spec.ts` "sign-in (spec 01 …)" — generic error, lockout, sign-up password checks, plain text never stored, both reset routes, staff two-step, safe `next`.

## My vehicles: edit (2026-11-14, user)

User: "in my vehicle theres no option to edit the already added vehicles". Each vehicle card has Edit (pencil) beside Remove; the edit form opens in place of that card, prefilled (type, make, model, year, fuel, registration, odometer), with Save and Cancel — one form open at a time. Same checks as adding. Demo store `updateVehicle`; API `PATCH /me/vehicles/:id` when the account area moves to the API. Analytics `click` id `vehicle_edited`. Test `e2e/qa-regressions.spec.ts` "account: a saved vehicle can be edited".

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

**Personalisation consent (2026-11-26, shopping personalisation phase 2; migration 0102):** a third purpose `personalisation` ("Remember what I view on all my devices", opt-in, notice `2026-11-26`). Granted: the API keeps the last 10 viewed products (`recently_viewed`); withdrawn: the rows are deleted in the same transaction; the data export lists them (`recentlyViewed`). The account overview shows the recently viewed list with Clear and the device switch "Remember products I view on this device". Sign-out forgets the browser list.

## Built: Account → Wishlist (2026-11-15)

A new account section `wishlist` (real sign-in only; `lib/sections.ts`): saved products newest first with photo, brand, name and a remove button; empty state with "Browse the shop". See spec 02. At sign-in or sign-up the guest cart is merged into the saved cart (spec 03).

**Account frame (2026-11-16):** `app/[locale]/account/layout.tsx` holds the heading, `ClientMessages` and `AccountFrame` (signed-out card, partner pointer, section bar); `/account` and `/account/[section]` render `AccountSectionBody` only, so switching sections never remounts the frame or reloads (decisions 2026-11-16; `e2e/no-reload-navigation.spec.ts`).

## Sign-in error messages (QA pass 4, 2026-11-16)

- Signed in with an account that has no name: the sign-in page says "You're already signed in." (`auth.alreadySignedInNoName`) with the same account link, never "signed in as ." (like `account.helloNoName`).
- Phone-code send failures are mapped by the pure `phoneSendFailFor(code)` in `lib/auth/auth-errors.ts`: `auth/invalid-phone-number` -> phone field error; `auth/invalid-app-credential`, `auth/missing-app-credential`, `auth/captcha-check-failed` -> security-check message (`errBotCheck`); `auth/too-many-requests`, `auth/quota-exceeded` -> `errTooManyCodes`; `auth/network-request-failed` -> `errNetwork` ("check your connection"); anything else (incl. `auth/operation-not-allowed`) -> generic `errUnavailable`. The partner status check has the matching `statusErr_network`.
- Every send/confirm failure also records the client event `auth_code_failed` with the Firebase code only (spec 12). Tests: `apps/web/test/auth-send-errors.test.ts`.

## Change password, Security card, header Sign out (built 2026-11-22, user request, Q213)

- **Where:** Account -> Profile has a **Security** card under the profile form (real sign-in builds; the demo has no Firebase account, so the card is not shown there). Two blocks: **Change password** (current, new, confirm; show/hide on each) and **Delete my account** (the request link, moved here from Account -> Privacy; it still opens the one deletion request in Account -> Support, staff confirm, nothing is deleted from the page).
- **How it works (changed 2026-11-29, see "Change password: keep other devices" below):** the browser sends `{ currentPassword, newPassword, signOutOthers }` to `POST /v1/me/password`; the API re-proves the current password, applies the shared password rules, sets the new password with the Admin SDK and hands this browser a new session. (Until 2026-11-29 this was client-side re-authentication + `updatePassword`.) Firebase is imported on submit only. Pure checks and error mapping: `lib/auth/password-change.ts` (unit-tested).
- **Errors:** wrong current password (`auth/wrong-password`, `auth/invalid-credential`), weak (`auth/weak-password`), too many attempts (`auth/too-many-requests`), requires recent login (sign out and in, then retry), no connection, unavailable. Success: "Password changed."
- **Sessions:** Firebase ends every session of an account on a password change, this device's too (verified on the Auth Emulator 2026-11-29). Since 2026-11-29 the person chooses whether the other devices stay signed in: see below. (Before: "Firebase ends the other sessions; no extra endpoint.")
- **Sessions: stale "Signed in as" fixed, "Sign out of all devices" (founder 2026-11-28 23:05; research `docs/superpowers/specs/2026-11-28-sessions-devices-research.md`).**
  - _Bug and fix (real mode)._ The site keeps its own saved session (`demo/session`) beside the Firebase one. When Firebase ends its session elsewhere (password change on another device, staff role removed, account disabled, "sign out of all devices") the site session used to stay: pages said "Signed in as ..." while every API helper failed with `AUTH_REQUIRED` and "Try again" could never work. Now `lib/auth/session-ended.ts` clears the site session once, without a reload (`forgetAccountOnDevice()` in `lib/auth/sign-out.ts`, the same local clean-up the sign-out button runs) and sets a one-shot note (`lib/auth/session-ended-flag.ts`, `sessionStorage`) that `SessionEndedNotice` shows above the sign-in card ("You were signed out on this device. Sign in again to continue." / Hindi): `PortalGuard`, the login form, the account signed-out card. Two triggers: (1) `currentIdToken()` reports "no Firebase user" **only after `authStateReady()`** finished and only when the site session says signed in (so a page that just loaded, or a sign-in that has not yet written the site session, never triggers it); (2) an API 401 with code `TOKEN_REVOKED` seen by `admin-api` / `orders-api` (loaded on a 401 only) also signs the local Firebase user out. A new sign-in clears the note. No new Firebase import anywhere (JS budget). Tests: `apps/web/test/session-ended.test.ts`, `session-ended-race.test.ts` (regression for this bug).
  - _Sign out of all devices._ Account -> Profile -> Security, real sign-in only (the demo has no Firebase account, so the section is not rendered there). One line of help, a quiet button, an inline confirm (focus lands on "Keep me signed in"), busy state, errors in a polite live region; on success the normal local sign-out runs (`signOutEverywhere()`, which signs out this device only, hence it follows the API call). API `POST /v1/me/sessions/revoke-all` (`apps/api/src/routes/sessions.ts`): signed in (revocation checked), 5 per hour per user, `PasswordAuthority.revokeSessions(uid)` (503 `UNAVAILABLE` when the deployment has none, nothing written), drops the caller's cached session, then `recordSessionsRevoked` writes `audit_log` `auth.sessions_revoked` (actor = entity = self) and the server event `account_signed_out_all` in one transaction. Other devices are out within about a minute (the 60 s session cache), then show the note above. Includes this device (Q-SES-2); the device list (separate builder) will add per-device and "all other devices" actions. Tests: `apps/api/test/sessions-revoke-all.test.ts`, `apps/web/test/sign-out-all.test.ts`.
- **Analytics (spec 12):** `click` ids `password_change_ok`, `password_change_failed_<wrong_current|weak|rate|recent|network|unavailable>`, `password_change_invalid_<reason>`; no password or personal data.
- **Header Sign out:** signed in, a coloured "Sign out" button sits at the top right next to the account link (`components/auth/account-link.tsx`; accent-soft fill, accent-button border, 44 px, icon + text from 640 px except 1024-1279 px, name always accessible). It loads the sign-out code on the click, goes home and shows a short status ("You are signed out."). Account -> Profile and the partner card keep a Sign out button in the same coloured style.
- **Tests:** `apps/web/test/password-change.test.ts`, `account-security-signout.test.ts`, `signed-in-header-fit.test.ts`, `site-chrome-fit.test.ts`; state-audit row `API-ACC-SECURITY`.

## Change password: keep other devices signed in unless they opt out (founder 2026-11-29; research `docs/superpowers/specs/2026-11-28-sessions-devices-research.md` § 7; migration 0119)

Founder: "a password change shouldn't end a sign in unless they opt: sign out of other devices during the password change".

- **UI** (Account -> Profile -> Security, change-password form): after the three password fields, a checkbox **"Also sign out of my other devices"**, **unchecked by default** (`name="signOutOthers"`), with one help line that follows the box: unchecked "Your other phones and computers stay signed in.", checked "They will need the new password." (`account.pwSignOutOthers`, `pwKeepHelp`, `pwOthersHelp`; en + hi). After a successful change the device list reloads (window event `mechdost:devices-changed`). New failure message `pwFail_same` (server-side "different from current"). Click ids `password_change_ok_keep` / `password_change_ok_others`; server event `account_password_changed { signOutOthers }` (spec 12).
- **API `POST /v1/me/password`** (`routes/password.ts`; signed in, revocation checked, strict Zod body `ChangePasswordBody`): wrong current password 401 `INVALID_CURRENT_PASSWORD` (counted per account before the check, 5 per 15 minutes, fail closed, 429 after; separate from the sign-in lockout and never locks sign-in), new password refused 400 `WEAK_PASSWORD` (shared policy `packages/shared/src/password-policy.ts`, also used by the forms) or `SAME_PASSWORD`, 409 `NO_PASSWORD`, 5 changes per hour per account, 503 without a password authority. Answer `{ status: 'changed', customToken }`; `Cache-Control: private, no-store`. Audit `auth.password_changed { signOutOthers, revokedOthers }` (no password data) and the server event, in one transaction.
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
- **Staff code speed (2026-11-25, user: "took more than 30 seconds")**: the password step used the early Cloudflare token and the staff step re-used the same container, so no early check ran and the check began only after the code was confirmed. Now consuming a token clears the early-check record, steps that sign in again (`staff`, `signup-profile`, `forgot-password`; `startsEarlyCheck`) start a new check as they open, and the staff step runs the bot check beside `confirmPhoneCode`. Expected: code step about 1.4 s (was 20-30 s when the check ran cold), password step unchanged at 1.0 s.
- **Staff sign-in, one bot check (2026-11-25, user: password step "Checking…" ~14 s, code step ~10 s, first try "couldn't finish the security check")**:
  - **Challenge.** `POST /v1/auth/password` takes `turnstileToken` (optional now) and `staffChallenge` (optional). The first staff call (Cloudflare passed, password right, staff, data keyring configured) answers `{status:'staff_code', phone, staffChallenge}`. The challenge is `base64url(payload).base64url(HMAC-SHA256)`, key derived from the keyring's index key (`staff-challenge-v1`), payload `{u: users.id, f: firebase uid, p: phone, exp: +300 s, n: random nonce}` (`apps/api/src/auth/staff-challenge.ts`). Nothing is stored when it is issued.
  - **Second call.** With the phone ID token as Bearer and the challenge, Cloudflare is not asked when: the Bearer is present, the signature is ours, it has not expired, the account found by the identifier is staff and matches `u`, `f` and `p`, and its nonce is counted for the first time (rate store rule `staff_challenge_once`, limit 1, window 360 s, **fails closed**: a use is atomic, a replay or a concurrent twin gets `TURNSTILE_FAILED`). Anything else falls back to the Cloudflare token as before; neither gives `TURNSTILE_FAILED` 400. Everything after is unchanged: per-IP limit, 5-failure lock, the password check, phone token (`STAFF_CODE_MISMATCH` / `STAFF_CODE_EXPIRED` / `STAFF_CODE_USED`), `staff_2fa` claim. A challenge is consumed even if the password then fails (a new bot check is the price of a retry; the client falls back to Cloudflare by itself).
  - **Web.** `passwordSignIn` sends `staffChallenge` instead of a token; if the API says `TURNSTILE_FAILED` the existing retry runs a Cloudflare check (`attemptWithProof`, `createChallengeSlot` in `sign-in-retry.ts`; the challenge is taken only after the phone code is confirmed, so a mistyped code keeps it; test `staff-challenge-client.test.ts`). The staff step starts no early Cloudflare check while it holds a challenge. Without a keyring (development) no challenge is issued and the old two-check flow stays.
  - **No false failure.** `turnstile.ts` no longer gives up at 20 s: a widget that is still working is waited for up to 60 s (a visible challenge: until the person is done); after 8 s **from the button press** (not from the early check started while typing) a calm line "Still checking your browser…" (`auth.stillChecking`, en + hi) shows and is announced in the polite live region; a widget `error-callback` or `expired-callback` still fails at once (retried once silently as before).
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
  `staff_role_removed`).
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
- Tables (spec 14): `garage_parts` (catalogue per segment, admin-editable, `confidence` verified / verified_secondary / md_default), `garage_paper_rules` (lead days), `vehicle_papers`, `vehicle_part_checks` (append-only), `vehicle_service_logs`, `vehicle_odometer_log` (append-only) + `vehicle_odometer_reviews`, `vehicle_record_flags`, `garage_reminder_prefs`, `garage_reminder_state`, `garage_reminder_sends`; `vehicles` gains `colour`, `purchase_month`, `body_style`; media owner kind `vehicle_paper`.
- API (all the caller's own vehicles; a foreign id is 404): `GET /v1/me/garage`, `GET /v1/me/garage/{vehicleId}` (`GarageDto`), `POST|PATCH|DELETE .../papers[/{paperId}]`, `POST|GET .../papers/{paperId}/photo` (WebP, metadata stripped, private bucket, signed URLs from `/v1/garage-photos/{mediaId}/{thumb|large}`), `POST .../part-checks`, `POST|DELETE .../service-logs`, `POST .../odometer`, `POST .../flags`, `POST .../reminders/{key}/done|snooze`, `GET|PUT /v1/me/garage/reminder-prefs`.
- Papers store the printed valid-until date as printed and only the last four characters of a number. Owner rows are "Added by you"; workshop rows are "Verified by workshop"; neither side edits the other's rows, the owner can flag a workshop row.
- Odometer: monotonic per vehicle over _trusted_ readings. A reading the owner flagged, staff voided, or a workshop reading more than max(5,000 km, 3x the 30-day pace) above the last trusted reading (stored as `suspect`) does not count until staff confirm it. One workshop reading per service request (the vehicle-received one); an inspection may repeat it but not change it (409 `ODOMETER_ALREADY_SET`). The vehicle's odometer only moves up, except when its current reading is flagged or voided (then it falls back to the best trusted reading or what it showed before). `voidOdometerReading` (repo only, admin screen later) records staff void / confirm decisions.
- Reminders: daily sweep in the worker (`runGarageReminderSweep`), see spec 10.

## My Garage integration (2026-11-29, builder E)

- The web reads the API through the shared Zod schemas (`GarageListDto`, `GarageDto`, `ReminderPrefsDto`) and turns the answer into the screens' view model in `apps/web/src/lib/garage/from-api.ts` (pure, tested). Calls (all under `/v1`): list `GET /me/garage` + per vehicle `GET /me/garage/{id}` + `GET /me/garage/reminder-prefs`; odometer `POST /me/garage/{id}/odometer`; paper add `POST .../papers`, edit `PATCH .../papers/{paperId}` (with `version`), photo `POST .../papers/{paperId}/photo`, copy link `GET .../papers/{paperId}/photo`; service log `POST .../service-logs` (labour and parts in rupees, the title is the note or the work listed); reminders `POST .../reminders/{key}/done|snooze` (snooze 7 days); channels `PUT /me/garage/reminder-prefs` (saved WhatsApp and SMS choices are kept; "earlier than usual" = lead days 60/30/14/7); flag `POST .../flags` (target `part_check`, the check id of the card).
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
