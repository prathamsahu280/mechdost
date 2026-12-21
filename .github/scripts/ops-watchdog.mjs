#!/usr/bin/env node
/**
 * Outage watchdog that does NOT depend on our server (founder 2026-12-02: "warnings for anything that might break our
 * system, our website or API"; runbook monitoring.md "Outage watchdog"). Runs on a GitHub Actions runner every
 * 5 minutes (`.github/workflows/uptime-watchdog.yml`) and talks to Meta and Resend directly with repository secrets.
 *
 *   node .github/scripts/ops-watchdog.mjs check  --state <file>   # probe the URLs, alert on change, write the state
 *   node .github/scripts/ops-watchdog.mjs notify --what "Deploy failed" --level Critical --value "run 123" --action "..."
 *   add --dry-run to print what would be sent instead of sending.
 *
 * Rules: an outage alert after 2 consecutive failed rounds (one round = every URL tried twice), a reminder every 6 hours
 * while it lasts, one "resolved" message when every URL answers again. Never prints a secret, a number (not even masked), an
 * address or a provider response body (Actions logs of this public repository are public): only status codes and counts.
 * No dependencies (Node 24 built-ins only).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_URLS = [
  'https://mechdost.com/',
  'https://mechdost.com/hi',
  'https://mechdost.com/shop',
  'https://api.mechdost.com/health',
  // Deep checks (incident 2026-12-11..12: /health stayed green while every database route timed out).
  'https://api.mechdost.com/ready',
  'https://api.mechdost.com/v1/catalogue/products?limit=1',
  'https://api.mechdost.com/v1/geo/pincode/492001',
  // Uncached database read (incident 2026-12-14: cached pages and /ready stayed green while reads hung). The public cache
  // keys area search on `q`, so a fresh `q` per probe always reaches the database (unknown params are dropped from keys,
  // so a cache-busting `?x=` would NOT work).
  'https://api.mechdost.com/v1/geo/localities?q=probe{now}&limit=1',
];

/** Web pages are probed with HEAD (the page still renders, no body crosses the network; founder 2026-12-14: keep egress
 * low). API URLs stay GET (small JSON). */
export function probeRequest(url, now = Date.now()) {
  const target = url.replace('{now}', String(now));
  const method = new URL(target).hostname === 'mechdost.com' ? 'HEAD' : 'GET';
  return { target, method };
}
export const FAILS_TO_ALERT = 2;
export const REMIND_MS = 6 * 3_600_000;
/**
 * Auto-heal (founder 2026-12-14, after the 01:30-04:43 IST outage that waited for a person): after FAILS_TO_ALERT failed
 * rounds the host restarts the stack the way the nightly restart does (API + web blue/green swap with smoke test and
 * rollback, worker in place). At most once per HEAL_EVERY_MS and HEALS_PER_INCIDENT times until every check passes
 * again, so a real database or network outage never turns into a restart loop.
 */
export const HEAL_EVERY_MS = 30 * 60_000;
export const HEALS_PER_INCIDENT = 2;
/** Written next to the state file; run.sh (on the host) sees it and starts mechdost-nightly-restart.service. */
export const HEAL_REQUEST_FILE = 'heal-requested';

/** @typedef {{ failStreak: number, alerted: boolean, lastAlertAt: number | null, down: string[], heals: number, lastHealAt: number | null, busyStreak: number, busyWarned: boolean }} WatchState */

/** @returns {WatchState} */
export const initialState = () => ({
  failStreak: 0,
  alerted: false,
  lastAlertAt: null,
  down: [],
  heals: 0,
  lastHealAt: null,
  busyStreak: 0,
  busyWarned: false,
});

/** @returns {WatchState} */
export function parseState(text) {
  try {
    const s = JSON.parse(text);
    return {
      failStreak: Number.isInteger(s.failStreak) && s.failStreak >= 0 ? s.failStreak : 0,
      alerted: s.alerted === true,
      lastAlertAt: typeof s.lastAlertAt === 'number' ? s.lastAlertAt : null,
      down: Array.isArray(s.down) ? s.down.filter((u) => typeof u === 'string').slice(0, 20) : [],
      heals: Number.isInteger(s.heals) && s.heals >= 0 ? s.heals : 0,
      lastHealAt: typeof s.lastHealAt === 'number' ? s.lastHealAt : null,
      busyStreak: Number.isInteger(s.busyStreak) && s.busyStreak >= 0 ? s.busyStreak : 0,
      busyWarned: s.busyWarned === true,
    };
  } catch {
    return initialState();
  }
}

/**
 * The decision (pure): `results` is one entry per URL with `ok`. Returns the next state and what to send.
 * @param {WatchState} prev
 * @param {{ url: string, ok: boolean, status: number }[]} results
 * @param {number} now
 * @returns {{ state: WatchState, send: null | 'down' | 'reminder' | 'up' }}
 */
export function nextState(prev, results, now) {
  const down = results.filter((r) => !r.ok).map((r) => r.url);
  if (down.length === 0) {
    const send = prev.alerted ? 'up' : null;
    return {
      state: { ...prev, failStreak: 0, alerted: false, down: [], heals: 0 },
      send,
    };
  }
  const failStreak = prev.failStreak + 1;
  if (!prev.alerted && failStreak >= FAILS_TO_ALERT)
    return { state: { ...prev, failStreak, alerted: true, lastAlertAt: now, down }, send: 'down' };
  if (prev.alerted && prev.lastAlertAt !== null && now - prev.lastAlertAt >= REMIND_MS)
    return { state: { ...prev, failStreak, alerted: true, lastAlertAt: now, down }, send: 'reminder' };
  return { state: { ...prev, failStreak, down }, send: null };
}

/**
 * Whether this round asks the host for an automatic restart (pure). Only while checks are failing for FAILS_TO_ALERT
 * rounds or more, at most HEALS_PER_INCIDENT times per incident and never within HEAL_EVERY_MS of the last one.
 * @param {WatchState} state the state AFTER nextState
 * @param {number} now
 */
export function shouldHeal(state, now) {
  if (state.down.length === 0 || state.failStreak < FAILS_TO_ALERT) return false;
  if (state.heals >= HEALS_PER_INCIDENT) return false;
  return state.lastHealAt === null || now - state.lastHealAt >= HEAL_EVERY_MS;
}

/** "+919876500001" → "+91•••••0001": the only form a number ever takes in a log line. */
export const maskPhone = (n) => (n.length > 7 ? `${n.slice(0, 3)}•••••${n.slice(-4)}` : '•••');

/** Comma-separated list from an env value; empty or unset → []. */
export const list = (v) =>
  (v ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x !== '');

/** The four template variables (≤ 60 characters, one line: Meta's rules for a variable). */
export function message(kind, down, busyMinutes = 0) {
  const hosts = [...new Set(down.map((u) => new URL(u).host + new URL(u).pathname.replace(/\/$/, '')))];
  const what = (
    hosts.length > 0 ? `Not reachable: ${hosts.join(', ')}` : 'mechdost.com and api.mechdost.com'
  ).slice(0, 60);
  if (kind === 'up')
    return {
      level: 'Resolved',
      what: 'Website and API reachable again',
      value: 'all checks answer',
      action: 'No action needed',
    };
  if (kind === 'busy')
    return {
      level: 'Warning',
      what: `API answering 429 for ${String(busyMinutes)} minutes`,
      value: 'busy, not down',
      action: 'No restart. Check crawler or bot traffic',
    };
  if (kind === 'heal')
    return {
      level: 'Critical',
      what,
      value: 'still down 30 min after the auto-restart',
      action: 'Restarting again automatically (last try)',
    };
  return {
    level: 'Critical',
    what,
    value: kind === 'reminder' ? 'still down after 6 hours' : 'down for 2 checks in a row',
    action:
      kind === 'down-heal'
        ? 'Restarting API, web and worker automatically'
        : 'Check the server: docker compose ps',
  };
}

/**
 * A 429 means the server answered and is busy: reachable, never a failure and never counted toward the auto-heal restart
 * (incident 2026-12-21: a crawl made the API answer 429 and the watchdog restarted a healthy stack).
 */
export const isBusy = (status) => status === 429;

/** Rounds in a row with a 429 before one "busy, not down" warning (rounds run every 2 minutes). Never a restart. */
export const BUSY_ROUNDS_TO_WARN = 6;

/**
 * Busy tracking (pure): a round with any 429 extends the streak, a round without one resets it. One warning per streak.
 * @param {{ busyStreak?: number, busyWarned?: boolean }} prev
 * @param {{ busy?: boolean }[]} results
 * @returns {{ busyStreak: number, busyWarned: boolean, warn: boolean }}
 */
export function nextBusy(prev, results) {
  if (!results.some((r) => r.busy)) return { busyStreak: 0, busyWarned: false, warn: false };
  const busyStreak = (prev.busyStreak ?? 0) + 1;
  const warn = busyStreak >= BUSY_ROUNDS_TO_WARN && prev.busyWarned !== true;
  return { busyStreak, busyWarned: prev.busyWarned === true || warn, warn };
}

async function probe(url, fetchImpl) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { target, method } = probeRequest(url);
    try {
      const res = await fetchImpl(target, {
        method,
        redirect: 'follow',
        headers: { 'user-agent': 'mechdost-uptime-watchdog' },
        signal: AbortSignal.timeout(15_000),
      });
      await res.body?.cancel().catch(() => undefined);
      if (isBusy(res.status)) return { url, ok: true, busy: true, status: res.status };
      if (res.ok || attempt === 1) return { url, ok: res.ok, status: res.status };
    } catch {
      if (attempt === 1) return { url, ok: false, status: 0 };
    }
    await new Promise((r) => setTimeout(r, 5_000));
  }
  return { url, ok: false, status: 0 };
}

/** Send to WhatsApp and email, each on its own; returns the outcomes (codes only). */
export async function send(msg, env, { fetchImpl = fetch, dryRun = false, out = console.log } = {}) {
  const phones = list(env.OPS_WA_TO).filter((n) => /^\+[1-9][0-9]{7,14}$/.test(n));
  const emails = list(env.OPS_EMAIL_TO).filter((e) => /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(e));
  if (dryRun) {
    out(`[dry-run] WhatsApp ops_system_alert to ${phones.length} number(s): ${JSON.stringify(msg)}`);
    out(`[dry-run] email to ${emails.length} address(es): MechDost ${msg.level}: ${msg.what}`);
    return { whatsapp: 'dry_run', email: 'dry_run' };
  }
  const wa = (async () => {
    if (!env.OPS_WA_TOKEN || !env.OPS_WA_PHONE_ID) return 'not_configured';
    if (phones.length === 0) return 'no_recipients';
    let sent = 0;
    for (const to of phones) {
      try {
        const res = await fetchImpl(
          `https://graph.facebook.com/${env.OPS_WA_API_VERSION || 'v23.0'}/${env.OPS_WA_PHONE_ID}/messages`,
          {
            method: 'POST',
            headers: { authorization: `Bearer ${env.OPS_WA_TOKEN}`, 'content-type': 'application/json' },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: to.slice(1),
              type: 'template',
              template: {
                name: 'ops_system_alert',
                language: { code: 'en' },
                components: [
                  {
                    type: 'body',
                    parameters: [msg.level, msg.what, msg.value, msg.action].map((text) => ({
                      type: 'text',
                      text,
                    })),
                  },
                ],
              },
            }),
            signal: AbortSignal.timeout(15_000),
          },
        );
        await res.body?.cancel().catch(() => undefined);
        if (res.ok) sent += 1;
        else out(`WhatsApp: HTTP ${res.status}`);
      } catch {
        out('WhatsApp: network error');
      }
    }
    return sent > 0 ? 'sent' : 'failed';
  })();
  const mail = (async () => {
    if (!env.RESEND_API_KEY) return 'not_configured';
    if (emails.length === 0) return 'no_recipients';
    try {
      const text = [
        `${msg.level}: ${msg.what}`,
        `Now: ${msg.value}`,
        `Suggested next step: ${msg.action}`,
        '',
        'Sent by the MechDost uptime watchdog, which runs outside the app (on the server host or GitHub Actions).',
      ].join('\n');
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          from: env.OPS_EMAIL_FROM || 'MechDost <noreply@mechdost.com>',
          to: emails,
          subject: `MechDost ${msg.level}: ${msg.what}`,
          text,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      await res.body?.cancel().catch(() => undefined);
      if (!res.ok) out(`Email: HTTP ${res.status}`);
      return res.ok ? 'sent' : 'failed';
    } catch {
      out('Email: network error');
      return 'failed';
    }
  })();
  const [whatsapp, email] = await Promise.all([wa, mail]);
  out(`Delivered: WhatsApp ${whatsapp} (${phones.length}), email ${email} (${emails.length})`);
  return { whatsapp, email };
}

function arg(argv, name) {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

export async function main(argv, env, { fetchImpl = fetch, out = console.log } = {}) {
  const dryRun = argv.includes('--dry-run');
  if (argv[0] === 'notify') {
    const msg = {
      level: (arg(argv, 'level') ?? 'Critical').slice(0, 60),
      what: (arg(argv, 'what') ?? 'MechDost alert').slice(0, 60),
      value: (arg(argv, 'value') ?? '-').slice(0, 60),
      action: (arg(argv, 'action') ?? 'Check GitHub Actions').slice(0, 60),
    };
    const r = await send(msg, env, { fetchImpl, dryRun, out });
    return r.whatsapp === 'sent' || r.email === 'sent' || dryRun ? 0 : 1;
  }
  if (argv[0] !== 'check') {
    out('usage: ops-watchdog.mjs check --state <file> | notify --what … [--dry-run]');
    return 2;
  }
  const file = arg(argv, 'state') ?? 'watchdog-state.json';
  let prev = initialState();
  try {
    prev = parseState(readFileSync(file, 'utf8'));
  } catch {
    // first run
  }
  const urls = [...DEFAULT_URLS, ...list(env.WATCH_EXTRA_URLS).filter((u) => u.startsWith('https://'))];
  const results = await Promise.all(urls.map((u) => probe(u, fetchImpl)));
  for (const r of results) out(`${r.busy ? 'BUSY' : r.ok ? 'ok  ' : 'FAIL'} ${r.status} ${r.url}`);
  const now = Date.now();
  const next = nextState(prev, results, now);
  const { state } = next;
  const busy = nextBusy(prev, results);
  state.busyStreak = busy.busyStreak;
  state.busyWarned = busy.busyWarned;
  /** @type {null | 'down' | 'down-heal' | 'heal' | 'reminder' | 'up'} */
  let kind = next.send;
  // A long run of 429s is a warning only (never a restart); a real alert of this round takes precedence.
  if (!kind && busy.warn) kind = 'busy';
  // Only the host watchdog heals (run.sh sets WATCHDOG_AUTO_HEAL=1; `=0` in /etc/mechdost/watchdog.env turns it off). The
  // GitHub uptime workflow runs this same script and must never claim a restart it cannot do.
  if (env.WATCHDOG_AUTO_HEAL === '1' && shouldHeal(state, now)) {
    state.heals += 1;
    state.lastHealAt = now;
    // run.sh (host side) starts the restart unit when it finds this file; never in a dry run.
    if (!dryRun) writeFileSync(join(dirname(file), HEAL_REQUEST_FILE), String(now));
    out(`auto-heal requested (${state.heals}/${HEALS_PER_INCIDENT})`);
    kind = kind === 'down' ? 'down-heal' : 'heal';
  }
  writeFileSync(file, JSON.stringify(state));
  out(`failStreak=${state.failStreak} alerted=${state.alerted} heals=${state.heals}`);
  if (!kind) return 0;
  const r = await send(
    message(kind, state.down.length > 0 ? state.down : prev.down, busy.busyStreak * 2),
    env,
    {
      fetchImpl,
      dryRun,
      out,
    },
  );
  // An alert was due and no channel delivered it: fail the run, so GitHub's own failure email is a third channel.
  return dryRun || r.whatsapp === 'sent' || r.email === 'sent' ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exitCode = await main(process.argv.slice(2), process.env);
}
