import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INT4_MAX, VersionInt } from '@mechdost/shared/version';

const ROOTS = ['src/routes', '../../packages/shared/src'];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : [],
  );
}

describe('client-sent row versions (audit 2026-12-09, M1)', () => {
  it('accept 1 up to the integer column maximum, refuse the rest', () => {
    expect(VersionInt.safeParse(1).success).toBe(true);
    expect(VersionInt.safeParse(INT4_MAX).success).toBe(true);
    expect(VersionInt.safeParse(INT4_MAX + 1).success).toBe(false);
    expect(VersionInt.safeParse(99_999_999_999).success).toBe(false);
    expect(VersionInt.safeParse(0).success).toBe(false);
  });

  it('no request schema leaves a version unbounded (use VersionInt)', () => {
    const bad: string[] = [];
    for (const root of ROOTS)
      for (const f of files(root)) {
        const lines = readFileSync(f, 'utf8').split(/\r?\n/);
        lines.forEach((l, i) => {
          if (/[vV]ersion\w*(: | = )z\.(coerce\.)?number\(\)\.int\(\)\.min\(1\)(?!\.max)/.test(l))
            bad.push(`${f}:${i + 1}`);
        });
      }
    expect(bad).toEqual([]);
  });
});
