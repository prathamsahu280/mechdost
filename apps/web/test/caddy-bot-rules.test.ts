/**
 * Egress pass 3 (decision 2026-12-08): the ready-to-enable scraper block in `deploy/Caddyfile` follows robots.txt
 * (`crawler-blocklist.ts`), never names a search engine or a link-preview fetcher, and stays off until the founder
 * switches it on; the access log keeps enough days for the bot report; the report script is deployed and, where python3
 * exists, summarises a log by user-agent family without printing client IPs.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BLOCKED_CRAWLERS } from '@/lib/crawler-blocklist';

const repo = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const caddy = readFileSync(repo('deploy/Caddyfile'), 'utf8');
const workflow = readFileSync(repo('.github/workflows/deploy.yml'), 'utf8');

const scraperLine = caddy.split('\n').find((l) => l.trim().startsWith('header_regexp scraper User-Agent'));
const scraperNames = /\(\?i\)\(([^)]+)\)/.exec(scraperLine ?? '')?.[1]?.split('|') ?? [];

describe('Caddy scraper block (ready, not active)', () => {
  it('lists exactly the robots.txt crawlers, minus the robots-only token and person-triggered visits', () => {
    const expected = BLOCKED_CRAWLERS.filter((n) => n !== 'Google-Extended' && n !== 'ChatGPT-User');
    expect([...scraperNames].sort()).toEqual([...expected].sort());
  });

  it('never names a search engine or a link-preview fetcher, and exempts Googlebot and Bingbot', () => {
    for (const keep of [
      'Googlebot',
      'bingbot',
      'Applebot',
      'DuckDuckBot',
      'YandexBot',
      'facebookexternalhit',
      'WhatsApp',
      'Twitterbot',
      'TelegramBot',
      'LinkedInBot',
      'Slackbot',
      'Mozilla',
    ])
      expect(scraperNames.map((n) => n.toLowerCase())).not.toContain(keep.toLowerCase());
    expect(caddy).toMatch(/not header_regexp searchbot User-Agent \(\?i\)\(Googlebot\|bingbot\)/);
  });

  it('is off until switched on: the snippet is defined but every import of it is commented out', () => {
    expect(caddy).toContain('(block_scrapers) {');
    const imports = caddy.split('\n').filter((l) => /import (block_scrapers|rate_limit_pages)/.test(l));
    expect(imports.length).toBeGreaterThan(0);
    for (const l of imports) expect(l.trim().startsWith('#')).toBe(true);
    // The rate-limit snippet needs a plugin the stock image lacks: it must stay commented in full.
    expect(caddy.split('\n').filter((l) => /^\s*rate_limit\b/.test(l))).toEqual([]);
  });

  it('keeps about a week or more of access log, size-capped', () => {
    expect(caddy).toMatch(/roll_size 32MiB/);
    expect(caddy).toMatch(/roll_keep 20/);
    expect(caddy).toMatch(/roll_keep_for 720h/);
  });

  it('the deploy copies the bot report to the server', () => {
    expect(workflow).toContain('deploy/bot-report.sh');
  });
});

function python(): string | null {
  for (const cmd of ['python3', 'python']) {
    try {
      execFileSync(cmd, ['-c', 'import json'], { stdio: 'ignore' });
      return cmd;
    } catch {
      // try the next name
    }
  }
  return null;
}

describe('bot report', () => {
  const py = python();
  it.skipIf(!py)('summarises by user-agent family and path, without client IPs', () => {
    const now = Math.floor(Date.now() / 1000);
    const line = (ua: string, host: string, uri: string, ip: string) =>
      JSON.stringify({
        ts: now,
        request: { remote_ip: ip, method: 'GET', host, uri, headers: { 'User-Agent': [ua] } },
        duration: 0.05,
        size: 1000,
        status: 200,
      });
    const log = [
      line('Mozilla/5.0 (compatible; Googlebot/2.1)', 'mechdost.com', '/hi/products/exide-a', '203.0.113.9'),
      line('node', 'api.mechdost.com', '/v1/catalogue/products?REDACTED', '198.51.100.7'),
      line('Mozilla/5.0 (compatible; GPTBot/1.2)', 'mechdost.com', '/shop', '192.0.2.44'),
      'not json',
    ].join('\n');
    const out = execFileSync('bash', [repo('deploy/bot-report.sh'), '--file', '-', '--hours', '1'], {
      input: log,
      env: { ...process.env, PYTHON: py ?? 'python3' },
      encoding: 'utf8',
    });
    expect(out).toContain('Requests: 3');
    expect(out).toMatch(/Googlebot\s+search/);
    expect(out).toMatch(/GPTBot \/ OpenAI\s+ai/);
    expect(out).toMatch(/Website server \(Next\.js\)\s+website-server/);
    expect(out).toContain('/hi/products/:x');
    expect(out).toContain('/v1/catalogue/products');
    for (const ip of ['203.0.113.9', '198.51.100.7', '192.0.2.44']) expect(out).not.toContain(ip);
  });
});
