/**
 * Ops alert when the WhatsApp opt-out index key is missing (review 2026-12-16): without `DATA_INDEX_KEY` the opt-out list cannot be
 * read, so non-service WhatsApp messages are NOT queued (fail closed) and every order update would silently stop. The message
 * goes straight to Meta and Resend (`ops/sender.ts`, never the outbox), at most once an hour, and carries no number.
 * In production the API and the worker refuse to start without the key; this is the net for every other case.
 */
import { opsOptOutKeyMessage } from '@mechdost/shared/ops-copy';
import { log } from '../logger';
import type { OpsRecipients, OpsSender } from './sender';

export const OPTOUT_KEY_ALERT_GAP_MS = 3_600_000;

export function createOptOutKeyAlert(deps: {
  sender: Pick<OpsSender, 'send'>;
  recipients: OpsRecipients;
  now?: () => number;
}): (code: string) => void {
  const now = deps.now ?? Date.now;
  let last = 0;
  return (code) => {
    // Only the missing key is an ops alert; other codes are error logs only.
    if (code !== 'optout_key_missing') return;
    const t = now();
    if (t - last < OPTOUT_KEY_ALERT_GAP_MS) return;
    last = t;
    deps.sender
      .send({
        code,
        message: (locale) => opsOptOutKeyMessage(locale),
        channels: { whatsapp: true, email: true },
        recipients: deps.recipients,
        key: `optout-key-${String(t)}`,
      })
      .then((res) => {
        log('error', 'optout_key_alert_sent', { ...res });
      })
      .catch(() => {
        log('warn', 'optout_key_alert_failed');
      });
  };
}
