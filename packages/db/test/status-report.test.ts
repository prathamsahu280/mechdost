import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readStatusCounts } from '../src/repo';
import { createTestDb } from '../src/testing';

let db: Awaited<ReturnType<typeof createTestDb>>['db'];
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
beforeAll(async () => {
  ({ db, client } = await createTestDb());
});
afterAll(async () => {
  await client.close();
});

describe('readStatusCounts', () => {
  it('returns integer counts for an empty window without error (every table and column exists)', async () => {
    const r = await readStatusCounts(
      db as never,
      new Date('2026-01-01T00:00:00Z'),
      new Date('2026-01-02T00:00:00Z'),
    );
    expect(r).toEqual({ visitors: 0, signups: 0, orders: 0, roadside: 0, applications: 0 });
  });
});
