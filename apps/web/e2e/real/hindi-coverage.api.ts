/**
 * THE HINDI GATE ON THE BUILD CUSTOMERS GET (hard rule 10; founder 2026-11-02: "it shouldnt happen anywhere … have it properly
 * checked from now on"). Every page of `hindi-pages.ts` on `/hi`, computer and phone, with Hindi records from the pretend API:
 * visible text, labels, placeholders, titles, picture texts and the tab's title may hold no word in Latin letters outside
 * `test/hindi-allowlist.ts`. Text people typed is marked `data-user-content` and left out. Each page must also show something
 * only the loaded page can say, answer with its own status, and ask the API for nothing unanswered (`open.ts`).
 * The demo crawl (`e2e/hindi-coverage.spec.ts`) stays beside it until its last page has moved (docs/plans/demo-mode-removal.md).
 */
import type { Page } from '@playwright/test';
import { latinOffenders } from '../../test/hindi-allowlist.ts';
import { scopeText } from '../state-audit/geometry.ts';
import { settle } from '../state-audit/harness.ts';
import { typedWords, withoutEcho } from '../state-audit/hindi-echo.ts';
import { HINDI_PAGES } from './hindi-pages.ts';
import { expect, reachState, test } from './open.ts';

const heard = (page: Page) => page.evaluate(scopeText, { scope: 'body' });

/**
 * Everything a person sees or hears on the page, typed text included. A page made ready at build time, without an API, is shown
 * once more to its first visitor while a fresh one is made (`setup.ts` marks them all as old), so it may be loaded again; what
 * was typed or pressed (`steps`) is gone then, and is done again.
 */
async function showsItsContent(page: Page, what: string | RegExp, steps: () => Promise<void>) {
  const all = async () =>
    [await page.locator('body').innerText(), ...(await heard(page))].join('\n').replace(/[^\S\n]+/g, ' ');
  const there = (text: string) => (typeof what === 'string' ? text.includes(what) : what.test(text));
  for (let load = 0; load < 2; load += 1) {
    const inTime = expect.poll(async () => there(await all()), { timeout: 4_000 }).toBe(true);
    if (await inTime.then(() => true).catch(() => false)) return;
    await page.reload();
    await settle(page);
    await steps();
  }
  if (typeof what === 'string') await expect.poll(all).toContain(what);
  else await expect.poll(all).toMatch(what);
}

for (const [group, pages] of Object.entries(HINDI_PAGES))
  test.describe(`Hindi, ${group}`, () => {
    for (const { path, as, shows, reach, act, status = 200, knownEnglish = [], ...who } of pages)
      test(`/hi${path === '/' ? '' : path}${as ? ` (${as})` : ''}`, async ({ page, open }) => {
        const opening = { ...who, path, locale: 'hi' as const };
        const steps = async () => {
          if (reach) await reachState(page, opening);
          if (act) await act(page);
        };
        expect(await open(opening)).toBe(status);
        await steps();
        await showsItsContent(page, shows, steps);
        const text = [await page.title(), ...(await heard(page))].join('\n');
        const english = latinOffenders(withoutEcho(text, typedWords(path)));
        expect(
          english.filter((word) => !knownEnglish.includes(word)),
          'English on a Hindi page: translate it (or mark typed text with data-user-content)',
        ).toEqual([]);
        if (knownEnglish.length > 0)
          expect(english, 'the reported bug is fixed: take `knownEnglish` off this line').not.toEqual([]);
      });
  });
