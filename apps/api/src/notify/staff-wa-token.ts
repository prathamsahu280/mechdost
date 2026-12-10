import { createHmac, timingSafeEqual } from 'node:crypto';
import { STAFF_WA_ACTION_CODE, type StaffWaActionName } from '@mechdost/shared/staff-wa';

/**
 * The signed token on the quick-reply button of a staff WhatsApp alert (founder 2026-12-10; spec 13 "Actions from
 * WhatsApp"): `v1.<action>.<entityId>.<entityVersion>.<shopId or ->.<nonce>.<exp>.<mac>`.
 * - ids are the 16 bytes of the uuid in base64url (22 characters) so the whole token stays near 105 characters (Meta caps a
 *   button payload);
 * - `exp` is epoch seconds in base 36;
 * - `mac` = the first 16 bytes of HMAC-SHA256(`WA_ACTION_SECRET`, everything before it), base64url, compared in constant time.
 * Nothing in the token is trusted until the mac checks; even then the database row of the nonce is the authority
 * (`handleStaffTap`: same staff member, not used, not expired, same fields).
 */
const VERSION = 'v1';
const CODE_ACTION = Object.fromEntries(
  Object.entries(STAFF_WA_ACTION_CODE).map(([action, code]) => [code, action]),
) as Record<string, StaffWaActionName | undefined>;

export interface StaffWaTokenFields {
  action: StaffWaActionName;
  entityId: string;
  version: number;
  shopId: string | null;
  nonce: string;
  /** Epoch seconds. */
  exp: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const pack = (uuid: string): string => Buffer.from(uuid.replaceAll('-', ''), 'hex').toString('base64url');

function unpack(text: string): string | null {
  if (!/^[A-Za-z0-9_-]{22}$/.test(text)) return null;
  const hex = Buffer.from(text, 'base64url').toString('hex');
  if (hex.length !== 32) return null;
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return UUID.test(id) ? id : null;
}

const mac = (secret: string, body: string): string =>
  createHmac('sha256', secret).update(body).digest().subarray(0, 16).toString('base64url');

export function signStaffWaToken(secret: string, f: StaffWaTokenFields): string {
  if (!UUID.test(f.entityId) || (f.shopId !== null && !UUID.test(f.shopId)))
    throw new Error('staff token: ids must be uuids');
  if (!/^[A-Za-z0-9_-]{8,24}$/.test(f.nonce)) throw new Error('staff token: bad nonce');
  const body = [
    VERSION,
    STAFF_WA_ACTION_CODE[f.action],
    pack(f.entityId),
    String(f.version),
    f.shopId === null ? '-' : pack(f.shopId),
    f.nonce,
    f.exp.toString(36),
  ].join('.');
  return `${body}.${mac(secret, body)}`;
}

export type StaffWaTokenCheck =
  { ok: true; fields: StaffWaTokenFields } | { ok: false; reason: 'bad_token' | 'bad_signature' | 'expired' };

/** Parses and authenticates a payload. Order: shape, signature (constant time), expiry. */
export function verifyStaffWaToken(secret: string, token: string, nowSeconds: number): StaffWaTokenCheck {
  if (token.length > 200) return { ok: false, reason: 'bad_token' };
  const parts = token.split('.');
  if (parts.length !== 8 || parts[0] !== VERSION) return { ok: false, reason: 'bad_token' };
  const [, code, entity, version, shop, nonce, exp, given] = parts as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const action = CODE_ACTION[code];
  const body = parts.slice(0, 7).join('.');
  const expected = Buffer.from(mac(secret, body));
  const actual = Buffer.from(given);
  // Constant-time compare of the mac first: nothing below runs for a forged token.
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return { ok: false, reason: 'bad_signature' };
  const entityId = unpack(entity);
  const shopId = shop === '-' ? null : unpack(shop);
  const exp10 = Number.parseInt(exp, 36);
  if (
    !action ||
    !entityId ||
    (shop !== '-' && !shopId) ||
    !/^\d{1,9}$/.test(version) ||
    !/^[A-Za-z0-9_-]{8,24}$/.test(nonce) ||
    !Number.isSafeInteger(exp10)
  )
    return { ok: false, reason: 'bad_token' };
  if (exp10 <= nowSeconds) return { ok: false, reason: 'expired' };
  return { ok: true, fields: { action, entityId, version: Number(version), shopId, nonce, exp: exp10 } };
}
