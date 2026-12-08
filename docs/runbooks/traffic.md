# Runbook: traffic, visitor logs and crawlers

Decisions: `docs/decisions.md` 2026-11-24 "Photo cache, crawler rules, visitor log" and 2026-12-08 "Egress pass 3". Companion: `docs/runbooks/deploy.md`, `docs/runbooks/seo.md`.

## What exists

| Piece               | Where                                                   | What it does                                                                                      |
| ------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Visitor log         | Caddy, `deploy/Caddyfile` (snippet `access_log`)        | One JSON line per request to mechdost.com and api.mechdost.com, in volume `caddy_logs`            |
| Rotation            | same                                                    | 32 MiB current file + 20 rolled files (gzip, ~3-4 MiB each), older than 30 days deleted: ~110 MiB |
| Bot report          | `deploy/bot-report.sh` (copied to `/opt/mechdost`)      | Requests by user-agent family and path pattern, status, hours (IST); never client IPs             |
| Scraper block       | `deploy/Caddyfile` snippet `block_scrapers`             | READY, NOT ACTIVE: 403 for the robots.txt-listed AI and SEO crawlers once a site block imports it |
| Crawler rules       | `apps/web/src/lib/crawler-blocklist.ts` → `/robots.txt` | AI-training scrapers and SEO-tool crawlers are asked to stay out. Search engines are not listed   |
| Product photo cache | API memory (`PHOTO_CACHE_MB`, default 64)               | Repeat views of a public product photo skip Supabase Storage (egress, free plan about 5 GB/month) |

Nothing here blocks, challenges or rate-limits any visitor until the founder switches the scraper block on (below).
robots.txt is a request that well-behaved bots honour; the log only records.

## What is and is not in the log

- Logged: time, client IP (`request>remote_ip` and `X-Forwarded-For` if any), method, host, path, status, size,
  duration, `User-Agent`.
- Not logged: the query string (everything after `?` becomes `?REDACTED`, in the URI and in `Referer`; reset links carry
  `oobCode`, share links carry tokens), `Authorization`, `Cookie`, `Set-Cookie` and `Proxy-Authorization` (Caddy writes
  `REDACTED` for these by default, `log_credentials` is not set), `X-Revalidate-Secret` (deleted, 2026-12-08), TLS details,
  response headers.
- Privacy (DPDP): an IP address is personal data. Purpose: security and abuse handling and traffic statistics only;
  retention 30 days at most (`roll_keep_for 720h`), and the volume holds about 110 MiB at most. It is never joined to a user
  account and never exported. Mention it in the privacy notice (spec 13 "Privacy notice").

## One-line commands (on the server, `cd /opt/mechdost`)

The log lives in the volume; read it through the caddy container. JSON fields: `request.uri`, `request.remote_ip`,
`request.headers["User-Agent"][0]`, `status`, `size`, `duration`.

```
# last 20 requests
docker compose exec caddy tail -n 20 /var/log/caddy/access.log

# top 20 user agents (needs jq on the server: sudo apt install jq)
docker compose exec caddy cat /var/log/caddy/access.log | jq -r '.request.headers["User-Agent"][0] // "-"' | sort | uniq -c | sort -rn | head -20

# top 20 paths
docker compose exec caddy cat /var/log/caddy/access.log | jq -r '.request.uri' | sort | uniq -c | sort -rn | head -20

# top 20 client IPs
docker compose exec caddy cat /var/log/caddy/access.log | jq -r '.request.remote_ip' | sort | uniq -c | sort -rn | head -20

# who is fetching product photos (top agents on the image route)
docker compose exec caddy cat /var/log/caddy/access.log | jq -r 'select(.request.uri | test("^/v1/product-photos/")) | .request.headers["User-Agent"][0] // "-"' | sort | uniq -c | sort -rn | head

# requests per status code
docker compose exec caddy cat /var/log/caddy/access.log | jq -r '.status' | sort | uniq -c | sort -rn
```

Without `jq`: `grep -o '"User-Agent":\["[^"]*"' /var/log/caddy/access.log` (inside the container) then `sort | uniq -c`.
Rolled files are `access-<time>.log` (older ones may be gzip-less); add them to `cat` with `/var/log/caddy/access*.log`.

Photo cache hits and misses are in the API log: `docker compose logs api | grep photo_cache` (a summary line every
500 lookups: `hits`, `misses`, `entries`, `bytes`).

## Blocking an abusive bot (only if needed, by hand)

First choice is always robots.txt: add the name to `crawler-blocklist.ts`. A bot that ignores robots.txt can be refused in
Caddy. Edit `deploy/Caddyfile` in a commit (never on the server only), inside the site block, before `reverse_proxy`:

```
	@badbot header_regexp User-Agent (?i)(BadBotName|OtherBot)
	respond @badbot 403
```

An abusive IP: `@badip remote_ip 203.0.113.7` then `respond @badip 403`. Take the address from the top-IP command above,
check it is not Googlebot/Bingbot (reverse-DNS) and not a shared office or mobile-carrier address before blocking. Deploy
with `gh workflow run deploy.yml`, or on the server `docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile`
after copying the file. Never block by a broad pattern that could match a browser ("Mozilla", "Android", "WhatsApp",
"facebookexternalhit"); those are real visitors and share-card fetchers.

## Applying the log change the first time (lead, on the server)

1. Deploy the commit (the workflow copies `deploy/` and runs `docker compose up -d`); compose creates volume `caddy_logs`.
2. Caddy needs a restart (not only a reload) to start a new output file: `docker compose up -d --force-recreate caddy`.
3. Check: `docker compose exec caddy ls -l /var/log/caddy`, load the site, then `docker compose exec caddy tail -n 3 /var/log/caddy/access.log`.
   A visit to `/auth/action?oobCode=abc` must show `"uri":"/auth/action?REDACTED"`.
4. If Caddy fails to start, `docker compose logs caddy` names the line; the previous Caddyfile is in git.

The 2026-12-08 rotation change (32 MiB × 20 rolled) works the same way: a reload keeps the open log writer with its old
roll settings until Caddy is recreated. Nothing breaks meanwhile (the old 96 MiB cap still applies); recreate Caddy at a
quiet moment, `docker compose up -d --force-recreate caddy` (HTTPS is down for a few seconds), then
`docker compose exec caddy ls -l /var/log/caddy`.

## Bot report (egress pass 3, 2026-12-08)

Note: `docker compose logs caddy` shows only Caddy's own messages (errors, certificates). Visitor lines go to the file
`/var/log/caddy/access.log` in the `caddy_logs` volume, which is why the logs looked like "errors only".

```
# on the server
cd /opt/mechdost && bash bot-report.sh                       # last 24 h, both sites
bash bot-report.sh --hours 6 --host api.mechdost.com --top 15
# from the repo machine
ssh ubuntu@13.207.157.3 'cd /opt/mechdost && bash bot-report.sh --hours 24'
```

It reads the current and the rolled (gzip) log files through the caddy container and prints: requests per site and
status, a share per kind (search, preview, ai, seo, tool, website-server, monitor, browser, other), a table per
user-agent family (requests, share, average time, bytes sent), the top path patterns per family (ids and slugs folded
into `:x`; query strings are already `?REDACTED`), the top API paths and requests per hour in IST. It never prints client
IPs. "Website server (Next.js)" (user agent `node`) is the website's own server-side calls to the API: a big number
there means pages are being rendered for someone; look at the website rows of the same hours to see for whom.
Needs `python3` on the server (Ubuntu has it).

## Blocking scrapers (ready, switched off; founder decides after a day of data)

The snippet `block_scrapers` in `deploy/Caddyfile` answers 403 to the AI-training and SEO-tool crawlers that robots.txt
already asks to stay out (the names in `apps/web/src/lib/crawler-blocklist.ts`, without `Google-Extended`, a
robots.txt-only token, and `ChatGPT-User`, a visit a person asked for). Googlebot and Bingbot are excluded explicitly;
search engines and link-preview fetchers are never listed (`apps/web/test/caddy-bot-rules.test.ts` keeps it that way).

To switch it on:

1. Run the bot report for a day and confirm the listed families are a real share of the traffic.
2. In `deploy/Caddyfile`, uncomment `# import block_scrapers` in the `mechdost.com` block (and in `api.mechdost.com` if
   the report shows them calling the API directly). Commit, deploy (`gh workflow run deploy.yml`); `release.sh` validates
   and reloads Caddy, no restart needed.
3. Check: `curl -s -o /dev/null -w '%{http_code}\n' -A 'GPTBot/1.2' https://mechdost.com/` prints `403`;
   `curl -s -o /dev/null -w '%{http_code}\n' -A 'Mozilla/5.0 (compatible; Googlebot/2.1)' https://mechdost.com/` prints
   `200`. The next bot report shows them as 403.
4. To switch off: comment the import again and deploy.

A user agent can lie: a scraper calling itself Googlebot passes. Verifying Googlebot needs a reverse-DNS lookup, which
Caddy does not do; the per-IP API limits (spec 13) still apply to it.

## Rate limiting website pages (ready, needs a Caddy plugin)

The stock Caddy image has no `rate_limit` directive. The commented snippet `rate_limit_pages` (120 page requests per
minute per IP, Googlebot and Bingbot never limited) needs a Caddy built with `github.com/mholt/caddy-ratelimit`:

1. Build a pinned image (Dockerfile `FROM caddy:2.11.9-builder@<digest>`, `xcaddy build --with
github.com/mholt/caddy-ratelimit@<commit>`, then `FROM caddy:2.11.9-alpine@<digest>` with the binary copied in).
   This is a new dependency: check its release age and advisories first (hard rule 4,
   `docs/research/security-vulnerabilities.md`), pin it by commit and the image by digest, add a decisions entry.
2. Point `deploy/compose.yml` at that image, add the global option `order rate_limit before basic_auth` to the
   Caddyfile's top block, uncomment the snippet and `import rate_limit_pages` in `mechdost.com`.
3. Recreate Caddy once (`docker compose up -d --force-recreate caddy`, a few seconds without HTTPS: do it at night).

The API already limits every IP itself (600/min overall, lower per route), so this is only for page renders.
