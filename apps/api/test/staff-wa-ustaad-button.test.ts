/**
 * Mechanic Network held-post buttons end to end (founder 2026-12-22): the send carries two signed quick replies (Publish,
 * Remove), and a tap on either goes through the signed-token check and the database claim to the console's own decision,
 * once. A second tap answers "already handled by", a foreign city and an expired token are refused, and the reply is a short
 * sentence in the staff member's language.
 */
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadKeyring } from '@mechdost/db/crypto';
import * as s from '@mechdost/db/schema';
import { and, createTestDb, eq, type TestDb } from '@mechdost/db/testing';
import {
  ensureUser,
  grantRole,
  issueStaffAction,
  openUstaadAutoHoldReport,
  syncRbacCatalogue,
  type OutboxRow,
  type Tx,
} from '@mechdost/db/repo';
import { handleStaffButton } from '../src/notify/staff-wa-button';
import { signStaffWaToken } from '../src/notify/staff-wa-token';
import { createWhatsAppAdapter } from '../src/notify/whatsapp';

const SECRET = 'u'.repeat(40);
const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: randomBytes(32).toString('base64'),
});

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const sent: { to: string; body: string }[] = [];
const send = (to: string, body: string) => {
  sent.push({ to, body });
  return Promise.resolve({ providerId: 'x' });
};
const deps = { db: (): Tx => t(), secret: SECRET, keyring, send };

let raipur = '';
let otherCity = '';
let n = 0;
interface Person {
  id: string;
  phone: string;
}
let cm: Person;
let cmOther: Person;
let admin: Person;
let memberId = '';

async function staff(name: string, language: 'en' | 'hi'): Promise<Person> {
  n += 1;
  const phone = `+9197500${String(10_000 + n)}`;
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `fb-swub-${String(n)}`, name, phone, phoneVerifiedAt: new Date(), language })
    .returning();
  return { id: u!.id, phone };
}

async function heldPost(): Promise<{ postId: string; reportId: string; version: number }> {
  const [p] = await db
    .insert(s.ustaadPosts)
    .values({
      authorId: memberId,
      cityId: raipur,
      kind: 'photo',
      body: 'Pehle 200 rupay 9876543210@ybl pe bhejo',
      status: 'held',
      heldReasonCode: 'auto_screen',
    })
    .returning();
  const code = await openUstaadAutoHoldReport(t(), {
    targetType: 'post',
    targetId: p!.id,
    authorId: memberId,
    kind: 'post',
  });
  const [r] = await db.select().from(s.ustaadReports).where(eq(s.ustaadReports.code, code!));
  return { postId: p!.id, reportId: r!.id, version: r!.version };
}

/** The signed payload for the token row of this person and action (what Meta echoes back on the tap). */
async function payloadOf(
  who: Person,
  entityId: string,
  action: 'publish_held_post' | 'remove_held_post',
  exp?: number,
) {
  const [row] = await db
    .select()
    .from(s.staffWhatsappActions)
    .where(
      and(
        eq(s.staffWhatsappActions.entityId, entityId),
        eq(s.staffWhatsappActions.staffId, who.id),
        eq(s.staffWhatsappActions.action, action),
      ),
    );
  if (!row) throw new Error('no token');
  return signStaffWaToken(SECRET, {
    action,
    entityId,
    version: row.entityVersion,
    shopId: null,
    nonce: row.nonce,
    exp: exp ?? Math.floor(row.expiresAt.getTime() / 1000),
  });
}

const tapBy = async (who: Person, payload: string) =>
  handleStaffButton({ ...deps, db: t() }, { from: who.phone.slice(1), payload });

const postStatus = async (id: string) =>
  (await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.id, id)))[0]?.status;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [c1] = await db
    .insert(s.cities)
    .values({
      stateId: state!.id,
      code: 'RPR',
      slug: 'raipur-swub',
      name: 'Raipur',
      nameHi: 'रायपुर',
      status: 'live',
    })
    .returning();
  const [c2] = await db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'BLP', slug: 'bilaspur-swub', name: 'Bilaspur', status: 'live' })
    .returning();
  raipur = c1!.id;
  otherCity = c2!.id;
  cm = await staff('Chandra Community', 'hi');
  cmOther = await staff('Other City', 'en');
  admin = await staff('Asha Admin', 'en');
  await grantRole(t(), { userId: cm.id, role: 'community_manager', cityId: raipur, grantedBy: null });
  await grantRole(t(), { userId: cmOther.id, role: 'community_manager', cityId: otherCity, grantedBy: null });
  await grantRole(t(), { userId: admin.id, role: 'super_admin', grantedBy: null });
  const user = await ensureUser(db, {
    firebaseUid: 'swub-member',
    phone: '+919740099001',
    email: 'swub-member@example.com',
    emailVerified: true,
  });
  const [m] = await db
    .insert(s.ustaadMembers)
    .values({
      userId: user.id,
      cityId: raipur,
      handle: 'mistri_swub',
      displayName: 'Mistri Swub',
      track: 'ustaad',
      level: 'naya',
      areaLabel: 'Pandri',
      pincode: '492001',
      workPlace: 'shop',
    })
    .returning();
  memberId = m!.id;
  for (const locale of ['en', 'hi'] as const)
    await db
      .insert(s.notificationTemplates)
      .values({ key: 'staff.ustaad_held_post', channel: 'whatsapp', locale, body: 'x {{1}}', enabled: true });
});

afterAll(async () => {
  await client.close();
});

describe('held post alert send', () => {
  it('sends Publish and Remove as two signed quick replies and no URL parameter (static link)', async () => {
    const { reportId } = await heldPost();
    const [out] = await db
      .select()
      .from(s.notificationOutbox)
      .where(
        and(
          eq(s.notificationOutbox.templateKey, 'staff.ustaad_held_post'),
          eq(s.notificationOutbox.recipientUserId, cm.id),
        ),
      );
    expect(out?.dedupeKey).toContain(reportId);
    const calls: string[] = [];
    const fetchImpl = ((_url: string, init: RequestInit) => {
      calls.push(init.body as string);
      return Promise.resolve(
        new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 }),
      );
    }) as unknown as typeof fetch;
    const adapter = createWhatsAppAdapter(
      {
        phoneNumberId: '123456789012345',
        accessToken: 'EAAG-test',
        apiVersion: 'v23.0',
        actionSecret: SECRET,
      },
      { fetchImpl },
    );
    await adapter.send({
      id: out!.id,
      channel: 'whatsapp',
      recipientUserId: cm.id,
      recipient: cm.phone,
      templateKey: 'staff.ustaad_held_post',
      locale: 'hi',
      payload: out!.payload as OutboxRow['payload'],
      attempts: 1,
      claimToken: out!.id,
    });
    const body = JSON.parse(calls[0]!) as {
      template: {
        name: string;
        components: { type: string; sub_type?: string; index?: string; parameters: { payload?: string }[] }[];
      };
    };
    expect(body.template.name).toBe('staff_ustaad_held_post');
    const [main, publish, remove, ...rest] = body.template.components;
    expect(main?.parameters).toHaveLength(5);
    expect(publish).toMatchObject({ sub_type: 'quick_reply', index: '0' });
    expect(remove).toMatchObject({ sub_type: 'quick_reply', index: '1' });
    expect(publish?.parameters[0]?.payload).toMatch(/^v1\.hp\./);
    expect(remove?.parameters[0]?.payload).toMatch(/^v1\.hr\./);
    expect(rest).toHaveLength(0);
  });
});

describe('held post buttons', () => {
  it('Publish acts once; the Remove of the same alert then answers who handled it', async () => {
    const { postId, reportId } = await heldPost();
    sent.length = 0;
    expect(await tapBy(cm, await payloadOf(cm, reportId, 'publish_held_post'))).toBe('done');
    expect(await postStatus(postId)).toBe('visible');
    expect(sent.at(-1)?.body).toBe('आपने पब्लिश कर दिया। पोस्ट अब दिख रही है।');
    expect(await tapBy(cm, await payloadOf(cm, reportId, 'remove_held_post'))).toBe('already_handled');
    expect(sent.at(-1)?.body).toContain('Chandra Community');
    expect(await postStatus(postId)).toBe('visible');
    // The same Publish token again replays its outcome and does nothing.
    expect(await tapBy(cm, await payloadOf(cm, reportId, 'publish_held_post'))).toBe('already_used');
  });

  it('Remove takes the post down (English reply)', async () => {
    const { postId, reportId } = await heldPost();
    sent.length = 0;
    expect(await tapBy(admin, await payloadOf(admin, reportId, 'remove_held_post'))).toBe('done');
    expect(await postStatus(postId)).toBe('removed');
    expect(sent.at(-1)?.body).toBe('Removed by you. The member has been told.');
  });

  it('a staff member of another city is refused and the post stays held', async () => {
    const { postId, reportId, version } = await heldPost();
    await issueStaffAction(t(), {
      staffId: cmOther.id,
      action: 'publish_held_post',
      entityId: reportId,
      entityVersion: version,
      shopId: null,
    });
    expect(await tapBy(cmOther, await payloadOf(cmOther, reportId, 'publish_held_post'))).toBe(
      'out_of_scope',
    );
    expect(await postStatus(postId)).toBe('held');
  });

  it('an expired button is refused before the database is touched', async () => {
    const { postId, reportId } = await heldPost();
    const stale = await payloadOf(cm, reportId, 'remove_held_post', Math.floor(Date.now() / 1000) - 5);
    expect(await tapBy(cm, stale)).toBe('expired');
    expect(await postStatus(postId)).toBe('held');
  });

  it('a changed report (another decision path touched it) is refused as changed', async () => {
    const { postId, reportId } = await heldPost();
    const payload = await payloadOf(cm, reportId, 'remove_held_post');
    await db.update(s.ustaadReports).set({ note: 'touched' }).where(eq(s.ustaadReports.id, reportId));
    expect(await tapBy(cm, payload)).toBe('changed');
    expect(await postStatus(postId)).toBe('held');
  });
});
