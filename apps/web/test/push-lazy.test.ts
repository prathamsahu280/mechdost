import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Spec 16 (JS budget): the Firebase messaging library (`@firebase/messaging`, ~30 KB) may load only after a person
 * taps "Turn on" or "Turn off". The import graph proves it without a build:
 *   1. only `lib/push/enable-push.ts` mentions the package;
 *   2. every reference to `enable-push` anywhere is a dynamic `import(...)`, never a static `import ... from`;
 *   3. the bell's always-loaded shell imports nothing heavy (the bell chunk is itself a dynamic import).
 * A change that breaks any of these fails here, before it reaches a bundle.
 */
const src = fileURLToPath(new URL('../src/', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}
const all = files(src).map((path) => ({
  path: relative(src, path).replaceAll('\\', '/'),
  text: readFileSync(path, 'utf8'),
}));

describe('Firebase messaging loads only after "Turn on"', () => {
  it('only enable-push.ts mentions @firebase/messaging', () => {
    const users = all.filter((f) => f.text.includes('@firebase/messaging')).map((f) => f.path);
    expect(users).toEqual(['lib/push/enable-push.ts']);
  });

  it('nothing imports enable-push statically', () => {
    for (const f of all) {
      if (f.path === 'lib/push/enable-push.ts') continue;
      expect(f.text, f.path).not.toMatch(/^\s*import\s[^;]*from\s+['"][^'"]*enable-push['"]/m);
      expect(f.text, f.path).not.toMatch(/^\s*export\s[^;]*from\s+['"][^'"]*enable-push['"]/m);
    }
    const dynamic = all.filter((f) => /import\(\s*['"][^'"]*enable-push['"]\s*\)/.test(f.text));
    expect(dynamic.length).toBeGreaterThan(0);
  });

  it('the Turn on button asks the browser only inside the tap handler (no permission call on load)', () => {
    const calls = all.filter((f) => /requestPermission\s*\(/.test(f.text)).map((f) => f.path);
    // The My Garage bay asks for motion sensors (device tilt) inside the Tilt button's click, never on load.
    expect(calls).toEqual(['components/garage/g-bay.tsx', 'lib/push/enable-push.ts']);
    const bay = all.find((f) => f.path === 'components/garage/g-bay.tsx')?.text ?? '';
    expect(bay).toMatch(/function toggleTilt\(\)[\s\S]*requestPermission\(\)/);
    const card = all.find((f) => f.path === 'components/notices/push-card.tsx')?.text ?? '';
    // enablePush runs from click handlers (`turnOn`), never from an effect.
    expect(card).not.toMatch(/useEffect\([^)]*enablePush/s);
  });

  it('the bell shell loads its chunk dynamically and imports no API or Firebase code itself', () => {
    const shell = all.find((f) => f.path === 'components/notices/bell.tsx')?.text ?? '';
    expect(shell).toMatch(/import\('\.\/bell-controller'\)/);
    // No `next/dynamic` in the header path: its loader runtime cost every page 1.5 KB gz (A/B build 2026-11-15).
    expect(shell).not.toMatch(/from\s+['"]next\/dynamic['"]/);
    expect(shell).not.toMatch(/from\s+['"]@\/lib\/(notices-api|push|auth\/firebase)/);
    expect(shell).not.toMatch(/@firebase|firebase\//);
  });

  it('no always-loaded module imports the Firebase app or auth SDK for the bell or push', () => {
    for (const path of [
      'components/site/header.tsx',
      'components/notices/bell.tsx',
      'components/notices/use-notice-refresh.ts',
      'components/notices/push-prompt-slot.tsx',
      'lib/notices-view.ts',
      'lib/push/push-state.ts',
    ]) {
      const text = all.find((f) => f.path === path)?.text ?? '';
      expect(text, path).not.toMatch(/from\s+['"]@firebase\//);
    }
  });

  it('the check for a leftover subscription is on every page: no static import, the key pinned, the rest lazy', () => {
    const text = (path: string) => all.find((f) => f.path === path)?.text ?? '';
    const gate = text('lib/push/leftover.ts');
    expect(gate).not.toMatch(/^\s*import\s/m);
    expect(gate).toMatch(/import\('\.\/drop-subscription'\)/);
    const keysIn = (path: string) =>
      [...text(path).matchAll(/'(md\.push\.(?:deviceId|stop|of))'/g)].map((m) => m[1]);
    expect(new Set(keysIn('lib/push/leftover.ts'))).toEqual(new Set(keysIn('lib/push/push-state.ts')));
    expect(keysIn('lib/push/leftover.ts')).toHaveLength(3);
    expect(keysIn('lib/push/push-state.ts')).toEqual(expect.arrayContaining(keysIn('lib/push/in-doubt.ts')));
    // Only the sign-out code, itself fetched on the click, may import the clean-up statically.
    const direct = all
      .filter((f) => /from\s+['"][^'"]*drop-subscription['"]/.test(f.text))
      .map((f) => f.path);
    expect(direct).toEqual(['lib/push/forget-device.ts']);
    expect(text('lib/push/drop-subscription.ts')).not.toMatch(/from\s+['"](@firebase\/|\.\.\/notices-api)/);
  });
});
