import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';
import { CONSENT_INIT_SCRIPT, CONSENT_KEY } from '../src/lib/consent-init';

/** Runs the pre-paint script against a stored value and says whether it marked the page. */
function marks(stored: string | null, blocked = false): boolean {
  const attrs: Record<string, string> = {};
  runInNewContext(CONSENT_INIT_SCRIPT, {
    localStorage: {
      getItem: (k: string) => {
        if (blocked) throw new Error('blocked');
        return k === CONSENT_KEY ? stored : null;
      },
    },
    document: {
      documentElement: {
        setAttribute: (k: string, v: string) => {
          attrs[k] = v;
        },
      },
    },
    JSON,
  });
  return 'data-consent-open' in attrs;
}

const valid = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ analytics: false, version: CONSENT_NOTICE_VERSION, at: '2026-11-30T03:00:00Z', ...over });

// Speed pass 2026-11-30: the banner is server-rendered and shown before hydration only on a device without a choice.
describe('consent pre-paint script', () => {
  it('marks a first visit', () => {
    expect(marks(null)).toBe(true);
  });
  it('leaves a device with a choice for this notice alone', () => {
    expect(marks(valid())).toBe(false);
    expect(marks(valid({ analytics: true }))).toBe(false);
  });
  it('asks again for an older notice, a broken value or blocked storage', () => {
    expect(marks(valid({ version: '2020-01-01' }))).toBe(true);
    expect(marks('{not json')).toBe(true);
    expect(marks(valid({ analytics: 'yes' }))).toBe(true);
    expect(marks(valid(), true)).toBe(true);
  });
  it('runs in the root layout head and the banner is hidden by CSS unless marked', () => {
    const root = join(__dirname, '..', 'src');
    expect(readFileSync(join(root, 'app', '[locale]', 'layout.tsx'), 'utf8')).toMatch(
      /__html: CONSENT_INIT_SCRIPT/,
    );
    expect(readFileSync(join(root, 'app', '[locale]', 'globals.css'), 'utf8')).toMatch(
      /html:not\(\[data-consent-open\]\) \[data-consent-banner\]\s*\{\s*display: none;/,
    );
  });
});
