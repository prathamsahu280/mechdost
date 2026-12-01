/**
 * Link the Mechanic Network QA test accounts (founder 2026-11-30: the network is for workshops and approved mechanics;
 * "Link test ones, keep posts"). For each test phone: already eligible (workshop owner/staff or approved mechanic) →
 * left alone; otherwise a mechanic application is filed for that account and approved by the QA Admin staff account
 * with a reason, through the repositories (audit, state machine, version). Idempotent: a second run changes nothing.
 *
 *   pnpm --filter @mechdost/db exec tsx scripts/ustaad-link-testers.ts --dry-run
 *   pnpm --filter @mechdost/db exec tsx scripts/ustaad-link-testers.ts
 *
 * Prints only the last four digits of each phone; never a connection string.
 */
import { fileURLToPath } from 'node:url';
import { and, desc, eq } from 'drizzle-orm';
import { createDb } from '../src/client';
import { partnerApplications, ustaadMembers, users } from '../src/schema';
import { approveMechanicApplication, submitMechanicApplication, ustaadEligibilityOf } from '../src/repo';

const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
try {
  process.loadEnvFile(rootEnv);
} catch {
  // env from the shell
}
const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) throw new Error('DATABASE_URL is missing');

/** The seven QA personas of the 2026-11-27 simulation (memory: real-api-test-inputs). */
const PHONES = ['0002', '0003', '0004', '0006', '0007', '0008', '0009'].map((s) => `+91900000${s}`);
const STAFF_NAME = 'QA Admin';
const NOTE = 'QA test persona linked (founder 2026-11-30: network for workshops and approved mechanics)';
const dryRun = process.argv.includes('--dry-run');

const { db, sql } = createDb(url, { max: 1 });
try {
  const [staff] = await db.select({ id: users.id }).from(users).where(eq(users.name, STAFF_NAME));
  if (!staff) throw new Error('QA Admin not found');
  for (const phone of PHONES) {
    const tail = phone.slice(-4);
    const [u] = await db
      .select({ id: users.id, name: users.name, verified: users.phoneVerifiedAt })
      .from(users)
      .where(eq(users.phone, phone));
    if (!u) {
      console.log(`${tail}: no account`);
      continue;
    }
    const before = await ustaadEligibilityOf(db, u.id);
    if (before.eligible) {
      console.log(`${tail}: already eligible via ${String(before.via)}`);
      continue;
    }
    const [member] = await db
      .select({ name: ustaadMembers.displayName, pincode: ustaadMembers.pincode })
      .from(ustaadMembers)
      .where(eq(ustaadMembers.userId, u.id));
    const [open] = await db
      .select({
        code: partnerApplications.code,
        version: partnerApplications.version,
        status: partnerApplications.status,
      })
      .from(partnerApplications)
      .where(and(eq(partnerApplications.applicantUserId, u.id), eq(partnerApplications.kind, 'mechanic')))
      .orderBy(desc(partnerApplications.createdAt))
      .limit(1);
    if (dryRun) {
      console.log(
        `${tail}: would ${open && (open.status === 'new' || open.status === 'in_review') ? `approve ${open.code}` : 'file and approve a mechanic application'} (member: ${member ? 'yes' : 'no'}, phone verified: ${u.verified ? 'yes' : 'no'})`,
      );
      continue;
    }
    let code: string;
    let version: number;
    if (open && (open.status === 'new' || open.status === 'in_review')) {
      code = open.code;
      version = open.version;
    } else {
      const r = await submitMechanicApplication(db, {
        userId: u.id,
        name: (member?.name ?? u.name ?? 'QA Mechanic').slice(0, 80),
        pincode: member?.pincode ?? '492001',
        specialities: ['car_suv', 'engine'],
        yearsClaimed: 5,
        serviceRadiusKm: 5,
        note: `${NOTE}. Test account, not a real person.`,
      });
      code = r.code;
      version = 1;
    }
    await approveMechanicApplication(db, {
      scope: { all: true },
      code,
      expectedVersion: version,
      staffUserId: staff.id,
      note: NOTE,
    });
    const after = await ustaadEligibilityOf(db, u.id);
    console.log(`${tail}: linked via ${String(after.via)} (${code}), eligible: ${String(after.eligible)}`);
  }
} finally {
  await sql.end();
}
