/**
 * System health and ops alerts (founder 2026-12-02, migration 0141): one decision round per transaction (no double
 * send), the bell for all-cities settings readers, append-only alert rows without addresses, admin thresholds / mutes /
 * WhatsApp numbers versioned and audited, the API samples window, the heartbeat and the page.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import {
  ConflictError,
  ValidationError,
  applyOpsReadings,
  beatOpsHeartbeat,
  grantRole,
  insertOpsApiSample,
  muteOpsMonitor,
  opsDbConnectionsPct,
  opsEmailRecipients,
  opsHealthView,
  opsOutboxFailedLastHour,
  opsOutboxOldestSeconds,
  purgeOpsApiSamples,
  readOpsApiWindow,
  readOpsHeartbeat,
  readOpsSettings,
  recordOpsAlert,
  saveOpsAlertConfig,
  saveOpsMonitorSettings,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const F: Record<string, string> = {};
const t0 = new Date('2026-12-02T10:00:00Z');
const at = (min: number) => new Date(t0.getTime() + min * 60_000);
const admin = () => ({ type: 'admin' as const, userId: F.super });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  const user = async (uid: string, extra: Record<string, unknown> = {}) =>
    (
      await db
        .insert(s.users)
        .values({ firebaseUid: uid, ...extra })
        .returning()
    )[0]!.id;
  F.super = await user('fb-ops-super', {
    email: 'boss@example.com',
    emailVerifiedAt: new Date(),
    language: 'hi',
  });
  F.ops = await user('fb-ops-ops', { email: 'ops@example.com', emailVerifiedAt: new Date() });
  F.finance = await user('fb-ops-fin');
  await grantRole(t(), { userId: F.super, role: 'super_admin', grantedBy: null });
  await grantRole(t(), { userId: F.ops, role: 'ops_manager', grantedBy: null });
  await grantRole(t(), { userId: F.finance, role: 'finance', grantedBy: null });
});

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await db.execute(sql`alter table ops_alerts disable trigger ops_alerts_append_only`);
  await db.execute(sql`delete from ops_alerts`);
  await db.execute(sql`alter table ops_alerts enable trigger ops_alerts_append_only`);
  await db.execute(sql`delete from ops_monitor_state`);
  await db.execute(sql`delete from ops_monitor_settings`);
  await db.execute(sql`delete from ops_api_samples`);
  await db.execute(sql`delete from notifications`);
  await db.execute(sql`delete from notification_outbox`);
  await db.execute(
    sql`update ops_alert_config set whatsapp_recipients = '{}', whatsapp_min_level = 'critical'`,
  );
  await db.execute(sql`update usage_alert_config set warn_pct = 70, critical_pct = 90, recipients = '{}'`);
});

describe('applyOpsReadings', () => {
  it('a limit at 90 % decides one critical alert; the same reading again decides nothing', async () => {
    const first = await applyOpsReadings(t(), [{ code: 'resend_emails_month_pct', value: 91 }], at(0));
    expect(first.map((d) => d.action)).toEqual([{ kind: 'alert', level: 'critical' }]);
    expect(first[0]?.period).toBe('2026-12');
    const again = await applyOpsReadings(t(), [{ code: 'resend_emails_month_pct', value: 95 }], at(5));
    expect(again).toEqual([]);
    const [st] = await db
      .select()
      .from(s.opsMonitorState)
      .where(eq(s.opsMonitorState.code, 'resend_emails_month_pct'));
    expect(st).toMatchObject({ level: 'critical', openLevel: 'critical', value: 95 });
  });

  it('usage-fed limits follow the Usage & limits critical threshold and skip its warning', async () => {
    await db.execute(sql`update usage_alert_config set warn_pct = 50, critical_pct = 80`);
    const s1 = (await readOpsSettings(t())).get('r2_storage_pct');
    expect(s1).toMatchObject({ warn: null, critical: 80 });
    expect(await applyOpsReadings(t(), [{ code: 'r2_storage_pct', value: 60 }], at(0))).toEqual([]);
    const crit = await applyOpsReadings(t(), [{ code: 'r2_storage_pct', value: 81 }], at(5));
    expect(crit[0]?.action).toEqual({ kind: 'alert', level: 'critical' });
  });

  it('an outage opens after two bad readings and resolves after two good ones, with the incident level', async () => {
    const seq = [1, 1, 0, 0];
    const kinds: string[] = [];
    let resolvedFrom: string | null = null;
    for (const [i, v] of seq.entries()) {
      const d = await applyOpsReadings(t(), [{ code: 'db_reachable_state', value: v }], at(i * 5));
      kinds.push(d[0]?.action.kind ?? 'none');
      if (d[0]?.action.kind === 'resolve') resolvedFrom = d[0].incidentLevel;
    }
    expect(kinds).toEqual(['none', 'alert', 'none', 'resolve']);
    expect(resolvedFrom).toBe('critical');
  });

  it('a muted monitor is held back', async () => {
    await muteOpsMonitor(t(), {
      code: 'db_reachable_state',
      hours: 2,
      expectedVersion: null,
      actor: admin(),
      now: at(0),
    });
    await applyOpsReadings(t(), [{ code: 'db_reachable_state', value: 1 }], at(1));
    const d = await applyOpsReadings(t(), [{ code: 'db_reachable_state', value: 1 }], at(6));
    expect(d[0]?.action).toMatchObject({ kind: 'suppressed', reason: 'muted' });
  });
});

describe('recordOpsAlert', () => {
  it('rings the bell for all-cities settings readers in their language and stores no address', async () => {
    const [d] = await applyOpsReadings(t(), [{ code: 'resend_emails_month_pct', value: 92 }], at(0));
    const bell = await recordOpsAlert(t(), {
      decision: d!,
      whatsapp: 'sent',
      email: 'failed',
      bell: true,
      now: at(0),
    });
    expect(bell).toBe(2);
    const notices = await db
      .select()
      .from(s.notifications)
      .where(eq(s.notifications.kind, 'staff.ops_alert'));
    expect(notices.map((n) => n.userId).sort()).toEqual([F.super, F.ops].sort());
    expect(notices.find((n) => n.userId === F.super)?.title).toContain('सिस्टम अलर्ट');
    expect(notices.find((n) => n.userId === F.ops)?.body).toContain('92%');
    const [row] = await db.select().from(s.opsAlerts);
    expect(row).toMatchObject({
      monitorCode: 'resend_emails_month_pct',
      kind: 'alert',
      level: 'critical',
      whatsappOutcome: 'sent',
      emailOutcome: 'failed',
      bellCount: 2,
    });
    expect(JSON.stringify(row)).not.toMatch(/@|\+91/);
    await expect(db.execute(sql`delete from ops_alerts`)).rejects.toThrow();
  });
});

describe('recipients', () => {
  it('email: the Usage & limits addresses, else verified super admins in their language', async () => {
    expect((await opsEmailRecipients(t())).recipients).toEqual([{ email: 'boss@example.com', locale: 'hi' }]);
    await db.execute(
      sql`update usage_alert_config set recipients = '{founder@example.com}', email_locale = 'en'`,
    );
    expect((await opsEmailRecipients(t())).recipients).toEqual([
      { email: 'founder@example.com', locale: 'en' },
    ]);
  });

  it('WhatsApp numbers are versioned, audited masked, and refused when not E.164', async () => {
    const [cfg] = await db.select().from(s.opsAlertConfig);
    const v = await saveOpsAlertConfig(t(), {
      whatsapp: ['+919000000001'],
      whatsappMinLevel: 'warn',
      expectedVersion: cfg!.version,
      actor: admin(),
    });
    expect(v.version).toBe(cfg!.version + 1);
    await expect(
      saveOpsAlertConfig(t(), {
        whatsapp: [],
        whatsappMinLevel: 'critical',
        expectedVersion: cfg!.version,
        actor: admin(),
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(
      saveOpsAlertConfig(t(), {
        whatsapp: ['9000000001'],
        whatsappMinLevel: 'critical',
        expectedVersion: v.version,
        actor: admin(),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    const audits = await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'ops.recipients_saved'));
    expect(JSON.stringify(audits.at(-1)?.after)).not.toContain('9000000001');
  });
});

describe('admin settings', () => {
  it('thresholds are ordered by direction, versioned and audited', async () => {
    await expect(
      saveOpsMonitorSettings(t(), {
        code: 'tls_web_days',
        warn: 5,
        critical: 7,
        enabled: true,
        expectedVersion: null,
        actor: admin(),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    const v1 = await saveOpsMonitorSettings(t(), {
      code: 'tls_web_days',
      warn: 20,
      critical: 10,
      enabled: true,
      expectedVersion: null,
      actor: admin(),
    });
    await expect(
      saveOpsMonitorSettings(t(), {
        code: 'tls_web_days',
        warn: 20,
        critical: 10,
        enabled: true,
        expectedVersion: null,
        actor: admin(),
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    const m = await muteOpsMonitor(t(), {
      code: 'tls_web_days',
      hours: 0,
      expectedVersion: v1.version,
      actor: admin(),
    });
    expect(m.mutedUntil).toBeNull();
    expect((await readOpsSettings(t())).get('tls_web_days')).toMatchObject({ warn: 20, critical: 10 });
    const audits = await db.select().from(s.auditLog).where(eq(s.auditLog.entity, 'ops_monitor'));
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining(['ops.monitor_saved', 'ops.monitor_unmuted']),
    );
  });

  it('the page lists every monitor, masks numbers for readers and shows recent alerts', async () => {
    const [cfg] = await db.select().from(s.opsAlertConfig);
    await saveOpsAlertConfig(t(), {
      whatsapp: ['+919000000001'],
      whatsappMinLevel: 'critical',
      expectedVersion: cfg!.version,
      actor: admin(),
    });
    const [d] = await applyOpsReadings(t(), [{ code: 'resend_emails_month_pct', value: 92 }], at(0));
    await recordOpsAlert(t(), { decision: d!, whatsapp: 'sent', email: 'sent', bell: false });
    const view = await opsHealthView(t(), {
      canEdit: false,
      envWhatsapp: 1,
      envEmail: 2,
      channels: { whatsapp: true, email: true },
    });
    expect(view.monitors.find((m) => m.code === 'resend_emails_month_pct')).toMatchObject({
      level: 'critical',
      value: 92,
    });
    expect(view.monitors.find((m) => m.code === 'tls_api_days')?.level).toBe('unknown');
    expect(view.config.whatsapp).toEqual(['+91•••••0001']);
    expect(view.recent[0]).toMatchObject({ code: 'resend_emails_month_pct', kind: 'alert' });
    const edit = await opsHealthView(t(), {
      canEdit: true,
      envWhatsapp: 0,
      envEmail: 0,
      channels: { whatsapp: false, email: true },
    });
    expect(edit.config.whatsapp).toEqual(['+919000000001']);
  });
});

describe('probes', () => {
  it('heartbeat, API samples window and purge', async () => {
    await beatOpsHeartbeat(t(), 'worker', at(0));
    await beatOpsHeartbeat(t(), 'worker', at(1));
    expect((await readOpsHeartbeat(t(), 'worker'))?.toISOString()).toBe(at(1).toISOString());
    await insertOpsApiSample(t(), {
      instance: 'a',
      windowEnd: at(-1),
      requests: 100,
      errors5xx: 5,
      p95Ms: 300,
      webhookFailures: 1,
    });
    await insertOpsApiSample(t(), {
      instance: 'b',
      windowEnd: at(-2),
      requests: 50,
      errors5xx: 0,
      p95Ms: 900,
      webhookFailures: 0,
    });
    await insertOpsApiSample(t(), {
      instance: 'a',
      windowEnd: at(-30),
      requests: 999,
      errors5xx: 999,
      p95Ms: 9,
      webhookFailures: 9,
    });
    expect(await readOpsApiWindow(t(), at(0))).toEqual({
      requests: 150,
      errors5xx: 5,
      p95Ms: 900,
      webhookFailures: 1,
      samples: 2,
    });
    expect(await purgeOpsApiSamples(t(), at(-10))).toBe(1);
  });

  it('outbox: oldest due row on the sent channels, failures of the last hour; connections answer', async () => {
    await db.insert(s.notificationOutbox).values([
      { dedupeKey: 'a', channel: 'email', templateKey: 'x', nextAttemptAt: at(-20) },
      { dedupeKey: 'b', channel: 'whatsapp', templateKey: 'x', nextAttemptAt: at(-90) },
      { dedupeKey: 'c', channel: 'email', templateKey: 'x', status: 'failed', createdAt: at(-10) },
    ]);
    expect(await opsOutboxOldestSeconds(t(), ['email'], at(0))).toBe(1200);
    expect(await opsOutboxOldestSeconds(t(), [], at(0))).toBe(0);
    expect(await opsOutboxFailedLastHour(t(), at(0))).toBe(1);
    const pct = await opsDbConnectionsPct(t());
    expect(pct === null || pct >= 0).toBe(true);
  });
});
