/**
 * Like `server-mock-setup.ts`, but when the audit API origin is already answering (another suite on this machine runs
 * the same mock) it uses that one instead of failing. For the small focused suites (`playwright.ustaad-feed.config.ts`)
 * that run beside others on a shared development PC.
 */
import { createConnection } from 'node:net';
import { AUDIT_API_ORIGIN } from './session.ts';
import setup from './server-mock-setup.ts';

function taken(): Promise<boolean> {
  const origin = new URL(AUDIT_API_ORIGIN);
  return new Promise((resolve) => {
    const s = createConnection({ host: origin.hostname, port: Number(origin.port) });
    s.once('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.once('error', () => {
      resolve(false);
    });
  });
}

export default async function setupShared(): Promise<() => Promise<void>> {
  if (await taken()) return () => Promise.resolve();
  return setup();
}
