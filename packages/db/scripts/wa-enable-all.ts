/**
 * Switch WhatsApp on for every catalogue event (founder 2026-12-01: "u can switch on whatsapp templates for
 * everything"). For each WHATSAPP_TEMPLATES key and language: an existing template row is enabled (its text kept); a
 * missing one is created with the default text from packages/shared/src/notify-templates. Saves go through
 * `saveNotificationTemplate` (validation, version, audit log) as the staff user "QA Admin". Sending still needs Meta's
 * approval per language (`whatsAppEnabledFor`), so pending or rejected templates stay silent.
 *
 *   pnpm --filter @mechdost/db exec tsx scripts/wa-enable-all.ts --dry-run
 *   pnpm --filter @mechdost/db exec tsx scripts/wa-enable-all.ts
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { WELCOME_DEFAULT_ON_KEYS, WELCOME_TEMPLATE_KEYS } from '@mechdost/shared/account-welcome';
import { WHATSAPP_TEMPLATES, whatsAppSwitchKey } from '@mechdost/shared/whatsapp';
import { createDb } from '../src/client';
import { users } from '../src/schema';
import { listNotificationTemplates, saveNotificationTemplate } from '../src/repo';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const dryRun = process.argv.includes('--dry-run');
const STAFF_NAME = 'QA Admin';
const LOCALES = ['en', 'hi'] as const;
// Reworded 2026-12-01 (Meta put the first wording in MARKETING): an existing row for these is brought to the new default
// text, so the admin screen shows what is really sent under the `_v2` template names.
const REWORDED = new Set(['ustaad.message_request', 'ustaad.question_answered', 'ustaad.account_notice']);

// Never switched on by this script: the lead turns the welcome on after a test (founder 2026-12-15, default off).
// The utility picture welcome (founder 2026-12-20) is the one welcome that starts on.
const LEFT_OFF = new Set<string>(WELCOME_TEMPLATE_KEYS);
for (const k of WELCOME_DEFAULT_ON_KEYS) LEFT_OFF.delete(k);

const CAMPAIGNS = new Set(
  Object.entries(WHATSAPP_TEMPLATES).flatMap(([key, t]) => ('campaign' in t ? [key] : [])),
);

type Tree = Record<string, unknown>;
const tpl = (locale: string): Tree =>
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL(`../../shared/src/notify-templates/${locale}.json`, import.meta.url)),
      'utf8',
    ),
  ) as Tree;
const at = (tree: Tree, key: string): string | null => {
  let cur: unknown = tree;
  for (const part of key.split('.')) cur = (cur as Tree | undefined)?.[part];
  return typeof cur === 'string' ? cur : null;
};

const { db, sql } = createDb(url, { max: 1 });
try {
  const [staff] = await db.select({ id: users.id }).from(users).where(eq(users.name, STAFF_NAME));
  if (!staff) throw new Error(`${STAFF_NAME} not found`);
  const existing = await listNotificationTemplates(db);
  const trees = { en: tpl('en'), hi: tpl('hi') };
  const done: string[] = [];
  for (const key of Object.keys(WHATSAPP_TEMPLATES)) {
    // A variant has no switch of its own (it follows its event's), a campaign has none at all.
    if (LEFT_OFF.has(key) || CAMPAIGNS.has(key) || whatsAppSwitchKey(key) !== key) continue;
    for (const locale of LOCALES) {
      const row = existing.find((r) => r.key === key && r.channel === 'whatsapp' && r.locale === locale);
      const fresh = at(trees[locale], key);
      const reword = REWORDED.has(key) && row !== undefined && fresh !== null && row.body !== fresh;
      if (row?.enabled && !reword) continue;
      const body = reword ? fresh : (row?.body ?? fresh);
      if (!body) {
        done.push(`SKIP ${key}:${locale} (no default text)`);
        continue;
      }
      if (!dryRun)
        await saveNotificationTemplate(db, {
          key,
          channel: 'whatsapp',
          locale,
          body,
          enabled: true,
          expectedVersion: row ? row.version : null,
          staffUserId: staff.id,
        });
      done.push(`${row ? 'ENABLE' : 'CREATE'} ${key}:${locale}`);
    }
  }
  console.log(`${dryRun ? '[dry-run] ' : ''}${done.length ? done.join('\n') : 'nothing to change'}`);
} finally {
  await sql.end();
}
