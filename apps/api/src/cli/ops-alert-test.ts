/**
 * `pnpm ops:alert:test [--dry-run | --send]` (founder 2026-12-02; runbook monitoring.md "Ops alerts"). Dry run by
 * default: prints the channels, the recipients masked and the sample alert's words. `--send` sends the sample once.
 * Recipients: the server's OPS_ALERT_* lists plus the admin's lists in the database when DATABASE_URL is reachable.
 */
import { createDb } from '@mechdost/db';
import { ConfigError, loadConfig } from '../config';
import { opsRecipients } from '../ops/runner';
import { createOpsSender } from '../ops/sender';
import { runOpsAlertTest } from '../ops/test-cli';

let config;
try {
  config = loadConfig(process.env);
} catch (err) {
  if (err instanceof ConfigError) {
    process.stderr.write(`Settings are not valid: ${err.issues.join('; ')}\n`);
    process.exit(1);
  }
  throw err;
}

const { db, sql } = createDb(config.databaseUrl, { max: 1, transactionPooler: true });
const sender = createOpsSender({ whatsapp: config.opsAlerts.whatsapp, email: config.email });
const env = { whatsappTo: config.opsAlerts.whatsappTo, emailTo: config.opsAlerts.emailTo };
try {
  process.exitCode = await runOpsAlertTest(process.argv.slice(2), {
    webBaseUrl: config.webBaseUrl,
    sender,
    recipients: () => opsRecipients({ db, sender, env, dbDeadlineMs: 10_000 }),
    out: (line) => process.stdout.write(`${line}\n`),
  });
} finally {
  await sql.end({ timeout: 5 });
}
