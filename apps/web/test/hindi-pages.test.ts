import { readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import hi from '@mechdost/shared/i18n/hi.json';
import { describe, expect, it } from 'vitest';
import { HINDI_PAGES, type HindiPage } from '../e2e/real/hindi-pages';
import { apiHooks } from '../e2e/state-audit/api-mode/hooks';
import { buildCases } from '../e2e/state-audit/cases';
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

const lines = Object.values(HINDI_PAGES).flat();
const titleOf = (p: HindiPage) => `${p.path}${p.as ? ` (${p.as})` : ''}`;

/**
 * The words around every page: header, menus, tab bars, footer. They are there while the content loads or has failed, so they
 * prove nothing (review 2026-12-24: the footer's "example" stood for a shared post).
 */
describe('what a line of the crawl expects to see', () => {
  const texts = (value: unknown): string[] =>
    typeof value === 'string' ? [value] : Object.values(value as Record<string, unknown>).flatMap(texts);
  // The bell's group also holds the settings page's texts.
  const bell = Object.entries(hi.bell).flatMap(([key, text]) => (key.startsWith('prefs') ? [] : [text]));
  const frame = texts([hi.nav, hi.tabs, hi.chrome, hi.footer, bell, hi.adminShell, hi.ustaad.shell]);

  it('is never a word of the frame', () => {
    expect(frame.length).toBeGreaterThan(200);
    const weak = lines.filter(({ shows }) =>
      frame.some((text) => (typeof shows === 'string' ? text.includes(shows) : shows.test(text))),
    );
    expect(weak.map(titleOf)).toEqual([]);
  });
});

/**
 * Some states of the audit's rows are behind a tab, a search or a panel, and the audit presses its way there. A line that names
 * such a state has to do the same (`reach`, or its own `act`), or it reads another screen than the one it names.
 */
describe('a state behind a button', () => {
  const cases = buildCases();
  /** A page on which everything is there: it only writes down whether the row's steps press or type something. */
  const recorder = (done: string[]): Page => {
    const presses = ['click', 'fill', 'check', 'selectOption', 'press', 'setInputFiles', 'goto', 'focus'];
    const waits = ['waitFor', 'waitForTimeout', 'waitForLoadState', 'waitForURL', 'evaluate'];
    const anything: unknown = new Proxy(() => undefined, {
      get: (_target, key) => {
        const name = String(key);
        if (name === 'then') return undefined;
        if (name === 'count') return () => Promise.resolve(1);
        if (name === 'url') return () => 'http://localhost/hi';
        if (waits.includes(name)) return () => Promise.resolve();
        if (!presses.includes(name)) return () => anything;
        return () => Promise.resolve(void done.push(name));
      },
    });
    return anything as Page;
  };
  const needsSteps = async ({ row, role, state = {} }: HindiPage) => {
    const found = cases.find((c) => c.code === row);
    if (!found) throw new Error(`no audit row ${row}`);
    const done: string[] = [];
    // The staff rows also check what must not be there, which a page that has everything fails: the presses are what counts.
    await apiHooks
      .prepare(recorder(done), { ...found, auth: role, locale: 'hi', state })
      .catch(() => undefined);
    return done.length > 0;
  };

  it('is opened by the line that names it, and `reach` stands only where it does something', async () => {
    const wrong: string[] = [];
    for (const line of lines) {
      const steps = await needsSteps(line);
      if (steps && !line.reach && !line.act) wrong.push(`${titleOf(line)}: names a state nothing opens`);
      if (!steps && line.reach) wrong.push(`${titleOf(line)}: \`reach\` does nothing`);
    }
    expect(wrong).toEqual([]);
  });
});
