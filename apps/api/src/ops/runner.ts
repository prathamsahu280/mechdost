/**
 * One ops round (founder 2026-12-02; runbook monitoring.md "Ops alerts"): readings in, decisions out, messages sent,
 * outcomes stored. Used by the worker (every 5 minutes), the API (worker heartbeat) and `pnpm ops:alert:test`.
 *
 * - Readings are taken outside any transaction, each with its own deadline; a failed probe is `null` ("Not measured").
 * - `applyOpsReadings` decides in one short transaction (the one that commits owns the send: no double sends).
 * - Sending happens after the commit, each channel on its own (`sender.ts`), then the outcome is stored with the bell.
 * - "Database reachable" is decided in this process's memory, so the alarm still goes out when the database is the
 *   thing that is down (to the server's OPS_ALERT_* lists plus the last recipients read from the database).
 */
import {
  applyOpsReadings,
  noteOpsReading,
  opsEmailRecipients,
  readOpsAlertConfig,
  readOpsSettings,
  recordOpsAlert,
  type OpsDecision,
  type Tx,
} from '@mechdost/db/repo';
import {
  decideOpsAlert,
  defaultOpsSettings,
  initialOpsState,
  opsChannelsFor,
  type OpsAlertLevel,
  type OpsMonitorCode,
  type OpsMonitorState,
  type OpsSettings,
} from '@mechdost/shared/ops-alerts';
import { opsMessage } from '@mechdost/shared/ops-copy';
import { withDeadline } from '../notify/deadline';
import { log, safeError } from '../logger';
import type { ChannelOutcome, OpsRecipients, OpsSender } from './sender';

export interface OpsReading {
  code: OpsMonitorCode;
  value: number | null;
}

export interface OpsRunnerDeps {
  db: Tx;
  sender: OpsSender;
  env: { whatsappTo: readonly string[]; emailTo: readonly string[] };
  now?: () => Date;
  /** Database step deadline (default 20 s). */
  dbDeadlineMs?: number;
}

/** Recipients from the database (admin lists) and the server env, deduplicated; env-only when the database fails. */
export async function opsRecipients(deps: OpsRunnerDeps, fallback?: OpsRecipients): Promise<OpsRecipients> {
  const envEmails = deps.env.emailTo.map((email) => ({ email, locale: 'en' as const }));
  try {
    const [cfg, mail] = await withDeadline(deps.dbDeadlineMs ?? 20_000, 'ops_recipients', () =>
      Promise.all([readOpsAlertConfig(deps.db), opsEmailRecipients(deps.db)]),
    );
    const emails = new Map<string, { email: string; locale: 'en' | 'hi' }>();
    for (const e of [...mail.recipients, ...envEmails.map((e) => ({ ...e, locale: mail.locale }))])
      if (!emails.has(e.email.toLowerCase())) emails.set(e.email.toLowerCase(), e);
    return {
      whatsapp: [...new Set([...cfg.whatsapp, ...deps.env.whatsappTo])],
      emails: [...emails.values()],
      whatsappLocale: mail.locale,
    };
  } catch {
    return (
      fallback ?? {
        whatsapp: [...new Set(deps.env.whatsappTo)],
        emails: envEmails,
        whatsappLocale: 'en',
      }
    );
  }
}

const levelOf = (d: OpsDecision): OpsAlertLevel =>
  d.action.kind === 'alert' ? d.action.level : (d.incidentLevel ?? 'warn');

/** Send and store each decision. Never throws: every outcome is logged. */
export async function deliverOpsDecisions(
  deps: OpsRunnerDeps,
  decisions: readonly OpsDecision[],
  opts: { record?: boolean; recipients?: OpsRecipients } = {},
): Promise<{ sent: number; held: number }> {
  if (decisions.length === 0) return { sent: 0, held: 0 };
  const now = deps.now ?? (() => new Date());
  let minLevel: OpsAlertLevel = 'critical';
  if (opts.record !== false)
    minLevel = await readOpsAlertConfig(deps.db)
      .then((c) => c.whatsappMinLevel)
      .catch(() => 'critical' as const);
  const recipients = opts.recipients ?? (await opsRecipients(deps));
  let sent = 0;
  let held = 0;
  for (const d of decisions) {
    let outcome: { whatsapp: ChannelOutcome; email: ChannelOutcome } = {
      whatsapp: 'skipped',
      email: 'skipped',
    };
    const action = d.action;
    if (action.kind === 'suppressed') {
      held += 1;
      log('info', 'ops_alert_held', { code: d.code, reason: action.reason, would: action.would });
    } else if (action.kind === 'alert' || action.kind === 'resolve') {
      const kind =
        action.kind === 'alert'
          ? { kind: 'alert' as const, level: action.level }
          : { kind: 'resolve' as const };
      const channels = opsChannelsFor(action, levelOf(d), minLevel);
      outcome = await deps.sender.send({
        code: d.code,
        message: (locale) => opsMessage(d.code, kind, d.value, locale),
        channels,
        recipients,
        key: `${d.code}-${action.kind}-${String(now().getTime())}`,
      });
      sent += 1;
    }
    if (opts.record === false) continue;
    try {
      await withDeadline(deps.dbDeadlineMs ?? 20_000, 'ops_record', () =>
        recordOpsAlert(deps.db, {
          decision: d,
          whatsapp: outcome.whatsapp,
          email: outcome.email,
          bell: action.kind !== 'suppressed',
          now: now(),
        }),
      );
    } catch (err) {
      log('error', 'ops_alert_record_failed', { code: d.code, ...safeError(err) });
    }
  }
  return { sent, held };
}

/**
 * The in-memory decision for "database reachable" (the database cannot remember an alarm about itself). The
 * thresholds come from the last settings read, else the defaults.
 */
export function createDbReachableWatch() {
  let state: OpsMonitorState = initialOpsState();
  let settings: OpsSettings = defaultOpsSettings('db_reachable_state');
  return {
    setSettings(s: OpsSettings) {
      settings = s;
    },
    decide(reachable: boolean, now: Date): OpsDecision | null {
      const prevOpen = state.openLevel;
      const r = decideOpsAlert({
        code: 'db_reachable_state',
        settings,
        prev: state,
        value: reachable ? 0 : 1,
        now,
      });
      state = r.next;
      return r.action.kind === 'none'
        ? null
        : {
            code: 'db_reachable_state',
            value: reachable ? 0 : 1,
            action: r.action,
            incidentLevel: prevOpen,
            period: null,
          };
    },
  };
}

/** One full round: readings → decisions → messages. The database probe result decides the fallback path. */
export async function runOpsRound(
  deps: OpsRunnerDeps,
  input: {
    readings: readonly OpsReading[];
    dbReachable: boolean | null;
    dbWatch: ReturnType<typeof createDbReachableWatch>;
    lastRecipients: { value: OpsRecipients | undefined };
  },
): Promise<{ decisions: number; sent: number; held: number; dbFailed: boolean }> {
  const now = (deps.now ?? (() => new Date()))();
  const out = { decisions: 0, sent: 0, held: 0, dbFailed: false };
  // 1. The database itself (memory only), recipients cached from the last good round.
  if (input.dbReachable !== null) {
    if (input.dbReachable) {
      try {
        const s = await withDeadline(deps.dbDeadlineMs ?? 20_000, 'ops_settings', () =>
          readOpsSettings(deps.db),
        );
        const own = s.get('db_reachable_state');
        if (own) input.dbWatch.setSettings(own);
        input.lastRecipients.value = await opsRecipients(deps, input.lastRecipients.value);
      } catch {
        // keep the last ones
      }
    }
    const d = input.dbWatch.decide(input.dbReachable, now);
    if (input.dbReachable)
      await withDeadline(deps.dbDeadlineMs ?? 20_000, 'ops_note', () =>
        noteOpsReading(deps.db, { code: 'db_reachable_state', level: 'ok', value: 0, now }),
      ).catch(() => undefined);
    if (d) {
      const r = await deliverOpsDecisions(deps, [d], {
        record: input.dbReachable,
        recipients: input.lastRecipients.value ?? (await opsRecipients(deps)),
      });
      out.decisions += 1;
      out.sent += r.sent;
      out.held += r.held;
    }
  }
  if (input.dbReachable === false) return { ...out, dbFailed: true };
  // 2. Everything else, decided in the database.
  let decisions: OpsDecision[];
  try {
    decisions = await withDeadline(deps.dbDeadlineMs ?? 20_000, 'ops_apply', () =>
      applyOpsReadings(deps.db, input.readings, now),
    );
  } catch (err) {
    log('error', 'ops_apply_failed', safeError(err));
    return { ...out, dbFailed: true };
  }
  const r = await deliverOpsDecisions(deps, decisions);
  return {
    decisions: out.decisions + decisions.length,
    sent: out.sent + r.sent,
    held: out.held + r.held,
    dbFailed: false,
  };
}
