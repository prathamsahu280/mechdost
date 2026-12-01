// Totals the per-row consistency files the state audit writes (e2e/state-audit/consistency.ts) into a markdown
// summary: counts per check per page, plus the most frequent messages. Prints to stdout (the workflow appends it to
// the job summary) and writes consistency-summary.json next to the files.
// Usage: node apps/web/scripts/state-audit-consistency-summary.mjs <dir> [<dir> ...]
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dirs = process.argv.slice(2);
if (dirs.length === 0) {
  console.error('usage: state-audit-consistency-summary.mjs <dir> [<dir> ...]');
  process.exit(2);
}
const rows = [];
for (const dir of dirs) {
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json') && n !== 'consistency-summary.json'))
    rows.push(JSON.parse(readFileSync(join(dir, f), 'utf8')));
}
const rules = [...new Set(rows.flatMap((r) => Object.keys(r.counts)))].sort();
const byPage = new Map();
const messages = new Map();
for (const r of rows) {
  const page = r.path;
  const acc = byPage.get(page) ?? {};
  for (const [rule, n] of Object.entries(r.counts)) acc[rule] = Math.max(acc[rule] ?? 0, n);
  byPage.set(page, acc);
  for (const f of r.findings) {
    const key = `${f.rule} | ${f.where} | ${f.detail}`;
    messages.set(key, (messages.get(key) ?? 0) + 1);
  }
}
const lines = [`## UI consistency summary (${rows.length} rows)`, ''];
if (rows.length === 0) lines.push('No consistency files found.');
else {
  lines.push(`| page | ${rules.join(' | ')} |`, `|---|${rules.map(() => '---:').join('|')}|`);
  for (const [page, acc] of [...byPage].sort((a, b) => a[0].localeCompare(b[0])))
    lines.push(`| ${page} | ${rules.map((r) => acc[r] ?? 0).join(' | ')} |`);
  lines.push(
    '',
    "Counts per page are the highest value over that page's rows (width, theme, language). Most frequent findings:",
    '',
  );
  for (const [m, n] of [...messages].sort((a, b) => b[1] - a[1]).slice(0, 60)) lines.push(`- x${n} ${m}`);
}
mkdirSync(dirs[0], { recursive: true });
writeFileSync(
  join(dirs[0], 'consistency-summary.json'),
  JSON.stringify(
    {
      rows: rows.length,
      rules,
      pages: Object.fromEntries(byPage),
      top: [...messages].sort((a, b) => b[1] - a[1]).slice(0, 200),
    },
    null,
    1,
  ),
);
console.log(lines.join('\n'));
