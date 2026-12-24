// Builds the real-sign-in copy of the web for the API-mode UI audit into apps/web/.next-api (the demo build in
// .next is left alone). Every value below is a public, fake audit value: nothing here is a secret and nothing is
// read from .env (process values win over .env files in Next). The audit's mocked API lives in the browser
// (e2e/state-audit/api-mode); NEXT_PUBLIC_API_URL only names the origin the page.route mock answers.
// Usage (repo root or apps/web): node apps/web/scripts/state-audit-api-build.mjs   (needs about 3 GB free RAM, one build at a time)
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Everything resolves from this file, so it works from the repo root and from apps/web.
const webDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const env = {
  ...process.env,
  NEXT_DIST_DIR: process.env.STATE_AUDIT_DIST ?? '.next-api',
  NEXT_PUBLIC_AUTH_MODE: 'firebase',
  NEXT_PUBLIC_DATA_MODE: 'api',
  NEXT_PUBLIC_API_URL: process.env.STATE_AUDIT_API_ORIGIN ?? 'http://127.0.0.1:4100',
  NEXT_PUBLIC_FIREBASE_API_KEY: 'audit-fake-api-key',
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'audit.invalid',
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'demo-audit',
  NEXT_PUBLIC_FIREBASE_APP_ID: '1:000000000000:web:audit',
  NEXT_PUBLIC_APP_URL: 'http://localhost:3101',
  // As the image for customers is built: every script then ends with the name of its map, 0.5 KB a page (spec 16), so the JS
  // budget weighs what customers download. The maps stay in the build folder; nothing is uploaded.
  SENTRY_SOURCEMAPS: '1',
};
for (const key of [
  'NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST',
  'NEXT_PUBLIC_SENTRY_DSN',
  'NEXT_PUBLIC_TURNSTILE_SITE_KEY',
])
  delete env[key];
// A made-up key for a test that signs in and answers the Cloudflare script itself (`e2e/admin-stuck.api.ts`).
if (process.env.STATE_AUDIT_TURNSTILE_KEY)
  env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = process.env.STATE_AUDIT_TURNSTILE_KEY;

// The public values production sets on top (`STATE_AUDIT_PUBLIC_KEYS=1`, all made up): error reports, web push and
// Turnstile are built in only when they are there, so the JS weight (`playwright.js-budget.config.ts`) is the real one.
// Not for the audit: the "Get updates" sheet would then open over its rows.
if (process.env.STATE_AUDIT_PUBLIC_KEYS === '1')
  Object.assign(env, {
    NEXT_PUBLIC_SENTRY_DSN: 'https://audit@audit.invalid/1',
    NEXT_PUBLIC_SENTRY_ENVIRONMENT: 'production',
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'audit-fake-site-key',
    NEXT_PUBLIC_FIREBASE_VAPID_KEY: 'audit-fake-vapid-key',
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '000000000000',
    NEXT_PUBLIC_MAPTILER_KEY: 'audit-fake-map-key',
  });

const run = (args) => {
  const r = spawnSync('pnpm', args, { cwd: webDir, stdio: 'inherit', env, shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run(['exec', 'node', resolve(webDir, 'scripts', 'copy-map-worker.mjs')]);
run(['exec', 'next', 'build']);
console.log(
  'built apps/web/.next-api: run the audit with pnpm exec playwright test -c playwright.state-audit-api.config.ts',
);
