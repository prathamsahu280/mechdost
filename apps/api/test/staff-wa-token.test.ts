/**
 * The signed button token of a staff WhatsApp alert (founder 2026-12-10; spec 13 "Actions from WhatsApp"): signs and
 * verifies, stays within Meta's payload size, and refuses a tampered, foreign-secret, malformed or expired token.
 */
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { signStaffWaToken, verifyStaffWaToken, type StaffWaTokenFields } from '../src/notify/staff-wa-token';

const SECRET = 'a'.repeat(40);
const NOW = 1_800_000_000;

const fields = (over: Partial<StaffWaTokenFields> = {}): StaffWaTokenFields => ({
  action: 'route_order',
  entityId: randomUUID(),
  version: 7,
  shopId: randomUUID(),
  nonce: 'AbCdEfGhIjKlMnOp',
  exp: NOW + 3600,
  ...over,
});

describe('staff WhatsApp action token', () => {
  it('round-trips every field and fits a button payload', () => {
    const f = fields();
    const token = signStaffWaToken(SECRET, f);
    expect(token.length).toBeLessThanOrEqual(128);
    expect(token.startsWith('v1.rt.')).toBe(true);
    expect(verifyStaffWaToken(SECRET, token, NOW)).toEqual({ ok: true, fields: f });
  });

  it('carries an approve action without a shop', () => {
    const f = fields({ action: 'approve_application', shopId: null });
    const check = verifyStaffWaToken(SECRET, signStaffWaToken(SECRET, f), NOW);
    expect(check).toEqual({ ok: true, fields: f });
  });

  it('refuses a token signed with another secret', () => {
    const token = signStaffWaToken('b'.repeat(40), fields());
    expect(verifyStaffWaToken(SECRET, token, NOW)).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('refuses any tampered part (action, entity, version, shop, nonce, expiry, mac)', () => {
    const parts = signStaffWaToken(SECRET, fields()).split('.');
    for (let i = 1; i < parts.length; i += 1) {
      const copy = [...parts];
      const original = copy[i]!;
      copy[i] = original.slice(0, -1) + (original.endsWith('A') ? 'B' : 'A');
      const check = verifyStaffWaToken(SECRET, copy.join('.'), NOW);
      expect(check.ok, `part ${String(i)}`).toBe(false);
    }
  });

  it('refuses an expired token, but only after the signature is good', () => {
    const token = signStaffWaToken(SECRET, fields({ exp: NOW - 1 }));
    expect(verifyStaffWaToken(SECRET, token, NOW)).toEqual({ ok: false, reason: 'expired' });
    const forged = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
    expect(verifyStaffWaToken(SECRET, forged, NOW)).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('refuses malformed input without throwing', () => {
    for (const bad of [
      '',
      'v1',
      'v2.rt.x.1.-.n.1.m',
      'v1.' + 'x'.repeat(300),
      'hello world',
      'v1.rt.a.b.c.d.e',
    ]) {
      expect(verifyStaffWaToken(SECRET, bad, NOW).ok).toBe(false);
    }
  });

  it('signing refuses ids that are not uuids', () => {
    expect(() => signStaffWaToken(SECRET, fields({ entityId: 'not-a-uuid' }))).toThrow();
    expect(() => signStaffWaToken(SECRET, fields({ nonce: 'x' }))).toThrow();
  });
});
