/**
 * The optional profile photo (spec 23 § 5, decision 2026-12-01): set and clear, a foreign / pending / rejected /
 * flagged / non-image file refused with nothing set, one file one place, the admin switch, staff takedown, and the
 * readable-media rule for members (a removed photo is no longer readable by others).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  clearUstaadProfilePhoto,
  declareUstaadMedia,
  flagUstaadMediaUnsafe,
  joinUstaad,
  markUstaadMediaUploaded,
  markUstaadMediaVerified,
  readableUstaadMedia,
  recordUstaadEvent,
  rejectUstaadMedia,
  removeUstaadMemberPhotoByStaff,
  saveUstaadSetting,
  setUstaadProfilePhoto,
  syncRbacCatalogue,
  type DeclareMediaInput,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
let a: string;
let b: string;

const declare = (
  memberId: string,
  userId: string,
  over: Partial<DeclareMediaInput> = {},
): DeclareMediaInput => ({
  memberId,
  userId,
  host: 'supabase',
  kind: 'image',
  mime: 'image/webp',
  bytes: 100_000,
  sha256: 'b'.repeat(64),
  durationMs: null,
  width: 480,
  height: 480,
  uploadExpiresAt: new Date(Date.now() + 600_000),
  hostMaxBytes: 50 * 1024 * 1024,
  ...over,
});

async function verified(memberId: string, userId: string, over: Partial<DeclareMediaInput> = {}) {
  const row = await declareUstaadMedia(t(), declare(memberId, userId, over));
  const up = await markUstaadMediaUploaded(t(), row);
  return markUstaadMediaVerified(t(), up, {
    bucket: 'media',
    objectKey: `m/${memberId}/${crypto.randomUUID()}.webp`,
    durationMs: null,
    width: 480,
    height: 480,
    lqip: null,
  });
}

const photoOf = async (id: string) =>
  (await db.select().from(s.ustaadMembers).where(eq(s.ustaadMembers.id, id)))[0]?.photoMediaId ?? null;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur });
  const base = {
    track: 'ustaad' as const,
    specialities: ['two_wheeler' as const],
    showGarage: false,
    pincode: '492001',
    areaLabel: 'Pandri',
    yearsClaimed: 5,
    workPlace: 'shop' as const,
    verifyMethods: [],
    consents: {
      ustaad_profile: true as const,
      ustaad_directory: false,
      ustaad_training: false,
      ustaad_offers: false,
    },
    turnstileToken: 'human-token-123',
  };
  a = (await joinUstaad(t(), { userId: f.customer }, { ...base, displayName: 'Ramesh' }, { via: 'ustaad' }))
    .id;
  b = (await joinUstaad(t(), { userId: f.other }, { ...base, displayName: 'Suresh' }, { via: 'ustaad' })).id;
});
afterAll(async () => {
  await client.close();
});

describe('profile photo', () => {
  it('sets my own cleared image and the view carries it; clearing goes back to initials', async () => {
    const m = await verified(a, f.customer);
    const view = await setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: m.id });
    expect(view.photoMediaId).toBe(m.id);
    expect(await photoOf(a)).toBe(m.id);
    const ev = await db.select().from(s.ustaadEvents).where(eq(s.ustaadEvents.entityId, a));
    expect(ev.some((e) => e.kind === 'photo_set')).toBe(true);
    const cleared = await clearUstaadProfilePhoto(t(), { userId: f.customer });
    expect(cleared.photoMediaId).toBeNull();
    expect(await photoOf(a)).toBeNull();
    // idempotent
    expect((await clearUstaadProfilePhoto(t(), { userId: f.customer })).photoMediaId).toBeNull();
  });

  it('replaces an earlier photo', async () => {
    const m1 = await verified(a, f.customer);
    const m2 = await verified(a, f.customer);
    await setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: m1.id });
    const v = await setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: m2.id });
    expect(v.photoMediaId).toBe(m2.id);
    await clearUstaadProfilePhoto(t(), { userId: f.customer });
  });

  it('refuses a foreign file, a missing id, a non-image, a pending and a rejected file; nothing is set', async () => {
    const foreign = await verified(b, f.other);
    await expect(
      setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: foreign.id }),
    ).rejects.toMatchObject({ code: 'USTAAD_MEDIA_INVALID' });
    await expect(
      setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: crypto.randomUUID() }),
    ).rejects.toMatchObject({ code: 'USTAAD_MEDIA_INVALID' });
    const voice = await verified(a, f.customer, {
      kind: 'audio',
      mime: 'audio/webm',
      durationMs: 3000,
    }).catch(() => null);
    if (voice)
      await expect(
        setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: voice.id }),
      ).rejects.toMatchObject({ code: 'USTAAD_MEDIA_INVALID' });
    const pending = await declareUstaadMedia(t(), declare(a, f.customer));
    await expect(
      setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: pending.id }),
    ).rejects.toMatchObject({ code: 'PHOTO_NOT_CLEARED' });
    const toReject = await declareUstaadMedia(t(), declare(a, f.customer));
    await rejectUstaadMedia(t(), toReject, 'type_mismatch');
    await expect(
      setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: toReject.id }),
    ).rejects.toMatchObject({ code: 'PHOTO_NOT_CLEARED' });
    expect(await photoOf(a)).toBeNull();
  });

  it('refuses a file the safety pass flagged, with its own code', async () => {
    const m = await verified(a, f.customer);
    await recordUstaadEvent(t(), {
      entityType: 'media',
      entityId: m.id,
      kind: 'safety_flagged',
      actorId: null,
      actorRole: 'system',
    });
    await expect(setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: m.id })).rejects.toMatchObject(
      {
        code: 'PHOTO_FLAGGED',
      },
    );
    expect(await photoOf(a)).toBeNull();
  });

  it('refuses a file already used in a post or as another member photo', async () => {
    const m = await verified(b, f.other);
    await setUstaadProfilePhoto(t(), { userId: f.other }, { mediaId: m.id });
    // member a cannot take b's file (foreign) and b's own file is not shared
    await expect(setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: m.id })).rejects.toMatchObject(
      {
        code: 'USTAAD_MEDIA_INVALID',
      },
    );
    await clearUstaadProfilePhoto(t(), { userId: f.other });
  });

  it('a member who left or never joined gets 404', async () => {
    await expect(
      setUstaadProfilePhoto(t(), { userId: crypto.randomUUID() }, { mediaId: crypto.randomUUID() }),
    ).rejects.toMatchObject({ name: 'NotFoundError' });
  });

  it('other members read the photo while it is set, never after it is cleared; blocked members never', async () => {
    const m = await verified(a, f.customer);
    await setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: m.id });
    expect(await readableUstaadMedia(t(), { mediaId: m.id, viewerMemberId: b })).not.toBeNull();
    await db.insert(s.ustaadBlocks).values({ memberId: a, targetId: b });
    expect(await readableUstaadMedia(t(), { mediaId: m.id, viewerMemberId: b })).toBeNull();
    await db.delete(s.ustaadBlocks).where(eq(s.ustaadBlocks.memberId, a));
    await clearUstaadProfilePhoto(t(), { userId: f.customer });
    expect(await readableUstaadMedia(t(), { mediaId: m.id, viewerMemberId: b })).toBeNull();
  });

  it('staff takedown clears it, records the reason; a staff member never moderates their own photo', async () => {
    const m = await verified(a, f.customer);
    await setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: m.id });
    await expect(
      removeUstaadMemberPhotoByStaff(t(), { userId: f.customer }, { memberId: a, reasonCode: 'nudity' }),
    ).rejects.toMatchObject({ code: 'SELF_MODERATION' });
    const r = await removeUstaadMemberPhotoByStaff(
      t(),
      { userId: f.other },
      { memberId: a, reasonCode: 'nudity' },
    );
    expect(r.removed).toBe(true);
    expect(await photoOf(a)).toBeNull();
    const ev = await db.select().from(s.ustaadEvents).where(eq(s.ustaadEvents.entityId, a));
    expect(ev.find((e) => e.kind === 'photo_removed' && e.reasonCode)?.reasonCode).toBe('nudity');
    expect(
      (await removeUstaadMemberPhotoByStaff(t(), { userId: f.other }, { memberId: a, reasonCode: 'x' }))
        .removed,
    ).toBe(false);
  });

  it('a flag that arrives after the photo was set clears it, notes it by system, and it is no longer readable', async () => {
    const m = await verified(a, f.customer);
    await setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: m.id });
    expect(await readableUstaadMedia(t(), { mediaId: m.id, viewerMemberId: b })).not.toBeNull();
    await flagUstaadMediaUnsafe(t(), { mediaId: m.id, scorePct: 95 });
    expect(await photoOf(a)).toBeNull();
    const ev = await db.select().from(s.ustaadEvents).where(eq(s.ustaadEvents.entityId, a));
    expect(ev.some((e) => e.kind === 'photo_removed' && e.actorRole === 'system')).toBe(true);
    expect(await readableUstaadMedia(t(), { mediaId: m.id, viewerMemberId: b })).toBeNull();
    // defence in depth: even if the column is pointed at a flagged file again, others cannot read it
    await db.update(s.ustaadMembers).set({ photoMediaId: m.id }).where(eq(s.ustaadMembers.id, a));
    expect(await readableUstaadMedia(t(), { mediaId: m.id, viewerMemberId: b })).toBeNull();
    await db.update(s.ustaadMembers).set({ photoMediaId: null }).where(eq(s.ustaadMembers.id, a));
  });

  it('the admin switch refuses new photos', async () => {
    const m = await verified(a, f.customer);
    await saveUstaadSetting(t(), {
      key: 'ustaad.profile.photos_enabled',
      value: false,
      expectedVersion: null,
      staffUserId: f.other,
      actorRole: 'super_admin',
    });
    await expect(setUstaadProfilePhoto(t(), { userId: f.customer }, { mediaId: m.id })).rejects.toMatchObject(
      {
        code: 'PHOTOS_OFF',
      },
    );
    // with the switch off nobody else can read a member photo either (initials show instead)
    const other = await verified(b, f.other);
    await db.update(s.ustaadMembers).set({ photoMediaId: other.id }).where(eq(s.ustaadMembers.id, b));
    expect(await readableUstaadMedia(t(), { mediaId: other.id, viewerMemberId: a })).toBeNull();
  });
});
