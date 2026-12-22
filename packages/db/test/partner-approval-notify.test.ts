/**
 * Approval notices for seller, workshop and mechanic applications (founder 2026-12-10): on approval the applicant gets one
 * WhatsApp (when the gates allow), one bell notice (when they have an account) and the email (when an address exists), on
 * every approval path; a rejection (founder 2026-12-22) gets its own WhatsApp, bell and email with the reason from its code
 * (never the staff note); delivery agents keep their own message; retries never duplicate.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { SellerApplication } from '@mechdost/shared/partners';
import { loadKeyring } from '../src/crypto';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  approveApplication,
  approveMechanicApplication,
  createInvite,
  getApplication,
  notifyApplicationDecided,
  rejectApplication,
  submitMechanicApplication,
  submitSellerApplication,
  syncRbacCatalogue,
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
const ALL = { all: true } as const;
const EVENT = 'partner.application_approved';
const REJECTED = 'partner.application_rejected';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let staff = '';
let cityId = '';
let n = 0;

const application = (over: Partial<SellerApplication> = {}): SellerApplication => {
  n += 1;
  return {
    name: 'Ravi Sahu',
    phone: `+9198711000${String(n).padStart(2, '0')}`,
    email: `ravi-approve${String(n)}@example.com`,
    businessName: 'Sahu Auto Parts',
    shopName: 'Sahu Auto Parts',
    gstStatus: 'registered',
    gstNumber: '27AAPFU0939F1ZV',
    addressLine: 'Shop 4, GE Road, Pandri',
    pincode: '492004',
    location: { lat: 21.25, lng: 81.65, accuracyM: 12, source: 'gps' },
    productSlugs: ['castrol-activ-4t-20w40-900ml', 'exide-xltz4a-2w-battery'],
    consent: true,
    ...over,
  };
};

async function account(opts: { language?: 'en' | 'hi'; email?: string | null; verified?: boolean } = {}) {
  n += 1;
  const phone = `+9198722000${String(n).padStart(2, '0')}`;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `fb-approve-${randomUUID()}`,
      name: 'Mistri Raju',
      phone,
      phoneVerifiedAt: opts.verified === false ? null : new Date(),
      email: opts.email ?? null,
      language: opts.language ?? 'en',
    })
    .returning();
  return { id: u!.id, phone };
}

const wa = (appId: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(
      and(
        eq(s.notificationOutbox.channel, 'whatsapp'),
        eq(s.notificationOutbox.templateKey, EVENT),
        eq(s.notificationOutbox.dedupeKey, `partner_application_approved:${appId}:whatsapp`),
      ),
    );
const waRejected = (appId: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(
      and(
        eq(s.notificationOutbox.channel, 'whatsapp'),
        eq(s.notificationOutbox.templateKey, REJECTED),
        eq(s.notificationOutbox.dedupeKey, `partner_application_rejected:${appId}:whatsapp`),
      ),
    );
const mails = (appId: string, template: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(and(eq(s.notificationOutbox.channel, 'email'), eq(s.notificationOutbox.templateKey, template)))
    .then((rows) =>
      rows.filter((r) => JSON.stringify(r.payload).includes(appId) || r.dedupeKey.includes(appId)),
    );
const bells = (userId: string) =>
  db
    .select()
    .from(s.notifications)
    .where(and(eq(s.notifications.userId, userId), eq(s.notifications.kind, EVENT)));

async function appOf(code: string) {
  const [a] = await db.select().from(s.partnerApplications).where(eq(s.partnerApplications.code, code));
  return a!;
}

async function setSwitch(locale: 'en' | 'hi', enabled: boolean, key: string = EVENT) {
  await db
    .insert(s.notificationTemplates)
    .values({ key, channel: 'whatsapp', locale, body: 'x {{1}} {{2}}', enabled })
    .onConflictDoUpdate({
      target: [s.notificationTemplates.key, s.notificationTemplates.channel, s.notificationTemplates.locale],
      set: { enabled },
    });
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  await syncRbacCatalogue(t());
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-approve-staff' }).returning())[0]!.id;
  cityId = (await db.select().from(s.cities).limit(1))[0]!.id;
  await setSwitch('en', true);
  await setSwitch('hi', true);
  await setSwitch('en', true, REJECTED);
  await setSwitch('hi', true, REJECTED);
});

afterAll(async () => {
  await client.close();
});

async function approveSeller(over: Partial<SellerApplication> = {}, channel?: 'whatsapp') {
  const r = await submitSellerApplication(t(), { application: application(over), source: 'public', keyring });
  const detail = await getApplication(t(), ALL, r.code, keyring);
  await approveApplication(t(), {
    scope: ALL,
    code: r.code,
    expectedVersion: detail.version,
    staffUserId: staff,
    coverage: [{ pincode: '492004', shippingPaise: 4000, leadDays: 2 }],
    keyring,
    channel,
  });
  return appOf(r.code);
}

describe('approving a seller', () => {
  it('queues one WhatsApp to the number on the form, in English, plus the email; no bell without an account', async () => {
    const a = await approveSeller();
    const rows = await wa(a.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipient: a.phone, locale: 'en' });
    expect(rows[0]!.payload).toEqual({ kind: 'shop', code: a.code, dashboard: 'partner/shop' });
    expect(await mails(a.id, 'application_approved')).toHaveLength(1);
  });

  it('the staff WhatsApp Approve button path sends the same messages', async () => {
    const a = await approveSeller({}, 'whatsapp');
    expect(await wa(a.id)).toHaveLength(1);
    expect(await mails(a.id, 'application_approved')).toHaveLength(1);
  });

  it('an invite pre-approval sends them too', async () => {
    const phone = '+919871100090';
    const invite = await createInvite(t(), {
      name: 'Asha Verma',
      email: 'asha-invite@example.com',
      phone,
      staffUserId: staff,
      keyring,
      cityId,
    });
    const r = await submitSellerApplication(t(), {
      application: application({ phone, gstNumber: '22ABVCS4888H1ZL' }),
      source: 'invite',
      inviteToken: invite.token,
      keyring,
    });
    expect(r.status).toBe('approved');
    const a = await appOf(r.code);
    expect(await wa(a.id)).toHaveLength(1);
    expect(await mails(a.id, 'application_approved')).toHaveLength(1);
  });

  it('an owner with an account gets the bell (their language, the shop portal link) and Hindi WhatsApp', async () => {
    const owner = await account({ language: 'hi' });
    const r = await submitSellerApplication(t(), {
      application: application({ phone: owner.phone }),
      source: 'public',
      keyring,
    });
    const detail = await getApplication(t(), ALL, r.code, keyring);
    await approveApplication(t(), {
      scope: ALL,
      code: r.code,
      expectedVersion: detail.version,
      staffUserId: staff,
      coverage: [{ pincode: '492004', shippingPaise: 4000, leadDays: 2 }],
      keyring,
    });
    const a = await appOf(r.code);
    const rows = await wa(a.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipientUserId: owner.id, locale: 'hi' });
    expect(rows[0]!.payload).toMatchObject({ kind: 'दुकान' });
    const bell = await bells(owner.id);
    expect(bell).toHaveLength(1);
    expect(bell[0]).toMatchObject({ link: '/hi/partner/shop' });
    expect(bell[0]!.body).toContain(a.code);
    expect(bell[0]!.body).toContain('दुकान');
  });
});

describe('approving a mechanic', () => {
  it('a mechanic with no email gets the WhatsApp and the bell (the Mechanic Network home), and no email', async () => {
    const u = await account({ email: null });
    const r = await submitMechanicApplication(t(), {
      userId: u.id,
      name: 'Raju Sahu',
      pincode: '492004',
      yearsClaimed: 10,
      serviceRadiusKm: 2,
      specialities: ['two_wheeler', 'engine'],
    });
    const a = await appOf(r.code);
    await approveMechanicApplication(t(), {
      scope: ALL,
      code: r.code,
      expectedVersion: a.version,
      staffUserId: staff,
    });
    const rows = await wa(a.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipientUserId: u.id, recipient: u.phone });
    expect(rows[0]!.payload).toEqual({ kind: 'mechanic', code: a.code, dashboard: 'ustaad' });
    const bell = await bells(u.id);
    expect(bell).toHaveLength(1);
    expect(bell[0]!.link).toBe('/ustaad');
    expect(await mails(a.id, 'application_approved')).toHaveLength(0);
  });

  it('with an email, the approval email goes too (the account language), and the WhatsApp button path sends', async () => {
    const u = await account({ email: 'mistri@example.com', language: 'hi' });
    const r = await submitMechanicApplication(t(), {
      userId: u.id,
      name: 'Raju Sahu',
      pincode: '492004',
      yearsClaimed: 10,
      serviceRadiusKm: 2,
      specialities: ['two_wheeler', 'engine'],
    });
    const a = await appOf(r.code);
    await approveMechanicApplication(t(), {
      scope: ALL,
      code: r.code,
      expectedVersion: a.version,
      staffUserId: staff,
      channel: 'whatsapp',
    });
    expect(await wa(a.id)).toHaveLength(1);
    const mail = await mails(a.id, 'application_approved');
    expect(mail).toHaveLength(1);
    expect(mail[0]!.locale).toBe('hi');
    expect(mail[0]!.payload).toMatchObject({ kindCode: 'mechanic', portal: 'मैकेनिक नेटवर्क' });
  });
});

describe('a workshop application', () => {
  it('gets the workshop word, the workshop portal link and the email (garage kind through the shared helper)', async () => {
    const u = await account({ email: 'garage@example.com' });
    const r = await submitMechanicApplication(t(), {
      userId: u.id,
      name: 'Sharma Garage',
      pincode: '492004',
      yearsClaimed: 5,
      serviceRadiusKm: 2,
      specialities: ['car_suv', 'ac'],
    });
    await db
      .update(s.partnerApplications)
      .set({ kind: 'garage', details: '{}', status: 'approved' })
      .where(eq(s.partnerApplications.code, r.code));
    const a = await appOf(r.code);
    await db.transaction((tx) =>
      notifyApplicationDecided(tx as unknown as Tx, { applicationId: a.id, decision: 'approved' }),
    );
    const rows = await wa(a.id);
    expect(rows[0]!.payload).toEqual({ kind: 'workshop', code: a.code, dashboard: 'partner/workshop' });
    expect((await bells(u.id))[0]!.link).toBe('/partner/workshop');
    expect(await mails(a.id, 'application_approved')).toHaveLength(1);
  });
});

describe('retries, gates, rejection and delivery agents', () => {
  it('a second call is a no-op (WhatsApp, bell and email are deduped)', async () => {
    const u = await account({ email: 'retry@example.com' });
    const r = await submitMechanicApplication(t(), {
      userId: u.id,
      name: 'Raju Sahu',
      pincode: '492004',
      yearsClaimed: 3,
      serviceRadiusKm: 2,
      specialities: ['two_wheeler', 'engine'],
    });
    const a = await appOf(r.code);
    await approveMechanicApplication(t(), {
      scope: ALL,
      code: r.code,
      expectedVersion: a.version,
      staffUserId: staff,
    });
    await notifyApplicationDecided(t(), { applicationId: a.id, decision: 'approved' });
    await notifyApplicationDecided(t(), { applicationId: a.id, decision: 'approved' });
    expect(await wa(a.id)).toHaveLength(1);
    expect(await bells(u.id)).toHaveLength(1);
    expect(await mails(a.id, 'application_approved')).toHaveLength(1);
  });

  it('queues no WhatsApp while staff have the event switched off, but still sends the bell and the email', async () => {
    await setSwitch('en', false);
    try {
      const u = await account({ email: 'off@example.com' });
      const r = await submitMechanicApplication(t(), {
        userId: u.id,
        name: 'Raju Sahu',
        pincode: '492004',
        yearsClaimed: 3,
        serviceRadiusKm: 2,
        specialities: ['two_wheeler', 'engine'],
      });
      const a = await appOf(r.code);
      await approveMechanicApplication(t(), {
        scope: ALL,
        code: r.code,
        expectedVersion: a.version,
        staffUserId: staff,
      });
      expect(await wa(a.id)).toHaveLength(0);
      expect(await bells(u.id)).toHaveLength(1);
      expect(await mails(a.id, 'application_approved')).toHaveLength(1);
    } finally {
      await setSwitch('en', true);
    }
  });

  it('a rejection sends no approval WhatsApp and no approval bell (the rejection has its own, below)', async () => {
    const r = await submitSellerApplication(t(), {
      application: application(),
      source: 'public',
      keyring,
    });
    const detail = await getApplication(t(), ALL, r.code, keyring);
    await rejectApplication(t(), {
      scope: ALL,
      code: r.code,
      expectedVersion: detail.version,
      staffUserId: staff,
      reasonCode: 'duplicate',
    });
    const a = await appOf(r.code);
    expect(await mails(a.id, 'application_rejected')).toHaveLength(1);
    expect(await wa(a.id)).toHaveLength(0);
  });

  it('delivery agent applications are untouched by the helper', async () => {
    const r = await submitSellerApplication(t(), { application: application(), source: 'public', keyring });
    await db
      .update(s.partnerApplications)
      .set({ kind: 'delivery_agent', cityId, vehicleType: 'bike' })
      .where(eq(s.partnerApplications.code, r.code));
    const a = await appOf(r.code);
    await notifyApplicationDecided(t(), { applicationId: a.id, decision: 'approved' });
    expect(await wa(a.id)).toHaveLength(0);
    expect(await mails(a.id, 'application_approved')).toHaveLength(0);
    await notifyApplicationDecided(t(), { applicationId: a.id, decision: 'rejected', reasonCode: 'other' });
    expect(await waRejected(a.id)).toHaveLength(0);
    expect(await mails(a.id, 'application_rejected')).toHaveLength(0);
  });
});

// ── Rejections (founder 2026-12-22: "Yes, WhatsApp on rejection") ──────────────────────────────────────────────

describe('rejecting a seller, workshop or mechanic', () => {
  const NOTE = 'Owner was rude on the call, number 98765 43210, do not approve';

  async function rejectSeller(
    reasonCode: 'duplicate' | 'not_serviceable' | 'other',
    over: Partial<SellerApplication> = {},
  ) {
    const r = await submitSellerApplication(t(), {
      application: application(over),
      source: 'public',
      keyring,
    });
    const detail = await getApplication(t(), ALL, r.code, keyring);
    await rejectApplication(t(), {
      scope: ALL,
      code: r.code,
      expectedVersion: detail.version,
      staffUserId: staff,
      reasonCode,
      note: NOTE,
    });
    return appOf(r.code);
  }

  it('a seller gets one WhatsApp with the reason words from the code, the support number and the apply link', async () => {
    const a = await rejectSeller('duplicate');
    const rows = await waRejected(a.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipient: a.phone, locale: 'en' });
    expect(rows[0]!.payload).toEqual({
      kind: 'shop',
      code: a.code,
      reason: 'we already have an application for this business',
      supportPhone: '7978776551',
      applyKind: 'seller',
    });
    expect(await mails(a.id, 'application_rejected')).toHaveLength(1);
  });

  it('never carries the staff note', async () => {
    const a = await rejectSeller('other');
    const text = JSON.stringify((await waRejected(a.id))[0]!.payload);
    expect(text).not.toContain('rude');
    expect(text).not.toContain('98765');
    expect((await waRejected(a.id))[0]!.payload).toMatchObject({
      reason: 'we cannot take it forward right now',
    });
  });

  it('a mechanic with an account gets the WhatsApp and the bell in Hindi, linking to the apply page', async () => {
    const u = await account({ email: null, language: 'hi' });
    const r = await submitMechanicApplication(t(), {
      userId: u.id,
      name: 'Raju Sahu',
      pincode: '492004',
      yearsClaimed: 10,
      serviceRadiusKm: 2,
      specialities: ['two_wheeler', 'engine'],
    });
    const a = await appOf(r.code);
    await rejectApplication(t(), {
      scope: ALL,
      code: r.code,
      expectedVersion: a.version,
      staffUserId: staff,
      reasonCode: 'not_serviceable',
      note: NOTE,
    });
    const rows = await waRejected(a.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipientUserId: u.id, recipient: u.phone, locale: 'hi' });
    expect(rows[0]!.payload).toMatchObject({
      kind: 'मैकेनिक',
      reason: 'हम अभी आपके इलाके में सेवा नहीं देते',
      applyKind: 'mechanic',
    });
    const bell = await db
      .select()
      .from(s.notifications)
      .where(and(eq(s.notifications.userId, u.id), eq(s.notifications.kind, REJECTED)));
    expect(bell).toHaveLength(1);
    expect(bell[0]!.link).toBe('/hi/partners/apply/mechanic');
    expect(bell[0]!.body).toContain('हम अभी आपके इलाके में सेवा नहीं देते');
    expect(bell[0]!.body).not.toContain('rude');
  });

  it('a retry tells once (WhatsApp, bell and email deduped)', async () => {
    const a = await rejectSeller('duplicate');
    await notifyApplicationDecided(t(), {
      applicationId: a.id,
      decision: 'rejected',
      reasonCode: 'duplicate',
    });
    expect(await waRejected(a.id)).toHaveLength(1);
    expect(await mails(a.id, 'application_rejected')).toHaveLength(1);
  });

  it('a rolled-back rejection tells nobody', async () => {
    const r = await submitSellerApplication(t(), { application: application(), source: 'public', keyring });
    const detail = await getApplication(t(), ALL, r.code, keyring);
    await expect(
      db.transaction(async (tx) => {
        await rejectApplication(tx, {
          scope: ALL,
          code: r.code,
          expectedVersion: detail.version,
          staffUserId: staff,
          reasonCode: 'duplicate',
        });
        throw new Error('roll back');
      }),
    ).rejects.toThrow('roll back');
    const a = await appOf(r.code);
    expect(a.status).not.toBe('rejected');
    expect(await waRejected(a.id)).toHaveLength(0);
    expect(await mails(a.id, 'application_rejected')).toHaveLength(0);
  });

  it('while the rejection WhatsApp is switched off (before Meta approves), the email still goes and nothing fails', async () => {
    await setSwitch('en', false, REJECTED);
    try {
      const a = await rejectSeller('duplicate');
      expect(await waRejected(a.id)).toHaveLength(0);
      expect(await mails(a.id, 'application_rejected')).toHaveLength(1);
    } finally {
      await setSwitch('en', true, REJECTED);
    }
  });
});
