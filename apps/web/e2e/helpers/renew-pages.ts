/**
 * Tells the website to renew what it stored, the way the API tells it after a publish (`/api/revalidate`), so a suite never
 * reads pages the build or another suite left in the same build folder. The config gives the website `REVALIDATE_SECRET`.
 */
import type { FullConfig } from '@playwright/test';
import { REVALIDATE_TAGS } from '../../src/lib/revalidate-request.ts';

export async function renewPages(config: FullConfig): Promise<void> {
  const told = await fetch(`${config.projects[0]?.use.baseURL ?? ''}/api/revalidate`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-revalidate-secret': process.env.REVALIDATE_SECRET ?? '',
    },
    body: JSON.stringify({ tags: [...REVALIDATE_TAGS] }),
  });
  if (told.status !== 200) throw new Error(`the website refused to renew its pages: ${String(told.status)}`);
}
