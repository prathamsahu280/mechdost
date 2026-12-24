import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import hi from '../src/i18n/hi.json';
import { SETTING_KEYS } from '../src/settings';
import { USTAAD_SETTING_KEYS } from '../src/ustaad/settings';

/**
 * Every admin setting is read by some code (founder 2026-12-24: 21 settings in the console did nothing). A key of either
 * registry must be named, as a quoted string, in a source file that is not the registry itself, not a list of labels or
 * help texts, and not sample data. A new setting that nothing reads fails here: read it, or do not add it.
 *
 * Reading is recognised by name only: the test cannot tell a real use from a forgotten constant, so review still matters.
 */
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SOURCES = ['packages/shared/src', 'packages/db/src', 'packages/ui/src', 'apps/api/src', 'apps/web/src'];

/** The registries, and the files that only name a key to give it a label, a help text, a section or a sample value. */
const NOT_A_READER = [
  'packages/shared/src/settings.ts',
  'packages/shared/src/ustaad/settings.ts',
  'apps/web/src/lib/admin-setting-labels.ts',
  'apps/web/src/lib/admin-ustaad-view.ts',
  'apps/web/src/components/portal/admin-settings-api.tsx',
  'apps/web/src/demo/',
];

/** Read through a name built from parts, so the whole key is never written out. The reader is checked below. */
const BUILT_FROM_PARTS: readonly { key: RegExp; reader: string; text: string }[] = [
  { key: /^api\.\w+_per_minute$/, reader: 'apps/api/src/rate-limit/api-limits.ts', text: 'apiLimitsFrom(' },
  {
    key: /^delivery\.max_load_\w+_kg$/,
    reader: 'packages/db/src/repo/delivery-common.ts',
    text: '`delivery.max_load_${v}_kg`',
  },
  {
    key: /^ustaad\.promo\.place\.\w+$/,
    reader: 'packages/db/src/repo/ustaad/promotions.ts',
    text: '`ustaad.promo.place.${slot}`',
  },
];

/**
 * Known to be unread: the console shows the setting before the work behind it exists, and its help text says so. The value is the
 * help text's key and where the work is written down. Keep this list short.
 */
const NOT_READ_YET: Readonly<Record<string, { help: string; work: string }>> = {
  // The deletion job is built with the delivery agent launch and blocks it (founder 2026-12-24; spec 24 "Before launch", Q-DA3).
  'delivery.document_retention_days': {
    help: 'help_delivery_document_retention_days',
    work: 'docs/specs/24-delivery-agents.md',
  },
};

function sourceFiles(dir: string): string[] {
  return readdirSync(ROOT + dir, { withFileTypes: true }).flatMap((e) => {
    const path = `${dir}/${e.name}`;
    if (e.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|mts)$/.test(e.name) && !NOT_A_READER.some((x) => path.startsWith(x)) ? [path] : [];
  });
}

const files = SOURCES.flatMap(sourceFiles);
const quoted = new Set<string>();
for (const f of files)
  for (const m of readFileSync(ROOT + f, 'utf8').matchAll(/(['"])([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)\1/g))
    if (m[2]) quoted.add(m[2]);

const allKeys: readonly string[] = [...SETTING_KEYS, ...USTAAD_SETTING_KEYS];
const fromParts = (key: string) => BUILT_FROM_PARTS.find((p) => p.key.test(key));

describe('admin settings are read by the code', () => {
  it('scans the source of every package', () => {
    expect(files.length).toBeGreaterThan(1000);
    expect(allKeys.length).toBeGreaterThan(300);
  });

  it('no setting is named only in the registry, the labels and the tests', () => {
    const unread = allKeys.filter((k) => !quoted.has(k) && !fromParts(k) && !(k in NOT_READ_YET));
    expect(unread).toEqual([]);
  });

  it('the readers of keys built from parts still build them', () => {
    for (const p of BUILT_FROM_PARTS) {
      expect(
        allKeys.some((k) => p.key.test(k)),
        `${p.key} matches no setting`,
      ).toBe(true);
      expect(readFileSync(ROOT + p.reader, 'utf8')).toContain(p.text);
    }
  });

  it('a setting not read yet is still in the registry, says so in its help text and has its work written down', () => {
    const helps = (l: typeof en | typeof hi) => l.adminSettings as Record<string, string>;
    for (const [key, { help, work }] of Object.entries(NOT_READ_YET)) {
      expect(allKeys, key).toContain(key);
      expect(quoted.has(key), `${key} is read now: take it off the list`).toBe(false);
      expect(helps(en)[help], key).toMatch(/not active yet/);
      expect(helps(hi)[help], key).toMatch(/अभी चालू नहीं/);
      expect(readFileSync(ROOT + work, 'utf8'), key).toContain(key);
    }
  });
});
