/** The Workshops tab's example-card switch over HTTP (2026-12-18): public, on by default, admin-controlled. */
import { beforeAll, describe, expect, it } from 'vitest';
import * as s from '@mechdost/db/schema';
import { buildApp } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
beforeAll(async () => {
  ctx = await buildApp();
});

const enabled = async () =>
  ((await (await ctx.app.request('/v1/workshop-example-preview')).json()) as { enabled: boolean }).enabled;

describe('workshops.example_preview (API)', () => {
  it('is on by default, off when the admin switches it off, on again after', async () => {
    expect(await enabled()).toBe(true);
    await ctx.db.insert(s.settings).values({ key: 'workshops.example_preview', cityId: null, value: false });
    expect(await enabled()).toBe(false);
    await ctx.db
      .insert(s.settings)
      .values({ key: 'workshops.example_preview', cityId: null, value: true })
      .onConflictDoUpdate({ target: [s.settings.cityId, s.settings.key], set: { value: true } });
    expect(await enabled()).toBe(true);
  });
});
