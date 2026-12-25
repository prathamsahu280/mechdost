# Runbook: deployment (Docker on the AWS server)

How MechDost goes from a push on `main` to the live site. Read this before changing anything in `deploy/`, `apps/*/Dockerfile` or `.github/workflows/deploy.yml`.

- **Decision:** decisions 2026-11-13 "Hosting: Docker on the user's AWS server". This supersedes Vercel and Cloud Run.
- **Design:** `docs/superpowers/specs/2026-11-13-docker-vps-deploy-design.md`.
- **Plan:** `docs/superpowers/plans/2026-11-13-docker-vps-deploy.md`.

## 1. The picture

```
push to main ─▶ CI (format, types, lint, tests)
                   │ green
                   ▼
              Deploy workflow
              ├─ images: build web + API images (Buildx, cached) ─▶ ghcr.io/prathamsahu280/mechdost-{web,api}:<sha>
              └─ deploy: ssh ubuntu@13.207.157.3 ─▶ /opt/mechdost
                                                     ./release.sh <sha>  (blue/green, § 4)
                                                     ┌──────────────────────────────────────────┐
  shoppers ─▶ https://mechdost.com ────────────────▶ │ caddy :80/:443 (HTTPS, Let's Encrypt)    │
  apps     ─▶ https://api.mechdost.com ────────────▶ │   ├─ web_blue|green :3000 (Next.js)      │
                                                     │   └─ api_blue|green :4000 (Hono) [api]   │
                                                     └──────────────────────────────────────────┘
                                                                   │
                                                                   ▼
                                                     Supabase Postgres (Mumbai), Firebase Auth
```

| Piece    | Where                          | Notes                                                                                                                                                |
| -------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server   | AWS, `ubuntu@13.207.157.3`     | Ubuntu 24.04, 2 vCPU, 1.9 GB RAM + 2 GB swap, 19 GB disk.                                                                                            |
| Stack    | `/opt/mechdost/` on the server | `compose.yml`, `Caddyfile` (copied by every deploy), `.env` (yours, never in git; every deploy keeps one line in it, `IMAGE_TAG=<deployed commit>`). |
| Images   | GHCR (private)                 | `mechdost-web:<sha>` / `:main`, `mechdost-api:<sha>` / `:main`.                                                                                      |
| Database | Supabase                       | Not on the server. Migrations are run by hand (§ 6).                                                                                                 |
| HTTPS    | Caddy                          | Certificates are issued and renewed automatically once DNS points at the server.                                                                     |

**Repository files:**

- `apps/web/Dockerfile` and `apps/api/Dockerfile`: multi-stage, pinned `node:24.22.1-bookworm-slim` digest, run as the `node` user, with health checks.
- `.dockerignore`: keeps `.env`, keys and local builds out of the build context.
- `deploy/compose.yml`, `deploy/Caddyfile`, `deploy/release.sh` (zero-downtime release, § 4), `deploy/errors/updating.html` (shown during a gap), `deploy/bootstrap.sh`, `deploy/env.server.example`, `deploy/set-env.sh` (sets `.env` lines from stdin, prints names only), `deploy/supabase-ca-2021.crt` (public Supabase CA).
- `.github/workflows/deploy.yml`.
- `apps/web/next.config.ts`: `output: 'standalone'` for the web image.

## 2. What the website and API run on

- **Website:** real data from the API and real Firebase sign-in (`NEXT_PUBLIC_DATA_MODE=api`, `NEXT_PUBLIC_AUTH_MODE=firebase`) since 2026-11-22 (decision "Real mode switched on"). At run time `compose.yml` gives it two secrets from the server `.env`, `SSR_API_SECRET` and `REVALIDATE_SECRET` (§ 3.5). _Corrected 2026-12-24: this line still said demo data and demo sign-in._
- **API:** live since 2026-11-13 at https://api.mechdost.com (`COMPOSE_PROFILES=api` in the server `.env`). It runs against the Supabase project. Today that is the same project as development, so a separate production project is needed before real customers.
- **Website settings are fixed at build time.** `NEXT_PUBLIC_*` values are compiled into the browser code, so they are **GitHub repository variables** read by the image build, not server settings. Changing one means a new deploy.

## 3. First-time setup

Done by Claude on 2026-11-13: the server bootstrap (§ 3.1), the deploy key and the `production` environment secrets (§ 3.3, with your approval), the GitHub variables (§ 3.4) and the files in the repo. Everything else is yours: it needs your accounts, your SSH access or your secrets.

### 3.1 Server bootstrap (done 2026-11-13; safe to re-run)

The script installs:

- Docker Engine and the compose plugin (Docker's signed apt repository);
- log rotation (10 MB × 3 per container);
- a 2 GB swap file;
- unattended security upgrades;
- `/opt/mechdost` (owned by `ubuntu`).

```bash
scp deploy/bootstrap.sh ubuntu@13.207.157.3:/tmp/ && ssh ubuntu@13.207.157.3 'bash /tmp/bootstrap.sh'
```

### 3.2 AWS security group (you, AWS console)

- **Rules:** EC2 → Instances → the instance → Security → security group → Edit inbound rules. Add:
  - HTTP, TCP 80, from `0.0.0.0/0` and `::/0`;
  - HTTPS, TCP 443, from `0.0.0.0/0` and `::/0` (UDP 443 is optional, for HTTP/3).
- **SSH (22):** keep it as it is. Restrict it to your own IP if you can, but GitHub Actions also needs SSH (§ 3.3). If you restrict it, allow GitHub's runner ranges or use a self-hosted runner.

### 3.3 Deploy key and GitHub secrets (done 2026-11-13)

GitHub Actions logs in with **its own key** (`github-actions-deploy@mechdost` in `~/.ssh/authorized_keys` on the server), not yours, so it can be removed without touching your access. The secrets live in the GitHub **environment `production`**, which only accepts the `main` branch (Settings → Environments):

| Secret               | Value                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------- |
| `DEPLOY_SSH_KEY`     | The private half of the deploy key. GitHub holds the only copy; the local copy was deleted after upload. |
| `DEPLOY_KNOWN_HOSTS` | The server's ed25519 host key (`ssh-keyscan`), so a man-in-the-middle cannot impersonate the server.     |
| `DEPLOY_HOST`        | `13.207.157.3`                                                                                           |
| `DEPLOY_USER`        | `ubuntu`                                                                                                 |

**To rotate the key:**

```bash
ssh-keygen -q -t ed25519 -N "" -C "github-actions-deploy@mechdost" -f ~/.ssh/mechdost_deploy
ssh ubuntu@13.207.157.3 'umask 077; cat >> ~/.ssh/authorized_keys' < ~/.ssh/mechdost_deploy.pub
"/c/Program Files/GitHub CLI/gh.exe" secret set DEPLOY_SSH_KEY --env production < ~/.ssh/mechdost_deploy
rm ~/.ssh/mechdost_deploy
# then delete the old github-actions-deploy line from ~/.ssh/authorized_keys on the server
```

If the server is rebuilt, refresh the host key:

```bash
ssh-keyscan -t ed25519 <ip> | "/c/Program Files/GitHub CLI/gh.exe" secret set DEPLOY_KNOWN_HOSTS --env production
```

Also update `DEPLOY_HOST` if the address changes.

**Workflow trust:** the deploy only runs for a green CI run started by a **push to `main` of this repository**, never for a fork or a pull-request run, or when started by hand (`workflow_dispatch`) by someone with write access (security review 2026-11-13).

### 3.4 GitHub repository variables (public build settings)

These were first set 2026-11-13; the two modes were `demo` until 2026-11-22:

- `NEXT_PUBLIC_APP_URL=https://mechdost.com`;
- `NEXT_PUBLIC_API_URL=https://api.mechdost.com`;
- `NEXT_PUBLIC_DATA_MODE=api`;
- `NEXT_PUBLIC_AUTH_MODE=firebase`.

The two modes are **required**: since 2026-12-24 a production build that has one of them unset, empty or misspelled stops with "This build does not say which website it is" (`apps/web/next.config.ts`, `src/lib/build-modes.ts`), and the Dockerfile has no default for them. Before, such a build was silently the made-up demo. If the image job of a release fails with that sentence, set the variable again (`gh variable list` shows what is there) and run the job once more; the live site is not touched. `pnpm dev` and the tests still start without them.

Add the map key from your `.env` (public by design, but it lives in `.env`, so you set it):

```bash
"/c/Program Files/GitHub CLI/gh.exe" variable set NEXT_PUBLIC_MAPTILER_KEY --body "<value from .env>"
"/c/Program Files/GitHub CLI/gh.exe" variable set NEXT_PUBLIC_USTAAD_MEDIA_ORIGINS --body "https://<R2 account id>.r2.cloudflarestorage.com"
```

These are optional, set them when the service exists:

- `NEXT_PUBLIC_SATELLITE_TILES`, `NEXT_PUBLIC_SATELLITE_ATTRIBUTION`;
- `NEXT_PUBLIC_SENTRY_DSN`, and for source maps `SENTRY_ORG`, `SENTRY_PROJECT_WEB`, `SENTRY_URL` (variables) plus the **secret** `SENTRY_AUTH_TOKEN` (set 2026-11-14; `runbooks/monitoring.md`). There is no PostHog browser key: PostHog is fed by the worker (`POSTHOG_KEY` in the server `.env`).
- `NEXT_PUBLIC_RAZORPAY_KEY_ID`;
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.

Never put a secret in a variable: variables are printed in logs.

### 3.5 Server settings: `/opt/mechdost/.env` (you)

Start from the template, then fill in the values from your password manager or your local `.env`. Do **not** copy the local `.env` as is: it has development values (localhost URLs, the Auth emulator, test keys).

```bash
scp deploy/env.server.example ubuntu@13.207.157.3:/opt/mechdost/.env
ssh -t ubuntu@13.207.157.3 'chmod 600 /opt/mechdost/.env && nano /opt/mechdost/.env'
```

**Website:** reads `SSR_API_SECRET` and `REVALIDATE_SECRET` from this file, through `compose.yml` (below).

**API:** the API refuses to start in production unless all of these are set:

- the Supabase connection settings: `DATABASE_POOL_URL` (and `DATABASE_URL` for the relay);
- `FIREBASE_PROJECT_ID` (the real project);
- the Firebase service-account key as a file on the server, `/opt/mechdost/firebase-admin.json` (mode 600, owner uid 1000), mounted read-only at `/run/secrets/firebase-admin.json` by `compose.yml` — never in git or `.env`; production accepts a key only from `/run/secrets/` (Q93; copied 2026-11-14 and checked from the API image with a read-only `listUsers(1)`). Rotate it in the Firebase console (Project settings → Service accounts) and copy the new file the same way;
- `FIREBASE_API_KEY`;
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (rate limits, Q4);
- `TURNSTILE_SECRET_KEY` (bot check, Q5);
- `WEB_BASE_URL` and `CORS_ORIGINS` as `https://` addresses;
- live Razorpay keys if any Razorpay key is set (test keys are refused in production).

**Optional, once real sign-in is live:** `REVALIDATE_SECRET` (32 or more random characters, for example `openssl rand -hex 24`). The API and the website must see the same value (`compose.yml` passes it to the web container from this file). With it, a published policy page, home layout or company detail shows on the website at once (the API calls the website's `/api/revalidate`); without it the change shows within 60 seconds. Rotating it is a normal edit of `.env` plus a redeploy of both.

**Required from 2026-12-21: `SSR_API_SECRET`** (32 or more random characters, `openssl rand -hex 24`; set it with `set-env.sh` **before** the deploy that ships it). Same value for the API and the website (the API container reads `.env`; `compose.yml` passes it to the web containers). The website's server-side API reads send it as `x-mechdost-ssr`, so the API counts them in their own `api_ssr` bucket instead of one shared guest (incident 2026-12-21: a crawl made the API answer 429 to the website). The watchdog does not use it. Empty = the old behaviour. Server-only, never `NEXT_PUBLIC_`.

**Public response cache (egress pass 3, decision 2026-12-08; spec 16 "Public response cache"):** on by default, no
new secret. The API keeps public anonymous GET answers (catalogue, content, site settings, workshops, roadside city) in
the same server Redis as the rate limits, through `srh` with `UPSTASH_REDIS_REST_URL`/`_TOKEN` (never the Upstash
service), and clears them on every write that changes them; the worker clears them after its stock and pause sweeps.
Settings (API and worker, optional): `PUBLIC_CACHE=on|off` (default `on`; `off` is the emergency switch, then recreate
the API slot and the worker) and `PUBLIC_CACHE_REDIS_MB` (default 8, max 32: the most one API process keeps in Redis;
Redis has 64 MB in all, `noeviction`, and also holds the rate-limit counters). With `REVALIDATE_SECRET` set, every
catalogue, workshop, roadside or network-access write also refreshes the website's cache at once (catalogue: no stale
price is ever served); without it the website catches up within 60 s. Check after a deploy: `curl -sI
'https://api.mechdost.com/v1/catalogue/categories?locale=en' | grep -i x-cache` twice shows `MISS` then `HIT`;
`docker compose logs api_<slot> | grep public_cache` every 500 lookups; `docker compose exec redis redis-cli -a
"$REDIS_PASSWORD" info memory | grep used_memory_human` should stay well under 64 MB (the cache stops storing above
40 MB on its own).

**Private refresh address (review 2026-12-08):** `compose.yml` gives both website slots the network alias
`web-internal` and sets `WEB_INTERNAL_URL=http://web-internal:3000` for the API slots and the worker, so the refresh
call (with `X-Revalidate-Secret`) stays on the private Docker network and never passes Caddy. Before this change the
call went through `https://mechdost.com`, and Caddy's access log recorded the header in clear (the log now also deletes
it). **After this deploy, rotate `REVALIDATE_SECRET`** (`openssl rand -hex 24`, set it with `set-env.sh`, then recreate
both apps through a normal deploy): the old value sits in log files of the last 30 days. Old log files can also be
cleared: `docker compose exec caddy sh -c 'rm -f /var/log/caddy/access-*.log.gz'` (keeps the current file).
Check: `docker compose exec api_<slot> node -e "fetch('http://web-internal:3000/api/revalidate',{method:'POST'}).then(r=>console.log(r.status))"`
prints `401` (reachable, no secret sent), never a connection error.

**Ustaad Network share teasers:** `USTAAD_SHARE_SECRET` (32 or more random characters, `openssl rand -hex 24`, API
only). It signs the WhatsApp teaser links `/ustaad/s/{token}` (spec 23 § 10 step 7). Unset = the Share button answers
503 `SHARE_UNAVAILABLE`. Rotating it breaks every teaser link already sent.
**Optional, Ustaad Network:** `USTAAD_LOCATION_SECRET` (32 or more random characters, API only) turns on distance bands in Ustaad Discover. Set it once and keep it: a new key changes every member pair's noise, and repeated reads across keys could average the noise away (spec 23 SR-29). Unset = no distance bands.

The checks are in `apps/api/src/config.ts`. The Firebase service-account key **is** on the server, as the mounted file in the list above (Q93, 2026-11-14; `compose.yml` mounts it for the API and the worker). _Corrected 2026-12-24: this paragraph said that no key file goes on the server, the rule of 2026-11-13._ When all of these are filled in, uncomment `COMPOSE_PROFILES=api` and deploy (§ 5).

### 3.5a Turn the API on (api.mechdost.com)

The API starts only when every production check in `apps/api/src/config.ts` passes. Two of those settings are already handled by `compose.yml`:

- `TRUSTED_PROXY_HOPS=1`;
- `DATABASE_CA_CERT`: the public Supabase Root 2021 CA, `deploy/supabase-ca-2021.crt`, verified against the Mumbai poolers on 2026-11-13.

You add the rest:

1. **Rate-limit Redis (since 2026-11-24 on this server, not Upstash):** `redis` + `srh` run from `compose.yml`. On the server set, once: `T=$(openssl rand -hex 32); P=$(openssl rand -hex 32); printf "SRH_TOKEN=%s
UPSTASH_REDIS_REST_URL=http://srh:80
UPSTASH_REDIS_REST_TOKEN=%s
REDIS_PASSWORD=%s
" "$T" "$T" "$P" | bash /opt/mechdost/set-env.sh`. Local development keeps the in-memory limiter (or any Upstash-compatible URL). The free Upstash plan (500,000 requests a month) ran out on 2026-11-24 and took the API down; do not go back to it without a paid plan.
2. **Cloudflare Turnstile** (bot check on public forms): go to https://dash.cloudflare.com, then Turnstile, then Add widget. Use the hostnames `mechdost.com` and `localhost`, mode Managed. Copy:
   - the **secret key** into the local `.env` as `TURNSTILE_SECRET_KEY`;
   - the **site key** as `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. That one is also a GitHub variable (§ 3.4), needed when real sign-in is switched on.
3. **Copy the settings to the server** without showing them anywhere. Run this from the repo root (prefix with `!` in this Claude session). `set-env.sh` prints only the names it set:

```bash
grep -E '^(DATABASE_POOL_URL|DATABASE_URL|SUPABASE_URL|SUPABASE_SECRET_KEY|DATA_ENCRYPTION_KEYS|DATA_ENCRYPTION_KEY_ID|DATA_INDEX_KEY|FIREBASE_PROJECT_ID|FIREBASE_API_KEY|UPSTASH_REDIS_REST_URL|UPSTASH_REDIS_REST_TOKEN|TURNSTILE_SECRET_KEY)=' .env   | ssh ubuntu@13.207.157.3 'bash /opt/mechdost/set-env.sh'
```

**Do not copy** `DATABASE_CA_CERT` (a Windows path), `FIREBASE_AUTH_EMULATOR_HOST`, `GOOGLE_APPLICATION_CREDENTIALS`, or the Razorpay **test** keys. Production refuses all of them. 4. **Switch on:**

- `printf 'COMPOSE_PROFILES=api
' | ssh ubuntu@13.207.157.3 'bash /opt/mechdost/set-env.sh'`;
- then on the server: `cd /opt/mechdost && docker compose up -d --wait`.
- Check: `curl https://api.mechdost.com/health`. If the API does not start, `docker compose logs api` names each missing or invalid setting (names only, never values).

**Note:** the API then uses the same Supabase project as development, which is the user's choice for now (decisions 2026-11-13 "Hosting"). Create a production project before real customers.

### 3.6 DNS (you, at the registrar of mechdost.com)

Done 2026-11-13; kept for a rebuild. Before that, `mechdost.com` pointed at `2.57.91.91` (the registrar's parking page). The records:

| Type       | Name               | Value                                               | TTL                          |
| ---------- | ------------------ | --------------------------------------------------- | ---------------------------- |
| A          | `@` (mechdost.com) | `13.207.157.3`                                      | 300                          |
| A or CNAME | `www`              | `13.207.157.3`, or CNAME `mechdost.com` (as set up) | 300                          |
| A          | `api`              | `13.207.157.3`                                      | 300                          |
| CAA        | `@`                | `0 issue "letsencrypt.org"`                         | 3600 (optional, recommended) |

- **Delete** any other A or AAAA record on `@`, `www` and `api`; a leftover AAAA record breaks certificate issuance.
- **Check:** `nslookup mechdost.com` should show `13.207.157.3`. Caddy then gets the certificates within a minute of the next request, and no restart is needed.
- **Elastic IP:** the server needs an Elastic IP in AWS, or this address changes when the instance is stopped and started.

### 3.7 Switch deploys on

Once § 3.5 is done (§ 3.3 already is):

```bash
"/c/Program Files/GitHub CLI/gh.exe" variable set DEPLOY_ENABLED --body true
"/c/Program Files/GitHub CLI/gh.exe" workflow run deploy.yml   # first deploy without waiting for a push
```

Until `DEPLOY_ENABLED=true`, the workflow only builds and pushes images (which also proves the Dockerfiles still build), and the deploy job is skipped.

### 3.8 Ops alerts: server env and GitHub secrets (2026-12-02, founder: "warn me … WhatsApp and email both")

Server `/opt/mechdost/.env` (then `docker compose up -d api worker`; a plain restart keeps the old environment):

| Variable                | Value                                                               |
| ----------------------- | ------------------------------------------------------------------- |
| `OPS_ALERT_WHATSAPP_TO` | the founder's WhatsApp number(s), `+91…`, comma separated (PRIVATE) |
| `OPS_ALERT_EMAIL_TO`    | the founder's email address(es), comma separated (PRIVATE)          |
| `OPS_TLS_HOSTS`         | `mechdost.com,api.mechdost.com`                                     |

WhatsApp alerts reuse `WHATSAPP_PHONE_NUMBER_ID` + `WHATSAPP_ACCESS_TOKEN` (already set) and email reuses `RESEND_API_KEY`.
Check: `docker compose logs worker | grep worker_started` shows `opsAlerts {whatsapp: true, email: true, whatsappTo: 1,
emailTo: 1, dropped: 0, tlsHosts: 2}` (counts only). Then `pnpm ops:alert:test` (dry run) and once `--send`.

GitHub **repository secrets** for the outage watchdog and the deploy-failure alert (Settings → Secrets and variables →
Actions → New repository secret; never variables, they are public):

| Secret               | Value                                                                         |
| -------------------- | ----------------------------------------------------------------------------- |
| `OPS_WA_TOKEN`       | the WhatsApp access token (same as the server's `WHATSAPP_ACCESS_TOKEN`)      |
| `OPS_WA_PHONE_ID`    | the WhatsApp phone number id (same as `WHATSAPP_PHONE_NUMBER_ID`)             |
| `OPS_WA_TO`          | recipient number(s), `+91…`, comma separated                                  |
| `OPS_RESEND_API_KEY` | a Resend **sending** key (a separate key is best, so it can be revoked alone) |
| `OPS_EMAIL_TO`       | recipient email(s), comma separated                                           |

Optional repository **variable** `WATCH_EXTRA_URLS`: more `https://` pages to watch (for example one product page).
Test: Actions → Uptime watchdog → Run workflow (dry run ticked by default). Details: `monitoring.md` "Outage watchdog".

## 4. How a deploy works (zero downtime since 2026-12-01)

**Why:** until 2026-12-01 every deploy recreated the `web` and `api` containers in place, so visitors got about a minute of 502s (one deploy: 43 × 502 in Caddy's log between 07:30 and 07:32 UTC). Now each app has two slots, **blue** and **green**; the new release starts in the idle slot, and Caddy is switched over only once it is healthy.

1. **Trigger:** `CI` finishes green on `main`, and `Deploy` starts (`workflow_run`). A manual run (`workflow_dispatch`) takes an optional `ref`.
   - Since 2026-11-14, CI also builds both Docker images (job "Docker images (build only)"). A broken Dockerfile fails CI on every push and pull request, and never reaches the deploy.
   - **Since 2026-12-18 (faster releases, see § 4.3):** on a push to `main` that CI job also **pushes** `:<sha>` of both images (same build arguments and Sentry secret as Deploy, never `:main`) and writes the layer cache, next to the tests. Pull requests and manual runs still only build.
2. **Job `images`:**
   - checks out the exact tested commit;
   - if both `:<sha>` images already exist in GHCR (built by CI), only moves `:main` to them (about a minute); otherwise (manual run for an old commit, lean CI profile, CI image job failed) builds `apps/api/Dockerfile` and `apps/web/Dockerfile` with the GitHub Actions cache and pushes `:<sha>` and `:main`, as before;
   - uses the job's own token (no stored registry password).
3. **Job `deploy`** (only with `DEPLOY_ENABLED=true`) runs over SSH with the deploy key and the pinned host key:
   1. stops with a clear error if `/opt/mechdost/.env` is missing;
   2. copies `deploy/compose.yml`, `deploy/Caddyfile`, `deploy/supabase-ca-2021.crt`, `deploy/set-env.sh`, `deploy/release.sh` and the folder `deploy/errors/` to `/opt/mechdost/`;
   3. logs in to GHCR on the server with the job's short-lived token, and logs out afterwards;
   4. prunes unused images (room for the pull), then runs **`./release.sh <sha>`** on the server (below), then prunes again and prints `docker compose ps`.
4. **`release.sh`** (`deploy/release.sh`; live slots in `.slots`, tags in `.env`; `DRY_RUN=1 ./release.sh <tag>` prints every command without running anything):
   1. writes `IMAGE_TAG=<sha>` into `.env`; makes sure `slots/web.caddy` and `slots/api.caddy` exist (one line each, `to <service>:<port>`: the live slot);
   2. `docker compose up -d redis srh caddy` (shared services, left alone when unchanged), then validates and gracefully reloads Caddy;
   3. **per app, API first, then website:** write the new tag (`API_GREEN_TAG` and so on), `pull`, start the idle slot, wait until its container health check says `healthy` (up to 120 s, checked every 5 s), request it from inside Caddy's network (website `/`, a real page render, so a release whose pages 500 is never switched to even though its Docker health check, `GET /api/health`, only proves the server answers; **API `/ready`**, up to 15 tries 2 s apart; the self-test itself retries with backoff, 1 s up to every 30 s: `/ready` is 503 until the database answers and the sign-in wait script passed its startup self-test on the real Redis, decision 2026-12-03, so a slot that would refuse every sign-in is never switched to; Docker's health check and Caddy's active check stay on `/health`, so a running slot never flaps), write the new `slots/<app>.caddy`, `caddy validate`, `caddy reload`, wait 15 s for requests still running on the old slot (`DRAIN_SECONDS`), stop the old slot (30 s grace) and remove it, record the slot in `.slots`;
   4. restarts the worker on the new image (compose stops the old one first, so there is never a second copy; the jobs also lock their rows, so an overlap would be safe anyway);
   5. **if the new slot never becomes healthy** (or Caddy refuses the config), it is stopped, the old slot keeps serving, and the step fails with "nothing changed for visitors". Look at `docker compose logs --tail 100 <app>_<slot>`.
5. **Caddy** (`deploy/Caddyfile`) in front: `lb_try_duration 20s` / `lb_try_interval 250ms` make a request wait up to 20 s for an upstream instead of failing; `dial_timeout 2s` and passive `fail_duration 5s` skip a dead upstream; the API also has an active check on `/health` every 5 s. If a 502/503/504 still happens, the website answers with `deploy/errors/updating.html` ("Updating MechDost", English + Hindi, reloads itself every 5 s, no external files) and the API with a small JSON body, both with `Retry-After: 5`.
6. **Stack stays up (2026-11-16):** 45 s later the job checks again: every service `running` and the worker logged `worker_started`, else it fails and prints only the worker's event names (the Actions logs are public; read the log itself on the server).
7. **Public check:** a last, non-blocking step requests `https://mechdost.com/` from GitHub, to show whether the site is reachable from the internet.
8. **Warm the page cache:** since 2026-12-18 its own job `warm` (after `deploy`, no secrets, never fails the release), so the next release is not held back by it. It runs `node apps/web/scripts/warm-cache.mjs` (GET only, one page a second, 8 minutes at most) so the first visit to each shop and product page after the deploy is not a full render (spec 16, incident 2026-11-22). A failure here never fails the deploy.

**Concurrency:** one deploy at a time (`deploy-production` group, set on the `deploy` job since 2026-12-18, not on the whole run); a second one waits, a third replaces the second. The warm-up runs outside it.

### 4.3 Timings and caches (faster releases, 2026-12-18)

**Measured before (runs of 2026-12-18, push to site live):** CI 23 to 35 min (the `check` job alone 22 to 35 min: Prettier 1 min, typecheck + lint + all tests 20 to 31 min, production build 1.5 to 2 min; the api and db suites run their files one after the other, about 15 min each; browser suites 15 min: build 2 + Playwright 6 to 7 + state audit 5), then Deploy 19 min (images 7.5 to 8 min: API 2.2, website 4.5 to 4.8; deploy job 11.5 min: SSH release 2.3, **page warm-up 8**). Install was already cached (6 s). About 42 to 55 min in all.

**Now:** CI jobs run side by side and the longest one sets the time.

| CI job                 | What it runs                                                                                                                                                                       | Expected         |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `check`                | Prettier, typecheck + lint of every package, unit tests of web and shared                                                                                                          | 7 to 9 min       |
| `build`                | `turbo run build`                                                                                                                                                                  | 2 min            |
| `unit-shards` (8 jobs) | api and db vitest, each in 4 slices (`--shard=i/4`)                                                                                                                                | 4 to 5 min each  |
| `e2e-demo` (3 shards)  | six specs on the demo build (nine files), `--shard=i/3`                                                                                                                            | 5 to 6 min each  |
| `e2e-audit`            | UI state audit and the JS weight of the demo build, both report-only                                                                                                               | 8 min            |
| `images` (web, api)    | build, on main also push `:<sha>`                                                                                                                                                  | 3 to 5 min       |
| `web-real-mode`        | real sign-in build; checkout browser suite and the JS budget on it, both blocking                                                                                                  | 9.5 min          |
| `e2e-real` (2 shards)  | on its own real sign-in build: the Hindi crawl of every page except My Vehicles and the delivery portal, and every spec in `apps/web/e2e/real` (456 tests on 2026-12-25, blocking) | about 6 min each |

The slowest job still sets the time: `check`, 8 min 10 s on 2026-12-24 (whole run 8 min 18 s). The two new jobs of that day run beside it: measured on GitHub on 2026-12-24 (run 51570727217, branch run), `e2e-real` 6.0 and 4.5 min, `web-real-mode` 9.5 min (5 min 54 s of it the Chromium install from a slow package server), `check` 7.5 min. **A red UI state audit in a green run: leave it. "Re-run failed jobs" completes CI again and deploys that commit again, also when a newer release is live.** A stalled Ubuntu package server (866 s on 2026-12-23) is waited out for 16 min; `e2e-audit` only prints and cannot stop a release (`continue-on-error`, each step with its own limit). The free plan runs 20 jobs at once: a push now starts 19.

Expected CI about **9 to 10 min**, Deploy about **4 to 5 min** (images re-tag 1 min, release 2.5 min, 45 s settle, smoke), so push to live **about 14 to 16 min**, then the warm-up runs on its own. Every gate still runs and no test was removed or weakened. The lean profile (`CI_PROFILE=lean`) keeps its single `check` job and is unchanged.

**Caches:** pnpm store (`actions/setup-node` `cache: pnpm`, was already on); Docker layers in the GitHub Actions cache, scopes `web` and `api`, `mode=max`, written by CI on main pushes and by Deploy when it has to build (GHA cache limit 10 GB per repository, oldest evicted first; chosen over a GHCR registry cache because the images are small enough for it and it needs no extra package, switch to `type=registry,ref=ghcr.io/prathamsahu280/mechdost-web:buildcache,mode=max` if evictions show up as slow builds); Playwright Chromium (`~/.cache/ms-playwright`, key = lockfile) on every profile; only `e2e-demo` writes it, the other browser jobs read it. Not done on purpose: turbo cache (task inputs change with every push, so little reuse), Next.js build cache outside the lean profile (it would add a few hundred MB to every run and push the Docker layers out of the 10 GB), and a `pnpm fetch` Dockerfile layer (no longer on the critical path; untestable on the founder's PC).

**Bust a cache:** change `pnpm-lock.yaml` (pnpm and Chromium keys), or in the repository's Actions page, Caches, delete `buildx-*`/`index-*` entries (Docker layers), or `gh cache delete --all`. A full cache miss costs one slow run, nothing else.

**Things to know:** (1) CI now needs `packages: write` on the `images` job and the Sentry secret on main pushes (same ones Deploy used; pull requests get neither). (2) `:<sha>` images may exist for commits whose tests failed; only `:<sha>` is pushed and the server only pulls the sha a green Deploy names, so they are never run. (3) Check names changed (`Browser suites (demo mode) 1/3`, `Unit tests (api 1/4)`, ...): if a branch protection rule lists required checks, update it. (4) Keep the build arguments of CI's `images` job and Deploy's identical, or Deploy misses the cache and rebuilds. **Roll back:** `git revert` the commit that introduced § 4.3 (both workflows); nothing outside the two workflow files changed.

**Memory budget (server 1.9 GB RAM + 2 GB swap).** Container limits in `deploy/compose.yml`: web 512 MB, API 448 MB, worker 256 MB, srh 160 MB, Caddy 128 MB, Redis 96 MB = 1,600 MB; measured use before this change about 1.4 GB.

**Expected after the RAM change (2026-12-01; verify with the commands in `docs/runbooks/monitoring.md` § Memory):** API about 140 to 180 MB (was 369 MB: runtime source maps about 124 MB and the 121 MB GeoIP file gone, heap capped at 256 MB), worker about 100 MB (was 141 MB, heap cap 160 MB), web below 330 MB (was 358 MB, heap cap 320 MB, in-memory page cache 32 MB). Heap caps (`--max-old-space-size`) sit about 25 to 40 % under each container limit so code, buffers and sharp fit outside the heap: API 256 of 448 MB, worker 160 of 256 MB, web 320 of 512 MB. Total about 1.0 GB steady state, so a release peak is about 1.3 GB. During a release one extra container runs: first an API (limit 448 MB), then, after the old API is gone, a web container (limit 512 MB). The apps are switched **one after the other, never both at once**, so the peak is the steady state plus one container, about 1.4 GB + 0.3 to 0.5 GB = **1.7 to 1.9 GB**: tight, and it relies on swap for a minute. Before the first rollout measure the real numbers (`free -m; docker stats --no-stream` on the server, and again in the middle of a release). If swap use during a release is more than a few hundred MB, either raise the instance to 4 GB (t3.medium, also noted in § 8) or stop the worker for the release (`docker compose stop worker` before `release.sh`; the script starts it again). The worker is the cheapest thing to pause: it only sends queued messages, which wait in the outbox.

**What changes for visitors:** nothing. In-flight requests finish on the old slot (drain), new ones go to the new slot. A tab that stays open across a deploy still needs the version-skew reload (decisions 2026-12-01, `lib/version-skew.ts`): that is a separate matter from downtime.

### 4.4 Release checklist, and the browser tests before a release (founder 2026-12-22)

CI runs six specs on the demo build on every push (shell, demo-flows in four files, hindi-coverage, ustaad-photo-swipe, ustaad-shell, admin-hidden), and on the build customers get the checkout suite and everything in `e2e/real`, plus the UI state audit. The other
spec files (about 60: money, orders, roles, partner portals, compare, garage, Mechanic Network, admin shell, …) run **before each release**, not on a
schedule and not on every push (Actions minutes get scarce when the repository goes private; a full pass is at least 100 runner-minutes).

Release checklist, from the repository root, before the push that releases (main pushes deploy). GitHub runs the full suites on every push, and a red run never deploys (§ 4), so the local gate is only what the change can reach:

1. **Independent review:** someone who did not write the code says it can ship.
2. **Local gate:** `pnpm format:check`, `pnpm typecheck`, lint of the **whole** web package (`pnpm --filter @mechdost/web lint`, not only the changed files) and of every other package touched, then `pnpm test:affected` (the tests a change can reach plus a 2-minute smoke set; it runs everything by itself when config, the lockfile or CI files change). Decision 2026-12-22 "Test clean-up and affected-only local gate"; before that, step 1 was the full `pnpm check`.
3. **JS table**, when web code changed: `STATE_AUDIT_TURNSTILE_KEY=audit-fake-site-key node apps/web/scripts/state-audit-api-build.mjs`, then in `apps/web` `pnpm exec playwright test -c playwright.js-budget.config.ts` (spec 16; the same check blocks in CI). No page over 180 KB, and look at the page with the least room. The way past it for a security update: § 4.5. **On the same build** `pnpm exec playwright test -c playwright.real.config.ts` (about 5 minutes; blocks in CI too): a new call in the header, a portal or any crawled page stops the release until the pretend API answers it, and lint, typecheck and the unit tests do not see that.
4. **Browser tests:** `node apps/web/scripts/e2e-release.mjs`: builds the demo web, runs every spec file in `apps/web/e2e` (desktop 1440 and phone 390), builds the real-sign-in copy with the mocked API
   and runs the real-build specs (list in `ui-testing.md` § 7). About 1.5 hours on a quiet office PC, up to 3 hours while other work runs (2 workers; leave the PC alone meanwhile). Ports 3100, 3101, 3103, 3104, 3107, 3108, 3109, 3110 and 4100 must be free: the script refuses to start otherwise, so it never tests another server. Flags: `--skip-build` (reuse the builds),
   `--demo-only`, `--api-only`, `--shard=1/4`. The JSON report is `apps/web/test-results/e2e-release-demo.json`; `node apps/web/scripts/e2e-summary.mjs <report>` lists failures.
5. A red test is either a real bug (fix it, add the test that would have caught it) or a test that fell behind a founder-approved change (update it to assert behaviour:
   roles, outcomes, not exact copy or dates). Never skip or weaken a test that guards money, orders, permissions, consent, payments, Hindi coverage or a founder rule.
6. **Migrations by hand** (§ 6) before the push, then push to `main`, one release at a time.
7. **Live check** after the deploy: the image tag is the pushed commit (§ 5), no 5xx in the deploy window (§ 4.2), and the changed screen in a browser on https://mechdost.com. Never request many live pages at once: a bulk check of 2,816 addresses caused the incident of 2026-12-21.

When the PC is busy, step 4 can run on GitHub: Actions → "Browser tests, every spec (manual)" → Run workflow (4 shards for the demo suite and one job for the real-sign-in specs; artifacts
`e2e-full-demo-N`, failing tests listed in each job's summary). It never blocks the deploy.

### 4.5 When the JS budget stops a security update (2026-12-24)

CI refuses a release when one of the twelve weighed pages needs more than 180 KB of JavaScript before it works (step "JS budget of the real build", job `web-real-mode`). The normal answer is a cut (spec 16 lists where weight was found). A **security update** never waits for that. A person with admin rights on the repository sets a last day for "print only":

```bash
"/c/Program Files/GitHub CLI/gh.exe" variable set JS_BUDGET_REPORT_ONLY_UNTIL --body 2026-12-31   # a day, at most 7 days ahead
# then re-run the failed job, or push
"/c/Program Files/GitHub CLI/gh.exe" variable delete JS_BUDGET_REPORT_ONLY_UNTIL                  # as soon as the page is lighter
```

- Through that day (India time) the step still measures, names every page that is over and puts a warning on the run, "JS limit not enforced"; it does not fail. The next day it blocks again by itself.
- A value that is not a day, is in the past or is more than seven days ahead is ignored, and the run carries a warning that says so ("JS limit enforced, the variable changes nothing"). Delete such a value.
- It is a repository variable so that no commit carries it by accident. **That is a rule, not a lock:** `gh` on the founder's PC has admin rights, so an agent could set it. Agents ask the founder and never set it.
- Write the reason and the page into `docs/progress.md` when you set it, with the cut that is due.
- It opens the JS budget only. Every other check still blocks.
- **When another check holds the security update** and cannot be repaired in time: Actions → Deploy → Run workflow with the commit as `ref`. A run by hand does not ask whether CI was green, so it skips **every** check (it builds the images itself when CI did not). The founder decides that, never an agent. Migrations first (§ 6), look at the site right after, and write the reason and the red check into `docs/progress.md`.

### 4.1 First release after this change (one-time switch from the single-slot layout)

The old layout ran services `web` and `api`. `release.sh` detects them (compose labels) as slot `legacy`, starts `blue` next to them, switches Caddy, then removes the old containers. Only the Caddy container is recreated once (it gains two new mounts), which closes port 443 for a few seconds: do it when traffic is low. Everything else switches without a gap. The exact steps for the lead are in the progress ledger entry of 2026-12-01 (zero-downtime deploys).

### 4.2 Check that a release was invisible (zero 502s)

Caddy's access log is JSON in the `caddy_logs` volume. After a deploy, look for 5xx in the deploy window:

```bash
cd /opt/mechdost
# every 502/503/504 since the last 30 minutes (expect no lines)
docker compose exec -T caddy sh -c 'cat /var/log/caddy/access.log' | grep -E '"status":(502|503|504)' | tail -20
# the same count per minute, to compare with the deploy's start and end
docker compose exec -T caddy sh -c 'cat /var/log/caddy/access.log' | grep -oE '"status":50[234]' | sort | uniq -c
```

Who is calling (bots, crawlers, the website's own server): `bash /opt/mechdost/bot-report.sh --hours 24` (copied by
every deploy; `docs/runbooks/traffic.md` "Bot report"). `docker compose logs caddy` shows only Caddy's own messages, not
the visitor lines. The ready-to-enable scraper block and page rate limit are in `docs/runbooks/traffic.md`.

Expected: nothing in the deploy window. While watching a release you can also run `while sleep 0.5; do curl -s -o /dev/null -w '%{http_code}\n' https://mechdost.com/; done | uniq -c` from your machine: only `200` (a request that lands in a switch is slower, never an error).

## 5. Everyday operations

All commands run on the server (`ssh ubuntu@13.207.157.3`, then `cd /opt/mechdost`), unless they say `gh`.

| Task                         | Command                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What is running              | `docker compose ps` · `cat .slots` (live slot per app) · `grep IMAGE_TAG .env`                                                                                                                                                                                                                                                                                                              |
| Logs (follow)                | `docker compose logs -f web_blue` (or `web_green`, see `cat .slots`) · `… api_blue` · `… caddy` (last hour: `--since 1h`)                                                                                                                                                                                                                                                                   |
| Restart one service          | `docker compose restart worker` · for web or API prefer `./release.sh $(grep ^IMAGE_TAG= .env \| cut -d= -f2)` (swaps to the other slot, no downtime); `docker compose restart web_blue` (live slot per `cat .slots`) is a short outage                                                                                                                                                     |
| Settings changed in `.env`   | web or API settings: `./release.sh $(grep ^IMAGE_TAG= .env \| cut -d= -f2)` (re-creates the app in the idle slot and switches, no downtime); other services: `docker compose up -d` (it never touches the blue/green slots: they have profiles)                                                                                                                                             |
| Turn the API on or off       | set or unset `COMPOSE_PROFILES=api` in `.env`, then `docker compose up -d --remove-orphans`                                                                                                                                                                                                                                                                                                 |
| Deploy the latest `main` now | `gh workflow run deploy.yml`                                                                                                                                                                                                                                                                                                                                                                |
| **Roll back**                | `gh workflow run deploy.yml -f ref=<older commit sha>`. The image is rebuilt from that commit, or reused from cache. On the server only, as an emergency, also without downtime: `./release.sh <older sha>` (needs `docker login ghcr.io` with a token that can read packages, and the older images still in GHCR). Both ways swap to the idle slot, so a rollback is as gentle as a deploy |
| Memory and disk              | `docker stats --no-stream` · `free -h` · `df -h /` · `docker system df`                                                                                                                                                                                                                                                                                                                     |
| Free disk                    | `docker image prune -af` (keeps the running images). Every deploy now does this before the pull and after the stack is up, and logs `df -h /` both times (incident 2026-11-15: the 19 GB disk filled with old release images after ~8 deploys in a day; the pull failed with "no space left on device" and the old release kept running)                                                    |
| Certificates                 | `docker compose logs caddy \| grep -i -E "certificate\|acme"`                                                                                                                                                                                                                                                                                                                               |

### 5.1 GeoIP file for the device list's rough place (2026-11-28)

The "Where you're signed in" list shows "Near Raipur, Chhattisgarh" from the free **DB-IP City Lite** file (CC BY 4.0, credit
shown on the screen). The file is not in git and not downloaded by the app: you put it on the server, once, then monthly.
Without it everything works and no place is shown. The compose file mounts `/opt/mechdost/geoip` read-only into the API as
`/geoip` and sets `GEOIP_CITY_DB=/geoip/dbip-city-lite-in.mmdb` (since 2026-12-01 the **India-only copy**, 4 MB; the 125 MB world
file was read whole into the API's memory, about 121 MB of its RSS). Outside India no place is shown (same as no match).

```
cd /opt/mechdost && mkdir -p geoip && cd geoip
M=$(date +%Y-%m)    # the file for the current month is published on the 1st; use the previous month before it exists
curl -fL -o dbip-city-lite.mmdb.gz "https://download.db-ip.com/free/dbip-city-lite-$M.mmdb.gz"
gunzip -f dbip-city-lite.mmdb.gz && ls -l dbip-city-lite.mmdb
# Shrink to the India-only file the API reads (tool is in the API image; ~15 s, needs ~400 MB free RAM for a moment):
docker run --rm -e NODE_OPTIONS=--max-old-space-size=1024 -v /opt/mechdost/geoip:/geoip --user 1000 \n  ghcr.io/prathamsahu280/mechdost-api:main node dist/geoip-india.mjs /geoip/dbip-city-lite.mmdb /geoip/dbip-city-lite-in.mmdb
ls -l dbip-city-lite-in.mmdb && rm dbip-city-lite.mmdb   # ~4 MB; keep the world file only while shrinking
docker compose restart api   # first time only; later refreshes are picked up by the running API without a restart
```

- **Refresh monthly** (same commands; the output is written to a temp name and renamed, so the reload never sees a half file). The API watches the file and reloads it.
- If the download page changes, get the "IP to City Lite" MMDB from https://db-ip.com/db/download/ip-to-city-lite.
- Check: `docker compose logs api | grep geoip` shows `geoip_ready` (or `geoip_unavailable` with the reason).
- The mapping from the compose file: if `geoip/` did not exist when the API started, Docker created it empty; download the
  file and restart the API once.

**Migration 0117 (user_sessions) must be applied BEFORE the deploy** that contains the device list (§ 6): the sign-in route
writes a row on every password sign-in and logs `session_row_failed` (sign-in still works, as an "earlier sign-in") if the
table is missing.

## 6. Database migrations (manual, before deploying code that needs them)

The database is Supabase, and nothing on the server touches the schema. When a commit adds a migration (`packages/db/drizzle/NNNN_*.sql`):

0. **Forgotten migrations stop the deploy, not the shop** (2026-12-25): the API and the worker look at their start for the columns the code cannot do without (`packages/db/src/repo/schema-check.ts`) and stop with the log line `migration_missing`; the new version never becomes healthy and the old one stays. Add a line there for every migration whose absence would break more than its own feature.
1. Read the migration. It must be backward compatible (expand first, contract later; spec 14), because the running API keeps using the old code until the deploy finishes.
2. From your machine: `pnpm db:migrate` (uses `DATABASE_URL` from your local `.env`).
3. Then deploy (push or `gh workflow run deploy.yml`).

`pnpm db:migrate` reads the `.sql` files and `drizzle/meta/_journal.json`, never a schema snapshot. The snapshot is left out of the image builds (`.dockerignore`, 2026-12-24).

When a separate production Supabase project exists, migrations move into the pipeline, as a step before `up` that runs the API image's migrate command.

## 7. Security notes

- **Secrets:** they live only in `/opt/mechdost/.env` (mode 600) and in the GitHub environment `production` (secrets `DEPLOY_SSH_KEY`, `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_KNOWN_HOSTS`; main branch only). They are never in images (`.dockerignore`), the repo, variables or logs.
- **Pinned sources:** actions are pinned by commit SHA, and the Node and Caddy images by digest (hard rule 4). To update one, replace the SHA or digest in the same change as the version comment.
- **Containers:**
  - all run as non-root, with `no-new-privileges` and memory limits (web 512 MB, API 448 MB, worker 256 MB, Caddy 128 MB);
  - the API runs on a read-only filesystem;
  - only Caddy publishes ports (80/443).
- **Headers:** security headers (CSP, HSTS preload, frame and referrer policy) come from `apps/web/next.config.ts` and the API. Caddy adds HTTPS and compression only.
- **Rate limits:** the API trusts one proxy hop (`TRUSTED_PROXY_HOPS=1`, Caddy), so each client's real IP is used.
- **Removing the deploy key:** delete its line (`github-actions-deploy@mechdost`) from `~/.ssh/authorized_keys` on the server, then delete the `DEPLOY_SSH_KEY` secret of the `production` environment.
- **Server patching:** security updates install automatically (unattended-upgrades). Reboot for kernel updates when convenient: `sudo reboot`. The containers come back by themselves (`restart: unless-stopped`).

### 7.0 PDF reader (poppler), added 2026-11-29

The quote check reads a customer's PDF with poppler, never with a model (spec 18 "research applied", decision 2026-11-29). It stays OFF until `GARAGE_AI_ENABLED` and the admin switch are on, but the package is in the image from now on.

- **Where:** `apps/api/Dockerfile` run stage installs `poppler-utils` (`pdftotext`, `pdftoppm`) and `fonts-dejavu-core` with apt. `util-linux` (`prlimit`) is already in the base image. Non-Latin fonts that a PDF does not embed are not rendered; embedded fonts (almost every Word, browser and Tally export) are.
- **Pinned:** `ARG POPPLER_UTILS_VERSION` (Debian bookworm security build, `22.12.0-2+deb12u3` at the time of writing). An exact pin fails the build once Debian replaces that build: that is on purpose (the build tells you to look at the patch). **At every image rebuild:** run `docker run --rm node:24.22.3-bookworm-slim sh -c 'apt-get update -qq && apt-cache policy poppler-utils'`, read https://security-tracker.debian.org/tracker/source-package/poppler, and bump the ARG in the same commit as the digest.
- **Sandbox (all in `pdf-reader.ts`):** no shell, 10 s timeout, `prlimit --as=400000000 --cpu=10 --fsize=20000000`, only PATH in the environment, a private temp directory on the `/tmp` tmpfs removed afterwards, 4 MB output ceiling, one PDF at a time. The API container is non-root, `read_only`, `no-new-privileges`, and has no reason to reach anything but Anthropic, Firebase and the database.
- **Memory:** the API container limit is 448 MB; the 400 MB address-space cap makes poppler fail its own allocation first. When the quote check is switched on, watch `docker stats` once with a 400 KB scanned PDF; raise `mem_limit` of `api` in `deploy/compose.yml` (suggest 576m) if the API restarts.
- **Check after a deploy:** `docker compose exec api sh -c 'pdftoppm -v; prlimit --version'` prints both versions.
- **Without poppler** (a development machine): a PDF is answered `PDF_UNREADABLE` ("send a photo"); photos and typed text work.

### 7.1 QA Turnstile bypass (TEMPORARY, decision 2026-11-27)

A narrow, time-boxed bypass of the "are you human" check for the QA test accounts only (founder ruling R3, plan
`docs/qa/ustaad-simulation-plan-2026-11-27.md` § 2.2). Code: `apps/api/src/auth/qa-turnstile-bypass.ts`, one call in
`apps/api/src/server.ts`. Applies to password sign-in (`/v1/auth/password`) and Ustaad join (`/v1/ustaad/join`) only;
rate limits, lockouts, passwords, the staff phone code and permissions are unchanged.

**Build the allowlist (lead, on the repo machine; never paste raw values into a log, issue or chat):** pick a fresh key
of at least 32 characters. Put the subjects in a local file outside the repo, one per line, in the canonical form the
API hashes: `phone:+91XXXXXXXXXX` (E.164), `email:<lower-case address>` or `user:<users.id uuid>`. Then, in **Git
Bash** (bash syntax; checked 2026-11-27 against `qaBypassHash`):

```
QA_KEY='<key>' node -e "const c=require('node:crypto');const f=require('node:fs');console.log(f.readFileSync(process.argv[1],'utf8').split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>c.createHmac('sha256',process.env.QA_KEY).update(l).digest('hex')).join(','))" <path-to-local-file>
```

This is exactly `qaBypassHash` (a unit test pins the canonical form). At most 30 entries. Each account needs its
phone line (sign-in) and its `user:` line (join).

**Turn on:** in `/opt/mechdost/.env` set `QA_TURNSTILE_BYPASS_IDS=<hashes>`, `QA_TURNSTILE_BYPASS_KEY=<key>`,
`QA_TURNSTILE_BYPASS_UNTIL=<start + 6 h, ISO-8601 UTC ending in Z>` (more than 12 h ahead, or a malformed value, and the
API refuses to start: the new container exits and restarts in a loop, so the API is down until you fix the value and
restart — check the window before restarting). Restart the API
(`docker compose --profile api up -d api` in `/opt/mechdost`, or the normal deploy) and confirm the log line
`qa_turnstile_bypass_on {until, entries}`. Each use logs `qa_turnstile_bypass_used` and writes one `audit_log` row
`security.turnstile_bypassed` (route, subject kind, user id or the first 8 hex of the identifier hash, request id).

**Turn off:** delete the three lines, restart the API, confirm `qa_turnstile_bypass_off`. After `UNTIL` it is off by
itself (a restart then logs `qa_turnstile_bypass_expired`: clear the lines; only some of the three set logs
`qa_turnstile_bypass_incomplete` and stays off). Record both times in the run's settings ledger. The founder chose to keep the code dormant (decision 2026-11-28), so it is not reverted; to remove it later: `git revert` the bypass commit, or by hand: delete
`apps/api/src/auth/qa-turnstile-bypass.ts` **and** `apps/api/test/qa-turnstile-bypass.test.ts`, unwrap the verifier in
`server.ts`, drop the three names from `.env.example`, `deploy/env.server.example` and this section (the `verifyFor`
interface can stay).

## 8. Troubleshooting

| Symptom                                                                    | Likely cause                                                                                                                                                                                                                                      | Fix                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deploy fails "`.env` is missing"                                           | § 3.5 not done                                                                                                                                                                                                                                    | Create `/opt/mechdost/.env`.                                                                                                                                                                                          |
| Deploy fails at `ssh` / host key                                           | Deploy key not on the server, or the server was rebuilt                                                                                                                                                                                           | § 3.3 (re-run the `ssh-keyscan` line).                                                                                                                                                                                |
| Deploy fails in `release.sh` ("not ready (/ready)")                        | The new API slot never became ready: the database is unreachable or the sign-in wait script failed its startup self-test (`signin_throttle_selftest_failed` in the log and Sentry: the Redis refused the Lua script). Visitors kept the old slot. | `docker compose logs --since 10m api_<slot> \| grep -E 'signin_throttle_selftest_failed\|not_ready'`; fix the Redis (Upstash plan, Serverless Redis HTTP version) or roll back the script change.                     |
| Deploy rolls back in `release.sh` ("smoke test failed")                    | A database-backed route returned 5xx or took over 5 s on the new slot; the old slot kept serving. Read `docker compose logs api_<new>`; see the pool policy below                                                                                 |
| Deploy fails in `release.sh` ("did not become healthy")                    | New container unhealthy; visitors were not affected, the old slot kept serving. `docker compose logs --tail 100 <app>_<slot>`                                                                                                                     | `docker compose logs --since 10m api` (or `web`). The API prints which production setting is missing. Roll back if needed.                                                                                            |
| `https://mechdost.com` does not load, `http://13.207.157.3` does           | DNS not pointing here yet, or ports closed                                                                                                                                                                                                        | § 3.6 / § 3.2; then `docker compose logs caddy`.                                                                                                                                                                      |
| Certificate errors in Caddy logs (`2.57.91.91: … no application protocol`) | Let's Encrypt still saw the old DNS answer from its cache just after the records changed (seen 2026-11-13), or an extra AAAA record, or port 80 closed                                                                                            | Check the authoritative answer (`nslookup mechdost.com hermes.dns-parking.com`). Once it is right, `docker compose restart caddy` retries at once (otherwise Caddy backs off and may try ZeroSSL, which can be slow). |
| 502 on `api.mechdost.com`                                                  | API not enabled (`COMPOSE_PROFILES=api` missing) or crashed                                                                                                                                                                                       | § 3.5; `docker compose ps`.                                                                                                                                                                                           |
| Site slow, server swapping                                                 | Out of memory (a release briefly runs one extra container, § 4)                                                                                                                                                                                   | `docker stats`; the instance may need 4 GB (t3.medium) when the API and worker both run.                                                                                                                              |

### Database pool and driver settings (policy, 2026-12-13)

Founder 2026-12-12: "make sure these issues dont fucking happen again". The 6 h pool lifetime of 2026-12-10 caused ~30 h of
504s (`runbooks/incidents/2026-12-12-db-pool-504.md`). A change to `max_lifetime`, `idle_timeout`, `max`, `max_pipeline`,
`prepare`, `fetch_types`, TLS or the pooler mode/port needs:

1. a written **risk note** in the commit message (what could hang, what the egress or latency gain is, how it was tested);
2. a **soak of at least 2 hours** live, watching API p95 and 5xx in Admin, System health and `/ready`, before the next change;
3. a ready **rollback**: `./release.sh <previous sha>` (blue/green keeps the old image in GHCR), and the old value noted.

What guards a deploy now: the new API slot must pass `/ready` (database answers through the request pool), then after the
Caddy switch `release.sh` calls `/v1/catalogue/products?limit=1`, `/v1/geo/pincode/492001` and a junk `POST /v1/auth/password`
on it (2xx, 2xx, 4xx, each within `SMOKE_MAX_SECONDS`, default 5). Any 5xx, no answer or slow answer restores the previous
slot file, reloads Caddy, stops the new slot and fails the deploy; the old slot is still running (stopped only after the
drain). The Deploy workflow's last step repeats the four requests against `https://api.mechdost.com`. Docker's health
check on the API image calls `/ready` (a dead database path shows `unhealthy` in `docker compose ps`); Caddy's active check
stays on `/health` so a short database blip does not take the whole API out of rotation.

## 9. Not covered yet (queued)

- A production Supabase project and migrations in the pipeline (§ 6).
- ~~The background worker as a compose service~~ — **added 2026-11-14**: service `worker` in `deploy/compose.yml` (same API image, `node dist/worker.mjs`, profile `api`, 256 MB, no port, health check off). It sends the outbox (WhatsApp, email), expires shop offers, releases stock holds, expires unpaid online orders, resumes ended pauses, bridges WhatsApp replies into support tickets and runs the live relay. Logs: `docker compose logs -f worker` (`worker_started` lists the channels). Trial-run on the server before the first deploy: started cleanly with the WhatsApp channel.
- ~~Uptime monitoring and error tracking (Sentry), and alerts~~ — **built**: Sentry 2026-11-14, ops alerts and the watchdogs December 2026 (`docs/runbooks/monitoring.md`).
- **Backups are not automatic yet.** The Supabase free plan has no downloadable backups (`docs/runbooks/monitoring.md`), and the founder chose "backup later" (Q-OPS-3, 2026-12-03). _Corrected 2026-12-24: this line said that Supabase handles the database._ The server holds no data except Caddy's certificates, which are re-issued automatically.

## Before the public launch (checklist)

Items decided to happen before going public; tick them off here.

- [x] Hide the demo-only controls: "advance" (orders, service requests, applications), "demo reply" and "demo offer" (Q86, user 2026-11-14). Done 2026-11-14: `SHOW_DEMO_CONTROLS`.
- [x] Switch the website from the browser demo to real sign-in and the API (data switch), so seller onboarding links the shop owner on sign-in (Q89). Done 2026-11-22.
- [ ] Demo data off (Q21: "Demo off before public launch, date TBD"). The website's demo mode has been off in production since 2026-11-22 and its code is being removed (decision 2026-12-23); whether seeded rows are left in the live database was not checked for this note.
- [ ] **Firebase Auth email templates** (user 2026-11-16, changed 2026-11-24): the sign-up verification and
      password-reset emails are now **sent by our API through Resend** with our own layout (en/hi) and links to
      `https://mechdost.com/auth/action` (decision 2026-11-24: Firebase refused a custom action URL,
      `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`). Firebase's own templates and sender domain are no longer used for them and
      are not to be changed from the repo or the session. Before launch (user): Resend set up (`RESEND_API_KEY`,
      `EMAIL_DOMAIN`, `noreply@` sender, `docs/runbooks/email.md`) and `WEB_BASE_URL=https://mechdost.com` on the API
      and worker; send one real verification and one reset email end to end.
- [ ] Test API's emails use `WEB_BASE_URL=https://mechdost.com` (a local API defaults to `http://localhost:3000`, so its
      email logo and links do not load in mail clients; real-API pass 2026-11-16).

### The real-mode switch, step by step (planned for 2026-11-16, done 2026-11-22)

History: the live site has run in real mode since 2026-11-22 and on live Razorpay keys since November 2026. Kept as the order to follow for a rebuild or another city's site.

1. **Firebase web config as repository variables.** These values are public: they ship in the browser. Copy them from the Firebase console (Project settings → Your apps → Web app):
   - `NEXT_PUBLIC_FIREBASE_API_KEY`
   - `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
   - `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
   - `NEXT_PUBLIC_FIREBASE_APP_ID`
   - Web push (optional until Q103; runbook `docs/runbooks/push.md`): `NEXT_PUBLIC_FIREBASE_VAPID_KEY` and `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`. Both public; the "Turn on notifications" card shows only when both are set.

   Set each one with `gh variable set NAME --body "…"`. The deploy passes them to the website build (added 2026-11-14).

2. **Firebase console → Authentication:**
   - Settings → Authorized domains includes `mechdost.com`.
   - Phone sign-in is enabled.
   - SMS region policy is set to India only (security baseline).
3. **Before real customers: Razorpay live.**
   - Remove `RAZORPAY_ALLOW_TEST_KEYS` from `/opt/mechdost/.env`.
   - Set the live `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
   - Add a live-mode webhook with its secret in `RAZORPAY_WEBHOOK_SECRET`.
   - Set `NEXT_PUBLIC_RAZORPAY_KEY_ID` to the live key id.
   - Redeploy.
   - Test keys are allowed only during pre-launch testing (payments runbook).
     **Online payments:** set `NEXT_PUBLIC_RAZORPAY_KEY_ID` (public key id). Without it, checkout offers cash on delivery only. Test keys take test payments only.
4. **Database migrations applied** (§ 6). 0044 was applied 2026-11-14.
   - **Service-area PIN codes** (after migration 0048), from a machine with the root `.env`:
     - `pnpm db:seed:pincodes --dry-run` checks `packages/db/seed/raipur-pincodes.json` and prints how many PINs are active;
     - `pnpm db:seed:pincodes` adds the missing PINs and names the five existing ones. It never deletes a PIN and never
       switches an existing one on or off, so it is safe to run again.
     - Then open Admin → Settings → Service area and switch PINs on or off there (a reason is required).
   - **Area names** (after migration 0160): `pnpm db:seed:pincode-localities --dry-run` checks the file; `pnpm db:seed:pincode-localities`
     adds every Chhattisgarh post office, Raipur neighbourhood and curated alias (add-only, safe to repeat; needs `pnpm db:seed:cg-pincodes`
     first so every PIN exists). Rebuild the file with `python -I -X utf8 packages/db/scripts/build-pincode-localities.py --directory <2026 directory csv>`.
   - **PIN boundaries** (after migration 0128): `pnpm db:seed:pincode-areas --dry-run` prints the file's size;
     `pnpm db:seed:pincode-areas` adds a polygon for every PIN already in a live city (add-only, safe to repeat) and lists active PINs
     still without one; `--update` refreshes polygons nobody replaced. Run it after the PIN codes seed; without it "use my location"
     keeps showing the nearest-PIN choices. Replace one PIN's outline in Admin → Settings → PIN areas.
   - **Roadside districts** (migration 0159, founder 2026-12-10): `pnpm db:seed:cg-districts` (dry run) lists the PINs whose
     `pincodes.district` is empty and the district each would get; `pnpm db:seed:cg-districts --apply` fills them. Add-only: a
     district already set is never changed and no PIN is added. Run it after `pnpm db:migrate` and `pnpm db:seed:cg-pincodes`.
     A PIN with no district is closed for roadside unless it is in the extra-PIN list (Admin > Roadside > Settings).
   - **Migration 0051 (shop management: free-delivery override, standing reason codes, shop hours; backfills
     `shop_users`)** is needed by the shop screens below; apply it before deploying that code.
5. **Flip the switches:**
   - `gh variable set NEXT_PUBLIC_AUTH_MODE --body firebase`
   - `gh variable set NEXT_PUBLIC_DATA_MODE --body api`
   - Re-run the Deploy workflow (`gh workflow run Deploy`) or push a commit.
6. **First admin:**
   - Sign up on mechdost.com with the owner's phone.
   - Then, from a machine with the root `.env`: `pnpm db:grant-role --phone +91XXXXXXXXXX --role super_admin --reason "Launch: owner"`.
   - Sign out and in again (staff two-step).
7. **Content:**
   - Admin → Catalogue → Add product / Import CSV (`docs/runbooks/catalogue-import.md`).
   - **Add the first shop** (spec 07 "Shop management on the API"):
     1. Admin → Partners → **Invite a seller** (name, email, mobile). The seller opens the link and fills the form,
        ticking products from the live catalogue. An invited application is approved on submit with the city's
        default delivery area. A walk-in seller can apply at `/partners/apply/seller` instead; approve it in the
        applications list with its PIN codes, charge and days.
     2. The seller **signs up on mechdost.com with the same mobile number**. That links them as the shop's owner. If
        someone else must run the portal, use Admin → Partners → Shops → Manage → **Portal access** and enter their
        phone. They must have signed up first.
     3. Admin → Partners → Shops → Manage:
        - **Profile:** add the Hindi name and address. Check the GSTIN, the working hours (default 09:00–21:00,
          Monday to Saturday), the minutes to accept and the free-delivery amount. Leave these empty to use the
          city settings.
        - **Delivery area:** add or adjust the PIN codes, charges and days.
     4. **Products:** Admin → Partners → Shops → Manage → **Products** → Add a product. Pick it from the catalogue,
        then enter the shop's price (not above the MRP), the stock and "On sale". Alternatively, the shop picks
        "Sell another product" in its portal and staff approve the price in the price queue.
     5. The shop goes **live by itself** once it has a product on sale and a PIN code (and the agreement, if
        `partners.agreement_required` is on). The list shows "Live".
   - Add workshops (Admin → Workshops). Publish and verify the location.
8. **WhatsApp:**
   - Once Meta approves the templates, turn each event on in Admin → Notifications (English and Hindi text).
   - The worker sends them.
9. **Live smoke test (Q95):**
   - Order: sign up, place a cash-on-delivery order, route it to the shop, accept it, pack it, send it out for delivery, then deliver it with the code.
   - Service request: book, propose, accept, receive the vehicle, estimate, bill, mark paid.
   - Run each in English and in Hindi.

_Superseded: bulk quotes, coins and reviews were hidden in real mode until their APIs existed. All three were built on the API in November 2026 (decision 2026-11-14 "Quotes, coins and reviews are built on the API before launch")._

### Ustaad media on Cloudflare R2 (set 2026-11-26)

Four private buckets (`ustaad-quarantine`, `ustaad-media`, `ustaad-docs`, `ustaad-evidence`), CORS on the first three
for mechdost.com, www and localhost:3000 (GET, PUT, HEAD; expose ETag). One Account API token, Object Read & Write on
those four buckets. Server `.env`: `MEDIA_HOST=r2`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (set with
`deploy/set-env.sh`); GitHub variable `NEXT_PUBLIC_USTAAD_MEDIA_ORIGINS` (the web CSP, compiled at build time — the web
image must be rebuilt after changing it). Verified: put/head/delete on all four buckets and the CORS preflight from
mechdost.com. Free tier: 10 GB-month storage, 1M Class A and 10M Class B operations a month.

### Product photos on Cloudflare R2 (2026-12-08)

A fifth, **public** bucket `mechdost-product-photos` with a custom domain (Q-R2-PHOTOS-1); the R2 token must include it.
Server `.env`: `PRODUCT_PHOTO_STORE` (`supabase` until the copy is done, then `r2`), `R2_BUCKET_PRODUCT_PHOTOS`.

Owner vehicle photos (2026-12-08): create a **private** R2 bucket `mechdost-vehicle-photos` (no public access, no
custom domain), add it to the R2 API token, set `R2_BUCKET_VEHICLE_PHOTOS` (default that name) and
`VEHICLE_CUTOUT_PROVIDER=off` on the server; run migration `0156_vehicle_owner_photos` first. Without R2 keys the API
falls back to the private Supabase bucket and logs `vehicle_photo_r2_missing`.
GitHub variable `NEXT_PUBLIC_PRODUCT_PHOTO_BASE` (web build arg: CSP img-src + direct photo URLs; rebuild after
changing it). Migration `0150_product_photo_r2` before the code. Full order, copy and rollback:
`docs/runbooks/photos-to-r2.md`.

### Usage & limits (2026-11-26)

- **Migration 0103** (`0104_usage_monitoring`) before the code that reads it (§ 6): six new tables, the notice entity
  type `platform` and the index `outbox_email_sent_idx` on `notification_outbox`. If 0101/0102 from other streams are
  merged later, append their journal entries before 0103 or re-stamp `when` so nothing is skipped (L106).
- **Optional env** (server `.env`, API + worker get it through `env_file`): `CLOUDFLARE_ANALYTICS_TOKEN` (exact R2
  operation counts) and `USAGE_DISK_PATH` (default `/`). After changing `.env`: `docker compose up -d api worker`.
- **R2 token:** the check lists the four buckets (ListObjectsV2), which "Object Read & Write" already allows.
- **After deploy:** Admin → Usage & limits → Check now, or `pnpm usage:check` from a checkout with the production
  `.env` (prints only). The worker logs `usage_checked` once a day. Details: `docs/runbooks/monitoring.md`.

Owner vehicle photos, ship plan 2026-12-09: migration `0156_vehicle_owner_photos` (after 0151–0153). The admin switch
`garage.own_photos_enabled` ships **off**. To turn owner photos on: create the private R2 bucket
`mechdost-vehicle-photos` (no public access, no custom domain), add it to the R2 API token, set
`R2_BUCKET_VEHICLE_PHOTOS` if the name differs, restart API and worker, check the log has no `vehicle_photo_r2_missing`
/ `vehicle_photo_bucket_failed`, then Admin → Settings → Catalogue → "My Vehicles: owners' own photos" on. In
production there is no Supabase fallback for these photos.
