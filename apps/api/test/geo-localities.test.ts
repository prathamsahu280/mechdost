/**
 * `GET /v1/geo/localities` (spec 15 "Area names", founder 2026-12-13: "the customers should be able to search by area
 * name"; he asked whether Mowa has a PIN). Public and typo tolerant; Mowa leads to 492014 and 492008; Hindi works;
 * bad input is refused by Zod; the per-IP limit holds; the delivery promise per PIN comes from the checkout helper.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from '@mechdost/db/testing';
import { upsertLocalities, type LocalityFile } from '@mechdost/db/pincode-localities-seed';
import * as s from '@mechdost/db/schema';
import { buildApp } from './helpers';

const read = (rel: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'));
const localities = read('../../../packages/db/seed/pincode-localities.json') as LocalityFile;
const cg = read('../../../packages/db/seed/cg-pincodes.json') as { pincodes: { pincode: string }[] };

interface Result {
  name: string;
  pincode: string;
  place: string | null;
  kind: string;
  delivery: string;
  roadside: boolean;
}
let ctx: Awaited<ReturnType<typeof buildApp>>;
const get = async (qs: string, ip = '9.9.9.9') => {
  const res = await ctx.app.request(`/v1/geo/localities?${qs}`, { headers: { 'x-forwarded-for': ip } });
  return { res, body: (await res.json()) as { results?: Result[] } };
};

beforeAll(async () => {
  ctx = await buildApp();
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  const [city] = await ctx.db
    .insert(s.cities)
    .values({
      stateId: state.id,
      code: 'RPR',
      slug: 'raipur',
      name: 'Raipur',
      status: 'live',
      centroid: { lng: 81.6296, lat: 21.2514 },
    })
    .returning();
  if (!city) throw new Error('city');
  await ctx.db.insert(s.pincodes).values(
    cg.pincodes.map((p) => ({
      pincode: p.pincode,
      stateId: state.id,
      cityId: p.pincode.startsWith('4920') ? city.id : null,
    })),
  );
  await ctx.db
    .update(s.pincodes)
    .set({ locality: 'Saddu', localityHi: 'सड्डू' })
    .where(eq(s.pincodes.pincode, '492014'));
  await upsertLocalities(ctx.db, localities, { update: false });
}, 120_000);

describe('GET /v1/geo/localities', () => {
  it('Mowa leads to 492014 and 492008, with the PIN place and the delivery promise', async () => {
    const { res, body } = await get('q=mowa');
    expect(res.status).toBe(200);
    const mowa = (body.results ?? []).filter((r) => r.name === 'Mowa');
    expect(mowa.map((r) => r.pincode).sort()).toEqual(['492008', '492014']);
    expect(mowa.find((r) => r.pincode === '492014')).toMatchObject({
      place: 'Saddu',
      kind: 'alias',
      delivery: 'local',
    });
    expect(res.headers.get('cache-control')).toContain('max-age=300');
  });

  it('finds Mowa from the typo "mova" and from Hindi', async () => {
    expect((await get('q=mova')).body.results?.[0]?.name).toBe('Mowa');
    const hi = await get(`q=${encodeURIComponent('मोवा')}&locale=hi`);
    expect(hi.body.results?.[0]?.name).toBe('मोवा');
    expect(hi.body.results?.find((r) => r.pincode === '492014')?.place).toBe('सड्डू');
  });

  it('answers a PIN outside the city as courier or unavailable, never as local', async () => {
    const { body } = await get('q=Bhilai');
    expect(body.results?.length).toBeGreaterThan(0);
    expect(body.results?.every((r) => r.delivery !== 'local')).toBe(true);
  });

  it('refuses text that is too short or too long and a limit over the cap (Zod)', async () => {
    expect((await get('q=m')).res.status).toBe(400);
    expect((await get(`q=${'a'.repeat(41)}`)).res.status).toBe(400);
    expect((await get('q=mowa&limit=99')).res.status).toBe(400);
    expect((await get('q=mowa&locale=fr')).res.status).toBe(400);
    expect((await get('')).res.status).toBe(400);
  });

  it('returns an empty list for gibberish and treats wildcards as text', async () => {
    expect((await get('q=%25%25')).body.results).toEqual([]);
    expect((await get('q=zzqx')).body.results).toEqual([]);
  });

  it('limits one IP to 90 calls a minute', async () => {
    const ip = '7.7.7.7';
    let last = 200;
    for (let i = 0; i < 91; i++) last = (await get('q=zzqx', ip)).res.status;
    expect(last).toBe(429);
  }, 60_000);
});
