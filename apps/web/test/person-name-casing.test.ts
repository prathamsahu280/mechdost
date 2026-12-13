import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { emptyJoinDraft } from '../src/lib/ustaad/join';

/**
 * Founder 2026-12-13: one person showed as "SATYAJIT SARANGI" in one place and "Satyajit sarangi" in another. Rule: a
 * name is shown exactly as the person typed it, on every surface, in no transformed case. The two spellings came from
 * typing the name twice (account, then the network join); the join now starts from the account's spelling.
 */
const SRC = join(__dirname, '..', 'src');
const css = (p: string) => readFileSync(join(SRC, 'app', '[locale]', 'ustaad', p), 'utf8');

describe('person names keep the spelling they were typed in', () => {
  it('no name style transforms case', () => {
    for (const file of ['ustaad-id.css', 'ustaad.css']) {
      const blocks = css(file).match(/[^{}]*\{[^}]*\}/g) ?? [];
      for (const b of blocks)
        if (/\.u-(id-name|medal-name|id-sub)\b/.test(b.split('{')[0] ?? ''))
          expect(b, b).not.toMatch(/text-transform/);
    }
  });

  it('the join form starts the name from the account name, not from nothing', () => {
    const src = readFileSync(join(SRC, 'components', 'ustaad', 'join', 'join-flow.tsx'), 'utf8');
    expect(src).toMatch(/session\?\.name\.trim\(\) \?\? ''\)\.slice\(0, 60\)/);
    expect(src).toContain('prefilled.current');
    expect(src).toMatch(/d\.displayName === '' \? \{ \.\.\.d, displayName: accountName \}/);
    expect(emptyJoinDraft({ name: 'Satyajit sarangi' }).displayName).toBe('Satyajit sarangi');
  });

  it('no component lays a case transform on a name element', () => {
    const hits: string[] = [];
    const walk = (d: string): void => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.tsx'))
          for (const line of readFileSync(p, 'utf8').split('\n'))
            if (
              /className=.*\b(uppercase|capitalize|lowercase)\b/.test(line) &&
              /displayName|\.name\}|userName/.test(line)
            )
              hits.push(`${p}: ${line.trim()}`);
      }
    };
    walk(join(SRC, 'components'));
    expect(hits).toEqual([]);
  }, 60_000);
});
