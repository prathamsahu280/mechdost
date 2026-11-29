import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Live outage 2026-11-29: the garage loader ran its reads with Promise.all on the shared pool; two garage opens took
 * every pool connection and all API routes timed out (504). Guard: the garage read path awaits its queries one by one.
 */
describe('the garage read path never runs DB reads in parallel', () => {
  for (const file of ['garage-read.ts', 'garage-common.ts']) {
    it(file, () => {
      const src = readFileSync(new URL(`../src/repo/${file}`, import.meta.url), 'utf8')
        .split('\n')
        .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
        .join('\n');
      expect(src).not.toMatch(/Promise\.all\s*\(/);
    });
  }
});
