/**
 * Header search "Pages" document (founder 2026-12-02, spec 02): empty until saved, compare-and-set, cleaned on save
 * (unsafe custom paths refused), audited and counted; a stored row that no longer validates reads as empty.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { SEARCH_NAV_KEY, events, getSearchNav, saveSearchNav, type Tx } from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let staff = '';

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-nav', name: 'Asha Admin' }).returning())[0]!.id;
});

afterAll(async () => {
  await client.close();
});

describe('search destinations document', () => {
  it('is empty until saved, then versioned, audited and counted', async () => {
    expect(await getSearchNav(t())).toEqual({ value: { entries: {}, custom: [] }, version: null });

    const saved = await saveSearchNav(t(), {
      value: {
        entries: { roadside: { hidden: true }, my_garage: { keywords: ['Parking'] } },
        custom: [
          { id: 'diwali', href: '/offers', titleEn: 'Diwali sale', titleHi: 'दिवाली सेल', keywords: [] },
        ],
      },
      expectedVersion: null,
      staffUserId: staff,
    });
    expect(saved.version).toBeGreaterThanOrEqual(1);
    expect(saved.value.entries.my_garage?.keywords).toEqual(['parking']);

    await expect(
      saveSearchNav(t(), { value: { entries: {}, custom: [] }, expectedVersion: null, staffUserId: staff }),
    ).rejects.toMatchObject({ code: 'STALE_SETTING' });

    const again = await saveSearchNav(t(), {
      value: { entries: {}, custom: [] },
      expectedVersion: saved.version,
      staffUserId: staff,
    });
    expect(again.version).toBeGreaterThan(saved.version);

    const audit = await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'search_nav.saved'));
    expect(audit).toHaveLength(2);
    const ev = await db.select().from(events).where(eq(events.event, 'admin_search_nav_saved'));
    expect(ev[0]?.props).toEqual({ edited: 2, hidden: 1, custom: 1 });
  });

  it('refuses an unsafe custom path with SEARCH_NAV_INVALID', async () => {
    const { version } = await getSearchNav(t());
    await expect(
      saveSearchNav(t(), {
        value: {
          entries: {},
          custom: [{ id: 'x1', href: 'https://evil.example', titleEn: 'X', titleHi: 'X', keywords: [] }],
        },
        expectedVersion: version,
        staffUserId: staff,
      }),
    ).rejects.toMatchObject({ code: 'SEARCH_NAV_INVALID', details: { problem: 'custom_href' } });
  });

  it('a stored row that no longer validates reads as the empty document', async () => {
    await db
      .update(s.settings)
      .set({ value: { custom: 'nope' } })
      .where(eq(s.settings.key, SEARCH_NAV_KEY));
    expect((await getSearchNav(t())).value).toEqual({ entries: {}, custom: [] });
  });
});
