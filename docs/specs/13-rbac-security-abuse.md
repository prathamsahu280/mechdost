# 13 · RBAC, security & abuse protection

Status: decided · Phase 1 · Decisions: Staff security, Non-functional requirements; research `../research/security-vulnerabilities.md` (recent CVEs, written after research completes)

## RBAC

- Permissions are `resource:action` strings (orders:read, orders:route, orders:refund, refunds:approve, products:publish, partners:approve, content:publish, settings:write, customers:impersonate, …) stored in `permissions`; roles in `roles` with `role_permissions`; `user_roles` with optional `city_id` and `partner_id` scope. Firebase custom claims carry role ids + partner_id; the API resolves effective permissions per request (per-instance cache 60 s keyed by the sign-in time, so every new sign-in loads fresh; invalidated locally on change).
- Default roles and matrix: see `../research/ecommerce-baseline.md` §7 (super_admin, ops_manager, support_agent, finance, catalogue_manager, city_manager, marketing, seller_owner, seller_staff, workshop_owner, workshop_staff, mechanic, customer, guest).
- Enforcement: Hono middleware `requirePermission()` + repository-level scoping (`actor`), RLS mirror in Supabase (defence in depth); live pings in Firebase RTDB carry opaque ids only and each user can read only `/inbox/{uid}` (rule `auth.uid === $uid`), the worker decides recipients from Postgres, data always refetched through the API; UI hides what the actor cannot do; 404 for cross-tenant ids.
- Four-eyes: refunds/manual coin grants/payouts/commission changes above `settings.approval_threshold_paise` require requester ≠ approver.
- Staff 2FA (TOTP) implemented; enforced automatically once any staff beyond founders exists (`settings.enforce_staff_2fa` auto-true on 2nd staff).
- **CSP (2026-11-09):** site-wide allow-list policy from `apps/web/src/lib/csp.ts` (decisions 2026-11-09); and in real sign-in mode a nonce + `strict-dynamic` policy on `/login` (proxy `src/proxy.ts`, layout inline scripts by hash).
- Staff sign-in = password + a phone code every time (decision 2026-11-01); the API grants staff permissions only to a session made by both steps (`staff_2fa` custom-token claim, inside the staff window: 7 days idle sliding, 30 days absolute, both admin settings, decision 2026-12-09), otherwise `STAFF_2FA_REQUIRED` (built 2026-11-09, spec 01).
- Sessions: staff access idle 7 days (sliding) / absolute 30 days, admin-configurable (decision 2026-12-09; was 12 h); partners 7 days; customers 30 days; sign-out-all (built 2026-11-28: `POST /v1/me/sessions/revoke-all`, 5/hour/user, audited `auth.sessions_revoked`, revokes every Firebase refresh token, spec 01; since 2026-12-25 also every push device, as do a removed staff role and a password reset, spec 10); new-device alert (P1).
- Audit log on every mutation (actor, ip, entity, before/after, reason) — immutable.

## Abuse protection (user request: "users shouldn't spam")

> **2026-12-09 (audit):** limits that guard a form or a create (Ustaad join/posts/stories/comments/reports/media, seller, fleet, trade, delivery agent, guest ticket per phone, service and roadside create, mechanic apply) give the unit back when the call fails (`rateLimitRefunding` / `enforceRateRefundable`), so a rejected or failed attempt never locks someone out. Sign-in, OTP, password, guest-code and invite limits and every per-IP form limit still count failures. Database input errors (23514, 23502, 23503, 22003, 22021, 22008) answer 422 `INVALID_INPUT` and are logged and reported; a NUL character in a JSON body or URL is a 422 at the edge; client row versions are capped at the integer range (`VersionInt`).

**Staff sign-in challenge (decision 2026-11-25).** The second call of the staff two-step needs no second Cloudflare check when it carries the signed, single-use challenge the first call returned (spec 01). Safe because: the first call was bot-checked and the password verified; Firebase phone auth runs its own reCAPTCHA before any SMS is sent; the challenge is an HMAC token (keyring index key, domain-separated), expires in 5 minutes, is bound to the staff user id, Firebase uid and phone and only counts together with a phone ID token of that same account; its nonce is consumed atomically in the fail-closed rate store, so a replay or parallel twin is refused; and every other check (per-IP limit, the per-account growing wait counted before the password check (Q-SEC-3, 2026-12-03), password, phone token freshness and account match, one phone session per sign-in) is unchanged. Without a valid challenge Cloudflare is required as before; with no keyring none is issued. Tests: `apps/api/test/auth-staff-challenge.test.ts` (valid once, replay, expired, forged, another user's, missing, no phone token, other account's phone token, wrong password, customers, no keyring).

| Surface                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Limit (Upstash sliding window)                                                 | Extra                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| OTP send                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 5/phone/hour, 20/IP/hour, 3/device/10 min                                      | Cloudflare Turnstile on send; SMS region policy IN only; cost alert |
| OTP verify                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 5 attempts per code; lockout 15 min                                            | enumeration-safe errors                                             |
| Login/session                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 30/IP/15 min                                                                   |                                                                     |
| API general                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 120 req/min/user, 600/IP                                                       | 429 + Retry-After                                                   |
| Orders                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 5 placed/user/hour, 20/day; COD 2 pending per user                             | fraud flags                                                         |
| Coupons                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 10 attempts/user/hour                                                          |                                                                     |
| Reviews/tickets/forms                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 5/user/day; Turnstile on guest forms                                           |                                                                     |
| Search/suggest                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 60/min/IP                                                                      |                                                                     |
| Uploads                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 20/user/day, ≤5 MB, image types only, sharp re-encode, EXIF strip, SVG blocked | AV scan P1                                                          |
| Partner actions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 300/min                                                                        |                                                                     |
| Plus: Cloudflare WAF + bot fight mode in front of Vercel/Cloud Run, CSP with nonces, HSTS, SameSite cookies, CSRF for Server Actions/Hono mutations, input validation (Zod) everywhere, no mass assignment (explicit DTOs), signed webhooks, secrets in Secret Manager/Vercel env, dependency policy (pnpm `minimumReleaseAge`, frozen lockfile, `onlyBuiltDependencies`, Dependabot + Socket), GitHub Actions pinned by SHA with OIDC, 2FA on npm/GitHub, device fingerprint + velocity rules (P1), RTO risk score (P1), admin on separate hostname with optional IP allowlist (P1). |

## Data

`permissions`, `roles`, `role_permissions`, `user_roles`, `staff` (2fa_secret enc, enforced), `sessions`, `audit_log`, `rate_limit_overrides`, `blocked_entities` (phone/ip/pincode with reason).

## Implementation map (2026-10-31)

| Piece                                                                                                                                                                                                                                           | Where                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Permission catalogue (55 `resource:action` keys) + 13 system roles with scopes                                                                                                                                                                  | `packages/shared/src/rbac.ts`                                                                                                     |
| `can(grants, permission, target)` — scope-aware check (city/shop/workshop; shop grants never cover workshops)                                                                                                                                   | `packages/shared/src/rbac.ts`                                                                                                     |
| DB sync of catalogue (idempotent; system roles reset to catalogue; custom roles keep theirs)                                                                                                                                                    | `syncRbacCatalogue` in `packages/db/src/repo/rbac.ts`, run by `pnpm db:seed`                                                      |
| Grants = implicit customer + `user_roles` joined with **DB** permissions (custom roles work)                                                                                                                                                    | `loadGrants`                                                                                                                      |
| Role grant with scope validation + audit                                                                                                                                                                                                        | `grantRole`                                                                                                                       |
| Token verification (firebase-admin, `phone` provider only; revocation and disabled accounts checked whenever the 60-s session cache loads, on every route — 2026-11-14; `checkRevoked` per route forces it on every request)                    | `apps/api/src/auth/firebase-verifier.ts` behind `TokenVerifier`                                                                   |
| Auth → user → grants, 60 s per-instance session cache keyed by sign-in time (invalidated locally on change)                                                                                                                                     | `apps/api/src/middleware/auth.ts`, `auth/session-cache.ts`                                                                        |
| `requirePermission`, `requireVerified`                                                                                                                                                                                                          | `apps/api/src/middleware/auth.ts`                                                                                                 |
| Rate limits (sliding window on the server's own Redis via the Upstash REST protocol in prod — decision 2026-11-24; in-memory in dev/test; prod refuses to boot without it; a store failure allows ordinary rules and refuses `failClosed` ones) | `apps/api/src/rate-limit/*`, `middleware/rate-limit.ts` (global `/v1`: see "Global API limits" below; 120/min/user per-route cap) |
| Headers: CSP `default-src 'none'`, HSTS preload, nosniff, no-referrer, CORP; explicit CORS allow-list, no credentials; 1 MB body limit; compressed bodies → 415; `Cache-Control: no-store`; 10 s timeout                                        | `apps/api/src/middleware/security.ts`, `app.ts`                                                                                   |
| Error shape `{ error: { code, message, requestId, details? } }`; no stack/SQL leaks                                                                                                                                                             | `apps/api/src/errors.ts`                                                                                                          |
| Claims are never used for authorization; the database is the source of truth.                                                                                                                                                                   |

## Global API limits (decision 2026-11-16, Q195)

Every `/v1` request (`apps/api/src/middleware/api-rate-limit.ts`) counts against exactly one of the first two, and always the third. The bearer token is verified once there (never trusted unverified; the result is shared with `authenticate` through the context, so no second verification) and the numbers come from admin settings through a 45-second in-process cache (`rate-limit/api-limits.ts`; code defaults when unset or when the read fails, last good values kept on a failed refresh).

| Rule key (window 60 s) | Counted for                                                                                  | Setting (Admin → Settings, global only) | Default | Bounds       |
| ---------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------- | ------- | ------------ |
| `api_user:<account>`   | a request whose token verifies (account = Firebase uid of the user)                          | `api.signed_in_per_minute`              | 300     | 60 to 5000   |
| `api_guest:<ip>`       | no token, or a token that does not verify (forged, expired)                                  | `api.guest_per_ip_per_minute`           | 600     | 60 to 5000   |
| `api_ip_flood:<ip>`    | every request                                                                                | `api.ip_flood_per_minute` (>= guest)    | 3000    | 300 to 20000 |
| `api_ssr:web`          | the website server's own calls (trusted header, below); replaces the two rows above for them | `api.ssr_per_minute`                    | 6000    | 600 to 60000 |

**Trusted server-to-server bucket (incident 2026-12-21, decision 2026-12-21).** All of the website's server-side reads (Server Components, metadata, sitemap) leave from one address, so a crawl made `api_guest` / `api_ip_flood` answer 429 to the website itself and product pages returned 500. The website server therefore sends `x-mechdost-ssr: <SSR_API_SECRET>` (env, 32+ characters, shared by web and API only; not sent by the watchdog). It is **read-only and opt-in**: (1) only `GET`/`HEAD` requests with a matching header (SHA-256 of both sides, `timingSafeEqual`; absent or wrong = the normal path; never logged, and Caddy drops `X-Mechdost-Ssr` from the access log) skip `api_guest` and `api_ip_flood` and are counted in `api_ssr:web`; a `POST` etc. with the header is counted as before. (2) A per-IP route limit is relaxed for a trusted call only where the route is created with `rateLimit(..., { allowSsr: true })`: `/catalogue/products`, `/catalogue/products/:slug/price-history`, `/recommendations`, `/reviews/*`, `/offers`, `/workshops/*`, `/service-types`. Every other route (assistant, events, checkout quote, coupons check, shop-tools status lookup, delivery and partner invites, Ustaad, payments, uploads, geo, vehicles, ...) keeps its limit even with the header. A forwarded account token still counts per account (`api_user`). The secret lives only in server env: not `NEXT_PUBLIC_`, added only by `apps/web/src/lib/ssr-api.ts` (`import 'server-only'`, refuses in a browser), so it is never in client JS. Unset secret = no trusted bucket. The website retries a read once on 429 after 250 to 400 ms. Tests: `apps/api/test/api-rate-limits.test.ts`, `apps/api/test/ssr-trusted-routes.test.ts`, `apps/web/test/ssr-api.test.ts`, `apps/web/test/caddy-secret-paths.test.ts`.

Shared carrier IPs (CGNAT) therefore do not block signed-in customers at the guest limit; only the flood guard applies to the address as a whole. Who can change them: `settings:write` (super admin; an operations manager can read), no city overrides; each change is validated against the bounds and the flood-not-below-guest rule (422 `SETTING_RANGE`), compare-and-set, and audited (`setting.saved` in `audit_log`). A change reaches every API instance within 45 seconds. The per-account cap of the route files `RATE_RULES.apiPerUser` (120/min, rule name `api_route_user`, one budget for all of them; staff reading the admin have their own, below) and the sign-in, OTP, password-reset, payment and other specific rules are unchanged. Tests: `apps/api/test/api-rate-limits.test.ts`, `apps/api/test/admin-settings.test.ts`, `packages/shared/test/api-limit-settings.test.ts`, `apps/web/test/admin-api-limits-view.test.ts`.

### Staff reading the admin (2026-12-25)

Founder, after about thirty screens in four minutes: "Too many tries at once. Wait a moment and try again." The rule behind it was `RATE_RULES.apiPerUser` (`api_route_user`, 120 a minute). It stands in
85 places as a "per-route cap", but its key is the account alone: **one budget for all of them**, the bell, the profile and the saved cart included. Three things emptied it: every
section with parts mounted all its panels for a moment and each asked for its list; the overview and the list for Home were asked for on every page load; and each open screen polls.

- **Fewer calls:** only the open part is mounted (`Part`); the list of waiting items is asked for on Home only; the counts one admin tab reads are used by the others of that browser
  (`BroadcastChannel`, for 20 s, same account only); the reports of Analytics are kept two minutes in the page; the roadside queue stops polling in a hidden tab, as the others did.
- **A budget for reading:** `staffRead` (`api_staff_read`, **300 a minute per account**) for `GET`/`HEAD` on `/v1/admin/…` in a **proven staff session** (both steps; `authenticate` leaves the staff
  grants out otherwise). It lives in `accountRateLimit`, which replaces the old line in the route files that serve the admin. 300 is the global limit of a signed-in account
  (`api_user`), so it opens nothing beyond that ceiling, and the network's console has had the same number.
- **A smaller budget on top for whole personal data:** `adminPersonal` (`admin_personal`, **30 a minute per account, one budget for all of them**) on a customer's own page (`/admin/customers/{userId}`), the unfinished
  sign-ups (`/admin/code-attempts`), where a refund is paid to (`/admin/refunds/{id}/destination`) and a delivery agent's document (`/admin/delivery/agents/{id}/documents/{kind}`). Before the budget for
  reading they shared the 120; 300 would have let a stolen session read them faster than before.
- **Unchanged:** every write (120, shared as before), every other path, customers, shops, workshops, staff without the second step, and the smaller budgets on top (searches, the audit log and the newest
  accounts 30 a minute, exports 40 an hour). Guest, flood and server limits are untouched.

Tests: `apps/api/test/admin-browsing-limit.test.ts` (a replay of forty screens in four minutes on the sliding limiter of production; who gets which budget). One screen is taken
there as 8 answers of the admin and 7 of every signed-in page. **Counted in the browser on 2026-12-25** over 45 openings in both languages: 2 to 6 of the admin, and 4 of every page (Coupons 5, My account 7);
`e2e/real/admin-laptop-screens.api.ts` refuses a screen that asks for more than the replay assumes. With the old rule the replay is refused, with the new one it is not, also at twice the pace.

**Known, not changed:** the comment "per-route cap" was wrong from the start for everybody else too: a customer's own pages share 120 a minute.

**The admin's record search (2026-12-26, spec 08 "Admin usability, stage 3").** `GET /v1/admin/search` checks each kind of record under the
permission and city scope of that kind's own screen, and leaves the others out of the answer. It answers masked contact details only, `no-store`,
and has its own budget, `adminRecordSearch` (30 a minute per account). The typed text goes to no log, event or audit row.

### Turnstile QA bypass (TEMPORARY, decision 2026-11-27)

For the Ustaad QA simulation only (founder ruling R3): `QA_TURNSTILE_BYPASS_IDS` (keyed HMAC-SHA256 of `user:<uuid>`,
`phone:+91…` or `email:…`, never raw), `QA_TURNSTILE_BYPASS_KEY` (≥ 32 chars) and `QA_TURNSTILE_BYPASS_UNTIL` (≤ 12 h
ahead; malformed or longer → the API does not start; past → off). Off unless all three are set. The subject is
derived by the server (verified session user id on `/v1/ustaad/join`; the normalised typed identifier on
`/v1/auth/password`); no client flag exists. Each use writes one `audit_log` row `security.turnstile_bypassed`; if
that insert fails there is no bypass. Never on guest forms, partner applications, support, password reset or the attest
page. Rate limits unchanged. Tests: `apps/api/test/qa-turnstile-bypass.test.ts`. Runbook: deploy.md § 7.1.

## Sign-in speed without weaker checks (2026-12-02)

Password sign-in runs independent steps side by side but decides in the old order (per-IP limit → Cloudflare → failure count before Firebase → password → staff code once). Accepted costs: a request the per-IP limit refuses still made one Cloudflare siteverify call and one account lookup; a staff second call asks Firebase's revocation check beside the password check (its verdict is used only after the password passed). Deactivated and fully blocked accounts get no custom token (403). `Server-Timing` only on successful answers (a failed attempt's stage split could reveal whether an account exists). Spec 01 "Sign-in speed and landing".

## Failed password tries: per account, growing waits (2026-12-03, Q-SEC-3)

Replaces the per-identifier 15-minute lock. Two counts taken in one atomic step before the password check (`apps/api/src/auth/signin-throttle.ts`, Redis Lua script, fail closed): a **visible** one per typed identifier (HMAC of the normalised identifier with the keyring's index key; inside its wait: 429 `ACCOUNT_LOCKED` + `Retry-After` + `details.retryAfterSeconds`, not counted, never sent to Firebase) and a **hidden** one per account (user id, shared by its phone and email and by `POST /v1/me/password`; inside its wait the try is answered exactly like a wrong password and never checked against the account), so nothing on the wire links identifiers or reveals an account (security review 2026-12-03). 3 free tries; waits after the n-th miss in a row: 3rd 2 s, 4th 5 s, 5th 15 s, 6th 30 s, 7th 60 s, 8th 120 s, 9th–99th 300 s, 24 h from the 100th (NIST SP 800-63B-4 § 3.2.2 ceiling; the escapes below still let the owner in at once); forgotten a quiet day after the last try; cleared only by a right password; a fresh Firebase session of the same account (≤ 5 min; the phone-code reset escape hatch, the staff code step, a just-signed-in password change) skips the waits 3 times a day per account (rule `signin_escape`, fail closed, staff included) and the try still counts. A sent Bearer token is always verified, so every path costs the same calls. `/ready` stays 503 until the wait script passed its startup self-test on the real Redis; release.sh switches only to a ready API slot. Known and unknown identifiers: same answers, same work. Residuals (decisions 2026-12-03): a persistent attacker can still make the owner wait up to 5 minutes per try (a device lane is Q-SEC-4); the owner typing the other identifier during the account's hidden wait is told "doesn't match". Tests: `apps/api/test/auth-signin-throttle.test.ts`, `signin-throttle-store.test.ts`.

## Acceptance tests

RBAC matrix (every endpoint × role) generated from the permission table; cross-tenant 404s; four-eyes rejection; rate limits 429 with headers; Turnstile verification mocked; CSP header present; webhook signature failure 400; audit row per mutation.

## P1/P2

Device fingerprinting, RTO scoring, IP allowlist, customer 2FA, outbound webhooks HMAC, SIEM export.

## Encryption (decision 2026-11-01, user: "the passwords and database need to be properly encrypted")

| Layer       | What                                                                                                                                                                                                                                     | Where                       |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Passwords   | Never stored by us; Firebase Auth hashes them (scrypt). Demo: PBKDF2-SHA-256 + salt.                                                                                                                                                     | spec 01                     |
| In transit  | TLS on every non-local DB connection (`tlsFor`): verify-full with `DATABASE_CA_CERT`, **mandatory in production** (the API refuses to start without it, so no MITM downgrade); dev may use `require` until Q23; HTTPS + HSTS for web/API | `packages/db/src/client.ts` |
| At rest     | Supabase AES-256 disk + backup encryption; PITR backups encrypted                                                                                                                                                                        | Supabase                    |
| Field level | AES-256-GCM envelope `v1.<keyId>.<iv>.<ct>.<tag>`, column name as AAD, random IV; blind index (HMAC-SHA-256) for lookups                                                                                                                 | `packages/db/src/crypto.ts` |
| DB guard    | CHECK constraints: `*_enc` columns accept only envelopes → plain text is rejected by Postgres (23514)                                                                                                                                    | migrations 0004–0005        |

Encrypted columns: `shops.pan_enc` (+ unique `pan_index`), `partner_applications.kyc_enc` (PAN, GSTIN, bank/UPI for payouts as JSON), `refunds.destination_enc` (required when `mode = 'bank_upi'`), `staff_security.totp_secret_enc`. Any new column holding government IDs, bank/UPI details, documents' numbers or secrets **must** be `*_enc` + `encryptedCheck` (checklist item). Keys: `DATA_ENCRYPTION_KEYS` (`id:base64,…`), `DATA_ENCRYPTION_KEY_ID`, `DATA_INDEX_KEY` — Secret Manager in production, never in git; rotation = add a key id, switch the current id, re-encrypt with `needsRotation` in a job, then retire the old key. Plain (for lookups): phone, email, names, addresses — protected by RLS, least privilege, PII masking for support, audit logs that record field names only. Tests: `packages/db/test/crypto.test.ts` (round trip, tamper, wrong column, rotation, config), `integrity.test.ts` "encryption at the database boundary", `tls.test.ts`.

**Logging (2026-11-03):** error logs carry `safeError(err)` only (error class, Postgres SQLSTATE, stack frames) plus ids and codes; never `err.message`/`err.stack`, which for database errors contain the query parameters (phones, message text). Jobs count failures outside the failed transaction and park poison items after 5 attempts with an error code.

## Privacy notice (2026-11-03)

`/policies/privacy` (`apps/web/src/app/[locale]/policies/privacy/page.tsx`, copy `policies.privacy.*` en/hi): DPDP Act 2023 notice in plain language — who we are (operator + registered office), what we keep, why (itemised purposes), who sees it (only the shop/workshop handling an order, after it accepts; WhatsApp via Meta when switched on; never sold), analytics only with consent and how to change it, how it is protected, rights (access, correction, deletion via support confirmation, withdrawal; order/invoice records kept as tax law requires) and the contact. Linked from the privacy choice banner and the footer; audited by `e2e/consent.spec.ts` (axe WCAG 2.2 AA) and the Hindi gate. Grievance officer name/contact: inbox Q15 (CIN/officer later). Moves to admin-editable policy pages with the CMS (spec 08).

## Seller onboarding (2026-11-13)

- **Permissions:** `prices:approve` (new, in the ops roles) decides price requests; `partners:approve` approves or rejects applications and creates invites; `partners:write` lists and revokes invites; `content:write` publishes agreement versions. Shop routes need the shop's owner or staff (another shop → 404).
- **Abuse:** the public application and invite routes need Turnstile; 5 applications and 30 invite opens per IP per hour, and 3 applications per mobile number per day (keyed by a hash of the number); the location search allows 10 searches a minute per client and never searches as you type (Nominatim policy).
- **Invite tokens:** only a SHA-256 hash is stored; the token travels encrypted in the outbox payload (`tokenEnc`) until the email is sent; single use, expiring, per city; never written to analytics (`redactPath`).
- **KYC:** the GSTIN or enrolment number is stored in `partner_applications.kyc_enc` with a `gstin_index` blind index for duplicate checks; the shop owner is linked once (`owner_user_id`).

## Permission `prices:write` (2026-11-13, Q26)

"Set customer prices per city and PIN code": super_admin, ops_manager and finance. Not catalogue_manager (catalogue texts only) and not city_manager until prices are city-scoped. The price board (`GET /v1/admin/prices/products/{slug}`) needs it too (one permission per area: whoever sees the margins can set them). Writes are compare-and-set on `version` (`STALE_PRICE`) and audited (`price.set` / `price.cleared` with before/after).

## Staff roles from the console, masking and audit viewing (2026-11-15)

- No new permission: `staff:manage` (super admin), `customers:read` / `customers:read_pii` (the design called it `customers:pii`; the existing key is reused), `audit:read` (super admin, finance). All three screens also need an all-cities grant (`SCOPE_REQUIRED` otherwise) because staff, customers and the audit log have no city. `pnpm db:seed` is not needed for this change.
- Rules enforced in the repository, not only the UI: no self role changes; `super_admin` and `finance` only by a super admin; the last super admin stays; reasons are mandatory; every change is audited with the reason and emits an analytics event.
- Masking: phone `••••••` plus the last 4 digits, email first letter plus domain, for everyone in lists and for roles without `customers:read_pii` in the customer view. An unmasked customer view writes `customer.pii_viewed` (actor, customer, time; no contact data in the row). The audit log viewer never unmasks: its `before`/`after` are redacted for all roles (`redactAuditJson`).
- **The newest accounts (2026-12-25):** `GET /v1/admin/customers` lists accounts before anybody searches. Same rule as the search: `customers:read` for every city, contact details masked for every role, super admin included, `no-store`. Whether somebody has ordered is null without `orders:read`. It shares the budget of the searches (30 a minute, at most 50 rows each), and **each page read writes one audit row** `customer.list_viewed` with how many rows and whether it was a further page, never a name, a number or an id: a search looks for one person, this list walks through all of them.
- Rate limits: search and audit queries and the newest accounts 30 per minute per user (`adminSearch`) on top of the per-user API limit; all strict Zod bodies and query strings (unknown fields 400).
- Sessions: a role change drops the person's cached session on the handling instance; removing a role also revokes their Firebase refresh tokens; other instances converge within the 60 s session cache. Staff sign-in completion is recorded (`auth.staff_signed_in`) for the "last sign-in" column.
- Tests: `packages/db/test/staff-admin.test.ts`, `customer-search.test.ts`, `audit-viewer.test.ts`, `apps/api/test/admin-people.test.ts` (401 / 403 / `SCOPE_REQUIRED` / `STAFF_2FA_REQUIRED` matrix on every route, foreign ids 404, strict bodies, rate limit, session refresh at once).

## CSV exports (2026-11-15)

- **New permission `exports:run`** (super admin through "all", ops manager, city manager, finance). **`pnpm db:seed` is needed** on the live database to add it to `permissions` and `role_permissions` (idempotent catalogue sync); until it runs, the permission does not exist in the database and the export routes answer 403 for everyone, super admin included. Each dataset also needs its own read permission (orders and sub-orders `orders:read`, refunds `refunds:read`, service requests `service:read`, partners `partners:read`, customers `customers:read`); customers need an all-cities grant (`SCOPE_REQUIRED`); a city-scoped staff member exports only their cities (the narrower of the `exports:run` and dataset scopes; another city is 404).
- **Contact masking:** the customers file masks phone and email unless the viewer holds `customers:read_pii` in an all-cities grant; the audit row records `masked`. No bank, UPI, address or note columns exist in any export.
- **Download link:** `base64url(payload).base64url(HMAC-SHA256)` with the payload `{user, dataset, from, to, city, expiry, nonce}`, key derived from the data keyring's index key, valid 600 seconds, only for the staff member it was issued to (user mismatch is `EXPORT_LINK_INVALID`, expiry `EXPORT_LINK_EXPIRED`). The route still authenticates, re-checks permissions and scope on every download; a link grants nothing by itself. It is replayable by the same person inside the 10 minutes (each download is audited).
- **Abuse limits:** 40 export calls an hour per staff user (request and download each count), 180 days and 50,000 rows per file, keyset reads on indexed time columns, CSV formula neutralising. Role-leak matrix: `apps/api/test/admin-exports.test.ts`.

## Uploads (job photos, 2026-11-15)

Rules the one upload pipeline (`apps/api/src/photos/`) enforces; product photos reuse it next tier.

- **Streamed size limit:** 8 MB (+64 KB multipart framing) on the upload route only; the global 1 MB body limit skips exactly that route. A larger file is 413 `PHOTO_TOO_LARGE` before anything is decoded. A 50-megapixel decode cap (`limitInputPixels`) guards decompression bombs; at most 2 pictures are decoded at once per instance.
- **Type by bytes, never by name or MIME:** JPEG, PNG and WebP only (the decoder's format must equal the header's). SVG, GIF, AVIF, TIFF, PDF and text are 422 `PHOTO_TYPE`. **HEIC** (HEVC) is refused with 422 `PHOTO_HEIC` ("Please upload JPG or PNG"): the libvips bundled with sharp 0.35.5 decodes AVIF but has no HEVC decoder (checked 2026-11-15); iOS converts to JPEG for `accept="image/jpeg,…"` file inputs.
- **Re-encode, never store the original:** auto-rotate from EXIF orientation, then WebP at 1600 px and 480 px. All metadata (GPS, camera, owner, trailing payloads) is gone; a test checks the output has no EXIF.
- **Random object keys** (`job/{requestId}/{uuid}.webp`), enforced by a CHECK constraint; the file name is never used. No path traversal is possible because no client string reaches a storage path.
- **Rights on every read:** listings are scoped (own workshop, own customer, city staff; foreign ids 404); images need a signed 10-minute URL or the public rule. Private bucket; the Storage secret key is server-only and never in a URL, log or error.
- **Rate limit:** 30 uploads per 10 minutes per workshop user; image reads 600/min per IP; gallery 120/min per IP; the normal per-user and per-IP limits apply too.
- **Audit:** add and remove each write `audit_log` (removal keeps the before row) and a server event; delete is a soft delete.
- **Dependencies:** `sharp` 0.35.5 (released 2026-09-27, above the 0.35.4 advisory floor, older than the 3-day release-age policy); `allowBuilds` already lists sharp.

## Shop team and money visibility (2026-11-15)

Owner-only routes for the busy toggle and the team check the caller's own `seller_owner` grant for the shop id (404 for any other shop, 403 `OWNER_ONLY` for staff of that shop, 403 for everyone else, 401 anonymous). Staff invites are bound to a phone that is proved by the sign-in code, never by a link, and grant nothing until the invitee accepts them (consent; accept and decline are invitee-only, 404 for any other person or an unverified phone, single use, compare-and-set on the invite version). MechDost staff accounts cannot accept (one person, one side). The owner sees the name they typed, never the account name. Removing a member revokes the role in the same transaction and drops their cached session. `payoutPaise` and the shop's own line prices are returned only for shops where the caller holds `payouts:read` (owners, not staff). Rate limit on invites: 20 an hour per user. Role-leak matrix: `apps/api/test/shop-team.test.ts`.

## Support attachments and payout details (2026-11-15)

- Support photos reuse the job-photo pipeline unchanged (magic bytes, HEIC refused, 50 MP cap, EXIF removed by re-encode, random keys `ticket/{uuid}/{uuid}.webp`, private bucket). Up to 4 per message, 8 MB each, the multipart routes have their own body limit (4 x 8 MB + framing; the global 1 MB limit skips exactly `/v1/support/threads` and `/v1/support/tickets/{code}/photo-messages`). Rights are checked before image work (customer: own request only, 404 otherwise; closed request 409). Reads need the 10-minute signed URL; anything else is 404. Rate limits: threads 20 an hour, photo uploads 20 per 10 minutes, payout destination 30 an hour per customer, images 600 a minute per IP.
- A customer's UPI id or bank details are encrypted with the data keyring (AAD `support_tickets.refund_destination_enc`), returned and audited only as a mask or a kind, never logged, and copied under the refund's own AAD when staff request the refund. The refund request from a ticket needs `tickets:reply` and `refunds:initiate`; the full value is shown only to the approver of an approved refund (existing audited reveal).
- Role-leak matrix: `apps/api/test/support-threads.test.ts` (anonymous 401, customer and marketing 403 on the staff refund route, foreign customer 404 on threads, destinations and photos, staff are not thread owners).

### Support inbox, guest tickets, deletion (2026-11-15)

- Guest ticket routes (`/v1/support-guest/*`) are public: Turnstile on creation, limits per IP, per phone and per reference (key guessing), strict bodies, key stored as SHA-256 and compared in constant time, identical 404 for wrong key / unknown reference, nothing sent to guest-typed contact details.
- `tickets:assign` is evaluated for the request's own city; agents with only `tickets:reply` can take a free request or release their own. Canned replies are global: editing needs a platform-wide `content:write` grant. Deletion confirmation needs `customers:block`.

## Catalogue tier 2 (2026-11-15)

No new permission (no `db:seed`). Recommendation rules: `categories:write`; PIN waitlist demand: `cities:manage` with city scope; Privacy and notify-me: `account:read` / `account:write` plus the session user id (a foreign export id is 404). Rate limits: `reco_ip` 240/min per IP (public read), `privacy_write` 30/h/person, `data_export_request` 5/h/person, `waitlist_write` 20/h/person. The data download is a private authenticated route, never a public URL, and never cached.

## Uploads: product photos (2026-11-15)

Same image gate as job photos (spec 06). Differences: staff (`products:write`) and shops (`inventory:write`, own products, setting on) upload; 40 uploads per 10 minutes per user; the result is public once approved, through a cacheable API route by id (never a Storage URL or key); a pending, refused or removed photo is 404 unless the URL has a valid 10-minute HMAC from a rights-checked listing. Approval and refusal need `products:publish`. The approval queue, descriptions and shop names are staff-only data. Role-leak tests: `apps/api/test/product-photos.test.ts`.

## RLS mirror (built 2026-11-16)

Migration `0074_rls_mirror_policies`; full matrix, column leave-outs, helper functions and Supabase advisor expectations in [`docs/research/rls-matrix.md`](../research/rls-matrix.md). Summary: default deny stays; SELECT-only policies `to authenticated` (public catalogue also `to anon`) for the customer's own rows, a shop or workshop member's own partner rows, and live catalogue rows; no client write grants anywhere; identity = Firebase uid in the JWT `sub` mapped to `users.firebase_uid` by `private.current_user_id()` (`SECURITY DEFINER`, fixed `search_path`); memberships come from `shop_users` / `user_roles`, never from a claim. Tests: `packages/db/test/rls.test.ts` (role switch + JWT claim, matrix over `rls-inventory.ts`), `schema-invariants.test.ts`. Console step still needed: Supabase Authentication → third-party Firebase (Q177); until then the API (owner role) is the only path and nothing changes.

The RLS identity is pinned to the Firebase issuer and audience: `private.jwt_sub()` reads the project id from `private.auth_config` and yields nothing otherwise (dormant while empty); how to fill it: `docs/research/rls-matrix.md` 'Issuer and audience pinning'.

## Business applications (design 2026-11-22)

Trade application and signed-in fleet enquiry: authenticated, phone-verified, 5 per user per hour. Signed-out fleet enquiry: Turnstile, 5 per IP per hour, 3 per phone (hashed) per day. Strict Zod bodies (no user id, status or kind from the client). Admin queue `applications:review`; decide and trade standing `partners:approve`; city-scoped, foreign codes are 404. Tables are RLS deny-all (`rls-inventory`), history append-only. A signed-out lead's typed email is never mailed.

## Shop accounts cannot buy (2026-11-22)

Cart writes, checkout quote (when signed in), order placement, coupon check and customer bulk quotes answer 403 `SELLER_CANNOT_ORDER` for `seller_owner` / `seller_staff` (middleware `forbidSellers`, `forbidSignedInSellers`; shared `isSellerAccount`). Checked in the API, never only in the UI. See spec 01 "Shop accounts cannot buy". Change password: since 2026-11-29 the API does it (`POST /v1/me/password`, spec 01 "Change password: keep other devices signed in"); before that re-authentication was client-side.

## Roadside permissions and limits (2026-11-24, spec 22)

Permissions: `roadside:request` (customers), `roadside:read`, `roadside:dispatch`, `roadside:cancel` (ops roles, city scoped), `roadside:settings` (super admin), `roadside:respond` (workshop owner and staff, scoped to their workshops). Rate limits: public availability 60 per minute per IP; create 6 per 10 minutes per user; pay 20 per 10 minutes per user; arrival code 20 per 10 minutes per user plus the 5-try lock per request. A customer reaches only their own requests (404), a workshop only its own offers and jobs (404), staff only their cities (404). No mass assignment: the create body is strict and never carries the advance, status or workshop.

Roadside override rule (2026-11-24): the arrival-code override needs `roadside:dispatch` and a locked code; only a holder of `roadside:settings` (super admin) may override an unlocked code. The bill question is limited to 5 per 10 minutes per user.

## Crawlers and visitor logs (2026-11-24)

robots.txt asks AI-training scrapers and SEO-tool crawlers to stay out (`apps/web/src/lib/crawler-blocklist.ts`); nothing blocks by user agent or IP, so no normal visitor, search engine or link-preview fetcher is affected. A ready-to-enable Caddy snippet (`block_scrapers`, 403 for those same crawlers, never search engines or link previews) and a page rate-limit sketch wait for the founder after a day of data (egress pass 3, 2026-12-08; Q-BOTS-1; `deploy/bot-report.sh` summarises who calls). Caddy keeps a size-capped visitor log (30 days, about 110 MiB) with the query string, `Authorization` and `Cookie` redacted (`docs/runbooks/traffic.md`); IPs in it are personal data under DPDP (purpose: security and traffic statistics; not joined to accounts). Never log reset codes or share tokens: `oobCode` and any `?query` is replaced by `?REDACTED`.

## Storefront edit shortcut (2026-11-25)

The pencil link on cards and the product page is convenience only; authority stays in the API. Every `/admin/catalogue/*` route requires sign-in, phone verification and `products:write`; `apps/api/test/admin-catalogue-role-leak.test.ts` pins 401 (signed out) and 403 (customer, shop owner, workshop owner, support_agent, finance, marketing, ops_manager) on the read that opens the editor and on each save route, and 200 for catalogue_manager and super_admin. Visibility comes from the live `GET /v1/me` permissions, never from a stored value; a doctored browser record shows nothing. The link carries only the slug (validated before it reaches an API path); saves keep `version` checks and the audit log.

### Cash-on-delivery requests (2026-11-26)

- New permission `customers:cod_approve` (ops manager, city manager, super admin). City-scoped: a request carries the
  city of the PIN it was asked from; another city's request is a 404; the queue lists only the grant's cities. Staff
  cannot decide their own request (`COD_SELF_DECISION`). Support agents, finance and marketing get 403.
- Customer routes: phone verified, `forbidSellers`, 5 requests a day per customer, strict bodies with reason codes, a
  foreign request id is a 404. The quote reads a bearer token only to make the COD answer personal (`no-store`); an
  invalid token falls back to the guest answer. Tests: `apps/api/test/cod-requests.test.ts` (role leaks, scope, limit).
- Needs `pnpm db:seed` (RBAC catalogue sync) at merge so the new permission reaches `role_permissions`.

## Delivery agents (2026-11-26, spec 24)

- **Role** `delivery_agent` (self scope) holds `deliveries:read|respond|fulfil` only, never `orders:*`. Staff:
  `delivery_agents:manage`, `delivery_jobs:assign` (ops_manager, city_manager), `delivery_payouts:manage` (finance);
  super_admin has all.
- **`cityScopeFrom` hardening:** known non-staff roles (including `delivery_agent`) never yield a staff city scope; test
  in `packages/db/test/delivery-agents.test.ts`.
- **Standing:** every agent job action needs status `active`; paused may only finish parcels already picked up;
  suspended and offboarded can do nothing (spec 24 § 5). Replacing a document unverifies it.
- **Documents:** PAN, licence, RC numbers encrypted with a blind index; photos private (media owner kind
  `agent_document`); staff view audited; **no Aadhaar** (12-digit numbers refused by Zod and the repository).
  Delivery photos (owner kind `delivery_photo`) served only to staff by signed URL.
- **RLS:** deny-all on every new table (no policies); the API is the only reader (actor-scoped repositories, 404 for
  foreign ids).
- **Limits:** apply 5/h per IP + 3/day per phone with Turnstile; invite preview 30/h per IP; pickup, deliver, return
  code steps 20 per 10 min per user and 5 tries per code; agent photos 30 per 10 min; rating 10/h per user; payouts
  CSV under the existing CSV export budget.
- **Invite token:** single use, phone-bound, 72 h, sent in the email link only. The WhatsApp message carries no token
  (lock screens, chat backups); signing in with the invite's phone finds the open invite.

## Video-link embeds (2026-11-28, spec 23 § 10b)

- **SSRF:** the only server fetch for a video is `https://www.youtube.com/oembed?format=json&url=<canonical watch URL>`
  built from an id matching `^[A-Za-z0-9_-]{11}$`; no user-controlled host, path or port is fetched; redirects
  refused, 3 s, 64 KB, Zod; only title and author kept as plain text and screened like post text. The generic link
  preview (spec 23 § 10a rules) never runs for a video.
- **CSP:** `frame-src https://www.youtube-nocookie.com` and `img-src https://i.ytimg.com` only; no YouTube origin in
  `script-src` / `connect-src`. The iframe is sandboxed (`allow-scripts allow-same-origin allow-presentation
allow-popups`), mounted only after a tap, `strict-origin-when-cross-origin` referrer; no raw user HTML is rendered.

## Sessions and devices (2026-11-28, migration 0117)

Password sign-ins are rows in `user_sessions` (spec 01 "Devices"). The session key is 256-bit CSPRNG (OWASP asks for at least
128 bits), travels only inside the signed Firebase token, and only its SHA-256 hash is stored. A token whose row is missing,
ended or another person's is refused with 401 `SESSION_ENDED` on the next session load (cache period 60 s). A person can only
list or end their own rows (foreign id = 404); the current device cannot be ended through the "other devices" route (409).
Rate limit `device_write` 60 per hour per person. Data minimisation (DPDP): no IP address and no raw User-Agent are stored; the
rough place comes from an offline lookup (no third-party call) and is English names only. RLS on, no grants, API-only access.
Earlier sign-ins without the claim are not listed and are ended only by "Sign out of all devices". New dependency
`maxmind@5.1.0` (+ `mmdb-lib@3.0.3`, `tiny-lru@13.1.1`): check recorded in `docs/research/security-vulnerabilities.md`.

### Password change and device resume (2026-11-29, migration 0119)

`POST /v1/me/password` re-proves the current password server side; wrong guesses are counted before the check (5 per 15 minutes per account, fail closed, separate from the sign-in lockout) so a stolen session cannot guess the password; 5 changes per hour; the new password follows the shared policy server side; audit `auth.password_changed`, no password data anywhere. A password change ends every Firebase session; devices the person chose to keep trade their **device key** at `POST /v1/auth/resume` (public, per-IP 60/h and per-key 10 per 15 min, fail closed, no Turnstile: 256-bit key). The resume secret is treated like a refresh token and is **never in a token**: the claim `mds` is a public session id; the secret travels only in response bodies, is hashed at rest (SHA-256), rotated on every use, old key replay after 60 s ends the row (`resume_replay`), valid only while the row's stamp equals Firebase's `tokensValidAfterTime` (so a reset, revoke-all, role removal or another change can never be undone), 30 days idle limit, active unblocked non-disabled account, never carries `staff_2fa` (staff phone code needed again), one uniform refusal (401 `RESUME_REFUSED`). A change stamps only rows that were still valid Firebase sessions just before it (Firebase's `tokensValidAfterTime` read first), so a row Firebase ended but we missed cannot be resurrected; role removal ends device rows in its own transaction (fail closed). Forgot-password resets keep ending every device. Tests: `apps/api/test/password-change-resume.test.ts`.

**Sign-in warm-up `POST /v1/auth/warm` (2026-12-02, sign-in speed pass 2):** public, no body, no auth, no state, answers 204 `no-store`; under the global per-IP `/v1` limit. It only lets the API open its connections to Cloudflare siteverify and Identity Toolkit (a bare GET to each host root, never any person's data), and those outside calls happen at most once per 20 s for the whole process however many callers there are, so it cannot be used to amplify traffic. The sign-in order is unchanged and still fails closed: per-IP limit → Cloudflare → failure count → password. The kept-alive agent (`apps/api/src/auth/keepalive-http.ts`) retries a request once only when a reused socket was already closed by the server (`ECONNRESET`/`EPIPE` on a reused socket: the request never arrived); every other error is a 503 as before. Tests: `apps/api/test/auth-keepalive.test.ts`.

## My Garage (2026-11-29)

- New permission `vehicle_inspection:write` (workshop_owner, workshop_staff): only on a request the workshop holds (scoped like `service:work`), open jobs only. Customers have no workshop permission: a customer calling the inspection route gets 403; a workshop cannot reach `/me/garage/*` (customer session routes) or any paper.
- `/me/garage/*` takes the user id from the session; another customer's vehicle, paper, log, flag target or reminder is 404. Writes: 120 per hour per user (`garage_write`); paper photo uploads 20 per hour (`garage_paper_upload`, 8 MB, first-bytes check, WebP re-encode, EXIF stripped, random keys, private bucket, 10-minute signed URLs; the image route re-checks the signature and that the media is a live paper photo); inspections 120 per hour per user.
- Strict Zod bodies (no mass assignment); a paper number is only ever the last four characters; flags only on workshop-written rows of the caller's own vehicle.
- One wrong or malicious workshop odometer reading cannot lock an owner out: see spec 01 "My Garage v3" (suspect jumps, one reading per request, owner flags, staff void).

## My Garage admin (2026-11-29, spec 08)

- Permissions `garage:manage` (super admin, catalogue manager) and `garage:review` (super admin, operations manager, support agent). Both need an all-cities grant (vehicles have no city): a city-scoped grant is `SCOPE_REQUIRED`, city managers hold neither. Every route is verified-staff only, rate limited per person, strict bodies, `no-store`. Role-leak tests: `apps/api/test/admin-garage.test.ts` (customer, finance, city manager, catalogue manager vs review routes, support vs catalogue routes, anonymous) and `packages/shared/test/garage-admin.test.ts`.
- Needs `pnpm db:seed` (RBAC catalogue sync) at deploy so the new permissions reach `role_permissions`.

## Audit batch B (2026-12-02)

- **Owner-only shop actions in the API:** "Who delivers your orders" request and withdraw (`/shop/delivery-mode/*`)
  check the `seller_owner` grant (`ownedShopIds`): staff of the shop 403 `OWNER_ONLY`, another shop 404. Role-leak test
  `apps/api/test/delivery-mode-owner.test.ts`.
- **One access table for the console** (`packages/shared/src/admin-access.ts`), held equal to the route guards by
  `apps/api/test/admin-access-matrix.test.ts`; `/v1/me` adds `allCitiesPermissions` (UI hint only). Since 2026-12-25 it also
  holds the tabs of Customers' vehicles, Analytics → Growth and the Mechanic Network console; the admin's search offers tabs by it.
- **`GET /v1/admin/scope/cities?permission=`**: verified staff; 403 when the permission is not held or no city is in
  scope; city names only.
- **Tightened:** `POST /v1/admin/usage/check` needs `settings:write` (all cities); `POST /v1/admin/agreements` needs
  the new permission `agreements:publish` (super admin only, founder 2026-12-03, Q-ADM-B4; run the RBAC sync,
  `pnpm db:seed`, after deploying so the super admin role gets it). Staff Mechanic Network routers answer `STAFF_2FA_REQUIRED` for a withheld staff
  grant (`assertAnyPermission`).
- **Mechanic Network: no access for workshop roles (founder 2026-12-06, reverses 2026-11-30; spec 23 "Eligibility").**
  Role matrix for `/v1/ustaad/*` member routes: `workshop_owner` / `workshop_staff` alone → `GET /ustaad/me` and
  `POST /ustaad/join` 403 `USTAAD_NOT_ELIGIBLE`, every member route the generic 404 (no existence leak); an approved,
  not suspended mechanic application (`ustaadEligibilityOf`) → 200, also when the same account holds a workshop grant
  (Q-USTAAD-WS-1); plain customer → as workshop roles; staff → unchanged (preview / read-only view). Checked in the API
  on every request (fresh read, never the session cache); the web only hides links (header, footer, account menu, dock
  tab, workshop portal card, search, assistant). The workshop portal's "Confirm your mechanics"
  (`/v1/workshop/ustaad/attestations`, `service_menu:write`) stays: it is a workshop duty, not network access. Tests:
  `apps/api/test/ustaad-eligibility-api.test.ts` (role-leak rows), `packages/db/test/ustaad-eligibility.test.ts`.
- **Mechanic Network read-only staff view (2026-12-03, Q-U-STAFF1; spec 23 § 21-SV):** staff with `ustaad:read` or
  `ustaad:moderate` who are not network members pass the member guard only for `GET` on one shared allowlist
  (`packages/shared/src/ustaad/staff-read.ts`) and get 403 `USTAAD_STAFF_READ_ONLY` on every other member route
  (default deny; a test walks the OpenAPI description and fails on any member route neither listed nor refused). Read
  repositories take a typed viewer (`UstaadViewer`); writes keep the member actor type, so a staff viewer cannot reach
  a write. Every staff read is limited to the union city scope of the two permissions (posts, comments, Q&A, jobs,
  profiles, member posts, best answers, stories, Discover, tag counts, signed media URLs). Role-leak tests: each staff
  role with and without the permission, member, non-member, guest and banned member on every read and write route
  (`apps/api/test/ustaad-staff-reader-api.test.ts`).
  **Insider abuse (security review 2026-12-03):** `ustaad:read` alone sees only what members see; held and removed
  items open by id only for `ustaad:moderate`, author-deleted items and legal / child-safety holds never (console
  only); each such by-id read writes `audit_log` `ustaad.staff_read` (actor, item kind + id, city, reason
  `staff_view`, no content); a staff reader sees at most 200 member cards a day in Discover (Redis, fail closed); staff
  authority overrides a member's block (intended).
- **Shop payout entries (HIGH, found in review):** shop and workshop owners hold `payouts:read`, and
  `/v1/admin/payouts/*` checked only the permission, so a shop owner could read every shop's entries. Now
  `requireAllCities('payouts:read')` (staff all-cities grants only; 403 `SCOPE_REQUIRED`). Test in
  `apps/api/test/coins.test.ts`.
- **Mechanic standing:** `partners:read` to list, `partners:approve` to change, both scoped by the application's PIN
  city (404 outside).

## Self-service for staff (2026-12-08, Admin → My account)

`GET /v1/me/access` is self-only by construction (no id, `.strict()` empty query: any key is 400), needs a usable staff
grant (withheld for a missing phone-code step → 403 STAFF_2FA_REQUIRED; no staff grant → 404), `me_access` 30/min per
user, `private, no-store`. Device sign-outs (`/v1/me/devices/{id}/sign-out`, `/sign-out-others`) now call
`cache.invalidateUser` so an ended staff session is refused on the next request on that instance.

Follow-ups of the same review (2026-12-08): `SessionCache.generation` / `setIfCurrent` (a load that raced an
invalidation is not cached); `POST /v1/me/devices/current/sign-out` invalidates too; a staff sign-in without a device
row is refused (503); a staff password change always sets `signOutOthers`. Phone-only staff sessions using `/v1/me*`
without staff powers are accepted; refusing deletion requests from staff accounts on the server is a follow-up.

## Owner vehicle photos (2026-12-08)

New upload surface `POST /v1/me/garage/{vehicleId}/photo` (spec 01): signed-in owner only, rights check first (404 for
another person's vehicle, before any image work), 8 MB body limit, first-bytes sniff (JPEG/PNG/WebP only; HEIC, GIF,
SVG, text refused), pixel limit, re-encode to WebP with every metadata tag dropped (EXIF/GPS gone; tested), random keys
`vehicle-photo/{vehicleId}/{mediaId}.webp`, **private** R2 bucket (`R2_BUCKET_VEHICLE_PHOTOS`, no public access, no
custom domain), read only through 10-minute HMAC-signed links (`/vehicle-photos/{mediaId}/{variant}`; staff thumbnails
use their own `staff-thumb` signature so an owner link never opens a hidden photo). Limits: 10 uploads per account and
3 per vehicle per day (429), the garage write limit, the per-IP image read limit. Admin switch off → 404
`FEATURE_OFF`. Staff hide: `garage:review`, all-cities scope, audited, compare-and-set. Workshops and other customers
never see the photo. Analytics never carry the image or its URL.

Security review 2026-12-09 (owner photos): upload limits fail closed; at most 2 pictures decode and 8 wait per
instance, then 503 `PHOTOS_BUSY` with `Retry-After`; a hidden photo blocks re-upload for the vehicle (409
`VEHICLE_PHOTO_HIDDEN`, staff can lift it, audited); hidden photos' files are erased 90 days after the hide, and with
the vehicle or the account; the no-result search query never carries a phone number or a plate (client scrub +
server `.refine`).

## Actions from WhatsApp (2026-12-10, founder: approve and route from the staff alert)

A staff alert (`staff_application_new`, `staff_order_to_route`, `staff_order_back`) carries a quick-reply button. The button is the
only action surface; no money, refund, role or setting change is reachable from it.

- **Token**: `v1.<action>.<entity>.<version>.<shop|->.<nonce>.<exp>.<mac>` (about 105 characters; uuids packed to 22). `mac` is the first
  16 bytes of HMAC-SHA256 over everything before it with `WA_ACTION_SECRET`, compared in constant time before anything else is read.
  Expiry 24 h. No secret set: the adapter refuses to send buttons (`action_secret_missing`) and every tap is refused.
- **Authority is the database**: `staff_whatsapp_actions` (nonce unique; staff id; action; entity and version; shop; status
  issued/used/rejected). A tap claims it by one conditional UPDATE (same staff member, `issued`, not expired). Two taps or a Meta retry
  act once; a spent token replays its first outcome. The signed fields must also equal the row.
- **Sender**: the WhatsApp number must be exactly one active user with that verified phone, and be the person the token was issued to
  (a forwarded button is refused as `wrong_sender`). Unknown numbers get no reply at all.
- **Permission now**: `loadGrants` at tap time, `partners:approve` or `orders:route`, with city scope (`out_of_scope` for another city).
  Never the send-time list.
- **Same function as the console**: `approveApplication`, `approveMechanicApplication`, `routeOrder`, with actor = the staff member,
  the version compare-and-set, state machine, audit and events carrying `channel: 'whatsapp'`. A step that needs input (PIN codes, a
  duplicate GST number, another application kind, a shop no longer eligible) does nothing and replies "Open View to finish: reason".
- **Abuse**: 12 taps a minute per phone (counted in `staff_whatsapp_action_events`, append-only, sender stored as a 16-hex hash);
  every refusal is logged with a result code (`StaffWaResult`). Replies are free-form text inside the 24 h window the tap opens, in
  the person's language, and never contain data beyond the shop name, the minutes or a colleague's name and time.
- **Residual risk**: whoever holds a staff member's unlocked WhatsApp can approve or route within 24 h and their scope. Mitigations:
  per-person tokens, expiry, scope, audit, the person's own off switch (Admin -> My account), and rotating `WA_ACTION_SECRET` to cancel all open buttons.
- **Acceptance tests**: `apps/api/test/staff-wa-token.test.ts`, `apps/api/test/staff-wa-button.test.ts`,
  `packages/db/test/staff-wa-actions.test.ts`.
- **Mechanic Network held posts (2026-12-22)**: `staff_ustaad_held_post` has two quick replies, each with its own token
  (`publish_held_post` / `remove_held_post`, entity = the hold report and its version, permission `ustaad:moderate` read at tap
  time with city scope). The tap calls `actOnUstaadReport` (Keep / Remove) as the staff member: version CAS, self-moderation
  (`SELF_MODERATION` = refused), audit, events, the author's notice; a removal's media leave the live bucket as in the console.
  Publish works only when the alert showed everything, checked at the tap: the post is still `held`; no other open report
  (`needs_view`, reason `reports`); nothing readers would see outside the allow-list of `staff-wa-held-fields.ts` (`content`: the
  original behind "see original", links, polls, fix details, labels, file captions, a tag staff did not make; or caught words that were cut off, masked or not recorded); its files are exactly the photo Meta accepted for this
  person (`shown_media_id`; `media`). An edit bumps the report version, so older buttons answer `changed`. The photo is read from
  the private bucket and uploaded to Meta by media id, never linked; never for a file or author with a child-safety flag, report or
  legal hold; it stays on staff phones and with Meta afterwards (accepted by the founder 2026-12-22). The other button of the same alert, after one was
  used, answers "already handled by". Verification and appeal alerts carry no token. The "Open to review" link of all three goes
  to `/login?next=<encoded /admin/ustaad?section=…>` (`/hi/login` for Hindi), never straight to `/admin`, which answers 404 to
  anyone the server cannot recognise as staff; the automatic forward of a signed-in staff member needs `feat/admin-hidden` live.
  Bell and push links stay `/admin/ustaad?section=…`: signing out removes the device's push registration, but a push tapped after
  the session was lost some other way opens `/admin` directly and then meets that 404. Alert text
  never holds a phone number, UPI id or number plate (`maskForStaffWhatsApp`, excerpt of at most 60 characters and the name), an ID
  number or the appeal note. Tests:
  `packages/db/test/staff-wa-ustaad.test.ts`, `apps/api/test/staff-wa-ustaad-button.test.ts`.

## Mechanic roadside routes (2026-12-10)

`/v1/mechanic/roadside/*` is identity-gated, not permission-gated: the caller must hold an approved, not suspended mechanic
`partner_applications` row filed by their account (else 403 `NOT_A_MECHANIC`), and every offer, job and profile lookup is by the
caller's own application ids (another mechanic's id is 404). Strict Zod bodies (no location, no towing), version CAS, one shared
write limit (60 per 10 minutes per user) and the arrival-code limit. Staff routing needs `roadside:dispatch` in the request's
city; the staff switch-off needs `partners:approve` in the mechanic's city and writes an audit row with the reason.

## Wishlist writes belong to one account (2026-12-15, security review, three findings)

On a shared device a request that waited (a queued press, an Undo, a late answer) must never reach the next person's list.
Built as structure, not patches: (1) `wishlist-store.ts` holds **one `Account` object per signed-in uid** (list, version,
queued presses); a uid change (sign-out, another account, another tab via Firebase's `onAuthStateChanged`) discards it and
every request keeps the object it started from, so late answers land on the discarded one. (2) **One function sends every
write** and passes `expectUid`: `authed` checks it against the account named inside the ID token it is about to send
(`tokenUid`, also after a token refresh) and refuses with `STALE_SESSION` before any request; with no account or an unreadable
token nothing is sent (fails closed). (3) The wishlist page is keyed by the site session id, tags its loaded list and every
removal with the uid they belong to, draws nothing of a list whose uid is not the store's, and passes that uid to every
removal and Undo. (3b) A list read that saw a press applied or a write answered while it was on its way never overwrites the list (`stamp`; found by the browser run: the heart flipped back); presses still on their way are laid over any list read. (4) Removals are sent at once (no delayed delete that could outlive the account). Residual window: none on
the client between the token check and the send, since the checked token is the one sent; the API itself reads only the
session's user (no list id in any URL). `PUT /me/wishlist/{slug}?addedAt=` moves only the caller's own entry: dates from the account's
creation to now only, ignored when the product is already saved. Staff and partner accounts may use the wishlist (own list only);
`apps/api/test/storefront.test.ts` proves two such accounts never see each other's list. Tests: `wishlist-store.test.ts`
(queued press then reset or uid switch, A's press and Undo after B signs in, late answers, the guard that only one function
sends writes), `authed-expect-uid.test.ts`.

Since 2026-12-22 the site session must agree too (`lib/auth/session-owner.ts`): a Firebase user other than the one the site session names gets no list, no request and no heart press; after another account appears in the page load the whole page is hidden until it reloads (decision 2026-12-22).

## Admin console browser storage (security review 2026-12-15)

The admin shell writes three browser keys and nothing else: `md-admin-calm` (on or off, the "Details" switch), `md-admin-compact` (on or off, density) and `md-admin-filters:<page>` (the chip flags of one list, for example `["late"]`). The typed search of a list is never stored and never put in the URL (it can be a customer's name or an id): it stays in memory for the visit, and a `query` found in an old stored value is ignored. Sign-out removes every `md-admin-filters:*` key (`forgetAccountOnDevice`); the two switches are interface preferences and stay. No recent-items list, palette history, side-panel state or draft is stored: the palette query, the open side panel and form drafts live in memory. The address bar carries only section and part ids (`?tab=`, `?cat=`, `?sec=`, `?section=`, `?product=<slug>`). Tests: `apps/web/test/admin-ia-filter-storage.test.ts`, `sign-out-clean.test.ts`.

**2026-12-17 (workshop application):** `POST /v1/me/workshop-application` needs a signed-in account with a verified phone; rate rules `workshop_apply_user` (1 accepted a day, failures credited back) and `workshop_apply_ip` (30 an hour); strict Zod body (no phone, no unknown fields); `approve-workshop` needs `partners:approve` in the application's city (foreign city 404). Tests: `apps/api/test/workshop-application.test.ts`.

## The console does not exist for non-staff (2026-12-22, founder)

Every `/admin` address answers the site's ordinary 404 (status, title, body, data requests, both languages) unless the browser sends the staff hint cookie `md-staff=1`. **The hint is not an authorization boundary and must never be used as one**: it is a constant anyone can set, holds no identity, and is not `HttpOnly` because the browser code writes it. Permission checks stay in the API (`requirePermission`, staff 2FA claim).

| Situation                                   | What happens                                                                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guest, customer, shop, workshop, mechanic   | 404, the same page as an unknown address                                                                                                                |
| Hint set by hand                            | wordless frame, then the not-found page; the hint is removed                                                                                            |
| Staff signed in before the hint existed     | any page writes it (and again on every load: Safari keeps it 7 days); on `/admin` itself the page reloads once (never in a loop, also with cookies off) |
| Staff session ended                         | hint kept; "Staff sign-in needed" card                                                                                                                  |
| No answer from sign-in or `GET /v1/me`      | the console opens after 8 seconds at most, each panel with its own error; a late "ended" answer shows the card                                          |
| Sign-out, or sign-in as a non-staff account | hint removed                                                                                                                                            |
| Role revoked                                | the next `GET /v1/me` drops the local role and the hint                                                                                                 |
| Role granted                                | the next staff sign-in (password + phone code) writes the hint; the 404's "Sign in" line leads there                                                    |
| Alert link without the hint                 | 404 → its "Sign in" line (`/login?from=missing`, shown signed in or not) → the console page of the link                                                 |

New staff alert links are `/login?next=<encoded /admin path>`: signed-out staff sign in and continue, a live staff session is forwarded at once (`staffForward` in `lib/auth/landing.ts`, `/admin` paths of this site only), anyone else sees the ordinary sign-in page.

Code (`apps/web/src`): `lib/admin-hidden.ts` (rules), `proxy.ts`, `lib/admin-guard.ts`, `components/portal/admin-gate.tsx`, `lib/signed-in-hint.ts` (cookie), `components/site/not-found-view.tsx`. Never put console section names, links or messages into a public page or `robots.txt`. `deploy/Caddyfile` removes the `X-Middleware-Rewrite` response header. Since next-intl 4.17.3 (2026-12-23) other spellings (`/ad%09min`, `/%61dmin`) are unknown addresses to staff too; `proxy.ts` decides both the hiding and the sign-in page's nonce from the address about to be served. Tests: `test/admin-hidden.test.ts`, `test/admin-hidden-proxy.test.ts` (real next-intl), `test/staff-session.test.ts`, `e2e/admin-hidden.spec.ts` (blocking in CI).

## A confirmed SMS code instead of Cloudflare, and who asked for a code (2026-12-24, founder)

**The proof** (rules in spec 01 "A confirmed SMS code is the proof"). It replaces only the question "is this a robot?":

- **Guessing.** The waits per number and per account stand behind it and count every try, whichever token came. One code session vouches five times, then Cloudflare is asked again; a new code costs an SMS and starts no new count.
- **A stolen phone session** could already set a new password at Google. It gains nothing here: the password must still be right, only that session's own number may be typed, and staff accounts are refused.
- **Nothing leaks.** The proof only works for the number and account in the token, so its answer says nothing about anybody else.

**Reports, `POST /v1/auth/code-attempts`** (public): strict body, Indian mobiles only, codes only, no field a caller could use to set a state, a mark or an account. The answer is an empty 204 for every number. Limits per hour, all failing closed: 15 per address (429; an IPv6 line counts as one, by its /64, `networkKey`), 20 per number (key made with our secret, `contactKey`: a plain hash of a phone number is found by trying all of them) and 200 for everyone (forty sign-ups; the site sees a handful a day). Past the last two the answer is the same 204 and nothing is written: how much of them is left would tell that somebody else asked about this very number, or how many people sign up. Without a Cloudflare check on purpose: a report opens nothing, and a check would be one more at sign-up. A `confirmed` with the token of that code's session uses only the budget of its address: strangers cannot push it out. When the 200 are reached, other real reports are dropped too, and an ops alert goes out, again every six hours while it goes on (`code_reports_full`, `runbooks/monitoring.md`; the latch is `takeOnce`, because a limit of one on a sliding limiter never opens again while it is asked). **A stranger's words never reach staff:** only failure codes on our own list are stored (`knownFailCode`), everything else is `auth/other`, also when a row from before the list is read; and the screen shows our sentence for a code, never the code. What is left: somebody can put a stranger's number on the list, and staff then call a person who never asked. The mark "Wrong number" is there for that; "confirmed" cannot be faked.

**Staff.** New permission `signups:follow_up` (super admin, operations manager, support agent; granted by migration 0182, no `db:seed` needed), from an all-cities grant because a number has no city. City manager, finance, catalogue, marketing, community, partners and customers: 403.

| Number of                                                            | `signups:follow_up` | with `customers:read_pii` too (super admin) |
| -------------------------------------------------------------------- | ------------------- | ------------------------------------------- |
| someone whose sign-up did not finish (no account, or one only begun) | in full, to call    | in full                                     |
| a customer, partner or staff member with a finished account          | last 4 digits       | in full                                     |
| every password reset and staff code                                  | last 4 digits       | in full                                     |

"Only begun": the profile row that "Create account" makes before the password is set, with no email, no role, and no sign-in yet. The missing email alone does not count: it is saved a moment after the first sign-in, or not at all. Proof of a sign-in is a session (also an ended one) or an attempt whose number was cleared. Attempts go after 30 days, so an account of 29 days or more without any proof is masked too: **not certain means masked**. These people are the reason for the list. Full numbers that were read leave an audit row; no number is ever in `audit_log`, a log line, a limit key, an event or an error report.

Tests: `apps/api/test/code-attempts.test.ts` (every staff role, partners' and staff's numbers, a signed-in person who reports another number), `admin-access-matrix.test.ts`, `auth-phone-proof.test.ts`.

## Who sees WhatsApp numbers (2026-12-25, founder)

Ruling: "owners see full numbers" (role super_admin); other staff who may open Analytics see totals and charts, and masked numbers. Admin → Analytics → WhatsApp (spec 08).

| Viewer                                                        | Counts and charts | People: number | People: name                        |
| ------------------------------------------------------------- | ----------------- | -------------- | ----------------------------------- |
| super_admin (`customers:read_pii` for every city)             | yes               | in full        | yes, when the number has an account |
| ops_manager, finance, catalogue_manager, marketing            | yes               | `••••••4321`   | never                               |
| city_manager, and any grant for one city                      | 403               | 403            | 403                                 |
| support_agent, community_manager, partners, customers, guests | 403 (401)         | 403 (401)      | 403 (401)                           |

- **No new permission, no migration.** `customers:read_pii` is the gate for contact details everywhere in the admin, and super_admin alone holds it. Giving it to another role would open these numbers too: `packages/shared/test/whatsapp-report.test.ts` names the ruling and fails.
- The database decides, not the list in code: `select r.key from role_permissions p join roles r on r.id = p.role_id where p.permission_key = 'customers:read_pii'` must answer `super_admin` alone. Check it before the release and after any change of roles by hand.
- One mask for the whole admin: `maskPhone` (`contact-mask.ts`), the last four digits. A second pattern beside it would give more away: two digits at each end here and the last four elsewhere are six of ten.
- Masked in the repository before the answer exists; the counts are a separate answer without numbers, so a cached one cannot carry them from an owner to somebody else. The row's id and the cursor hold no number.
- Every page of full numbers leaves an audit row `whatsapp.numbers_viewed`: who, filter, days, how many.

Tests: `apps/api/test/admin-whatsapp.test.ts` ("role leak"), `packages/db/test/whatsapp-report.test.ts` ("who sees which number"), `admin-access-matrix.test.ts`.

## WhatsApp campaigns (2026-12-25, founder; spec 10)

- **Who:** owners. The API asks for `customers:read_pii` and `notifications:manage`, both for every city (`ADMIN_PANEL_ACCESS.notifications.campaigns`); every other role gets 403, also marketing staff, who may edit message texts. No new permission. The import runs on a computer with the database address and the data keys; it takes the campaign's name (`[a-z0-9-]`), the file, the column and `--staff-phone` of an owner, who then stands in the audit log and on every row (`created_by`). It refuses a file that lies inside any Git folder, links followed; `/*.csv` and `/*.xlsx` in the root are ignored by Git as well. The command the page shows holds no typed text.
- **Why we may write (DPDP):** every campaign keeps a code for its basis (`marketing_consent`, `number_given_to_us`, `written_opt_in`) and a sentence how the numbers were collected. An imported list can never carry `marketing_consent`, which means our own consent record. `number_given_to_us` covers an invitation to join, once per number and message; the policy pages say so (decision 2026-12-25). A catalogue entry for an imported list can be for nothing else, so a sales message cannot reach one. The message itself says how to stop.
- **What is personal:** only the phone number, in `wa_campaign_recipients.phone` and, once a message is queued, in `notification_outbox.to`. Names and every other column of the file are not read into the database. RLS is on without policies, no grants to `anon` and `authenticated`.
- **What an owner sees:** counts. No number is in an API answer, an event, an audit row, a log line, an error or a notice; tests search the raw answers for it. The one place where a number of a campaign can be seen is Analytics → WhatsApp → people, by the rules above, until the list is deleted.
- **How long:** 30 days after the end (setting, 1 to 365), then the rows are deleted and the outbox numbers blanked, customers' included. An open campaign that nobody touches for 30 days ends by itself. For a year `wa_campaign_reached` keeps an HMAC of the number (data index key, own purpose), so that nobody gets the same message twice; who has the database without the key cannot find or test a number.
- **STOP is kept by number, not by account** (`whatsapp_optouts`, HMAC). Without the index key nothing marketing is queued. The webhook reads each entry alone, so an entry that cannot be read never costs another person their stop; what could not be read is logged as a count.
- **Limits:** a test ten times an hour per owner; one batch an hour for the whole number; at most 250 people in it.
- **The picture** comes from our own site only: the address is made from a file name in the code, and the check before Start asks `https://mechdost.com` and no other host, follows no redirect and reads no body.
