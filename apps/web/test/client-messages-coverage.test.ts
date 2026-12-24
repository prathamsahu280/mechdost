/**
 * Every client component's texts reach the browser (UI state audit 2026-11-16: real-sign-in screens showed raw keys such as
 * `workshopTier1.f_low`, because the page's `ClientMessages` list did not name the group). Checked for **each**
 * `<ClientMessages>` on its own since 2026-12-24: the list of the demo's half of a page used to cover for the real one, and a
 * list elsewhere on the page for its neighbour, so the live booking form showed `areaSearch.hint` and the feed's staff menu
 * its keys while this test was green. How a page is read: `helpers/message-providers.ts`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findGaps, short, SRC, unreadable, type Gap } from './helpers/message-providers';

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
const files = walk(SRC).filter((f) => f.endsWith('.tsx'));
const pages = files.filter((f) => /[\\/]\[locale\][\\/](?:.*[\\/])?(?:page|error|loading)\.tsx$/.test(f));

/** The soft-ask's general moment gets its text as props (no client provider on the browse pages: JS budget). */
const propFed = (g: Gap) =>
  g.ns === 'softAsk' && readFileSync(join(SRC, g.page), 'utf8').includes('<PushSoftAskGeneral');
const lines = (gaps: readonly Gap[]) => [
  ...new Set(
    gaps
      .filter((g) => !propFed(g))
      .map((g) => `${g.provider} lacks ${g.ns} (used in ${g.via}, page ${g.page})`),
  ),
];

// The whole website is read once, in about 6 s; on a busy machine more.
describe('each ClientMessages hands over the texts of the components inside it', () => {
  const found = findGaps(pages);

  it('no provider lacks a text group, and no client component with texts stands without a provider', () => {
    expect(lines(found.gaps)).toEqual([]);
  });

  /** A provider nobody walked would be a provider nobody checked. */
  it('reaches every provider of the website, except those of the demo', () => {
    const all = files.flatMap((f) => {
      const text = readFileSync(f, 'utf8').split('\n');
      return text.flatMap((line, i) =>
        line.includes('<ClientMessages') ? [`${short(f)}:${String(i + 1)}`] : [],
      );
    });
    expect(all.length).toBeGreaterThan(70);
    const missed = all.filter((at) => !found.providers.has(at)).map((at) => at.replace(/:\d+$/, ''));
    expect(missed.sort()).toEqual([
      // The demo's workshop page and reviews; they go with stages 7 and 9 of docs/plans/demo-mode-removal.md.
      'app/[locale]/workshops/[slug]/page.tsx',
      'components/reviews/reviews-section.tsx',
    ]);
  });

  /** A group whose name is put together at run time is invisible: each such helper is written down in the walk. */
  it('knows every helper that builds the name of a group', () => {
    expect([...unreadable].sort()).toEqual([
      'components/auth/staff-resign-in-card.tsx',
      'components/ustaad/common.tsx',
      'components/ustaad/feed/social-common.tsx',
    ]);
  });
});

describe('the walk finds what the older, page-wide check let through', () => {
  const page = (path: string) => [join(SRC, 'app', '[locale]', path, 'page.tsx')];
  const without = (file: string, group: string, nth = 0) => {
    const text = readFileSync(join(SRC, file), 'utf8');
    const at = [...text.matchAll(new RegExp(`'${group.replace('.', '\\.')}',?`, 'g'))][nth];
    if (!at) throw new Error(`${file} does not name ${group} ${String(nth + 1)} times`);
    return { [file]: text.slice(0, at.index) + text.slice(at.index + at[0].length) };
  };

  it('the real workshop page without the texts of the PIN field, although the demo page beside it has them', () => {
    const file = 'components/workshops/workshop-profile-api.tsx';
    const [gap, ...more] = lines(findGaps(page('workshops/[slug]'), without(file, 'areaSearch')).gaps);
    expect(more).toEqual([]);
    expect(gap).toMatch(/^components\/workshops\/workshop-profile-api\.tsx:\d+ lacks areaSearch /);
  });

  it('the feed without the staff texts, although the story row above it has them', () => {
    const file = 'app/[locale]/ustaad/page.tsx';
    const gaps = lines(findGaps(page('ustaad'), without(file, 'ustaad.staff', 1)).gaps);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatch(/^app\/\[locale\]\/ustaad\/page\.tsx:\d+ lacks ustaad\.staff /);
  });

  it('a group that a helper names by its argument', () => {
    const file = 'app/[locale]/ustaad/learn/page.tsx';
    expect(lines(findGaps(page('ustaad/learn'), without(file, 'ustaad.learn')).gaps)[0]).toContain(
      'lacks ustaad.learn',
    );
  });
});
