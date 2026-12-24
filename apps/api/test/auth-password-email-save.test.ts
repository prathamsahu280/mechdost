/**
 * The sign-up's email is never lost (incident 2026-12-24): Firebase had the customer's email and password, but the browser
 * never finished the sign-in, so our row stayed without the email and signing in with it failed. The first right password
 * now stores it, whatever the browser does afterwards.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { buildApp, FakePasswordAuthority, FakeTurnstile } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let auth: FakePasswordAuthority;
const HUMAN = 'turnstile-ok-0000000000';
const PASSWORD = 'Raipur@2026';
const signIn = (identifier: string, password = PASSWORD) =>
  ctx.app.request('/v1/auth/password', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier, password, turnstileToken: HUMAN }),
  });
const row = async (uid: string) => (await ctx.db.select().from(s.users)).find((u) => u.firebaseUid === uid);
/** A sign-up stopped after the password was linked: the row has the number only, Firebase knows the email. */
async function halfSignedUp(uid: string, phone: string, email: string) {
  await ensureUser(ctx.db, { firebaseUid: uid, phone, email: null, emailVerified: false });
  auth.add(email, uid, PASSWORD);
}

beforeAll(async () => {
  auth = new FakePasswordAuthority();
  ctx = await buildApp({ passwordAuth: auth, turnstile: new FakeTurnstile([HUMAN]) });
});

describe('the email of an unfinished sign-up', () => {
  it('is stored with the first right password, unverified; then the email signs in too', async () => {
    await halfSignedUp('half-1', '+919811110001', 'half1@example.com');
    expect((await signIn('half1@example.com')).status).toBe(401); // what the customer saw
    expect((await signIn('9811110001')).status).toBe(200);
    await expect.poll(async () => (await row('half-1'))?.email).toBe('half1@example.com');
    expect((await row('half-1'))?.emailVerifiedAt).toBeNull();
    expect((await signIn('half1@example.com')).status).toBe(200);
  });
  it('is not stored by a wrong password', async () => {
    await halfSignedUp('half-2', '+919811110002', 'half2@example.com');
    expect((await signIn('9811110002', 'wrong password 1')).status).toBe(401);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect((await row('half-2'))?.email).toBeNull();
  });
});
