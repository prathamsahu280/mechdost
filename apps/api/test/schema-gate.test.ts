/** The API and the worker do not start without a migration they cannot do without (review 2026-12-25): orders would break, quietly. */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, sql, type TestDb } from '@mechdost/db/testing';
import type { Tx } from '@mechdost/db/repo';
import { setLogSink } from '../src/logger';
import { schemaGate } from '../src/schema-gate';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let lines: string[] = [];
let exits: number[] = [];
const gate = (on: Tx = db as unknown as Tx) =>
  schemaGate(on, { exit: (code) => exits.push(code), tries: 2, waitMs: 1 });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  setLogSink((line) => lines.push(line));
});
afterAll(async () => {
  setLogSink(() => undefined);
  await client.close();
});
beforeEach(() => {
  lines = [];
  exits = [];
});

describe('the start', () => {
  it('goes on with every migration applied', async () => {
    await gate();
    expect([exits, lines]).toEqual([[], []]);
  });

  it('stops without the column of 0183, and the log names the migration', async () => {
    await db.execute(sql`alter table whatsapp_optouts rename column marketing_off_at to not_there`);
    try {
      await gate();
    } finally {
      await db.execute(sql`alter table whatsapp_optouts rename column not_there to marketing_off_at`);
    }
    expect(exits).toEqual([1]);
    expect(lines.join('\n')).toContain('migration_missing');
    expect(lines.join('\n')).toContain('0183_wa_campaigns');
  });

  it('a database that does not answer is asked again and is no proof: the health check decides', async () => {
    let asked = 0;
    const down = {
      execute: () => {
        asked += 1;
        return Promise.reject(new Error('no connection'));
      },
    } as unknown as Tx;
    await gate(down);
    expect(asked).toBe(2);
    expect(exits).toEqual([]);
  });

  it('both processes ask before they do anything else with the database', () => {
    for (const file of ['server.ts', 'worker.ts'])
      expect(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), file).toMatch(
        /createDb\(config\.databaseUrl,[^;]+;\nawait schemaGate\(db,/u,
      );
  });
});
