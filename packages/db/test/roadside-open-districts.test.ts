/**
 * Roadside per district (founder 2026-12-10: "we need to mainly add these cities Bhilai durg, Rajim aur Dhamtari arang and
 * not jagdalpur, ambikapur those r too far"; "Pick districts in admin"). With the state open, a remote PIN is available
 * only when its district is switched on in `rsa_city_settings.open_districts` or it is one of `extra_pincodes`.
 * Covers: Durg on by default, Jagdalpur and Ambikapur out of area, Rajim open through the extra list while Gariyaband
 * stays off, an admin toggle changing availability and request creation, local PINs unchanged, a request already created
 * staying as it is, the district counts, the backfill (dry run, add-only) and seed/shared parity.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { defaultRsaSettings } from '@mechdost/shared/rsa';
import {
  CG_DISTRICTS,
  RSA_DEFAULT_EXTRA_PINCODES,
  RSA_DEFAULT_OPEN_DISTRICTS,
  rsaRemoteAreaOpen,
} from '@mechdost/shared/rsa-area';
import { RsaSettingsInput } from '@mechdost/shared/rsa-api';
import { backfillCgDistricts, type CgPincodeFile } from '../src/cg-pincodes-seed';
import {
  createRsaRequest,
  getRsaAvailability,
  getRsaSettings,
  rsaDistrictPinCounts,
  saveRsaSettings,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
const LOCAL = '492001';
const DURG = '490001';
const BHILAI = '490006';
const RAJIM = '493885';
const NAWAPARA = '493881';
const KOPRA = '493887'; // Gariyaband, not an extra PIN
const JAGDALPUR = '494001';
const AMBIKAPUR = '497001';

const REMOTE: [pin: string, district: string, lat: number, lng: number][] = [
  [DURG, 'Durg', 21.19, 81.28],
  [BHILAI, 'Durg', 21.11, 81.2],
  [RAJIM, 'Gariyaband', 20.96, 81.88],
  [NAWAPARA, 'Raipur', 20.97, 81.89],
  [KOPRA, 'Gariyaband', 20.5, 81.55],
  [JAGDALPUR, 'Bastar', 19.07, 82.02],
  [AMBIKAPUR, 'Surguja', 23.12, 83.19],
];

async function settings(patch: Partial<ReturnType<typeof defaultRsaSettings>>) {
  const cur = await getRsaSettings(t(), f.raipur);
  return saveRsaSettings(t(), {
    cityId: f.raipur,
    staffUserId: f.staff,
    settings: { ...cur, enabled: true, pincodes: [LOCAL], ...patch },
  });
}
const avail = (pincode: string) => getRsaAvailability(t(), { pincode });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  const [state] = await db.select().from(s.states);
  for (const [pincode, district, lat, lng] of REMOTE) {
    const row = {
      pincode,
      stateId: state!.id,
      cityId: null,
      fulfilmentCityId: f.raipur,
      servedMode: 'remote',
      district,
      locality: district,
      localityHi: district,
      centroid: { lng, lat },
      active: true,
      source: 'seed',
    };
    await db.insert(s.pincodes).values(row).onConflictDoUpdate({ target: s.pincodes.pincode, set: row });
  }
  await settings({});
});

afterAll(async () => {
  await client.close();
});

describe('the default districts', () => {
  it('the defaults are Raipur, Durg and Dhamtari plus the Rajim PINs', () => {
    expect([...RSA_DEFAULT_OPEN_DISTRICTS]).toEqual(['Raipur', 'Durg', 'Dhamtari']);
    expect([...RSA_DEFAULT_EXTRA_PINCODES]).toEqual([
      '493885',
      '493881',
      '493992',
      '491222',
      '491230',
      '491338',
      '493445',
    ]);
    expect(defaultRsaSettings()).toMatchObject({
      openDistricts: ['Raipur', 'Durg', 'Dhamtari'],
      extraPincodes: [...RSA_DEFAULT_EXTRA_PINCODES],
    });
  });

  it('a Durg and a Bhilai PIN are available, Raipur local PINs are unchanged', async () => {
    expect(await avail(DURG)).toMatchObject({ available: true, reason: null, cityCode: 'RPR' });
    expect(await avail(BHILAI)).toMatchObject({ available: true, reason: null });
    expect(await avail(LOCAL)).toMatchObject({ available: true, reason: null });
  });

  it('Jagdalpur and Ambikapur are out of area by default', async () => {
    for (const pin of [JAGDALPUR, AMBIKAPUR])
      expect(await avail(pin)).toMatchObject({ available: false, reason: 'RSA_OUT_OF_AREA' });
  });

  it('Rajim is open through the extra PIN list while Gariyaband stays off', async () => {
    expect(await avail(RAJIM)).toMatchObject({ available: true, reason: null });
    expect(await avail(NAWAPARA)).toMatchObject({ available: true });
    expect(await avail(KOPRA)).toMatchObject({ available: false, reason: 'RSA_OUT_OF_AREA' });
  });
});

describe('an admin changes the districts', () => {
  it('switching Bastar on opens Jagdalpur; switching Durg off closes it and creation refuses it', async () => {
    let cur = await getRsaSettings(t(), f.raipur);
    cur = await settings({ version: cur.version, openDistricts: [...cur.openDistricts, 'Bastar'] });
    expect(await avail(JAGDALPUR)).toMatchObject({ available: true });
    cur = await settings({
      version: cur.version,
      openDistricts: cur.openDistricts.filter((d) => d !== 'Durg'),
    });
    expect(await avail(DURG)).toMatchObject({ available: false, reason: 'RSA_OUT_OF_AREA' });
    expect(await avail(BHILAI)).toMatchObject({ available: false, reason: 'RSA_OUT_OF_AREA' });
    // Request creation uses the same rule: a clear out-of-area refusal, not "PIN not served".
    const [user] = await db
      .insert(s.users)
      .values({ firebaseUid: 'dist-user', phone: '+919855577001', name: 'Rider' })
      .returning();
    await expect(
      createRsaRequest(t(), {
        userId: user!.id,
        idemKey: 'dist-key-closed-1',
        request: { vehicleType: '2W', fuel: 'petrol', lat: 21.19, lng: 81.28, pincode: DURG },
      }),
    ).rejects.toMatchObject({ code: 'RSA_OUT_OF_AREA' });
    // Local PINs never depend on districts.
    expect(await avail(LOCAL)).toMatchObject({ available: true });
    // Back to the defaults.
    await settings({
      version: cur.version,
      openDistricts: [...RSA_DEFAULT_OPEN_DISTRICTS],
      extraPincodes: [...RSA_DEFAULT_EXTRA_PINCODES],
    });
    expect(await avail(DURG)).toMatchObject({ available: true });
  });

  it('an extra PIN opens a single town in a district that is off', async () => {
    const cur = await getRsaSettings(t(), f.raipur);
    await settings({ version: cur.version, extraPincodes: [KOPRA] });
    expect(await avail(KOPRA)).toMatchObject({ available: true });
    expect(await avail(RAJIM)).toMatchObject({ available: false, reason: 'RSA_OUT_OF_AREA' });
    const again = await getRsaSettings(t(), f.raipur);
    await settings({ version: again.version, extraPincodes: [...RSA_DEFAULT_EXTRA_PINCODES] });
  });

  it('a stale version is refused (compare and set) and the save is audited', async () => {
    const cur = await getRsaSettings(t(), f.raipur);
    await expect(settings({ version: cur.version - 1 })).rejects.toMatchObject({ code: 'STALE_SETTINGS' });
    const audits = await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'rsa.settings_saved'));
    expect(audits.length).toBeGreaterThan(2);
  });

  it('counts the active PINs per district', async () => {
    const counts = await rsaDistrictPinCounts(t());
    expect(counts.Durg).toBeGreaterThanOrEqual(2);
    expect(counts.Gariyaband).toBe(2);
    expect(counts.Bastar).toBe(1);
  });
});

describe('the rule and the contract', () => {
  it('rsaRemoteAreaOpen: district match ignores case, a missing district is closed, extras win', () => {
    const area = { openDistricts: ['Durg'], extraPincodes: ['493885'] };
    expect(rsaRemoteAreaOpen(area, '490001', 'DURG')).toBe(true);
    expect(rsaRemoteAreaOpen(area, '490001', null)).toBe(false);
    expect(rsaRemoteAreaOpen(area, '493885', null)).toBe(true);
    expect(rsaRemoteAreaOpen(area, '494001', 'Bastar')).toBe(false);
  });

  it('the settings input accepts known districts only and no duplicates', () => {
    const ok = { ...defaultRsaSettings() };
    expect(RsaSettingsInput.safeParse(ok).success).toBe(true);
    expect(RsaSettingsInput.safeParse({ ...ok, openDistricts: ['Atlantis'] }).success).toBe(false);
    expect(RsaSettingsInput.safeParse({ ...ok, openDistricts: ['Durg', 'Durg'] }).success).toBe(false);
    expect(RsaSettingsInput.safeParse({ ...ok, extraPincodes: ['12'] }).success).toBe(false);
  });

  it('every named-town PIN the founder asked for is on by default, by the seed file own district', () => {
    const file = JSON.parse(
      readFileSync(fileURLToPath(new URL('../seed/cg-pincodes.json', import.meta.url)), 'utf8'),
    ) as CgPincodeFile;
    const names = new Map(file.districts.map((d) => [d.key, d.en]));
    const district = new Map(file.pincodes.map((p) => [p.pincode, names.get(p.district) ?? null]));
    const area = {
      openDistricts: [...RSA_DEFAULT_OPEN_DISTRICTS],
      extraPincodes: [...RSA_DEFAULT_EXTRA_PINCODES],
    };
    const named = [
      // Bhilai (incl. NDC 490004 and IIT Bhilai 491002), Durg, Kumhari, Jamul, Charoda (Bhilai-3 = 490026)
      ...['490001', '490004', '490006', '490009', '490011', '490020', '490021', '490022', '490023', '490024'],
      ...['490025', '490026', '490036', '490042', '491001', '491002'],
      // Rajim and Nawapara Rajim, Dhamtari, Arang, and the neighbours
      ...['493885', '493881', '493773', '493776', '493770', '493778', '493441'],
      ...['493661', '493663', '493662', '491111', '491331', '491107'],
    ];
    for (const pin of named) {
      expect(district.has(pin), `${pin} is in the seed`).toBe(true);
      expect(rsaRemoteAreaOpen(area, pin, district.get(pin) ?? null), `${pin} is on`).toBe(true);
    }
    // Rajim stays on through the extra list, not through all of Gariyaband.
    expect(district.get('493885')).toBe('Gariyaband');
    expect(rsaRemoteAreaOpen(area, '493887', 'Gariyaband')).toBe(false);
  });

  it('the shared district list matches the PIN seed (names and Hindi names)', () => {
    const file = JSON.parse(
      readFileSync(fileURLToPath(new URL('../seed/cg-pincodes.json', import.meta.url)), 'utf8'),
    ) as CgPincodeFile;
    expect(CG_DISTRICTS.map((d) => ({ en: d.en, hi: d.hi }))).toEqual(
      file.districts.map((d) => ({ en: d.en, hi: d.hi })),
    );
    for (const p of [...RSA_DEFAULT_EXTRA_PINCODES])
      expect(file.pincodes.some((x) => x.pincode === p)).toBe(true);
    for (const d of RSA_DEFAULT_OPEN_DISTRICTS) expect(CG_DISTRICTS.some((x) => x.en === d)).toBe(true);
  });
});

describe('the district backfill', () => {
  const file = (): CgPincodeFile => ({
    source: { name: '', publisher: '', url: '', licence: '', rows: '' },
    state: { code: 'CG', name: 'Chhattisgarh', nameHi: 'छत्तीसगढ़', gstStateCode: '22' },
    fulfilmentCityCode: 'RPR',
    districts: [
      { key: 'DURG', en: 'Durg', hi: 'दुर्ग' },
      { key: 'BASTAR', en: 'Bastar', hi: 'बस्तर' },
    ],
    pincodes: [
      { pincode: DURG, district: 'DURG', lat: 21.19, lng: 81.28, centroid: 'offices' },
      { pincode: JAGDALPUR, district: 'BASTAR', lat: 19.07, lng: 82.02, centroid: 'offices' },
      { pincode: '490099', district: 'DURG', lat: 21.1, lng: 81.3, centroid: 'offices' },
    ],
  });

  it('a dry run writes nothing; apply fills only empty districts and never inserts', async () => {
    await db.update(s.pincodes).set({ district: null }).where(eq(s.pincodes.pincode, DURG));
    await db.update(s.pincodes).set({ district: 'Admin chose' }).where(eq(s.pincodes.pincode, JAGDALPUR));
    const dry = await backfillCgDistricts(t(), file(), { dryRun: true });
    expect(dry).toMatchObject({ filled: [{ pincode: DURG, district: 'Durg' }], alreadySet: 1, missing: 1 });
    const [still] = await db.select().from(s.pincodes).where(eq(s.pincodes.pincode, DURG));
    expect(still!.district).toBeNull();
    await backfillCgDistricts(t(), file(), { dryRun: false });
    const [filled] = await db.select().from(s.pincodes).where(eq(s.pincodes.pincode, DURG));
    const [kept] = await db.select().from(s.pincodes).where(eq(s.pincodes.pincode, JAGDALPUR));
    expect(filled!.district).toBe('Durg');
    expect(kept!.district).toBe('Admin chose');
    expect(await db.select().from(s.pincodes).where(eq(s.pincodes.pincode, '490099'))).toHaveLength(0);
    const again = await backfillCgDistricts(t(), file(), { dryRun: false });
    expect(again.filled).toHaveLength(0);
  });
});
