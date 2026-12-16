/**
 * Ops alerts for the WhatsApp opt-out switch (review 2026-12-16), sent straight to Meta and Resend (`ops/sender.ts`, never the
 * outbox), each code at most once an hour, fixed phrases, no number:
 * - `optout_key_missing`: without `DATA_INDEX_KEY` WhatsApp messages are not queued (fail closed). In production the API and the
 *   worker refuse to start without it; this is the net for every other case.
 * - `optout_audit_failed`: an audit row for a switch change could not be written twice; the choice was kept.
 * - `optout_skip_spike`: most WhatsApp rows of the last hour were skipped as "opted out" (minimum `SKIP_SPIKE_MIN_ROWS` rows), the
 *   sign of a bug that makes every send-time check say "not wanted".
 */
import { opsOptOutMessage, OPTOUT_ALERT_CODES, type OptOutAlertCode } from '@mechdost/shared/ops-copy';
import { log } from '../logger';
import type { OpsRecipients, OpsSender } from './sender';

export const OPTOUT_KEY_ALERT_GAP_MS = 3_600_000;
/** At least this many WhatsApp rows in the hour before a skip share can raise the alert. */
export const SKIP_SPIKE_MIN_ROWS = 20;

const isAlertCode = (code: string): code is OptOutAlertCode =>
  (OPTOUT_ALERT_CODES as readonly string[]).includes(code);

export function createOptOutKeyAlert(deps: {
  sender: Pick<OpsSender, 'send'>;
  recipients: OpsRecipients;
  now?: () => number;
}): (code: string) => void {
  const now = deps.now ?? Date.now;
  const last = new Map<string, number>();
  return (code) => {
    // Only the known codes are ops alerts; other codes are error logs only.
    if (!isAlertCode(code)) return;
    const t = now();
    if (t - (last.get(code) ?? 0) < OPTOUT_KEY_ALERT_GAP_MS) return;
    last.set(code, t);
    deps.sender
      .send({
        code,
        message: (locale) => opsOptOutMessage(code, locale),
        channels: { whatsapp: true, email: true },
        recipients: deps.recipients,
        key: `${code}-${String(t)}`,
      })
      .then((res) => {
        log('error', 'optout_alert_sent', { code, ...res });
      })
      .catch(() => {
        log('warn', 'optout_alert_failed', { code });
      });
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
