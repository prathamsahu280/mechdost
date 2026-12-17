import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { forgetSocial, initialSocial, rememberSocial } from '@/lib/ustaad/social-cache';
import { bindSocialOwner } from '@/lib/ustaad/social-owner';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// Founder video 2026-11-30: coming back to the network Home turned "Today at the garages" into three grey circles
// (with "Add story" gone) until the stories call answered again.
describe('network lists keep their last answer for this tab', () => {
  // Answers are remembered for a signed-in account only (2026-12-16).
  beforeEach(() => {
    bindSocialOwner('member-a');
    forgetSocial();
  });

  it('starts loading the first time, then starts from the last answer', () => {
    expect(initialSocial('en', 'stories')).toEqual({ state: 'loading' });
    rememberSocial('en', 'stories', [{ id: 'r1' }]);
    expect(initialSocial('en', 'stories')).toEqual({ state: 'ok', data: [{ id: 'r1' }] });
  });

  it('keeps languages apart (names and labels differ)', () => {
    rememberSocial('en', 'stories', []);
    expect(initialSocial('hi', 'stories')).toEqual({ state: 'loading' });
  });

  it('the story row remembers its answer and never hides "Add story" while loading', () => {
    const common = read('../src/components/ustaad/feed/social-common.tsx');
    expect(common).toContain('initialSocial(locale, key) as Loaded<T>');
    expect(common).toContain('rememberSocial(');
    const row = read('../src/components/ustaad/feed/story-row.tsx');
    expect(row).toMatch(/useSocial\([^)]*\)[^;]*'stories',\s*\{\s*keep:\s*true\s*\}/s);
    expect(row).not.toContain("loaded.state !== 'loading' ? (");
  });
});

// Security review 2026-11-30: the remembered answers belong to the signed-in member; the next person on the tab must
// not see them.
describe('network list memory is cleared with the account', () => {
  it('another account, or nobody signed in, never sees what an account left', () => {
    bindSocialOwner('member-a');
    rememberSocial('en', 'stories', [{ id: 'r1' }]);
    expect(initialSocial('en', 'stories')).toEqual({ state: 'ok', data: [{ id: 'r1' }] });
    bindSocialOwner('member-b');
    expect(initialSocial('en', 'stories')).toEqual({ state: 'loading' });
    bindSocialOwner(null);
    rememberSocial('en', 'stories', [{ id: 'r2' }]);
    expect(initialSocial('en', 'stories')).toEqual({ state: 'loading' });
  });

  it('forgetSocial clears every remembered answer', () => {
    bindSocialOwner('member-a');
    rememberSocial('en', 'stories', [{ id: 'r1' }]);
    forgetSocial();
    expect(initialSocial('en', 'stories')).toEqual({ state: 'loading' });
  });

  it('sign-out and session end (forgetAccountOnDevice) call forgetSocial', () => {
    const signOut = read('../src/lib/auth/sign-out.ts');
    const body = signOut.slice(signOut.indexOf('export function forgetAccountOnDevice'));
    expect(body).toMatch(
      /import\('\.\.\/ustaad\/social-cache'\)\s*\.then\(\(m\) => \{\s*m\.forgetSocial\(\);/,
    );
  });
});
