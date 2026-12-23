#!/usr/bin/env node
/**
 * Local gate: run only the tests a change can affect, plus a 2-3 minute smoke set.
 * CI keeps running everything; this is the local pre-push gate.
 *
 *   node scripts/test-affected.mjs            affected tests only (diff vs origin/main + working tree)
 *   node scripts/test-affected.mjs --smoke    smoke set only
 *   node scripts/test-affected.mjs --plan     print the plan, run nothing
 *   node scripts/test-affected.mjs --full     fall back to `pnpm test` (everything)
 *   node scripts/test-affected.mjs --no-smoke affected tests only, skip the smoke set
 *
 * Run it as `pnpm test:affected` (extra flags after `--`). CI always runs everything.
 *
 * Rules
 *  1. Files changed = `git diff --name-only origin/main...HEAD` + uncommitted + untracked.
 *  2. Per package, `vitest related --run <changed files>` runs every test whose import graph reaches a changed file
 *     (shared is consumed as source, so a change in packages/shared/src reaches api/web/db through the same graph).
 *  3. Tests that read source files as text (no import) are invisible to `related`: a text-scan map finds them by
 *     the path strings they mention, and tests that walk a directory (readdirSync) run when anything under it changed.
 *  4. A test file that changed is always run.
 *  5. Migrations / db schema (packages/db/src/schema, migrations/*.sql) -> the db integrity files + api tests that
 *     import the repositories, via rule 2, and the whole db "integrity" tier (names matching INTEGRITY below).
 *  6. Config / lockfile / vitest config / CI / tooling changes -> --full.
 *  7. Packages run one after another, never together (low-memory PC).
 *  8. Smoke set always runs last (skip with --no-smoke).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const args = new Set(process.argv.slice(2));
const norm = (p) => p.split(sep).join('/');

// ---- 1. changed files -------------------------------------------------------------------------------------------
const git = (a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
let base = process.env.AFFECTED_BASE ?? 'origin/main'; // AFFECTED_BASE=HEAD~3 to try it on an older diff
try {
  git(['rev-parse', '--verify', base]);
} catch {
  base = 'main';
}
const diffed = [
  ...new Set([
    ...git(['diff', '--name-only', '--no-renames', `${base}...HEAD`]),
    ...git(['diff', '--name-only', '--no-renames', 'HEAD']),
    ...git(['ls-files', '--others', '--exclude-standard']),
  ]),
];
const changed = diffed.filter((f) => existsSync(join(ROOT, f)));
// A deleted or renamed source file cannot be mapped to its importers any more (they are found through the file), so
// it forces the full run. Deleted test files are fine.
const deletedSources = diffed.filter(
  (f) => !existsSync(join(ROOT, f)) && !/\.test\.tsx?$/.test(f) && /\.(tsx?|mjs|css|json|sql)$/.test(f),
);

const PKGS = {
  shared: { dir: 'packages/shared', tests: 'test' },
  db: { dir: 'packages/db', tests: 'test' },
  api: { dir: 'apps/api', tests: 'test' },
  web: { dir: 'apps/web', tests: 'test' },
};

// ---- 6. things that mean "everything" ---------------------------------------------------------------------------
const FULL_TRIGGERS = [
  /^pnpm-lock\.yaml$/,
  /^pnpm-workspace\.yaml$/,
  /(^|\/)package\.json$/,
  /^turbo\.json$/,
  /(^|\/)tsconfig[^/]*$/,
  /^eslint\.config\./,
  /^patches\//,
  /^\.githooks\//,
  /vitest\.config\./,
  /global-setup\.ts$/,
  /^\.github\/workflows\//,
  /^packages\/shared\/test\/(source-hygiene|tooling-hooks)/,
  // Deploy, shared UI tokens, tooling and env: tests read these as text or through the build, not through imports.
  /^deploy\//,
  /^packages\/ui\//,
  /^scripts\//,
  /^\.env\.example$/,
  /^\.claude\//,
  /^\.githooks\//,
  /(^|\/)Dockerfile[^/]*$/,
  /(^|\/)docker-compose[^/]*$/,
  /(^|\/)compose[^/]*\.ya?ml$/,
];
const triggers = [...changed, ...deletedSources].filter(
  (f) => deletedSources.includes(f) || FULL_TRIGGERS.some((re) => re.test(f)),
);
if (args.has('--full') || triggers.length) {
  console.log(
    `[affected] ${args.has('--full') ? '--full' : `config/tooling changed or a source file was deleted (${triggers.join(', ')})`}: running everything`,
  );
  if (!args.has('--plan'))
    process.exit(spawnSync('pnpm', ['test'], { cwd: ROOT, stdio: 'inherit', shell: true }).status ?? 1);
  process.exit(0);
}

// ---- smoke set (about 2-3 min; names are matched against test files, see the audit report) ------------------------
const SMOKE = {
  shared: [/^(money|ids|coins|coupon|gst|i18n|state|order-state|service-state|refund|idempot)/],
  db: [
    /^(integrity|payments|customer-orders|shop-orders|refunds|coins|coupons|service-bill-payments|service-requests|order-cancel|delivery-code|rls|stock)/,
  ],
  api: [
    /^(checkout|payments|quote-payments|service-bill-payments|refunds|my-refunds|admin-catalogue-role-leak|seller-cannot-order|shop-orders|coupons|coins|auth\.test|razorpay)/,
  ],
  web: [
    // demo-mode-shrinks walks src with a scanner, so rules 2 and 3 do not find it for a changed .ts file.
    /^(ui-consistency|client-messages-coverage|session-ended|storefront-session|no-reload-navigation|state-audit-checker|demo-mode-shrinks)/,
  ],
}; // measured 2026-12-21: about 111 s of vitest on the founder PC (shared 3 s, db 43 s, api 48 s, web 18 s)
const INTEGRITY = /integrity|stock|invoice|idempot|assignment|outbox|version|state-machine|rls|ledger/;

function smokePick(pkg) {
  return listTests(pkg).filter((t) => SMOKE[pkg].some((re) => re.test(t.split('/').pop())));
}

function listTests(pkg) {
  const dir = join(ROOT, PKGS[pkg].dir, PKGS[pkg].tests);
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      e.isDirectory()
        ? walk(p)
        : /\.test\.tsx?$/.test(e.name) && out.push(norm(relative(join(ROOT, PKGS[pkg].dir), p)));
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

// ---- 3. text-scan map: tests that mention a path or walk a directory ---------------------------------------------
function textScanHits(pkg, files) {
  const hits = new Set();
  for (const t of listTests(pkg)) {
    const src = readFileSync(join(ROOT, PKGS[pkg].dir, t), 'utf8');
    if (!/readFileSync|readdirSync|readFile\(/.test(src)) continue;
    const mentioned = [
      ...src.matchAll(/['"`]([^'"`\n]*\.(?:tsx?|css|json|sql|ya?ml|mjs|sh)|[^'"`\n]*\/)['"`]/g),
    ].map((m) => m[1].replace(/^(\.\.\/)+|^\.\//, ''));
    const walks = /readdirSync/.test(src);
    for (const f of files) {
      if (mentioned.some((m) => m.length > 3 && (f.endsWith(m) || f.includes(m)))) hits.add(t);
      if (walks && /\/(src|app|components)\//.test(f)) hits.add(t);
    }
  }
  return [...hits];
}

// ---- plan ----------------------------------------------------------------------------------------------------------
const plan = [];
const schemaChanged = changed.some((f) => /^packages\/db\/(src\/schema|migrations)/.test(f));
for (const [pkg, { dir }] of Object.entries(PKGS)) {
  const mine = changed.filter((f) => f.startsWith(dir + '/')).map((f) => f.slice(dir.length + 1));
  // a shared change can reach every package through the import graph
  const reach =
    pkg === 'shared'
      ? mine
      : [...mine, ...changed.filter((f) => f.startsWith('packages/shared/src/')).map((f) => join(ROOT, f))];
  if (!reach.length && !(pkg === 'db' && schemaChanged)) continue;
  const own = changed
    .filter((f) => f.startsWith(dir + '/test/') && /\.test\.tsx?$/.test(f))
    .map((f) => f.slice(dir.length + 1));
  const scans = textScanHits(pkg, [...mine, ...changed.filter((f) => f.startsWith('packages/shared/src/'))]);
  const extra = pkg === 'db' && schemaChanged ? listTests('db').filter((t) => INTEGRITY.test(t)) : [];
  plan.push({
    pkg,
    dir,
    related: reach.filter((f) => !f.includes('/test/')),
    forced: [...new Set([...own, ...scans, ...extra])],
  });
}

const run = (cwd, argv) =>
  spawnSync('pnpm', ['exec', 'vitest', ...argv], { cwd: join(ROOT, cwd), stdio: 'inherit', shell: true })
    .status ?? 1;
console.log(`[affected] base ${base}, ${changed.length} changed files`);
for (const p of plan)
  console.log(`[affected] ${p.pkg}: related(${p.related.length}) + forced(${p.forced.length})`);
const emptySmoke = Object.keys(PKGS).filter((pkg) => smokePick(pkg).length === 0);
if (emptySmoke.length) {
  console.error(
    `[affected] SMOKE LIST RESOLVES TO ZERO FILES for: ${emptySmoke.join(', ')}. A smoke test was renamed or merged; update SMOKE in scripts/test-affected.mjs.`,
  );
  process.exit(2);
}
if (args.has('--plan')) {
  for (const pkg of Object.keys(PKGS)) console.log(`[affected] smoke ${pkg}: ${smokePick(pkg).length} files`);
  process.exit(0);
}

let failed = 0;
const track = (status) => {
  if (status) failed = 1;
}; // keep running the other packages after a failure
if (!args.has('--smoke')) {
  for (const p of plan) {
    // 7. one package at a time
    if (p.related.length) track(run(p.dir, ['related', '--run', ...p.related]));
    if (p.forced.length) track(run(p.dir, ['run', ...p.forced]));
  }
}
if (args.has('--no-smoke') && !plan.some((p) => p.related.length || p.forced.length)) {
  console.error(
    'test-affected: nothing to run (no affected tests and --no-smoke). Refusing to pass with zero tests.',
  );
  process.exit(2);
}
if (!args.has('--no-smoke')) {
  for (const pkg of Object.keys(PKGS)) {
    const pick = smokePick(pkg);
    track(run(PKGS[pkg].dir, ['run', ...pick]));
  }
}
process.exit(failed ? 1 : 0);
