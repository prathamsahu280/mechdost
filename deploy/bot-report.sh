#!/usr/bin/env bash
# Who is calling MechDost: requests by user-agent family and path, from Caddy's access log (egress pass 3, decision
# 2026-12-08; docs/runbooks/traffic.md "Bot report"). Read-only: it never changes the log, Caddy or any setting.
#
# On the server (copied to /opt/mechdost by every deploy):
#   cd /opt/mechdost && bash bot-report.sh                 # last 24 hours, both sites
#   bash bot-report.sh --hours 6 --host api.mechdost.com --top 15
# From the repo machine:
#   ssh ubuntu@<server> 'cd /opt/mechdost && bash bot-report.sh --hours 24'
# Offline (a copied log; plain or .gz lines on stdin):
#   bash deploy/bot-report.sh --file access.log
#
# Prints only aggregates: user-agent family, path pattern (query strings are already REDACTED in the log, and ids or
# slugs after the second path segment are folded into ":x"), counts, bytes and time. Never client IPs.
# Needs python3 (Ubuntu has it; PYTHON=<path> picks another); the log is read through the caddy container (busybox zcat for rolled .gz files).
set -euo pipefail

HOURS=24
HOST_FILTER=''
TOP=10
FILE=''
while [ $# -gt 0 ]; do
  case "$1" in
    --hours) HOURS="$2"; shift 2 ;;
    --host) HOST_FILTER="$2"; shift 2 ;;
    --top) TOP="$2"; shift 2 ;;
    --file) FILE="$2"; shift 2 ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done
case "$HOURS" in ''|*[!0-9]*) echo "--hours must be a whole number" >&2; exit 2 ;; esac
case "$TOP" in ''|*[!0-9]*) echo "--top must be a whole number" >&2; exit 2 ;; esac

read_log() {
  if [ -n "$FILE" ]; then
    if [ "$FILE" = '-' ]; then cat; else case "$FILE" in *.gz) zcat "$FILE" ;; *) cat "$FILE" ;; esac; fi
  else
    docker compose exec -T caddy sh -c \
      'for f in /var/log/caddy/access-*.log.gz; do [ -f "$f" ] && zcat "$f"; done; cat /var/log/caddy/access.log'
  fi
}

SCRIPT=$(cat <<'PY'
import json, re, sys, time
from collections import Counter, defaultdict

hours, host_filter, top = int(sys.argv[1]), sys.argv[2], int(sys.argv[3])
since = time.time() - hours * 3600

# (family, kind, pattern) - first match wins. Kinds: search (never limited), preview (link cards), ai, seo, tool,
# website-server (the website's own server-side fetches to the API), monitor, browser, other.
FAMILIES = [
    ('Googlebot', 'search', r'Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google|AdsBot-Google'),
    ('Bingbot', 'search', r'bingbot|BingPreview|msnbot'),
    ('Applebot', 'search', r'Applebot'),
    ('DuckDuckBot', 'search', r'DuckDuckBot|DuckAssistBot'),
    ('YandexBot', 'search', r'YandexBot|YandexImages'),
    ('Baiduspider', 'search', r'Baiduspider'),
    ('GPTBot / OpenAI', 'ai', r'GPTBot|ChatGPT-User|OAI-SearchBot'),
    ('ClaudeBot / Anthropic', 'ai', r'ClaudeBot|Claude-User|Claude-SearchBot|anthropic-ai'),
    ('PerplexityBot', 'ai', r'PerplexityBot|Perplexity-User'),
    ('Bytespider', 'ai', r'Bytespider'),
    ('Amazonbot', 'ai', r'Amazonbot'),
    ('CCBot', 'ai', r'CCBot'),
    ('Meta AI crawler', 'ai', r'meta-externalagent|meta-externalfetcher'),
    ('cohere / Diffbot', 'ai', r'cohere-ai|Diffbot'),
    ('AhrefsBot', 'seo', r'AhrefsBot'),
    ('SemrushBot', 'seo', r'SemrushBot'),
    ('MJ12bot', 'seo', r'MJ12bot'),
    ('DotBot', 'seo', r'DotBot'),
    ('PetalBot', 'seo', r'PetalBot'),
    ('Other SEO tools', 'seo', r'BLEXBot|DataForSeoBot|serpstatbot|SeznamBot'),
    ('Link previews', 'preview', r'facebookexternalhit|WhatsApp|Twitterbot|TelegramBot|LinkedInBot|Slackbot|Discordbot|SkypeUriPreview'),
    ('Uptime / monitors', 'monitor', r'UptimeRobot|Pingdom|StatusCake|Better Uptime|Site24x7|kube-probe|Go-http-client/1.1 health'),
    ('Website server (Next.js)', 'website-server', r'^node$|^undici|Next\.js'),
    ('curl / wget', 'tool', r'^curl/|^Wget/'),
    ('Python / Go / Java clients', 'tool', r'python-requests|python-httpx|aiohttp|Python-urllib|Go-http-client|okhttp|Java/|Apache-HttpClient|axios|node-fetch'),
    ('Headless browsers', 'tool', r'HeadlessChrome|PhantomJS|Puppeteer|Playwright'),
    ('Other bots', 'other', r'bot|crawl|spider|slurp|scan'),
    ('Browsers', 'browser', r'Mozilla/5\.0'),
]
COMPILED = [(f, k, re.compile(p, re.I)) for f, k, p in FAMILIES]

def family(ua):
    if not ua or ua == '-':
        return ('(no user agent)', 'other')
    for f, k, rx in COMPILED:
        if rx.search(ua):
            return (f, k)
    return ('Other', 'other')

SEG = re.compile(r'^([a-z]{2}|v1)$')
def pattern(uri, host):
    """Locale and /v1 prefixes kept; then 2 segments on the API, 1 on the website; the rest (ids, slugs) is ':x'."""
    keep_n = 2 if host.startswith('api.') else 1
    parts = [p for p in uri.split('?', 1)[0].split('/') if p]
    keep, real = [], 0
    for i, p in enumerate(parts):
        if i == len(keep) and real == 0 and SEG.match(p):
            keep.append(p)
            continue
        if real < keep_n:
            keep.append(p)
            real += 1
        else:
            keep.append(':x')
            break
    return '/' + '/'.join(keep)

total = 0
fam_n, fam_bytes, fam_ms, fam_kind = Counter(), Counter(), Counter(), {}
fam_paths = defaultdict(Counter)
statuses, hosts, per_hour = Counter(), Counter(), Counter()
api_paths = Counter()
bad = 0
for line in sys.stdin:
    line = line.strip()
    if not line.startswith('{'):
        continue
    try:
        e = json.loads(line)
    except ValueError:
        bad += 1
        continue
    ts = e.get('ts')
    if not isinstance(ts, (int, float)) or ts < since:
        continue
    req = e.get('request') or {}
    host = req.get('host', '')
    if host_filter and host != host_filter:
        continue
    ua = ((req.get('headers') or {}).get('User-Agent') or ['-'])[0]
    f, k = family(ua)
    p = pattern(req.get('uri', '/'), host)
    total += 1
    fam_n[f] += 1
    fam_kind[f] = k
    fam_bytes[f] += int(e.get('size') or 0)
    fam_ms[f] += float(e.get('duration') or 0) * 1000
    fam_paths[f][p] += 1
    statuses[str(e.get('status'))] += 1
    hosts[host] += 1
    per_hour[time.strftime('%H', time.gmtime(ts + 19800))] += 1  # IST
    if host.startswith('api.'):
        api_paths[p] += 1

def mb(b):
    return f'{b / 1048576:.1f} MB'

print(f'MechDost traffic, last {hours} h' + (f' ({host_filter})' if host_filter else ' (all sites)'))
print(f'Requests: {total}' + (f'   unreadable lines: {bad}' if bad else ''))
if not total:
    sys.exit(0)
print('Sites: ' + ', '.join(f'{h} {n}' for h, n in hosts.most_common()))
print('Status: ' + ', '.join(f'{s} {n}' for s, n in sorted(statuses.items())))
by_kind = Counter()
for f, n in fam_n.items():
    by_kind[fam_kind[f]] += n
print('By kind: ' + ', '.join(f'{k} {n} ({100 * n / total:.0f}%)' for k, n in by_kind.most_common()))
print()
print(f'{"user-agent family":32} {"kind":14} {"requests":>9} {"share":>6} {"avg ms":>7} {"sent":>9}')
for f, n in fam_n.most_common():
    print(f'{f[:32]:32} {fam_kind[f]:14} {n:9d} {100 * n / total:5.1f}% {fam_ms[f] / n:7.0f} {mb(fam_bytes[f]):>9}')
print()
for f, n in fam_n.most_common(top):
    print(f'-- {f}: top paths')
    for p, c in fam_paths[f].most_common(top):
        print(f'   {c:7d}  {p}')
if api_paths:
    print()
    print('-- API (api.*): top paths, all agents')
    for p, c in api_paths.most_common(top):
        print(f'   {c:7d}  {p}')
print()
print('Requests per hour (IST): ' + ' '.join(f'{h}:{per_hour[h]}' for h in sorted(per_hour)))
PY
)

read_log | "${PYTHON:-python3}" -c "$SCRIPT" "$HOURS" "$HOST_FILTER" "$TOP"
