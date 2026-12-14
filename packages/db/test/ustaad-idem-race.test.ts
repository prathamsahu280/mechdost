/**
 * Q-AUDIT-1 item 2 (audit 2026-12-09): two calls with the same idempotency key at the same time. The loser's insert hits
 * the unique idem index; it must return the first call's row as the original success, never 409 UNIQUE_VIOLATION.
 * PGlite runs transactions one at a time, so the race window is forced: the loser's first idem lookup is blind (as when
 * both transactions read before either commits), exactly the order a real pooled Postgres produces.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  answerUstaadQuestion,
  askUstaadQuestion,
  commentOnUstaadPost,
  createUstaadPost,
  ensureUser,
  joinUstaad,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
interface M {
  userId: string;
  memberId: string;
}
let asker: M;
let ustaad: M;
let n = 0;

async function member(track: 'apprentice' | 'ustaad', level?: string): Promise<M> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const user = await ensureUser(db, {
    firebaseUid: `ustaad-idem-${id}`,
    phone: `+9196100${id.padStart(5, '0')}`,
    email: `ustaad-idem-${id}@example.com`,
    emailVerified: true,
  });
  const m = await joinUstaad(
    t(),
    { userId: user.id },
    {
      track,
      specialities: ['two_wheeler'] as never,
      displayName: `Mistri ${id}`,
      showGarage: false,
      pincode: '492001',
      areaLabel: 'Pandri',
      yearsClaimed: 5,
      workPlace: 'shop',
      verifyMethods: [],
      consents: {
        ustaad_profile: true,
        ustaad_directory: false,
        ustaad_training: false,
        ustaad_offers: false,
      },
      turnstileToken: 'human-token-123',
    },
    { via: 'ustaad' },
  );
  if (level)
    await db
      .update(s.ustaadMembers)
      .set({ level, verificationState: 'verified' })
      .where(eq(s.ustaadMembers.id, m.id));
  return { userId: user.id, memberId: m.id };
}

/** A db whose first idem lookup (the first `select … from <table>`) finds nothing, like a transaction that read before the winner committed. */
function blindFirstLookup(real: TestDb, table: object): Tx {
  let blind = true;
  const bind = (target: object, prop: string | symbol) => {
    const v: unknown = Reflect.get(target, prop);
    return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
  };
  const wrapTx = (tx: object): object =>
    new Proxy(tx, {
      get(target, prop) {
        if (prop !== 'select') return bind(target, prop);
        return (...a: unknown[]) => {
          const builder = (target as { select: (...x: unknown[]) => object }).select(...a);
          return new Proxy(builder, {
            get(bt, bp) {
              if (bp !== 'from') return bind(bt, bp);
              return (tbl: unknown) => {
                if (blind && tbl === table) {
                  blind = false;
                  return { where: () => ({ limit: () => Promise.resolve([]) }) };
                }
                return (bt as { from: (x: unknown) => unknown }).from(tbl);
              };
            },
          });
        };
      },
    });
  return new Proxy(real, {
    get(target, prop) {
      if (prop === 'transaction')
        return (fn: (tx: object) => unknown, ...rest: unknown[]) =>
          (target as unknown as { transaction: (...x: unknown[]) => unknown }).transaction(
            (tx: object) => fn(wrapTx(tx)),
            ...rest,
          );
      return bind(target, prop);
    },
  }) as unknown as Tx;
}

const key = () => `k${randomUUID().replace(/-/g, '').slice(0, 20)}`;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  const f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur });
  asker = await member('apprentice');
  ustaad = await member('ustaad', 'naya');
});
afterAll(async () => {
  await client.close();
});

const postInput = (idemKey: string) =>
  ({
    kind: 'text',
    body: 'Aaj clutch plate badli',
    correction: 'none',
    media: [],
    tags: [],
    idemKey,
  }) as never;

describe('same idempotency key twice (Q-AUDIT-1 item 2)', () => {
  it('post: two parallel calls both succeed with one row', async () => {
    const idemKey = key();
    const [a, b] = await Promise.all([
      createUstaadPost(t(), asker, postInput(idemKey)),
      createUstaadPost(t(), asker, postInput(idemKey)),
    ]);
    expect(a.id).toBe(b.id);
    const rows = await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.idemKey, idemKey));
    expect(rows).toHaveLength(1);
  });

  it('post: a loser that read before the winner committed gets the winner row, not UNIQUE_VIOLATION', async () => {
    const idemKey = key();
    const first = await createUstaadPost(t(), asker, postInput(idemKey));
    const loser = await createUstaadPost(blindFirstLookup(db, s.ustaadPosts), asker, postInput(idemKey));
    expect(loser.id).toBe(first.id);
    expect(await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.idemKey, idemKey))).toHaveLength(1);
  });

  it('comment: the blind loser returns the original comment', async () => {
    const p = await createUstaadPost(t(), asker, postInput(key()));
    const input = { body: 'Badhiya kaam', correction: 'none', idemKey: key() } as never;
    const first = await commentOnUstaadPost(t(), ustaad, p.id, input);
    const loser = await commentOnUstaadPost(blindFirstLookup(db, s.ustaadComments), ustaad, p.id, input);
    expect(loser.id).toBe(first.id);
  });

  it('question and answer: the blind loser returns the original rows', async () => {
    const ask = {
      title: 'Activa 6G pickup kam hai',
      correction: 'none',
      segmentCode: 'two_wheeler',
      workCode: 'engine',
      reach: 'city',
      hideGarage: true,
      idemKey: key(),
    } as never;
    const q = await askUstaadQuestion(t(), asker, ask);
    const qLoser = await askUstaadQuestion(blindFirstLookup(db, s.ustaadQuestions), asker, ask);
    expect(qLoser.id).toBe(q.id);
    const ans = { body: 'Carburettor saaf karo', correction: 'none', idemKey: key() } as never;
    const a = await answerUstaadQuestion(t(), ustaad, q.code, ans);
    const aLoser = await answerUstaadQuestion(blindFirstLookup(db, s.ustaadAnswers), ustaad, q.code, ans);
    expect(aLoser.id).toBe(a.id);
  });
});
