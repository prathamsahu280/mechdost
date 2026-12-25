/**
 * The import command of WhatsApp campaigns (`pnpm db:outreach:import`, runbook whatsapp-campaigns.md; founder 2026-12-25), without its
 * terminal: reading the arguments and the file, and the lines it prints. Counts only, never a number.
 */
import { extname } from 'node:path';
import { parseArgs } from 'node:util';
import { parseCsv } from '@mechdost/shared/catalogue-import';
import { IMPORT_CONSENT_BASES, readPhoneColumn } from '@mechdost/shared/whatsapp-campaign';
import { importCampaignList, type ListCounts, type Tx } from './repo';

export const OUTREACH_USAGE = [
  'Usage: pnpm db:outreach:import --campaign <key> --file <list.csv> --phone-column "Mobile Number"',
  `         --consent-basis <${IMPORT_CONSENT_BASES.join('|')}> --note "<how the numbers were collected>" [--keep-lookalikes] [--apply --yes]`,
  'Without --apply --yes nothing is written: it reads the file, compares it with the database and prints the counts.',
].join('\n');

type Basis = (typeof IMPORT_CONSENT_BASES)[number];
export interface OutreachArgs {
  key: string;
  file: string;
  column: string;
  basis: Basis;
  note: string;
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
        'consent-basis': { type: 'string' },
        note: { type: 'string' },
        'keep-lookalikes': { type: 'boolean', default: false },
        apply: { type: 'boolean', default: false },
        yes: { type: 'boolean', default: false },
      },
    }));
  } catch (error) {
    return error instanceof Error ? error.message : 'Bad arguments';
  }
  const { campaign: key, file, 'phone-column': column, note } = values;
  const basis = IMPORT_CONSENT_BASES.find((b) => b === values['consent-basis']);
  if (!key || !file || !column) return OUTREACH_USAGE;
  if (!basis) return `--consent-basis is one of: ${IMPORT_CONSENT_BASES.join(', ')}`;
  const said = note?.trim() ?? '';
  if (said.length < 5 || said.length > 300)
    return '--note says in 5 to 300 characters how the numbers were collected';
  if (extname(file).toLowerCase() !== '.csv')
    return 'Only CSV is read. In Excel: File, Save as, "CSV UTF-8 (Comma delimited)", then pass that file.';
  if (values.apply && !values.yes) return '--apply needs --yes (leave both out for the dry run)';
  return {
    key,
    file,
    column,
    basis,
    note: said,
    keepLookalikes: values['keep-lookalikes'],
    apply: values.apply,
  };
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
  const c: ListCounts = await importCampaignList(db, {
    key: args.key,
    phones: sheet.phones,
    consentBasis: args.basis,
    note: args.note,
    dryRun: !args.apply,
  });
  const lines = [
    `File: ${String(sheet.rows)} rows, ${String(sheet.phones.length)} different mobile numbers`,
    line(sheet.blank, 'rows without a number'),
    line(sheet.invalid, 'not a mobile number for certain (left out)'),
    ...(sheet.landlineLike > 0
      ? [
          line(sheet.landlineLike, 'of these read like a landline of Chhattisgarh (0771…, 7752…)'),
          '          Mobile numbers can begin like that too. If you know that the column holds only mobiles, run it again with',
          '          --keep-lookalikes: then the ones without a 0 in front and without a gap after the code are taken.',
        ]
      : []),
    line(sheet.duplicate, 'twice in the file (counted once)'),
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
