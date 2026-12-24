import { readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HINDI_PAGES } from '../e2e/real/hindi-pages';
import { REAL_ACCOUNT_SECTIONS, REAL_ADMIN_SECTIONS } from '../e2e/state-audit/model-api';

/**
 * Hard rule 10 says a new page passes the Hindi gate in the same change. The crawl opens the addresses of a list
 * (`e2e/real/hindi-pages.ts`), so a page nobody added would never be read: this test finds it.
 */
const APP = resolve(__dirname, '../src/app/[locale]');
const paths = Object.values(HINDI_PAGES)
  .flat()
  .map((p) => p.path.split('?')[0] ?? '');

function routes(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return routes(full);
    // A folder in brackets, `(portal)`, only groups files: it is not part of the address.
    const address = relative(APP, dir)
      .split(/[\\/]/)
      .filter((part) => !/^\(.+\)$/.test(part));
    return name === 'page.tsx' ? [`/${address.join('/')}`] : [];
  });
}

/** Pages the crawl does not open, and why. A page that gets a line in the crawl leaves this list (last test). */
const AGENT =
  'the delivery agent portal has no answers on the real build yet: stage 3, in the demo crawl until then';
const NOT_CRAWLED: Readonly<Record<string, string>> = {
  '/garage': 'My Vehicles has no answers on the real build yet: stage 6, in the demo crawl until then',
  '/partner/delivery': AGENT,
  '/partner/delivery/history': AGENT,
  '/partner/delivery/jobs': AGENT,
  '/partner/delivery/jobs/[jobId]': AGENT,
  '/partner/delivery/profile': AGENT,
};

const matches = (route: string) => {
  const pattern = new RegExp(`^${route.replace(/\[\.{3}[^\]]+\]/g, '.+').replace(/\[[^\]]+\]/g, '[^/]+')}$`);
  return paths.some((p) => pattern.test(p));
};

describe('the Hindi crawl knows every page', () => {
  const all = routes(APP);

  it('each page of the website is opened, or is named with its reason', () => {
    expect(all.length).toBeGreaterThan(60);
    expect(all.filter((r) => !matches(r) && !(r in NOT_CRAWLED))).toEqual([]);
  });

  it('each section of the account and of the admin console is opened', () => {
    const at = (base: string, s: string) => (s === 'overview' ? base : `${base}/${s}`);
    expect(REAL_ACCOUNT_SECTIONS.map((s) => at('/account', s)).filter((p) => !paths.includes(p))).toEqual([]);
    expect(REAL_ADMIN_SECTIONS.map((s) => at('/admin', s)).filter((p) => !paths.includes(p))).toEqual([]);
  });

  it('the list of exceptions holds only pages that exist and are not opened', () => {
    expect(Object.keys(NOT_CRAWLED).filter((r) => !all.includes(r) || matches(r))).toEqual([]);
  });
});
