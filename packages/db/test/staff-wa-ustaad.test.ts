/**
 * Mechanic Network staff alerts on WhatsApp (founder 2026-12-22: verification requests, appeals, held posts). The alert is
 * queued in the transaction of the change (a rolled-back hold sends nothing), once per item, version and person; it reaches
 * only staff with the permission for the member's city, a verified phone and their switch on; it carries no phone number,
 * no appeal note and at most 60 masked characters of a held post. A held post's Publish / Remove buttons act once through
 * the console's own decision; a second tap answers "already handled by"; a foreign city, a stale version, an expired token
 * and a post with photos are refused.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, getTableColumns, inArray, is, sql } from 'drizzle-orm';
import { PgTable, getTableConfig } from 'drizzle-orm/pg-core';
import { loadKeyring } from '../src/crypto';
import {
  actOnUstaadReport,
  approveUstaadVerification,
  claimHeldPhotoUpload,
  createUstaadPost,
  createUstaadReport,
  createUstaadTag,
  decideUstaadAppeal,
  deleteUstaadPost,
  editUstaadContent,
  ensureUser,
  fileUstaadAppeal,
  finishHeldPhotoUpload,
  flagUstaadMediaUnsafe,
  grantRole,
  handleStaffTap,
  heldPostAlertStillWanted,
  opsOutboxFailedLastHour,
  whatsAppUsage,
  issueStaffAction,
  joinUstaad,
  openUstaadAutoHoldReport,
  queueStaffUstaadWhatsApp,
  recordShownPhoto,
  rejectUstaadVerification,
  requestUstaadVerification,
  saveWhatsAppTemplateStatuses,
  suggestUstaadTag,
  syncRbacCatalogue,
  withdrawUstaadVerification,
  type Tx,
} from '../src/repo';
import { HELD_POST_COLUMNS, HELD_POST_TABLES } from '../src/repo/staff-wa-held-fields';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture, type Fixture } from './service-fixture';

const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: randomBytes(32).toString('base64'),
});

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
let n = 0;
let otherCityId = '';

interface Person {
  id: string;
  phone: string;
}
interface M {
  userId: string;
  memberId: string;
}

async function staff(
  name: string,
  opts: { language?: 'en' | 'hi'; verified?: boolean; optedOut?: boolean } = {},
): Promise<Person> {
  n += 1;
  const phone = `+9197300${String(10_000 + n)}`;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `fb-swu-${String(n)}`,
      name,
      phone,
      phoneVerifiedAt: opts.verified === false ? null : new Date(),
      language: opts.language ?? 'en',
      staffWaAlerts: !opts.optedOut,
    })
    .returning();
  return { id: u!.id, phone };
}

async function member(cityId?: string): Promise<M> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const user = await ensureUser(db, {
    firebaseUid: `swu-member-${id}`,
    phone: `+9197400${id.padStart(5, '0')}`,
    email: `swu-member-${id}@example.com`,
    emailVerified: true,
  });
  const m = await joinUstaad(
    t(),
    { userId: user.id },
    {
      track: 'ustaad',
      specialities: ['two_wheeler'] as never,
      displayName: `Mistri ${id}`,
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
  await db
    .update(s.ustaadMembers)
    .set({ level: 'naya', joinedAt: new Date(Date.now() - 90 * 86_400_000), ...(cityId ? { cityId } : {}) })
    .where(eq(s.ustaadMembers.id, m.id));
  return { userId: user.id, memberId: m.id };
}

const SCAM =
  'Pehle 200 rupay 9876543210@ybl pe bhejo, phir call karo 98765 43210 aur clutch plate le jao bhai';

/** Held for words an alert can show in full, so Publish may work (a masked UPI id or number never can). */
const READABLE = { body: 'Bullet ka silencer cut karwao, sasta kaam' };

type PostFields = Partial<typeof s.ustaadPosts.$inferInsert>;

/** A checked file of this member, as the upload path leaves it. */
async function mediaOf(author: M, kind: 'image' | 'video' = 'image', tx: Tx = t()): Promise<string> {
  const mime = kind === 'image' ? 'image/webp' : 'video/mp4';
  const [media] = await tx
    .insert(s.ustaadMedia)
    .values({
      ownerMemberId: author.memberId,
      host: 'supabase',
      bucket: 'media',
      kind,
      status: 'verified',
      declaredBytes: 40_000,
      declaredMime: mime,
      sha256: 'c'.repeat(64),
      objectKey: `m/${author.memberId}/${randomUUID()}.${kind === 'image' ? 'webp' : 'mp4'}`,
      uploadExpiresAt: new Date(Date.now() + 3_600_000),
    })
    .returning();
  return media!.id;
}

/** A held post with its auto report (the path posts.ts takes), optionally with files; returns the report. */
async function heldPost(
  author: M,
  opts: { cityId?: string; photo?: boolean; files?: string[]; fields?: PostFields; tx?: Tx } = {},
) {
  const tx = opts.tx ?? t();
  const [p] = await tx
    .insert(s.ustaadPosts)
    .values({
      authorId: author.memberId,
      cityId: opts.cityId ?? f.raipur,
      kind: 'photo',
      body: SCAM,
      status: 'held',
      heldReasonCode: 'auto_screen',
      ...opts.fields,
    })
    .returning();
  const files = opts.files ?? (opts.photo ? [await mediaOf(author, 'image', tx)] : []);
  for (const [position, mediaId] of files.entries())
    await tx.insert(s.ustaadPostMedia).values({ postId: p!.id, mediaId, position });
  const code = await openUstaadAutoHoldReport(tx, {
    targetType: 'post',
    targetId: p!.id,
    authorId: author.memberId,
    kind: 'post',
  });
  const [r] = await tx.select().from(s.ustaadReports).where(eq(s.ustaadReports.code, code!));
  return { postId: p!.id, report: r! };
}

const outbox = (event: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(and(eq(s.notificationOutbox.channel, 'whatsapp'), eq(s.notificationOutbox.templateKey, event)));
const outboxFor = async (event: string, entity: string) =>
  (await outbox(event)).filter((r) => r.dedupeKey.includes(entity));
const tokens = (entityId: string, tx: Tx = t()) =>
  tx.select().from(s.staffWhatsappActions).where(eq(s.staffWhatsappActions.entityId, entityId));

async function tap(
  who: Person,
  entityId: string,
  action: 'publish_held_post' | 'remove_held_post',
  tx: Tx = t(),
) {
  const row = (await tokens(entityId, tx)).find((r) => r.staffId === who.id && r.action === action);
  if (!row) throw new Error('no token');
  return handleStaffTap(tx, {
    senderDigits: who.phone.slice(1),
    nonce: row.nonce,
    action,
    entityId: row.entityId,
    version: row.entityVersion,
    shopId: null,
    keyring,
  });
}

/** The 12-taps-a-minute limit has its own tests; here each test starts with a clean minute (the log is append-only). */
beforeEach(async () => {
  await db.execute(sql`alter table staff_whatsapp_action_events disable trigger user`);
  await db.delete(s.staffWhatsappActionEvents);
  await db.execute(sql`alter table staff_whatsapp_action_events enable trigger user`);
});

let admin: Person; // super admin, all cities
let cm: Person; // community manager, Raipur, Hindi
let cmOther: Person; // community manager, another city
let optedOut: Person; // community manager, Raipur, switch off
let unverified: Person; // community manager, Raipur, phone not verified
let ops: Person; // operations manager: moderates, does not verify
let author: M;
let viewer: M;

const EVENTS = ['staff.ustaad_held_post', 'staff.ustaad_verification', 'staff.ustaad_appeal'];
async function templates(keys: readonly string[], enabled: boolean) {
  for (const key of keys)
    for (const locale of ['en', 'hi'] as const)
      await db
        .insert(s.notificationTemplates)
        .values({ key, channel: 'whatsapp', locale, body: 'x {{1}}', enabled })
        .onConflictDoUpdate({
          target: [
            s.notificationTemplates.key,
            s.notificationTemplates.channel,
            s.notificationTemplates.locale,
          ],
          set: { enabled },
        });
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur });
  const [state] = await db.select().from(s.states).limit(1);
  const [other] = await db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'BLP', slug: 'bilaspur-swu', name: 'Bilaspur', status: 'live' })
    .returning();
  otherCityId = other!.id;
  admin = await staff('Asha Admin');
  cm = await staff('Chandra Community', { language: 'hi' });
  cmOther = await staff('Other City');
  optedOut = await staff('Opted Out', { optedOut: true });
  unverified = await staff('Unverified', { verified: false });
  ops = await staff('Ops Person');
  await grantRole(t(), { userId: admin.id, role: 'super_admin', grantedBy: null });
  for (const [who, city] of [
    [cm, f.raipur],
    [cmOther, otherCityId],
    [optedOut, f.raipur],
    [unverified, f.raipur],
  ] as const)
    await grantRole(t(), { userId: who.id, role: 'community_manager', cityId: city, grantedBy: null });
  await grantRole(t(), { userId: ops.id, role: 'ops_manager', grantedBy: null });
  author = await member();
  viewer = await member();
  await templates(EVENTS, true);
});

afterAll(async () => {
  await client.close();
});

describe('held post alerts', () => {
  it('reach the moderators of the city with a verified phone and the switch on, in their language', async () => {
    const { report } = await heldPost(author);
    const rows = await outboxFor('staff.ustaad_held_post', report.id);
    const to = rows.map((r) => r.recipientUserId).sort();
    expect(to).toEqual([admin.id, cm.id, ops.id].sort());
    expect(rows.find((r) => r.recipientUserId === cm.id)?.locale).toBe('hi');
    // Two tokens (Publish, Remove) per recipient, bound to the report at its version.
    const issued = await tokens(report.id);
    expect(issued).toHaveLength(6);
    expect(new Set(issued.map((x) => x.action))).toEqual(new Set(['publish_held_post', 'remove_held_post']));
    expect(issued.every((x) => x.entityVersion === report.version)).toBe(true);
    const payload = rows[0]!.payload as Record<string, unknown>;
    expect(typeof payload.actionNonce).toBe('string');
    expect(typeof payload.actionNonce2).toBe('string');
    expect(payload.actionNonce).not.toBe(payload.actionNonce2);
  });

  it('carry no phone number and at most 60 masked characters of the post', async () => {
    const { report } = await heldPost(author);
    for (const row of await outboxFor('staff.ustaad_held_post', report.id)) {
      const p = row.payload as Record<string, string>;
      const text = JSON.stringify(p);
      expect(text).not.toContain('9876543210');
      expect(text).not.toContain('98765 43210');
      expect(text).not.toContain('+9197400');
      expect(p.excerpt!.length).toBeLessThanOrEqual(60);
      expect(p.excerpt).toContain('[phone]');
      expect(p.name).toMatch(/^Mistri /);
      for (const key of ['name', 'city', 'why', 'excerpt', 'when']) expect(p[key]?.length).toBeGreaterThan(0);
    }
  });

  it('a retry queues nothing new and withdraws its unused tokens', async () => {
    const { report } = await heldPost(author);
    const before = (await tokens(report.id)).length;
    const again = await queueStaffUstaadWhatsApp(t(), { kind: 'held_post', entityId: report.id });
    expect(again).toBe(0);
    expect(await tokens(report.id)).toHaveLength(before);
    const rows = await outboxFor('staff.ustaad_held_post', report.id);
    expect(rows).toHaveLength(3);
    // Still waiting to go out, not dropped by the retry.
    expect(rows.map((r) => [r.status, r.lastError])).toEqual(rows.map(() => ['pending', null]));
  });

  it('is written in the transaction of the hold: a rolled-back hold sends nothing', async () => {
    let reportId = '';
    await expect(
      db.transaction(async (tx) => {
        const { report } = await heldPost(author, { tx: tx as unknown as Tx });
        reportId = report.id;
        throw new Error('roll back');
      }),
    ).rejects.toThrow('roll back');
    expect(reportId).not.toBe('');
    expect(await outboxFor('staff.ustaad_held_post', reportId)).toHaveLength(0);
    expect(await tokens(reportId)).toHaveLength(0);
  });

  it('a held post in another city goes to that city and the all-city staff only', async () => {
    const there = await member(otherCityId);
    const { report } = await heldPost(there, { cityId: otherCityId });
    const to = (await outboxFor('staff.ustaad_held_post', report.id)).map((r) => r.recipientUserId).sort();
    expect(to).toEqual([admin.id, cmOther.id, ops.id].sort());
  });

  it('the admin switch for held posts turns the WhatsApp off (the bell stays)', async () => {
    await db
      .insert(s.settings)
      .values({ key: 'notifications.staff_wa_ustaad_held_post', value: false, cityId: null });
    try {
      const { report } = await heldPost(author);
      expect(await outboxFor('staff.ustaad_held_post', report.id)).toHaveLength(0);
      const bells = await db
        .select()
        .from(s.notifications)
        .where(and(eq(s.notifications.kind, 'staff.ustaad_report'), eq(s.notifications.entityId, report.id)));
      expect(bells.length).toBeGreaterThan(0);
    } finally {
      await db.delete(s.settings).where(eq(s.settings.key, 'notifications.staff_wa_ustaad_held_post'));
    }
  });

  it('before Meta approves (no enabled template) nothing is queued and nothing fails', async () => {
    await templates(['staff.ustaad_held_post'], false);
    try {
      const { report } = await heldPost(author);
      expect(await outboxFor('staff.ustaad_held_post', report.id)).toHaveLength(0);
      expect(await tokens(report.id)).toHaveLength(0);
    } finally {
      await templates(['staff.ustaad_held_post'], true);
    }
  });

  it('a staff member who wrote the post is never asked to judge it', async () => {
    const staffAuthor = await member();
    await grantRole(t(), {
      userId: staffAuthor.userId,
      role: 'community_manager',
      cityId: f.raipur,
      grantedBy: null,
    });
    await db.update(s.users).set({ phoneVerifiedAt: new Date() }).where(eq(s.users.id, staffAuthor.userId));
    const { report } = await heldPost(staffAuthor);
    const to = (await outboxFor('staff.ustaad_held_post', report.id)).map((r) => r.recipientUserId);
    expect(to).not.toContain(staffAuthor.userId);
    expect(to).toContain(cm.id);
    // Leave the later tests' recipient lists as they were.
    await db.update(s.users).set({ phoneVerifiedAt: null }).where(eq(s.users.id, staffAuthor.userId));
  });
});

describe('Publish / Remove buttons', () => {
  it('Publish shows the post once; the other button and other staff then hear "already handled by"', async () => {
    const { postId, report } = await heldPost(author, { fields: READABLE });
    const first = await tap(cm, report.id, 'publish_held_post');
    expect(first.result).toBe('done');
    expect(first.reply?.key).toBe('published');
    const [p] = await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.id, postId));
    expect(p?.status).toBe('visible');
    const [r] = await db.select().from(s.ustaadReports).where(eq(s.ustaadReports.id, report.id));
    expect(r).toMatchObject({ status: 'dismissed', decidedBy: cm.id });
    const audit = await db
      .select()
      .from(s.auditLog)
      .where(and(eq(s.auditLog.entity, 'ustaad_post'), eq(s.auditLog.entityId, postId)));
    expect(audit.some((a) => a.actorUserId === cm.id && a.action === 'ustaad.keep')).toBe(true);

    const second = await tap(cm, report.id, 'remove_held_post');
    expect(second.result).toBe('already_handled');
    expect(second.reply).toMatchObject({ key: 'handled', vars: { name: 'Chandra Community' } });
    const other = await tap(admin, report.id, 'publish_held_post');
    expect(other.result).toBe('already_handled');
    const replay = await tap(cm, report.id, 'publish_held_post');
    expect(replay.result).toBe('already_used');
    expect((await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.id, postId)))[0]?.status).toBe(
      'visible',
    );
  });

  it('Remove takes the post down, tells the member and returns its media for the move', async () => {
    const { postId, report } = await heldPost(author, { photo: true });
    const out = await tap(admin, report.id, 'remove_held_post');
    expect(out.result).toBe('done');
    expect(out.reply?.key).toBe('removed');
    expect(out.media?.length).toBe(1);
    const [p] = await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.id, postId));
    expect(p?.status).toBe('removed');
    const told = await db
      .select()
      .from(s.notifications)
      .where(
        and(eq(s.notifications.userId, author.userId), eq(s.notifications.kind, 'ustaad.content_removed')),
      );
    expect(told.length).toBeGreaterThan(0);
  });

  it('Publish on a post with a photo asks to open the console first and changes nothing', async () => {
    const { postId, report } = await heldPost(author, { photo: true });
    const out = await tap(cm, report.id, 'publish_held_post');
    expect(out.result).toBe('needs_view');
    expect(out.reply).toMatchObject({ key: 'needs_view', reason: 'media' });
    expect((await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.id, postId)))[0]?.status).toBe(
      'held',
    );
  });

  it('a stale version is refused as changed', async () => {
    const { report } = await heldPost(author);
    await db.update(s.ustaadReports).set({ note: 'touched' }).where(eq(s.ustaadReports.id, report.id));
    const out = await tap(cm, report.id, 'remove_held_post');
    expect(out.result).toBe('changed');
  });

  it('a staff member outside the city is refused, even with a token of their own', async () => {
    const { postId, report } = await heldPost(author);
    await issueStaffAction(t(), {
      staffId: cmOther.id,
      action: 'remove_held_post',
      entityId: report.id,
      entityVersion: report.version,
      shopId: null,
    });
    const out = await tap(cmOther, report.id, 'remove_held_post');
    expect(out.result).toBe('out_of_scope');
    expect((await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.id, postId)))[0]?.status).toBe(
      'held',
    );
  });

  it('an expired token does nothing', async () => {
    const { postId, report } = await heldPost(author);
    await db
      .update(s.staffWhatsappActions)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(s.staffWhatsappActions.entityId, report.id));
    const out = await tap(cm, report.id, 'publish_held_post');
    expect(out.result).toBe('expired');
    expect((await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.id, postId)))[0]?.status).toBe(
      'held',
    );
  });

  it('every tap is in the append-only history and the analytics', async () => {
    const { report } = await heldPost(author, { fields: READABLE });
    expect((await tap(cm, report.id, 'publish_held_post')).result).toBe('done');
    const taps = await db
      .select()
      .from(s.staffWhatsappActionEvents)
      .where(eq(s.staffWhatsappActionEvents.kind, 'tap'));
    expect(taps.some((x) => (x.props as { action?: string }).action === 'publish_held_post')).toBe(true);
    const sent = rowsOfEvents(
      await db.execute(sql`select props from events where event = 'staff_wa_alert_sent'`),
    );
    expect(sent.some((p) => p.event === 'staff.ustaad_held_post' && p.action === 'publish_held_post')).toBe(
      true,
    );
  });
});

describe('verification and appeal alerts', () => {
  it('a verification request rings the verifiers (bell + WhatsApp with no button), never the ops manager', async () => {
    const who = await member();
    const v = await requestUstaadVerification(
      t(),
      { userId: who.userId },
      { proofs: ['owner'], requestedLevel: 'pakka' },
    );
    const rows = await outboxFor('staff.ustaad_verification', v.id);
    expect(rows.map((r) => r.recipientUserId).sort()).toEqual([admin.id, cm.id].sort());
    expect(await tokens(v.id)).toHaveLength(0);
    const hi = rows.find((r) => r.recipientUserId === cm.id)!.payload as Record<string, string>;
    expect(hi.level).toBe('पक्का');
    expect(hi.proofs).toBe('वर्कशॉप मालिक');
    expect(JSON.stringify(hi)).not.toContain('+9197400');
    const bells = await db
      .select()
      .from(s.notifications)
      .where(and(eq(s.notifications.kind, 'staff.ustaad_verification'), eq(s.notifications.entityId, v.id)));
    // The bell reaches everyone who decides verifications in the city (the WhatsApp switch and phone do not matter there).
    const belled = bells.map((b) => b.userId);
    expect(belled).toEqual(expect.arrayContaining([admin.id, cm.id, optedOut.id, unverified.id]));
    expect(belled).not.toContain(ops.id);
    expect(belled).not.toContain(cmOther.id);
  });

  it('a verification request before Meta approves still rings the bell and fails nothing', async () => {
    await templates(['staff.ustaad_verification'], false);
    try {
      const who = await member();
      const v = await requestUstaadVerification(
        t(),
        { userId: who.userId },
        { proofs: ['owner'], requestedLevel: 'naya' },
      );
      expect(await outboxFor('staff.ustaad_verification', v.id)).toHaveLength(0);
      const bells = await db
        .select()
        .from(s.notifications)
        .where(
          and(eq(s.notifications.kind, 'staff.ustaad_verification'), eq(s.notifications.entityId, v.id)),
        );
      expect(bells.length).toBeGreaterThan(0);
    } finally {
      await templates(['staff.ustaad_verification'], true);
    }
  });

  it('an appeal rings the moderators with the report code, never the note', async () => {
    const who = await member();
    const [p] = await db
      .insert(s.ustaadPosts)
      .values({ authorId: who.memberId, cityId: f.raipur, kind: 'photo', body: 'Clutch plate badla' })
      .returning();
    const r = await createUstaadReport(t(), viewer, {
      targetType: 'post',
      targetId: p!.id,
      reasonCode: 'abuse',
    });
    await actOnUstaadReport(t(), { userId: admin.id, scope: { all: true } }, r.code, {
      action: 'remove',
      reasonCode: 'abuse',
      version: 1,
    });
    const note = 'My secret note 98765 43210 about this';
    await fileUstaadAppeal(t(), { userId: who.userId }, { reportCode: r.code, note });
    const [report] = await db.select().from(s.ustaadReports).where(eq(s.ustaadReports.code, r.code));
    const rows = await outboxFor('staff.ustaad_appeal', report!.id);
    expect(rows.map((x) => x.recipientUserId).sort()).toEqual([admin.id, cm.id, ops.id].sort());
    for (const row of rows) {
      const text = JSON.stringify(row.payload);
      expect(text).toContain(r.code);
      expect(text).not.toContain('secret');
      expect(text).not.toContain('98765');
    }
    const bells = await db
      .select()
      .from(s.notifications)
      .where(and(eq(s.notifications.kind, 'staff.ustaad_appeal'), eq(s.notifications.entityId, report!.id)));
    expect(bells.length).toBeGreaterThan(0);
    // Filing twice is refused before any alert; the alert count stays one per person.
    await expect(
      fileUstaadAppeal(t(), { userId: who.userId }, { reportCode: r.code, note: 'again please' }),
    ).rejects.toMatchObject({ code: 'USTAAD_APPEAL_CLOSED' });
    expect(await outboxFor('staff.ustaad_appeal', report!.id)).toHaveLength(3);
  });

  it('verification and appeal alerts carry no token rows', async () => {
    const rows = await db
      .select()
      .from(s.staffWhatsappActions)
      .where(inArray(s.staffWhatsappActions.action, ['approve_application', 'route_order']));
    expect(rows).toHaveLength(0);
  });
});

const PHOTO = 'staff.ustaad_held_post_photo';
const postRow = async (id: string) =>
  (await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.id, id)))[0]!;
const reportRow = async (id: string) =>
  (await db.select().from(s.ustaadReports).where(eq(s.ustaadReports.id, id)))[0]!;
/** What the worker does after Meta took the photo message: every open Publish button of the alert counts on that photo. */
async function photoWasShown(reportId: string, mediaId: string) {
  for (const row of await tokens(reportId)) await recordShownPhoto(t(), { nonce: row.nonce, mediaId });
}
const openBells = async (kind: string, entityId: string) =>
  (
    await db
      .select()
      .from(s.notifications)
      .where(and(eq(s.notifications.kind, kind), eq(s.notifications.entityId, entityId)))
  ).filter((b) => b.resolvedAt === null);

const STATUS_KEY = 'notifications.whatsapp_template_status';
const forgetStatuses = () => db.delete(s.settings).where(eq(s.settings.key, STATUS_KEY));
const bothApproved = { en: 'approved', hi: 'approved' };

describe('held post with a photo (founder 2026-12-22)', () => {
  // The photo template is approved here; the live state (not submitted) is the "asleep" test below.
  beforeEach(async () => {
    const keys = ['staff.ustaad_held_post', 'staff.ustaad_verification', 'staff.ustaad_appeal', PHOTO];
    await saveWhatsAppTemplateStatuses(t(), Object.fromEntries(keys.map((k) => [k, bothApproved])));
  });
  afterEach(forgetStatuses);

  it.each(['not submitted', 'never synced'] as const)(
    'asleep (%s): one text alert per person that says there is a photo, no upload, Publish refused',
    async (how) => {
      if (how === 'never synced') await forgetStatuses();
      else await saveWhatsAppTemplateStatuses(t(), { 'staff.ustaad_held_post': bothApproved });
      const { postId, report } = await heldPost(author, { photo: true });
      expect(await outboxFor(PHOTO, report.id)).toHaveLength(0);
      const rows = await outboxFor('staff.ustaad_held_post', report.id);
      expect(rows.map((r) => r.recipientUserId).sort()).toEqual([admin.id, cm.id, ops.id].sort());
      for (const r of rows)
        expect((r.payload as Record<string, string>).excerpt).toMatch(/\(1 (photo|फ़ोटो)\)$/);
      expect(await db.select().from(s.staffWaPhotoUploads)).not.toContainEqual(
        expect.objectContaining({ reportId: report.id }),
      );
      expect(await tap(cm, report.id, 'publish_held_post')).toMatchObject({
        result: 'needs_view',
        reply: { reason: 'media' },
      });
      expect((await postRow(postId)).status).toBe('held');
    },
  );

  it('words only: the text alert, and nobody is told of a photo', async () => {
    const { report } = await heldPost(author);
    expect(await outboxFor(PHOTO, report.id)).toHaveLength(0);
    expect(await outboxFor('staff.ustaad_held_post', report.id)).toHaveLength(3);
  });

  it('one photo: the photo alert, and Publish works once that photo was really shown', async () => {
    const photo = await mediaOf(author);
    const { postId, report } = await heldPost(author, { files: [photo], fields: READABLE });
    const rows = await outboxFor(PHOTO, report.id);
    expect(rows).toHaveLength(3);
    expect(await outboxFor('staff.ustaad_held_post', report.id)).toHaveLength(0);
    expect((rows.find((r) => r.locale === 'en')!.payload as Record<string, string>).excerpt).toContain(
      '(1 photo)',
    );
    await photoWasShown(report.id, photo);
    expect((await tap(cm, report.id, 'publish_held_post')).result).toBe('done');
    expect((await postRow(postId)).status).toBe('visible');
  });

  it('one photo, but this person got the text fallback: Publish asks for the console', async () => {
    const photo = await mediaOf(author);
    const { postId, report } = await heldPost(author, { files: [photo] });
    const mine = (await tokens(report.id)).find((r) => r.staffId === admin.id)!;
    await recordShownPhoto(t(), { nonce: mine.nonce, mediaId: photo });
    expect(await tap(cm, report.id, 'publish_held_post')).toMatchObject({
      result: 'needs_view',
      reply: { reason: 'media' },
    });
    expect((await postRow(postId)).status).toBe('held');
  });

  it('several photos: the first photo and the count; Publish is refused, Remove works', async () => {
    const files = [await mediaOf(author), await mediaOf(author), await mediaOf(author)];
    const { postId, report } = await heldPost(author, { files });
    const rows = await outboxFor(PHOTO, report.id);
    for (const r of rows) {
      const { excerpt } = r.payload as Record<string, string>;
      expect(excerpt).toContain(r.locale === 'hi' ? '3 फ़ोटो' : '3 photos');
      expect(excerpt!.length).toBeLessThanOrEqual(60);
    }
    expect(await claimHeldPhotoUpload(t(), { reportId: report.id, version: report.version })).toMatchObject({
      state: 'upload',
      mediaId: files[0],
    });
    await photoWasShown(report.id, files[0]!);
    expect((await tap(cm, report.id, 'publish_held_post')).result).toBe('needs_view');
    expect((await tap(cm, report.id, 'remove_held_post')).result).toBe('done');
    expect((await postRow(postId)).status).toBe('removed');
  });

  it('a video, alone or with photos: the text alert says so; Publish is refused, Remove works', async () => {
    for (const withPhoto of [false, true]) {
      const files = [...(withPhoto ? [await mediaOf(author)] : []), await mediaOf(author, 'video')];
      const { report } = await heldPost(author, { files });
      expect(await outboxFor(PHOTO, report.id)).toHaveLength(0);
      const rows = await outboxFor('staff.ustaad_held_post', report.id);
      expect((rows.find((r) => r.locale === 'en')!.payload as Record<string, string>).excerpt).toContain(
        withPhoto ? '(video, 1 photo)' : '(video)',
      );
      expect((await tap(cm, report.id, 'publish_held_post')).result).toBe('needs_view');
      expect((await tap(cm, report.id, 'remove_held_post')).result).toBe('done');
    }
  });

  it.each(['swapped', 'added', 'gone'] as const)(
    'the photo was %s after the alert: Publish is refused',
    async (how) => {
      const photo = await mediaOf(author);
      const { postId, report } = await heldPost(author, { files: [photo] });
      await photoWasShown(report.id, photo);
      if (how !== 'added') await db.delete(s.ustaadPostMedia).where(eq(s.ustaadPostMedia.postId, postId));
      if (how !== 'gone')
        await db
          .insert(s.ustaadPostMedia)
          .values({ postId, mediaId: await mediaOf(author), position: how === 'added' ? 1 : 0 });
      expect((await tap(cm, report.id, 'publish_held_post')).result).toBe('needs_view');
      expect((await postRow(postId)).status).toBe('held');
    },
  );

  it('before Meta approves the photo template (per language) the text alert goes; the held-post switch rules both', async () => {
    const approved = { en: 'approved', hi: 'approved' };
    await saveWhatsAppTemplateStatuses(t(), {
      'staff.ustaad_held_post': approved,
      [PHOTO]: { en: 'approved', hi: 'pending' },
    });
    try {
      const { report } = await heldPost(author, { photo: true });
      expect((await outboxFor(PHOTO, report.id)).map((r) => r.recipientUserId).sort()).toEqual(
        [admin.id, ops.id].sort(),
      );
      expect((await outboxFor('staff.ustaad_held_post', report.id)).map((r) => r.recipientUserId)).toEqual([
        cm.id,
      ]);
      await templates(['staff.ustaad_held_post'], false);
      const off = await heldPost(author, { photo: true });
      expect(await outboxFor(PHOTO, off.report.id)).toHaveLength(0);
    } finally {
      await templates(['staff.ustaad_held_post'], true);
    }
  });

  it('never a photo that may be child-safety material or is held for the law: at queue time and again at send time', async () => {
    const flagged = await mediaOf(author);
    await flagUstaadMediaUnsafe(t(), { mediaId: flagged, scorePct: 90 });
    // The flagged file is the second photo: the whole post still goes as text.
    const a = await heldPost(author, { files: [await mediaOf(author), flagged] });
    expect(await outboxFor(PHOTO, a.report.id)).toHaveLength(0);
    expect(await outboxFor('staff.ustaad_held_post', a.report.id)).toHaveLength(3);

    const claim = (r: { id: string; version: number }) =>
      claimHeldPhotoUpload(t(), { reportId: r.id, version: r.version });

    // Flagged after the alert was queued.
    const late = await mediaOf(author);
    const b = await heldPost(author, { files: [late] });
    expect(await outboxFor(PHOTO, b.report.id)).toHaveLength(3);
    await flagUstaadMediaUnsafe(t(), { mediaId: late, scorePct: 90 });
    expect(await claim(b.report)).toEqual({ state: 'none' });

    // An open child-safety report on the author.
    const minor = await member();
    const c = await heldPost(minor, { photo: true });
    await createUstaadReport(t(), viewer, {
      targetType: 'member',
      targetId: minor.memberId,
      reasonCode: 'minor',
    });
    expect(await claim(c.report)).toEqual({ state: 'none' });

    // A legal hold on this file, and on another file of the same author.
    for (const own of [true, false]) {
      const who = await member();
      const file = await mediaOf(who);
      const d = await heldPost(who, { files: [file] });
      await db
        .update(s.ustaadMedia)
        .set({ legalHold: 'pocso' })
        .where(eq(s.ustaadMedia.id, own ? file : await mediaOf(who)));
      expect(await claim(d.report)).toEqual({ state: 'none' });
    }
  });

  it('one upload per alert: the second recipient reuses it, and a failed one is final', async () => {
    const one = await heldPost(author, { photo: true });
    const alert = { reportId: one.report.id, version: one.report.version };
    expect((await claimHeldPhotoUpload(t(), alert)).state).toBe('upload');
    expect((await claimHeldPhotoUpload(t(), alert)).state).toBe('busy');
    await finishHeldPhotoUpload(t(), { ...alert, providerMediaId: '1234567890' });
    expect(await claimHeldPhotoUpload(t(), alert)).toMatchObject({
      state: 'ready',
      providerMediaId: '1234567890',
    });
    const two = await heldPost(author, { photo: true });
    const next = { reportId: two.report.id, version: two.report.version };
    await claimHeldPhotoUpload(t(), next);
    await finishHeldPhotoUpload(t(), { ...next, providerMediaId: null });
    expect(await claimHeldPhotoUpload(t(), next)).toEqual({ state: 'none' });
  });
});

describe('the post changed after the alert (review 2026-12-22)', () => {
  const edit = async (who: M, postId: string, body: string) =>
    editUstaadContent(t(), who, postId, {
      kind: 'post',
      version: (await postRow(postId)).version,
      body,
      correction: 'none',
    });

  it('an edit moves the report on: old buttons and an old console page are refused, a fresh alert carries the new words', async () => {
    const who = await member();
    const { postId, report } = await heldPost(who);
    const old = (await tokens(report.id)).find(
      (x) => x.staffId === cm.id && x.action === 'publish_held_post',
    )!;
    // Clean new words: the old report stayed untouched here before.
    await edit(who, postId, 'Clutch plate badla, ab theek hai');
    const now = await reportRow(report.id);
    expect(now.version).toBeGreaterThan(report.version);
    const stale = await handleStaffTap(t(), {
      senderDigits: cm.phone.slice(1),
      nonce: old.nonce,
      action: 'publish_held_post',
      entityId: report.id,
      version: old.entityVersion,
      shopId: null,
      keyring,
    });
    expect(stale).toMatchObject({ result: 'changed', reply: { key: 'changed' } });
    await expect(
      actOnUstaadReport(t(), { userId: admin.id, scope: { all: true } }, report.code, {
        action: 'keep',
        reasonCode: 'abuse',
        version: report.version,
      }),
    ).rejects.toMatchObject({ code: 'STALE_REPORT' });
    expect((await postRow(postId)).status).toBe('held');

    const fresh = (await outboxFor('staff.ustaad_held_post', report.id)).filter((x) =>
      x.dedupeKey.includes(`:v${String(now.version)}:`),
    );
    expect(fresh).toHaveLength(3);
    expect((fresh[0]!.payload as Record<string, string>).excerpt).toContain('Clutch plate');
    // An unsent alert with the old words is dropped, the new one goes.
    expect(
      await heldPostAlertStillWanted(t(), { actionEntity: report.id, actionVersion: report.version }),
    ).toBe(false);
    expect(await heldPostAlertStillWanted(t(), fresh[0]!.payload as Record<string, unknown>)).toBe(true);
  });

  /** The worker sent every waiting alert of this report, `minutes` ago. */
  const sentAgo = (reportId: string, minutes: number) =>
    db.execute(sql`update notification_outbox set status = 'sent', sent_at = now() - make_interval(mins => ${minutes})
      where dedupe_key like ${`staff.ustaad_held_post:${reportId}:%`} and status = 'pending'`);
  const mineOf = async (who: Person, reportId: string) =>
    (await outboxFor('staff.ustaad_held_post', reportId)).filter((r) => r.recipientUserId === who.id);

  it('edits inside ten minutes leave one waiting alert with the last words, due ten minutes after the last one', async () => {
    const who = await member();
    const { postId, report } = await heldPost(who);
    await sentAgo(report.id, 4);
    for (const n of [1, 2, 3]) await edit(who, postId, `Clutch plate badla, baar ${String(n)}`);
    const rows = await mineOf(cm, report.id);
    const waiting = rows.filter((r) => r.status === 'pending');
    expect(waiting).toHaveLength(1);
    expect((waiting[0]!.payload as Record<string, string>).excerpt).toContain('baar 3');
    const minutes = (waiting[0]!.nextAttemptAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(5);
    expect(minutes).toBeLessThan(7);
    expect(await heldPostAlertStillWanted(t(), waiting[0]!.payload as Record<string, unknown>)).toBe(true);
    // Replaced ones are closed as out of date, never sent and never counted as failures.
    expect(rows.filter((r) => r.lastError === 'alert_out_of_date')).toHaveLength(2);
    const { version } = await reportRow(report.id);
    const live = (await tokens(report.id)).filter((x) => x.status === 'issued');
    expect(new Set(live.map((x) => x.entityVersion))).toEqual(new Set([version]));
    expect(live).toHaveLength(6);
  });

  it('at most three alerts per person for one post', async () => {
    const who = await member();
    const { postId, report } = await heldPost(who);
    for (const n of [1, 2, 3, 4]) {
      await sentAgo(report.id, 11);
      await edit(who, postId, `Clutch plate badla, baar ${String(n)}`);
    }
    const rows = await mineOf(cm, report.id);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.status === 'sent')).toBe(true);
    // Later edits still make the older buttons stale: the console has the current text.
    expect((await tokens(report.id)).every((x) => x.status === 'rejected')).toBe(true);
    expect((await postRow(postId)).status).toBe('held');
  });

  it('an edit while a worker holds the third alert: the last words still get theirs, ten minutes on', async () => {
    const who = await member();
    const { postId, report } = await heldPost(who);
    for (const n of [1, 2]) {
      await sentAgo(report.id, 11);
      await edit(who, postId, `Clutch plate badla, baar ${String(n)}`);
    }
    // The worker has claimed the third one and not sent it yet.
    await db.execute(sql`update notification_outbox set claimed_at = now(), claim_token = gen_random_uuid()
      where dedupe_key like ${`staff.ustaad_held_post:${report.id}:%`} and status = 'pending'`);
    await edit(who, postId, 'Clutch plate badla, aakhri baat');
    const rows = await mineOf(cm, report.id);
    expect(rows).toHaveLength(4);
    const [last] = rows.filter((r) => r.status === 'pending' && r.claimedAt === null);
    expect((last!.payload as Record<string, string>).excerpt).toContain('aakhri baat');
    expect(last!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 8 * 60_000);
    // The worker's own check drops the one it holds.
    const [holding] = rows.filter((r) => r.status === 'pending' && r.claimedAt !== null);
    expect(await heldPostAlertStillWanted(t(), holding!.payload as Record<string, unknown>)).toBe(false);
  });

  it('dropped alerts are not failures in the admin figures or the ops alert', async () => {
    const now = new Date();
    const since = new Date(now.getTime() - 3_600_000);
    const who = await member();
    const { postId } = await heldPost(who);
    const before = [(await whatsAppUsage(t(), { since })).failed, await opsOutboxFailedLastHour(t(), now)];
    await edit(who, postId, 'Clutch plate badla');
    expect([
      (await whatsAppUsage(t(), { since })).failed,
      await opsOutboxFailedLastHour(t(), new Date()),
    ]).toEqual(before);
  });

  it('words hidden behind "see original": quoted when they are what was caught, and Publish is refused', async () => {
    const { postId, report } = await heldPost(author, {
      fields: {
        body: 'Clutch plate badla, badhiya kaam',
        bodyOriginal: 'Paise bhejo ramesh@ybl pe, 98765 43210',
        correction: 'auto',
      },
    });
    const rows = await outboxFor('staff.ustaad_held_post', report.id);
    for (const r of rows)
      expect((r.payload as Record<string, string>).excerpt).toBe('Paise bhejo [upi] pe, [phone]');
    expect(await tap(cm, report.id, 'publish_held_post')).toMatchObject({
      result: 'needs_view',
      reply: { reason: 'content' },
    });
    expect((await postRow(postId)).status).toBe('held');
    // The shown words were caught, the original adds nothing: the shown words are quoted, Publish is still refused.
    const b = await heldPost(author, { fields: { bodyOriginal: 'kuch aur likha tha', correction: 'auto' } });
    const [row] = await outboxFor('staff.ustaad_held_post', b.report.id);
    expect((row!.payload as Record<string, string>).excerpt).not.toContain('kuch aur');
    expect((await tap(cm, b.report.id, 'publish_held_post')).result).toBe('needs_view');
    // The same words twice hide nothing.
    const c = await heldPost(author, {
      fields: { ...READABLE, bodyOriginal: READABLE.body, correction: 'auto' },
    });
    expect((await tap(cm, c.report.id, 'publish_held_post')).result).toBe('done');
  });

  it('every column of a post, and every table on it, is classified: new ones fail here until someone decides', () => {
    expect(Object.keys(HELD_POST_COLUMNS).sort()).toEqual(Object.keys(getTableColumns(s.ustaadPosts)).sort());
    const onPosts = Object.values(s)
      .filter((x) => is(x, PgTable))
      .map((x) => getTableConfig(x))
      .filter((c) => c.foreignKeys.some((k) => k.reference().foreignTable === s.ustaadPosts))
      .map((c) => c.name);
    expect(Object.keys(HELD_POST_TABLES).sort()).toEqual([...new Set(onPosts)].sort());
  });

  it('the author deletes a post held for its words: the report closes, the bells clear, both buttons answer "changed"', async () => {
    const who = await member();
    const { postId, report } = await heldPost(who, { fields: { body: 'silencer cut karwao' } });
    expect(report.reasonCode).toBe('illegal_modification');
    expect(await openBells('staff.ustaad_report', report.id)).not.toHaveLength(0);
    await deleteUstaadPost(t(), who, postId);
    expect(await reportRow(report.id)).toMatchObject({ status: 'dismissed', decidedBy: null });
    expect(await openBells('staff.ustaad_report', report.id)).toHaveLength(0);
    for (const action of ['publish_held_post', 'remove_held_post'] as const)
      expect(await tap(cm, report.id, action)).toMatchObject({
        result: 'changed',
        reply: { key: 'changed' },
      });
    expect((await postRow(postId)).status).toBe('hidden_author');
  });

  it.each([
    ['a scam', 'Paise bhejo ramesh@ybl pe', undefined],
    ['a scam behind another reason', 'silencer cut, paise bhejo ramesh@ybl pe', undefined],
    ['a scam edited away first', 'Paise bhejo ramesh@ybl pe', 'silencer cut karwao'],
  ])(
    'deleting %s is no way out: the report and the bell stay, taps answer, staff can warn',
    async (_n, body, later) => {
      const who = await member();
      const { postId, report } = await heldPost(who, { fields: { body } });
      if (later) await edit(who, postId, later);
      await deleteUstaadPost(t(), who, postId);
      const open = await reportRow(report.id);
      expect(open.status).toBe('open');
      if (later) expect(open.reasonCode).toBe('job_scam');
      expect(await openBells('staff.ustaad_report', report.id)).not.toHaveLength(0);
      for (const action of ['publish_held_post', 'remove_held_post'] as const)
        expect(await tap(cm, report.id, action)).toMatchObject({
          result: 'changed',
          reply: { key: 'changed' },
        });
      await actOnUstaadReport(t(), { userId: admin.id, scope: { all: true } }, report.code, {
        action: 'warn',
        reasonCode: 'job_scam',
        version: open.version,
      });
      expect((await reportRow(report.id)).status).toBe('actioned');
      expect((await postRow(postId)).status).toBe('hidden_author');
      expect(
        await db.select().from(s.ustaadStrikes).where(eq(s.ustaadStrikes.memberId, who.memberId)),
      ).toHaveLength(1);
    },
  );

  it('a post that left the queue another way: both buttons get an answer, never a false success or silence', async () => {
    for (const action of ['publish_held_post', 'remove_held_post'] as const) {
      const { postId, report } = await heldPost(author);
      await db.update(s.ustaadPosts).set({ status: 'hidden_author' }).where(eq(s.ustaadPosts.id, postId));
      expect(await tap(cm, report.id, action)).toMatchObject({
        result: 'changed',
        reply: { key: 'changed' },
      });
      expect((await reportRow(report.id)).status).toBe('open');
    }
  });

  it('another open report on the post: Publish asks for the console, Remove still works', async () => {
    const { postId, report } = await heldPost(author);
    await db.insert(s.ustaadReports).values({
      code: 'UR-RPR-2026-ABCDEF',
      targetType: 'post',
      targetId: postId,
      reporterId: viewer.memberId,
      cityId: f.raipur,
      source: 'member',
      reasonCode: 'abuse',
      dueAt: new Date(Date.now() + 86_400_000),
    });
    expect(await tap(cm, report.id, 'publish_held_post')).toMatchObject({
      result: 'needs_view',
      reply: { reason: 'reports' },
    });
    expect((await tap(cm, report.id, 'remove_held_post')).result).toBe('done');
  });

  it('something the alert does not show (link, poll, fix details): Publish asks for the console; long words do not', async () => {
    const more: PostFields[] = [
      { ...READABLE, linkUrl: 'https://example.com/x' },
      { ...READABLE, aiGenerated: true },
      { ...READABLE, contentType: 'sponsored' },
      { ...READABLE, bodyOriginal: 'kuch aur likha tha', correction: 'auto' },
      { template: 'fix_log', body: null, fixSymptom: READABLE.body, fixFix: 'Call karo' },
      { template: 'fix_log', body: null, fixSymptom: READABLE.body, fixCause: 'Bearing' },
    ];
    for (const fields of more) {
      const { report } = await heldPost(author, { fields });
      expect(await tap(cm, report.id, 'publish_held_post')).toMatchObject({
        result: 'needs_view',
        reply: { reason: 'content' },
      });
    }
    const poll = await heldPost(author, { fields: READABLE });
    await db
      .insert(s.ustaadPolls)
      .values({ postId: poll.postId, closesAt: new Date(Date.now() + 86_400_000) });
    expect((await tap(cm, poll.report.id, 'publish_held_post')).result).toBe('needs_view');
    const long = await heldPost(author, { fields: { body: `${READABLE.body} ${'lamba '.repeat(60)}` } });
    expect((await tap(cm, long.report.id, 'publish_held_post')).result).toBe('done');
  });

  it.each([
    [
      'caught words beyond the first 60 letters are quoted',
      `${'badhiya kaam '.repeat(10)}silencer cut karwao`,
      'done',
    ],
    ['caught words that are masked', 'Paise bhejo ramesh@ybl pe', 'needs_view'],
    [
      'two catches too far apart to show both',
      `silencer cut ${'badhiya kaam '.repeat(10)}paise bhejo ramesh@ybl pe`,
      'needs_view',
    ],
    [
      'the same catch again in the part cut off',
      `silencer cut ${'badhiya kaam '.repeat(10)}silencer cut karwao`,
      'needs_view',
    ],
  ])('Publish needs what was caught to be readable in the alert: %s', async (_n, body, result) => {
    const { postId, report } = await heldPost(author, { fields: { body } });
    const [row] = await outboxFor('staff.ustaad_held_post', report.id);
    const excerpt = (row!.payload as Record<string, string>).excerpt!;
    expect(excerpt.length).toBeLessThanOrEqual(60);
    if (result === 'done') expect(excerpt).toMatch(/^….*silencer cut/);
    expect((await tap(cm, report.id, 'publish_held_post')).result).toBe(result);
    expect((await postRow(postId)).status).toBe(result === 'done' ? 'visible' : 'held');
  });

  it('a hold whose cause nobody recorded: Publish asks for the console, and deleting the post keeps the report open', async () => {
    const who = await member();
    const { postId, report } = await heldPost(who, { fields: { body: 'Badhiya kaam bhai' } });
    expect(report.note ?? '').toBe('');
    expect((await tap(cm, report.id, 'publish_held_post')).result).toBe('needs_view');
    await deleteUstaadPost(t(), who, postId);
    expect((await reportRow(report.id)).status).toBe('open');
    // A note that is not made of known signals is as good as none.
    const other = await heldPost(who, { fields: READABLE });
    await db
      .update(s.ustaadReports)
      .set({ note: 'something_else' })
      .where(eq(s.ustaadReports.id, other.report.id));
    await deleteUstaadPost(t(), who, other.postId);
    expect((await reportRow(other.report.id)).status).toBe('open');
  });

  it('a hold without a recorded cause gets the reason of the words an edit adds', async () => {
    const who = await member();
    const { postId, report } = await heldPost(who, { fields: { body: 'Badhiya kaam bhai' } });
    await edit(who, postId, 'Paise bhejo ramesh@ybl pe');
    expect(await reportRow(report.id)).toMatchObject({ reasonCode: 'job_scam', note: 'upi_id' });
  });

  it('a money ask only in the title of the linked video: recorded, refused, and still open after a delete', async () => {
    const who = await member();
    const made = await createUstaadPost(
      t(),
      who,
      {
        kind: 'link',
        body: 'Ye dekho bhai',
        correction: 'none',
        tags: [],
        media: [],
        idemKey: randomUUID(),
        linkUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      } as never,
      { video: { title: 'Paise bhejo ramesh@ybl pe', author: 'Kaam wala' } },
    );
    expect(made.status).toBe('held');
    const [report] = await db.select().from(s.ustaadReports).where(eq(s.ustaadReports.targetId, made.id));
    expect(report!.note).toContain('upi_id');
    expect((await tap(cm, report!.id, 'publish_held_post')).result).toBe('needs_view');
    await deleteUstaadPost(t(), who, made.id);
    expect((await reportRow(report!.id)).status).toBe('open');
  });

  it('a money ask only in a poll option: the report records it, Publish is refused, deleting keeps the report open', async () => {
    const who = await member();
    const made = await createUstaadPost(t(), who, {
      kind: 'poll',
      body: 'Kaunsa tarika sahi hai?',
      correction: 'none',
      tags: [],
      media: [],
      idemKey: randomUUID(),
      poll: { options: ['Paise bhejo ramesh@ybl pe', 'Baad me'], closesInHours: 24 },
    } as never);
    expect(made.status).toBe('held');
    const [report] = await db.select().from(s.ustaadReports).where(eq(s.ustaadReports.targetId, made.id));
    expect(report!.note).toContain('upi_id');
    expect((await tap(cm, report!.id, 'publish_held_post')).result).toBe('needs_view');
    await deleteUstaadPost(t(), who, made.id);
    expect((await reportRow(report!.id)).status).toBe('open');
  });

  it('vehicle type, vehicle model and curated tags do not stop Publish: nobody can write words in them', async () => {
    const [make] = await db
      .insert(s.vehicleMakes)
      .values({ name: 'Swu Motors', slug: 'swu-motors' })
      .returning();
    const [model] = await db
      .insert(s.vehicleModels)
      .values({
        makeId: make!.id,
        name: 'Swu 150',
        slug: 'swu-150',
        vehicleType: '2W',
        body: 'motorcycle',
        yearFrom: 2020,
      })
      .returning();
    const { postId, report } = await heldPost(author, {
      fields: { ...READABLE, segmentCode: 'car_suv', vehicleModelId: model!.id },
    });
    const [seeded] = await db
      .insert(s.ustaadTags)
      .values({ slug: 'swu_clutch', nameEn: 'Clutch', nameHi: 'क्लच', group: 'part' })
      .returning();
    const made = await createUstaadTag(t(), admin.id, {
      slug: 'swu_brake',
      nameEn: 'Brake',
      nameHi: 'ब्रेक',
      group: 'part',
      aliases: [],
      active: true,
    });
    await db.insert(s.ustaadPostTags).values([seeded!, made].map((g) => ({ postId, tagId: g.id })));
    expect((await tap(cm, report.id, 'publish_held_post')).result).toBe('done');
    expect((await postRow(postId)).status).toBe('visible');
  });

  it("a member's own tag never gets through: not on a post, and not past Publish if one were there", async () => {
    const who = await member();
    const slug = 'paise_bhejo_ramesh';
    await suggestUstaadTag(t(), who, slug);
    await expect(
      createUstaadPost(t(), who, {
        kind: 'text',
        body: 'Clutch plate badla',
        correction: 'none',
        tags: [slug],
        media: [],
        idemKey: randomUUID(),
      } as never),
    ).rejects.toMatchObject({ code: 'USTAAD_TAG_UNKNOWN' });
    // Rows the app cannot make today: a tag in a member's name, and one staff switched off.
    for (const extra of [{ updatedBy: who.userId }, { active: false }]) {
      const { postId, report } = await heldPost(author, { fields: READABLE });
      const [tag] = await db
        .insert(s.ustaadTags)
        .values({
          slug: `swu_${'updatedBy' in extra ? 'own' : 'off'}`,
          nameEn: 'Paise bhejo',
          nameHi: 'पैसे भेजो',
          group: 'part',
          ...extra,
        })
        .returning();
      await db.insert(s.ustaadPostTags).values({ postId, tagId: tag!.id });
      expect(await tap(cm, report.id, 'publish_held_post')).toMatchObject({
        result: 'needs_view',
        reply: { reason: 'content' },
      });
    }
  });

  it('a pin or a feature: the hold takes it off, Publish does not bring it back, and one that stayed asks for the console', async () => {
    const who = await member();
    const soon = new Date(Date.now() + 86_400_000);
    const { postId } = await heldPost(who, {
      fields: { ...READABLE, status: 'visible', heldReasonCode: null },
    });
    await db.update(s.ustaadReports).set({ status: 'dismissed' }).where(eq(s.ustaadReports.targetId, postId));
    await db
      .update(s.ustaadPosts)
      .set({ pinnedAt: new Date(), pinnedBy: admin.id, featuredUntil: soon, featuredBy: admin.id })
      .where(eq(s.ustaadPosts.id, postId));
    await edit(who, postId, 'Bullet ka silencer cut karwao, naya kaam');
    expect(await postRow(postId)).toMatchObject({ status: 'held', pinnedAt: null, featuredUntil: null });
    const [report] = await db
      .select()
      .from(s.ustaadReports)
      .where(and(eq(s.ustaadReports.targetId, postId), eq(s.ustaadReports.status, 'open')));
    expect((await tap(cm, report!.id, 'publish_held_post')).result).toBe('done');
    expect(await postRow(postId)).toMatchObject({ status: 'visible', pinnedAt: null, featuredUntil: null });

    // The database refuses a pinned post on hold; without that rule (undone after each) Publish still stops.
    for (const label of [{ pinnedAt: new Date() }, { featuredUntil: soon }]) {
      const b = await heldPost(author, { fields: READABLE });
      const setIt = (tx: Tx) => tx.update(s.ustaadPosts).set(label).where(eq(s.ustaadPosts.id, b.postId));
      await expect(setIt(t())).rejects.toThrow();
      await expect(
        db.transaction(async (raw) => {
          const tx = raw as unknown as Tx;
          await tx.execute(sql`alter table ustaad_posts drop constraint ustaad_posts_pin_shape`);
          await setIt(tx);
          const out = await tap(cm, b.report.id, 'publish_held_post', tx);
          throw new Error(`${out.result}:${out.reply?.reason ?? ''}`);
        }),
      ).rejects.toThrow('needs_view:content');
    }
  });

  it('the right to decide is read at the tap: a removed role and the author themselves are refused', async () => {
    const gone = await staff('Was Community');
    await grantRole(t(), { userId: gone.id, role: 'community_manager', cityId: f.raipur, grantedBy: null });
    const a = await heldPost(author);
    await db.delete(s.userRoles).where(eq(s.userRoles.userId, gone.id));
    expect((await tap(gone, a.report.id, 'publish_held_post')).result).toBe('no_permission');

    const own = await member();
    const b = await heldPost(own);
    await grantRole(t(), {
      userId: own.userId,
      role: 'community_manager',
      cityId: f.raipur,
      grantedBy: null,
    });
    const [u] = await db
      .update(s.users)
      .set({ phoneVerifiedAt: new Date() })
      .where(eq(s.users.id, own.userId))
      .returning();
    for (const action of ['publish_held_post', 'remove_held_post'] as const) {
      await issueStaffAction(t(), {
        staffId: own.userId,
        action,
        entityId: b.report.id,
        entityVersion: b.report.version,
        shopId: null,
      });
      const out = await tap({ id: own.userId, phone: u!.phone! }, b.report.id, action);
      // The author was never sent this alert, so Publish already stops there; Remove reaches the self-moderation rule.
      expect(out.result).toBe(action === 'publish_held_post' ? 'needs_view' : 'no_permission');
    }
    expect((await postRow(b.postId)).status).toBe('held');
    await db.delete(s.userRoles).where(eq(s.userRoles.userId, own.userId));
  });

  it('a number in the display name never leaves', async () => {
    const who = await member();
    await db
      .update(s.ustaadMembers)
      .set({ displayName: 'Raju 98765.43210' })
      .where(eq(s.ustaadMembers.id, who.memberId));
    const { report } = await heldPost(who);
    const [row] = await outboxFor('staff.ustaad_held_post', report.id);
    expect((row!.payload as Record<string, string>).name).toBe('Raju [phone]');
  });
});

describe('a handled item clears the bell for everyone (founder 2026-12-22)', () => {
  const VERIFY = 'staff.ustaad_verification';
  const ask = async (who: M) =>
    requestUstaadVerification(t(), { userId: who.userId }, { proofs: ['owner'], requestedLevel: 'naya' });

  it('verification approved, rejected or withdrawn', async () => {
    const by = { userId: admin.id, cityIds: null };
    for (const end of ['approve', 'reject', 'withdraw'] as const) {
      const who = await member();
      const v = await ask(who);
      expect((await openBells(VERIFY, v.id)).length).toBeGreaterThan(1);
      const at = { id: v.id, expectedVersion: v.version };
      if (end === 'approve') await approveUstaadVerification(t(), by, { ...at, grantedLevel: 'naya' });
      else if (end === 'reject')
        await rejectUstaadVerification(t(), by, { ...at, reasonCode: 'proofs_mismatch', note: null });
      else await withdrawUstaadVerification(t(), { userId: who.userId }, at);
      expect(await openBells(VERIFY, v.id), end).toHaveLength(0);
    }
  });

  it('an appeal decided, both ways; and a member who is staff gets no bell for their own item', async () => {
    const own = await member();
    await grantRole(t(), {
      userId: own.userId,
      role: 'community_manager',
      cityId: f.raipur,
      grantedBy: null,
    });
    const v = await ask(own);
    const belled = (await openBells(VERIFY, v.id)).map((b) => b.userId);
    expect(belled).toContain(cm.id);
    expect(belled).not.toContain(own.userId);
    for (const outcome of ['upheld', 'overturned'] as const) {
      const { report } = await heldPost(own);
      await actOnUstaadReport(t(), { userId: admin.id, scope: { all: true } }, report.code, {
        action: 'remove',
        reasonCode: 'abuse',
        version: report.version,
      });
      await fileUstaadAppeal(t(), { userId: own.userId }, { reportCode: report.code, note: 'Please look' });
      const open = (await openBells('staff.ustaad_appeal', report.id)).map((b) => b.userId);
      expect(open).toContain(cm.id);
      expect(open).not.toContain(own.userId);
      const { version } = await reportRow(report.id);
      await decideUstaadAppeal(t(), { userId: ops.id, scope: { all: true } }, report.code, {
        outcome,
        version,
      });
      expect(await openBells('staff.ustaad_appeal', report.id), outcome).toHaveLength(0);
    }
    await db.delete(s.userRoles).where(eq(s.userRoles.userId, own.userId));
  });
});

function rowsOfEvents(result: unknown): Record<string, unknown>[] {
  const rows = Array.isArray(result) ? result : (result as { rows: unknown[] }).rows;
  return (rows as { props: Record<string, unknown> }[]).map((r) => r.props);
}
