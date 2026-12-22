// The release browser pass (founder 2026-12-22: "run them before each release", no nightly or cron: Actions minutes
// get scarce when the repository goes private). Runs EVERY browser spec file once:
//   1. the demo-data suite: `playwright test` (playwright.config.ts; desktop 1440 and phone 390), against a demo build;
//   2. the real-sign-in suites with the mocked API: the five specs that have their own config (admin-bell,
//      price-history, product-page, wishlist-heart-api, workshop-apply-api), against the `.next-api` build.
// Not included on purpose: the UI state audit (its own CI job and workflow) and the screenshot tools (visual-review,
// admin-home-demo-shots: need VISUAL_SHOTS / DEMO_HOME_SHOTS); specs that need the real API or the Firebase emulator
// (catalogue-api, pin-area-search, real-auth) skip themselves with their reason.
// Usage (repo root):  node apps/web/scripts/e2e-release.mjs [--skip-build] [--demo-only | --api-only] [--workers=2] [--shard=1/4]
//   about 1.5 hours on a quiet office PC with 2 workers, up to 3 while other work runs.
// Memory: one `next start` and 2 browsers at a time, plus about 3 GB for each build; do not run other heavy work meanwhile.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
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
  'playwright.wishlist.config.ts',
  'playwright.workshop-apply.config.ts',
];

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
const ports = [...(demo ? [3100] : []), ...(api ? [3101, 3103, 3104, 4100] : [])];
for (const port of ports)
  if (await listening(port)) {
    console.error(`Port ${port} is in use. Stop that server first: the tests would run against it.`);
    process.exit(1);
  }

mkdirSync(resolve(webDir, 'test-results'), { recursive: true });
const results = [];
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

if (demo) {
  if (!skipBuild) run('build (demo data)', 'pnpm', ['build']);
  run(
    `demo suite${shard ? ` (shard ${shard})` : ''}`,
    'pnpm',
    [
      'exec',
      'playwright',
      'test',
      `--workers=${workers}`,
      '--reporter=list,json',
      ...(shard ? [`--shard=${shard}`] : []),
    ],
    { PLAYWRIGHT_JSON_OUTPUT_NAME: 'test-results/e2e-release-demo.json' },
  );
}
if (api) {
  if (!skipBuild) run('build (real sign-in, mocked API)', 'node', ['scripts/state-audit-api-build.mjs']);
  for (const config of API_CONFIGS)
    run(`api-mode suite: ${config}`, 'pnpm', ['exec', 'playwright', 'test', '-c', config]);
}

console.log('\n=== e2e release summary');
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.minutes.padStart(6)} min  ${r.label}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
