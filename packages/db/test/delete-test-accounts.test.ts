/**
 * Deleting the test ACCOUNTS (founder 2026-12-10: "yes remove all the test accounts", "and their data aswell";
 * docs/runbooks/delete-test-accounts.md): the dry run writes nothing; apply deletes the test users and every row
 * that hangs off them (network members and their media, roles, consents …) while real users stay; a test user who
 * still owns a transaction, a protected (founder) account, too many accounts and a row that would be left dangling are
 * all refused; append-only triggers are back on afterwards; backup files and one audit row are written.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import {
  createUstaadPost,
  deleteTestAccounts,
  ensureUser,
  joinUstaad,
  syncRbacCatalogue,
  writeAccountsBackup,
  type DeleteAccountsOptions,
  type DeleteAccountsRun,
  type Tx,
} from '../src/repo';
import { rowsOf } from '../src/repo/sql-rows';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;

let qa: string; // QA phone range
let tester: string; // tester list, outside the QA phone range
let real: string; // a real customer
let qaMember: string;
let realMember: string;
let seq = 0;
let productId = '';
let productMediaPath = '';
let total = 0; // users in the database before any run (the fixture adds some of its own)

class Rollback extends Error {
  constructor(readonly run: DeleteAccountsRun) {
    super('rollback');
  }
}

async function dryRun(opts: Partial<DeleteAccountsOptions> = {}): Promise<DeleteAccountsRun> {
  try {
    await db.transaction(async (tx) => {
      throw new Rollback(await deleteTestAccounts(tx, { apply: false, ...opts }));
    });
  } catch (e) {
    if (e instanceof Rollback) return e.run;
    throw e;
  }
  throw new Error('unreachable');
}
const apply = (opts: Partial<DeleteAccountsOptions> = {}) =>
  db.transaction((tx) => deleteTestAccounts(tx as unknown as Tx, { apply: true, ...opts }));

const count = async (q: ReturnType<typeof sql>) =>
  Number(rowsOf<{ n: unknown }>(await db.execute(q))[0]?.n ?? 0);
const users = () => count(sql`select count(*) as n from users`);

async function person(phone: string, name: string) {
  seq += 1;
  const u = await ensureUser(db, {
    firebaseUid: `del-acc-${String(seq)}`,
    phone,
    email: `del-acc-${String(seq)}@example.com`,
    emailVerified: true,
  });
  await db.update(s.users).set({ name }).where(eq(s.users.id, u.id));
  return u.id;
}

async function member(userId: string, name: string): Promise<string> {
  const m = await joinUstaad(
    t(),
    { userId },
    {
      track: 'ustaad',
      specialities: ['two_wheeler'] as never,
      displayName: name,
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
  return m.id;
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  const f = await seedServiceFixture(db);
  await syncRbacCatalogue(t());
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur });
  qa = await person('+919000000102', 'QA One');
  tester = await person('+919812300002', 'Tester Two');
  real = await person('+919812345678', 'Real Customer');
  await db.insert(s.ustaadPreviewTesters).values({ userId: tester, reasonCode: 'qa_run' });
  qaMember = await member(qa, 'QA Mistri');
  realMember = await member(real, 'Real Mistri');
  // Dependants of the QA account: consent, a role, network follows both ways, media with a variant.
  await db
    .insert(s.consents)
    .values({ userId: qa, purpose: 'account', granted: true, noticeVersion: 'v1', source: 'test' });
  await db.execute(
    sql`insert into ustaad_follows (follower_id, followee_id) values (${realMember}, ${qaMember}), (${qaMember}, ${realMember})`,
  );
  const [media] = await db
    .insert(s.ustaadMedia)
    .values({
      ownerMemberId: qaMember,
      host: 'supabase',
      bucket: 'media',
      kind: 'image',
      status: 'verified',
      declaredBytes: 40_000,
      declaredMime: 'image/webp',
      sha256: 'a'.repeat(64),
      width: 1080,
      height: 720,
      objectKey: `m/${qaMember}/${randomUUID()}.webp`,
      uploadExpiresAt: new Date(Date.now() + 3_600_000),
    })
    .returning();
  if (!media) throw new Error('media');
  await db.insert(s.ustaadMediaVariants).values({
    mediaId: media.id,
    variant: 'thumb',
    objectKey: `m/${qaMember}/${randomUUID()}.webp`,
    bytes: 1000,
    width: 200,
    height: 200,
  });
  // A real user's setting was last changed by the QA account (nullable actor link: unlinked, row kept).
  await db.insert(s.settings).values({ key: 'test.del_accounts', value: { a: 1 }, updatedBy: qa });
  // Catalogue content a test ADMIN uploaded: a product photo (row, media row, storage) that must survive.
  const [cat] = await db.insert(s.categories).values({ slug: 'del-cat', name: 'Cat', sort: 1 }).returning();
  const [brand] = await db.insert(s.brands).values({ slug: 'del-brand', name: 'Brand' }).returning();
  const [product] = await db
    .insert(s.products)
    .values({
      categoryId: cat?.id ?? '',
      brandId: brand?.id ?? '',
      hsn: '8507',
      gstRateBp: 1800,
      status: 'live',
      hindiMachine: true,
      slug: 'del-product',
      name: 'Product',
    })
    .returning();
  productId = product?.id ?? '';
  const mediaKey = `product-photo/${productId}/${randomUUID()}`;
  const [pm] = await db
    .insert(s.mediaObjects)
    .values({
      ownerKind: 'product_photo',
      ownerId: productId,
      bucket: 'service-photos',
      path: `${mediaKey}.webp`,
      thumbPath: `${mediaKey}-thumb.webp`,
      width: 800,
      height: 600,
      bytes: 1000,
      thumbBytes: 100,
      sha256: 'b'.repeat(64),
      uploadedBy: qa,
    })
    .returning();
  productMediaPath = `${mediaKey}.webp`;
  await db.insert(s.productPhotos).values({
    productId,
    mediaId: pm?.id ?? '',
    path640: `${mediaKey}-640.webp`,
    alt: 'Product photo',
    altHi: 'Product photo hi',
    width: 800,
    height: 600,
    createdBy: qa,
    reviewedBy: qa,
  });
  // The QA account's own trade account with its event, and its own network post.
  const [ta] = await db
    .insert(s.tradeAccounts)
    .values({ userId: qa, status: 'verified', businessName: 'QA Garage', businessType: 'garage' })
    .returning();
  await db.insert(s.tradeAccountEvents).values({
    tradeAccountId: ta?.id ?? '',
    userId: qa,
    event: 'trade_account_verified',
    actorUserId: qa,
  });
  await createUstaadPost(
    t(),
    { userId: qa, memberId: qaMember },
    {
      kind: 'text',
      body: 'QA ka post',
      correction: 'none',
      media: [],
      tags: [],
      idemKey: `k${randomUUID().replace(/-/g, '').slice(0, 20)}`,
    },
  );
  total = await users();
}, 180_000);

afterAll(async () => {
  await client.close();
});

describe('delete test accounts', () => {
  it('dry run lists the QA-range and tester-list accounts, never a real one, and writes nothing', async () => {
    const before = { u: await users(), m: await count(sql`select count(*) as n from ustaad_members`) };
    const run = await dryRun();
    expect(run.plan.accounts.map((a) => a.name).sort()).toEqual(['QA One', 'Tester Two']);
    expect(run.plan.accounts.every((a) => (a.phoneTail ?? '').length === 4)).toBe(true);
    const tables = Object.fromEntries(run.plan.tables.map((x) => [x.table, x.count]));
    expect(tables.users).toBe(2);
    expect(tables.ustaad_members).toBe(1);
    expect(tables.consents).toBeGreaterThanOrEqual(1);
    expect(tables.ustaad_follows).toBe(2);
    expect(tables.ustaad_media_variants).toBe(1);
    expect(run.plan.storage.map((x) => x.store)).toEqual(['ustaad_media', 'ustaad_media']);
    // Platform content a test admin uploaded or created is never in the delete list, only unlinked.
    for (const keep of ['product_photos', 'media_objects', 'products', 'settings'])
      expect(tables[keep]).toBeUndefined();
    expect(run.plan.storage.some((x) => x.key === productMediaPath)).toBe(false);
    const unlinked = run.plan.nullified.map((n) => `${n.table}.${n.columns.join()}`);
    expect(unlinked).toContain('product_photos.created_by');
    expect(unlinked).toContain('media_objects.uploaded_by');
    // The account's own network post and trade account go with it.
    expect(tables.ustaad_posts).toBe(1);
    expect(tables.trade_accounts).toBe(1);
    expect(tables.trade_account_events).toBe(1);
    expect(run.plan.nullified.some((n) => n.table === 'settings')).toBe(true);
    expect(run.plan.blocking).toEqual([]);
    expect(run.plan.firebaseUids).toHaveLength(2);
    expect({ u: await users(), m: await count(sql`select count(*) as n from ustaad_members`) }).toEqual(
      before,
    );
    expect(await count(sql`select count(*) as n from audit_log where action = 'accounts.test_deleted'`)).toBe(
      0,
    );
  });

  it('refuses when a test user still has a transaction (run the purge first)', async () => {
    await db.insert(s.carts).values({ userId: qa });
    const run = await dryRun();
    expect(run.plan.blocking.map((b) => [b.kind, b.table])).toEqual([['transactions', 'carts']]);
    expect(run.plan.blocking[0]?.owners.join()).toContain('QA One');
    await expect(apply()).rejects.toThrow(/refused/);
    expect(await users()).toBe(total);
    await db.delete(s.carts).where(eq(s.carts.userId, qa));
  });

  it('FK guard: a kept row that would be left dangling blocks apply, and an explicit alsoDelete clears it', async () => {
    const [v] = await db
      .insert(s.agreementVersions)
      .values({ version: 1, textEn: 'x', textHi: 'x', createdBy: qa })
      .returning();
    const run = await dryRun();
    expect(run.plan.blocking.map((b) => [b.kind, b.table, b.columns.join()])).toEqual([
      ['needs_look', 'agreement_versions', 'created_by'],
    ]);
    await expect(apply()).rejects.toThrow(/block the delete/);
    expect(await users()).toBe(total);
    const withOwned = await dryRun({ alsoDelete: ['agreement_versions.created_by'] });
    expect(withOwned.plan.blocking).toEqual([]);
    if (v) await db.delete(s.agreementVersions).where(eq(s.agreementVersions.id, v.id));
  });

  it('moderation history by a test account is kept: reported with the rows, apply refuses, nothing is deleted', async () => {
    class Done extends Error {}
    // Each attempt runs in its own transaction that is always rolled back (the table is append-only).
    const attempt = async (fn: (tx: Tx) => Promise<void>) => {
      await expect(
        db.transaction(async (tx) => {
          await tx.insert(s.ustaadModerationActions).values({
            targetType: 'member',
            targetId: realMember,
            action: 'warn',
            reasonCode: 'abuse',
            actorId: qa,
          });
          await fn(tx);
          throw new Done();
        }),
      ).rejects.toBeInstanceOf(Done);
    };
    await attempt(async (tx) => {
      const run = await deleteTestAccounts(tx, { apply: false });
      const found = run.plan.blocking.find((b) => b.table === 'ustaad_moderation_actions');
      expect(found?.kind).toBe('needs_look');
      expect(found?.samples).toHaveLength(1);
      expect(run.plan.tables.map((x) => x.table)).not.toContain('ustaad_moderation_actions');
    });
    await attempt(async (tx) => {
      await expect(deleteTestAccounts(tx, { apply: true })).rejects.toThrow(/block the delete/);
      const left = rowsOf<{ n: unknown }>(
        await tx.execute(sql`select count(*) as n from ustaad_moderation_actions where actor_id = ${qa}`),
      );
      expect(Number(left[0]?.n)).toBe(1);
    });
  });

  it('--also-delete removes test moderation actions and invites (children unlinked), refused without it', async () => {
    class Done extends Error {}
    const [city] = await db.select().from(s.cities).limit(1);
    const attempt = async (fn: (tx: Tx) => Promise<void>) => {
      await expect(
        db.transaction(async (tx) => {
          const [act] = await tx
            .insert(s.ustaadModerationActions)
            .values({
              targetType: 'member',
              targetId: realMember,
              action: 'warn',
              reasonCode: 'abuse',
              actorId: qa,
            })
            .returning();
          // A real member's strike points at the test moderator's action; a report was decided by the test account.
          await tx
            .insert(s.ustaadStrikes)
            .values({ memberId: realMember, reasonCode: 'abuse', actionId: act?.id });
          await tx.insert(s.ustaadReports).values({
            code: 'UR-RPR-2026-ABCDEF',
            targetType: 'member',
            targetId: realMember,
            reporterId: realMember,
            reasonCode: 'abuse',
            dueAt: new Date(),
            status: 'dismissed',
            decidedBy: qa,
          } as never);
          // A member report FILED by the test member (CHECK: source member needs a reporter) goes with the member.
          await tx.insert(s.ustaadReports).values({
            code: 'UR-RPR-2026-QQQQQQ',
            targetType: 'member',
            targetId: realMember,
            reporterId: qaMember,
            reasonCode: 'abuse',
            dueAt: new Date(),
            status: 'dismissed',
            decidedBy: real,
          } as never);
          await tx.insert(s.deliveryAgentInvites).values({
            tokenHash: randomUUID().replace(/-/g, '').repeat(2),
            name: 'Sonu QA',
            phone: '+919000000007',
            cityId: city?.id ?? '',
            vehicleType: 'bike',
            status: 'revoked',
            createdBy: qa,
            expiresAt: new Date(),
          });
          await fn(tx);
          throw new Done();
        }),
      ).rejects.toBeInstanceOf(Done);
    };
    const also = ['ustaad_moderation_actions.actor_id', 'delivery_agent_invites.created_by'];
    await attempt(async (tx) => {
      const run = await deleteTestAccounts(tx, { apply: false });
      expect(run.plan.blocking.map((b) => b.table).sort()).toEqual([
        'delivery_agent_invites',
        'ustaad_moderation_actions',
      ]);
    });
    await attempt(async (tx) => {
      await expect(deleteTestAccounts(tx, { apply: true })).rejects.toThrow(/block the delete/);
    });
    await attempt(async (tx) => {
      const run = await deleteTestAccounts(tx, { apply: true, alsoDelete: also });
      expect(run.plan.blocking).toEqual([]);
      expect(run.deleted?.ustaad_moderation_actions).toBe(1);
      expect(run.deleted?.delivery_agent_invites).toBe(1);
      expect(run.deleted?.ustaad_reports).toBe(1);
      expect(
        Number(
          rowsOf<{ n: unknown }>(
            await tx.execute(sql`select count(*) as n from ustaad_reports where code = 'UR-RPR-2026-QQQQQQ'`),
          )[0]?.n,
        ),
      ).toBe(0);
      expect(run.backup.map((b) => b.table)).toContain('ustaad_moderation_actions');
      const n = async (q: ReturnType<typeof sql>) =>
        Number(rowsOf<{ n: unknown }>(await tx.execute(q))[0]?.n);
      expect(
        await n(
          sql`select count(*) as n from ustaad_strikes where member_id = ${realMember} and action_id is null`,
        ),
      ).toBe(1);
      expect(
        await n(
          sql`select count(*) as n from ustaad_reports where code = 'UR-RPR-2026-ABCDEF' and decided_by is null`,
        ),
      ).toBe(1);
      expect(
        await n(sql`select count(*) as n from pg_trigger where tgenabled = 'D' and not tgisinternal`),
      ).toBe(0);
    });
  });

  it('the dry run catches a null-out that would break a CHECK (needs a look, not an apply-time failure)', async () => {
    class Done extends Error {}
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(
          sql`alter table settings add constraint tmp_actor_required check (updated_by is not null) not valid`,
        );
        const run = await deleteTestAccounts(tx, { apply: false });
        const found = run.plan.blocking.find((b) => b.table === 'settings');
        expect(found?.kind).toBe('needs_look');
        expect(found?.owners.join()).toContain('tmp_actor_required');
        expect(found?.samples.length).toBeGreaterThan(0);
        throw new Done();
      }),
    ).rejects.toBeInstanceOf(Done);
  });

  it('refuses a protected phone or name, too many accounts, and a staff-role tester outside the QA range', async () => {
    await expect(dryRun({ protectedPhones: ['+91 98123 00002'] })).rejects.toThrow(/protected phone/);
    await expect(dryRun({ protectedNames: ['tester two'] })).rejects.toThrow(/protected name/);
    await expect(dryRun({ max: 1 })).rejects.toThrow(/--max is 1/);
    const [role] = await db.select().from(s.roles).where(eq(s.roles.key, 'finance'));
    if (!role) throw new Error('role');
    const [ur] = await db.insert(s.userRoles).values({ userId: tester, roleId: role.id }).returning();
    await expect(dryRun()).rejects.toThrow(/staff role/);
    if (ur) await db.delete(s.userRoles).where(eq(s.userRoles.id, ur.id));
  });

  it('apply deletes the test users and their data, keeps real users, writes backup and audit row', async () => {
    const [role] = await db.select().from(s.roles).where(eq(s.roles.key, 'customer'));
    if (role) await db.insert(s.userRoles).values({ userId: qa, roleId: role.id });
    // The real user's role was granted by the QA account: unlinked, not deleted.
    if (role) await db.insert(s.userRoles).values({ userId: real, roleId: role.id, grantedBy: qa });
    const preview = await dryRun();
    // An append-only table is touched (deleted from or unlinked) and its trigger is on again afterwards.
    expect(
      preview.plan.tables.some((x) => x.appendOnly) ||
        preview.plan.nullified.some((n) => n.table.startsWith('ustaad_events')),
    ).toBe(true);
    const dir = mkdtempSync(join(tmpdir(), 'del-acc-'));
    try {
      expect(writeAccountsBackup(dir, preview)).toBeGreaterThan(3);
      expect(existsSync(join(dir, '_plan.json'))).toBe(true);
      expect(JSON.parse(readFileSync(join(dir, 'users.json'), 'utf8'))).toHaveLength(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const run = await apply();
    expect(run.deleted?.users).toBe(2);
    expect(await users()).toBe(total - 2);
    expect(await count(sql`select count(*) as n from users where id = ${real}`)).toBe(1);
    expect(await count(sql`select count(*) as n from ustaad_members where id = ${realMember}`)).toBe(1);
    expect(await count(sql`select count(*) as n from ustaad_members where id = ${qaMember}`)).toBe(0);
    expect(await count(sql`select count(*) as n from ustaad_follows`)).toBe(0);
    expect(await count(sql`select count(*) as n from ustaad_media`)).toBe(0);
    expect(await count(sql`select count(*) as n from ustaad_posts where author_id = ${qaMember}`)).toBe(0);
    expect(await count(sql`select count(*) as n from trade_accounts where user_id = ${qa}`)).toBe(0);
    expect(await count(sql`select count(*) as n from trade_account_events`)).toBe(0);
    // Catalogue content survives, only the uploader link is gone.
    expect(
      await count(
        sql`select count(*) as n from product_photos where product_id = ${productId} and created_by is null and reviewed_by is null`,
      ),
    ).toBe(1);
    expect(
      await count(
        sql`select count(*) as n from media_objects where owner_kind = 'product_photo' and uploaded_by is null`,
      ),
    ).toBe(1);
    expect(await count(sql`select count(*) as n from ustaad_media_variants`)).toBe(0);
    expect(await count(sql`select count(*) as n from consents where user_id = ${qa}`)).toBe(0);
    expect(await count(sql`select count(*) as n from user_roles where user_id = ${qa}`)).toBe(0);
    expect(preview.plan.nullified.map((n) => n.table)).toContain('user_roles');
    expect(
      await count(sql`select count(*) as n from user_roles where user_id = ${real} and granted_by is null`),
    ).toBeGreaterThanOrEqual(1);
    expect(await count(sql`select count(*) as n from user_roles where granted_by = ${qa}`)).toBe(0);
    expect(
      await count(
        sql`select count(*) as n from settings where key = 'test.del_accounts' and updated_by is null`,
      ),
    ).toBe(1);
    expect(await count(sql`select count(*) as n from ustaad_preview_testers`)).toBe(0);
    expect(
      await count(sql`select count(*) as n from pg_trigger where tgenabled = 'D' and not tgisinternal`),
    ).toBe(0);
    const audit = rowsOf<{ after: { users: string[]; deleted: Record<string, number> }; reason: string }>(
      await db.execute(sql`select after, reason from audit_log where action = 'accounts.test_deleted'`),
    );
    expect(audit).toHaveLength(1);
    expect(audit[0]?.reason).toBe('prelaunch_test_accounts_delete');
    expect(audit[0]?.after.users.sort()).toEqual([qa, tester].sort());
    expect(audit[0]?.after.deleted.users).toBe(2);
    // A second run has nothing left to do.
    expect((await dryRun()).plan.accounts).toEqual([]);
  });
});
