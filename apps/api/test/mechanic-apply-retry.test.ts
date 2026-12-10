/**
 * Live bug 2026-12-09: mechanics could not apply. The insert failed on a CHECK (the optional note left `details`
 * null), and the one-a-day rate limit was already spent, so every retry was 429. Over HTTP: the founder's exact
 * payload (note empty and "Nothing") is accepted; a failed attempt does not lock the mechanic out; a repeat after an
 * accepted application is still refused.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { bearer, buildApp, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let n = 0;

async function person() {
  n += 1;
  const id = String(n).padStart(4, '0');
  const identity = {
    firebaseUid: `mech-retry-${id}`,
    phone: `+9197400${id.padStart(5, '0')}`,
    email: `mech-retry-${id}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-mech-retry-00000${id}`, identity);
  await ensureUser(ctx.db, identity);
  return { ...bearer(token), 'content-type': 'application/json' };
}

const apply = async (headers: Record<string, string>, body: unknown) => {
  const res = await ctx.app.request('/v1/me/mechanic-application', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return {
    status: res.status,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & ErrorJson,
  };
};

/** What the web form sends for the founder's answers (`mechanicBody`). */
const FOUNDER = {
  name: 'Raju Sahu',
  pincode: '492004',
  specialities: ['two_wheeler', 'engine', 'electrical', 'suspension_brakes'],
  yearsClaimed: 14,
  serviceRadiusKm: 2,
};

beforeAll(async () => {
  ctx = await buildApp();
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [raipur] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  await ctx.db.insert(s.pincodes).values({ pincode: '492004', stateId: state!.id, cityId: raipur!.id });
});

describe('POST /v1/me/mechanic-application', () => {
  it('accepts the founder payload with the note empty', async () => {
    const r = await apply(await person(), FOUNDER);
    expect(r.status).toBe(201);
  });

  it('accepts the founder payload with the note "Nothing"', async () => {
    const r = await apply(await person(), { ...FOUNDER, note: 'Nothing' });
    expect(r.status).toBe(201);
  });

  it('a failed attempt (PIN outside Chhattisgarh) does not use up the day: the retry is accepted, not 429', async () => {
    const h = await person();
    // A mechanic's PIN is plain input now (2026-12-10): any CG PIN is accepted, one outside the state is refused.
    const bad = await apply(h, { ...FOUNDER, pincode: '110001' });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('PINCODE_OUTSIDE_REGION');
    expect((await apply(h, { ...FOUNDER, pincode: '400001' })).status).toBe(422);
    expect((await apply(h, FOUNDER)).status).toBe(201);
  });

  it('after an accepted application a repeat is still refused', async () => {
    const h = await person();
    expect((await apply(h, FOUNDER)).status).toBe(201);
    expect((await apply(h, FOUNDER)).status).toBe(429);
  });
});
