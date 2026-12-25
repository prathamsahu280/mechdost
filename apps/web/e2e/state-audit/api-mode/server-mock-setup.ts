/**
 * Playwright `globalSetup` of the API-mode audit: puts `serverReply` (`server-mock.ts`) on the audit API origin
 * (`127.0.0.1:4100`) for the length of the run, so the Next server's own fetches while rendering are answered
 * instead of refused. Runs inside Playwright's process (its TypeScript loader resolves the shared package, which
 * plain Node cannot). The returned function is the teardown. Nothing here is imported by `src/` or any image.
 */
import { createServer, type Server } from 'node:http';
import type { FullConfig } from '@playwright/test';
import { AUDIT_API_ORIGIN } from './session.ts';
import { serverReply } from './server-mock.ts';

/**
 * The home page as it was built has no offer (no API answered during the build), and a page kept for a minute gives its next
 * visitor the stored copy. Playwright's own "is the server up?" visit comes before this API and may even start a copy without the
 * offer that is stored a moment later. So: ask until the offer is there and still there some seconds on, or the first rows look at a
 * page without the block.
 */
async function freshHome(base: string): Promise<void> {
  for (const path of ['/', '/hi'])
    for (let there = 0, tries = 0; there < 2 && tries < 150; tries += 1) {
      const html = await fetch(base + path)
        .then((res) => res.text())
        .catch(() => '');
      there = html.includes('id="first-order-offer"') ? there + 1 : 0;
      if (there < 2) await new Promise((resolve) => setTimeout(resolve, there === 1 ? 4000 : 500));
    }
}

export default async function setup(config?: FullConfig): Promise<() => Promise<void>> {
  const origin = new URL(AUDIT_API_ORIGIN);
  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', AUDIT_API_ORIGIN);
    const reply = serverReply(req.method ?? 'GET', url.pathname, url.searchParams);
    res.writeHead(reply.status, {
      'content-type': 'application/json; charset=utf-8',
      // The page's own script reads the price history of another size from here (a public read).
      'access-control-allow-origin': '*',
    });
    res.end(JSON.stringify(reply.body));
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', (e: NodeJS.ErrnoException) => {
      reject(
        new Error(
          e.code === 'EADDRINUSE'
            ? `the audit API origin ${AUDIT_API_ORIGIN} is already taken: stop what is listening there (a leftover audit run?)`
            : e.message,
        ),
      );
    });
    server.listen(Number(origin.port), origin.hostname, () => {
      resolve();
    });
  });
  const base = config?.projects[0]?.use.baseURL;
  if (base) await freshHome(base);
  return () =>
    new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
      server.closeAllConnections();
    });
}
