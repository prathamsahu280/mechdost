/**
 * Mechanic Network held-post buttons end to end (founder 2026-12-22): the send carries two signed quick replies (Publish,
 * Remove), and a tap on either goes through the signed-token check and the database claim to the console's own decision,
 * once. A second tap answers "already handled by", a foreign city and an expired token are refused, and the reply is a short
 * sentence in the staff member's language.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadKeyring } from '@mechdost/db/crypto';
import * as s from '@mechdost/db/schema';
import { and, createTestDb, eq, type TestDb } from '@mechdost/db/testing';
import {
  ensureUser,
  grantRole,
  issueStaffAction,
  openUstaadAutoHoldReport,
  saveWhatsAppTemplateStatuses,
  syncRbacCatalogue,
  type OutboxRow,
  type Tx,
} from '@mechdost/db/repo';
import { handleStaffButton } from '../src/notify/staff-wa-button';
import { setLogSink } from '../src/logger';
import { createHeldPhotoSource, toMetaJpeg } from '../src/notify/held-photo';
import { dispatchOnce } from '../src/notify/dispatcher';
import type { MediaHost } from '../src/ustaad/media/host';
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

/** Held for words the alert can show in full; a masked UPI id or number always sends Publish to the console. */
const READABLE = 'Bullet ka silencer cut karwao';

async function heldPost(
  opts: { photo?: boolean; body?: string } = {},
): Promise<{ postId: string; reportId: string; version: number; mediaId: string }> {
  const [p] = await db
    .insert(s.ustaadPosts)
    .values({
      authorId: memberId,
      cityId: raipur,
      kind: 'photo',
      body: opts.body ?? 'Pehle 200 rupay 9876543210@ybl pe bhejo',
      status: 'held',
      heldReasonCode: 'auto_screen',
    })
    .returning();
  let mediaId = '';
  if (opts.photo) {
    const [m] = await db
      .insert(s.ustaadMedia)
      .values({
        ownerMemberId: memberId,
        host: 'supabase',
        bucket: 'media',
        kind: 'image',
        status: 'verified',
        declaredBytes: 40_000,
        declaredMime: 'image/webp',
        sha256: 'c'.repeat(64),
        objectKey: `m/${memberId}/${randomUUID()}.webp`,
        uploadExpiresAt: new Date(Date.now() + 3_600_000),
      })
      .returning();
    mediaId = m!.id;
    await db.insert(s.ustaadPostMedia).values({ postId: p!.id, mediaId, position: 0 });
  }
  const code = await openUstaadAutoHoldReport(t(), {
    targetType: 'post',
    targetId: p!.id,
    authorId: memberId,
    kind: 'post',
  });
  const [r] = await db.select().from(s.ustaadReports).where(eq(s.ustaadReports.code, code!));
  return { postId: p!.id, reportId: r!.id, version: r!.version, mediaId };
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
    const { postId, reportId } = await heldPost({ body: READABLE });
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

/** A phone photo as WebP with a camera name and a GPS position in its EXIF. */
const phonePhoto = (width = 2000, height = 1000) =>
  sharp({ create: { width, height, channels: 4, background: { r: 200, g: 40, b: 40, alpha: 0.5 } } })
    .withExif({ IFD0: { Model: 'SecretCam' }, IFD3: { GPSLatitude: '21/1 15/1 0/1', GPSLatitudeRef: 'N' } })
    .webp()
    .toBuffer();

describe('held post alert with its photo (founder 2026-12-22)', () => {
  const PROVIDER_ID = '998877665544332211';
  const cfg = {
    phoneNumberId: '123456789012345',
    accessToken: 'EAAG-test',
    apiVersion: 'v23.0',
    actionSecret: SECRET,
  };
  const logs: string[] = [];
  // Meta's approval of the photo template on record; without it the photo version sleeps (next test).
  const approve = (...keys: string[]) =>
    saveWhatsAppTemplateStatuses(
      t(),
      Object.fromEntries(keys.map((k) => [k, { en: 'approved', hi: 'approved' }])),
    );
  beforeEach(() => approve('staff.ustaad_held_post', 'staff.ustaad_held_post_photo'));
  afterEach(async () => {
    setLogSink(() => undefined);
    logs.length = 0;
    await db.delete(s.settings).where(eq(s.settings.key, 'notifications.whatsapp_template_status'));
  });

  it('photo template not submitted: one text alert each that names the photo, the file is never read or uploaded', async () => {
    await approve('staff.ustaad_held_post');
    const post = await heldPost({ photo: true });
    const r = await run(post);
    expect(r.sent).toBe(2);
    expect(r.messages).toEqual([1, 2].map(() => ({ name: 'staff_ustaad_held_post', header: null })));
    expect(r.reads).toHaveLength(0);
    expect(r.uploads).toHaveLength(0);
    expect(await tapBy(cm, await payloadOf(cm, post.reportId, 'publish_held_post'))).toBe('needs_view');
  });

  /** A run of the real dispatcher over this post's alerts, against a fake Meta and a fake private bucket. */
  async function run(
    report: { reportId: string },
    fake: {
      file?: Buffer | null;
      upload?: () => Response;
      message?: (template: string) => Response;
      noStore?: boolean;
    } = {},
  ) {
    setLogSink((line) => logs.push(line));
    // Only this post's alerts are due.
    await db
      .update(s.notificationOutbox)
      .set({ status: 'failed' })
      .where(eq(s.notificationOutbox.status, 'pending'));
    const mine = (await db.select().from(s.notificationOutbox)).filter((x) =>
      x.dedupeKey.includes(report.reportId),
    );
    for (const x of mine)
      await db
        .update(s.notificationOutbox)
        .set({ status: 'pending' })
        .where(eq(s.notificationOutbox.id, x.id));
    const uploads: FormData[] = [];
    const messages: { name: string; header: unknown }[] = [];
    const fetchImpl = ((url: string, init: RequestInit) => {
      if (url.endsWith('/media')) {
        uploads.push(init.body as FormData);
        return Promise.resolve(fake.upload?.() ?? Response.json({ id: PROVIDER_ID }));
      }
      const { template } = JSON.parse(init.body as string) as {
        template: { name: string; components: { type: string; parameters: unknown[] }[] };
      };
      messages.push({
        name: template.name,
        header: template.components.find((c) => c.type === 'header')?.parameters[0] ?? null,
      });
      return Promise.resolve(
        fake.message?.(template.name) ?? Response.json({ messages: [{ id: `wamid.${randomUUID()}` }] }),
      );
    }) as unknown as typeof fetch;
    const file = fake.file === undefined ? await phonePhoto() : fake.file;
    const reads: string[] = [];
    const host: Pick<MediaHost, 'head' | 'getRange'> = {
      head: (_b, key) => {
        reads.push(key);
        return Promise.resolve(file ? { bytes: file.byteLength, mime: 'image/webp' } : null);
      },
      getRange: () => Promise.resolve(new Uint8Array(file ?? Buffer.alloc(0))),
    };
    const adapter = createWhatsAppAdapter(cfg, {
      fetchImpl,
      heldPhoto: fake.noStore ? null : createHeldPhotoSource({ db: t(), host, meta: cfg, fetchImpl }),
    });
    const result = await dispatchOnce(t(), [adapter], { limit: 50 });
    return { uploads, messages, reads, result, sent: mine.length };
  }
  const shownOf = async (reportId: string) =>
    (await db.select().from(s.staffWhatsappActions).where(eq(s.staffWhatsappActions.entityId, reportId))).map(
      (x) => x.shownMediaId,
    );

  it('the file becomes a small JPEG with no camera or location data', async () => {
    const source = await phonePhoto();
    expect((await sharp(source).metadata()).exif).toBeDefined();
    const jpeg = await toMetaJpeg(source);
    const meta = await sharp(jpeg).metadata();
    expect(meta).toMatchObject({ format: 'jpeg', width: 1080, height: 540, hasAlpha: false });
    expect(meta.exif).toBeUndefined();
    expect(jpeg.toString('latin1')).not.toContain('SecretCam');
  });

  it('uploads once for every recipient, sends by media id, records what was shown; Publish then works', async () => {
    const post = await heldPost({ photo: true, body: READABLE });
    const r = await run(post);
    expect(r.sent).toBe(2);
    expect(r.uploads).toHaveLength(1);
    expect(r.uploads[0]!.get('type')).toBe('image/jpeg');
    expect(r.uploads[0]!.get('file')).toHaveProperty('name', 'post.jpg');
    expect(r.messages).toEqual(
      [1, 2].map(() => ({
        name: 'staff_ustaad_held_post_photo',
        header: { type: 'image', image: { id: PROVIDER_ID } },
      })),
    );
    // The Publish button's row carries it (the one the tap reads).
    expect((await shownOf(post.reportId)).filter((x) => x === post.mediaId)).toHaveLength(2);
    const all = logs.join('\n');
    expect(all).not.toContain(PROVIDER_ID);
    expect(all).not.toContain(post.mediaId);
    expect(all).not.toContain('https://');
    expect(all).not.toContain('.webp');
    expect(await tapBy(cm, await payloadOf(cm, post.reportId, 'publish_held_post'))).toBe('done');
    expect(await postStatus(post.postId)).toBe('visible');
  });

  const refused = (code: number) => () => Response.json({ error: { code } }, { status: 400 });
  it.each([
    ['the file is gone', { file: null }, 1],
    ['the file is not a picture', { file: Buffer.from('not a picture') }, 1],
    ['Meta refuses the upload', { upload: () => Response.json({}, { status: 500 }) }, 1],
    ['there is no media store', { noStore: true }, 0],
    [
      'Meta has not approved the photo template',
      {
        message: (name: string) =>
          name.endsWith('_photo')
            ? refused(132_001)()
            : Response.json({ messages: [{ id: `w.${randomUUID()}` }] }),
      },
      0,
    ],
  ] as const)(
    '%s: each person gets the text alert once, and Publish asks for the console',
    async (_why, fake, fallbacks) => {
      const post = await heldPost({ photo: true });
      const r = await run(post, fake);
      const text = r.messages.filter((m) => m.name === 'staff_ustaad_held_post');
      expect(text).toHaveLength(2);
      expect(text.every((m) => m.header === null)).toBe(true);
      expect(r.result).toMatchObject({ sent: 2, retried: 0, failed: 0 });
      // One try for the file, never one per person.
      expect(r.uploads.length).toBeLessThanOrEqual(1);
      expect(logs.filter((l) => l.includes('staff_wa_photo_fallback')).length).toBeGreaterThanOrEqual(
        fallbacks,
      );
      expect(logs.join('\n')).not.toContain(PROVIDER_ID);
      expect((await shownOf(post.reportId)).every((x) => x === null)).toBe(true);
      expect(await tapBy(cm, await payloadOf(cm, post.reportId, 'publish_held_post'))).toBe('needs_view');
    },
  );

  it('a number that cannot be reached is not tried again as text', async () => {
    const post = await heldPost({ photo: true });
    const r = await run(post, { message: refused(131_026) });
    expect(r.messages.every((m) => m.name === 'staff_ustaad_held_post_photo')).toBe(true);
  });

  it('a post put under a legal hold after the alert was queued: its file is never read, the words go', async () => {
    const post = await heldPost({ photo: true });
    await db.update(s.ustaadMedia).set({ legalHold: 'pocso' }).where(eq(s.ustaadMedia.id, post.mediaId));
    try {
      const r = await run(post);
      expect(r.reads).toHaveLength(0);
      expect(r.uploads).toHaveLength(0);
      expect(r.messages.map((m) => m.name)).toEqual(['staff_ustaad_held_post', 'staff_ustaad_held_post']);
    } finally {
      await db.update(s.ustaadMedia).set({ legalHold: null }).where(eq(s.ustaadMedia.id, post.mediaId));
    }
  });

  it('an alert whose post was decided meanwhile is dropped', async () => {
    const post = await heldPost({ photo: true });
    expect(await tapBy(admin, await payloadOf(admin, post.reportId, 'remove_held_post'))).toBe('done');
    const r = await run(post);
    expect(r.messages).toHaveLength(0);
    expect(r.result.skipped).toBe(2);
  });
});

describe('a tap always gets an answer (review 2026-12-22)', () => {
  const button = (over: object, who: Person, payload: string) =>
    handleStaffButton({ ...deps, db: t(), ...over }, { from: who.phone.slice(1), payload });

  it('Remove whose files could not be moved says so and logs it; a clean move says "removed"', async () => {
    const lines: string[] = [];
    setLogSink((l) => lines.push(l));
    const broken = {
      copy: () => Promise.reject(new Error('down')),
      remove: () => Promise.resolve(),
    } as unknown as MediaHost;
    const works = { copy: () => Promise.resolve(), remove: () => Promise.resolve() } as unknown as MediaHost;
    for (const [mediaHost, ok] of [
      [null, false],
      [broken, false],
      [works, true],
    ] as const) {
      lines.length = 0;
      const { postId, reportId } = await heldPost({ photo: true });
      expect(await button({ mediaHost }, admin, await payloadOf(admin, reportId, 'remove_held_post'))).toBe(
        'done',
      );
      expect(await postStatus(postId)).toBe('removed');
      expect(sent.at(-1)?.body).toContain(ok ? 'Removed by you' : 'Check it in the console');
      expect(lines.some((l) => l.includes('ustaad_media_move_failed'))).toBe(!ok);
    }
    setLogSink(() => undefined);
  });

  it('an unexpected error changes nothing, tells the person, and the button still works', async () => {
    const { postId, reportId } = await heldPost({ body: READABLE });
    const payload = await payloadOf(admin, reportId, 'publish_held_post');
    const failing = new Proxy(t(), {
      get: (target, key, receiver) =>
        key === 'transaction'
          ? () => Promise.reject(new Error('connection lost'))
          : (Reflect.get(target, key, receiver) as unknown),
    });
    sent.length = 0;
    await expect(button({ db: failing }, admin, payload)).rejects.toThrow('connection lost');
    expect(sent.at(-1)?.body).toContain('did not go through');
    expect(await postStatus(postId)).toBe('held');
    expect(await button({}, admin, payload)).toBe('done');
  });
});
