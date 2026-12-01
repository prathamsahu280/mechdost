import { describe, expect, it, vi } from 'vitest';
import { isVersionSkewError, reloadOnceForNewVersion } from '../src/lib/version-skew';

/**
 * Founder 2026-12-01: checkout showed the error page while paying. The deploy swapped the site at 00:35–00:36 IST and
 * the order was placed at 00:36:27: the open page still ran the old build, asked for a file the new build no longer
 * has, and the error boundary caught it. A reload fixed it. These errors now reload the page once instead.
 */
describe('isVersionSkewError', () => {
  it.each([
    ['webpack chunk', Object.assign(new Error('Loading chunk 812 failed.'), { name: 'ChunkLoadError' })],
    ['css chunk', new Error('Loading CSS chunk 31 failed.')],
    [
      'dynamic import (Chrome)',
      new TypeError('Failed to fetch dynamically imported module: https://x/_next/a.js'),
    ],
    ['dynamic import (Firefox)', new TypeError('error loading dynamically imported module')],
    ['dynamic import (Safari)', new TypeError('Importing a module script failed.')],
    [
      'server action from the old build',
      new Error(
        'Failed to find Server Action "7f3a". This request might be from an older or newer deployment.',
      ),
    ],
  ])('%s', (_label, error) => {
    expect(isVersionSkewError(error)).toBe(true);
  });

  it.each([
    ['ordinary render error', new Error('Cannot read properties of undefined')],
    ['network error on an API call', new TypeError('Failed to fetch')],
    ['not an error', 'Loading chunk'],
    ['null', null],
  ])('%s is not', (_label, error) => {
    expect(isVersionSkewError(error)).toBe(false);
  });
});

function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe('reloadOnceForNewVersion', () => {
  it('reloads on a skew error and remembers the time', () => {
    const reload = vi.fn();
    const store = memoryStore();
    expect(reloadOnceForNewVersion(new Error('Loading chunk 1 failed.'), { store, reload, now: 1_000 })).toBe(
      true,
    );
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does not reload twice within a minute (no reload loop when the file is really missing)', () => {
    const reload = vi.fn();
    const store = memoryStore();
    const err = new Error('Loading chunk 1 failed.');
    reloadOnceForNewVersion(err, { store, reload, now: 1_000 });
    expect(reloadOnceForNewVersion(err, { store, reload, now: 30_000 })).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
    expect(reloadOnceForNewVersion(err, { store, reload, now: 1_000 + 61_000 })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('never reloads for other errors', () => {
    const reload = vi.fn();
    expect(reloadOnceForNewVersion(new Error('boom'), { store: memoryStore(), reload, now: 1 })).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload when storage is blocked (cannot prove it is not a loop)', () => {
    const reload = vi.fn();
    const store = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(reloadOnceForNewVersion(new Error('Loading chunk 1 failed.'), { store, reload, now: 1 })).toBe(
      false,
    );
    expect(reload).not.toHaveBeenCalled();
  });
});
