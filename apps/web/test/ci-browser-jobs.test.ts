import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * What the browser jobs of ci.yml promise (source check, review 2026-12-24): a slow package server is no red release, a job
 * that only prints can never stop one, and a test that needed its second try leaves its report.
 */
const ci = readFileSync(resolve(__dirname, '../../../.github/workflows/ci.yml'), 'utf8').replaceAll('\r', '');
const job = (name: string) => {
  const found = ci
    .split(/\n(?= {2}[a-z][\w-]*:\n)/)
    .find((text) => text.trimStart().startsWith(`${name}:\n`));
  if (found === undefined) throw new Error(`no job ${name} in ci.yml`);
  return found;
};
const steps = (name: string) =>
  job(name)
    .split(/\n {6}(?=- )/)
    .slice(1);
const step = (name: string, title: string) => {
  const found = steps(name).find((text) => text.startsWith(`- name: ${title}`));
  if (found === undefined) throw new Error(`no step "${title}" in ${name}`);
  return found;
};
const minutes = (text: string) => Number(/^ +timeout-minutes: (\d+)$/m.exec(text)?.[1] ?? 'NaN');

describe('the browser jobs of CI', () => {
  it('the blocking jobs on the real build wait out a stalled package server (866 s on 2026-12-23)', () => {
    for (const name of ['web-real-mode', 'e2e-real']) {
      expect(minutes(step(name, 'Install Chromium for Playwright')), name).toBeGreaterThanOrEqual(15);
      expect(minutes(job(name)), name).toBeGreaterThanOrEqual(40);
    }
  });

  it('the job that only prints cannot stop a release', () => {
    expect(job('e2e-audit')).toMatch(/^ {4}continue-on-error: true$/m);
    // Its own limit would cancel the run, `continue-on-error` or not: the steps that can hang have to end before it.
    const limits = steps('e2e-audit')
      .map(minutes)
      .filter((m) => !Number.isNaN(m));
    expect(limits).toHaveLength(4);
    expect(limits.reduce((a, b) => a + b, 0)).toBeLessThan(minutes(job('e2e-audit')));
    for (const title of ['UI state audit (core subset)', 'JS weight of the demo build'])
      expect(step('e2e-audit', title)).toContain("if: ${{ steps.chromium.outcome == 'success' }}");
  });

  it('the report of the real suites is kept from a green run too, so a second try is seen', () => {
    const keep = step('e2e-real', 'Keep the report and the traces');
    expect(keep).toContain("if: ${{ !cancelled() && steps.real.outcome != 'skipped' }}");
    expect(keep).toContain('apps/web/playwright-report/real');
  });
});
