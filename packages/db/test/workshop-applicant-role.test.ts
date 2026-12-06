/**
 * Workshop application "Are you the workshop's owner or manager?" (founder 2026-12-06, migration 0145): the answer is a
 * code on `partner_applications.applicant_role`, only `owner` or `manager`, only on a workshop (`garage`) application,
 * null on older rows. Staff read it on the application detail.
 */
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { loadKeyring } from '../src/crypto';
import { getApplication, type Tx } from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let n = 0;

const KEYRING = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: randomBytes(32).toString('base64'),
});

const pgCode = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (err) {
    const e = err as { code?: string; cause?: { code?: string } };
    return e.cause?.code ?? e.code ?? 'error';
  }
};

const app = (kind: string, applicantRole: string | null) => {
  n += 1;
  return {
    code: `PA-RPR-2026-WSROL${String(n)}`,
    kind,
    name: 'Ravi Sahu',
    phone: '+919876543210',
    pincode: '492001',
    details: 'Two-wheeler workshop on GE Road with four bays.',
    applicantRole,
    consentAt: new Date(),
  };
};

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  const [city] = await db
    .insert(s.cities)
    .values({ stateId: state.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  if (!city) throw new Error('city');
  await db.insert(s.pincodes).values({ pincode: '492001', stateId: state.id, cityId: city.id });
});

afterAll(async () => {
  await client.close();
});

describe('partner_applications.applicant_role', () => {
  it('takes owner or manager on a workshop application, and null (older rows)', async () => {
    expect(await pgCode(db.insert(s.partnerApplications).values(app('garage', 'owner')))).toBe('ok');
    expect(await pgCode(db.insert(s.partnerApplications).values(app('garage', 'manager')))).toBe('ok');
    expect(await pgCode(db.insert(s.partnerApplications).values(app('garage', null)))).toBe('ok');
  });

  it('refuses any other value and any other kind (CHECK)', async () => {
    for (const bad of ['Owner', 'staff', 'mechanic', ''])
      expect(await pgCode(db.insert(s.partnerApplications).values(app('garage', bad))), bad).toBe('23514');
    expect(await pgCode(db.insert(s.partnerApplications).values(app('mechanic', 'owner')))).toBe('23514');
  });

  it('staff see the answer on the application detail; null when it was never asked', async () => {
    const owner = app('garage', 'manager');
    await db.insert(s.partnerApplications).values(owner);
    expect((await getApplication(t(), { all: true }, owner.code, KEYRING)).applicantRole).toBe('manager');
    const old = app('garage', null);
    await db.insert(s.partnerApplications).values(old);
    expect((await getApplication(t(), { all: true }, old.code, KEYRING)).applicantRole).toBeNull();
    const [row] = await db
      .select({ role: s.partnerApplications.applicantRole })
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.code, owner.code));
    expect(row?.role).toBe('manager');
  });
});
