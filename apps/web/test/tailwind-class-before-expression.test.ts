/**
 * Tailwind finds classes by scanning the source for whole words. A class written straight against `${` in a template
 * (`lg:bottom-6${open ? ' x' : ''}`) is not a whole word to it, so the class is never generated and the style silently
 * does not exist (live bug 2026-12-16: the undo message floated 80 px above the bottom on computers). Every class that
 * touches `${` must also appear elsewhere as a whole word; the fix is a space before the `${`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = new URL('../src/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

/** The static text before each `${` inside the template literal starting at `start` (the backtick). */
function templateParts(src: string, start: number): { before: string[]; end: number } {
  const before: string[] = [];
  let i = start + 1;
  let text = '';
  while (i < src.length) {
    const c = src.charAt(i);
    if (c === '\\') {
      text += src.slice(i, i + 2);
      i += 2;
    } else if (c === '`') {
      return { before, end: i };
    } else if (c === '$' && src[i + 1] === '{') {
      before.push(text);
      text = '';
      i += 2;
      for (let depth = 1; i < src.length && depth > 0; i += 1) {
        const d = src.charAt(i);
        if (d === '{') depth += 1;
        else if (d === '}') depth -= 1;
        else if (d === '`') i = templateParts(src, i).end;
        else if (d === "'" || d === '"') {
          const q = d;
          i += 1;
          while (i < src.length && src[i] !== q) i += src[i] === '\\' ? 2 : 1;
        }
      }
    } else {
      text += c;
      i += 1;
    }
  }
  return { before, end: i };
}

/** Class-looking words that touch a `${` inside a className template. */
export function glued(src: string): string[] {
  const found: string[] = [];
  for (const m of src.matchAll(/className=\{`/g)) {
    const { before } = templateParts(src, m.index + m[0].length - 1);
    for (const text of before) {
      const word = /(\S+)$/.exec(text)?.[1];
      if (word && !/\s$/.test(text)) found.push(word);
    }
  }
  return found;
}

describe('classes written straight against ${', () => {
  it('finds the live bug (the undo toast)', () => {
    const old =
      "className={`fixed inset-x-4 bottom-[calc(5rem)] z-[60] lg:bottom-6${bar ? ' undo-toast-rise' : ''}`}";
    expect(glued(old)).toEqual(['lg:bottom-6']);
    expect(glued("className={`fixed lg:bottom-6 ${bar ? 'x' : ''}`}")).toEqual([]);
  });

  it('no class in the code touches ${ unless it is also written whole somewhere else', () => {
    const all = files(SRC).map((f) => [f, readFileSync(f, 'utf8')] as const);
    const corpus = all.map(([, s]) => s).join('\n');
    const css = all
      .filter(([f]) => f.endsWith('.css'))
      .map(([, s]) => s)
      .join('\n');
    const whole = (w: string) =>
      [
        ...corpus.matchAll(
          new RegExp(`(?<![\\w:\\[\\]/.%()-])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'g'),
        ),
      ].length;
    const bad = all.flatMap(([f, s]) =>
      glued(s)
        // a class that is also written as a whole word elsewhere is generated anyway
        // (a prefix of the site's own CSS classes, e.g. `.pp-hide-x`, is written in the stylesheet, not generated)
        .filter((w) => whole(w) < 2 && !css.includes(`.${w}`))
        .map((w) => `${f.slice(SRC.length)}: ${w}`),
    );
    expect(bad).toEqual([]);
  });
});
