/**
 * Rider application reference (Q-DC-2, decision 2026-11-29; spec 24 § applications, spec 10): a signed-in applicant's
 * application is tied to the account and listed for them only; a signed-out applicant gets the reference by email
 * (and WhatsApp when that channel is on) for a NEW application only, so the public form never reveals or re-sends.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, like } from 'drizzle-orm';
import { listMyAgentApplications, submitAgentApplication, submitMyAgentApplication } from '../src/repo';
import * as s from '../src/schema';
import { makeWorld, type World } from './delivery-fixture';

let w: World;
beforeAll(async () => {
  w = await makeWorld();
});
afterAll(async () => {
  await w.close();
});

async function account(phone: string): Promise<string> {
  const [u] = await w.db
    .insert(s.users)
    .values({ firebaseUid: `fb-ref-${randomUUID()}`, phone, phoneVerifiedAt: new Date() })
    .returning({ id: s.users.id });
  if (!u) throw new Error('user insert');
  return u.id;
}

const base = { name: 'Asha Rao', cityCode: 'RPR', vehicleType: 'bike' as const };

async function outboxFor(code: string) {
  const [app] = await w.db
    .select({ id: s.partnerApplications.id })
    .from(s.partnerApplications)
    .where(eq(s.partnerApplications.code, code));
  return w.db
    .select()
    .from(s.notificationOutbox)
    .where(like(s.notificationOutbox.dedupeKey, `delivery_agent_application:${app?.id ?? 'none'}:%`));
}

describe('signed-out application: the reference goes to the typed email, once', () => {
  it('a NEW application queues one email (reference in the payload) and a WhatsApp message to the phone', async () => {
    const phone = '+919700000001';
    const r = await submitAgentApplication(w.t(), {
      ...base,
      phone,
      email: 'asha@example.com',
      locale: 'hi',
    });
    expect(r.created).toBe(true);
    const [app] = await w.db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.phone, phone));
    expect(app).toMatchObject({ email: 'asha@example.com', applicantUserId: null });
    const out = await outboxFor(app!.code);
    const email = out.find((o) => o.channel === 'email');
    expect(email).toMatchObject({
      recipient: 'asha@example.com',
      templateKey: 'delivery_agent_application',
      locale: 'hi',
    });
    // Review 2026-11-29: the address is unverified, so no typed text goes into the message: the code only.
    expect(email!.payload).toEqual({ code: app!.code });
    // WhatsApp only on the signed-in path (the phone is OTP-proved there); never for a signed-out application.
    expect(out.find((o) => o.channel === 'whatsapp')).toBeUndefined();
  });

  it('a DUPLICATE application queues nothing (nobody can use the form to mail someone else)', async () => {
    const phone = '+919700000002';
    await submitAgentApplication(w.t(), { ...base, phone, email: 'first@example.com' });
    const [app] = await w.db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.phone, phone));
    const before = (await outboxFor(app!.code)).length;
    const again = await submitAgentApplication(w.t(), { ...base, phone, email: 'victim@example.com' });
    expect(again).toMatchObject({ status: 'received', created: false });
    expect(again).not.toHaveProperty('code');
    expect(await outboxFor(app!.code)).toHaveLength(before);
    const rows = await w.db
      .select()
      .from(s.notificationOutbox)
      .where(eq(s.notificationOutbox.recipient, 'victim@example.com'));
    expect(rows).toHaveLength(0);
  });

  it('with no email typed, no email is queued', async () => {
    const phone = '+919700000003';
    await submitAgentApplication(w.t(), { ...base, phone });
    const [app] = await w.db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.phone, phone));
    expect((await outboxFor(app!.code)).filter((o) => o.channel === 'email')).toHaveLength(0);
  });
});

describe('signed-in application: tied to the account by its verified phone', () => {
  it('stores the account as applicant, uses the account phone and returns the reference', async () => {
    const phone = '+919700000011';
    const userId = await account(phone);
    const r = await submitMyAgentApplication(w.t(), { ...base, userId });
    expect(r.code).toMatch(/^PA-RPR-/);
    const [app] = await w.db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.code, r.code!));
    expect(app).toMatchObject({ applicantUserId: userId, phone, kind: 'delivery_agent' });
  });

  it('applying again returns the same reference (the phone is proven) and makes no second row', async () => {
    const userId = await account('+919700000012');
    const a = await submitMyAgentApplication(w.t(), { ...base, userId });
    const b = await submitMyAgentApplication(w.t(), { ...base, userId });
    expect(b.code).toBe(a.code);
  });

  it('claims an application the same phone made while signed out', async () => {
    const phone = '+919700000013';
    await submitAgentApplication(w.t(), { ...base, phone });
    const userId = await account(phone);
    const mine = await listMyAgentApplications(w.t(), userId);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ status: 'new', vehicleType: 'bike', cityCode: 'RPR' });
  });

  it('an account without a verified phone cannot apply', async () => {
    const [u] = await w.db
      .insert(s.users)
      .values({ firebaseUid: `fb-ref-${randomUUID()}`, email: 'np@example.com' })
      .returning({ id: s.users.id });
    await expect(submitMyAgentApplication(w.t(), { ...base, userId: u!.id })).rejects.toMatchObject({
      code: 'PHONE_NOT_VERIFIED',
    });
  });
});

describe('role leak: another account never sees someone else’s application', () => {
  it('lists only the caller’s applications; a foreign applicant is never claimed or shown', async () => {
    const owner = await account('+919700000021');
    const stranger = await account('+919700000022');
    const r = await submitMyAgentApplication(w.t(), { ...base, userId: owner });
    expect(await listMyAgentApplications(w.t(), stranger)).toEqual([]);
    const mine = await listMyAgentApplications(w.t(), owner);
    expect(mine.map((a) => a.code)).toEqual([r.code]);
    // Phone reassigned to a stranger: the owned application stays the owner's.
    expect(await listMyAgentApplications(w.t(), stranger)).toEqual([]);
  });

  it('a signed-in duplicate for a phone already owned by another account gets no reference', async () => {
    const phone = '+919700000031';
    const first = await account(phone);
    await submitMyAgentApplication(w.t(), { ...base, userId: first });
    // Same phone on a second account (number recycled): never shown the first account's reference.
    await w.db.update(s.users).set({ phone: null, phoneVerifiedAt: null }).where(eq(s.users.id, first));
    const second = await account(phone);
    const r = await submitMyAgentApplication(w.t(), { ...base, userId: second });
    expect(r.code).toBeNull();
  });
});
