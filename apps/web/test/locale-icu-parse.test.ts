import { describe, expect, it } from 'vitest';
import { createTranslator, IntlErrorCode } from 'next-intl';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

/**
 * CI 2026-11-29: `next build` failed with "MALFORMED_ARGUMENT" because AI message templates in the locale files used
 * `{{name}}` placeholders, and the build parses every locale string as ICU. Unit tests passed; only the production
 * build caught it. Guard: every string in both locales parses as ICU (server-filled templates use `[[name]]`).
 */
function strings(node: unknown, path: string, out: [string, string][]): [string, string][] {
  if (typeof node === 'string') out.push([path, node]);
  else if (node && typeof node === 'object')
    for (const [k, v] of Object.entries(node)) strings(v, path ? `${path}.${k}` : k, out);
  return out;
}

describe('every locale string is valid ICU (the production build parses them)', () => {
  for (const [name, messages] of [
    ['en', en],
    ['hi', hi],
  ] as const) {
    it(`${name}: no string fails to parse`, () => {
      const bad: string[] = [];
      const t = createTranslator({
        locale: name,
        messages,
        onError: (e) => {
          if (e.code === IntlErrorCode.INVALID_MESSAGE) bad.push(e.message.slice(0, 160));
        },
        getMessageFallback: ({ key }) => key,
      });
      for (const [path] of strings(messages, '', [])) (t as unknown as (k: string) => string)(path);
      expect(bad).toEqual([]);
    });
  }
});
