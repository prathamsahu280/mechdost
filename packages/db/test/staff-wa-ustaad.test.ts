/**
 * Mechanic Network staff alerts on WhatsApp (founder 2026-12-22: verification requests, appeals, held posts). The alert is
 * queued in the transaction of the change (a rolled-back hold sends nothing), once per item, version and person; it reaches
 * only staff with the permission for the member's city, a verified phone and their switch on; it carries no phone number,
 * no appeal note and at most 60 masked characters of a held post. A held post's Publish / Remove buttons act once through
 * the console's own decision; a second tap answers "already handled by"; a foreign city, a stale version, an expired token
 * and a post with photos are refused.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { loadKeyring } from '../src/crypto';
import {
  actOnUstaadReport,
  createUstaadReport,
  ensureUser,
  fileUstaadAppeal,
  grantRole,
  handleStaffTap,
  issueStaffAction,
  joinUstaad,
  openUstaadAutoHoldReport,
  queueStaffUstaadWhatsApp,
  requestUstaadVerification,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';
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

/** A held post with its auto report (the path posts.ts takes), optionally with a photo; returns the report. */
async function heldPost(author: M, opts: { cityId?: string; photo?: boolean; tx?: Tx } = {}) {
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
    })
    .returning();
  if (opts.photo) {
    const [media] = await tx
      .insert(s.ustaadMedia)
      .values({
        ownerMemberId: author.memberId,
        host: 'supabase',
        bucket: 'media',
        kind: 'image',
        status: 'verified',
        declaredBytes: 40_000,
        declaredMime: 'image/webp',
        sha256: 'c'.repeat(64),
        objectKey: `m/${author.memberId}/${randomUUID()}.webp`,
        uploadExpiresAt: new Date(Date.now() + 3_600_000),
      })
      .returning();
    await tx.insert(s.ustaadPostMedia).values({ postId: p!.id, mediaId: media!.id, position: 0 });
  }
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
const tokens = (entityId: string) =>
  db.select().from(s.staffWhatsappActions).where(eq(s.staffWhatsappActions.entityId, entityId));

async function tap(who: Person, entityId: string, action: 'publish_held_post' | 'remove_held_post') {
  const row = (await tokens(entityId)).find((r) => r.staffId === who.id && r.action === action);
  if (!row) throw new Error('no token');
  return handleStaffTap(t(), {
    senderDigits: who.phone.slice(1),
    nonce: row.nonce,
    action,
    entityId: row.entityId,
    version: row.entityVersion,
    shopId: null,
    keyring,
  });
}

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
    expect(await outboxFor('staff.ustaad_held_post', report.id)).toHaveLength(3);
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
    const { postId, report } = await heldPost(author);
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

function rowsOfEvents(result: unknown): Record<string, unknown>[] {
  const rows = Array.isArray(result) ? result : (result as { rows: unknown[] }).rows;
  return (rows as { props: Record<string, unknown> }[]).map((r) => r.props);
}
