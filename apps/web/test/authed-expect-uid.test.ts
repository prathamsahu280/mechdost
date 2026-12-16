/**
 * A write that must belong to one account (the wishlist, security review 2026-12-15): the ID token that is sent is the
 * one checked, so a person who signed in between cannot have it used for someone else's list. `expectUid` compares the
 * account named inside the token itself, not a separate look-up that could move on before the send.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tokenUid } from '../src/lib/auth/token-outcome';

const jwt = (payload: Record<string, unknown>) =>
  `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`;

describe('tokenUid', () => {
  it('reads the account a token names', () => {
    expect(tokenUid(jwt({ user_id: 'uid-a' }))).toBe('uid-a');
    expect(tokenUid(jwt({ sub: 'uid-b' }))).toBe('uid-b');
  });
  it('is null for anything that is not a token', () => {
    expect(tokenUid('nonsense')).toBeNull();
    expect(tokenUid(jwt({}))).toBeNull();
    expect(tokenUid('a.%%%.c')).toBeNull();
  });
});

let token = jwt({ user_id: 'uid-a' });
const fetchMock = vi.fn();
vi.mock('../src/lib/auth/firebase-client', () => ({
  currentIdToken: () => Promise.resolve(token),
}));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.test');
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response('{"ok":1}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  token = jwt({ user_id: 'uid-a' });
});

const schema = { safeParse: (v: unknown) => ({ success: true as const, data: v }) };

describe('authed with expectUid', () => {
  it('sends when the token is the expected account', async () => {
    const { authed } = await import('../src/lib/orders-api');
    const res = await authed('en', '/me/wishlist/x', schema, { method: 'PUT', expectUid: 'uid-a' });
    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('sends nothing when the token names another account', async () => {
    const { authed } = await import('../src/lib/orders-api');
    const res = await authed('en', '/me/wishlist/x', schema, { method: 'PUT', expectUid: 'uid-b' });
    expect(res).toMatchObject({ ok: false, code: 'STALE_SESSION' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('sends nothing when the token cannot be read', async () => {
    token = 'garbage';
    const { authed } = await import('../src/lib/orders-api');
    const res = await authed('en', '/me/wishlist/x', schema, { method: 'DELETE', expectUid: 'uid-a' });
    expect(res).toMatchObject({ ok: false, code: 'STALE_SESSION' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
