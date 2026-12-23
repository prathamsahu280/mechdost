// The release browser pass (founder 2026-12-22: "run them before each release", no nightly or cron: Actions minutes
// get scarce when the repository goes private). Runs EVERY browser spec file once:
//   1. the demo-data suite: `playwright test` (playwright.config.ts; desktop 1440 and phone 390), against a demo build;
//   2. the real-sign-in suites with the mocked API: the ten specs that have their own config (admin-bell, admin-stuck, checkout-sign-in,
//      first-order-offer, price-history, product-page, review-request, sign-in-dead-ends, wishlist-heart-api, workshop-apply-api), against
//      the `.next-api` build, and every spec already moved off demo data (`e2e/real/`, one config: docs/plans/demo-mode-removal.md).
// Not included on purpose: the UI state audit (its own CI job and workflow) and the screenshot tools (visual-review,
// admin-home-demo-shots: need VISUAL_SHOTS / DEMO_HOME_SHOTS); specs that need the real API or the Firebase emulator
// (catalogue-api, pin-area-search, pin-delivery-filters, real-auth) skip themselves with their reason.
// Usage (repo root):  node apps/web/scripts/e2e-release.mjs [--skip-build] [--demo-only | --api-only] [--workers=2] [--shard=1/4]
//   about 1.5 hours on a quiet office PC with 2 workers, up to 3 while other work runs.
// Memory: one `next start` and 2 browsers at a time, plus about 3 GB for each build; do not run other heavy work meanwhile.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const flags = new Map(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
);
const skipBuild = flags.has('skip-build');
const demo = !flags.has('api-only');
const api = !flags.has('demo-only');
const workers = flags.get('workers') ?? '2';
const shard = flags.get('shard');

const API_CONFIGS = [
  'playwright.admin-bell.config.ts',
  'playwright.price-history.config.ts',
  'playwright.product-page.config.ts',
  'playwright.review-request.config.ts',
  'playwright.wishlist.config.ts',
  'playwright.workshop-apply.config.ts',
  'playwright.admin-stuck.config.ts',
  'playwright.sign-in.config.ts',
  'playwright.checkout.config.ts',
  'playwright.real.config.ts',
];

if (!demo && !api) {
  console.error('--demo-only and --api-only together run nothing: pass at most one.');
  process.exit(1);
}

// The demo pass is demo data whatever the machine's .env files say: a value set in the process (even empty) wins over
// them in Next, a deleted one does not. The api pass gets its fake values from state-audit-api-build.mjs.
const DEMO_ENV = {
  NEXT_PUBLIC_DATA_MODE: 'demo',
  NEXT_PUBLIC_AUTH_MODE: 'demo',
  ...Object.fromEntries(
    [
      'API_URL',
      'FIREBASE_API_KEY',
      'FIREBASE_APP_ID',
      'FIREBASE_AUTH_DOMAIN',
      'FIREBASE_AUTH_EMULATOR_HOST',
      'FIREBASE_DATABASE_URL',
      'FIREBASE_MESSAGING_SENDER_ID',
      'FIREBASE_PROJECT_ID',
      'FIREBASE_VAPID_KEY',
      'SENTRY_DSN',
      'TURNSTILE_SITE_KEY',
    ].map((key) => [`NEXT_PUBLIC_${key}`, '']),
  ),
};

// Outside CI, Playwright reuses whatever already listens on its port: refuse, so a stale or foreign server is never
// tested. The demo port cannot be moved: e2e/fixtures/consent-decided.json is bound to localhost:3100.
const listening = (port) =>
  new Promise((done) => {
    const socket = connect({ port, host: 'localhost' });
    socket.on('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.on('error', () => done(false));
  });
const DEMO_PORTS = [3100];
const API_PORTS = [3101, 3103, 3104, 3107, 3108, 3109, 3110, 4100];
async function portsFree(ports) {
  for (const port of ports)
    if (await listening(port)) {
      console.error(`Port ${port} is in use. Stop that server first: the tests would run against it.`);
      return false;
    }
  return true;
}
if (!(await portsFree([...(demo ? DEMO_PORTS : []), ...(api ? API_PORTS : [])]))) process.exit(1);

mkdirSync(resolve(webDir, 'test-results'), { recursive: true });
const results = [];
function fail(label, why) {
  console.error(`${label}: ${why}`);
  results.push({ label: `${label} (${why})`, ok: false, minutes: '0.0' });
}
function run(label, command, args, env = {}) {
  console.log(`\n=== ${label}`);
  const started = Date.now();
  const r = spawnSync(command, args, {
    cwd: webDir,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, ...env },
  });
  const minutes = ((Date.now() - started) / 60000).toFixed(1);
  results.push({ label, ok: r.status === 0, minutes });
  return r.status === 0;
}

// Each build records its mode inside its own folder (a later `next build` removes the note), so --skip-build never
// runs the specs against a build of the other mode.
function built(label, dist, mode, command, args, env) {
  const note = resolve(webDir, dist, 'e2e-build-mode.json');
  if (!skipBuild) {
    if (!run(label, command, args, env)) return false;
    writeFileSync(note, JSON.stringify({ mode }));
    return true;
  }
  try {
    if (JSON.parse(readFileSync(note, 'utf8')).mode === mode) return true;
  } catch {
    // No note: not built by this script.
  }
  fail(label, `${dist} is not a ${mode} build made by this script: run without --skip-build`);
  return false;
}

if (demo && built('build (demo data)', '.next', 'demo', 'pnpm', ['build'], DEMO_ENV)) {
  const label = `demo suite${shard ? ` (shard ${shard})` : ''}`;
  if (!(await portsFree(DEMO_PORTS))) fail(label, 'port in use');
  else
    run(
      label,
      'pnpm',
      [
        'exec',
        'playwright',
        'test',
        `--workers=${workers}`,
        '--reporter=list,json',
        ...(shard ? [`--shard=${shard}`] : []),
      ],
      { ...DEMO_ENV, PLAYWRIGHT_JSON_OUTPUT_NAME: 'test-results/e2e-release-demo.json' },
    );
}
if (
  api &&
  built(
    'build (real sign-in, mocked API)',
    '.next-api',
    'api',
    'node',
    ['scripts/state-audit-api-build.mjs'],
    {
      // A made-up key: admin-stuck signs in and answers Cloudflare's script itself; without one the form says "not a robot".
      STATE_AUDIT_TURNSTILE_KEY: 'audit-fake-site-key',
    },
  )
) {
  for (const config of API_CONFIGS) {
    const label = `api-mode suite: ${config}`;
    if (!(await portsFree(API_PORTS))) fail(label, 'port in use');
    else run(label, 'pnpm', ['exec', 'playwright', 'test', '-c', config]);
  }
}

console.log('\n=== e2e release summary');
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.minutes.padStart(6)} min  ${r.label}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
