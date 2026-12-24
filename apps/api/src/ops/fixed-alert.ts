/**
 * Ops alerts with fixed phrases, sent straight to Meta and Resend (`ops/sender.ts`, never the outbox), each code at most once an
 * hour per process, no number. First for the WhatsApp opt-out switch (review 2026-12-16):
 * - `optout_key_missing`: without `DATA_INDEX_KEY` WhatsApp messages are not queued (fail closed). In production the API and the
 *   worker refuse to start without it; this is the net for every other case.
 * - `optout_audit_failed`: an audit row for a switch change could not be written twice; the choice was kept.
 * - `optout_skip_spike`: most WhatsApp rows of the last hour were skipped as "opted out" (minimum `SKIP_SPIKE_MIN_ROWS` rows), the
 *   sign of a bug that makes every send-time check say "not wanted".
 * And for who asked for a sign-in code (review 2026-12-24):
 * - `code_reports_full`: more reports in an hour than sign-ups explain (`routes/code-attempts.ts`, which asks for it every six hours).
 */
import { FIXED_ALERT_CODES, opsFixedMessage, type FixedAlertCode } from '@mechdost/shared/ops-copy';
import { log } from '../logger';
import type { OpsRecipients, OpsSender } from './sender';

export const OPTOUT_KEY_ALERT_GAP_MS = 3_600_000;
/** After a message that reached nobody. */
const RETRY_GAP_MS = 300_000;
/** At least this many WhatsApp rows in the hour before a skip share can raise the alert. */
export const SKIP_SPIKE_MIN_ROWS = 20;

const isAlertCode = (code: string): code is FixedAlertCode =>
  (FIXED_ALERT_CODES as readonly string[]).includes(code);

/** The answer: did it reach somebody, now or within the hour? */
export function createFixedAlert(deps: {
  sender: Pick<OpsSender, 'send'>;
  recipients: OpsRecipients;
  now?: () => number;
}): (code: string) => Promise<boolean> {
  const now = deps.now ?? Date.now;
  const last = new Map<string, { until: number; reached: Promise<boolean> }>();
  return (code) => {
    // Only the known codes are ops alerts; other codes are error logs only.
    if (!isAlertCode(code)) return Promise.resolve(false);
    const t = now();
    const before = last.get(code);
    if (before && t < before.until) return before.reached;
    const nobody = () => {
      last.set(code, { until: now() + RETRY_GAP_MS, reached: Promise.resolve(false) });
      return false;
    };
    const reached = deps.sender
      .send({
        code,
        message: (locale) => opsFixedMessage(code, locale),
        channels: { whatsapp: true, email: true },
        recipients: deps.recipients,
        key: `${code}-${String(t)}`,
      })
      .then((res) => {
        log('error', 'fixed_alert_sent', { code, ...res });
        return res.whatsapp === 'sent' || res.email === 'sent' || nobody();
      })
      .catch(() => {
        log('warn', 'fixed_alert_failed', { code });
        return nobody();
      });
    last.set(code, { until: t + OPTOUT_KEY_ALERT_GAP_MS, reached });
    return reached;
  };
}

/** Every 10 minutes: most WhatsApp rows of the last hour skipped as opted out (and at least `SKIP_SPIKE_MIN_ROWS` rows) = alert. */
export async function checkOptOutSkipSpike(deps: {
  stats: () => Promise<{ total: number; optedOut: number }>;
  report: (code: string) => void;
}): Promise<boolean> {
  const { total, optedOut } = await deps.stats();
  if (total < SKIP_SPIKE_MIN_ROWS || optedOut * 2 <= total) return false;
  deps.report('optout_skip_spike');
  return true;
}
