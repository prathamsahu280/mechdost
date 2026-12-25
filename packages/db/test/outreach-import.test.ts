/** `pnpm db:outreach:import` (runbook whatsapp-campaigns.md): what it takes, what it refuses, and that a number is never printed. */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { insideRepository, outreachArgs, runOutreachImport, type OutreachArgs } from '../src/outreach-import';
import { applyWhatsAppOptMessage, createCampaign, grantRole, syncRbacCatalogue, type Tx } from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let owner = '';
const t = () => db as unknown as Tx;

const ARGV = [
  '--campaign',
  'mechanic-network-invite-1',
  '--file',
  'list.csv',
  '--phone-column',
  'Mobile Number',
  '--staff-phone',
  '+919812300001',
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
  '9,Cut,98765',
].join('\r\n');

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: 'oi-owner', phone: '+919812300001', phoneVerifiedAt: new Date() })
    .returning();
  owner = u!.id;
  await grantRole(t(), { userId: owner, role: 'super_admin', grantedBy: null });
  await db.insert(s.users).values({ firebaseUid: 'oi-1', phone: '+919876543212' });
  await applyWhatsAppOptMessage(t(), { phone: '+919876543213', message: 'bare_stop' });
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  await db.execute(
    sql`truncate wa_campaign_events, wa_campaign_reached, wa_campaign_recipients, wa_campaigns`,
  );
  await createCampaign(t(), {
    input: {
      title: 'Invite to mechanics',
      template: 'outreach.mechanic_invite',
      templateValues: {},
      audience: 'imported_list',
      consentBasis: 'number_given_to_us',
      consentNote: 'They gave them to us',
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

  const swap = (from: string, to: string) => outreachArgs(ARGV.map((a) => (a === from ? to : a)));

  it('refuses an Excel file and an unknown word', () => {
    expect(swap('list.csv', 'list.xlsx')).toMatch(/CSV UTF-8/u);
    expect(outreachArgs([...ARGV, '--phone', 'x'])).toBeTypeOf('string');
    expect(outreachArgs([])).toMatch(/^Usage/u);
  });

  it('takes no reason and no note: they stand on the campaign, written in the admin (security review 2026-12-25)', () => {
    for (const option of ['--note', '--consent-basis'])
      expect(outreachArgs([...ARGV, option, 'number_given_to_us']), option).toBeTypeOf('string');
  });

  it('refuses a campaign name with any other character than a to z, 0 to 9 and "-"', () => {
    for (const key of [
      'Invite',
      'a b c',
      'abc;rm',
      'abc$(x)',
      'abc"',
      'abc\ndef',
      '-abc',
      'नाम-1',
      'ab',
      'a'.repeat(41),
    ])
      expect(swap('mechanic-network-invite-1', key), key).toMatch(/--campaign/u);
  });
});

describe('the import', () => {
  it('counts first and writes nothing; with --apply it writes exactly that; no number is ever printed', async () => {
    const dry = await runOutreachImport(t(), args(), CSV);
    expect(dry.ok).toBe(true);
    expect(await people()).toHaveLength(0);
    const wet = await runOutreachImport(t(), args({ apply: true }), CSV);
    for (const out of [dry.lines.join('\n'), wet.lines.join('\n')]) {
      expect(out).toMatch(/ 9 {2}rows in all/u);
      expect(out).toMatch(/ 4 {2}different valid mobile numbers/u);
      expect(out).toMatch(/ 1 {2}rows without a number/u);
      expect(out).toMatch(/ 2 {2}left out as a possible landline:/u);
      expect(out).toMatch(/ 2 {4}an area code of Chhattisgarh/u);
      expect(out).toMatch(/ 0 {4}written like a landline of another state/u);
      expect(out).toMatch(/ 1 {2}left out as malformed/u);
      expect(out).toMatch(/ 1 {2}the same number again/u);
      expect(out).toMatch(/ 1 {2}said STOP/u);
      expect(out).toMatch(/ 1 {2}have an account/u);
      expect(out).toMatch(/ 2 {2}(?:would be added|ADDED)/u);
      expect(out).not.toMatch(/\d{7}/u);
      expect(out).not.toMatch(/Ramesh|Suresh/u);
    }
    expect((await people()).map((p) => p.phone).sort()).toEqual(['+919876543210', '+919876543211']);
    // Who did it stands on every row and in the audit log.
    expect((await people()).every((p) => p.createdBy === owner)).toBe(true);
    const built = (await db.select().from(s.auditLog)).filter((a) => a.action === 'wa_campaign.list_built');
    expect(built.at(-1)).toMatchObject({ actorUserId: owner, actorRole: 'staff' });
    // Neither the names nor anything else of the file is in the database.
    expect(JSON.stringify([await people(), await db.select().from(s.waCampaigns)])).not.toMatch(
      /Ramesh|Suresh/u,
    );
    const [c] = await db
      .select()
      .from(s.waCampaigns)
      .where(eq(s.waCampaigns.key, 'mechanic-network-invite-1'));
    // Why we may write to them is what the owner wrote in the admin, unchanged.
    expect(c).toMatchObject({
      status: 'ready',
      consentBasis: 'number_given_to_us',
      consentNote: 'They gave them to us',
    });
  });

  it('takes the numbers that only look like a landline when a person says so', async () => {
    const out = await runOutreachImport(t(), args({ apply: true, keepLookalikes: true }), CSV);
    expect(out.lines.join('\n')).toMatch(/ 3 {2}ADDED/u);
    expect((await people()).map((p) => p.phone)).toContain('+917752412345');
  });

  it('only an owner can do it', async () => {
    const [u] = await db
      .insert(s.users)
      .values({ firebaseUid: 'oi-marketing', phone: '+919812300002', phoneVerifiedAt: new Date() })
      .returning();
    await grantRole(t(), { userId: u!.id, role: 'marketing', grantedBy: owner });
    await expect(runOutreachImport(t(), args({ staffPhone: '+919812300002' }), CSV)).rejects.toMatchObject({
      code: 'NO_PERMISSION',
    });
    await expect(runOutreachImport(t(), args({ staffPhone: '+919812300003' }), CSV)).rejects.toMatchObject({
      code: 'NO_ACCOUNT',
    });
    expect(await people()).toHaveLength(0);
  });

  it('a file inside a Git folder is refused, also through a link; one outside is read', () => {
    // This test file itself lies in the repository.
    expect(insideRepository('test/outreach-import.test.ts')).toBe(true);
    const outside = mkdtempSync(join(tmpdir(), 'outreach-'));
    try {
      const file = join(outside, 'list.csv');
      writeFileSync(file, 'x');
      expect(insideRepository(file)).toBe(false);
      mkdirSync(join(outside, 'clone', '.git'), { recursive: true });
      writeFileSync(join(outside, 'clone', 'list.csv'), 'x');
      expect(insideRepository(join(outside, 'clone', 'list.csv'))).toBe(true);
      // A junction (Windows) or link that leads into it.
      symlinkSync(join(outside, 'clone'), join(outside, 'shortcut'), 'junction');
      expect(insideRepository(join(outside, 'shortcut', 'list.csv'))).toBe(true);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('a column that is not there is said, not guessed', async () => {
    const out = await runOutreachImport(t(), args({ column: 'Phone' }), CSV);
    expect(out).toEqual({ ok: false, lines: ['The file has no column "Phone".'] });
  });
});
