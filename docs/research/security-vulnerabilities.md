# Security research — recent vulnerabilities (2025 → Oct 2026) and day-one mitigations for MechDost

Researched 2026-10-31 against primary sources (nextjs.org, react.dev, nodejs.org, postgresql.org, GitHub advisories, Supabase/pnpm/Razorpay docs); secondary sources flagged. **Read before adding a dependency, auth code, payment code or CI config** (CLAUDE.md hard rule 4). Re-verify the October 2026 Next.js out-of-band advisory and Node Brotli status against GHSA/nodejs.org before quoting versions externally.

## 1. Next.js / React Server Components

| CVE / GHSA                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Date         | Severity                          | Affected                                                  | Fix / mitigation                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | --------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| CVE-2025-29927 middleware auth bypass via forged `x-middleware-subrequest` (https://github.com/advisories/GHSA-f82v-jwr5-mffw)                                                                                                                                                                                                                                                                                                                                                                    | 2025-03-21   | Critical 9.1                      | 12.x–15.2.2 self-hosted                                   | ≥15.2.3 / 14.2.25; strip the header at the edge/LB; middleware is never the only authz layer.       |
| CVE-2025-49826 (204 cache-poisoning DoS), CVE-2025-49005 (missing `Vary` → RSC cache poisoning), CVE-2025-48068 (dev-server source exposure)                                                                                                                                                                                                                                                                                                                                                      | May–Jul 2025 | High/Med/Low                      | 15.x < 15.1.8 / 15.3.3                                    | Upgrade; self-hosted CDN must `Vary: RSC`.                                                          |
| CVE-2025-55173 (image optimizer content injection), CVE-2025-57752 (image cache-key confusion), CVE-2025-57822 (`NextResponse.next()` header → SSRF)                                                                                                                                                                                                                                                                                                                                              | 2025-08-29   | Med–High                          | <14.2.31/32, <15.4.5/7                                    | Upgrade; never forward raw request headers; no auth-gated images via `/_next/image`.                |
| CVE-2025-59471 image optimizer memory DoS (GHSA-9g9p-9gw9-jx7f)                                                                                                                                                                                                                                                                                                                                                                                                                                   | late 2025    | Medium                            | <15.5.10, <16.1.5                                         | Upgrade; cap `remotePatterns`; prefer CDN image optimiser.                                          |
| **CVE-2025-55182 "React2Shell"** RSC Flight deserialization → unauthenticated RCE (https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components); Next tracked as CVE-2025-66478                                                                                                                                                                                                                                                                                  | 2025-12-03   | **Critical 10.0**, mass-exploited | react-server-dom-* 19.0–19.2.0; Next 15.x/16.x App Router | React 19.0.1/19.1.2/19.2.1; Next 15.0.5…15.5.7, 16.0.7; `npx fix-react2shell-next`. No workaround.  |
| CVE-2025-55184 / CVE-2025-67779 (RSC infinite-loop DoS), CVE-2025-55183 (Server Function source exposure) (https://nextjs.org/blog/security-update-2025-12-11)                                                                                                                                                                                                                                                                                                                                    | 2025-12-11   | High/Med                          | App Router ≥13.3                                          | Next 14.2.35, 15.5.9, 16.0.10; never hard-code secrets in server code.                              |
| CVE-2026-23864 RSC DoS                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 2026-01-26   | High 7.5                          | React 19.x                                                | Upgrade React.                                                                                      |
| CVE-2026-44580 `beforeInteractive` script XSS                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 2026         | High                              | 13.0–<15.5.16, <16.2.5                                    | Upgrade.                                                                                            |
| July 2026 release (https://nextjs.org/blog/july-2026-security-release): CVE-2026-64641 Server Action CPU DoS; CVE-2026-64642 middleware/proxy bypass (Turbopack + single locale); CVE-2026-64645 SSRF/open-redirect via `rewrites()`/`redirects()` from request hostname; CVE-2026-64649 Server Action SSRF via Host; CVE-2026-64646 unbounded Server Action payload; CVE-2026-64643 Server Function ID disclosure; CVE-2026-64644 SVG image DoS; CVE-2026-64647/64648 fetch body cache confusion | 2026-07-20   | 4 High, 5 Medium                  | 15.x, 16.0–16.2.10                                        | 15.5.21 / 16.2.11; validate Host; never build rewrite destinations from request input.              |
| Sept 2026 release (https://nextjs.org/blog/september-2026-security-release): CVE-2026-94483 image-optimizer SSRF via allow-listed host; CVE-2026-94543/94484 SSG/ISR cache poisoning (self-hosted root catch-all); CVE-2026-94485 metadata image `dynamicParams` bypass; GHSA-h694-7cp9-m8p3 / CVE-2026-94544 `use cache` leaks incl. Draft Mode; CVE-2026-94486 `next dev` MCP endpoint leak                                                                                                     | 2026-09-30   | High + Mediums                    | 15.x, 16.x                                                | 15.5.27 / 16.3.8; never allow-list hosts whose content users control; `next dev` on localhost only. |
| Oct 2026 out-of-band: GHSA-673q-mjm6-r5xr RCE (CVSSv4 9.5) + CVE-2026-96889 librsvg UAF via nested SVG in image pipeline (secondary: CSA Singapore AL-2026-148)                                                                                                                                                                                                                                                                                                                                   | Oct 2026     | Critical                          | 16.x < 16.4.1, 15.x < 15.5.28                             | 16.4.1 / 15.5.28; `sharp` ≥0.35.4.                                                                  |
| React Router 7 (if ever used): CVE-2025-31137, CVE-2025-43864, CVE-2025-43865                                                                                                                                                                                                                                                                                                                                                                                                                     | Mar–Apr 2025 | High                              | 7.0–7.5.1                                                 | ≥7.5.2.                                                                                             |
| Server Actions: every `'use server'` export is a public POST; do authn + authz + Zod inside each; built-in CSRF is Origin-vs-Host only → set `serverActions.allowedOrigins` to the real hosts, never `'null'` (https://nextjs.org/docs/app/guides/data-security).                                                                                                                                                                                                                                 |

## 2. Node.js 22

| CVE                                                                                                                                                                                                                                                                                  | Date       | Fix                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ---------------------------------------------------------------------------------- |
| CVE-2025-27210 Windows device-name path traversal                                                                                                                                                                                                                                    | Jul 2025   | 22.17.1                                                                            |
| CVE-2025-55130 symlink bypass `--allow-fs-*`; CVE-2025-55131 `Buffer.alloc` non-zeroed; CVE-2025-59465 HTTP/2 HEADERS crash; CVE-2025-59466 stack overflow (https://nodejs.org/en/blog/vulnerability/december-2025-security-releases)                                                | 2026-01-13 | 22.22.0                                                                            |
| CVE-2026-56846/56848 HTTP/2 memory & UAF; CVE-2026-58043 Permission Model prefix over-grant; CVE-2026-58040 TLS session-reuse hostname skip; CVE-2026-58044 HTTP client request smuggling (https://nodejs.org/en/blog/vulnerability/july-2026-security-releases)                     | 2026-07-29 | 22.23.2                                                                            |
| **CVE-2026-111497 Brotli decoder OOB write → RCE ("Node2Shell")**, CVE-2026-106069 IPv4 octal TLS hostname bypass, CVE-2026-105482 DNS NUL truncation, CVE-2026-106074 `randomUUID` snapshot entropy reuse (https://nodejs.org/en/blog/vulnerability/october-2026-security-releases) | 2026-10-21 | **22.23.4**; don't accept `Content-Encoding: br` request bodies from the internet. |
| Node 24 line (runtime since 2026-11-13): security releases 24.22.1 (2026-10-20, the October fixes) and 24.22.3 (2026-11-10) (https://nodejs.org/dist/index.json)                                                                                                                     | 2026-11-10 | **24.22.3** in `.nvmrc`; `engines` ≥ 24.22.1                                       |
| Pattern: pin `engines.node`, distroless image digests rebuilt weekly, `server.maxHeadersCount`, behind Cloud Run LB, don't rely on `--permission` as a sandbox.                                                                                                                      |

## 3. Hono

| GHSA / CVE                                                                                                                                                                   | Date           | Fixed in                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------ |
| CVE-2024-48913 CSRF middleware bypass when Content-Type absent                                                                                                               | 2024-10        | 4.6.5                                |
| CVE-2025-59139 `bodyLimit` bypass via conflicting headers; GHSA-9vqf-7f2p-gf9v chunked-body bypass                                                                           | 2025-09 / 2026 | 4.9.7 / 4.12.16                      |
| CVE-2025-62610 JWT `aud` not checked by default                                                                                                                              | 2025-10-21     | 4.10.2 (pass `aud`)                  |
| CVE-2026-22818 JWK alg-confusion (High 8.2)                                                                                                                                  | 2026-01-13     | 4.11.4                               |
| GHSA-gq3j-xvxp-8hrf non-constant-time basic/bearer auth                                                                                                                      | 2026           | 4.11.10                              |
| GHSA-9r54-q6cx-xmh5 ErrorBoundary XSS; GHSA-5pq2-9x2x-5p6w `setCookie` attribute injection                                                                                   | 2026           | 4.11.7 / 4.12.4                      |
| serveStatic path confusion: CVE-2026-29045, CVE-2026-39407, CVE-2026-54286, GHSA-5r4p-p66f-jhc7                                                                              | Mar–Sep 2026   | 4.12.4 / 4.12.12 / 4.12.25 / 4.13.11 |
| GHSA-xrhx-7g5j-rcj5 ipRestriction IPv6 bypass; GHSA-f23p-vx2j-j53r `memo()` cross-user SSR leak; GHSA-8j4g-w8fx-2239 CORS ReDoS; GHSA-g6gw-c38x-mqfc `parseBody` nesting DoS | 2026           | 4.12.21 / 4.12.34 / 4.13.x           |
| Takeaway: stay on latest 4.13.x; verify Firebase tokens with `firebase-admin` (not `hono/jwt`); no `serveStatic`/`hono/jsx` on the API; body limits at the LB too.           |

## 4. Supabase / Postgres / Drizzle

- Mass RLS-off leaks via anon key (CVE-2025-48757 Lovable apps; thousands of misconfigured instances, https://deepstrike.io/blog/hacking-thousands-of-misconfigured-supabase-instances-at-scale): RLS on every exposed table, per-operation policies `to authenticated` with `with check`, `(select auth.uid())`, `security_invoker` views, pinned `search_path` on SECURITY DEFINER, pgTAP allow/deny tests; Supabase stopped auto-exposing `public` for new projects (2026-05-30).
- Supabase MCP prompt-injection exfiltration (Jul 2025, https://generalanalysis.com/blog/supabase-mcp-blog): agents never get `service_role`/secret key; `--read-only --project-ref`; dev branch DB only.
- New API keys `sb_publishable_…` / `sb_secret_…` (https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys): adopt from day one; secret key server-only.
- Realtime: CVE-2026-54238 expired JWT accepted when `exp` is a string (<2.103.1); CVE-2026-62247 `presence.read` RLS not honoured (<2.111.2) → enable Realtime authorization (private channels) explicitly.
- Postgres core (https://www.postgresql.org/support/security/): CVE-2025-1094 quoting bypass; CVE-2025-8714/8715 pg_dump → restore code exec; CVE-2025-12818 libpq; 2026: CVE-2026-19385 pg_dump heap overflow, CVE-2026-18408 `\unrestrict`, CVE-2026-15741 SQLi via `EXTRACT` deparse, CVE-2026-14666 row-security cache ignores role changes, CVE-2026-6464 psql COPY → stay on latest minor; treat dumps as code; managed upgrades.
- **Drizzle ORM GHSA-gpj5-g38j-94v9 / CVE-2026-39356** identifier-escape SQLi via `sql.identifier()`/`.as()` → ≥0.45.4; never pass user input to identifiers/aliases.
- PostgREST/Storage: config risks only (public buckets, missing storage RLS, `http`/`pg_net` exposed) → private buckets + signed URLs ≤10 min; revoke `http`, `pg_net`, `vault` from `anon`/`authenticated`.

## 5. Firebase Authentication

- **SMS pumping / toll fraud**: SMS region policy allowlist **IN only** (https://docs.cloud.google.com/identity-platform/docs/admin/sms-regions); monitor success rate (<50% ⇒ pumping); reCAPTCHA Enterprise SMS defense (audit → enforce); App Check; disable test numbers in prod; own Upstash limits per phone/IP/day + billing alert.
- Custom claims: only server sets; ≤1000 B; force `getIdToken(true)` after role change (stale up to 1 h); never read role from client body; known bug: claims vanish after `updateEmail/updateProfile` (firebase-js-sdk #9260).
- ID tokens: `verifyIdToken(token, checkRevoked=true)`; reject custom tokens; check `aud`; never trust `uid` from client; map to Supabase via server-minted JWT / third-party auth with roles in `app_metadata`.
- Admin credentials: Workload Identity (Cloud Run SA, Vercel OIDC) instead of service-account JSON; Secret Manager if unavoidable; GitHub secret scanning + push protection.

## 6. Payments / business logic (Razorpay, OWASP API Top 10 2023)

HMAC over **raw bytes** with `timingSafeEqual`; webhook secret ≠ key secret; keep old secret during rotation; dedupe on `x-razorpay-event-id`; monotonic state; ack fast, process via pg-boss; server-side order creation from DB amount; compare `amount/currency/order_id` on capture; verify checkout signature; fetch payment before fulfilling; OTP: server-side only, 5 attempts, lockout, uniform responses/timing, bound to session + device; BOLA/IDOR, mass assignment (`.strict()` DTOs), race conditions (`FOR UPDATE`/unique constraints), idempotency keys on mutating endpoints.

## 7. Supply chain

| Incident                                                                                                                                                                                        | Date           | Lesson                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------- |
| tj-actions/changed-files + reviewdog (CVE-2025-30066/30154)                                                                                                                                     | 2025-03        | Pin actions to full SHA; minimal `permissions:`; no `pull_request_target`.                    |
| nx "s1ngularity" (postinstall weaponised AI CLIs with bypass flags; 2,349 creds)                                                                                                                | 2025-08-26     | Block install scripts; no long-lived tokens on dev boxes; agents never run with bypass flags. |
| chalk/debug + 16 pkgs (phished maintainer; ~2.5 h live)                                                                                                                                         | 2025-09-08     | `minimumReleaseAge` would have skipped it.                                                    |
| Shai-Hulud worm (500+ pkgs) and 2.0 (796 pkgs, preinstall, home-dir wipe)                                                                                                                       | Sep & Nov 2025 | 2FA + trusted publishing; audit GitHub Apps/webhooks.                                         |
| Mini Shai-Hulud / ChainDrop (SAP, TanStack, Mistral, AntV, Red Hat, keyv; CI cache poisoning → OIDC publish; valid SLSA provenance; persists via `.claude/settings.json`, `.vscode/tasks.json`) | Apr–Aug 2026   | Provenance ≠ trust; release-age delay; runner hardening; review `.claude/` changes as code.   |
| Typosquats of tailwindcss/vite/next/eslint (338+ pkgs)                                                                                                                                          | 2025–26        | Exact names; Socket/Snyk PR checks.                                                           |
| Vercel April 2026 incident (Context.ai OAuth compromise → some env vars)                                                                                                                        | 2026-04        | Mark env vars Sensitive; review OAuth apps; rotate on notice.                                 |

## 8. AI-agent specific

CVE-2025-59536 / CVE-2025-59356 (Claude Code RCE via repo-planted hooks/MCP config before trust dialog), CVE-2025-54794/54795, "TrustFall" auto-execution of project MCP servers. Mitigations: keep Claude Code current; review `.claude/settings.json`, hooks, `.mcp.json` changes like code; no secrets in `CLAUDE.md`/committed `.env`; `.env*` git-ignored and in Claude's deny list; MCP servers read-only/least privilege; Playwright MCP ≥0.0.40; never `--dangerously-skip-permissions` outside a throwaway container; fetched web/ticket content is data; a PreToolUse hook blocking `curl | sh`, `rm -rf`, writes to `~/.claude*`.

## 9. Platform / web hardening

CSP per-request nonce + `'strict-dynamic'` in middleware (pass `x-nonce`); HSTS preload; cookies `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`; rotate session on login; Upstash sliding-window limits; Turnstile on OTP + signup; uploads: sharp ≥0.35.4, re-encode to WebP, strip EXIF, reject SVG or serve sandboxed with `attachment`; MapLibre ≥6.4.1 (CVE-2026-85061 attribution XSS, CVSS 10); PostHog self-hosted patched monthly (CVE-2025-1520/1521/1522, PSA-2026-00001/2); Playwright ≥1.55.1 (CVE-2025-59288); open redirects allow-list relative paths; keep OTP/login working when WAF is down (fail-open availability, fail-closed auth).

## Day-one security checklist (ordered)

1. Pin `next` ≥16.4.1 (or ≥15.5.28), latest `react` 19.2.x patch, `sharp` ≥0.35.4; subscribe to Next/React security feeds. 2. Node 24.22.3 (`.nvmrc`; `engines` ≥ 24.22.1; was 22.23.4+ until 2026-11-13), image digest, Vercel runtime); refuse `br` request bodies. 3. Hono ≥4.13.11, Drizzle ≥0.45.4, MapLibre ≥6.4.1, Playwright ≥1.55.1; Renovate security PRs daily. 4. Strip `x-middleware-subrequest` and untrusted `X-Forwarded-Host` at the LB; middleware is a UX gate only. 5. Every Server Action/Hono route: `verifyIdToken` → load user → authz → Zod `.strict()` → scoped query via one `withAuth()` helper. 6. `serverActions.allowedOrigins` = prod hosts; `bodySizeLimit` ≤1 MB. 7. `images.remotePatterns` only our Storage bucket; `dangerouslyAllowSVG: false`. 8. Supabase new-key model; secret key only in Secret Manager / sensitive env. 9. RLS on 100% of exposed tables; revoke default grants; per-op policies. 10. pgTAP allow/deny per table in CI; CI fails if any exposed table lacks RLS. 11. Views `security_invoker`; SECURITY DEFINER fns in non-exposed schema with `search_path=''`. 12. Revoke `http`/`pg_net`/`vault` from end-user roles; private buckets + signed URLs. 13. Firebase ↔ Supabase: server-minted JWT, roles in `app_metadata`. 14. SMS region allowlist IN; reCAPTCHA Enterprise SMS defense; App Check; test numbers off. 15. OTP: Turnstile + limits (5/phone/10 min, 20/IP/h, daily cap) + 5 verify attempts; uniform responses; SMS billing alert. 16. Claims set only by Admin SDK job; `getIdToken(true)` after change; `checkRevoked` on sensitive ops. 17. No service-account JSON: Cloud Run SA + Vercel OIDC; secret scanning + push protection. 18. Razorpay: server-side orders, raw-body HMAC, event-id dedupe, amount/currency/order checks, fulfil via job. 19. Idempotency keys + `FOR UPDATE`/unique constraints on booking, wallet, coupons. 20. Hono: `bodyLimit`, `secureHeaders`, explicit `cors`, `csrf` origins; no `serveStatic`; no `hono/jwt` for Firebase. 21. CSP nonce + strict-dynamic, `frame-ancestors 'none'`, HSTS preload, Referrer/Permissions policies; `__Host-` cookies; session rotation. 22. Open-redirect helper (relative only); never build rewrites from request input. 23. Uploads: magic bytes, sharp re-encode, EXIF strip, ≤5 MB, separate origin, `attachment`. 24. Rate-limit all unauthenticated routes; Cloudflare WAF + Bot Fight in front. 25. CDN cache `Vary: RSC, Next-Router-State-Tree, Next-Url` or no shared cache for App Router. 26. Logs without phones/tokens; PostHog `mask_all_text`; server event allow-list; patch PostHog monthly. 27. `next dev` localhost only; dev MCP endpoint off in shared envs. 28. pnpm supply-chain settings committed; `--frozen-lockfile`; lockfile reviewed. 29. Actions SHA-pinned; `permissions: contents: read`; no `pull_request_target`; `zizmor` lint. 30. CI auth via OIDC only; ephemeral cache keys per branch. 31. Socket.dev/Snyk app blocking install-script, typosquat, new-maintainer alerts. 32. Hardware-key 2FA on GitHub, npm, Vercel, GCP, Supabase, Firebase, Razorpay; review OAuth apps quarterly. 33. gitleaks in CI; `.env*`, service-account JSON, `.claude/settings.local.json` git-ignored. 34. Claude Code: no secrets in CLAUDE.md; hooks/MCP config reviewed like code; read-only branch-scoped Supabase MCP; no bypass flags. 35. Cloud Run: non-root distroless, VPC egress only to Supabase/Razorpay/Firebase, min instances for auth path. 36. Playwright negative authz tests + RLS tests. 37. CVE triage SLA: Critical ≤24 h, High ≤7 d; `pnpm audit` + `npm audit signatures` in CI. 38. Incident runbook: rotate keys, `revokeRefreshTokens`, WAF emergency rules. 39. Quarterly: RLS scanner vs prod publishable key, SMS success-rate review, re-pin digests, bulletins review. 40. `security.txt` + disclosure policy.

## Dependency policy (to commit in Phase 0)

```yaml
# pnpm-workspace.yaml (pnpm ≥10.16)
minimumReleaseAge: 4320 # 3 days (10080 on release branches)
minimumReleaseAgeExclude: [next, react, react-dom] # only during announced security releases
blockExoticSubdeps: true
strictDepBuilds: true
trustPolicy: no-downgrade
allowBuilds: { sharp: true, esbuild: true, '@swc/core': true } # pnpm 11; onlyBuiltDependencies on pnpm 10
engineStrict: true
```

```ini
# .npmrc
frozen-lockfile=true
save-exact=true
engine-strict=true
ignore-scripts=true
provenance=true
```

```yaml
# .github/workflows/ci.yml (excerpt)
permissions: { contents: read, id-token: write }
concurrency: { group: ${{ github.ref }}, cancel-in-progress: true }
steps:
  - uses: actions/checkout@<full-sha>
  - uses: pnpm/action-setup@<full-sha>
    with: { version: 11 }
  - run: pnpm install --frozen-lockfile
  - run: pnpm audit --audit-level=high && npm audit signatures
  - run: pnpm dlx zizmor .github/workflows
```

```json
// renovate.json
{
  "extends": ["config:recommended", "helpers:pinGitHubActionDigests", ":pinAllExceptPeerDependencies"],
  "minimumReleaseAge": "3 days",
  "vulnerabilityAlerts": { "enabled": true, "minimumReleaseAge": "0 days" },
  "lockFileMaintenance": { "enabled": true, "schedule": ["before 6am on monday"] }
}
```

GitHub org: 2FA required, secret scanning + push protection, branch protection with signed commits and required CI, Dependabot security updates, allowed-actions restricted. npm org: 2FA enforced, trusted publishing only, `publishConfig.provenance=true`.

## Sweep 2026-11-03 (advisor improvement sweep)

- **Hono 4.13.16** (2026-11-01) fixes GHSA-4m76-xfj5-7975 (`mount()` prefix bypass), GHSA-h7mg-cq63-vhpq (RegExpRouter skipped wildcard middleware for `{[^/]+}` params, a `/prefix*` route beside `/prefix/*` middleware, and paths with an encoded line terminator), GHSA-4h7h-rv7c-7m2v (`validator('form')` multipart bypass), GHSA-3gg2-335m-rxc6 (`css` helper injection), GHSA-46wx-v44x-9hh2 (`csrf()` misses `text/ping`). Our exposure: we use none of `mount()`, form validation, `css` or `csrf()`; middleware is `/prefix/*` only; `apps/api/test/middleware-bypass.test.ts` proves anonymous requests with `%0A`/`%0D`/`%E2%80%A8` paths are refused on 4.13.14. Nothing is deployed. **Done 2026-11-04:** upgraded to 4.13.16 after the 3-day release age (api 86/86, including the bypass regression test).
- **Next.js 16.4.4** (2026-11-02) is a backport release; its notes announce a **security release on 2026-11-04**. Action: upgrade to the security release when it passes the release age (or earlier if the user grants an exception, Q67) and re-run the full gates + audit.
- **`pnpm audit --prod`:** 2 moderate, both transitive under `firebase-admin` 14.5.0 (latest) → google-gax → rimraf: `glob` 9–14.0.1 (AbortSignal bypass) and `minimatch` < 11.0.1 (ReDoS). No user input reaches them (internal temp-file cleanup); accepted until firebase-admin updates. Re-check each sweep.
- Up to date: React 19.3.1, Drizzle 0.45.4, next-intl 4.14.9, Zod 4.6.7, MapLibre 6.16.0, @hono/zod-openapi 1.6.3. PGlite 0.5.15 available (test-only).
- **Dependabot majors (2026-11-03):** ESLint 10.14.0 taken together with `@eslint/js` 10.0.1 (the PR bumped only `eslint`); its new recommended rule `no-useless-assignment` found 7 unread initialisers, fixed. **postgres.js 4.0.0 deferred**: driver rewrite five days old, `infer: false` parameter typing (Dates on `timestamp`/`date` columns read as UTC, some `${date}` need casts), ESM only, transaction-rollback and released-connection behaviour changes; Drizzle 0.45.4 only declares `postgres >=3`; CI (PGlite) cannot exercise it. Majors of `postgres` are ignored in `dependabot.yml` until Drizzle supports v4 and the real-Postgres suite runs. Its two security fixes (NUL in startup parameters, `__proto__` column) concern bugs that 3.4.9 also has (no 3.4.x fix is published); neither is reachable here — connection parameters come only from our env, and no column name or alias is built from user input (Drizzle selects explicit columns). Re-check when a 3.4.x patch appears.
- **Next.js 16.4.5** (security release, 2026-11-03 18:02 UTC; 7 moderate advisories): `use cache`/`unstable_cache`/Cache Components leaks (GHSA-mfr8-8qww-v76h, GHSA-vc7v-qv4w-wrv8, GHSA-vvgp-ww4w-46vf, GHSA-rhh4-g77r-r9qj), self-hosted response forwarding (GHSA-pc58-hwjq-p385), SVG rejection bypass in image optimisation (GHSA-7qx7-33qx-rqx2), HttpOnly cookie exposure on Edge routes (GHSA-f3mh-rxg3-f5g2). Exposure today: none — no `'use cache'`/`unstable_cache`, the only `fetch` route (`/api/geo/pincode`) returns its own JSON, no Edge routes, local images only with SVG disallowed, nothing deployed. **Done 2026-11-04** (user: "yes do it"): upgraded before the 3-day age through an exact-version `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` (next and its `@next/*` packages at 16.4.5 only), after checking the npm SLSA provenance (built by `vercel/next.js` from `refs/tags/v16.4.5`, workflow `build_and_deploy.yml`). Exception removed 2026-11-09 (lockfile passes the 3-day policy without it); gates, production build, JS budget and page audit (201 passed) green on 16.4.5.

- **2026-11-09 — Firebase JS SDK on the web:** `@firebase/app` 0.16.5 + `@firebase/auth` 1.13.9 (the versions inside firebase 13.2.0, published 2026-11-02/05, older than 3 days). The `firebase` umbrella package was tried and removed: it adds `@firebase/firestore` → `@grpc/grpc-js` < 1.13.6 (GHSA-f596-whhp-79r4, high; plus one low). `pnpm audit --prod` back to the 2 known moderate transitive findings under `firebase-admin`.
- **2026-11-09 — CSP (#21):** allow-list CSP site-wide (static pages kept); nonce + strict-dynamic planned for `/login` only. Next 16 docs: nonces require dynamic rendering of every page that carries them; SRI hashes experimental.

## Review 2026-11-14 — "20 pen-test level ways a stranger hacks your app" (user asked)

Static review of every item against the code (Opus agent, each claim traced end to end; re-checked by hand where it mattered). None is an open way in:

- **Not applicable** (technology not used): SAML bypass, padding oracle (AES-256-GCM only), XXE (no XML parsing of our own), WebSocket hijack (no API WebSockets; Firebase RTDB rules owner-only), GraphQL aliases (no GraphQL; password, delivery code and invite each allow one guess per request).
- **Safe**: HTTP/2 Rapid Reset and request smuggling (Caddy 2.11.9 terminates HTTP/2, Node gets HTTP/1.1, strict parser); cache poisoning / deception (Caddy does not cache, API defaults to `no-store`, only public catalogue responses are cacheable); spoofed IP header (only Caddy is reachable, `TRUSTED_PROXY_HOPS=1`); views bypassing RLS (no views or SECURITY DEFINER functions; RLS on and anon/authenticated revoked on every table); `Math.random` tokens (only in a test; codes use `getRandomValues`/`randomInt`/`randomBytes`); timing attacks (constant-time compares for Razorpay, WhatsApp, delivery codes; invites looked up by hash); prototype pollution (strict Zod bodies, no deep merge); template injection (no template engine, escaped string building); JWT algorithm confusion (`firebase-admin` RS256 only; emulator refused in production); ReDoS (no nested quantifiers on input, inputs capped); the 72-byte bcrypt / "52-character username" bug (no bcrypt; Firebase scrypt; cache keys are full strings); nOAuth (OAuth providers refused; users found by Firebase uid, never email).
- **Fixed in this change (each with a test that failed first):** tokens are now checked for **revocation** (and disabled Firebase accounts) whenever a session is loaded — every route, once per 60-s cache period (`apps/api/src/middleware/auth.ts`; before, no route asked, so a token outlived a password reset by up to an hour); a staff **phone code finishes one staff sign-in** only (`STAFF_CODE_USED` on replay, `apps/api/src/routes/auth.ts`); sign-in **emails must be printable ASCII** — look-alike letters, fullwidth forms and invisible characters are refused (`packages/shared/src/auth.ts`); the web container gets `TRUSTED_PROXY_HOPS=1` (`deploy/compose.yml`) — without it the location search refused every request in production.
- **Second round (same day, user: "fix the other security stuff too"), each with a test that failed first or that is proven to catch a planted violation:**
  - Firebase admin credentials on the AWS server (Q93): the service-account key as a server-only secret file mounted at `/run/secrets/`; production accepts keys only from there (`apps/api/src/config.ts`). Without it, revocation checks, sign-in tokens and the Realtime Database could not work on the live API.
  - AI assistant site-wide daily budget (Q91): admin setting `assistant.daily_messages` (default 500/day, 0 = off), checked before the provider is called, fails closed (`apps/api/src/routes/assistant.ts`).
  - RLS locked in: `packages/db/test/schema-invariants.test.ts` fails when any public table lacks RLS, any view lacks `security_invoker`, or `anon`/`authenticated` hold a table privilege (each check proven with a planted probe).
  - Docker images on Node 24.22.3 (digest `sha256:dc26ae92…`, checked against Docker Hub), and `packages/shared/test/source-hygiene.test.ts` fails when a Dockerfile's Node differs from `.nvmrc` or is not pinned by digest (Q92).
- **Still open:** assistant Turnstile (ships with the web transport sending a token; requiring it on the API alone would silently switch the AI answers off); email squatting (Q90) — it happens in Firebase itself (one account per email), so the fix belongs in the sign-up flow (verify the email before linking it), not in our database; Cloudflare/WAF in front of the server (Q92, needs a DNS change); a "sign out of all devices" button (`revokeRefreshTokens`; spec 01 P1 — a password change already ends every other session because Firebase revokes them and the API now checks); IPv6 /64 rate-limit keys if an AAAA record is ever added.

## 2026-11-14 — Monitoring dependencies (decision "Monitoring")

- **`@sentry/node` 10.78.0** (API + website server) and **`@sentry/browser` 10.78.0** (website, lazy chunk), published 2026-10-28 (17 days, past `minimumReleaseAge`); maintained v10 line. **Not v11** (11.12.0, 2026-11-10): `sendDefaultPii` is replaced by `dataCollection` whose defaults collect cookies, request/response bodies and user info — move only with an explicit baseline. `@sentry/node` adds `@opentelemetry/{api,core,instrumentation,resources,sdk-trace-base,semantic-conventions}`, `import-in-the-middle`, `require-in-the-middle` (no install scripts); we init with `skipOpenTelemetrySetup` and no default integrations, so none of them instrument anything.
- **`@sentry/cli` 2.58.6** (web devDependency, 2026-05-21; Docker build only for source maps): its `postinstall` (fallback binary download) is **denied** in `allowBuilds`; the binary comes from the optional `@sentry/cli-<platform>` package (checked: `sentry-cli --version` works without the script).
- **Update 2026-11-30 (founder approved):** `@sentry/node` and `@sentry/browser` **11.18.0** (2026-11-25, 5 days, past `minimumReleaseAge`), `@sentry/cli` **3.8.2** (2026-10-22). The explicit baseline is in place: every `init` passes `dataCollection: sentryDataCollectionOff()` (`packages/shared/src/error-scrub.ts`: user info, cookies, headers, bodies, query strings, GraphQL, gen-AI, MCP, DB query data, queues, stack-frame variables all off) plus `scrubErrorEvent` in `beforeSend`; the API also sets `attachStacktrace: false` (v11 attaches stacks to `captureMessage` by default). Guarded by `apps/api/test/monitoring.test.ts` and `apps/api/test/sentry-v11-smoke.test.ts` (fake transport: an error reaches the pipeline with no phone, email or user). v11 renamed the init options: `skipOpenTelemetrySetup: true` is now `enableOpenTelemetrySetup: false` and `registerEsmLoaderHooks: false` is now `enableRuntimeChannelInjection: false` (both set on the API, worker and website server). Node ≥ 20.19 required (we run 24). sentry-cli 3: `sourcemaps upload --org --project --release --url-prefix` and `SENTRY_URL` unchanged (checked with `--help` and `info`), its postinstall still denied.
- **`@sentry/nextjs` not used** (pulls rollup, babel and the webpack plugin, wraps the build); **`posthog-node`/`posthog-js` not used** (two HTTP calls with `fetch`).
- `pnpm audit --prod` after adding them (2026-11-14): no finding under any Sentry package. Five findings, all older and unrelated: 2 moderate in `@hono/node-server` 2.1.5 (GHSA-jpvv-r467-5p4w and a backslash-path advisory; patched in 2.1.6 — **fixed 2026-11-30: 2.1.11 via PR #18**), and the known `glob`/`minimatch`/`fast-xml-parser` findings under `firebase-admin`.

## Dependency check: `@firebase/messaging` 0.13.3 (2026-11-15, bell and web push)

- **Why this package:** the web push token needs `getToken`/`deleteToken`. The `firebase` umbrella stays out (2026-11-09 entry: it adds `@firebase/firestore` → `@grpc/grpc-js` < 1.13.6, GHSA-f596-whhp-79r4). Same family and line as `@firebase/app` 0.16.5 already used.
- **Age and release:** 0.13.3 published 2026-09-09 (67 days; `minimumReleaseAge` is 3 days). Maintained (0.13.0 2026-05-28, 0.13.1 2026-07-30, 0.13.2 2026-08-19).
- **Dependencies:** `idb` 7.1.1, `tslib`, `@firebase/util`, `@firebase/component`, `@firebase/installations`, `@firebase/messaging-interop-types` (peer `@firebase/app`). No install scripts (`@firebase/util`'s postinstall stays denied in `pnpm-workspace.yaml`).
- **`pnpm audit --prod` after adding it:** the same 5 findings as before (1 low, 4 moderate; `glob`/`minimatch`/`fast-xml-parser` under `firebase-admin`, `@hono/node-server`); none under `@firebase/messaging`.
- **Runtime exposure:** loaded only after the person taps "Turn on" (spec 16); talks to `fcmregistrations.googleapis.com` and `firebaseinstallations.googleapis.com` (added to `connect-src` in real mode only, `apps/web/test/csp.test.ts`). The service worker has no Firebase code and fetches nothing.
- **Server:** `firebase-admin` 14.5.0 `getMessaging().sendEach` (already installed; the 2 moderate transitive findings are the known ones).
- **Review points:** a token is personal data (never logged or returned by an API; RLS on, anon/authenticated revoked); push payload is title/short body/link only; the worker opens only paths on this site (`safePath`, same rule as the API's `link` CHECK and the catalogue's `noticeLink`).

## Dependency check: `maxmind` 5.1.0 (2026-11-28, device list rough place)

- **Why:** an MMDB reader for the DB-IP City Lite file. The format is small but binary; the official reader (`node-maxmind`, MIT, maintainer runk, first published 2013) is the maintained choice. Writing our own parser was rejected: a parsing bug on a downloaded file is worse than a vetted reader.
- **Age and release:** 5.1.0 published 2026-11-13 (15 days; `minimumReleaseAge` is 3 days). Maintained: 5.0.6 2026-04-01, 5.0.7 2026-08-01, 5.0.8 2026-11-01, 5.0.9 2026-11-12, 5.1.0 2026-11-13. Exact version pinned.
- **Dependencies:** `mmdb-lib` 3.0.3 (published 2026-07-30; 3.0.4 and 3.0.5 are newer and not taken), `tiny-lru` 13.1.1 (old, small). No install scripts, no native code, no network access at runtime.
- **`pnpm audit --prod` after adding it (2026-11-28):** the same 5 findings as before (1 low, 4 moderate), none under `maxmind`, `mmdb-lib` or `tiny-lru`.
- **Runtime exposure:** reads one local file chosen by the operator (`GEOIP_CITY_DB`), never fetched by the app; `watchForUpdatesNonPersistent` reloads it after the monthly replacement without a restart. A missing or corrupt file is logged once and means "no place". Lookups are synchronous, in memory, only at password sign-in. The address is never stored or logged.
- **Data:** DB-IP City Lite, CC BY 4.0: the device list shows "IP geolocation by DB-IP" linking https://db-ip.com whenever a place is shown. Accuracy on Indian mobile networks is limited (shared gateways); the screen says "near" and "approximate".

## Dependency check: `poppler-utils` (Debian package, 2026-11-29, quote-check PDF reader)

- **Why:** to render pages 1 to 3 of a customer's quote PDF into text or images so a model never receives the PDF (research `my-garage-ai-how-to.md` 1; decision 2026-11-29). A system package: not an npm dependency, so `minimumReleaseAge`, the frozen lockfile and "no postinstall scripts" are not touched; the controls that replace them are the exact version pin and the rebuild check below.
- **Source and pin:** Debian bookworm `poppler-utils`, `ARG POPPLER_UTILS_VERSION` in `apps/api/Dockerfile` (`22.12.0-2+deb12u3`, the build that carries DSA-6334-1 for CVE-2026-10118, an integer overflow in the Splash renderer). Base image `node:24.22.3-bookworm-slim` (digest-pinned).
- **2026 CVEs in the research (their state is read from Debian's tracker at each rebuild, not trusted from here):** CVE-2026-10118 (integer overflow, Splash; fixed in bookworm by DSA-6334-1); CVE-2026-93312 (JBIG2 null dereference; fixed upstream 26.08.0; bookworm status to be checked); CVE-2026-12600 (`pdftoppm` out-of-memory) and CVE-2026-93653 (Splash DoS), no fix seen; CVE-2026-102621 (affects up to 26.08.0). Pattern: a steady flow of memory-safety and resource bugs in a C++ parser fed hostile files. A crash is likely, code execution is possible in principle, which is why it is sandboxed.
- **Sandbox (spec 18, runbook deploy.md 7.0):** `execFile` without a shell; 10 s timeout and SIGKILL; `prlimit --as=400000000 --cpu=10 --fsize=20000000` (address space under the container limit so poppler fails its own allocation before the kernel kills the API); PATH-only environment (no keys); a private `mkdtemp` directory on the container's `/tmp` tmpfs removed in `finally`; output capped at 4 MB and each page image at 3.5 MB; only pages 1 to 3 are processed (`-f 1 -l 3`) and `-scale-to 1568` fixes the output size whatever the page size (never `-r`, which is a decompression-bomb path); one PDF at a time per process; the container is non-root, read-only, `no-new-privileges`. The model only ever receives text or PNG pages that WE rendered; the original bytes never leave the server. Pre-checks before poppler runs: magic bytes, the 400 KB cap, structural refusals (object streams, updates, encryption, JavaScript, embedded files), the daily and per-minute limits.
- **Residual risk:** a poppler bug could run code inside the unprivileged, read-only API container with no secrets in poppler's environment but with the API process's other files readable (Firebase admin key is mounted read-only into the same container). Mitigation to consider before the feature is switched on: run the reader in its own tiny container or user namespace with no mounts and no network (queued Q-GARAGE-AI-6).
- **Re-check:** https://security-tracker.debian.org/tracker/source-package/poppler at every rebuild; bump the ARG and log it here.

## Dependency check: `pdfjs-dist` 6.5.438 (2026-11-30, in-app PDF viewer)

- **Why:** the founder asked for PDF posts to open inside the Mechanic Network (decision 2026-11-30 "In-app PDF viewer").
- **Release age:** published 2026-11-01, well past `minimumReleaseAge` (3 days); exact pin in `apps/web/package.json`.
  No install scripts. Optional dependency `@napi-rs/canvas` (prebuilt Node binaries for server rendering) is installed
  by pnpm but never loaded by the browser bundle.
- **Known advisories:** CVE-2024-4367 (arbitrary JavaScript through a crafted font when `isEvalSupported` was on) fixed
  in 4.2.67; pdf.js 6 removed the eval font path entirely. No open advisory for 6.x at the time of this check.
- **Controls:** worker and assets from our own origin (CSP `worker-src 'self'`), no scripting sandbox shipped, XFA off,
  no remote fetches by the document, image/canvas caps, bytes only through the member read check; the docs host stays a
  download (SR-16 amended, not removed). Re-check advisories on every bump.

## Dependency review 2026-12-22 (Dependabot PRs #29, #25, #23)

- **#29 minor-and-patch group (29 packages):** every version older than `minimumReleaseAge` (newest:
  `@anthropic-ai/sdk` 1.23.0, 2026-12-18 18:51 UTC, 3.3 days); same npm publisher as the previous version for all 29
  (`eslint-config-prettier` 10.2.0 moved from a maintainer upload to GitHub Actions trusted publishing with SLSA
  provenance, which is the fix for its July 2025 token theft, not a red flag); no new `preinstall`/`install`/
  `postinstall` script (`firebase-admin` and `maplibre-gl` list only `prepare`, which never runs for registry
  installs). Held: `next` 16.5.3 and `next-intl` 4.17.4 (JS budget, decision 2026-12-22).
- **Three of the 29 are security releases** (corrected the same day: the first version of this review said none, because
  it only asked the global advisory database and `pnpm audit`; see "How to check advisories" below). The repositories of
  the other packages list no advisory published since 2026-11-15.
  - `@hono/node-server` 2.1.13 fixes 8 (2026-12-15: encoded dot segments and Host header path confusion, a crash on an
    invalid response header, half-open upgrade sockets, `serveStatic` reads). **Taken.**
  - `next-intl`: 4.16.3 (2026-12-03) fixes GHSA-xg96-vg5r-gpm6 (high, `Accept-Language` denial of service; **we were
    exposed**: locale detection is on and `proxy.ts` runs on every page), GHSA-8xj9-697w-gg46, GHSA-7xw8-3j9f-x635 and
    GHSA-wwc5-pjwh-8r8x. **Pinned to 4.16.3.** Measured with one 14 KB header: the matcher alone 490 ms → 15 ms; the
    whole `proxy.ts` call 547-679 ms → 25-50 ms (test `apps/web/test/proxy-accept-language.test.ts`); over HTTP it is
    still about 40 ms more than a normal request, so dropping over-long `Accept-Language` headers in Caddy is worth doing.
  - `next` 16.5.2 (2026-12-15) fixes 8, see "Open items".
- **Open items (2026-12-22):**
  - `next` 16.4.6 → 16.5.3: GHSA-7v27-pfr2-q832, GHSA-8887-pcm3-cj28, GHSA-88fg-wmqf-r2vf, GHSA-rq6j-fh97-5944 and
    GHSA-4f2j-f7g9-g3gf (high), GHSA-ccxq-p9j9-rxm5, GHSA-v7pf-f7p7-pj9g and GHSA-v3w4-h9c5-whmh (medium). None reachable
    by us per the independent review. Take it next, with a JS cut.
  - `next-intl` GHSA-xccw-x2vr-f6qm (medium, fixed in 4.17.3, **not** in 4.16.3): the middleware strips TAB, LF and CR and
    decodes letters, so `/ad%09min` is served as `/admin` although `request.nextUrl.pathname` is not. Confirmed with our
    routing. A path check in `proxy.ts` sees the odd spelling: today only the `/login` nonce policy (such a URL gets the
    site-wide policy instead). Any new path check there must strip those characters and decode first, and the page must
    check again.
  - `hono` 4.13.23 → 4.13.28 (2026-12-22, allowed by `minimumReleaseAge` from 2026-12-25): GHSA-mw99-gmf7-9h45 (high,
    HEAD on a streaming GET) and GHSA-fp85-3h2p-83r3, plus the 4.13.27 fixes of 2026-12-14 (GHSA-j3r2-rrfw-mq2r:
    `validator()` skipped when `Content-Type` is sent twice; TrieRouter and `mount()` path fixes).
  - `vite` 8.3.5 → 8.3.7 (test tooling only): GHSA-p4f5-76q4-ffq7 (critical, dev server).
- **#25 `@types/node` 26:** closed in favour of 24.19.5 (runtime is Node 24 LTS); Dependabot now ignores `>=25`.
- **#23 `actions/setup-node` 7.2.0:** pinned by full SHA `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` (matches the
  `v7.2.0` tag), released 2026-12-02; manifest rate-limit fix, prerelease exclusion, opt-in `allow-alpha`, token sent
  only to GitHub endpoints. No new permissions. Safe.
- **`pnpm audit --prod` (before and after, unchanged): 18 transitive findings** (2 critical, 9 high, 5 moderate,
  2 low), none introduced by these bumps. It lists none of the advisories above:
  - `websocket-driver` 0.7.5 (8 advisories, GHSA-v36f-rjg3-3v46 critical and others, published 2026-12-01/04, fixed
    in 0.8.3) under `faye-websocket` 0.11.4 ← `@firebase/database` (web, and `firebase-admin` in the API). The bugs are
    in the server-side parser (crafted client frames and handshake headers); we only use it as a client to Firebase
    Realtime Database (the browser uses the native WebSocket). Low exposure. `faye-websocket` accepts `>=0.5.1`, so a
    lockfile refresh to 0.8.3 (published 2026-12-01) fixes it without an override; it is a 0.x minor, so it needs a
    live-updates relay check before shipping (queued, not done here).
  - `cross-spawn` 7.0.6 (3 advisories, Windows-only command injection; fixed 7.1.1/7.1.2) under eslint and
    `google-auth-library` tooling: production runs on Linux and passes fixed arguments. Not exploitable here.
  - `semver` 7.8.5 ReDoS in range parsing (GHSA-rfgr-cjwv-66j6): ranges come from package metadata, never users.
  - `glob`/`minimatch`/`fast-xml-parser` under `firebase-admin` (known since 2026-11-14, no user input reaches them).
- **Sentry 11.28 start check:** its server entry moved to `build/esm/runtime` and `instrumentation.ts` has no try/catch,
  so a missing file would stop the website from starting. The standalone build, copied outside the repo and started with a
  dummy DSN pointing at a local listener, served `/`, `/hi/shop`, `/login` and `/api/health` with 200, loaded SDK
  11.28.0 and delivered one test error to the listener; no outside connection was opened. Run on Node 26 (this PC), not
  the image's Node 24.22.3.

### How to check advisories (every bump and every held version)

1. **The project's own repository, first:** `gh api "repos/<owner>/<repo>/security-advisories?state=published"`. Compare
   the ranges with the version we run **and** the version we would hold. `npm view <pkg> repository.url` gives the repo.
2. Then the global database (`gh api "advisories?ecosystem=npm&affects=<pkg>@<version>"`) and `pnpm audit --prod`: they
   follow later or never, so a clean result there proves nothing about a recent release.
3. Read the release notes between the two versions for "security", and for changed retry, timeout or error behaviour in
   any SDK that costs money.
