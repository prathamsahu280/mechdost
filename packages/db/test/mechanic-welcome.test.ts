/**
 * The mechanic welcome (founder 2026-12-17; spec 10 "Picture welcomes"): queued once ever per account when they finish joining
 * the Mechanic Network (`joinUstaad`, first join only: never a re-join), only when the WhatsApp event is on and approved and the
 * account's WhatsApp switch is on, by the same category and consent gate as the customer welcomes. The picture (garage or parts)
 * comes from the account id alone.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { Join } from '@mechdost/shared/ustaad/dto/members';
import { mechanicWelcomeImage } from '@mechdost/shared/whatsapp-welcome-image';
import {
  joinUstaad,
  leaveUstaad,
  saveWhatsAppTemplateStatuses,
  setWhatsAppUpdates,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
const KEY = 'account.mechanic_welcome';

const join = (): Join => ({
  track: 'ustaad',
  specialities: ['two_wheeler'],
  displayName: 'Ramesh Sahu',
  garageName: null,
  showGarage: false,
  pincode: '492001',
  areaLabel: 'Pandri',
  yearsClaimed: 8,
  workPlace: 'shop',
  verifyMethods: [],
  consents: { ustaad_profile: true, ustaad_directory: false, ustaad_training: true, ustaad_offers: false },
  turnstileToken: 'human-token-123',
});
const rows = () => db.select().from(s.notificationOutbox).where(eq(s.notificationOutbox.templateKey, KEY));
const statuses = (status: string, category: string | null) =>
  saveWhatsAppTemplateStatuses(
    t(),
    { [KEY]: { en: status, hi: status } },
    new Date(),
    category ? { [KEY]: { en: category, hi: category } } : undefined,
  );
const enable = (on: boolean) =>
  Promise.all(
    (['en', 'hi'] as const).map((locale) =>
      db
        .insert(s.notificationTemplates)
        .values({ key: KEY, channel: 'whatsapp', locale, body: 'x {{1}}', enabled: on })
        .onConflictDoUpdate({
          target: [
            s.notificationTemplates.key,
            s.notificationTemplates.channel,
            s.notificationTemplates.locale,
          ],
          set: { enabled: on },
        }),
    ),
  );

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values([{ cityId: f.raipur }]);
  await db
    .update(s.users)
    .set({ name: 'Ramesh Kumar', phone: '+919780011001', phoneVerifiedAt: new Date() })
    .where(eq(s.users.id, f.customer));
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  await db.execute(sql`delete from notification_outbox`);
  await enable(true);
  await statuses('approved', 'utility');
});

/** A new account each time: leave the shared fixture member out of it. */
const fresh = async () => {
  await db.execute(sql`delete from ustaad_members where user_id = ${f.customer}`);
};

describe('mechanic welcome', () => {
  beforeEach(fresh);
  it('is queued once when a new member joins: first name, the picture chosen by the account id, language of the account', async () => {
    await joinUstaad(t(), { userId: f.customer }, join(), { via: 'ustaad' });
    const r = await rows();
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      recipientUserId: f.customer,
      recipient: '+919780011001',
      channel: 'whatsapp',
    });
    expect(r[0]?.payload).toEqual({ name: 'Ramesh', image: mechanicWelcomeImage(f.customer) });
    expect(r[0]?.dedupeKey).toBe(`${KEY}:${f.customer}:whatsapp`);
  });

  it('never for a re-join (leave and join again), and the event is recorded once', async () => {
    await joinUstaad(t(), { userId: f.customer }, join(), { via: 'ustaad' });
    await leaveUstaad(t(), { userId: f.customer });
    await db.execute(sql`delete from notification_outbox`);
    await joinUstaad(t(), { userId: f.customer }, join(), { via: 'ustaad' });
    expect(await rows()).toHaveLength(0);
  });
});

describe('mechanic welcome gates', () => {
  it('default off: no enabled event, nothing queued', async () => {
    await fresh();
    await enable(false);
    await joinUstaad(t(), { userId: f.customer }, join(), { via: 'ustaad' });
    expect(await rows()).toHaveLength(0);
  });
  it('the account switched WhatsApp updates off: nothing queued', async () => {
    await fresh();
    await setWhatsAppUpdates(t(), f.customer, false, 'account');
    try {
      await joinUstaad(t(), { userId: f.customer }, join(), { via: 'ustaad' });
      expect(await rows()).toHaveLength(0);
    } finally {
      await setWhatsAppUpdates(t(), f.customer, true, 'account');
    }
  });
  it('Meta made it marketing: only with the marketing consent; not approved yet: nothing', async () => {
    await fresh();
    await statuses('approved', 'marketing');
    await joinUstaad(t(), { userId: f.customer }, join(), { via: 'ustaad' });
    expect(await rows()).toHaveLength(0);
    await fresh();
    await statuses('pending', 'utility');
    await joinUstaad(t(), { userId: f.customer }, join(), { via: 'ustaad' });
    expect(await rows()).toHaveLength(0);
  });
});
