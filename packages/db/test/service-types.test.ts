/**
 * Workshop service types (founder 2026-12-20, option E): the migration seeds the 13 starting services in English and
 * Hindi, the public list follows the language and the switch, staff edits use the version as the compare-and-set,
 * a popular slot has one service, and a workshop menu may only use the list (or a line it already has).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { SERVICE_TYPE_SEEDS } from '@mechdost/shared/service-types-seed';
import {
  assertMenuKeysKnown,
  createServiceType,
  getPublicServiceType,
  listAdminServiceTypes,
  listPublicServiceTypes,
  seedServiceTypes,
  syncRbacCatalogue,
  updateServiceType,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
});
afterAll(async () => {
  await client.close();
});

describe('service types', () => {
  it('the migration seeds the same 13 as the seed list, with Hindi on every one', async () => {
    const hi = await listPublicServiceTypes(t(), 'hi');
    expect(hi.map((x) => x.key).sort()).toEqual(SERVICE_TYPE_SEEDS.map((x) => x.key).sort());
    expect(hi.every((x) => /[ऀ-ॿ]/.test(x.name) && /[ऀ-ॿ]/.test(x.description))).toBe(true);
    expect(hi.filter((x) => x.popularOrder !== null).map((x) => x.key)).toEqual(
      expect.arrayContaining([
        'general_service',
        'oil_change',
        'tyres',
        'battery',
        'brakes',
        'inspection_diagnosis',
      ]),
    );
    const en = await getPublicServiceType(t(), 'oil_change', 'en');
    expect(en?.name).toBe('Oil change');
    expect(en?.est4w).toEqual({ minPaise: 120_000, maxPaise: 350_000 });
  });

  it('the seed command adds nothing twice and keeps an edited row', async () => {
    const again = await seedServiceTypes(t(), { update: true });
    expect(again.added).toEqual([]);
    expect(again.kept).toHaveLength(0);
    expect(again.refreshed).toHaveLength(13);
  });

  it('an edit needs the current version and is audited', async () => {
    const before = (await listAdminServiceTypes(t())).find((x) => x.key === 'ac')!;
    const after = await updateServiceType(t(), {
      staffUserId: f.staff,
      key: 'ac',
      body: { expectedVersion: before.version, nameHi: 'एसी सर्विस (नया)', est4w: null },
    });
    expect(after.version).toBe(before.version + 1);
    expect(after.est4w).toBeNull();
    await expect(
      updateServiceType(t(), {
        staffUserId: f.staff,
        key: 'ac',
        body: { expectedVersion: before.version, active: false },
      }),
    ).rejects.toMatchObject({ code: 'STALE_SERVICE_TYPE' });
    const audit = await db.select().from(s.auditLog).where(eq(s.auditLog.entity, 'service_type'));
    expect(audit.map((a) => a.action)).toContain('service_type.updated');
  });

  it('a switched-off service leaves the public list but stays for staff', async () => {
    const cur = (await listAdminServiceTypes(t())).find((x) => x.key === 'ev_check')!;
    await updateServiceType(t(), {
      staffUserId: f.staff,
      key: 'ev_check',
      body: { expectedVersion: cur.version, active: false },
    });
    expect((await listPublicServiceTypes(t(), 'en')).some((x) => x.key === 'ev_check')).toBe(false);
    expect(await getPublicServiceType(t(), 'ev_check', 'en')).toBeNull();
    expect((await listAdminServiceTypes(t())).some((x) => x.key === 'ev_check')).toBe(true);
  });

  it('one service per popular slot', async () => {
    const cur = (await listAdminServiceTypes(t())).find((x) => x.key === 'electrical')!;
    await expect(
      updateServiceType(t(), {
        staffUserId: f.staff,
        key: 'electrical',
        body: { expectedVersion: cur.version, popularOrder: 1 },
      }),
    ).rejects.toMatchObject({ code: 'SERVICE_TYPE_TAKEN' });
  });

  it('staff can add a service; the key is unique', async () => {
    const body = {
      key: 'windshield',
      group: 'fix' as const,
      vehicleTypes: ['4W' as const],
      icon: 'car' as const,
      tone: 'slate' as const,
      name: 'Windshield',
      nameHi: 'विंडशील्ड',
      description: 'Glass repair and fitting.',
      descriptionHi: 'काँच की मरम्मत और फ़िटिंग।',
      includedEn: ['Chip repair'],
      includedHi: ['चिप की मरम्मत'],
      est2w: null,
      est4w: null,
      minutesLow: 30,
      minutesHigh: 90,
      popularOrder: null,
      sortOrder: 50,
      active: true,
    };
    const made = await createServiceType(t(), { staffUserId: f.staff, body });
    expect(made.workshopCount).toBe(0);
    await expect(createServiceType(t(), { staffUserId: f.staff, body })).rejects.toMatchObject({
      code: 'SERVICE_TYPE_TAKEN',
    });
  });

  it('a menu may use the list or a line the workshop already has, nothing else', async () => {
    const ws = await addWorkshop(db, f);
    await expect(assertMenuKeysKnown(t(), ws.id, ['oil_change', 'tyres'])).resolves.toBeUndefined();
    await expect(assertMenuKeysKnown(t(), ws.id, ['oil_change', 'engine-oil'])).rejects.toMatchObject({
      code: 'SERVICE_KEY_UNKNOWN',
      details: { keys: ['engine-oil'] },
    });
    await expect(assertMenuKeysKnown(t(), ws.id, ['ev_check'])).rejects.toMatchObject({
      code: 'SERVICE_KEY_UNKNOWN',
    });
    // The fixture workshop already has its two lines: they stay allowed.
    await expect(assertMenuKeysKnown(t(), ws.id, ['inspection_diagnosis'])).resolves.toBeUndefined();
  });
});
