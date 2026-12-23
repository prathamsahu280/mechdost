import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { preProcessFile } from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Demo mode is being removed in stages (founder, 2026-12-23; plan: docs/plans/demo-mode-removal.md). Until it is gone
 * it must not grow: no new demo file, and no further production file that imports demo code. `demo-mode-allowlist.json`
 * holds what existed on 2026-12-23. A stage that deletes or frees a file deletes its line here too (a line without its
 * file fails), so the list only gets shorter. Never add a line: build the real screen, and test it on the real build
 * with the mocked API (the plan's "test pattern").
 */
const SRC = resolve(__dirname, '..', 'src');
const LIST = join(__dirname, 'demo-mode-allowlist.json');
/** The length of the two lists. Lower a number when its list gets shorter; it is never raised. 2026-12-23: 64 and 146. */
const SIZE = { files: 64, importers: 146 };

/** `demo/…`, `…/demo.ts`, `vehicles-demo.tsx`, `demo-source.ts`; not `democracy.ts`. */
const isDemo = (path: string) => /(^|[/-])demo([/.-])/.test(path);
const posix = (file: string) => relative(SRC, file).replaceAll('\\', '/');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** The file of an import inside `src`, or null for a package. */
function target(from: string, spec: string): string | null {
  const base = spec.startsWith('@/')
    ? join(SRC, spec.slice(2))
    : spec.startsWith('.')
      ? resolve(dirname(from), spec)
      : null;
  if (base === null) return null;
  const found = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
    .map((end) => base + end)
    .find((file) => existsSync(file) && statSync(file).isFile());
  return posix(found ?? base);
}

/** Every import form counts: static, type-only (it blocks the deletion as well), re-export and `import()`. */
const importsDemo = (file: string) =>
  preProcessFile(readFileSync(file, 'utf8')).importedFiles.some((i) =>
    isDemo(target(file, i.fileName) ?? ''),
  );

const files = walk(SRC).filter((f) => /\.(tsx?|json)$/.test(f));
const today = {
  files: files.map(posix).filter(isDemo).sort(),
  importers: files
    .filter((f) => /\.tsx?$/.test(f) && !isDemo(posix(f)) && importsDemo(f))
    .map(posix)
    .sort(),
};
const allowed = JSON.parse(readFileSync(LIST, 'utf8')) as typeof today;

describe('demo mode only gets smaller', () => {
  it('no new demo file', () => {
    expect(today.files.filter((f) => !allowed.files.includes(f))).toEqual([]);
  });

  it('no further production file imports demo code', () => {
    expect(today.importers.filter((f) => !allowed.importers.includes(f))).toEqual([]);
  });

  it('a removed or freed file leaves the list', () => {
    expect(allowed.files.filter((f) => !today.files.includes(f))).toEqual([]);
    expect(allowed.importers.filter((f) => !today.importers.includes(f))).toEqual([]);
  });

  it('the two lists have the length written above, so a new line cannot hide behind a removed one', () => {
    expect({ files: allowed.files.length, importers: allowed.importers.length }).toEqual(SIZE);
  });
});
