# Sessions: stale "Signed in as", sign out of all devices, device list — research (2026-11-28)

Founder, 22:32–22:45 IST (remote): the admin page said "Signed in as QA Admin" but every panel said "Sign in again to
continue". Asked for "sign out of all devices" and "a device list aswell maybe", then "first research about all
that". Nothing is built yet; this note is the research and the options.

## 1. What happened (root cause, verified)

- The site keeps two records of a sign-in: its own saved session (`demo/session` → `useSession`, what the header
  and "Signed in as" read) and the Firebase session in the browser (what every API call needs for its token).
- Earlier the same day the lead changed the passwords of test accounts 02, 04, 05, 06, 07 and 09 for live checks.
  A Firebase password change moves `tokensValidAfterTime`, which ends every other session of that account
  (`apps/api/src/auth/email-actions.ts:20`).
- The browser's Firebase session for 9000000005 ended; the site's own session did not. `currentIdToken()` returned
  null, so `admin-api.ts:46` answered `AUTH_REQUIRED` without calling the server (the API log has no admin requests
  from that browser at 17:00–17:03 UTC). "Try again" repeats the same dead call.
- Nothing listens for "Firebase says signed out" to clear the site's own session (`watchUid` is used only by the
  live listener). **Bug:** any real user whose session ends elsewhere (password change on another phone, staff role
  removed, account disabled) sees the same broken page.

## 2. What exists today

| Piece                        | State                                                                                                                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign out (this device)       | `signOutEverywhere()` in `apps/web/src/lib/auth/sign-out.ts` — despite the name, this device only.                                                                                     |
| End all sessions (server)    | `PasswordAuthority.revokeSessions(uid)` → Firebase `revokeRefreshTokens`; used only when a staff role is removed.                                                                      |
| Revocation enforced          | Yes: `middleware/auth.ts` checks revocation whenever a session is loaded into the 60 s cache, so a revoke takes effect on every route within about a minute.                           |
| Change password              | Account → Profile → Security (decision, `docs/decisions.md:1648`); Firebase ends the other sessions.                                                                                   |
| "Sign out everywhere" button | Explicitly not done (`docs/decisions.md:1649`).                                                                                                                                        |
| Device list                  | None. No table records sign-ins per device.                                                                                                                                            |
| Sign-in paths                | Sign-up: phone code (Firebase phone auth). Every later sign-in: phone/email + password through `POST /v1/auth/password`, which mints a **custom token**; staff add a phone code first. |

## 3. Research

**Firebase.** Revocation is per user, never per device: `revokeRefreshTokens` signs the person out everywhere,
and the docs suggest it for a lost or stolen phone. An ID token already issued stays valid up to an hour unless
the server checks revocation (`verifyIdToken(token, true)`), which MechDost already does on session load. Firebase
has no session list and no per-session logout; a community proposal lists both as gaps. Custom-token claims do
carry into every refreshed ID token, so a session id can be put there.
Sources: [Manage user sessions](https://firebase.google.com/docs/auth/admin/manage-sessions),
[Manage session cookies](https://firebase.google.com/docs/auth/admin/manage-cookies),
[community proposal](https://gist.github.com/12fahed/42e802890b5b887b93c66d94ceadeb2d).

**Security guidance.** OWASP: session meaning lives on the server, ids from a CSPRNG of at least 128 bits, and a
user-facing session list is compatible with current guidance (older advice to block parallel sessions is gone).
Sources: [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html),
[ASVS v4.0.3 V3](https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/en/0x12-V3-Session-management.md),
[MDN session management](https://developer.mozilla.org/en-US/docs/Web/Security/Authentication/Session_management).

**How others show it.** Netflix "Manage access and devices": recent devices, sign out one, "Sign out of all
devices" at the bottom. Roblox "Where you're logged in": device, approximate region, last active, "log out of all
other sessions". Atlassian: recent devices with per-device "Log out" and "Log out of all devices" (keeps the
current one). Claude and Taskade: the current device is marked "Current"/"This device" and has no revoke button.
Common pattern: per-device action + bulk "sign out of all other devices" + "This device" label + last active.
Sources: [Netflix](https://help.netflix.com/en/node/129831), [Roblox](https://en.help.roblox.com/hc/ar/articles/14482664311060-Session-Management),
[Atlassian](https://confluence.atlassian.com/display/Cloud/Recently+used+devices),
[Taskade](https://www.taskade.com/learn/account/sessions.md), [Claude](https://support.claude.com/en/articles/13124001),
[SaaSFrame pattern](https://www.saasframe.io/patterns/session-management).

## 4. Options

**A. Fix the stale session (bug, no choice needed).** Listen to Firebase in real mode: when it reports no user
while the site session says signed in, clear the site session and show the normal sign-in card ("You were signed
out on this device. Sign in again."). Also: an API 401 `ID_TOKEN_REVOKED` does the same instead of "Try again".

**B. "Sign out of all devices" (small).** `POST /v1/me/sessions/revoke-all` (signed in, rate limited, audit row
`auth.sessions_revoked`, analytics event) → `revokeRefreshTokens(uid)` + drop the cached session; then this device
signs out too (Firebase cannot keep one device). Button in Account → Profile → Security with a confirm step. Other
devices are out within about a minute (the 60 s session cache), and their pages show the card from A.

**C. Device list (bigger: new table + auth change).**

- `user_sessions` table: id (random, 128 bit), user, created, last active (updated at most hourly), device label
  from the browser ("Chrome on Android"), coarse city or nothing, revoked at. No IP address stored (DPDP: data
  minimisation; a hashed IP gives nothing the user can read).
- `POST /v1/auth/password` creates the row and puts `sid` in the custom token claims; the auth middleware refuses
  a token whose `sid` is revoked (checked with the session load, same 60 s cache).
- Account → Profile → Security: "Where you're signed in": this device marked, last active, "Sign out" per device,
  "Sign out of all other devices".
- Limits: the sign-up phone-code session has no `sid` (shown as "Earlier sign-in", ended only by "all devices");
  per-device sign-out takes up to a minute to reach the other device.
- Cost: migration + RLS, auth middleware change (every request path), API, UI, en + hi, events, tests incl.
  role-leak and revoke-race. About a day with review.

**Recommendation.** A and B now (A is a bug, B is small and uses what exists). C after the founder confirms scope:
it touches the auth middleware on every request, so it gets its own design and review.

## 5. Questions for the founder (also in docs/questions-for-user.md, Q-SES-1..3)

1. Build A + B now, C next? (default: yes)
2. "Sign out of all devices" includes this device (Netflix) or keeps it (Atlassian, needs C)? (default: includes it
   until C exists, then "all other devices")
3. Device list shows an approximate city? (default: no city, device and last active only — less personal data)

## 6. Rough location (founder 22:55: "yes we should show a rough location")

- **Where from:** mechdost.com is not behind Cloudflare (`Via: 1.1 Caddy` only), so no free location header. Use a
  local IP-to-city file on the API: **DB-IP City Lite** (MMDB, monthly, CC BY 4.0, attribution "IP data by DB-IP"
  with a link on the device list) rather than MaxMind GeoLite2 (EULA + licence key). Lookup happens in memory at
  sign-in; **the IP itself is never stored**, only the place name. New dependency (an MMDB reader) goes through the
  release-age and advisory checks first.
- **Accuracy:** Indian mobile networks (Jio, Airtel, Vi) put many users behind shared carrier gateways (CGNAT), so the
  city is often wrong, sometimes by hundreds of km; mobile errors are 10x worse than broadband. Guidance from the
  measurement community: state level for mobile, city level only for fixed lines.
  Sources: [ipregistry CGNAT study](https://ipregistry.co/blog/mobile-ip-geolocation-cgnat),
  [Internet Society](https://pulse.internetsociety.org/en/blog/why-ip-geolocation-cant-be-trusted-for-mobile-networks-and-the-global-south/),
  [APNIC 62](https://blog.apnic.net/2026/09/24/ip-geolocation-at-apnic-62-challenges-geofeeds-and-data-quality-perspectives/),
  [DB-IP Lite](https://db-ip.com/db/lite.php), [ip-location-db](https://github.com/sapics/ip-location-db).
- **Proposal:** show "Near Raipur, Chhattisgarh" style text, labelled approximate; fall back to the state
  ("Chhattisgarh") when the lookup has no city, and to nothing when it has no match. Privacy notice gains one line
  (device type, approximate place and last active are kept for your security; no IP address).

Founder 23:00: "its fine even if its not the very correct city" → show the city when the lookup has one (labelled
approximate, e.g. "Near Raipur, Chhattisgarh"), state when it has none.

## 7. Password change without ending other devices (founder 2026-11-29 02:00 IST)

Founder: "a password change shouldn't end a sign in unless they opt: sign out of other devices during the password change".
Forgot password (reset by phone code or email) keeps signing everything out (often used after a takeover).

### 7.1 Step 1: does a server-side password change revoke sessions?

Question: does `auth.updateUser(uid, { password })` (Admin SDK) move `tokensValidAfterTime` and end refresh tokens, or only the
client `updatePassword`?

- **Docs.** Firebase says refresh tokens are revoked when a user's password changes, an account is disabled or deleted, or
  `revokeRefreshTokens` is called; the account record's `validSince` / `tokensValidAfterTime` is the boundary and
  `verifyIdToken(token, true)` / `getUser` expose it. The Admin `updateUser` call is `accounts:update` on the Identity Toolkit
  backend, the same operation as the client change. Sources:
  [Manage user sessions](https://firebase.google.com/docs/auth/admin/manage-sessions) (revoke on password change),
  [UserRecord.tokensValidAfterTime](https://firebase.google.com/docs/reference/admin/node/firebase-admin.auth.userrecord),
  [Manage users: updateUser](https://firebase.google.com/docs/auth/admin/manage-users#update_a_user).
- **Emulator (verified 2026-11-29, firebase-tools 15.35.0, Auth Emulator, `apps/api` scratch scripts, not committed):**
  - create user, sign in (ID + refresh token): `tokensValidAfterTime` 20:29:09; refresh works (200).
  - `auth.updateUser(uid, { password })` 3 s later: `tokensValidAfterTime` moved to 20:29:12 (**yes, Admin update moves it**);
    `verifyIdToken(oldIdToken, true)` throws `auth/id-token-revoked`; the same through the client-style `accounts:update` (20:29:14).
  - The emulator's `securetoken` refresh endpoint still answered 200 for the old refresh token after the change. That is an
    emulator gap (production answers `TOKEN_EXPIRED` for a refresh token issued before the boundary, per the docs above); in either
    case the refreshed ID token carries the old `auth_time`, so `checkRevoked` still refuses it. **Emulator behaviour may differ
    from production**; the design does not depend on the refresh answer.
  - The real `PasswordAuthority` (new methods) against the emulator: `changePassword` returns the new `tokensValidAfterTime` and the
    read back is equal; the new password works, the old does not; `revokeSessions` and a disabled account behave as in the tests.
- **Result: branch B.** A server-side change revokes every session of the account exactly like the client one, so keeping other
  devices signed in needs a **device-session resume** (the lead's design B), not "skip the revoke".

### 7.2 Design (chosen)

- **Change password moves to the API**: `POST /v1/me/password { currentPassword, newPassword, signOutOthers=false }`, signed in,
  revocation checked. Current password re-proved with `PasswordAuthority.check` (wrong guesses counted per account before the
  check, 5 per 15 minutes, fail closed; separate from the sign-in lockout so a stolen session cannot guess the password and
  nobody is locked out of signing in); new password checked by the shared policy (`packages/shared/src/password-policy.ts`, moved
  out of the demo file; blocklist, personal data, 8 to 64 graphemes); 5 changes per hour per account (counted only for requests
  that reach the change); `updateUser`; one transaction: audit `auth.password_changed` + event `account_password_changed`
  `{signOutOthers}`, then rows. This device's row **rotates its key** and the answer carries a custom token with the new key
  (`mds`), so this browser is signed in again at once; the staff second step is never carried (staff enter a phone code again).
- **Resume stamp.** Every live row of the account is stamped `survives_change_at` = Firebase's `tokensValidAfterTime` of that
  change (unchecked box). Checked box: every other live row is revoked (`password_changed`) and only this device is stamped.
- **`POST /v1/auth/resume { key }`** (public, the old session is dead; migration 0119): the browser keeps its device key
  (`localStorage`, treated like a refresh token; dropped on sign-out and on refusal) and, when Firebase reports the session ended
  (`currentIdToken` finds no user, or a 401 `TOKEN_REVOKED` / `SESSION_ENDED`), trades it for a new session. Allowed only when the
  row is live, stamped, **the stamp equals Firebase's current `tokensValidAfterTime`** (so a reset, "sign out of all devices",
  another change, a role removal can never be undone by a resume: the row is then ended), the account is active, unblocked and
  not disabled in Firebase, and the device was active within 30 days. One conditional UPDATE rotates the key and spends the stamp
  (two racing requests: one winner, the other 409 `RESUME_RETRY`). An old key shown again after a 60 s grace is a theft signal:
  the row is revoked (`resume_replay`) and audited. The new token never carries `staff_2fa`. Every refusal is the same 401
  `RESUME_REFUSED`. Per-IP (60/h) and per-key (10/15 min) limits fail closed. No Turnstile (256-bit key, no form).
- **Forgot password** (phone code or email link) is a Firebase-side change that does not go through the endpoint: it stamps
  nothing. The existing "password changed" notice path (page call and sign-in catch-up) now also ends the device rows made
  before that change and not stamped with it (`revokeSessionsPredatingChange`), and a resume of an unstamped or mismatched row is
  refused (a mismatched one is ended), so every device stays signed out. Documented in spec 01 and decisions.
- **Notice email** keeps working unchanged: `tokensValidAfterTime` still moves (verified), the browser still calls
  `/auth/password-changed` after a change.

### 7.3 Known limits (documented, not hidden)

- Devices without a row (phone-code sessions, sign-ins from before the device list) cannot resume; a password change ends them
  regardless of the checkbox. The checkbox text says "other phones and computers"; legacy sessions fade out as people sign in again.
- A device resumes on its next use (token refresh or a revoked answer), so the unchecked box means "no sign-in prompt", not "no
  failed request": the one request that discovers the ended session is not retried automatically.
- A crash between Firebase accepting the change and the database write leaves the other devices unstamped (they sign in again) and
  this device signed in without a key; logged, never shown as an error.
- Stolen-key window: the key is as sensitive as a refresh token; mitigations are rotation, replay detection, the 30-day idle limit,
  the stamp equality, and the device list.

### 7.4 Security review fixes (2026-11-29, migration 0121)

The lead's review of the first build found two issues; both are fixed.

1. **HIGH, session resurrection.** The first build stamped every live row with the new boundary. A row can be live in our table
   while Firebase already ended it (a forgot-password reset whose notice hook never ran, a role removal whose row revoke failed,
   any Firebase-side revoke we missed), and a later "keep my devices" change would have let that old device (an attacker's)
   resume. Fix: `POST /v1/me/password` reads Firebase's `tokensValidAfterTime` **before** the change (`validAfterOf`, fail
   closed when unknown) and `recordPasswordChange` stamps only rows that were still valid Firebase sessions then: `created_at`
   or `rotated_at` at or after that boundary, or stamped with that very boundary (kept through the previous change). Every other
   live row is ended `password_changed`. The caller's own row is always stamped (its token was just verified with revocation
   checked). Firebase keeps whole seconds, so the boundary is compared as given; a row made in the same second as the boundary
   but before it counts as valid (a window under one second). Also: role removal now ends the device rows **inside the role
   removal's transaction** (`revokeStaffRole`), so a failure undoes the removal and the request errors; the old best-effort catch
   is gone (the Firebase revoke stays best effort, logged).
2. **MEDIUM, the resume credential travelled in ID tokens.** The claim `mds` was the raw key, so every ID token (sent on every
   API call) carried a credential that could mint a session. Split: the claim is a **public session id** (`user_sessions.public_id`,
   128-bit random, not a credential); the **resume secret** (256-bit) is returned only in response bodies (`resumeKey` of
   `/auth/password`, `/me/password`, `/auth/resume`), stored in the browser only, stored on the server only as a hash
   (`key_hash`), rotated on every resume or change, and never put in a claim or a log. The middleware finds the row by public id
   (user match and live still checked). **Legacy rows** (made before migration 0121, `public_id` null) keep working through the
   fallback `public_id IS NULL AND key_hash = hash(claim)` until those sign-ins end (the safe option: forcing them out would sign
   everyone out); because their key has travelled in tokens they **can never resume** (`kind: 'legacy'`, any stamp cleared by the
   migration); the next password change on such a device upgrades its row (public id + secret) and signs it in again. A new row's
   resume secret presented as a claim finds nothing (tested).
