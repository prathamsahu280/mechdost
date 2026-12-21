/**
 * Mechanic self-serve application against the real constraints (live bug 2026-12-09: the optional note left `details`
 * null and `partner_applications_details_for_others` answered 23514, so no mechanic could ever apply). Every value the
 * web form can send is inserted: each speciality, each radius, years 0 and 60, note empty or present, the founder's
 * own payload.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { MECHANIC_SERVICE_RADII_KM } from '@mechdost/shared/partner-codes';
import {
  USTAAD_SPECIALITY_CODES,
  USTAAD_SEGMENT_CODES,
  USTAAD_WORK_CODES,
} from '@mechdost/shared/ustaad/codes';
import { submitMechanicApplication, type Tx } from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let n = 0;

async function user(): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `mapply-${String(n)}`,
      phone: `+9198400${String(n).padStart(5, '0')}`,
      name: `Mistri ${String(n)}`,
      phoneVerifiedAt: new Date(),
    })
    .returning({ id: s.users.id });
  return u!.id;
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedServiceFixture(db);
});
afterAll(async () => {
  await client.close();
});

const base = { name: 'Raju Sahu', pincode: '492004', yearsClaimed: 14, serviceRadiusKm: 2 };

describe('submitMechanicApplication accepts everything the form can send', () => {
  it('the founder payload, note empty and note "Nothing"', async () => {
    const specialities = ['two_wheeler', 'engine', 'electrical', 'suspension_brakes'];
    const a = await submitMechanicApplication(t(), { userId: await user(), ...base, specialities });
    expect(a.status).toBe('new');
    const b = await submitMechanicApplication(t(), {
      userId: await user(),
      ...base,
      specialities,
      note: 'Nothing',
    });
    expect(b.status).toBe('new');
  });

  it('every speciality code, alone with a partner of the other group', async () => {
    for (const code of USTAAD_SPECIALITY_CODES) {
      const isSeg = (USTAAD_SEGMENT_CODES as readonly string[]).includes(code);
      const specialities = isSeg ? [code, USTAAD_WORK_CODES[0]] : [USTAAD_SEGMENT_CODES[0], code];
      await submitMechanicApplication(t(), { userId: await user(), ...base, specialities });
    }
  });

  it('every radius, years 0 and 60, note empty and present', async () => {
    for (const km of MECHANIC_SERVICE_RADII_KM)
      for (const yearsClaimed of [0, 60])
        for (const note of [undefined, 'Near the bus stand'])
          await submitMechanicApplication(t(), {
            userId: await user(),
            ...base,
            yearsClaimed,
            serviceRadiusKm: km,
            specialities: ['car_suv', 'ac'],
            note,
          });
  });

  it('the maximum of twelve specialities', async () => {
    const specialities = [...USTAAD_SEGMENT_CODES, ...USTAAD_WORK_CODES].slice(0, 12);
    const r = await submitMechanicApplication(t(), { userId: await user(), ...base, specialities });
    const [row] = await db.select().from(s.partnerApplications).where(eq(s.partnerApplications.code, r.code));
    expect(row?.specialities).toHaveLength(12);
  });
});

describe('the PIN is plain input for a mechanic (founder 2026-12-10)', () => {
  const specialities = ['two_wheeler', 'engine'];
  const cityCodeOf = async (code: string): Promise<string | undefined> =>
    (
      await db
        .select({ code: s.partnerApplications.code })
        .from(s.partnerApplications)
        .where(eq(s.partnerApplications.code, code))
    )[0]?.code.split('-')[1];

  it('an inactive Raipur PIN is accepted and belongs to RPR', async () => {
    const [raipur] = await db.select().from(s.cities).where(eq(s.cities.code, 'RPR'));
    await db
      .update(s.pincodes)
      .set({ active: false, inactiveReason: 'no_partners' })
      .where(eq(s.pincodes.pincode, '492009'));
    const a = await submitMechanicApplication(t(), {
      userId: await user(),
      ...base,
      pincode: '492009',
      specialities,
    });
    expect(a.status).toBe('new');
    expect(raipur).toBeDefined();
    expect(await cityCodeOf(a.code)).toBe('RPR');
  });

  it('a Chhattisgarh PIN missing from the table is accepted and belongs to RPR', async () => {
    const a = await submitMechanicApplication(t(), {
      userId: await user(),
      ...base,
      pincode: '495999',
      specialities,
    });
    expect(await cityCodeOf(a.code)).toBe('RPR');
  });

  it('keeps the areas served, deduped; a PIN outside Chhattisgarh in the list is refused', async () => {
    const a = await submitMechanicApplication(t(), {
      userId: await user(),
      ...base,
      specialities,
      servicePincodes: ['492001', '492004', '492001'],
    });
    const [row] = await db.select().from(s.partnerApplications).where(eq(s.partnerApplications.code, a.code));
    expect(row?.servicePincodes).toEqual(['492001', '492004']);
    await expect(
      submitMechanicApplication(t(), {
        userId: await user(),
        ...base,
        specialities,
        servicePincodes: ['110001'],
      }),
    ).rejects.toMatchObject({ code: 'PINCODE_OUTSIDE_REGION' });
  });

  it('a PIN outside Chhattisgarh is refused with PINCODE_OUTSIDE_REGION', async () => {
    await expect(
      submitMechanicApplication(t(), { userId: await user(), ...base, pincode: '110001', specialities }),
    ).rejects.toMatchObject({ code: 'PINCODE_OUTSIDE_REGION' });
  });
});
