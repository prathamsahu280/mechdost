/**
 * Pre-launch purge of test transactions (founder 2026-12-02; docs/runbooks/purge-test-transactions.md): a test user's
 * order, payment, events and delivery job go; a real customer's order (and the shop it sits with) stays intact;
 * append-only triggers are enabled afterwards, also when the apply fails halfway; the dry run changes nothing.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { DemoFixture } from '../src/demo-seed';
import { purgeTestTransactions, type PurgeRun, type Tx } from '../src/repo';
import { rowsOf } from '../src/repo/sql-rows';
import * as s from '../src/schema';
import { makeAgent, packedOnlineOrder, placeOnlineOrder, makeWorld, type World } from './delivery-fixture';

const demoShopNames = (
  JSON.parse(
    readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
  ) as DemoFixture
).shops.map((x) => x.name);

let w: World;
let testOrder: { code: string; orderId: string; groupCode: string };
let realOrder: { code: string; orderId: string; groupCode: string };
let realUser: string;

class Rollback extends Error {
  constructor(readonly run: PurgeRun) {
    super('rollback');
  }
}

async function dryRun(): Promise<PurgeRun> {
  try {
    await w.db.transaction(async (tx) => {
      throw new Rollback(await purgeTestTransactions(tx, { apply: false, demoShopNames }));
    });
  } catch (e) {
    if (e instanceof Rollback) return e.run;
    throw e;
  }
  throw new Error('unreachable');
}

const count = async (q: ReturnType<typeof sql>) =>
  Number(rowsOf<{ n: unknown }>(await w.db.execute(q))[0]?.n ?? 0);

const disabledTriggers = async () =>
  rowsOf<{ name: string }>(
    await w.db.execute(sql`select tgname as name from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
      where c.relnamespace = 'public'::regnamespace and not tg.tgisinternal and tg.tgenabled <> 'O'`),
  );

beforeAll(async () => {
  w = await makeWorld();
  // The customer of the world is a QA test account (Firebase test-number range); an agent is online for jobs.
  await w.db
    .update(s.users)
    .set({ phone: '+919000000101', name: 'test account' })
    .where(eq(s.users.id, w.customer));
  await makeAgent(w);
  testOrder = await packedOnlineOrder(w);
  await placeOnlineOrder(w, 'cod');
  // A real customer (not on the test list) orders from the same shop.
  realUser = (
    await w.db
      .insert(s.users)
      .values({ firebaseUid: 'fb-real-customer', phone: '+919812345678', name: 'Real Customer' })
      .returning()
  )[0]!.id;
  realOrder = await packedOnlineOrder({ ...w, customer: realUser });
}, 120_000);

afterAll(async () => {
  await w.close();
});

describe('purge test transactions', () => {
  it('dry run: plans the test rows, lists the real order under needs-a-look, changes nothing', async () => {
    const before = await count(sql`select count(*) as n from order_events`);
    const run = await dryRun();
    const p = run.plan;
    expect(p.testUsers.map((u) => u.id)).toContain(w.customer);
    expect(p.testUsers.map((u) => u.id)).not.toContain(realUser);
    expect(p.purge.some((r) => r.kind === 'order_group' && r.code === testOrder.groupCode)).toBe(true);
    expect(p.needsLook.some((r) => r.kind === 'order_group' && r.code === realOrder.groupCode)).toBe(true);
    expect(p.purge.some((r) => r.code === realOrder.groupCode)).toBe(false);
    expect(p.tables.find((t) => t.table === 'order_events')?.count).toBeGreaterThan(0);
    expect(p.tables.find((t) => t.table === 'payments')?.count).toBeGreaterThan(0);
    // The shop holding the real order is kept; the other demo shops go.
    const sharma = p.partners.find((x) => x.name === 'Sharma Auto Parts');
    expect(sharma?.blockedBy.length).toBeGreaterThan(0);
    expect(p.partners.filter((x) => x.blockedBy.length === 0).length).toBe(3);
    expect(p.blocking).toEqual([]);
    expect(run.backup.find((b) => b.table === 'orders')?.rows.length).toBe(2);
    expect(await count(sql`select count(*) as n from order_events`)).toBe(before);
    expect(await count(sql`select count(*) as n from pg_class where relname like 'r_users%'`)).toBe(0);
  });

  it('a failure halfway rolls back everything and leaves no trigger disabled', async () => {
    // A second BEFORE DELETE trigger on order_events fails while the append-only one is switched off.
    await w.db.execute(sql`create function test_fail_delete() returns trigger language plpgsql as $$
      begin raise exception 'boom'; end $$`);
    await w.db.execute(sql`create trigger test_fail before delete on order_events
      for each row execute function test_fail_delete()`);
    const before = await count(sql`select count(*) as n from order_events`);
    let failure: unknown;
    try {
      await w.db.transaction((tx) =>
        purgeTestTransactions(tx as unknown as Tx, { apply: true, demoShopNames }),
      );
    } catch (e) {
      failure = e;
    } finally {
      await w.db.execute(sql`drop trigger test_fail on order_events`);
      await w.db.execute(sql`drop function test_fail_delete()`);
    }
    expect(String((failure as { cause?: unknown } | undefined)?.cause)).toMatch(/boom/);
    expect(await disabledTriggers()).toEqual([]);
    expect(await count(sql`select count(*) as n from order_events`)).toBe(before);
    expect(await count(sql`select count(*) as n from orders`)).toBe(3);
  });

  it('apply: test rows gone, the real order and its shop intact, triggers enabled, audit row written', async () => {
    const productsBefore = await count(sql`select count(*) as n from products`);
    const realEvents = await count(
      sql`select count(*) as n from order_events where order_id = ${realOrder.orderId}`,
    );
    const run = await w.db.transaction((tx) =>
      purgeTestTransactions(tx as unknown as Tx, { apply: true, demoShopNames }),
    );
    expect(run.deleted?.orders).toBe(2);
    expect(await count(sql`select count(*) as n from orders where user_id = ${w.customer}`)).toBe(0);
    expect(await count(sql`select count(*) as n from order_groups where user_id = ${w.customer}`)).toBe(0);
    expect(
      await count(sql`select count(*) as n from order_events where order_id = ${testOrder.orderId}`),
    ).toBe(0);
    expect(
      await count(sql`select count(*) as n from delivery_jobs where order_id = ${testOrder.orderId}`),
    ).toBe(0);
    // Real customer untouched.
    expect(await count(sql`select count(*) as n from orders where id = ${realOrder.orderId}`)).toBe(1);
    expect(
      await count(sql`select count(*) as n from order_events where order_id = ${realOrder.orderId}`),
    ).toBe(realEvents);
    expect(
      await count(sql`select count(*) as n from payments p join order_groups g on g.id = p.group_id
        where g.user_id = ${realUser}`),
    ).toBe(1);
    expect(await count(sql`select count(*) as n from shops where name = 'Sharma Auto Parts'`)).toBe(1);
    expect(await count(sql`select count(*) as n from shops`)).toBe(1);
    expect(await count(sql`select count(*) as n from products`)).toBe(productsBefore);
    expect(await count(sql`select count(*) as n from users where id = ${w.customer}`)).toBe(1);
    expect(await disabledTriggers()).toEqual([]);
    expect(
      await count(sql`select count(*) as n from audit_log where action = 'purge.test_transactions'`),
    ).toBe(1);
    // Append-only protection is back on.
    const blocked = await w.db
      .execute(sql`delete from order_events where order_id = ${realOrder.orderId}`)
      .then(
        () => null,
        (e: unknown) => String((e as { cause?: unknown }).cause),
      );
    expect(blocked).toMatch(/append-only/);
    // Idempotent: a second run finds nothing more of the test user's.
    const again = await dryRun();
    expect(again.plan.purge.filter((r) => r.kind === 'order_group')).toEqual([]);
  });
});
