/**
 * `globalSetup` of `playwright.real.config.ts`: the API as the Next server sees it (`server-mock.ts`), then every stored page is
 * renewed. The build had no API, so its ready-made pages say "could not load" for their first minute.
 */
import type { FullConfig } from '@playwright/test';
import { renewPages } from '../helpers/renew-pages.ts';
import startApi from '../state-audit/api-mode/server-mock-setup.ts';

export default async function setup(config: FullConfig): Promise<() => Promise<void>> {
  const stop = await startApi();
  try {
    await renewPages(config);
  } catch (e) {
    await stop();
    throw e;
  }
  return stop;
}
