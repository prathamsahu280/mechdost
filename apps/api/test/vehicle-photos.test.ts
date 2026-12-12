/**
 * Owner vehicle photos over HTTP (founder 2026-12-08; design § 3–5; spec 01, 08, 13) with a fake private store: the
 * upload gate (type by first bytes, HEIC, size, EXIF/GPS gone, re-encoded WebP, random keys), one live photo per
 * vehicle (replace deletes the old files), owner-only access (404 for another customer and a workshop user, 401
 * signed out), compare-and-set (409), signed links (tampered, expired, hidden → 404), the picture choice, Admin → Owner
 * photos (list, hide with a reason, audited, bell notice, customers 403), the admin switch, vehicle deletion and the
 * rate-limit rules.
 */
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadKeyring } from '@mechdost/db/crypto';
import { eq, sql } from '@mechdost/db/testing';
import {
  completeCutout,
  createWorkshop,
  ensureUser,
  grantRole,
  retireUserVehiclePhotos,
  saveVehiclePhoto,
} from '@mechdost/db/repo';
import { purgeDueVehiclePhotoFiles } from '../src/photos/vehicle-photo-purge';
import * as s from '@mechdost/db/schema';
import {
  AdminOwnerPhotoListDto,
  GarageFullDto,
  VEHICLE_PHOTO_MAX_BYTES,
  VehiclePictureDto,
} from '@mechdost/shared/garage';
import { PHOTO_URL_TTL_SECONDS } from '@mechdost/shared/service-photos';
import type { PhotoStorage } from '../src/photos/storage';
import { MemoryRateLimiter, type RateLimiter, type RateRule } from '../src/rate-limit/limiter';
import { signPhotoUrl } from '../src/photos/url-token';
import { VEHICLE_PHOTO_UPLOAD_RATE, VEHICLE_PHOTO_VEHICLE_RATE } from '../src/routes/vehicle-photos';
import { bearer, buildApp, type ErrorJson } from './helpers';
import type { AppDeps } from '../src/types';

const k = () => randomBytes(32).toString('base64');
const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${k()}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: k(),
});

class FakeStorage implements PhotoStorage {
  readonly bucket = 'mechdost-vehicle-photos';
  readonly objects = new Map<string, Buffer>();
  put(path: string, bytes: Buffer) {
    this.objects.set(path, bytes);
    return Promise.resolve();
  }
  get(path: string) {
    return Promise.resolve(this.objects.get(path) ?? null);
  }
  remove(path: string) {
    this.objects.delete(path);
    return Promise.resolve();
  }
  ensureBucket() {
    return Promise.resolve();
  }
}

/** The real limiter, except that the daily photo limits are only counted while `enforce` is on (their own test). */
class PhotoLimitSwitch implements RateLimiter {
  readonly inner = new MemoryRateLimiter();
  enforce = false;
  hit(rule: RateRule, key: string, weight?: number) {
    if (!this.enforce && rule.name.startsWith('vehicle_photo_upload'))
      return Promise.resolve({
        allowed: true,
        limit: rule.limit,
        remaining: rule.limit,
        resetAt: Date.now(),
      });
    return this.inner.hit(rule, key, weight);
  }
  reset(rule: RateRule, key: string) {
    return this.inner.reset(rule, key);
  }
}

let ctx: Awaited<ReturnType<typeof buildApp>>;
const storage = new FakeStorage();
const limiter = new PhotoLimitSwitch();

interface Person {
  id: string;
  token: string;
  headers: Record<string, string>;
}

async function person(n: string, role?: string, workshopId: string | null = null): Promise<Person> {
  const identity = {
    firebaseUid: `vphoto-api-${n}`,
    phone: `+9198777777${n}`,
    email: `vphoto-api-${n}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-vphoto-api-000000${n}`, identity);
  const user = await ensureUser(ctx.db, identity);
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId: null, workshopId, grantedBy: null });
  return { id: user.id, token, headers: { ...bearer(token), 'content-type': 'application/json' } };
}

const call = async (p: Person | null, method: string, path: string, payload?: unknown) => {
  const res = await ctx.app.request(`/v1${path}`, {
    method,
    headers: p?.headers ?? {},
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
  const text = await res.text();
  return {
    status: res.status,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & ErrorJson,
  };
};

async function upload(
  p: Person | null,
  vehicleId: string,
  file: Uint8Array,
  opts: { type?: string; face?: string } = {},
) {
  const form = new FormData();
  form.set('file', new Blob([file], { type: opts.type ?? 'image/jpeg' }), 'vehicle.jpg');
  if (opts.face) form.set('face', opts.face);
  const res = await ctx.app.request(`/v1/me/garage/${vehicleId}/photo`, {
    method: 'POST',
    headers: p ? bearer(p.token) : {},
    body: form,
  });
  const text = await res.text();
  return {
    status: res.status,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & ErrorJson,
  };
}

/** A phone-camera style JPEG: rotated by EXIF, with GPS and a copyright string in its metadata. */
const jpegWithGps = () =>
  sharp({ create: { width: 2400, height: 1500, channels: 3, background: '#2a6' } })
    .jpeg()
    .withExif({
      IFD0: { Copyright: 'secret-owner', Orientation: '1' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '21/1 15/1 0/1',
        GPSLongitudeRef: 'E',
        GPSLongitude: '81/1 37/1 0/1',
      },
    })
    .toBuffer();

async function vehicleOf(p: Person, model = 'Splendor+'): Promise<{ id: string; version: number }> {
  const created = await call(p, 'POST', '/me/vehicles', {
    type: '2W',
    fuel: 'petrol',
    make: 'Hero',
    model,
    year: 2023,
  });
  expect(created.status).toBe(201);
  return { id: created.body.id as string, version: created.body.version as number };
}

const fetchLink = (url: string) => ctx.app.request(`/v1${url}`);

let owner: Person;
let other: Person;
let workshopUser: Person;
let staff: Person;
let vehicle: { id: string; version: number };

beforeAll(async () => {
  ctx = await buildApp({ vehiclePhotoStorage: storage, keyring, rateLimiter: limiter });
  // The switch ships off (ship plan 2026-12-09); these tests run with it on, the switch test turns it off.
  await ctx.db.insert(s.settings).values({ key: 'garage.own_photos_enabled', cityId: null, value: true });
  owner = await person('01');
  other = await person('02');
  staff = await person('04', 'support_agent');
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  const [city] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  if (!city) throw new Error('city');
  await ctx.db.insert(s.pincodes).values({
    pincode: '492001',
    stateId: state.id,
    cityId: city.id,
    centroid: { lng: 81.6296, lat: 21.2514 },
  });
  const workshop = await createWorkshop(ctx.db, {
    scope: { all: true },
    approveScope: { all: true },
    staffUserId: staff.id,
    workshop: {
      slug: 'vehicle-photo-workshop',
      name: 'Vehicle Photo Workshop',
      nameHi: 'व्हीकल फ़ोटो वर्कशॉप',
      addressLine: 'GE Road',
      addressLineHi: 'जीई रोड',
      area: 'Shankar Nagar',
      areaHi: 'शंकर नगर',
      pincode: '492001',
      lat: 21.2514,
      lng: 81.6296,
      phone: '+919811199997',
      vehicleTypes: ['2W'],
      evBasic: false,
      pickup: false,
      hours: { open: '09:00', close: '19:00', days: [1, 2, 3, 4, 5, 6] },
      gstin: null,
      locationVerified: true,
      published: true,
      menu: [],
    },
  });
  workshopUser = await person('03', 'workshop_owner', workshop.id);
  vehicle = await vehicleOf(owner);
});

describe('upload', () => {
  it('stores a re-encoded WebP with no EXIF or GPS under random keys and answers the framed photo', async () => {
    const before = storage.objects.size;
    const res = await upload(owner, vehicle.id, await jpegWithGps(), { face: 'right' });
    expect(res.status).toBe(201);
    const pic = VehiclePictureDto.parse(res.body);
    expect(pic.source).toBe('auto');
    expect(pic.photo).toMatchObject({
      status: 'framed',
      face: 'right',
      cutoutUrl: null,
      width: 1280,
      height: 800,
    });
    expect(storage.objects.size).toBe(before + 2);
    const keys = [...storage.objects.keys()].filter((p) => p.startsWith(`vehicle-photo/${vehicle.id}/`));
    expect(keys).toHaveLength(2);
    for (const key of keys) {
      expect(key).toMatch(/^vehicle-photo\/[0-9a-f-]{36}\/[0-9a-f-]{36}(-thumb)?\.webp$/);
      const bytes = storage.objects.get(key) ?? Buffer.alloc(0);
      const meta = await sharp(bytes).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.exif).toBeUndefined();
      expect(bytes.includes(Buffer.from('secret-owner'))).toBe(false);
    }
    // The signed link serves the large copy privately.
    const img = await fetchLink(pic.photo?.largeUrl ?? '');
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/webp');
    expect(img.headers.get('cache-control')).toBe('private, max-age=300');
    expect(img.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('refuses GIF, SVG, text and HEIC by their bytes, whatever the declared type (422)', async () => {
    const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(16)]);
    for (const [bytes, code] of [
      [gif, 'PHOTO_TYPE'],
      [svg, 'PHOTO_TYPE'],
      [Buffer.from('hello'), 'PHOTO_TYPE'],
      [heic, 'PHOTO_HEIC'],
    ] as const) {
      const res = await upload(owner, vehicle.id, bytes, { type: 'image/jpeg' });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe(code);
    }
  });

  it('refuses a file over 8 MB (413)', async () => {
    const res = await upload(owner, vehicle.id, new Uint8Array(VEHICLE_PHOTO_MAX_BYTES + 128 * 1024));
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PHOTO_TOO_LARGE');
  });

  it('a new photo replaces the old one: one live row, the old files are deleted', async () => {
    const v = await vehicleOf(owner, 'Glamour');
    const first = VehiclePictureDto.parse((await upload(owner, v.id, await jpegWithGps())).body);
    const second = VehiclePictureDto.parse((await upload(owner, v.id, await jpegWithGps())).body);
    expect(second.photo?.id).not.toBe(first.photo?.id);
    expect([...storage.objects.keys()].filter((p) => p.startsWith(`vehicle-photo/${v.id}/`))).toHaveLength(2);
    const rows = await ctx.db.select().from(s.vehiclePhotos).where(eq(s.vehiclePhotos.vehicleId, v.id));
    expect(rows.map((r) => r.status).sort()).toEqual(['deleted', 'framed']);
    expect((await fetchLink(first.photo?.largeUrl ?? '')).status).toBe(404);
    const events = await ctx.db
      .select({ kind: s.vehiclePhotoEvents.kind })
      .from(s.vehiclePhotoEvents)
      .where(eq(s.vehiclePhotoEvents.vehicleId, v.id));
    expect(events.map((e) => e.kind).sort()).toEqual(['replaced', 'uploaded', 'uploaded']);
  });
});

describe('only the owner', () => {
  it('signed out is 401; another customer and a workshop user get 404 on every route, before any image work', async () => {
    expect((await upload(null, vehicle.id, await jpegWithGps())).status).toBe(401);
    expect((await call(null, 'GET', `/me/garage/${vehicle.id}/photo`)).status).toBe(401);
    for (const p of [other, workshopUser]) {
      const bad = await upload(p, vehicle.id, Buffer.from('not even a picture'));
      expect(bad.status).toBe(404);
      expect((await call(p, 'GET', `/me/garage/${vehicle.id}/photo`)).status).toBe(404);
      expect(
        (await call(p, 'PATCH', `/me/garage/${vehicle.id}/photo`, { face: 'left', version: 1 })).status,
      ).toBe(404);
      expect((await call(p, 'DELETE', `/me/garage/${vehicle.id}/photo?version=1`)).status).toBe(404);
      expect(
        (
          await call(p, 'PUT', `/me/garage/${vehicle.id}/picture`, {
            source: 'drawing',
            version: vehicle.version,
          })
        ).status,
      ).toBe(404);
    }
  });

  it('the garage answer carries the own photo with signed links only for its owner', async () => {
    const mine = GarageFullDto.parse((await call(owner, 'GET', '/me/garage/full')).body);
    expect(mine.ownPhotos).toBe(true);
    const g = mine.vehicles.find((x) => x.vehicle.id === vehicle.id);
    expect(g?.vehicle.ownPhoto?.status).toBe('framed');
    expect(g?.vehicle.ownPhoto?.thumbUrl).toMatch(/^\/vehicle-photos\/[0-9a-f-]{36}\/thumb\?e=\d+&s=/);
    const theirs = GarageFullDto.parse((await call(other, 'GET', '/me/garage/full')).body);
    expect(theirs.vehicles).toHaveLength(0);
  });
});

describe('signed links', () => {
  it('a tampered, expired, wrong-variant or staff-thumb-with-owner-signature link is 404', async () => {
    const pic = VehiclePictureDto.parse((await call(owner, 'GET', `/me/garage/${vehicle.id}/photo`)).body);
    const url = pic.photo?.largeUrl ?? '';
    const mediaId = /vehicle-photos\/([0-9a-f-]{36})\//.exec(url)?.[1] ?? '';
    // Flip the first signature character to a different one: a fixed 'A' left the link untouched one time in 64
    // (the signature is base64url), a rare 200 instead of 404.
    const tampered = url.replace(/s=(.)/, (_m, c: string) => `s=${c === 'A' ? 'B' : 'A'}`);
    expect(tampered).not.toBe(url);
    expect((await fetchLink(tampered)).status).toBe(404);
    // Expiry is exact on a fixed clock: good through the expiry second, 404 one second later.
    const signedAt = Date.UTC(2026, 11, 10, 18, 29, 59, 0);
    const old = signPhotoUrl(keyring, mediaId, signedAt);
    const oldLink = `/vehicle-photos/${mediaId}/large?e=${String(old.exp)}&s=${old.sig}`;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(signedAt + PHOTO_URL_TTL_SECONDS * 1000);
      expect((await fetchLink(oldLink)).status).toBe(200);
      vi.setSystemTime(signedAt + (PHOTO_URL_TTL_SECONDS + 1) * 1000);
      expect((await fetchLink(oldLink)).status).toBe(404);
    } finally {
      vi.useRealTimers();
    }
    const now = signPhotoUrl(keyring, mediaId);
    expect(
      (await fetchLink(`/vehicle-photos/${mediaId}/cutout?e=${String(now.exp)}&s=${now.sig}`)).status,
    ).toBe(404);
    expect(
      (await fetchLink(`/vehicle-photos/${mediaId}/staff-thumb?e=${String(now.exp)}&s=${now.sig}`)).status,
    ).toBe(404);
    expect(
      (await fetchLink(`/vehicle-photos/${mediaId}/thumb?e=${String(now.exp)}&s=${now.sig}`)).status,
    ).toBe(200);
  });
});

describe('compare-and-set', () => {
  it('face: the current version saves, a stale one is 409', async () => {
    const pic = VehiclePictureDto.parse((await call(owner, 'GET', `/me/garage/${vehicle.id}/photo`)).body);
    const v = pic.photo?.version ?? 0;
    const ok = await call(owner, 'PATCH', `/me/garage/${vehicle.id}/photo`, { face: 'left', version: v });
    expect(ok.status).toBe(200);
    expect(ok.body.version).toBe(v + 1);
    const stale = await call(owner, 'PATCH', `/me/garage/${vehicle.id}/photo`, { face: 'right', version: v });
    expect(stale.status).toBe(409);
    // No mass assignment: unknown fields are refused.
    expect(
      (
        await call(owner, 'PATCH', `/me/garage/${vehicle.id}/photo`, {
          face: 'left',
          version: v + 1,
          status: 'cutout',
        })
      ).status,
    ).toBe(400);
  });

  it('picture choice: saved on the vehicle version, stale is 409, the garage answer follows', async () => {
    const pic = VehiclePictureDto.parse((await call(owner, 'GET', `/me/garage/${vehicle.id}/photo`)).body);
    const put = await call(owner, 'PUT', `/me/garage/${vehicle.id}/picture`, {
      source: 'drawing',
      version: pic.vehicleVersion,
    });
    expect(put.status).toBe(200);
    expect(put.body.vehicleVersion).toBe(pic.vehicleVersion + 1);
    const stale = await call(owner, 'PUT', `/me/garage/${vehicle.id}/picture`, {
      source: 'own_full',
      version: pic.vehicleVersion,
    });
    expect(stale.status).toBe(409);
    const full = GarageFullDto.parse((await call(owner, 'GET', '/me/garage/full')).body);
    expect(full.vehicles.find((x) => x.vehicle.id === vehicle.id)?.vehicle.pictureSource).toBe('drawing');
    expect(
      (await call(owner, 'PUT', `/me/garage/${vehicle.id}/picture`, { source: 'photo', version: 1 })).status,
    ).toBe(400);
  });

  it('delete: removes the photo and its files; a second delete is 404', async () => {
    const v = await vehicleOf(owner, 'Passion Pro');
    const pic = VehiclePictureDto.parse((await upload(owner, v.id, await jpegWithGps())).body);
    expect((await call(owner, 'DELETE', `/me/garage/${v.id}/photo?version=99`)).status).toBe(409);
    const del = await call(owner, 'DELETE', `/me/garage/${v.id}/photo?version=${String(pic.photo?.version)}`);
    expect(del.status).toBe(200);
    expect([...storage.objects.keys()].filter((p) => p.startsWith(`vehicle-photo/${v.id}/`))).toHaveLength(0);
    expect((await fetchLink(pic.photo?.thumbUrl ?? '')).status).toBe(404);
    expect((await call(owner, 'DELETE', `/me/garage/${v.id}/photo?version=1`)).status).toBe(404);
  });

  it('deleting the vehicle deletes its photo files', async () => {
    const v = await vehicleOf(owner, 'HF Deluxe');
    await upload(owner, v.id, await jpegWithGps());
    const del = await call(owner, 'DELETE', `/me/vehicles/${v.id}?version=${String(v.version)}`);
    expect(del.status).toBe(200);
    expect([...storage.objects.keys()].filter((p) => p.startsWith(`vehicle-photo/${v.id}/`))).toHaveLength(0);
  });
});

describe('Admin → My Garage → Owner photos', () => {
  it('customers and workshop users get 403; garage:review lists newest first with staff links', async () => {
    expect((await call(owner, 'GET', '/admin/garage/owner-photos')).status).toBe(403);
    expect((await call(workshopUser, 'GET', '/admin/garage/owner-photos')).status).toBe(403);
    const res = await call(staff, 'GET', '/admin/garage/owner-photos');
    expect(res.status).toBe(200);
    const page = AdminOwnerPhotoListDto.parse(res.body);
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items[0]?.ownerRef).toHaveLength(8);
    expect(JSON.stringify(page)).not.toContain(owner.id);
    expect((await fetchLink(page.items[0]?.thumbUrl ?? '')).status).toBe(200);
  });

  it('hide: reason code, audited, bell notice to the owner, never served again, stale is 409', async () => {
    const v = await vehicleOf(owner, 'Super Splendor');
    const pic = VehiclePictureDto.parse((await upload(owner, v.id, await jpegWithGps())).body);
    const id = pic.photo?.id ?? '';
    expect(
      (
        await call(owner, 'POST', `/admin/garage/owner-photos/${id}/hide`, {
          reason: 'abuse',
          note: null,
          version: 1,
        })
      ).status,
    ).toBe(403);
    const hide = await call(staff, 'POST', `/admin/garage/owner-photos/${id}/hide`, {
      reason: 'not_a_vehicle',
      note: 'a selfie',
      version: pic.photo?.version,
    });
    expect(hide.status).toBe(200);
    const again = await call(staff, 'POST', `/admin/garage/owner-photos/${id}/hide`, {
      reason: 'not_a_vehicle',
      note: null,
      version: pic.photo?.version,
    });
    expect(again.status).toBe(409);
    expect((await fetchLink(pic.photo?.largeUrl ?? '')).status).toBe(404);
    const audits = (
      await ctx.db.select().from(s.auditLog).where(eq(s.auditLog.action, 'garage.vehicle_photo_hidden'))
    ).filter((a) => a.entityId === id);
    expect(audits).toHaveLength(1);
    const bell = (
      await ctx.db.select().from(s.notifications).where(eq(s.notifications.userId, owner.id))
    ).filter((n) => n.kind === 'garage.photo_hidden');
    expect(bell).toHaveLength(1);
    expect(bell[0]?.body).not.toContain('selfie');
    const mine = VehiclePictureDto.parse((await call(owner, 'GET', `/me/garage/${v.id}/photo`)).body);
    expect(mine.photo).toBeNull();
    const hidden = AdminOwnerPhotoListDto.parse(
      (await call(staff, 'GET', '/admin/garage/owner-photos?status=hidden')).body,
    );
    const row = hidden.items.find((x) => x.id === id);
    expect(row).toMatchObject({ status: 'hidden', hideReason: 'not_a_vehicle' });
    // Staff still see the hidden thumbnail (evidence); the owner's links do not open it.
    expect((await fetchLink(row?.thumbUrl ?? '')).status).toBe(200);
  });
});

describe('cut-out completion (the seam a future engine job calls)', () => {
  it('pending_cutout → cutout once (a retry changes nothing); a failure keeps the framed photo with its code', async () => {
    const p = await person('10');
    const pending = async (model: string) => {
      const v = await vehicleOf(p, model);
      const mediaId = crypto.randomUUID();
      const r = await saveVehiclePhoto(
        ctx.db,
        p.id,
        v.id,
        {
          mediaId,
          bucket: storage.bucket,
          path: `vehicle-photo/${v.id}/${mediaId}.webp`,
          thumbPath: `vehicle-photo/${v.id}/${mediaId}-thumb.webp`,
          width: 1280,
          height: 800,
          bytes: 1000,
          thumbBytes: 100,
          sha256: 'a'.repeat(64),
        },
        { face: 'left', provider: 'test_fake', status: 'pending_cutout' },
      );
      return { v, mediaId, photoId: r.photoId };
    };
    const a = await pending('Destini 125');
    const done = {
      ok: true as const,
      cutoutPath: `vehicle-photo/${a.v.id}/${a.mediaId}-cutout.webp`,
      groundX1000: 940,
      contactLBp: 1100,
      contactRBp: 1200,
      alphaCoverageBp: 3500,
      ms: 1800,
    };
    expect(await completeCutout(ctx.db, a.photoId, done)).toBe(true);
    expect(await completeCutout(ctx.db, a.photoId, { ok: false, reason: 'timeout', ms: 9000 })).toBe(false);
    const full = GarageFullDto.parse((await call(p, 'GET', '/me/garage/full')).body);
    const own = full.vehicles.find((g) => g.vehicle.id === a.v.id)?.vehicle.ownPhoto;
    expect(own).toMatchObject({ status: 'cutout', ground: 0.94, contact: [11, 12] });
    expect(own?.cutoutUrl).toMatch(/\/cutout\?e=/);
    const b = await pending('Maestro Edge');
    expect(await completeCutout(ctx.db, b.photoId, { ok: false, reason: 'fragmented', ms: 2000 })).toBe(true);
    const [row] = await ctx.db.select().from(s.vehiclePhotos).where(eq(s.vehiclePhotos.id, b.photoId));
    expect(row).toMatchObject({ status: 'cutout_failed', failReason: 'fragmented', cutoutPath: null });
  });
});

describe('admin switch garage.own_photos_enabled', () => {
  it('off: every owner route is 404 FEATURE_OFF and the garage answer has no own photo', async () => {
    await ctx.db
      .insert(s.settings)
      .values({ key: 'garage.own_photos_enabled', cityId: null, value: false })
      .onConflictDoUpdate({ target: [s.settings.cityId, s.settings.key], set: { value: false } });
    try {
      const up = await upload(owner, vehicle.id, await jpegWithGps());
      expect(up.status).toBe(404);
      expect(up.body.error.code).toBe('FEATURE_OFF');
      expect((await call(owner, 'GET', `/me/garage/${vehicle.id}/photo`)).body.error.code).toBe(
        'FEATURE_OFF',
      );
      const full = GarageFullDto.parse((await call(owner, 'GET', '/me/garage/full')).body);
      expect(full.ownPhotos).toBe(false);
      expect(full.vehicles.every((g) => g.vehicle.ownPhoto === null)).toBe(true);
    } finally {
      await ctx.db
        .update(s.settings)
        .set({ value: true })
        .where(eq(s.settings.key, 'garage.own_photos_enabled'));
    }
  });
});

describe('rate limits', () => {
  it('the fourth upload of one vehicle in a day is 429', async () => {
    const p = await person('09');
    const v = await vehicleOf(p, 'Xtreme 160R');
    limiter.enforce = true;
    try {
      for (let i = 0; i < 3; i += 1) expect((await upload(p, v.id, await jpegWithGps())).status).toBe(201);
      expect((await upload(p, v.id, await jpegWithGps())).status).toBe(429);
    } finally {
      limiter.enforce = false;
    }
  });

  it('10 uploads a day per account and 3 per vehicle', () => {
    expect(VEHICLE_PHOTO_UPLOAD_RATE).toEqual({
      name: 'vehicle_photo_upload',
      limit: 10,
      windowSeconds: 86_400,
      failClosed: true,
    });
    expect(VEHICLE_PHOTO_VEHICLE_RATE).toEqual({
      name: 'vehicle_photo_upload_vehicle',
      limit: 3,
      windowSeconds: 86_400,
      failClosed: true,
    });
  });
});

// ── Security review 2026-12-08 ─────────────────────────────────────────────────────────────────────────────────────

/** Uploads a photo of a fresh vehicle and has staff hide it; answers the vehicle and the hidden photo. */
async function hiddenPhoto(p: Person, model: string, pictureSource?: 'own_full') {
  const v = await vehicleOf(p, model);
  const pic = VehiclePictureDto.parse((await upload(p, v.id, await jpegWithGps())).body);
  if (pictureSource) {
    const chosen = await call(p, 'PUT', `/me/garage/${v.id}/picture`, {
      source: pictureSource,
      version: pic.vehicleVersion,
    });
    expect(chosen.status).toBe(200);
  }
  const hide = await call(staff, 'POST', `/admin/garage/owner-photos/${pic.photo?.id ?? ''}/hide`, {
    reason: 'abuse',
    note: null,
    version: pic.photo?.version,
  });
  expect(hide.status).toBe(200);
  return { vehicleId: v.id, photoId: pic.photo?.id ?? '', version: hide.body.version as number };
}

describe('security review: a hidden photo blocks a new upload', () => {
  it('409 VEHICLE_PHOTO_HIDDEN while blocked; staff "allow a new photo" (audited) lifts it', async () => {
    const h = await hiddenPhoto(owner, 'Glamour');
    const blocked = await upload(owner, h.vehicleId, await jpegWithGps());
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('VEHICLE_PHOTO_HIDDEN');
    expect(
      (await call(owner, 'POST', `/admin/garage/owner-photos/${h.photoId}/allow-new`, { version: h.version }))
        .status,
    ).toBe(403);
    const stale = await call(staff, 'POST', `/admin/garage/owner-photos/${h.photoId}/allow-new`, {
      version: h.version + 5,
    });
    expect(stale.status).toBe(409);
    const allow = await call(staff, 'POST', `/admin/garage/owner-photos/${h.photoId}/allow-new`, {
      version: h.version,
    });
    expect(allow.status).toBe(200);
    const audits = (
      await ctx.db
        .select()
        .from(s.auditLog)
        .where(eq(s.auditLog.action, 'garage.vehicle_photo_block_cleared'))
    ).filter((a) => a.entityId === h.photoId);
    expect(audits).toHaveLength(1);
    const list = AdminOwnerPhotoListDto.parse(
      (await call(staff, 'GET', '/admin/garage/owner-photos?status=hidden')).body,
    );
    expect(list.items.find((x) => x.id === h.photoId)?.hideClearedAt).not.toBeNull();
    expect((await upload(owner, h.vehicleId, await jpegWithGps())).status).toBe(201);
  });

  it('the block ends after garage.own_photo_hidden_block_days (and 0 = no block)', async () => {
    const h = await hiddenPhoto(owner, 'Passion Pro');
    // The hide happened 31 days ago: past the default 30.
    await ctx.db
      .update(s.vehiclePhotos)
      .set({ hiddenAt: sql`now() - interval '31 days'` })
      .where(eq(s.vehiclePhotos.id, h.photoId));
    expect((await upload(owner, h.vehicleId, await jpegWithGps())).status).toBe(201);
  });

  it('the block is checked again inside the save transaction (a race past the route check)', async () => {
    const h = await hiddenPhoto(owner, 'Pleasure+');
    await expect(
      saveVehiclePhoto(
        ctx.db,
        owner.id,
        h.vehicleId,
        {
          mediaId: crypto.randomUUID(),
          bucket: storage.bucket,
          path: `vehicle-photo/${h.vehicleId}/${crypto.randomUUID()}.webp`,
          thumbPath: `vehicle-photo/${h.vehicleId}/${crypto.randomUUID()}-thumb.webp`,
          width: 10,
          height: 10,
          bytes: 10,
          thumbBytes: 10,
          sha256: 'a'.repeat(64),
        },
        { face: 'left', provider: 'off', status: 'framed', blockDays: 30 },
      ),
    ).rejects.toMatchObject({ code: 'VEHICLE_PHOTO_HIDDEN' });
  });
});

describe('security review: after a hide the picture choice falls back', () => {
  it('a vehicle set to "My photo" goes back to auto (version bumped) when staff hide it', async () => {
    const h = await hiddenPhoto(owner, 'Destini 125', 'own_full');
    const [v] = await ctx.db.select().from(s.vehicles).where(eq(s.vehicles.id, h.vehicleId));
    expect(v?.pictureSource).toBe('auto');
    const full = GarageFullDto.parse((await call(owner, 'GET', '/me/garage/full')).body);
    const g = full.vehicles.find((x) => x.vehicle.id === h.vehicleId);
    expect(g?.vehicle.pictureSource).toBe('auto');
    expect(g?.vehicle.ownPhoto).toBeNull();
  });
});

describe('security review: erasure and retention of photo files', () => {
  it('deleting the vehicle also erases a hidden photo (row deleted, files removed)', async () => {
    const h = await hiddenPhoto(owner, 'Maestro');
    const files = () =>
      [...storage.objects.keys()].filter((p) => p.startsWith(`vehicle-photo/${h.vehicleId}/`));
    expect(files().length).toBeGreaterThan(0);
    const [v] = await ctx.db.select().from(s.vehicles).where(eq(s.vehicles.id, h.vehicleId));
    const del = await call(owner, 'DELETE', `/me/vehicles/${h.vehicleId}?version=${String(v?.version ?? 0)}`);
    expect(del.status).toBe(200);
    expect(files()).toHaveLength(0);
    const [row] = await ctx.db.select().from(s.vehiclePhotos).where(eq(s.vehiclePhotos.id, h.photoId));
    expect(row?.status).toBe('deleted');
  });

  it('account deletion marks every photo deleted; the sweep removes the files once and records it', async () => {
    const p = await person('11');
    const v = await vehicleOf(p, 'Jupiter');
    await upload(p, v.id, await jpegWithGps());
    const files = () => [...storage.objects.keys()].filter((x) => x.startsWith(`vehicle-photo/${v.id}/`));
    expect(files().length).toBe(2);
    expect(await retireUserVehiclePhotos(ctx.db, p.id, staff.id)).toBe(1);
    // Within the grace period nothing is touched (the deleting request gets the first try).
    expect((await purgeDueVehiclePhotoFiles(ctx.db, [storage])).purged).toBe(0);
    // Past the grace (updated_at is set by a trigger, so the test moves the grace instead of the clock).
    const run = await purgeDueVehiclePhotoFiles(ctx.db, [storage], { graceMinutes: -1 });
    expect(run.purged).toBeGreaterThanOrEqual(1);
    expect(files()).toHaveLength(0);
    const [row] = await ctx.db.select().from(s.vehiclePhotos).where(eq(s.vehiclePhotos.vehicleId, v.id));
    expect(row?.filesPurgedAt).not.toBeNull();
    // A second run finds nothing more for it.
    const again = await purgeDueVehiclePhotoFiles(ctx.db, [storage], { graceMinutes: -1 });
    expect(again.failed).toEqual([]);
    const events = await ctx.db
      .select()
      .from(s.vehiclePhotoEvents)
      .where(eq(s.vehiclePhotoEvents.vehicleId, v.id));
    expect(events.filter((e) => e.kind === 'files_purged')).toHaveLength(1);
  });

  it('a hidden photo keeps its files 90 days, then the sweep removes them (the row stays hidden)', async () => {
    const h = await hiddenPhoto(owner, 'Ntorq 125');
    const files = () =>
      [...storage.objects.keys()].filter((p) => p.startsWith(`vehicle-photo/${h.vehicleId}/`));
    await purgeDueVehiclePhotoFiles(ctx.db, [storage]);
    expect(files().length).toBeGreaterThan(0);
    await ctx.db
      .update(s.vehiclePhotos)
      .set({ hiddenAt: sql`now() - interval '91 days'` })
      .where(eq(s.vehiclePhotos.id, h.photoId));
    await purgeDueVehiclePhotoFiles(ctx.db, [storage]);
    expect(files()).toHaveLength(0);
    const [row] = await ctx.db.select().from(s.vehiclePhotos).where(eq(s.vehiclePhotos.id, h.photoId));
    expect(row?.status).toBe('hidden');
    expect(row?.filesPurgedAt).not.toBeNull();
  });

  it('a photo in a bucket this worker has no store for is skipped, not marked purged', async () => {
    const p = await person('12');
    const v = await vehicleOf(p, 'Access 125');
    await upload(p, v.id, await jpegWithGps());
    await retireUserVehiclePhotos(ctx.db, p.id, staff.id);
    const other: PhotoStorage = {
      bucket: 'some-other-bucket',
      put: (path, bytes) => storage.put(path, bytes),
      get: (path) => storage.get(path),
      remove: (path) => storage.remove(path),
      ensureBucket: () => storage.ensureBucket(),
    };
    const run = await purgeDueVehiclePhotoFiles(ctx.db, [other], {
      graceMinutes: -1,
    });
    expect(run.skipped).toBeGreaterThanOrEqual(1);
    const [row] = await ctx.db.select().from(s.vehiclePhotos).where(eq(s.vehiclePhotos.vehicleId, v.id));
    expect(row?.filesPurgedAt).toBeNull();
  });
});

describe('ship plan 2026-12-09', () => {
  it('own photos ship off by default, and the photo store never falls back to the shared photo bucket', async () => {
    const { OPERATIONAL_SETTINGS } = await import('@mechdost/shared/settings');
    expect(OPERATIONAL_SETTINGS['garage.own_photos_enabled'].default).toBe(false);
    const { vehiclePhotoStore } = await import('../src/routes/vehicle-photos');
    const deps = { db: ctx.db, vehiclePhotoStorage: null, photoStorage: storage } as unknown as AppDeps;
    expect(vehiclePhotoStore(deps)).toBeNull();
  });
});
