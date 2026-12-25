/**
 * Notification outbox (spec 10, WhatsApp decision 2026-11-02): never duplicated (dedupe key, webhook dedupe),
 * never lost (lease + retry), only channels with an adapter are claimed, and delivery receipts feed cost data.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import {
  applyDeliveryReceipt,
  claimOutboxBatch,
  enqueueNotification,
  hasClaimableOutbox,
  markOutboxFailed,
  markOutboxRetry,
  markOutboxSent,
  renewOutboxClaim,
  withStatementTimeout,
  recordDeliveryReceipt,
  recordWebhookEvent,
  type Tx,
} from '../src/repo';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let n = 0;
const key = () => `order.confirmed:test-${++n}:whatsapp`;

async function rowOf(dedupeKey: string) {
  return (
    await db.select().from(s.notificationOutbox).where(eq(s.notificationOutbox.dedupeKey, dedupeKey))
  )[0]!;
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
});

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await db.execute(sql`delete from notification_outbox`);
});

const wa = (dedupeKey: string) => ({
  dedupeKey,
  channel: 'whatsapp' as const,
  recipient: '+919876543210',
  templateKey: 'order.confirmed',
  payload: { orderCode: 'MD-RPR-2026-7K3QWX' },
});

describe('notification outbox', () => {
  it('queues each event once per channel, however often the transaction retries', async () => {
    const k = key();
    expect(await enqueueNotification(t(), wa(k))).toBe(true);
    expect(await enqueueNotification(t(), wa(k))).toBe(false);
    expect(await db.$count(s.notificationOutbox)).toBe(1);
  });

  it('never queues a WhatsApp template in a language it does not exist in (2026-12-25)', async () => {
    const parts = { ...wa(key()), templateKey: 'offer.launch_parts', payload: {} };
    expect(await enqueueNotification(t(), parts)).toBe(false); // English, when nothing is said
    expect(await enqueueNotification(t(), { ...parts, locale: 'en' })).toBe(false);
    expect(await enqueueNotification(t(), { ...parts, locale: 'hi' })).toBe(true);
    expect(await db.$count(s.notificationOutbox)).toBe(1);
  });

  it('claims only due rows of channels that have an adapter, once across parallel senders', async () => {
    await enqueueNotification(t(), wa(key()));
    await enqueueNotification(t(), wa(key()));
    await enqueueNotification(t(), { ...wa(key()), channel: 'sms' });
    const [a, b] = await Promise.all([
      claimOutboxBatch(t(), { channels: ['whatsapp'], limit: 1 }),
      claimOutboxBatch(t(), { channels: ['whatsapp'], limit: 5 }),
    ]);
    const ids = [...a, ...b].map((r) => r.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect([...a, ...b].every((r) => r.channel === 'whatsapp')).toBe(true);
    expect(await claimOutboxBatch(t(), { channels: ['whatsapp'] })).toHaveLength(0);
    expect(await claimOutboxBatch(t(), { channels: [] })).toHaveLength(0);
  });

  it('idle check (egress 2026-12-08) says "nothing due" exactly when the claim would take nothing', async () => {
    const opts = { channels: ['whatsapp'] as const };
    expect(await hasClaimableOutbox(t(), { channels: [] })).toBe(false);
    expect(await hasClaimableOutbox(t(), opts)).toBe(false);
    // Another channel and a future retry are not claimable: the check and the claim agree.
    await enqueueNotification(t(), { ...wa(key()), channel: 'sms' });
    const later = key();
    await enqueueNotification(t(), wa(later));
    await db
      .update(s.notificationOutbox)
      .set({ nextAttemptAt: sql`now() + interval '1 hour'` })
      .where(eq(s.notificationOutbox.dedupeKey, later));
    expect(await hasClaimableOutbox(t(), opts)).toBe(false);
    expect(await claimOutboxBatch(t(), opts)).toHaveLength(0);
    const due = key();
    await enqueueNotification(t(), wa(due));
    expect(await hasClaimableOutbox(t(), opts)).toBe(true);
    expect(await claimOutboxBatch(t(), opts)).toHaveLength(1);
    // Under a live lease nothing is due; once the lease lapses the row is due again.
    expect(await hasClaimableOutbox(t(), opts)).toBe(false);
    await db
      .update(s.notificationOutbox)
      .set({ claimedAt: sql`now() - interval '10 minutes'` })
      .where(eq(s.notificationOutbox.dedupeKey, due));
    expect(await hasClaimableOutbox(t(), opts)).toBe(true);
    expect(await claimOutboxBatch(t(), opts)).toHaveLength(1);
  });

  it('backs off on transient errors and gives up after the attempt limit', async () => {
    const k = key();
    await enqueueNotification(t(), wa(k));
    const [row] = await claimOutboxBatch(t(), { channels: ['whatsapp'] });
    expect(await markOutboxRetry(t(), row!, { error: 'meta_130429', delaySeconds: 60 })).toBe('retry');
    expect(await claimOutboxBatch(t(), { channels: ['whatsapp'] })).toHaveLength(0); // not due yet
    await db.execute(sql`update notification_outbox set next_attempt_at = now() - interval '1 second'`);
    const [again] = await claimOutboxBatch(t(), { channels: ['whatsapp'] });
    expect(again?.attempts).toBe(2);
    expect(
      await markOutboxRetry(t(), again!, { error: 'meta_130429', delaySeconds: 60, maxAttempts: 2 }),
    ).toBe('failed');
    expect((await rowOf(k)).status).toBe('failed');
  });

  it('a crashed sender loses nothing: the lease lapses and the row is claimed again', async () => {
    await enqueueNotification(t(), wa(key()));
    expect(await claimOutboxBatch(t(), { channels: ['whatsapp'] })).toHaveLength(1);
    await db.execute(sql`update notification_outbox set claimed_at = now() - interval '5 minutes'`);
    expect(await claimOutboxBatch(t(), { channels: ['whatsapp'], leaseSeconds: 60 })).toHaveLength(1);
  });

  it('a row reclaimed after its lease lapsed records last_error lease_expired (visible, not silent)', async () => {
    const k = key();
    await enqueueNotification(t(), wa(k));
    expect(await claimOutboxBatch(t(), { channels: ['whatsapp'] })).toHaveLength(1);
    expect((await rowOf(k)).lastError).toBeNull();
    await db.execute(sql`update notification_outbox set claimed_at = now() - interval '5 minutes'`);
    const [again] = await claimOutboxBatch(t(), { channels: ['whatsapp'], leaseSeconds: 60 });
    expect(again?.attempts).toBe(2);
    expect((await rowOf(k)).lastError).toBe('lease_expired');
    // A successful send clears it again.
    await markOutboxSent(t(), again!, 'pid');
    expect((await rowOf(k)).lastError).toBeNull();
  });

  it('withStatementTimeout runs the work in a transaction with a local statement_timeout', async () => {
    const read = async (d: Tx) => {
      const r: unknown = await d.execute(sql`select current_setting('statement_timeout') as v`);
      const rows = (r as { rows?: { v: string }[] }).rows ?? (r as { v: string }[]);
      return rows[0]?.v;
    };
    expect(await withStatementTimeout(t(), 4000, read)).toBe('4s');
    expect(await read(t())).not.toBe('4s');
  });

  it('a slow sender whose lease lapsed can neither send nor record (no double send)', async () => {
    const k = key();
    await enqueueNotification(t(), wa(k));
    const [slow] = await claimOutboxBatch(t(), { channels: ['whatsapp'] });
    expect(await renewOutboxClaim(t(), slow!)).toBe(true);
    // The slow sender stalls past its lease; another sender reclaims the row.
    await db.execute(sql`update notification_outbox set claimed_at = now() - interval '10 minutes'`);
    const [fast] = await claimOutboxBatch(t(), { channels: ['whatsapp'], leaseSeconds: 60 });
    expect(fast?.claimToken).not.toBe(slow?.claimToken);
    expect(await renewOutboxClaim(t(), slow!)).toBe(false); // the dispatcher skips the send
    expect(await markOutboxSent(t(), slow!, 'wamid.SLOW')).toBe(false);
    expect(await markOutboxFailed(t(), slow!, 'late')).toBe(false);
    expect(await markOutboxRetry(t(), slow!, { error: 'late', delaySeconds: 1 })).toBe('lost');
    expect(await markOutboxSent(t(), fast!, 'wamid.FAST')).toBe(true);
    expect(await rowOf(k)).toMatchObject({ status: 'sent', providerId: 'wamid.FAST', claimToken: null });
  });

  it('records delivery receipts in any order, with Meta pricing for cost analytics', async () => {
    const k = key();
    await enqueueNotification(t(), wa(k));
    const [row] = await claimOutboxBatch(t(), { channels: ['whatsapp'] });
    await markOutboxSent(t(), row!, 'wamid.HBgMOTE5ODc2NTQzMjEwFQIAERgS');
    const read = new Date('2026-11-02T10:05:00Z');
    const delivered = new Date('2026-11-02T10:01:00Z');
    expect(
      await applyDeliveryReceipt(t(), {
        channel: 'whatsapp',
        providerId: 'wamid.HBgMOTE5ODc2NTQzMjEwFQIAERgS',
        status: 'read',
        at: read,
      }),
    ).toBe(true);
    await applyDeliveryReceipt(t(), {
      channel: 'whatsapp',
      providerId: 'wamid.HBgMOTE5ODc2NTQzMjEwFQIAERgS',
      status: 'delivered',
      at: delivered,
      pricingCategory: 'utility',
      billable: true,
    });
    const after = await rowOf(k);
    expect(after).toMatchObject({ status: 'sent', pricingCategory: 'utility', billable: true });
    expect(after.readAt?.toISOString()).toBe(read.toISOString());
    expect(after.deliveredAt?.toISOString()).toBe(
      read.toISOString() < delivered.toISOString() ? read.toISOString() : delivered.toISOString(),
    );
    expect(
      await applyDeliveryReceipt(t(), {
        channel: 'whatsapp',
        providerId: 'wamid.unknown',
        status: 'read',
        at: read,
      }),
    ).toBe(false);
  });

  it('refuses unknown pricing categories and duplicate provider ids', async () => {
    const k1 = key();
    const k2 = key();
    await enqueueNotification(t(), wa(k1));
    await enqueueNotification(t(), wa(k2));
    await db
      .update(s.notificationOutbox)
      .set({ providerId: 'wamid.same' })
      .where(eq(s.notificationOutbox.dedupeKey, k1));
    await expect(
      db
        .update(s.notificationOutbox)
        .set({ providerId: 'wamid.same' })
        .where(eq(s.notificationOutbox.dedupeKey, k2)),
    ).rejects.toThrow();
    await expect(
      db
        .update(s.notificationOutbox)
        .set({ pricingCategory: 'free' })
        .where(eq(s.notificationOutbox.dedupeKey, k1)),
    ).rejects.toThrow();
  });

  it('dedupes provider webhook deliveries (Meta retries)', async () => {
    const event = {
      id: 'wa:wamid.X:delivered',
      provider: 'whatsapp',
      type: 'status',
      payload: { s: 'delivered' },
    };
    expect(await recordWebhookEvent(t(), event)).toBe(true);
    expect(await recordWebhookEvent(t(), event)).toBe(false);
  });
});

describe('delivery receipts are recorded and applied together (review low)', () => {
  it('a receipt that fails to apply is not marked as seen, so a retry can still apply it', async () => {
    await expect(
      recordDeliveryReceipt(t(), {
        eventId: 'wa:atomic-test:delivered',
        provider: 'whatsapp',
        payload: { status: 'delivered' },
        receipt: {
          channel: 'whatsapp',
          providerId: 'atomic-test',
          status: 'delivered',
          at: new Date(Number.NaN),
        },
      }),
    ).rejects.toThrow();
    const seen = await db
      .select()
      .from(s.webhookEvents)
      .where(eq(s.webhookEvents.id, 'wa:atomic-test:delivered'));
    expect(seen).toHaveLength(0);
  });
});
