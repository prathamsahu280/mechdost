/**
 * `pnpm ops:alert:test` (founder 2026-12-02; runbook monitoring.md "Ops alerts" → "Test the delivery"):
 * - `--dry-run` (default): prints which channels are set up, the recipients MASKED, and the exact words of a sample
 *   critical alert in both languages (WhatsApp variables and email subject). Sends nothing.
 * - `--send`: sends that one sample alert to every recipient through the real sender and prints the outcome per channel.
 * Never prints a whole number, an address, a token or a provider response.
 */
import { maskEmail, maskPhone } from '@mechdost/shared/ops-alerts';
import { opsMessage } from '@mechdost/shared/ops-copy';
import type { OpsRecipients, OpsSender } from './sender';

export interface OpsTestDeps {
  sender: OpsSender;
  recipients: () => Promise<OpsRecipients>;
  out: (line: string) => void;
  /** The site address the email's button links to (WEB_BASE_URL). */
  webBaseUrl?: string;
}

export async function runOpsAlertTest(argv: readonly string[], deps: OpsTestDeps): Promise<number> {
  const send = argv.includes('--send');
  const r = await deps.recipients();
  deps.out(
    `WhatsApp: ${deps.sender.configured.whatsapp ? 'set up' : 'NOT set up (WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN)'}`,
  );
  deps.out(`Email:    ${deps.sender.configured.email ? 'set up' : 'NOT set up (RESEND_API_KEY)'}`);
  deps.out(
    `WhatsApp recipients (${String(r.whatsapp.length)}): ${r.whatsapp.map(maskPhone).join(', ') || 'none'}`,
  );
  deps.out(
    `Email recipients (${String(r.emails.length)}): ${r.emails.map((e) => `${maskEmail(e.email)} [${e.locale}]`).join(', ') || 'none'}`,
  );
  const sample = { kind: 'alert' as const, level: 'critical' as const };
  for (const locale of ['en', 'hi'] as const) {
    const m = opsMessage('resend_emails_month_pct', sample, 92, locale);
    deps.out(
      `[${locale}] template ops_system_alert: {{1}}=${m.level} | {{2}}=${m.what} | {{3}}=${m.value} | {{4}}=${m.action}`,
    );
    deps.out(`[${locale}] email subject: MechDost ${m.level}: ${m.what}`);
  }
  if (!send) {
    deps.out('Dry run: nothing sent. Run with --send to send this sample once.');
    return 0;
  }
  // A test sent from a development machine linked the email's button to localhost (bug 2026-12-03): real alerts come
  // from the server, so a send needs the live https address.
  if (deps.webBaseUrl !== undefined && !deps.webBaseUrl.startsWith('https://')) {
    deps.out(
      `Not sent: WEB_BASE_URL is ${deps.webBaseUrl}; the email button would point there. Run on the server or set WEB_BASE_URL=https://mechdost.com.`,
    );
    return 2;
  }
  const res = await deps.sender.send({
    code: 'resend_emails_month_pct',
    message: (locale) => opsMessage('resend_emails_month_pct', sample, 92, locale),
    channels: { whatsapp: true, email: true },
    recipients: r,
    key: `test-${String(Date.now())}`,
  });
  deps.out(`Sent: WhatsApp ${res.whatsapp}, email ${res.email}`);
  return res.whatsapp === 'sent' || res.email === 'sent' ? 0 : 1;
}
