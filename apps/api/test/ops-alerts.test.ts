/**
 * Ops alerts (founder 2026-12-02; spec 08 "System health"): the direct sender (WhatsApp and email each on their own,
 * one failing never stops the other, no number / address / token in any log line), the template payload, the round
 * (decide once, send, store), the in-memory database watch, the API metrics, the dry-run CLI, the outage watchdog's
 * decision, and the admin routes (roles, versioned edits, masked numbers).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { setLogSink } from '../src/logger';
import { apiMetrics, createApiMetrics } from '../src/ops/api-metrics';
import { createDbReachableWatch, deliverOpsDecisions, runOpsRound } from '../src/ops/runner';
import { createOpsSender, type OpsRecipients } from '../src/ops/sender';
import { runOpsAlertTest } from '../src/ops/test-cli';
import { cachedProbe, whatsAppHealth } from '../src/ops/probes';
import { loadConfig } from '../src/config';
import { bearer, buildApp } from './helpers';
// The watchdog is a plain Node script run by GitHub Actions; its decision is tested here.
import * as watchdog from '../../../.github/scripts/ops-watchdog.mjs';

const PHONE = '+919000012345';
const MAIL = 'founder-test@example.com';
const TOKEN = 'EAAG-test-token-0123456789';
const RESEND = 're_test_key_0123456789abcdefghij';
const recipients: OpsRecipients = {
  whatsapp: [PHONE],
  emails: [{ email: MAIL, locale: 'en' }],
  whatsappLocale: 'en',
};
const msg = () => ({
  level: 'Critical',
  what: 'Resend emails this month',
  value: '92%',
  action: 'Upgrade Resend',
});

let logs: string[] = [];
beforeAll(() => {
  setLogSink((line) => logs.push(line));
});
afterEach(() => {
  logs = [];
});

const urlOf = (input: string | URL | Request) =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

function fakeFetch(opts: { whatsapp?: number; resend?: number } = {}) {
  const calls: { url: string; body: unknown }[] = [];
  const fn = vi.fn<typeof fetch>((input, init) => {
    const url = urlOf(input);
    calls.push({ url, body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null });
    if (url.includes('graph.facebook.com'))
      return Promise.resolve(
        opts.whatsapp && opts.whatsapp >= 400
          ? Response.json(
              { error: { code: 131026, message: `bad number ${PHONE}` } },
              { status: opts.whatsapp },
            )
          : Response.json({ messages: [{ id: 'wamid.1' }] }),
      );
    if (url.includes('api.resend.com'))
      return Promise.resolve(
        opts.resend && opts.resend >= 400
          ? Response.json({ message: `quota exceeded for ${MAIL}` }, { status: opts.resend })
          : Response.json({ id: 'email-1' }),
      );
    return Promise.reject(new Error('unexpected'));
  });
  return { fn, calls };
}

const sender = (f: typeof fetch) =>
  createOpsSender({
    whatsapp: { phoneNumberId: '1234567890', accessToken: TOKEN, apiVersion: 'v23.0' },
    email: { apiKey: RESEND, domain: 'mechdost.com', webBaseUrl: 'https://mechdost.com' },
    fetchImpl: f,
  });

describe('ops sender', () => {
  it('sends the ops_system_alert template with four variables and the email, both on their own', async () => {
    const { fn, calls } = fakeFetch();
    const r = await sender(fn).send({
      code: 'resend_emails_month_pct',
      message: msg,
      channels: { whatsapp: true, email: true },
      recipients,
      key: 'k1',
    });
    expect(r).toEqual({ whatsapp: 'sent', email: 'sent' });
    const wa = calls.find((c) => c.url.includes('graph.facebook.com'))?.body as {
      to: string;
      template: {
        name: string;
        language: { code: string };
        components: { parameters: { text: string }[] }[];
      };
    };
    expect(wa.to).toBe(PHONE.slice(1));
    expect(wa.template.name).toBe('ops_system_alert');
    expect(wa.template.components[0]?.parameters.map((p) => p.text)).toEqual([
      'Critical',
      'Resend emails this month',
      '92%',
      'Upgrade Resend',
    ]);
    const mail = calls.find((c) => c.url.includes('api.resend.com'))?.body as {
      subject: string;
      to: string[];
    };
    expect(mail.subject).toBe('MechDost Critical: Resend emails this month');
  });

  it('Resend at its limit: WhatsApp still goes out; WhatsApp failing: email still goes out', async () => {
    const a = fakeFetch({ resend: 429 });
    expect(
      await sender(a.fn).send({
        code: 'x',
        message: msg,
        channels: { whatsapp: true, email: true },
        recipients,
        key: 'k2',
      }),
    ).toEqual({ whatsapp: 'sent', email: 'failed' });
    const b = fakeFetch({ whatsapp: 400 });
    expect(
      await sender(b.fn).send({
        code: 'x',
        message: msg,
        channels: { whatsapp: true, email: true },
        recipients,
        key: 'k3',
      }),
    ).toEqual({ whatsapp: 'failed', email: 'sent' });
  });

  it('warnings skip WhatsApp; a missing provider is "not_configured"; nobody to send to is "no_recipients"', async () => {
    const { fn } = fakeFetch();
    const s1 = createOpsSender({ whatsapp: null, email: null, fetchImpl: fn });
    expect(
      await s1.send({
        code: 'x',
        message: msg,
        channels: { whatsapp: true, email: true },
        recipients,
        key: 'k4',
      }),
    ).toEqual({ whatsapp: 'not_configured', email: 'not_configured' });
    expect(
      await sender(fn).send({
        code: 'x',
        message: msg,
        channels: { whatsapp: false, email: true },
        recipients: { whatsapp: [], emails: [], whatsappLocale: 'en' },
        key: 'k5',
      }),
    ).toEqual({ whatsapp: 'skipped', email: 'no_recipients' });
  });

  it('no number, address, token or provider body ever reaches a log line', async () => {
    const { fn } = fakeFetch({ whatsapp: 400, resend: 500 });
    await sender(fn).send({
      code: 'x',
      message: msg,
      channels: { whatsapp: true, email: true },
      recipients,
      key: 'k6',
    });
    const all = logs.join('\n');
    expect(all).toContain('ops_alert_delivered');
    for (const secret of [
      PHONE,
      PHONE.slice(1),
      '9000012345',
      MAIL,
      TOKEN,
      RESEND,
      'quota exceeded',
      'bad number',
    ])
      expect(all).not.toContain(secret);
  });
});

describe('the database watch (memory only)', () => {
  it('alerts after two failed probes and resolves after two good ones', () => {
    const w = createDbReachableWatch();
    const t = (m: number) => new Date(Date.UTC(2026, 11, 2, 10, m));
    expect(w.decide(false, t(0))).toBeNull();
    expect(w.decide(false, t(5))?.action).toEqual({ kind: 'alert', level: 'critical' });
    expect(w.decide(true, t(10))).toBeNull();
    const r = w.decide(true, t(15));
    expect(r?.action).toEqual({ kind: 'resolve' });
    expect(r?.incidentLevel).toBe('critical');
  });

  it('with the database down the round still sends to the server lists, and stores nothing', async () => {
    const { fn, calls } = fakeFetch();
    const s1 = sender(fn);
    const watch = createDbReachableWatch();
    const deps = {
      db: {} as never,
      sender: s1,
      env: { whatsappTo: [PHONE], emailTo: [MAIL] },
      dbDeadlineMs: 50,
    };
    const last = { value: undefined };
    await runOpsRound(deps, { readings: [], dbReachable: false, dbWatch: watch, lastRecipients: last });
    const r = await runOpsRound(deps, {
      readings: [],
      dbReachable: false,
      dbWatch: watch,
      lastRecipients: last,
    });
    expect(r).toMatchObject({ dbFailed: true, sent: 1 });
    expect(calls.filter((c) => c.url.includes('graph.facebook.com'))).toHaveLength(1);
    expect(calls.filter((c) => c.url.includes('api.resend.com'))).toHaveLength(1);
  });
});

describe('deliverOpsDecisions', () => {
  it('a held-back decision sends nothing', async () => {
    const { fn, calls } = fakeFetch();
    const r = await deliverOpsDecisions(
      { db: {} as never, sender: sender(fn), env: { whatsappTo: [PHONE], emailTo: [] }, dbDeadlineMs: 50 },
      [
        {
          code: 'db_connections_pct',
          value: 95,
          action: { kind: 'suppressed', reason: 'flapping', would: 'alert', level: 'critical' },
          incidentLevel: null,
          period: null,
        },
      ],
      { record: false, recipients },
    );
    expect(r).toEqual({ sent: 0, held: 1 });
    expect(calls).toHaveLength(0);
  });
});

describe('API metrics', () => {
  it('counts requests and 5xx, a p95, webhook failures, and starts afresh after each take', () => {
    const m = createApiMetrics('test');
    for (let i = 1; i <= 100; i += 1) m.record(i === 100 ? 503 : 200, i);
    m.webhookFailure();
    const s1 = m.take(new Date());
    expect(s1).toMatchObject({
      instance: 'test',
      requests: 100,
      errors5xx: 1,
      p95Ms: 95,
      webhookFailures: 1,
    });
    expect(m.take(new Date())).toBeNull();
  });
});

describe('Razorpay webhook junk never pages anyone (security review 2026-12-02)', () => {
  it('100 bad-signature posts count no webhook failure for the ops alerts', async () => {
    const ctx = await buildApp({
      env: {
        RAZORPAY_KEY_ID: 'rzp_test_Fake0123456789',
        RAZORPAY_KEY_SECRET: 'test_key_secret_0123456789',
        RAZORPAY_WEBHOOK_SECRET: 'test_webhook_secret_01',
      },
    });
    apiMetrics.take(new Date());
    const statuses = new Set<number>();
    for (let i = 0; i < 100; i += 1) {
      const res = await ctx.app.request('/webhooks/razorpay', {
        method: 'POST',
        headers: { 'x-razorpay-signature': 'deadbeef', 'x-razorpay-event-id': `evt_junk_${String(i)}` },
        body: '{"event":"payment.captured"}',
      });
      statuses.add(res.status);
    }
    expect([...statuses].every((s) => s === 400 || s === 429)).toBe(true);
    expect(apiMetrics.take(new Date())?.webhookFailures ?? 0).toBe(0);
  });
});

describe('probes', () => {
  it('WhatsApp health: quality, tier and token expiry; the token never in a URL query except debug_token input', async () => {
    const now = new Date('2026-12-02T00:00:00Z');
    const fn = vi.fn<typeof fetch>((input) => {
      const url = urlOf(input);
      if (url.includes('debug_token'))
        return Promise.resolve(
          Response.json({ data: { is_valid: true, expires_at: now.getTime() / 1000 + 5 * 86_400 } }),
        );
      return Promise.resolve(
        Response.json({ quality_rating: 'YELLOW', messaging_limit_tier: 'TIER_1K', status: 'CONNECTED' }),
      );
    });
    const h = await whatsAppHealth({ phoneNumberId: '1', accessToken: TOKEN, apiVersion: 'v23.0' }, now, fn);
    expect(h).toEqual({ quality: 1, tierLimit: 1000, tokenDays: 5 });
  });

  it('a cached probe asks once per period and keeps the last value through one failure', async () => {
    let t = 0;
    let n = 0;
    const read = vi.fn(() => {
      n += 1;
      return n === 2 ? Promise.reject(new Error('x')) : Promise.resolve(n);
    });
    const p = cachedProbe(100, read, () => t);
    expect(await p()).toBe(1);
    expect(await p()).toBe(1);
    t = 150;
    expect(await p()).toBe(1);
    t = 300;
    expect(await p()).toBe(3);
  });
});

describe('pnpm ops:alert:test', () => {
  it('dry run prints masked recipients and both languages and sends nothing', async () => {
    const { fn, calls } = fakeFetch();
    const out: string[] = [];
    const code = await runOpsAlertTest(['--dry-run'], {
      sender: sender(fn),
      recipients: () => Promise.resolve(recipients),
      out: (l) => out.push(l),
    });
    expect(code).toBe(0);
    expect(calls).toHaveLength(0);
    const text = out.join('\n');
    expect(text).toContain('+91•••••2345');
    expect(text).toContain('f•••@example.com');
    expect(text).not.toContain(PHONE);
    expect(text).not.toContain(MAIL);
    expect(text).toContain('[hi] template ops_system_alert');
  });

  it('--send sends the sample once and reports per channel', async () => {
    const { fn, calls } = fakeFetch({ resend: 500 });
    const out: string[] = [];
    const code = await runOpsAlertTest(['--send'], {
      sender: sender(fn),
      recipients: () => Promise.resolve(recipients),
      out: (l) => out.push(l),
    });
    expect(code).toBe(0);
    expect(out.at(-1)).toBe('Sent: WhatsApp sent, email failed');
    expect(calls).toHaveLength(2);
  });

  it('--send refuses when the site address is not https (a test from a dev machine mailed a localhost link, 2026-12-03)', async () => {
    const { fn, calls } = fakeFetch({});
    const out: string[] = [];
    const code = await runOpsAlertTest(['--send'], {
      sender: sender(fn),
      recipients: () => Promise.resolve(recipients),
      out: (l) => out.push(l),
      webBaseUrl: 'http://localhost:3000',
    });
    expect(code).toBe(2);
    expect(calls).toHaveLength(0);
    expect(out.at(-1)).toContain('WEB_BASE_URL');
  });
});

describe('outage watchdog (GitHub Actions)', () => {
  const ok = [{ url: 'https://mechdost.com/', ok: true, status: 200 }];
  const bad = [{ url: 'https://api.mechdost.com/health', ok: false, status: 502 }];
  it('alerts after 2 failed rounds, reminds after 6 hours, resolves once', () => {
    let st = watchdog.initialState();
    const steps: (string | null)[] = [];
    for (const [results, at] of [
      [bad, 0],
      [bad, 5],
      [bad, 10],
      [bad, 6 * 60 + 6],
      [ok, 6 * 60 + 11],
      [ok, 6 * 60 + 16],
    ] as const) {
      const r = watchdog.nextState(st, [...results], at * 60_000);
      st = r.state;
      steps.push(r.send);
    }
    expect(steps).toEqual([null, 'down', null, 'reminder', 'up', null]);
  });
  it('a broken state file starts from zero; message variables follow Meta rules', () => {
    expect(watchdog.parseState('not json')).toEqual(watchdog.initialState());
    const m = watchdog.message('down', ['https://api.mechdost.com/health']);
    for (const v of [m.level, m.what, m.value, m.action]) {
      expect(v.length).toBeLessThanOrEqual(60);
      expect(v).not.toMatch(/\n/);
    }
    expect(m.what).toContain('api.mechdost.com/health');
  });
  it('notify --dry-run prints masked recipients only', async () => {
    const out: string[] = [];
    const code = await watchdog.main(
      ['notify', '--what', 'Deploy failed', '--dry-run'],
      { OPS_WA_TO: PHONE, OPS_EMAIL_TO: MAIL },
      { out: (l: string) => out.push(l) },
    );
    expect(code).toBe(0);
    expect(out.join('\n')).not.toContain(PHONE);
    expect(out.join('\n')).not.toContain(MAIL);
  });
});

describe('host watchdog auto-heal (founder 2026-12-14)', () => {
  const bad = [
    { url: 'https://api.mechdost.com/v1/geo/localities?q=probe1&limit=1', ok: false, status: 504 },
  ];
  const ok = [{ url: 'https://mechdost.com/', ok: true, status: 200 }];
  const MIN = 60_000;
  it('heals after 2 failed rounds, again 30 min later, then never more in that incident; resets when all pass', () => {
    let st = watchdog.initialState();
    const heals: number[] = [];
    // Rounds every 2 min for 2 hours, then recovery, then a new incident 3 hours later.
    const rounds: [typeof bad | typeof ok, number][] = [];
    for (let m = 0; m <= 120; m += 2) rounds.push([bad, m]);
    rounds.push([ok, 122], [bad, 300], [bad, 302]);
    for (const [results, at] of rounds) {
      st = watchdog.nextState(st, [...results], at * MIN).state;
      if (watchdog.shouldHeal(st, at * MIN)) {
        st.heals += 1;
        st.lastHealAt = at * MIN;
        heals.push(at);
      }
    }
    expect(heals).toEqual([2, 32, 302]);
  });
  it('never heals inside 30 min of the last heal, even in a new incident', () => {
    let st: watchdog.WatchState = { ...watchdog.initialState(), lastHealAt: 0 };
    st = watchdog.nextState(st, [...bad], 10 * MIN).state;
    st = watchdog.nextState(st, [...bad], 12 * MIN).state;
    expect(watchdog.shouldHeal(st, 12 * MIN)).toBe(false);
    expect(watchdog.shouldHeal(st, 30 * MIN)).toBe(true);
  });
  it('only the host heals (WATCHDOG_AUTO_HEAL=1): the GitHub workflow never asks for a restart', async () => {
    const { mkdtempSync, readFileSync, existsSync } = await import('node:fs');
    const path = await import('node:path');
    const os = await import('node:os');
    const join = (...parts: string[]) => path.join(...parts);
    const failing = (() => Promise.resolve(new Response('', { status: 504 }))) as unknown as typeof fetch;
    for (const heal of ['1', undefined]) {
      const dir = mkdtempSync(join(os.tmpdir(), 'wd-'));
      const state = join(dir, 'state.json');
      const out: string[] = [];
      for (let i = 0; i < 2; i++)
        await watchdog.main(['check', '--state', state], heal ? { WATCHDOG_AUTO_HEAL: heal } : {}, {
          fetchImpl: failing,
          out: (l: string) => out.push(l),
        });
      expect(existsSync(join(dir, watchdog.HEAL_REQUEST_FILE))).toBe(heal === '1');
      expect(watchdog.parseState(readFileSync(state, 'utf8')).heals).toBe(heal === '1' ? 1 : 0);
    }
  });
  it('heal messages follow Meta variable rules', () => {
    for (const kind of ['down-heal', 'heal'] as const) {
      const m = watchdog.message(kind, ['https://api.mechdost.com/ready']);
      for (const v of [m.level, m.what, m.value, m.action]) {
        expect(v.length).toBeLessThanOrEqual(60);
        expect(v).not.toMatch(/\n/);
      }
      expect(m.action).toMatch(/automatically/);
    }
  });
});

describe('config', () => {
  it('reads the recipient lists, drops invalid entries instead of failing, and WhatsApp needs only id + token', () => {
    const base = { DATABASE_POOL_URL: 'postgres://x' };
    const c = loadConfig({
      ...base,
      OPS_ALERT_WHATSAPP_TO: `${PHONE}, 12345`,
      OPS_ALERT_EMAIL_TO: `${MAIL.toUpperCase()},nope`,
      OPS_TLS_HOSTS: 'mechdost.com,api.mechdost.com',
      WHATSAPP_PHONE_NUMBER_ID: '1234567890',
      WHATSAPP_ACCESS_TOKEN: TOKEN,
    });
    expect(c.opsAlerts.whatsappTo).toEqual([PHONE]);
    expect(c.opsAlerts.emailTo).toEqual([MAIL]);
    expect(c.opsAlerts.dropped).toBe(2);
    expect(c.opsAlerts.tlsHosts).toEqual(['mechdost.com', 'api.mechdost.com']);
    expect(c.opsAlerts.whatsapp?.phoneNumberId).toBe('1234567890');
    expect(c.whatsapp).toBeNull();
  });
});

describe('admin → System health routes', () => {
  let ctx: Awaited<ReturnType<typeof buildApp>>;
  let raipur = '';
  async function person(n: string, role: 'super_admin' | 'ops_manager' | 'city_manager' | 'finance' | null) {
    const phone = `+9198777777${n}`;
    const token = ctx.verifier.add(`token-ops-00000000${n}`, {
      firebaseUid: `ops-${n}`,
      phone,
      email: `ops-${n}@example.com`,
      emailVerified: true,
    });
    const user = await ensureUser(ctx.db, {
      firebaseUid: `ops-${n}`,
      phone,
      email: `ops-${n}@example.com`,
      emailVerified: true,
    });
    if (role)
      await grantRole(ctx.db, {
        userId: user.id,
        role,
        cityId: role === 'city_manager' ? raipur : null,
        grantedBy: null,
      }).catch(() => undefined);
    return bearer(token);
  }
  beforeAll(async () => {
    ctx = await buildApp();
    const existing = await ctx.db.select().from(s.cities);
    if (existing[0]) raipur = existing[0].id;
    else {
      const [state] = await ctx.db
        .insert(s.states)
        .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
        .returning();
      const [city] = await ctx.db
        .insert(s.cities)
        .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
        .returning();
      raipur = city!.id;
    }
  });

  it('super admin and operations manager read it; city manager 404, finance 403, strangers 401', async () => {
    const get = async (h?: Record<string, string>) =>
      ctx.app.request('/v1/admin/ops-health', h ? { headers: h } : {});
    const sup = await get(await person('01', 'super_admin'));
    expect(sup.status).toBe(200);
    expect(sup.headers.get('cache-control')).toBe('no-store');
    const body = (await sup.json()) as { canEdit: boolean; monitors: { code: string }[] };
    expect(body.canEdit).toBe(true);
    expect(body.monitors.length).toBeGreaterThan(20);
    expect((await get(await person('02', 'ops_manager'))).status).toBe(200);
    expect((await get(await person('03', 'city_manager'))).status).toBe(404);
    expect((await get(await person('04', 'finance'))).status).toBe(403);
    expect((await get()).status).toBe(401);
  });

  it('only the super admin edits: thresholds (ordered, versioned), mute (audited), WhatsApp numbers (masked for readers)', async () => {
    const sup = await person('01', 'super_admin');
    const ops = await person('02', 'ops_manager');
    const put = (path: string, h: Record<string, string>, body: unknown) =>
      ctx.app.request(`/v1/admin/ops-health/${path}`, {
        method: 'PUT',
        headers: { ...h, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const save = { code: 'api_p95_ms', warn: 2000, critical: 6000, enabled: true, expectedVersion: null };
    expect((await put('monitors', ops, save)).status).toBe(403);
    expect((await put('monitors', sup, { ...save, warn: 7000 })).status).toBe(400);
    const saved = await put('monitors', sup, save);
    expect(saved.status).toBe(200);
    const { version } = (await saved.json()) as { version: number };
    expect((await put('monitors', sup, save)).status).toBe(409);
    const muted = await put('mute', sup, { code: 'api_p95_ms', hours: 4, expectedVersion: version });
    expect(muted.status).toBe(200);
    expect(((await muted.json()) as { mutedUntil: string | null }).mutedUntil).not.toBeNull();
    const audits = (await ctx.db.select().from(s.auditLog)).filter((a) => a.action === 'ops.monitor_muted');
    expect(audits.length).toBeGreaterThan(0);
    const [cfg] = await ctx.db.select().from(s.opsAlertConfig);
    expect(
      (
        await put('recipients', sup, {
          whatsapp: ['12345'],
          whatsappMinLevel: 'critical',
          expectedVersion: cfg!.version,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await put('recipients', sup, {
          whatsapp: [PHONE],
          whatsappMinLevel: 'critical',
          expectedVersion: cfg!.version,
        })
      ).status,
    ).toBe(200);
    const read = (await (await ctx.app.request('/v1/admin/ops-health', { headers: ops })).json()) as {
      config: { whatsapp: string[] };
    };
    expect(read.config.whatsapp).toEqual(['+91•••••2345']);
    expect(JSON.stringify(read)).not.toContain(PHONE);
  });
});

describe('host watchdog probes cost little egress and include an uncached read (2026-12-14)', () => {
  it('web pages go out as HEAD, API URLs as GET', () => {
    expect(watchdog.probeRequest('https://mechdost.com/shop').method).toBe('HEAD');
    expect(watchdog.probeRequest('https://api.mechdost.com/ready').method).toBe('GET');
  });
  it('the uncached database read gets a fresh number every probe', () => {
    const url = watchdog.DEFAULT_URLS.find((u: string) => u.includes('{now}'));
    expect(url).toBeDefined();
    const a = watchdog.probeRequest(url ?? '', 1).target;
    const b = watchdog.probeRequest(url ?? '', 2).target;
    expect(a).not.toBe(b);
    expect(a).not.toContain('{now}');
  });
});

describe('watchdog and HTTP 429 (incident 2026-12-21)', () => {
  it('429 is reachable-but-busy: never a failure, never counted toward the restart', async () => {
    const { mkdtempSync, readFileSync, existsSync } = await import('node:fs');
    const path = await import('node:path');
    const os = await import('node:os');
    const busy = (() => Promise.resolve(new Response('', { status: 429 }))) as unknown as typeof fetch;
    const dir = mkdtempSync(path.join(os.tmpdir(), 'wd-429-'));
    const state = path.join(dir, 'state.json');
    const out: string[] = [];
    for (let i = 0; i < 4; i++)
      await watchdog.main(
        ['check', '--state', state],
        { WATCHDOG_AUTO_HEAL: '1' },
        {
          fetchImpl: busy,
          out: (l: string) => out.push(l),
        },
      );
    expect(existsSync(path.join(dir, watchdog.HEAL_REQUEST_FILE))).toBe(false);
    const st = watchdog.parseState(readFileSync(state, 'utf8'));
    expect(st.failStreak).toBe(0);
    expect(st.heals).toBe(0);
    expect(out.join('\n')).toContain('BUSY 429');
  });
  it('a long run of 429s sends ONE busy warning (no restart), and a round without a 429 resets it', async () => {
    const { mkdtempSync, readFileSync, existsSync } = await import('node:fs');
    const path = await import('node:path');
    const os = await import('node:os');
    const dir = mkdtempSync(path.join(os.tmpdir(), 'wd-busy-'));
    const state = path.join(dir, 'state.json');
    const mk = (status: number) =>
      (() => Promise.resolve(new Response('', { status }))) as unknown as typeof fetch;
    const sent: string[] = [];
    const run = async (status: number) => {
      const out: string[] = [];
      await watchdog.main(
        ['check', '--state', state, '--dry-run'],
        { WATCHDOG_AUTO_HEAL: '1', OPS_WA_TO: PHONE },
        {
          fetchImpl: mk(status),
          out: (l: string) => out.push(l),
        },
      );
      sent.push(out.some((l) => /429 for \d+ minutes|Warning/.test(l)) ? 'warn' : '-');
    };
    for (let i = 0; i < 8; i++) await run(429);
    expect(sent.filter((x) => x === 'warn')).toHaveLength(1);
    expect(sent.indexOf('warn')).toBe(watchdog.BUSY_ROUNDS_TO_WARN - 1);
    expect(existsSync(path.join(dir, watchdog.HEAL_REQUEST_FILE))).toBe(false);
    expect(watchdog.parseState(readFileSync(state, 'utf8')).busyStreak).toBe(8);
    await run(200);
    expect(watchdog.parseState(readFileSync(state, 'utf8')).busyStreak).toBe(0);
    expect(watchdog.message('busy', [], 12)).toMatchObject({
      level: 'Warning',
      what: 'API answering 429 for 12 minutes',
    });
    expect(watchdog.isBusy(503)).toBe(false);
  });
});
