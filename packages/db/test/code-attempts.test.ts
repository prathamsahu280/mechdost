/**
 * Who asked for a sign-in code (founder 2026-12-24, migration 0182, spec 01 "Who asked for a code"): one row per number and kind per
 * attempt, the furthest step known whatever order the reports arrive in, no number kept for someone who got in, everything gone
 * after 30 days, and a staff mark that two people cannot both set from the same view.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { CODE_ATTEMPT_KEEP_DAYS, CODE_ATTEMPT_WINDOW_MINUTES } from '@mechdost/shared/code-attempts';
import { parseUserAgent } from '@mechdost/shared/devices';
import { ROLES } from '@mechdost/shared/rbac';
import {
  confirmCodeAttempt,
  finishCodeAttempts,
  grantRole,
  listCodeAttempts,
  markCodeAttempt,
  purgeCodeAttempts,
  recordCodeStep,
  revokeAllUserSessions,
  startUserSession,
  syncRbacCatalogue,
  type CodeStepInput,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

let db: TestDb;
const t = () => db as unknown as Tx;
let n = 0;
/** A number nobody used yet. */
const number = () => `+91981100${String((n += 1)).padStart(4, '0')}`;

type Over = Partial<CodeStepInput> & { firebaseUid?: string };
const masked = (phone: string) => `••••••${phone.slice(-4)}`;

function step(phone: string, what: CodeStepInput['step'] | 'confirmed', over: Over = {}) {
  const { firebaseUid = 'nobody-yet', ...rest } = over;
  const common = { phone, kind: 'signup', language: 'en', deviceKind: 'mobile', ...rest } as const;
  return what === 'confirmed'
    ? confirmCodeAttempt(t(), { ...common, firebaseUid })
    : recordCodeStep(t(), { code: null, ...common, step: what });
}
const rows = (phone: string) =>
  db
    .select()
    .from(s.authCodeAttempts)
    .where(eq(s.authCodeAttempts.phone, phone))
    .orderBy(s.authCodeAttempts.id);
const only = async (phone: string) => {
  const all = await rows(phone);
  expect(all).toHaveLength(1);
  return all[0]!;
};
/** Everything this number did happened `minutes` earlier. */
const earlier = (phone: string, minutes: number) =>
  db.execute(sql`update auth_code_attempts set requested_at = requested_at - make_interval(mins => ${minutes}),
    last_event_at = last_event_at - make_interval(mins => ${minutes}) where phone = ${phone}`);
/** An account; without a name it is a sign-up that broke at its last step: a profile row, no email yet. */
async function person(phone: string | null, name: string | null = 'Naya Grahak') {
  n += 1;
  const uid = `ca-${String(n)}`;
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: uid, phone, name, email: name ? `${uid}@example.com` : null })
    .returning();
  return u!;
}
const list = (
  view: 'unfinished' | 'all',
  viewerId: string,
  { cursor = null as string | null, limit = 50, canReadPii = true } = {},
) => listCodeAttempts(t(), { view, viewerId, cursor, limit, canReadPii });

let staff: string;
let colleague: string;
beforeAll(async () => {
  ({ db } = await createTestDb());
  staff = (await person(null, 'Asha')).id;
  colleague = (await person(null, 'Ravi')).id;
});

describe('one row per number, kind and attempt', () => {
  it('a sign-up: asked, sent, a wrong code, a new code, the right one', async () => {
    const phone = number();
    await step(phone, 'requested');
    await step(phone, 'sent');
    await step(phone, 'confirm_failed', { code: 'auth/invalid-verification-code' });
    expect(await only(phone)).toMatchObject({
      status: 'confirm_failed',
      failStep: 'confirm',
      failCode: 'auth/invalid-verification-code',
      requestCount: 1,
      wrongCodeCount: 1,
    });
    const elsewhere = { language: 'hi', deviceKind: 'desktop' } as const;
    await step(phone, 'requested', elsewhere);
    await step(phone, 'sent', elsewhere);
    await step(phone, 'confirmed', elsewhere);
    const row = await only(phone);
    expect(row).toMatchObject({
      status: 'confirmed',
      open: true,
      requestCount: 2,
      language: 'hi',
      deviceKind: 'desktop',
      userId: null,
    });
    for (const at of [row.requestedAt, row.sentAt, row.confirmFailedAt, row.confirmedAt])
      expect(at).toBeInstanceOf(Date);
    expect(row.finishedAt).toBeNull();
  });

  it('reports in the wrong order do not move it back', async () => {
    const phone = number();
    await step(phone, 'sent');
    await step(phone, 'confirmed');
    await step(phone, 'requested');
    await step(phone, 'sent');
    await step(phone, 'send_failed', { code: 'auth/too-many-requests' });
    expect(await only(phone)).toMatchObject({ status: 'confirmed', failCode: 'auth/too-many-requests' });
  });

  it('the first send fails, the second works', async () => {
    const phone = number();
    await step(phone, 'send_failed', { code: 'auth/captcha-check-failed' });
    expect(await only(phone)).toMatchObject({ status: 'send_failed', failStep: 'send' });
    await step(phone, 'sent');
    expect(await only(phone)).toMatchObject({ status: 'sent' });
  });

  it('ten reports at once make one row', async () => {
    const phone = number();
    await Promise.all(Array.from({ length: 10 }, () => step(phone, 'requested')));
    expect(await only(phone)).toMatchObject({ requestCount: 10 });
  });

  it('a new attempt starts after the window, and another kind is another row', async () => {
    const phone = number();
    await step(phone, 'requested');
    await earlier(phone, CODE_ATTEMPT_WINDOW_MINUTES - 1);
    await step(phone, 'requested');
    expect(await only(phone)).toMatchObject({ requestCount: 2 });
    await earlier(phone, CODE_ATTEMPT_WINDOW_MINUTES + 1);
    await step(phone, 'requested');
    await step(phone, 'requested', { kind: 'reset' });
    expect((await rows(phone)).map((r) => [r.kind, r.open])).toEqual([
      ['signup', false],
      ['signup', true],
      ['reset', true],
    ]);
  });

  it('a code typed after a long wait belongs to the attempt it was sent for', async () => {
    const phone = number();
    await step(phone, 'sent');
    await earlier(phone, 45);
    await step(phone, 'confirmed');
    expect(await only(phone)).toMatchObject({ status: 'confirmed' });
  });

  it('a code step of a number that asked for none is dropped', async () => {
    const phone = number();
    await step(phone, 'confirm_failed', { code: 'auth/code-expired' });
    await step(phone, 'confirmed');
    expect(await rows(phone)).toEqual([]);
  });

  it('a confirmed code is linked to the account when there is one', async () => {
    const phone = number();
    const u = await person(phone);
    await step(phone, 'sent', { kind: 'reset' });
    await step(phone, 'confirmed', { kind: 'reset', firebaseUid: u.firebaseUid });
    expect(await only(phone)).toMatchObject({ userId: u.id, phone });
  });

  it('never to the account of another number', async () => {
    const [phone, theirs] = [number(), number()];
    const stranger = await person(theirs);
    await step(phone, 'sent');
    await step(phone, 'confirmed', { firebaseUid: stranger.firebaseUid });
    expect(await only(phone)).toMatchObject({ userId: null });
  });
});

describe('the account is signed in', () => {
  it('the attempt is finished and no row keeps the number, the older ones neither', async () => {
    const phone = number();
    await step(phone, 'send_failed', { code: 'net/lost' });
    await earlier(phone, 200);
    await step(phone, 'requested');
    await step(phone, 'confirmed');
    const u = await person(phone);
    await finishCodeAttempts(t(), { userId: u.id, phone });
    expect(await rows(phone)).toEqual([]);
    const mine = await db
      .select()
      .from(s.authCodeAttempts)
      .where(eq(s.authCodeAttempts.userId, u.id))
      .orderBy(s.authCodeAttempts.id);
    expect(mine.map((r) => [r.status, r.open, r.phone, r.finishedAt !== null])).toEqual([
      ['send_failed', false, null, false],
      ['finished', false, null, true],
    ]);
  });

  it('a sign-in the next day does not turn yesterday’s attempt into a finished one', async () => {
    const phone = number();
    await step(phone, 'sent');
    await earlier(phone, 60 * 24);
    const u = await person(phone);
    await finishCodeAttempts(t(), { userId: u.id, phone });
    const [row] = await db.select().from(s.authCodeAttempts).where(eq(s.authCodeAttempts.userId, u.id));
    expect(row).toMatchObject({ status: 'sent', phone: null, open: false, finishedAt: null });
  });

  it('a new code after that is a new attempt', async () => {
    const phone = number();
    await step(phone, 'requested');
    const u = await person(phone);
    await finishCodeAttempts(t(), { userId: u.id, phone });
    await step(phone, 'requested', { kind: 'reset' });
    expect(await only(phone)).toMatchObject({ kind: 'reset', status: 'requested' });
  });
});

describe('the staff list', () => {
  it('"did not finish" has one line per number: the newest, without those who got in or are sorted', async () => {
    const [stuck, inNow, sorted, reset] = [number(), number(), number(), number()];
    await step(stuck, 'send_failed', { code: 'net/lost' });
    await earlier(stuck, 300);
    await step(stuck, 'requested');
    await step(inNow, 'requested');
    await finishCodeAttempts(t(), { userId: (await person(inNow)).id, phone: inNow });
    await step(sorted, 'requested');
    const done = await only(sorted);
    await markCodeAttempt(t(), {
      id: done.id,
      markVersion: 0,
      mark: 'sorted',
      note: 'our_test',
      staffUserId: staff,
    });
    await step(reset, 'requested', { kind: 'reset' });
    const open = await list('unfinished', staff);
    const seen = open.items.map((i) => i.phone);
    expect(seen.filter((p) => p === stuck)).toHaveLength(1);
    expect(open.items.find((i) => i.phone === stuck)).toMatchObject({
      status: 'requested',
      account: 'none',
    });
    for (const gone of [inNow, sorted, reset]) expect(seen).not.toContain(gone);
    const all = (await list('all', staff)).items;
    expect(all.filter((i) => i.phone === stuck)).toHaveLength(2);
    // The number of someone who got in comes from their account, which has it anyway.
    expect(all.find((i) => i.phone === inNow)).toMatchObject({ status: 'finished', account: 'ready' });
    expect(all.find((i) => i.phone === reset)).toMatchObject({ kind: 'reset' });
  });

  it('says whether an account exists: none, begun (the last step failed), or ready', async () => {
    const [none, begun, ready, partner] = [number(), number(), number(), number()];
    for (const p of [none, begun, ready, partner]) await step(p, 'sent');
    await person(begun, null);
    await person(ready);
    await syncRbacCatalogue(t());
    await grantRole(t(), { userId: (await person(partner, null)).id, role: 'mechanic', grantedBy: null });
    const { items } = await list('unfinished', staff);
    const of = (p: string) => items.find((i) => i.phone === p)?.account;
    expect([none, begun, ready, partner].map(of)).toEqual(['none', 'started', 'ready', 'ready']);
  });

  it('gives a number in full only for people without a finished account, unless the viewer may read contact details', async () => {
    const [stuck, begun] = [number(), number()];
    const [customer, reset, team, inNow] = [number(), number(), number(), number()];
    for (const p of [stuck, begun, customer, inNow]) await step(p, 'sent');
    await step(reset, 'sent', { kind: 'reset' });
    await step(team, 'sent', { kind: 'staff' });
    await person(begun, null);
    await person(customer);
    await finishCodeAttempts(t(), { userId: (await person(inNow)).id, phone: inNow });
    for (const view of ['unfinished', 'all'] as const) {
      const { items } = await list(view, staff, { canReadPii: false, limit: 100 });
      const seen = items.map((i) => i.phone);
      for (const p of [stuck, begun]) expect(seen, p).toContain(p);
      for (const p of [customer, reset, team, inNow]) expect(seen, p).not.toContain(p);
      expect(seen).toContain(masked(customer));
      if (view === 'all') for (const p of [reset, team, inNow]) expect(seen).toContain(masked(p));
      for (const i of items) expect(i.phoneMasked).toBe(i.phone?.startsWith('+') === false);
    }
    const full = (await list('all', staff, { limit: 100 })).items.map((i) => i.phone);
    for (const p of [stuck, begun, customer, reset, team, inNow]) expect(full).toContain(p);
  });

  it('shows on a new attempt that this number was called before', async () => {
    const phone = number();
    await step(phone, 'send_failed', { code: 'net/lost' });
    await markCodeAttempt(t(), {
      id: (await only(phone)).id,
      markVersion: 0,
      mark: 'called',
      note: 'no_answer',
      staffUserId: staff,
    });
    await earlier(phone, 90);
    await step(phone, 'requested');
    const item = (await list('unfinished', colleague)).items.find((i) => i.phone === phone);
    expect(item).toMatchObject({
      mark: null,
      earlierMark: { mark: 'called', note: 'no_answer', by: 'Asha' },
    });
  });

  it('a customer whose email is not saved yet is a customer: no full number, in no row of theirs', async () => {
    const phone = number();
    await step(phone, 'send_failed', { code: 'net/lost' });
    await earlier(phone, 200);
    await step(phone, 'requested');
    const u = await person(phone, null); // the email is saved a moment after the first sign-in, or not at all
    await finishCodeAttempts(t(), { userId: u.id, phone });
    await step(phone, 'requested'); // and asks for one more code
    const seen = async (canReadPii: boolean) =>
      (await list('all', staff, { canReadPii, limit: 100 })).items.filter((i) =>
        i.phone?.endsWith(phone.slice(-4)),
      );
    const theirs = await seen(false);
    expect(theirs.map((i) => [i.status, i.account, i.phoneMasked])).toEqual([
      ['requested', 'ready', true],
      ['finished', 'ready', true],
      ['send_failed', 'ready', true],
    ]);
    expect(JSON.stringify(theirs)).not.toContain(phone.slice(3));
    expect((await seen(true)).every((i) => i.phone === phone)).toBe(true);
  });

  describe('an account without an email, asking for one more code', () => {
    /** What a viewer without `customers:read_pii` gets for the newest row of `phone`. */
    const seenBy = async (phone: string) => {
      await step(phone, 'requested');
      const { items } = await list('all', staff, { canReadPii: false, limit: 100 });
      const [item] = items.filter((i) => i.phone?.endsWith(phone.slice(-4)));
      return item && { phone: item.phone, account: item.account, phoneMasked: item.phoneMasked };
    };
    const hidden = (phone: string) => ({ phone: masked(phone), phoneMasked: true });

    it('that never got in keeps its number in full: somebody has to call', async () => {
      const phone = number();
      await person(phone, null);
      expect(await seenBy(phone)).toEqual({ phone, account: 'started', phoneMasked: false });
    });

    it('that was signed in once is masked by its session, also an ended one', async () => {
      const [open, ended] = [number(), number()];
      for (const phone of [open, ended]) {
        const u = await person(phone, null);
        await startUserSession(t(), { userId: u.id, device: parseUserAgent(undefined), place: null });
        if (phone === ended) await revokeAllUserSessions(t(), u.id, 'self_all');
        expect(await seenBy(phone)).toMatchObject({ ...hidden(phone), account: 'ready' });
      }
    });

    it('whose earlier attempt lost its number at a sign-in is masked, finished or not', async () => {
      const phone = number();
      await step(phone, 'send_failed', { code: 'net/lost' });
      await earlier(phone, 200); // too old to count as the attempt that got in
      const u = await person(phone, null);
      await finishCodeAttempts(t(), { userId: u.id, phone });
      expect(await seenBy(phone)).toMatchObject({ ...hidden(phone), account: 'ready' });
    });

    it('is masked when the attempts that could tell are deleted: not knowing means masking', async () => {
      const phone = number();
      await step(phone, 'requested');
      const u = await person(phone, null);
      await finishCodeAttempts(t(), { userId: u.id, phone });
      const old = sql`now() - make_interval(days => ${CODE_ATTEMPT_KEEP_DAYS}, mins => 1)`;
      await db
        .update(s.authCodeAttempts)
        .set({ requestedAt: old })
        .where(eq(s.authCodeAttempts.userId, u.id));
      await db.update(s.users).set({ createdAt: old }).where(eq(s.users.id, u.id));
      expect(await purgeCodeAttempts(t())).toBeGreaterThan(0);
      expect(await seenBy(phone)).toMatchObject(hidden(phone));
    });
  });

  it('gives no words of a stranger, also from a row written before the list of codes', async () => {
    const phone = number();
    await db.insert(s.authCodeAttempts).values({
      phone,
      kind: 'signup',
      status: 'send_failed',
      language: 'en',
      deviceKind: 'mobile',
      failStep: 'send',
      failCode: 'auth/call-9876543210-for-your-refund',
      sendFailedAt: new Date(),
    });
    const { items } = await list('unfinished', staff, { limit: 100 });
    expect(items.find((i) => i.phone === phone)).toMatchObject({ failCode: 'auth/other' });
    expect(JSON.stringify(items)).not.toContain('refund');
  });

  it('pages without a gap or a repeat, and refuses a made-up cursor', async () => {
    for (let i = 0; i < 5; i++) await step(number(), 'requested');
    const whole = (await list('all', staff)).items.map((i) => i.id);
    const paged: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await list('all', staff, { cursor, limit: 3 });
      paged.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(paged).toEqual(whole);
    await expect(list('all', staff, { cursor: 'bm9wZQ' })).rejects.toMatchObject({ code: 'INVALID_CURSOR' });
  });

  it('writes down who looked at the numbers, never a number', async () => {
    const before = (await db.select().from(s.auditLog)).length;
    const page = await list('unfinished', staff, { canReadPii: false });
    const audit = (await db.select().from(s.auditLog)).slice(before);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorUserId: staff,
      action: 'code_attempt.numbers_viewed',
      after: { view: 'unfinished', count: page.items.filter((i) => !i.phoneMasked).length },
    });
    expect(JSON.stringify(audit)).not.toMatch(/98\d{8}/);
  });
});

describe('called / sorted', () => {
  const mark = (id: string, markVersion: number, over: Partial<Parameters<typeof markCodeAttempt>[1]> = {}) =>
    markCodeAttempt(t(), { id, markVersion, mark: 'called', note: 'no_answer', staffUserId: staff, ...over });

  it('two staff press at the same moment: one of them is told', async () => {
    const phone = number();
    await step(phone, 'requested');
    const { id } = await only(phone);
    const both = await Promise.allSettled([mark(id, 0), mark(id, 0, { staffUserId: colleague })]);
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(both.find((r) => r.status === 'rejected')).toMatchObject({ reason: { code: 'STALE_MARK' } });
  });

  it('is not disturbed by the person trying again meanwhile', async () => {
    const phone = number();
    await step(phone, 'requested');
    const { id } = await only(phone);
    await step(phone, 'sent');
    await step(phone, 'confirm_failed', { code: 'auth/invalid-verification-code' });
    expect(await mark(id, 0)).toMatchObject({ mark: 'called', markVersion: 1 });
    expect(await only(phone)).toMatchObject({ mark: 'called', markNote: 'no_answer', markedBy: staff });
  });

  it('every change is in the audit log with what it was, without the number', async () => {
    const phone = number();
    await step(phone, 'requested');
    const { id } = await only(phone);
    await mark(id, 0);
    await mark(id, 1, { mark: 'sorted', note: 'helped', staffUserId: colleague });
    await mark(id, 2, { mark: 'called', note: 'call_again' }); // taken back
    const audit = (await db.select().from(s.auditLog)).filter((a) => a.entityId === id);
    expect(audit.map((a) => [a.action, a.actorUserId, a.before, a.after])).toEqual([
      ['code_attempt.marked', staff, { mark: null, note: null }, { mark: 'called', note: 'no_answer' }],
      [
        'code_attempt.marked',
        colleague,
        { mark: 'called', note: 'no_answer' },
        { mark: 'sorted', note: 'helped' },
      ],
      [
        'code_attempt.marked',
        staff,
        { mark: 'sorted', note: 'helped' },
        { mark: 'called', note: 'call_again' },
      ],
    ]);
    expect(JSON.stringify(audit)).not.toContain(phone.slice(-10));
  });

  it('an unknown row is not found; sorted twice is refused', async () => {
    await expect(mark('00000000-0000-7000-8000-000000000000', 0)).rejects.toMatchObject({ status: 404 });
    const phone = number();
    await step(phone, 'requested');
    const { id } = await only(phone);
    await mark(id, 0, { mark: 'sorted' });
    await expect(mark(id, 1, { mark: 'sorted' })).rejects.toMatchObject({ code: 'ILLEGAL_TRANSITION' });
  });
});

describe('kept for 30 days', () => {
  it('then deleted, finished or not; a younger one stays', async () => {
    const [old, young, done] = [number(), number(), number()];
    for (const p of [old, young, done]) await step(p, 'requested');
    await markCodeAttempt(t(), {
      id: (await only(old)).id,
      markVersion: 0,
      mark: 'called',
      note: 'other',
      staffUserId: staff,
    });
    const day = 24 * 60;
    await earlier(old, CODE_ATTEMPT_KEEP_DAYS * day + 1);
    await earlier(done, CODE_ATTEMPT_KEEP_DAYS * day + 1);
    await earlier(young, CODE_ATTEMPT_KEEP_DAYS * day - 5);
    const u = await person(done);
    await finishCodeAttempts(t(), { userId: u.id, phone: done });
    expect(await purgeCodeAttempts(t(), 1)).toBe(2); // in batches of one
    expect(await rows(old)).toEqual([]);
    expect(await rows(young)).toHaveLength(1);
    expect(await db.select().from(s.authCodeAttempts).where(eq(s.authCodeAttempts.userId, u.id))).toEqual([]);
    expect(await purgeCodeAttempts(t())).toBe(0);
  });
});

describe('the table itself (migration 0182)', () => {
  const add = (over: Record<string, unknown>) =>
    db.insert(s.authCodeAttempts).values({
      phone: number(),
      kind: 'signup',
      status: 'requested',
      language: 'en',
      deviceKind: 'mobile',
      ...over,
    });

  it('takes Indian mobiles, codes and complete states only', async () => {
    for (const bad of [
      { phone: '9811000001' },
      { phone: '+911111111111' },
      { phone: null },
      { kind: 'login' },
      { status: 'done' },
      { language: 'fr' },
      { deviceKind: 'toaster' },
      { failCode: 'it did not work', failStep: 'send' },
      { failCode: 'net/lost' },
      { status: 'finished' },
      { mark: 'called' },
      { mark: 'called', markNote: 'shouted', markedAt: new Date() },
      { requestCount: 0 },
    ])
      await expect(add(bad), JSON.stringify(bad)).rejects.toThrow();
    await add({});
  });

  it('keeps one open attempt per number and kind, whatever the code does', async () => {
    const phone = number();
    await add({ phone });
    await expect(add({ phone })).rejects.toThrow();
    await add({ phone, open: false });
  });

  it('applied by hand on a database that has roles, twice: the three roles that call people hold the permission', async () => {
    await syncRbacCatalogue(t());
    await db.execute(sql`delete from permissions where key = 'signups:follow_up'`); // as the live database is before it
    const file = fileURLToPath(new URL('../drizzle/0182_auth_code_attempts.sql', import.meta.url));
    for (let i = 0; i < 2; i++) await db.execute(sql.raw(readFileSync(file, 'utf8')));
    const held = await db.execute(sql`select r.key from role_permissions rp join roles r on r.id = rp.role_id
      where rp.permission_key = 'signups:follow_up' order by 1`);
    expect(held.rows.map((r) => r.key)).toEqual(['ops_manager', 'super_admin', 'support_agent']);
    // The catalogue in the code says the same, so a later sync changes nothing.
    const inCode = Object.entries(ROLES).filter(([, r]) =>
      (r.permissions as readonly string[]).includes('signups:follow_up'),
    );
    expect(inCode.map(([key]) => key).sort()).toEqual(['ops_manager', 'super_admin', 'support_agent']);
  });
});
