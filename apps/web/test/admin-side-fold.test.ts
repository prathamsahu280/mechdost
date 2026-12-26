import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindAdminPerson } from '../src/lib/admin-person';
import { isFoldShortcut, readFolded, setFolded } from '../src/components/portal/admin-ia/side-fold';

/** Founder 2026-12-26: "the sidebar could be like toggleable so we can get more space". */
const kept = new Map<string, string>();
beforeEach(() => {
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    },
    dispatchEvent: () => true,
  });
});
afterEach(() => {
  kept.clear();
  bindAdminPerson(null);
  vi.unstubAllGlobals();
});

describe('the folded side menu is remembered per person', () => {
  it('is open until somebody folds it', () => {
    bindAdminPerson('asha');
    expect(readFolded()).toBe(false);
    setFolded(true);
    expect(readFolded()).toBe(true);
    expect(kept.get('md-admin-side:asha')).toBe('folded');
    setFolded(false);
    expect(readFolded()).toBe(false);
  });

  it('two people on one computer keep their own', () => {
    bindAdminPerson('asha');
    setFolded(true);
    bindAdminPerson('ravi');
    expect(readFolded()).toBe(false);
  });
});

describe('Ctrl+B', () => {
  const key = (over: Partial<Parameters<typeof isFoldShortcut>[0]> = {}) =>
    isFoldShortcut(
      { key: 'b', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, ...over },
      null,
    );
  const field = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable });

  it('is Ctrl or Cmd with B, and nothing else', () => {
    expect(key()).toBe(true);
    expect(key({ key: 'B' })).toBe(true);
    expect(key({ ctrlKey: false, metaKey: true })).toBe(true);
    expect(key({ ctrlKey: false })).toBe(false);
    expect(key({ shiftKey: true })).toBe(false);
    expect(key({ altKey: true })).toBe(false);
    expect(key({ key: 'k' })).toBe(false);
  });

  it('is left alone in a text field', () => {
    const at = { key: 'b', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false };
    for (const tag of ['INPUT', 'TEXTAREA', 'SELECT']) expect(isFoldShortcut(at, field(tag))).toBe(false);
    expect(isFoldShortcut(at, field('DIV', true))).toBe(false);
    expect(isFoldShortcut(at, field('BUTTON'))).toBe(true);
  });
});
