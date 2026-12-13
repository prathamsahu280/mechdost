/**
 * The ops alert sender (founder 2026-12-02: "a message sent to my WhatsApp and email both"; runbook monitoring.md
 * "Ops alerts"). Sends DIRECTLY to Meta and Resend, never through the notification outbox: the outbox, its dispatcher,
 * Resend and Meta are among the things being watched, and a dead dispatcher must not swallow its own alarm.
 *
 * Each channel runs on its own (one failing never stops the other: Resend at its limit still lets WhatsApp through,
 * and the other way round). Logs carry only the monitor code, the channel outcomes and recipient COUNTS: never a
 * number, an address, a token or a provider response body.
 */
import type { OutboxRow } from '@mechdost/db/repo';
import type { OpsMessage } from '@mechdost/shared/ops-copy';
import { WHATSAPP_TEMPLATES, toWhatsAppNumber, whatsAppParamProblem } from '@mechdost/shared/whatsapp';
import { log } from '../logger';
import { ChannelError } from '../notify/dispatcher';
import { createEmailAdapter, type EmailConfig } from '../notify/email';
import { sendWhatsAppTemplate, type WhatsAppConfig } from '../notify/whatsapp';

export type ChannelOutcome = 'sent' | 'failed' | 'skipped' | 'not_configured' | 'no_recipients';

export interface OpsRecipients {
  whatsapp: readonly string[];
  emails: readonly { email: string; locale: 'en' | 'hi' }[];
  /** Language of the WhatsApp message (the Usage & limits email language). */
  whatsappLocale: 'en' | 'hi';
}

export interface OpsSendInput {
  /** For logs and the idempotency key only. */
  code: string;
  /** One copy per language (the caller builds it with `opsMessage`; a status report builds its nine variables). */
  message: (locale: 'en' | 'hi') => OpsMessage | Record<string, string>;
  /** Which template: the system alert (default) or the periodic status report (founder 2026-12-13). */
  template?: 'alert' | 'report';
  channels: { whatsapp: boolean; email: boolean };
  recipients: OpsRecipients;
  /** Unique per alert (Resend's idempotency key: a retry after a lost answer is not a second mail). */
  key: string;
}

export interface OpsSender {
  send: (input: OpsSendInput) => Promise<{ whatsapp: ChannelOutcome; email: ChannelOutcome }>;
  configured: { whatsapp: boolean; email: boolean };
}

/** Several recipients: sent if any got it, failed only if all failed. */
const merge = (outcomes: ChannelOutcome[]): ChannelOutcome =>
  outcomes.includes('sent') ? 'sent' : outcomes.length === 0 ? 'no_recipients' : 'failed';

const reasonOf = (err: unknown) => (err instanceof ChannelError ? err.message : 'error');

export function createOpsSender(deps: {
  whatsapp: Pick<WhatsAppConfig, 'phoneNumberId' | 'accessToken' | 'apiVersion'> | null;
  email: EmailConfig | null;
  fetchImpl?: typeof fetch;
}): OpsSender {
  const emailAdapter = deps.email
    ? createEmailAdapter(deps.email, deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {})
    : null;

  async function sendWhatsApp(input: OpsSendInput): Promise<ChannelOutcome> {
    if (!input.channels.whatsapp) return 'skipped';
    if (!deps.whatsapp) return 'not_configured';
    const numbers = input.recipients.whatsapp.flatMap((n) => toWhatsAppNumber(n) ?? []);
    if (numbers.length === 0) return 'no_recipients';
    const locale = input.recipients.whatsappLocale;
    const template =
      WHATSAPP_TEMPLATES[input.template === 'report' ? 'ops.status_report' : 'ops.system_alert'];
    const m = input.message(locale) as Record<string, string>;
    const values = template.params.map((p) => m[p] ?? '');
    if (values.some((v) => whatsAppParamProblem(v) !== null)) {
      log('error', 'ops_alert_whatsapp_bad_param', { code: input.code });
      return 'failed';
    }
    const components = [{ type: 'body', parameters: values.map((text) => ({ type: 'text', text })) }];
    const results: ChannelOutcome[] = [];
    const reasons: string[] = [];
    for (const to of numbers) {
      try {
        await sendWhatsAppTemplate(
          deps.whatsapp,
          { to, name: template.name, locale, components },
          deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {},
        );
        results.push('sent');
      } catch (err) {
        results.push('failed');
        reasons.push(reasonOf(err));
      }
    }
    if (reasons.length > 0)
      log('warn', 'ops_alert_whatsapp_failed', { code: input.code, failed: reasons.length, reasons });
    return merge(results);
  }

  async function sendEmail(input: OpsSendInput): Promise<ChannelOutcome> {
    if (!input.channels.email) return 'skipped';
    if (!emailAdapter) return 'not_configured';
    if (input.recipients.emails.length === 0) return 'no_recipients';
    const results: ChannelOutcome[] = [];
    const reasons: string[] = [];
    for (const [i, r] of input.recipients.emails.entries()) {
      const m = input.message(r.locale);
      const row: OutboxRow = {
        id: `ops-${input.key}-${String(i)}`,
        channel: 'email',
        recipientUserId: null,
        recipient: r.email,
        templateKey: input.template === 'report' ? 'ops_status_report' : 'ops_system_alert',
        locale: r.locale,
        payload: { ...m },
        attempts: 1,
        claimToken: 'ops',
      };
      try {
        await emailAdapter.send(row);
        results.push('sent');
      } catch (err) {
        results.push('failed');
        reasons.push(reasonOf(err));
      }
    }
    if (reasons.length > 0)
      log('warn', 'ops_alert_email_failed', { code: input.code, failed: reasons.length, reasons });
    return merge(results);
  }

  return {
    configured: { whatsapp: Boolean(deps.whatsapp), email: Boolean(emailAdapter) },
    async send(input) {
      // Independent: neither waits on nor depends on the other.
      const [whatsapp, email] = await Promise.all([
        sendWhatsApp(input).catch(() => 'failed' as const),
        sendEmail(input).catch(() => 'failed' as const),
      ]);
      log(whatsapp === 'failed' || email === 'failed' ? 'warn' : 'info', 'ops_alert_delivered', {
        code: input.code,
        whatsapp,
        email,
        whatsappTo: input.channels.whatsapp ? input.recipients.whatsapp.length : 0,
        emailTo: input.channels.email ? input.recipients.emails.length : 0,
      });
      return { whatsapp, email };
    },
  };
}
