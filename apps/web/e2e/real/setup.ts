/**
 * `globalSetup` of `playwright.real.config.ts`: the API as the Next server sees it (`server-mock.ts`), then the website is told
 * to renew what it stored, the way the API tells it after a publish (`/api/revalidate`). The build had no API, so its ready-made
 * pages say "could not load" for their first minute.
 */
import type { FullConfig } from '@playwright/test';
import { REVALIDATE_TAGS } from '../../src/lib/revalidate-request.ts';
import startApi from '../state-audit/api-mode/server-mock-setup.ts';

export default async function setup(config: FullConfig): Promise<() => Promise<void>> {
  const stop = await startApi();
  const site = config.projects[0]?.use.baseURL ?? '';
  const told = await fetch(`${site}/api/revalidate`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-revalidate-secret': process.env.REVALIDATE_SECRET ?? '',
    },
    body: JSON.stringify({ tags: [...REVALIDATE_TAGS] }),
  });
  if (told.status !== 200) {
    await stop();
    throw new Error(`the website refused to renew its pages: ${String(told.status)}`);
  }
  return stop;
}
