/**
 * Rider application reference, security review 2026-11-29 (spec 24): phone numbers get recycled, so a new owner of an
 * old number must not inherit an old applicant's application (claims are open, recent and never repeated); the
 * reference email goes to the account's VERIFIED address when it has one; WhatsApp only on the signed-in path.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, like, sql } from 'drizzle-orm';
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

const base = { name: 'Asha Rao', cityCode: 'RPR', vehicleType: 'bike' as const };

async function account(phone: string, email?: { address: string; verified: boolean }): Promise<string> {
  const [u] = await w.db
    .insert(s.users)
    .values({
      firebaseUid: `fb-claim-${randomUUID()}`,
      phone,
      phoneVerifiedAt: new Date(),
      ...(email ? { email: email.address, emailVerifiedAt: email.verified ? new Date() : null } : {}),
    })
    .returning({ id: s.users.id });
  if (!u) throw new Error('user insert');
  return u.id;
}

async function ageDays(phone: string, days: number) {
  await w.db.execute(
    sql`update partner_applications set created_at = now() - (${days} * interval '1 day') where phone = ${phone}`,
  );
}

async function row(phone: string) {
  const [app] = await w.db.select().from(s.partnerApplications).where(eq(s.partnerApplications.phone, phone));
  return app!;
}

describe('recycled phone numbers: only open, recent, never-owned applications are claimed', () => {
  it('an old open application (past 90 days) is not claimed by the number’s new owner', async () => {
    const phone = '+919710000001';
    await submitAgentApplication(w.t(), { ...base, phone });
    await ageDays(phone, 100);
    const newOwner = await account(phone);
    expect(await listMyAgentApplications(w.t(), newOwner)).toEqual([]);
    expect((await row(phone)).applicantUserId).toBeNull();
    // Nor through the signed-in submit: no reference for the old row, and it is not claimed.
    const r = await submitMyAgentApplication(w.t(), { ...base, userId: newOwner });
    expect(r.code).toBeNull();
    expect((await row(phone)).applicantUserId).toBeNull();
  });

  it('a recent open application is still claimed', async () => {
    const phone = '+919710000002';
    await submitAgentApplication(w.t(), { ...base, phone });
    await ageDays(phone, 89);
    const owner = await account(phone);
    expect(await listMyAgentApplications(w.t(), owner)).toHaveLength(1);
  });

  it('a closed application is never claimed by phone', async () => {
    const phone = '+919710000003';
    await submitAgentApplication(w.t(), { ...base, phone });
    await w.db
      .update(s.partnerApplications)
      .set({ status: 'rejected' })
      .where(eq(s.partnerApplications.phone, phone));
    const newOwner = await account(phone);
    expect(await listMyAgentApplications(w.t(), newOwner)).toEqual([]);
    expect((await row(phone)).applicantUserId).toBeNull();
  });

  it('a row whose account was deleted is never re-claimed by the next owner of the number', async () => {
    const phone = '+919710000004';
    const first = await account(phone);
    const made = await submitMyAgentApplication(w.t(), { ...base, userId: first });
    expect(made.code).not.toBeNull();
    // The account goes away: the foreign key (on delete set null) clears the applicant; the audit log is append-only,
    // so the same effect is applied directly. The number is then recycled.
    await w.db
      .update(s.partnerApplications)
      .set({ applicantUserId: null })
      .where(eq(s.partnerApplications.phone, phone));
    await w.db.update(s.users).set({ phone: null, phoneVerifiedAt: null }).where(eq(s.users.id, first));
    const cleared = await row(phone);
    expect(cleared.applicantUserId).toBeNull();
    expect(cleared.applicantClaimedAt).not.toBeNull();
    const second = await account(phone);
    expect(await listMyAgentApplications(w.t(), second)).toEqual([]);
    expect((await submitMyAgentApplication(w.t(), { ...base, userId: second })).code).toBeNull();
    expect((await row(phone)).applicantUserId).toBeNull();
  });
});

describe('where the reference goes on the signed-in path', () => {
  const outbox = async (code: string) => {
    const [app] = await w.db
      .select({ id: s.partnerApplications.id })
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.code, code));
    return w.db
      .select()
      .from(s.notificationOutbox)
      .where(like(s.notificationOutbox.dedupeKey, `delivery_agent_application:${app!.id}:%`));
  };

  it('uses the account’s verified email, not the typed one; no typed text in any payload', async () => {
    const userId = await account('+919710000011', { address: 'verified@example.com', verified: true });
    const r = await submitMyAgentApplication(w.t(), { ...base, userId, email: 'typed@example.com' });
    const out = await outbox(r.code!);
    const mail = out.find((o) => o.channel === 'email');
    expect(mail?.recipient).toBe('verified@example.com');
    expect(mail?.payload).toEqual({ code: r.code });
    expect(JSON.stringify(out)).not.toContain('Asha');
    expect(JSON.stringify(out)).not.toContain('typed@example.com');
  });

  it('falls back to the typed address when the account has no verified email', async () => {
    const userId = await account('+919710000012', { address: 'unverified@example.com', verified: false });
    const r = await submitMyAgentApplication(w.t(), { ...base, userId, email: 'typed2@example.com' });
    const mail = (await outbox(r.code!)).find((o) => o.channel === 'email');
    expect(mail?.recipient).toBe('typed2@example.com');
  });

  it('queues WhatsApp to the account phone (code only) and never for a signed-out application', async () => {
    const phone = '+919710000013';
    // WhatsApp queues only while staff switched the channel on for the event.
    await w.db
      .insert(s.notificationTemplates)
      .values({
        key: 'delivery.agent_application',
        channel: 'whatsapp',
        locale: 'en',
        body: 'Reference {{1}}',
        enabled: true,
      })
      .onConflictDoUpdate({
        target: [
          s.notificationTemplates.key,
          s.notificationTemplates.channel,
          s.notificationTemplates.locale,
        ],
        set: { enabled: true },
      });
    const userId = await account(phone);
    const r = await submitMyAgentApplication(w.t(), { ...base, userId });
    const wa = (await outbox(r.code!)).find((o) => o.channel === 'whatsapp');
    expect(wa).toMatchObject({
      recipient: phone,
      templateKey: 'delivery.agent_application',
      payload: { code: r.code },
    });
    await submitAgentApplication(w.t(), { ...base, phone: '+919710000014', email: 'x@example.com' });
    const signedOut = await row('+919710000014');
    expect((await outbox(signedOut.code)).filter((o) => o.channel === 'whatsapp')).toEqual([]);
  });
});
