/**
 * The admin's own switches `ui.admin_home_today` and `ui.admin_analytics_glance` (founder 2026-12-25) are nobody else's business: they
 * travel in the staff-only overview, and no answer a signed-out visitor can get names them or carries their value.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let open: string[] = [];

interface Doc {
  paths: Record<string, Record<string, { security?: unknown[] } | undefined>>;
}

beforeAll(async () => {
  ctx = await buildApp();
  const doc = (await (await ctx.app.request('/openapi.json')).json()) as Doc;
  open = Object.entries(doc.paths)
    .filter(([path, item]) => item.get && !item.get.security?.length && !path.includes('{'))
    .map(([path]) => (path.startsWith('/v1') ? path : `/v1${path}`));
}, 60_000);

describe('the switch of the admin Home', () => {
  it('is refused to a signed-out caller, with the overview that carries it', async () => {
    const res = await ctx.app.request('/v1/admin/overview');
    expect(res.status).toBe(401);
    expect(await res.text()).not.toMatch(/homeToday|admin_home|analyticsGlance|admin_analytics_glance/);
  });

  it('is in no public answer', async () => {
    // The public flags and the site's settings are among them, or this test looks at nothing.
    expect(open.length).toBeGreaterThan(10);
    expect(open.some((p) => p.includes('motion'))).toBe(true);
    const answered: string[] = [];
    for (const path of open) {
      const res = await ctx.app.request(path);
      const text = await res.text();
      expect(text, path).not.toMatch(/homeToday|admin_home|analyticsGlance|admin_analytics_glance/);
      if (res.status === 200) answered.push(path);
    }
    expect(answered.length).toBeGreaterThan(8);
  }, 60_000);
});
