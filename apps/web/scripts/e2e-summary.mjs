// Prints a Markdown summary of one Playwright JSON report (the e2e-full workflow's step summary): counts and the
// failing tests with the first line of their error. Usage: node scripts/e2e-summary.mjs <report.json>
import { existsSync, readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file || !existsSync(file)) {
  console.log('No report was written (the run stopped before the tests did).');
  process.exit(0);
}
const report = JSON.parse(readFileSync(file, 'utf8'));
const counts = { passed: 0, failed: 0, flaky: 0, skipped: 0 };
const failures = [];
const walk = (suite, titles = []) => {
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests) {
      const where = `${spec.file} › ${[...titles, spec.title].join(' › ')} [${t.projectName}]`;
      if (t.status === 'expected') counts.passed++;
      else if (t.status === 'skipped') counts.skipped++;
      else if (t.status === 'flaky') counts.flaky++;
      else {
        counts.failed++;
        const message = (t.results.at(-1)?.error?.message ?? '').replace(/\u001b\[[0-9;]*m/g, '');
        failures.push(`- ${where}: ${message.split('\n')[0]?.slice(0, 160) ?? ''}`);
      }
    }
  }
  for (const child of suite.suites ?? []) walk(child, child.title ? [...titles, child.title] : titles);
};
for (const suite of report.suites ?? []) walk(suite);
console.log(
  `### Browser tests\n\n${counts.passed} passed, ${counts.failed} failed, ${counts.flaky} flaky, ${counts.skipped} skipped\n`,
);
if (failures.length > 0)
  console.log(
    `${failures.slice(0, 60).join('\n')}${failures.length > 60 ? `\n- … and ${String(failures.length - 60)} more` : ''}\n`,
  );
