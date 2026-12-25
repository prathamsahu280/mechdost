/**
 * Admin → Analytics → WhatsApp over HTTP (founder 2026-12-25). Counts for everybody who may open Analytics in every city; numbers in
 * full and names for the owners (super_admin) only, decided by the API: no other role gets either in any answer of the two routes.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WhatsappPeopleDto, WhatsappReportDto } from '@mechdost/shared/admin-whatsapp-api';
import { ROLE_KEYS, ROLES, type RoleKey } from '@mechdost/shared/rbac';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { readableAnswer, sql } from '@mechdost/db/testing';
import { bearer, buildApp, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let n = 0;
let city: string;

const ASHA = { phone: '+919812345621', name: 'Asha Verma' };
const WRITER = '+919766554433';
const reads = (role: RoleKey) => (ROLES[role].permissions as readonly string[]).includes('analytics:read');
/** Every staff role that opens Analytics for all cities, and is not an owner. */
const OTHERS = ROLE_KEYS.filter(
  (k) => ROLES[k].staff && k !== 'super_admin' && k !== 'city_manager' && reads(k),
);

async function person(role: RoleKey | null, cityId: string | null = null) {
  n += 1;
  const id = String(n).padStart(2, '0');
  const who = {
    firebaseUid: `wa-${id}`,
    phone: `+9198555577${id}`,
    email: `wa-${id}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-whatsapp-analytics-0${id}`, who);
  const user = await ensureUser(ctx.db, who);
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId, grantedBy: null });
  return { id: user.id, headers: bearer(token) };
}
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const REPORT = '/v1/admin/analytics/whatsapp';
const PEOPLE = `${REPORT}/people`;
const get = (path: string, headers?: Record<string, string>) =>
  ctx.app.request(path, headers ? { headers } : {});
const codeOf = async (res: Response) => ((await res.json()) as ErrorJson).error.code;

beforeAll(async () => {
  ctx = await buildApp();
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .onConflictDoNothing()
    .returning();
  const [row] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'BHI', slug: 'bhilai', name: 'Bhilai', status: 'live' })
    .returning();
  city = row!.id;
  const [asha] = await ctx.db
    .insert(s.users)
    .values({ firebaseUid: 'wa-asha', phone: ASHA.phone, name: ASHA.name, phoneVerifiedAt: new Date() })
    .returning();
  await ctx.db.insert(s.notificationOutbox).values({
    dedupeKey: 'wa:asha',
    channel: 'whatsapp',
    recipient: ASHA.phone,
    recipientUserId: asha!.id,
    templateKey: 'order.confirmed',
    status: 'sent',
    sentAt: new Date(),
    deliveredAt: new Date(),
  });
  const [thread] = await ctx.db
    .insert(s.whatsappAiThreads)
    .values({ phone: WRITER, lastInboundAt: new Date() })
    .returning();
  await ctx.db.insert(s.whatsappAiReplies).values({
    eventId: 'wa:wamid.HBgMOTE5NzY2NTU0NDMz',
    threadId: thread!.id,
    kind: 'text',
    inboundAt: new Date(),
    question: 'my number is 9766554433, price of a battery?',
    reply: 'From 3,999 rupees.',
    status: 'sent',
    outcome: 'answer',
    providerId: 'wamid.HBgMOTE5NzY2NTU0NDMzREPLY',
  });
});
beforeEach(async () => {
  await ctx.db.execute(sql`delete from settings`);
});

describe('who may open it', () => {
  it('every role that reads analytics for all cities; nobody else, and nobody signed out', async () => {
    expect(OTHERS.sort()).toEqual(['catalogue_manager', 'finance', 'marketing', 'ops_manager']);
    for (const role of ['super_admin', ...OTHERS] as const) {
      const { headers } = await person(role);
      for (const path of [REPORT, PEOPLE])
        expect((await get(path, headers)).status, `${role} ${path}`).toBe(200);
    }
    for (const role of ['support_agent', 'community_manager', null] as const) {
      const { headers } = await person(role, role === 'community_manager' ? city : null);
      for (const path of [REPORT, PEOPLE])
        expect((await get(path, headers)).status, `${role ?? 'customer'} ${path}`).toBe(403);
    }
    for (const path of [REPORT, PEOPLE]) expect((await get(path)).status).toBe(401);
  });

  it('a city manager is refused: a number that writes to us belongs to no city', async () => {
    const { headers } = await person('city_manager', city);
    for (const path of [REPORT, PEOPLE]) {
      const res = await get(path, headers);
      expect(res.status).toBe(403);
      expect(await codeOf(res)).toBe('ALL_CITIES_REQUIRED');
    }
  });
});

describe('role leak: full numbers and names are for the owners', () => {
  /** Nothing of it may stand in an answer for anybody else; whole numbers, whoever's, are looked for by their length. */
  const SECRETS = [ASHA.name, 'Asha', 'wamid', 'battery', '3,999'];

  it('an owner gets both, written down in the audit log without them', async () => {
    const owner = await person('super_admin');
    const res = await get(PEOPLE, owner.headers);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const page = WhatsappPeopleDto.parse(await res.json());
    // What the search below looks for is there to be found when it is allowed.
    expect(readableAnswer(page).long.sort()).toEqual([WRITER.slice(1), ASHA.phone.slice(1)].sort());
    expect(page.access).toBe('full');
    expect(page.items.map((p) => [p.phone, p.name]).sort()).toEqual([
      [WRITER, null],
      [ASHA.phone, ASHA.name],
    ]);
    const { rows } = await ctx.db.execute(
      sql`select after from audit_log where action = 'whatsapp.numbers_viewed' and actor_user_id = ${owner.id}`,
    );
    expect(rows).toHaveLength(1);
    expect(readableAnswer(rows).long).toEqual([]);
    expect(JSON.stringify(rows)).not.toContain('Asha');
  });

  it('no other role gets a number, a name, a message or an id made of the number, also right after an owner looked', async () => {
    const owner = await person('super_admin');
    for (const role of OTHERS) {
      const { headers } = await person(role);
      for (const path of [
        REPORT,
        PEOPLE,
        `${PEOPLE}?limit=1`,
        `${PEOPLE}?filter=sent`,
        `${PEOPLE}?filter=received`,
      ]) {
        // The same question first by an owner: an answer kept for them must never be handed on.
        await get(path, owner.headers);
        const res = await get(path, headers);
        const { text, long } = readableAnswer(await res.json());
        expect(long, `${role} ${path}`).toEqual([]);
        for (const secret of SECRETS) expect(text, `${role} ${path}`).not.toContain(secret);
      }
      const page = WhatsappPeopleDto.parse(await (await get(PEOPLE, headers)).json());
      expect(page.access, role).toBe('masked');
      expect(page.items.map((p) => p.phone).sort()).toEqual(['••••••4433', '••••••5621']);
    }
  });

  /** The role is never granted for one city; the database could hold such a row all the same. */
  const ownerOfOneCity = async () => {
    const who = await person('super_admin');
    await ctx.db.execute(sql`update user_roles set city_id = ${city}::uuid where user_id = ${who.id}::uuid`);
    return who;
  };

  it('an owner of one city does not get in', async () => {
    expect((await get(PEOPLE, (await ownerOfOneCity()).headers)).status).toBe(403);
  });

  it('the right to contact details for one city gives no full number, also beside a role that opens the list for every city', async () => {
    const { id, headers } = await ownerOfOneCity();
    await grantRole(ctx.db, { userId: id, role: 'marketing', cityId: null, grantedBy: null });
    const res = await get(PEOPLE, headers);
    expect(res.status).toBe(200);
    const body: unknown = await res.json();
    expect(WhatsappPeopleDto.parse(body)).toMatchObject({ access: 'masked' });
    const { text, long } = readableAnswer(body);
    expect(long).toEqual([]);
    expect(text).not.toContain('Asha');
  });

  it('the list can be switched off for everybody; the counts stay', async () => {
    await ctx.db.insert(s.settings).values({ key: 'whatsapp.people_list', value: false });
    const { headers } = await person('super_admin');
    expect(await (await get(PEOPLE, headers)).json()).toEqual({ access: 'off', items: [], nextCursor: null });
    const report = WhatsappReportDto.parse(await (await get(REPORT, headers)).json());
    expect(report.sent.messages).toBeGreaterThan(0);
  });
});

describe('the questions', () => {
  it('answers the last 30 days by default, cached privately; the numbers are right', async () => {
    const { headers } = await person('finance');
    const res = await get(REPORT, headers);
    expect(res.headers.get('cache-control')).toBe('private, max-age=60');
    const body = WhatsappReportDto.parse(await res.json());
    expect(body.range).toMatchObject({ to: today(), days: 30 });
    expect(body.sent).toEqual({ messages: 1, people: 1, delivered: 1, read: 0, failed: 0 });
    expect(body.received).toEqual({ messages: 1, people: 1, withAccount: 0, withoutAccount: 1, answered: 1 });
  });

  it('refuses a bad range, a foreign parameter, an unknown filter, a page too large and a made-up cursor', async () => {
    const { headers } = await person('super_admin');
    const ranges = {
      '?from=2026-01-01&to=2026-11-30': 'RANGE_TOO_LONG',
      '?from=2026-02-30&to=2026-03-02': 'RANGE_INVALID',
      '?from=2026-11-10&to=2026-11-01': 'RANGE_INVALID',
    };
    for (const path of [REPORT, PEOPLE])
      for (const [q, code] of Object.entries(ranges)) {
        const res = await get(`${path}${q}`, headers);
        expect(res.status, path + q).toBe(400);
        expect(await codeOf(res), path + q).toBe(code);
      }
    for (const bad of [
      `${REPORT}?city=BHI`,
      `${REPORT}?from=yesterday`,
      `${PEOPLE}?filter=staff`,
      `${PEOPLE}?limit=101`,
      `${PEOPLE}?limit=0`,
      `${PEOPLE}?phone=9812345621`,
      `${PEOPLE}?cursor=${'x'.repeat(201)}`,
    ])
      expect((await get(bad, headers)).status, bad).toBe(400);
    const cursor = await get(`${PEOPLE}?cursor=nonsense`, headers);
    expect(cursor.status).toBe(422);
    expect(await codeOf(cursor)).toBe('INVALID_CURSOR');
  });

  it('the counts use one of the person’s own limit; the list has the stricter one of the admin searches', async () => {
    const { headers } = await person('marketing');
    const left = async (path: string) =>
      Number((await get(path, headers)).headers.get('ratelimit-remaining'));
    const first = await left(REPORT);
    expect(await left(REPORT)).toBe(first - 1);
    // Never kept and read over all days of the range: 30 a minute, like the customer search.
    for (let n0 = 29; n0 >= 0; n0 -= 1) expect(await left(PEOPLE)).toBe(n0);
    const over = await get(PEOPLE, headers);
    expect(over.status).toBe(429);
    expect(Number(over.headers.get('retry-after'))).toBeGreaterThan(0);
    // Their own: the counts still answer them, and the list answers somebody else.
    expect((await get(REPORT, headers)).status).toBe(200);
    expect((await get(PEOPLE, (await person('marketing')).headers)).status).toBe(200);
  });
});
