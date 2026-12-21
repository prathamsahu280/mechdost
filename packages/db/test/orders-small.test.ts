import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  codStatusFor,
  decideCodRequest,
  quoteCheckout,
  requestCod,
  withdrawCodRequest,
  type Tx,
  advanceShopOrder,
  expireDueDeliveryOffers,
  offerDeliveryJob,
  createServiceRequest,
  ensureUser,
  joinUstaad,
  purgeTestTransactions,
  syncRbacCatalogue,
  type PurgeRun,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { eq, sql } from 'drizzle-orm';
import {
  jobOf,
  keyring,
  makeAgent,
  makeWorld,
  orderOf,
  packedOnlineOrder,
  type World,
} from './delivery-fixture';
import { rowsOf } from '../src/repo/sql-rows';
import { istDateString } from '@mechdost/shared/time';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';
import { canAnswerQuestions } from '@mechdost/shared/ustaad/answer-rule';

/**
 * Merged 2026-12-22 (test clean-up): cod-dc-batch.test.ts, delivery-offer-expiry.test.ts, purge-test-workshops.test.ts, ustaad-qa-answer-rule.test.ts.
 * Each former file is one describe block; no test was removed.
 */
describe('cod-dc-batch', () => {
  const fixture = JSON.parse(
    readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
  ) as DemoFixture;

  let db: TestDb;
  let client: Awaited<ReturnType<typeof createTestDb>>['client'];
  const t = () => db as unknown as Tx;
  let staff = '';
  const ALL = { all: true } as const;
  const OIL = 'CAS-ACT4T-0900';
  const PIN = '492004';
  let n = 0;
  const newUser = async () =>
    (
      await db
        .insert(s.users)
        .values({ firebaseUid: `fb-codx-${String(++n)}`, phone: `+9198100${String(n).padStart(5, '0')}` })
        .returning()
    )[0]!.id;

  beforeAll(async () => {
    ({ db, client } = await createTestDb({ codDefaults: true }));
    await seedRaipurDemo(t(), fixture);
    staff = await newUser();
  });
  afterAll(async () => {
    await client.close();
  });

  describe('DC-F3 daily request limit', () => {
    it('refused attempts do not use it up; only created requests count', async () => {
      const user = await newUser();
      const first = await requestCod(t(), { userId: user, pincode: PIN, reasonCode: 'other', note: null });
      // Eight refused tries while a request is pending: each is a 409 and none counts.
      for (let i = 0; i < 8; i++)
        await expect(
          requestCod(t(), { userId: user, pincode: PIN, reasonCode: 'other', note: null }),
        ).rejects.toMatchObject({ code: 'COD_REQUEST_PENDING' });
      await withdrawCodRequest(t(), { userId: user, requestId: first.id, expectedVersion: first.version });
      // Four more created and withdrawn make five created: the sixth create is the one refused.
      for (let i = 0; i < 4; i++) {
        const r = await requestCod(t(), { userId: user, pincode: PIN, reasonCode: 'other', note: null });
        await withdrawCodRequest(t(), { userId: user, requestId: r.id, expectedVersion: r.version });
      }
      await expect(
        requestCod(t(), { userId: user, pincode: PIN, reasonCode: 'other', note: null }),
      ).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
    });
  });

  describe('DC-P6 ask again on a date', () => {
    it('after a rejection the status and the checkout quote carry the date; others have none', async () => {
      const user = await newUser();
      const r = await requestCod(t(), { userId: user, pincode: PIN, reasonCode: 'large_order', note: null });
      await decideCodRequest(t(), {
        requestId: r.id,
        expectedVersion: r.version,
        decision: 'reject',
        reasonCode: 'insufficient_history',
        staffUserId: staff,
        scope: ALL,
      });
      const status = await codStatusFor(t(), { userId: user, pincode: PIN });
      expect(status.askAgainAt).toBeInstanceOf(Date);
      expect(status.askAgainAt?.getTime() ?? 0).toBeGreaterThan(Date.now() + 6 * 86_400_000);
      const quote = await quoteCheckout(
        t(),
        { pincode: PIN, lines: [{ sku: OIL, qty: 1 }], locale: 'en' },
        { userId: user },
      );
      expect(quote.cod.eligibility.askAgainAt).toBe(status.askAgainAt?.toISOString());
      const fresh = await codStatusFor(t(), { userId: await newUser(), pincode: PIN });
      expect(fresh.askAgainAt).toBeNull();
    });
  });
});

describe('delivery-offer-expiry', () => {
  let w: World;
  beforeAll(async () => {
    w = await makeWorld();
    // A super admin receives the staff notice (`delivery_jobs:assign`, all cities).
    const [role] = await w.db.select({ id: s.roles.id }).from(s.roles).where(eq(s.roles.key, 'super_admin'));
    await w.db.insert(s.userRoles).values({ userId: w.staff, roleId: role?.id ?? '' });
  });
  afterAll(async () => {
    await w.close();
  });

  async function passDeadline(offerId: string) {
    const past = new Date(Date.now() - 60_000).toISOString();
    const offered = new Date(Date.now() - 3 * 60_000).toISOString();
    await w.db.execute(
      sql`update delivery_job_offers set offered_at = ${offered}::timestamptz, expires_at = ${past}::timestamptz
      where id = ${offerId}`,
    );
  }

  async function count(q: ReturnType<typeof sql>) {
    const res = (await w.db.execute(q)) as unknown as
      { rows?: { n: number | string }[] } | { n: number | string }[];
    const rows = Array.isArray(res) ? res : (res.rows ?? []);
    return Number(rows[0]?.n ?? 0);
  }

  describe('offer expiry sweep (DC-B11)', () => {
    it('expires an offer past its deadline twice in a row, with audit and staff notice', async () => {
      const { code, orderId } = await packedOnlineOrder(w);
      const o = await orderOf(w, code);
      await advanceShopOrder(w.t(), {
        shopIds: [w.shopId],
        code,
        expectedVersion: o.version,
        step: { to: 'ready_for_pickup' },
        staffUserId: w.shopUser,
        keyring,
      });
      for (let round = 0; round < 2; round += 1) {
        const job = await jobOf(w, orderId);
        expect(job.status).toBe('needs_agent');
        const agent = await makeAgent(w);
        const { offerId } = await offerDeliveryJob(w.t(), {
          scope: { all: true },
          staffUserId: w.staff,
          jobId: job.id,
          agentId: agent.agentId,
          expectedVersion: job.version,
        });
        // Not yet due: the sweep leaves it alone.
        expect((await expireDueDeliveryOffers(w.t())).expired).toBe(0);
        await passDeadline(offerId);
        const out = await expireDueDeliveryOffers(w.t());
        expect(out.failed).toEqual([]);
        expect(out.expired).toBe(1);
        expect((await jobOf(w, orderId)).status).toBe('needs_agent');
        expect(
          await count(
            sql`select count(*)::int as n from delivery_job_offers where id = ${offerId} and status = 'expired'`,
          ),
        ).toBe(1);
        expect(
          await count(sql`select count(*)::int as n from audit_log
          where action = 'delivery_job.offer_expired' and entity_id = ${job.id} and actor_role = 'system'
          and after->>'offerId' = ${offerId}`),
        ).toBe(1);
        expect(
          await count(sql`select count(*)::int as n from delivery_job_events
          where job_id = ${job.id} and kind = 'offer_expired' and offer_id = ${offerId}`),
        ).toBe(1);
        expect(
          await count(sql`select count(*)::int as n from notifications
          where kind = 'staff.delivery_offer_expired' and entity_id = ${offerId}`),
        ).toBeGreaterThanOrEqual(1);
      }
    });
  });
});

describe('purge-test-workshops', () => {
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
      expect(await count(sql`select count(*) as n from user_roles where workshop_id = ${qaWorkshop}`)).toBe(
        0,
      );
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
});

describe('ustaad-qa-answer-rule', () => {
  /**
   * One rule for who may answer (verified, at or above `ustaad.perks.answer_min_level`, or below it while
   * `ustaad.qa.apprentice_can_answer` is on):
   * `canAnswerQuestions` in the shared package. `repo/ustaad/qa.ts` must call it, not keep its own copy.
   */
  describe('qa.ts uses the shared answer rule', () => {
    const source = readFileSync(new URL('../src/repo/ustaad/qa.ts', import.meta.url), 'utf8');

    it('has no inline copy of the rule', () => {
      // (the other `track === 'ustaad'` use, Izzat counting, is a different rule)
      expect(source).not.toMatch(/'ustaad'\s*(&&|\|\|)\s*s\[/);
      expect(source).not.toMatch(/apprentice_can_answer'\]\s*[!=]==\s*true\s*\)?\s*\n?\s*throw/);
      expect(source).toContain('canAnswerQuestions(');
    });

    it('pins both values of the setting (founder 2026-12-08: verified Karigar and up; never unverified)', () => {
      const rule = (apprenticeCanAnswer: boolean) => ({ minLevel: 'naya' as const, apprenticeCanAnswer });
      const karigar = { level: 'naya', verificationState: 'verified' };
      const chhotu = { level: 'apprentice', verificationState: 'verified' };
      expect(canAnswerQuestions(karigar, rule(false))).toBe(true);
      expect(canAnswerQuestions(karigar, rule(true))).toBe(true);
      expect(canAnswerQuestions(chhotu, rule(false))).toBe(false);
      expect(canAnswerQuestions(chhotu, rule(true))).toBe(true);
      expect(canAnswerQuestions({ level: 'ustaad_pending', verificationState: 'pending' }, rule(true))).toBe(
        false,
      );
    });
  });
});
