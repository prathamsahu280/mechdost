import { describe, expect, it } from 'vitest';
import {
  OPS_MONITORS,
  OPS_MONITOR_CODES,
  OpsMonitorSettingsInput,
  OpsAlertConfigInput,
  decideOpsAlert,
  initialOpsState,
  opsChannelsFor,
  opsLevelFor,
  opsPeriod,
  type OpsMonitorState,
  type OpsSettings,
} from '../src/ops-alerts';
import { opsMessage, opsValueText } from '../src/ops-copy';
import { WHATSAPP_TEMPLATES, whatsAppParamProblem } from '../src/whatsapp';

const t0 = new Date('2026-12-02T10:00:00Z');
const at = (min: number) => new Date(t0.getTime() + min * 60_000);
const limits: OpsSettings = { warn: 70, critical: 90, enabled: true, mutedUntil: null };

/** Feed readings one per 5 minutes and collect the actions. */
function run(
  code: Parameters<typeof decideOpsAlert>[0]['code'],
  values: (number | null)[],
  opts: { start?: OpsMonitorState; settings?: OpsSettings; startMin?: number } = {},
) {
  let state = opts.start ?? initialOpsState();
  const actions: string[] = [];
  values.forEach((value, i) => {
    const r = decideOpsAlert({
      code,
      settings: opts.settings ?? limits,
      prev: state,
      value,
      now: at((opts.startMin ?? 0) + i * 5),
    });
    state = r.next;
    actions.push(r.action.kind === 'alert' ? `alert:${r.action.level}` : r.action.kind);
  });
  return { actions, state };
}

describe('ops monitor registry (founder 2026-12-02)', () => {
  it('every code names its unit', () => {
    for (const code of OPS_MONITOR_CODES) expect(code).toMatch(/_(pct|seconds|count|days|ms|bp|state)$/);
  });
  it('the founder default: critical at 90 % for every limit monitor', () => {
    for (const code of OPS_MONITOR_CODES) {
      const d = OPS_MONITORS[code];
      if (d.unit === 'pct' && d.source === 'usage') expect(d.critical).toBe(90);
    }
  });
});

describe('opsLevelFor', () => {
  it('above: warn and critical; below: days left', () => {
    expect(opsLevelFor('resend_emails_month_pct', 69.9, limits)).toBe('ok');
    expect(opsLevelFor('resend_emails_month_pct', 70, limits)).toBe('warn');
    expect(opsLevelFor('resend_emails_month_pct', 90, limits)).toBe('critical');
    const tls = { warn: 14, critical: 7, enabled: true, mutedUntil: null };
    expect(opsLevelFor('tls_web_days', 30, tls)).toBe('ok');
    expect(opsLevelFor('tls_web_days', 14, tls)).toBe('warn');
    expect(opsLevelFor('tls_web_days', 3, tls)).toBe('critical');
    expect(opsLevelFor('tls_web_days', null, tls)).toBe('unknown');
  });
  it('no warn threshold: only critical', () => {
    expect(
      opsLevelFor('db_reachable_state', 1, { warn: null, critical: 1, enabled: true, mutedUntil: null }),
    ).toBe('critical');
  });
});

describe('decideOpsAlert: limits (one alert per level per period)', () => {
  it('crossing 70 then 90 alerts twice; staying there says nothing more', () => {
    const { actions } = run('resend_emails_month_pct', [50, 72, 75, 91, 95, 99]);
    expect(actions).toEqual(['none', 'alert:warn', 'none', 'alert:critical', 'none', 'none']);
  });
  it('jumping straight to critical sends only critical', () => {
    expect(run('resend_emails_month_pct', [95]).actions).toEqual(['alert:critical']);
  });
  it('no resolved message for a limit, and no repeat after dropping and re-crossing in the same month', () => {
    const { actions } = run('resend_emails_month_pct', [95, 10, 95]);
    expect(actions).toEqual(['alert:critical', 'none', 'none']);
  });
  it('a new month alerts again', () => {
    const first = run('resend_emails_month_pct', [95]);
    const r = decideOpsAlert({
      code: 'resend_emails_month_pct',
      settings: limits,
      prev: first.state,
      value: 95,
      now: new Date('2027-01-01T00:10:00Z'),
    });
    expect(r.action).toEqual({ kind: 'alert', level: 'critical' });
  });
  it('the day limit uses the IST day as its period', () => {
    expect(opsPeriod('resend_emails_day_pct', new Date('2026-12-02T19:00:00Z'))).toBe('2026-12-03');
    expect(opsPeriod('resend_emails_month_pct', new Date('2026-12-02T19:00:00Z'))).toBe('2026-12');
    expect(opsPeriod('db_reachable_state', t0)).toBeNull();
  });
});

describe('decideOpsAlert: outages (sustained, resolved, flapping)', () => {
  const down = { warn: null, critical: 1, enabled: true, mutedUntil: null };
  it('needs consecutive bad readings before it opens, then resolves after good ones', () => {
    const { actions } = run('db_reachable_state', [1, 1, 1, 0, 0], { settings: down });
    expect(actions).toEqual(['none', 'alert:critical', 'none', 'none', 'resolve']);
  });
  it('a single spike never alerts (memory sustained, not a moment)', () => {
    const mem = { warn: 85, critical: 95, enabled: true, mutedUntil: null };
    expect(run('server_memory_pct', [99, 50, 99, 50, 99, 50], { settings: mem }).actions).toEqual(
      Array(6).fill('none'),
    );
    expect(run('server_memory_pct', [99, 99, 99], { settings: mem }).actions).toEqual([
      'none',
      'none',
      'alert:critical',
    ]);
  });
  it('a flapping monitor is capped: after the cap, alerts and resolves are suppressed', () => {
    const flaps = Array.from({ length: 40 }, (_, i) => (Math.floor(i / 2) % 2 === 0 ? 1 : 0));
    const { actions } = run('db_reachable_state', flaps, { settings: down });
    const sent = actions.filter((a) => a.startsWith('alert') || a === 'resolve').length;
    expect(sent).toBeLessThanOrEqual(OPS_MONITORS.db_reachable_state.maxSendsPerWindow);
    expect(actions).toContain('suppressed');
  });
  it('an open critical incident is repeated as a reminder after its reminder time', () => {
    const many = Array(12 * 13).fill(1) as number[]; // 13 hours of readings every 5 min
    const { actions } = run('db_reachable_state', many, { settings: down });
    expect(actions.filter((a) => a === 'alert:critical').length).toBe(2);
  });
  it('unknown readings change nothing and never show green', () => {
    const { actions, state } = run('db_reachable_state', [null, null], { settings: down });
    expect(actions).toEqual(['none', 'none']);
    expect(state.level).toBe('unknown');
  });
  it('muted: state moves on, nothing is sent; disabled: off', () => {
    const muted = { ...down, mutedUntil: at(60) };
    const r = run('db_reachable_state', [1, 1, 1], { settings: muted });
    // Held back once (one "held back" row per hold, not one every round), and still owed.
    expect(r.actions).toEqual(['none', 'suppressed', 'none']);
    expect(r.state).toMatchObject({ openLevel: null, held: true });
    const off = run('db_reachable_state', [1, 1], { settings: { ...down, enabled: false } });
    expect(off.actions).toEqual(['none', 'none']);
    expect(off.state.level).toBe('off');
  });
  it('the mute ends while it is still broken: the alert goes out on the next reading', () => {
    const muted = run('db_reachable_state', [1, 1, 1, 1], { settings: { ...down, mutedUntil: at(12) } });
    expect(muted.actions).toEqual(['none', 'suppressed', 'none', 'alert:critical']);
    expect(muted.state.held).toBe(false);
  });
  it('a muted limit is sent after the mute when still over it', () => {
    const r = run('resend_emails_month_pct', [95, 95, 95], {
      settings: { ...limits, mutedUntil: at(7) },
    });
    expect(r.actions).toEqual(['suppressed', 'none', 'alert:critical']);
  });
  it('over the flap limit, a real outage that stays is sent when the window rolls (not 12 h later)', () => {
    const flaps = Array.from({ length: 30 }, (_, i) => (Math.floor(i / 2) % 2 === 0 ? 1 : 0));
    const stays = Array(60).fill(1) as number[];
    const { actions } = run('db_reachable_state', [...flaps, ...stays], { settings: down });
    const firstHeld = actions.indexOf('suppressed');
    expect(firstHeld).toBeGreaterThan(0);
    // After the hold, the next message is the outage itself, within the 6-hour window (72 readings of 5 min).
    const nextSent = actions.findIndex((a, i) => i > firstHeld && a !== 'none' && a !== 'suppressed');
    expect(actions[nextSent]).toBe('alert:critical');
    expect(nextSent - firstHeld).toBeLessThanOrEqual(72);
  });
});

describe('channels', () => {
  it('critical: WhatsApp + email + bell; warning: email + bell; resolve after critical: both', () => {
    expect(opsChannelsFor({ kind: 'alert', level: 'critical' }, 'critical', 'critical')).toEqual({
      whatsapp: true,
      email: true,
      bell: true,
    });
    expect(opsChannelsFor({ kind: 'alert', level: 'warn' }, 'warn', 'critical')).toEqual({
      whatsapp: false,
      email: true,
      bell: true,
    });
    expect(opsChannelsFor({ kind: 'alert', level: 'warn' }, 'warn', 'warn').whatsapp).toBe(true);
    expect(opsChannelsFor({ kind: 'resolve' }, 'critical', 'critical').whatsapp).toBe(true);
    expect(opsChannelsFor({ kind: 'resolve' }, 'warn', 'critical').whatsapp).toBe(false);
  });
});

describe('admin input', () => {
  it('refuses warn above critical for "above" monitors and the reverse for "below"', () => {
    expect(
      OpsMonitorSettingsInput.safeParse({
        warn: 95,
        critical: 90,
        enabled: true,
        expectedVersion: null,
        code: 'resend_emails_month_pct',
      }).success,
    ).toBe(false);
    expect(
      OpsMonitorSettingsInput.safeParse({
        warn: 14,
        critical: 7,
        enabled: true,
        expectedVersion: null,
        code: 'tls_web_days',
      }).success,
    ).toBe(true);
    expect(
      OpsMonitorSettingsInput.safeParse({
        warn: 7,
        critical: 14,
        enabled: true,
        expectedVersion: null,
        code: 'tls_web_days',
      }).success,
    ).toBe(false);
  });
  it('WhatsApp recipients are E.164, at most 5', () => {
    expect(
      OpsAlertConfigInput.safeParse({
        whatsapp: ['+919000000001'],
        whatsappMinLevel: 'critical',
        expectedVersion: 1,
      }).success,
    ).toBe(true);
    expect(
      OpsAlertConfigInput.safeParse({
        whatsapp: ['9000000001'],
        whatsappMinLevel: 'critical',
        expectedVersion: 1,
      }).success,
    ).toBe(false);
    expect(
      OpsAlertConfigInput.safeParse({
        whatsapp: Array(6).fill('+919000000001'),
        whatsappMinLevel: 'critical',
        expectedVersion: 1,
      }).success,
    ).toBe(false);
  });
});

describe('alert words (WhatsApp template variables)', () => {
  it('every monitor, level and language gives valid, short WhatsApp params', () => {
    for (const locale of ['en', 'hi'] as const)
      for (const code of OPS_MONITOR_CODES)
        for (const kind of [
          { kind: 'alert' as const, level: 'critical' as const },
          { kind: 'alert' as const, level: 'warn' as const },
          { kind: 'resolve' as const },
        ]) {
          const m = opsMessage(code, kind, 92.4, locale);
          for (const v of [m.level, m.what, m.value, m.action]) {
            expect(whatsAppParamProblem(v), `${locale} ${code} "${v}"`).toBeNull();
            expect(v).not.toMatch(/^m_|^act_|^level_/);
          }
        }
  });
  it('readings read like people talk', () => {
    expect(opsValueText('resend_emails_month_pct', 92.44, 'en')).toBe('92.4%');
    expect(opsValueText('worker_heartbeat_seconds', 900, 'en')).toBe('15 min');
    expect(opsValueText('tls_web_days', 5.7, 'en')).toBe('5 days left');
    expect(opsValueText('db_reachable_state', 1, 'hi')).toBe('जवाब नहीं दे रहा');
    expect(opsValueText('api_5xx_rate_bp', 350, 'en')).toBe('3.5% of requests');
    expect(opsValueText('db_reachable_state', null, 'en')).toBe('Not measured');
  });
  it('the template is in the catalogue as a staff utility template with four variables', () => {
    expect(WHATSAPP_TEMPLATES['ops.system_alert']).toMatchObject({
      name: 'ops_system_alert',
      category: 'utility',
      audience: 'staff',
      params: ['level', 'what', 'value', 'action'],
    });
  });
});
