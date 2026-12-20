/**
 * Pre-launch purge, workshop path (docs/runbooks/purge-test-transactions.md): a QA workshop with a test customer's
 * service request and a QA member's network job. The job names the workshop and cannot be unlinked
 * (`ustaad_jobs_one_employer`), so without `deleteNetworkLinks` the workshop stays (NEEDS A LOOK) while the request
 * goes; with it, job and workshop go. A workshop whose only signal is "created by a test user" is never selected, and
 * a real workshop is never touched.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import {
  createServiceRequest,
  ensureUser,
  joinUstaad,
  purgeTestTransactions,
  syncRbacCatalogue,
  type PurgeRun,
  type Tx,
} from '../src/repo';
import { rowsOf } from '../src/repo/sql-rows';
import * as s from '../src/schema';
import { istDateString } from '@mechdost/shared/time';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
let qaWorkshop: string;
let weakWorkshop: string;
let realWorkshop: string;
let qaJob: string;
let srCode: string;

const OPEN_DATE = (() => {
  for (let i = 1; i < 9; i += 1) {
    const d = istDateString(new Date(Date.now() + i * 86_400_000));
    if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) return d;
  }
  throw new Error('no open date');
})();

class Rollback extends Error {
  constructor(readonly run: PurgeRun) {
    super('rollback');
  }
}

async function dryRun(deleteNetworkLinks: boolean): Promise<PurgeRun> {
  try {
    await db.transaction(async (tx) => {
      throw new Rollback(await purgeTestTransactions(tx, { apply: false, deleteNetworkLinks }));
    });
  } catch (e) {
    if (e instanceof Rollback) return e.run;
    throw e;
  }
  throw new Error('unreachable');
}

const count = async (q: ReturnType<typeof sql>) =>
  Number(rowsOf<{ n: unknown }>(await db.execute(q))[0]?.n ?? 0);

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur });
  // The fixture customer is a QA test account (Firebase test-number range).
  await db.update(s.users).set({ phone: '+919000000078' }).where(eq(s.users.id, f.customer));
  const owner = await ensureUser(db, {
    firebaseUid: 'purge-ws-owner',
    phone: '+919000000077',
    email: 'purge-ws-owner@example.com',
    emailVerified: true,
  });
  const m = await joinUstaad(
    t(),
    { userId: owner.id },
    {
      track: 'ustaad',
      specialities: ['two_wheeler'] as never,
      displayName: 'QA Owner',
      showGarage: false,
      pincode: '492001',
      areaLabel: 'Pandri',
      yearsClaimed: 5,
      workPlace: 'shop',
      verifyMethods: [],
      consents: {
        ustaad_profile: true,
        ustaad_directory: false,
        ustaad_training: false,
        ustaad_offers: false,
      },
      turnstileToken: 'human-token-123',
    },
    { via: 'ustaad' },
  );

  qaWorkshop = (await addWorkshop(db, f, { name: 'QA Test Garage', slug: 'qa-test-garage' })).id;
  realWorkshop = (await addWorkshop(db, f, { name: 'Verma Motors', slug: 'verma-motors' })).id;
  weakWorkshop = (await addWorkshop(db, f, { name: 'Sahu Garage', slug: 'sahu-garage' })).id;
  // Created through a QA account but nothing else marks it as a test: never selected.
  await db.update(s.workshops).set({ createdBy: owner.id }).where(eq(s.workshops.id, weakWorkshop));
  await db.execute(sql`insert into user_roles (user_id, role_id, workshop_id)
    select ${owner.id}, r.id, ${qaWorkshop} from roles r where r.key = 'workshop_owner'`);

  const r = await createServiceRequest(t(), {
    userId: f.customer,
    idempotencyKey: 'purge-ws-request-0001',
    request: {
      workshopSlug: 'qa-test-garage',
      vehicleType: '2W',
      vehicle: 'Hero Splendor',
      serviceKeys: ['general_service'],
      concern: null,
      pincode: '492001',
      lat: null,
      lng: null,
      preferredDate: OPEN_DATE,
      preferredSlot: 'morning',
      pickup: false,
    },
  });
  srCode = r.code;
  const [j] = await db
    .insert(s.ustaadJobs)
    .values({
      code: 'UJ-RPR-2026-PURGEA',
      employerMemberId: m.id,
      workshopId: qaWorkshop,
      cityId: f.raipur,
      areaLabel: 'Pandri',
      roleCode: 'helper',
      title: 'Helper wanted',
      description: 'Full day helper.',
      payMinPaiseMonth: 800_000,
      payMaxPaiseMonth: 1_000_000,
      timing: '9 to 7',
      adultAttestedAt: new Date(),
      expiresAt: new Date(Date.now() + 86_400_000),
      status: 'open',
    })
    .returning();
  qaJob = j?.id ?? '';
}, 120_000);

afterAll(async () => {
  await client.close();
});

describe('purge test workshops', () => {
  it('without --with-network-links: the QA workshop named by a network job is NEEDS A LOOK; weak signal never', async () => {
    const p = (await dryRun(false)).plan;
    const qa = p.partners.find((x) => x.id === qaWorkshop);
    expect(qa?.rules).toContain('name_marker');
    expect(qa?.blockedBy).toContain('network_rows');
    expect(p.partners.find((x) => x.id === weakWorkshop)?.blockedBy).toContain('only_created_by_signal');
    expect(p.partners.some((x) => x.id === realWorkshop)).toBe(false);
    expect(p.purge.some((r) => r.kind === 'service_request' && r.code === srCode)).toBe(true);
    expect(p.blocking).toEqual([]);

    await db.transaction((tx) => purgeTestTransactions(tx, { apply: true }));
    expect(await count(sql`select count(*) as n from service_requests where code = ${srCode}`)).toBe(0);
    expect(await count(sql`select count(*) as n from workshops`)).toBe(3);
    expect(await count(sql`select count(*) as n from ustaad_jobs where id = ${qaJob}`)).toBe(1);
  });

  it('with --with-network-links: the QA job and the QA workshop go, the others stay', async () => {
    const run = await dryRun(true);
    expect(run.plan.partners.find((x) => x.id === qaWorkshop)?.blockedBy).toEqual([]);
    expect(run.plan.tables.find((x) => x.table === 'ustaad_jobs')?.count).toBe(1);
    await db.transaction((tx) => purgeTestTransactions(tx, { apply: true, deleteNetworkLinks: true }));
    expect(await count(sql`select count(*) as n from workshops where id = ${qaWorkshop}`)).toBe(0);
    expect(await count(sql`select count(*) as n from ustaad_jobs where id = ${qaJob}`)).toBe(0);
    expect(await count(sql`select count(*) as n from user_roles where workshop_id = ${qaWorkshop}`)).toBe(0);
    expect(
      await count(sql`select count(*) as n from workshops where id in (${realWorkshop}, ${weakWorkshop})`),
    ).toBe(2);
    expect(await count(sql`select count(*) as n from users where phone = '+919000000077'`)).toBe(1);
    expect(
      await count(sql`select count(*) as n from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
        where c.relnamespace = 'public'::regnamespace and not tg.tgisinternal and tg.tgenabled <> 'O'`),
    ).toBe(0);
  });
});
