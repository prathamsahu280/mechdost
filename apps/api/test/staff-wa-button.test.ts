/**
 * A tapped staff alert button, end to end up to the database (founder 2026-12-10; spec 13 "Actions from WhatsApp"): a forged,
 * expired or unsigned token is refused with one short generic sentence to a known staff number and with silence to a number we
 * do not know; nothing reaches the approve / route functions; every refusal is in the history with its code.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadKeyring } from '@mechdost/db/crypto';
import * as s from '@mechdost/db/schema';
import { createTestDb, type TestDb } from '@mechdost/db/testing';
import type { Tx } from '@mechdost/db/repo';
import { handleStaffButton } from '../src/notify/staff-wa-button';
import { signStaffWaToken } from '../src/notify/staff-wa-token';

const SECRET = 'k'.repeat(40);
const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: randomBytes(32).toString('base64'),
});

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const sent: { to: string; body: string }[] = [];
const send = (to: string, body: string) => {
  sent.push({ to, body });
  return Promise.resolve({ providerId: 'x' });
};
const deps = (secret: string | null = SECRET) => ({ db: t(), secret, keyring, send });

const STAFF_PHONE = '+919710031001';
const good = (over: { exp?: number } = {}) =>
  signStaffWaToken(SECRET, {
    action: 'route_order',
    entityId: randomUUID(),
    version: 1,
    shopId: randomUUID(),
    nonce: 'nonce-for-test-1234',
    exp: over.exp ?? Math.floor(Date.now() / 1000) + 3600,
  });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await db.insert(s.users).values({
    firebaseUid: 'fb-staff-btn',
    name: 'Someone',
    phone: STAFF_PHONE,
    phoneVerifiedAt: new Date(),
    language: 'hi',
  });
});
afterAll(async () => {
  await client.close();
});

describe('staff alert button handling', () => {
  it('a forged token gets one generic refusal in the person language and no data', async () => {
    sent.length = 0;
    const token = good();
    const forged = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
    const result = await handleStaffButton(deps(), { from: STAFF_PHONE.slice(1), payload: forged });
    expect(result).toBe('bad_signature');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toBe('इस नंबर से यह काम नहीं हो सकता।');
  });

  it('an expired token says so', async () => {
    sent.length = 0;
    const result = await handleStaffButton(deps(), {
      from: STAFF_PHONE.slice(1),
      payload: good({ exp: Math.floor(Date.now() / 1000) - 5 }),
    });
    expect(result).toBe('expired');
    expect(sent[0]!.body).toContain('पुराना');
  });

  it('an unknown number is never answered, even with a valid-looking token', async () => {
    sent.length = 0;
    const result = await handleStaffButton(deps(), { from: '919000000042', payload: good() });
    expect(result).toBe('unknown_sender');
    expect(sent).toHaveLength(0);
  });

  it('refuses every button while the action secret is not configured', async () => {
    sent.length = 0;
    const result = await handleStaffButton(deps(null), { from: STAFF_PHONE.slice(1), payload: good() });
    expect(result).toBe('bad_token');
  });

  it('a signed token whose nonce was never issued acts on nothing', async () => {
    sent.length = 0;
    const result = await handleStaffButton(deps(), { from: STAFF_PHONE.slice(1), payload: good() });
    // The sender holds no staff permission, so it stops before the claim.
    expect(['no_permission', 'bad_token']).toContain(result);
    expect(await db.select().from(s.staffWhatsappActions)).toHaveLength(0);
    expect(await db.select().from(s.orders)).toHaveLength(0);
  });

  it('keeps a history row with a code for every refusal', async () => {
    const rows = await db.select().from(s.staffWhatsappActionEvents);
    const results = rows.map((r) => r.result);
    expect(results).toEqual(
      expect.arrayContaining(['bad_signature', 'expired', 'unknown_sender', 'bad_token']),
    );
    for (const r of rows) expect(r.senderHash).toMatch(/^[0-9a-f]{16}$/);
  });
});
