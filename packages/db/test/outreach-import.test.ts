/** `pnpm db:outreach:import` (runbook whatsapp-campaigns.md): what it takes, what it refuses, and that a number is never printed. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { outreachArgs, runOutreachImport, type OutreachArgs } from '../src/outreach-import';
import { applyWhatsAppOptMessage, createCampaign, type Tx } from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let owner = '';
const t = () => db as unknown as Tx;

const ARGV = [
  '--campaign',
  'mechanic-invite-1',
  '--file',
  'list.csv',
  '--phone-column',
  'Mobile Number',
  '--consent-basis',
  'number_given_to_us',
  '--note',
  'They gave them to us',
];
const args = (over: Partial<OutreachArgs> = {}): OutreachArgs => {
  const parsed = outreachArgs(ARGV);
  if (typeof parsed === 'string') throw new Error(parsed);
  return { ...parsed, ...over };
};
const CSV = [
  'MECHANIC DETAILS,,',
  'S.No,Name,Mobile Number',
  '1,Ramesh Sahu,98765 43210',
  '2,"Suresh, Auto",+91 98765 43211',
  '3,Ramesh again,09876543210',
  '4,No number,',
  '5,Office,0771 2234567',
  '6,Maybe,7752412345',
  '7,Account,9876543212',
  '8,Said stop,9876543213',
].join('\r\n');

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  const [u] = await db.insert(s.users).values({ firebaseUid: 'oi-owner' }).returning();
  owner = u!.id;
  await db.insert(s.users).values({ firebaseUid: 'oi-1', phone: '+919876543212' });
  await applyWhatsAppOptMessage(t(), { phone: '+919876543213', message: 'bare_stop' });
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  await db.execute(sql`truncate wa_campaign_events, wa_campaign_recipients, wa_campaigns`);
  await createCampaign(t(), {
    input: {
      title: 'Invite to mechanics',
      template: 'outreach.mechanic_invite',
      templateValues: {},
      audience: 'imported_list',
      consentBasis: 'number_given_to_us',
      consentNote: 'To be written by the import',
      language: 'hi',
      batchSize: 150,
      windowFromHour: 10,
      windowToHour: 19,
      skipDates: [],
    },
    staffUserId: owner,
  });
});
const people = () => db.select().from(s.waCampaignRecipients);

describe('the arguments', () => {
  it('is a dry run unless both words are there', () => {
    expect(outreachArgs(ARGV)).toMatchObject({ apply: false, keepLookalikes: false });
    expect(outreachArgs([...ARGV, '--apply'])).toMatch(/needs --yes/u);
    expect(outreachArgs([...ARGV, '--apply', '--yes'])).toMatchObject({ apply: true });
  });

  it('refuses an Excel file, a basis that is our own consent record, a missing note and an unknown word', () => {
    const swap = (from: string, to: string) => outreachArgs(ARGV.map((a) => (a === from ? to : a)));
    expect(swap('list.csv', 'list.xlsx')).toMatch(/CSV UTF-8/u);
    expect(swap('number_given_to_us', 'marketing_consent')).toMatch(
      /one of: number_given_to_us, written_opt_in/u,
    );
    expect(swap('They gave them to us', ' ')).toMatch(/how the numbers were collected/u);
    expect(outreachArgs([...ARGV, '--phone', 'x'])).toBeTypeOf('string');
    expect(outreachArgs([])).toMatch(/^Usage/u);
  });
});

describe('the import', () => {
  it('counts first and writes nothing; with --apply it writes exactly that; no number is ever printed', async () => {
    const dry = await runOutreachImport(t(), args(), CSV);
    expect(dry.ok).toBe(true);
    expect(await people()).toHaveLength(0);
    const wet = await runOutreachImport(t(), args({ apply: true }), CSV);
    for (const out of [dry.lines.join('\n'), wet.lines.join('\n')]) {
      expect(out).toContain('8 rows, 4 different mobile numbers');
      expect(out).toMatch(/ 1 {2}rows without a number/u);
      expect(out).toMatch(/ 2 {2}not a mobile number for certain/u);
      expect(out).toMatch(/ 2 {2}of these read like a landline/u);
      expect(out).toMatch(/ 1 {2}twice in the file/u);
      expect(out).toMatch(/ 1 {2}said STOP/u);
      expect(out).toMatch(/ 1 {2}have an account/u);
      expect(out).toMatch(/ 2 {2}(?:would be added|ADDED)/u);
      expect(out).not.toMatch(/\d{7}/u);
      expect(out).not.toMatch(/Ramesh|Suresh/u);
    }
    expect((await people()).map((p) => p.phone).sort()).toEqual(['+919876543210', '+919876543211']);
    // Neither the names nor anything else of the file is in the database.
    expect(JSON.stringify([await people(), await db.select().from(s.waCampaigns)])).not.toMatch(
      /Ramesh|Suresh/u,
    );
    const [c] = await db.select().from(s.waCampaigns).where(eq(s.waCampaigns.key, 'mechanic-invite-1'));
    expect(c).toMatchObject({ status: 'ready', consentNote: 'They gave them to us' });
  });

  it('takes the numbers that only look like a landline when a person says so', async () => {
    const out = await runOutreachImport(t(), args({ apply: true, keepLookalikes: true }), CSV);
    expect(out.lines.join('\n')).toMatch(/ 3 {2}ADDED/u);
    expect((await people()).map((p) => p.phone)).toContain('+917752412345');
  });

  it('a column that is not there is said, not guessed', async () => {
    const out = await runOutreachImport(t(), args({ column: 'Phone' }), CSV);
    expect(out).toEqual({ ok: false, lines: ['The file has no column "Phone".'] });
  });
});
