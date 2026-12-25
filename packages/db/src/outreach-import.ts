/**
 * The import command of WhatsApp campaigns (`pnpm db:outreach:import`, runbook whatsapp-campaigns.md; founder 2026-12-25), without its
 * terminal: reading the arguments and the file, and the lines it prints. Counts only, never a number.
 */
import { existsSync, realpathSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { parseCsv } from '@mechdost/shared/catalogue-import';
import { CAMPAIGN_KEY, readPhoneColumn } from '@mechdost/shared/whatsapp-campaign';
import { campaignImportStaff, importCampaignList, type ListCounts, type Tx } from './repo';

export const OUTREACH_USAGE = [
  'Usage: pnpm db:outreach:import --campaign <name> --file <list.csv> --phone-column "Mobile Number" --staff-phone +91XXXXXXXXXX [--keep-lookalikes] [--apply --yes]',
  'The campaign is made in Admin, Notifications, Campaigns; why we may write to these people stands there.',
  'Without --apply --yes nothing is written: it reads the file, compares it with the database and prints the counts.',
].join('\n');

export interface OutreachArgs {
  key: string;
  file: string;
  column: string;
  /** The owner at the keyboard; stands in the audit log. */
  staffPhone: string;
  keepLookalikes: boolean;
  apply: boolean;
}

/** The arguments, or what is wrong with them. */
export function outreachArgs(argv: readonly string[]): OutreachArgs | string {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        campaign: { type: 'string' },
        file: { type: 'string' },
        'phone-column': { type: 'string' },
        'staff-phone': { type: 'string' },
        'keep-lookalikes': { type: 'boolean', default: false },
        apply: { type: 'boolean', default: false },
        yes: { type: 'boolean', default: false },
      },
    }));
  } catch (error) {
    return error instanceof Error ? error.message : 'Bad arguments';
  }
  const { campaign: key, file, 'phone-column': column, 'staff-phone': staffPhone } = values;
  if (!key || !file || !column || !staffPhone) return OUTREACH_USAGE;
  if (!/^\+[1-9]\d{7,14}$/u.test(staffPhone))
    return '--staff-phone is your own number as you sign in with it, for example +91XXXXXXXXXX';
  if (!CAMPAIGN_KEY.test(key))
    return '--campaign is the name on the page of the campaign: only a to z, 0 to 9 and "-"';
  if (extname(file).toLowerCase() !== '.csv')
    return 'Only CSV is read. In Excel: File, Save as, "CSV UTF-8 (Comma delimited)", then pass that file.';
  if (values.apply && !values.yes) return '--apply needs --yes (leave both out for the dry run)';
  return {
    key,
    file,
    column,
    staffPhone,
    keepLookalikes: values['keep-lookalikes'],
    apply: values.apply,
  };
}

/**
 * Does the file lie inside a Git working copy (this one or any other)? A list of numbers must not: one `git add .` and it is on GitHub for
 * good. Links are followed, so a shortcut from outside does not help either.
 */
export function insideRepository(file: string): boolean {
  for (let at = dirname(realpathSync(file)); ; at = dirname(at)) {
    if (existsSync(join(at, '.git'))) return true;
    if (dirname(at) === at) return false;
  }
}

const line = (n: number, what: string) => `  ${String(n).padStart(6)}  ${what}`;

/** Reads the column and puts its numbers on the campaign. Returns the lines to print; the text of the file goes no further than here. */
export async function runOutreachImport(
  db: Tx,
  args: OutreachArgs,
  text: string,
): Promise<{ ok: boolean; lines: string[] }> {
  const csv = parseCsv(text);
  if (!csv.ok)
    return { ok: false, lines: ['The file is not a complete CSV file (a quote is never closed).'] };
  const sheet = readPhoneColumn(csv.records, args.column, { plainOk: args.keepLookalikes });
  if (!sheet.ok) return { ok: false, lines: [`The file has no column "${args.column}".`] };
  const staffUserId = await campaignImportStaff(db, { phone: args.staffPhone });
  const c: ListCounts = await importCampaignList(db, {
    staffUserId,
    key: args.key,
    phones: sheet.phones,
    dryRun: !args.apply,
  });
  const { area_code, written } = sheet.landlines;
  const lines = [
    'File:',
    line(sheet.rows, 'rows in all'),
    line(sheet.phones.length, 'different valid mobile numbers'),
    line(sheet.duplicate, 'the same number again (counted once)'),
    line(sheet.blank, 'rows without a number'),
    line(area_code + written, 'left out as a possible landline:'),
    line(
      area_code,
      '  an area code of Chhattisgarh (771, 788, 7752, 7744 …), then a digit no mobile number has there (2 to 6)',
    ),
    line(written, '  written like a landline of another state: a 0, the area code, a gap, then 2 to 6'),
    line(
      sheet.malformed,
      'left out as malformed: not ten digits that begin with 6 to 9, or foreign, or with words',
    ),
    ...(area_code > 0
      ? [
          '          Do you know that the column holds only mobile numbers? Then run it again with --keep-lookalikes: numbers of the',
          '          first kind are taken when they have neither a 0 in front nor a gap after the area code.',
        ]
      : []),
    `Campaign ${args.key}:`,
    line(c.optedOut, 'said STOP (left out)'),
    line(c.hasAccount, 'have an account (left out)'),
    line(c.hasApplication, 'have applied (left out)'),
    line(c.elsewhere, 'got or will get this message from another campaign (left out)'),
    line(c.already, 'on this list already'),
    line(c.added, args.apply ? 'ADDED to the list' : 'would be added'),
    args.apply
      ? 'WRITTEN. Nothing is sent: an owner starts the campaign in Admin, Notifications, Campaigns.'
      : 'DRY RUN: nothing was written. Run it again with --apply --yes.',
  ];
  return { ok: true, lines };
}
