/**
 * "Optional in the form, NOT NULL or CHECK in the database" (live bug 2026-12-09, mechanic application): every public
 * application path inserts with only its REQUIRED answers, so an optional field left empty can never reach a constraint.
 * Mechanic: mechanic-application-submit.test.ts. Seller, delivery agent, trade and fleet: here.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SellerApplicationSchema } from '@mechdost/shared/partners';
import { FleetApplicationSchema, TradeApplicationSchema } from '@mechdost/shared/business-applications';
import { loadKeyring } from '../src/crypto';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  submitAgentApplication,
  submitFleetApplication,
  submitSellerApplication,
  submitTradeApplication,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: randomBytes(32).toString('base64'),
});

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
});
afterAll(async () => {
  await client.close();
});

describe('applications with only the required answers', () => {
  it('seller: no Hindi shop name, no landmark', async () => {
    const application = SellerApplicationSchema.parse({
      name: 'Ravi Sahu',
      phone: '+919876543299',
      email: 'ravi-min@example.com',
      businessName: 'Sahu Auto Parts',
      shopName: 'Sahu Auto Parts',
      gstStatus: 'registered',
      gstNumber: '27AAPFU0939F1ZV',
      addressLine: 'Shop 4, GE Road, Pandri',
      pincode: '492004',
      location: { lat: 21.25, lng: 81.65, accuracyM: 12, source: 'gps' },
      productSlugs: ['castrol-activ-4t-20w40-900ml'],
      consent: true,
    });
    const r = await submitSellerApplication(t(), { application, source: 'public', keyring });
    expect(r.status).toBe('new');
  });

  it('delivery agent: no email, no language', async () => {
    await submitAgentApplication(t(), {
      name: 'Sunil Verma',
      phone: '+919811119999',
      cityCode: 'RPR',
      vehicleType: 'scooter',
    });
    const rows = await db.select().from(s.partnerApplications);
    expect(rows.some((r) => r.kind === 'delivery_agent' && r.phone === '+919811119999')).toBe(true);
  });

  it('trade: no GSTIN', async () => {
    const [u] = await db
      .insert(s.users)
      .values({
        firebaseUid: 'fb-min-trade',
        name: 'Ravi',
        phone: '+919876543288',
        email: 'min-trade@example.com',
      })
      .returning();
    const application = TradeApplicationSchema.parse({
      businessName: 'Sahu Motors',
      businessType: 'garage',
      pincode: '492004',
      spendBand: '25k_to_1l',
      categories: ['lubricants'],
      consent: true,
    });
    const r = await submitTradeApplication(t(), { userId: u?.id ?? '', application });
    expect(r.status).toBe('new');
  });

  it('fleet: no note, signed out', async () => {
    const application = FleetApplicationSchema.parse({
      companyName: 'Raipur Cabs',
      fleet: { w2: 0, w3: 0, w4: 10 },
      pincode: '492004',
      contactName: 'Asha Verma',
      phone: '+919876543277',
      email: 'asha-min@example.com',
      needs: ['monthly_billing'],
      consent: true,
    });
    const r = await submitFleetApplication(t(), { userId: null, application });
    expect(r.status).toBe('new');
  });
});
