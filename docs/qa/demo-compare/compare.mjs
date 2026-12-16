import { readFileSync } from 'node:fs';
const load = (p) => {
  const j = JSON.parse(readFileSync(p, 'utf8'));
  const out = new Map();
  const walk = (suite, path) => {
    const here = suite.title && !suite.title.endsWith('.ts') ? [...path, suite.title] : path;
    for (const spec of suite.specs ?? []) {
      const title = `${suite.file ?? ''} › ${[...here, spec.title].join(' › ')}`.replace(/^ › /, '');
      for (const t of spec.tests ?? []) {
        const res = t.results ?? [];
        const last = res[res.length - 1];
        const status = t.status; // expected | unexpected | flaky | skipped
        out.set(title + ` [${t.projectName}]`, { status, last: last?.status, file: suite.file ?? spec.file });
      }
    }
    for (const s of suite.suites ?? []) walk({ ...s, file: s.file ?? suite.file }, here);
  };
  for (const s of j.suites) walk(s, []);
  return out;
};
const [a, b] = [load(process.argv[2]), load(process.argv[3])];
const bad = (r) => r && r.status === 'unexpected';
const count = (m) => {
  const c = { expected: 0, unexpected: 0, flaky: 0, skipped: 0 };
  for (const r of m.values()) c[r.status] = (c[r.status] ?? 0) + 1;
  return c;
};
console.log('MAIN', JSON.stringify(count(a)), 'BRANCH', JSON.stringify(count(b)));
const keys = new Set([...a.keys(), ...b.keys()]);
const both = [],
  onlyBranch = [],
  onlyMain = [],
  missing = [];
for (const k of keys) {
  const m = a.get(k),
    br = b.get(k);
  if (!m || !br) {
    missing.push(k + (m ? ' (only on main)' : ' (only on branch)'));
    continue;
  }
  if (bad(m) && bad(br)) both.push(k);
  else if (bad(br)) onlyBranch.push(k);
  else if (bad(m)) onlyMain.push(k);
}
console.log(
  'BOTH',
  both.length,
  'ONLY_BRANCH',
  onlyBranch.length,
  'ONLY_MAIN',
  onlyMain.length,
  'MISSING',
  missing.length,
);
console.log('--ONLY_BRANCH--\n' + onlyBranch.join('\n'));
console.log('--ONLY_MAIN--\n' + onlyMain.join('\n'));
console.log('--MISSING--\n' + missing.join('\n'));
console.log('--BOTH--\n' + both.join('\n'));
