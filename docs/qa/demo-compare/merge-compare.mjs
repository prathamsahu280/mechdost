// node merge-compare.mjs <main.tsv> <branch-partial-failures.txt> <branch-rest.json> [<branch-from-file>]
// Main: tsv (status, "file > suite > title"). Branch: the rest-run JSON plus the failure lines of the earlier partial run;
// a test of the partial run that is not listed with a "(retry #1)" failure counts as passed (the partial run has no JSON).
import { readFileSync } from 'node:fs';
const [tsv, partial, restJson] = process.argv.slice(2);
const main = new Map();
for (const l of readFileSync(tsv, 'utf8').split('\n').filter(Boolean)) {
  const i = l.indexOf('\t');
  main.set(l.slice(i + 1).replace(/^e2e\//, ''), l.slice(0, i));
}
const rest = new Map();
const walk = (s, p) => {
  const h = s.title && !s.title.endsWith('.ts') ? [...p, s.title] : p;
  for (const sp of s.specs ?? [])
    for (const t of sp.tests ?? [])
      rest.set(`${s.file ?? sp.file} > ${[...h, sp.title].join(' > ')}`.replace(/^e2e\//, ''), t.status);
  for (const c of s.suites ?? []) walk({ ...c, file: c.file ?? s.file }, h);
};
for (const s of JSON.parse(readFileSync(restJson, 'utf8')).suites) walk(s, []);
const key = (line) => {
  let t = line.replace(/^\S+\s+\d+ \[desktop\] › /, '').replace(/ \(\d+(\.\d+)?(ms|s|m)\)$/, '');
  const retry = / \(retry #1\)$/.test(t);
  t = t
    .replace(/ \(retry #1\)$/, '')
    .replace(/\\/g, '/')
    .replace(/^e2e\//, '')
    .replace(/^(\S+\.spec\.ts):\d+:\d+ › /, '$1 > ')
    .replace(/ › /g, ' > ');
  return { t, retry };
};
const partialFail = new Set();
for (const l of readFileSync(partial, 'utf8').split('\n').filter(Boolean)) {
  const { t, retry } = key(l);
  if (retry) partialFail.add(t.trim());
}
const branch = new Map();
for (const k of main.keys())
  if (!rest.has(k)) branch.set(k, partialFail.has(k) ? 'unexpected' : 'expected(assumed)');
for (const [k, v] of rest) branch.set(k, v);
for (const k of partialFail) if (!branch.has(k)) branch.set(k, 'unexpected');
const bad = (s) => s === 'unexpected';
const cnt = (m) => {
  const c = {};
  for (const v of m.values()) c[v] = (c[v] ?? 0) + 1;
  return c;
};
console.log('MAIN', JSON.stringify(cnt(main)));
console.log('BRANCH(merged)', JSON.stringify(cnt(branch)));
const both = [],
  onlyB = [],
  onlyM = [],
  missing = [];
for (const k of new Set([...main.keys(), ...branch.keys()])) {
  const m = main.get(k),
    b = branch.get(k);
  if (m === undefined || b === undefined) {
    missing.push(`${k} (${m === undefined ? 'only on branch' : 'only on main'})`);
    continue;
  }
  if (bad(m) && bad(b)) both.push(k);
  else if (bad(b)) onlyB.push(k);
  else if (bad(m)) onlyM.push(k);
}
console.log(
  'BOTH',
  both.length,
  'ONLY_BRANCH',
  onlyB.length,
  'ONLY_MAIN',
  onlyM.length,
  'MISSING',
  missing.length,
);
console.log(
  '--ONLY_BRANCH--\n' +
    onlyB.join('\n') +
    '\n--ONLY_MAIN--\n' +
    onlyM.join('\n') +
    '\n--MISSING--\n' +
    missing.join('\n') +
    '\n--BOTH--\n' +
    both.join('\n'),
);
