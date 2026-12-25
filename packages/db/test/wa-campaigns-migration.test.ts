/**
 * Migration 0183 by hand (spec 10 "Campaigns"): over a database at 0182, twice, and over a fresh one that already has it. It lands with its
 * tables closed, never opens them again, and touches no row that was there.
 */
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { postgis } from '@electric-sql/pglite-postgis';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { createTestDb, migrationsFolder } from '../src/testing';

const text = readFileSync(join(migrationsFolder, '0183_wa_campaigns.sql'), 'utf8');
const TABLES = ['wa_campaign_events', 'wa_campaign_reached', 'wa_campaign_recipients', 'wa_campaigns'];

const closed = async (client: PGlite) => {
  const { rows } = await client.query<{ name: string; rls: boolean; grants: number }>(
    `select c.relname as name, c.relrowsecurity as rls,
       (select count(*)::int from information_schema.role_table_grants g
         where g.table_name = c.relname and g.grantee in ('anon', 'authenticated')) as grants
     from pg_class c where c.relname = any($1) order by 1`,
    [TABLES],
  );
  return rows;
};
const CLOSED = TABLES.map((name) => ({ name, rls: true, grants: 0 }));

describe('over a database at 0182', () => {
  let client: PGlite;
  let folder: string;
  beforeAll(async () => {
    // Every migration before this one, as production has them.
    folder = mkdtempSync(join(tmpdir(), 'mechdost-0182-'));
    cpSync(migrationsFolder, folder, { recursive: true });
    for (const f of readdirSync(folder)) if (f > '0183' && f.endsWith('.sql')) rmSync(join(folder, f));
    const journal = JSON.parse(readFileSync(join(folder, 'meta', '_journal.json'), 'utf8')) as {
      entries: { tag: string }[];
    };
    journal.entries = journal.entries.filter((e) => e.tag < '0183');
    writeFileSync(join(folder, 'meta', '_journal.json'), JSON.stringify(journal));
    client = await PGlite.create({ extensions: { postgis, citext, pg_trgm, btree_gist } });
    await client.exec('CREATE SCHEMA IF NOT EXISTS extensions; SET search_path TO public, extensions;');
    await migrate(drizzle(client), { migrationsFolder: folder });
  });
  afterAll(async () => {
    await client.close();
    rmSync(folder, { recursive: true, force: true });
  });

  it('adds the four closed tables and the column, twice without harm, and keeps the opt-outs', async () => {
    expect(await closed(client)).toEqual([]);
    const index = 'a'.repeat(43);
    await client.query(
      `insert into whatsapp_optouts (number_index, off, decided_at) values ($1, true, now())`,
      [index],
    );
    await client.exec(text);
    expect(await closed(client)).toEqual(CLOSED);
    await client.exec(text);
    expect(await closed(client)).toEqual(CLOSED);
    const { rows } = await client.query('select number_index, off, marketing_off_at from whatsapp_optouts');
    expect(rows).toEqual([{ number_index: index, off: true, marketing_off_at: null }]);
  });
});

describe('over a fresh database that has it', () => {
  it('changes nothing, and the history stays append-only', async () => {
    const { client } = await createTestDb();
    await client.query(
      `insert into wa_campaigns (key, title, template_key, once_group, audience, consent_basis, consent_note, language, link_source,
         link_medium, link_campaign, link_content, batch_size, window_from_hour, window_to_hour)
       values ('kept-1', 'Kept', 'x.y', 'some_group', 'imported_list', 'number_given_to_us', 'They gave them.', 'hi', 'a', 'b', 'c', '', 50, 10, 19)`,
    );
    await client.query(
      `insert into wa_campaign_events (campaign_id, kind) select id, 'created' from wa_campaigns`,
    );
    await client.exec(text);
    await client.exec(text);
    expect((await client.query('select key, version from wa_campaigns')).rows).toEqual([
      { key: 'kept-1', version: 1 },
    ]);
    await expect(client.query(`update wa_campaign_events set count = 1`)).rejects.toThrow();
    await expect(client.query(`delete from wa_campaign_events`)).rejects.toThrow();
    await client.close();
  });
});
