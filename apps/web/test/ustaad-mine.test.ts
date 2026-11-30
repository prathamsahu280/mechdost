import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';

const authed = vi.fn();
vi.mock('../src/lib/orders-api', () => ({ authed: (...a: unknown[]): unknown => authed(...a) }));
vi.mock('../src/lib/analytics', () => ({ track: vi.fn() }));

import { apiSocialClient } from '../src/lib/ustaad/social-api';
import { demoSocialClient } from '../src/demo/ustaad-social';
import { myItemHref, myKindKey, myReasonKey, myTabs, reactionTypeOf } from '../src/lib/ustaad/mine-view';

/** Me → My posts and Liked / Kaam ka (founder 2026-11-30, spec 23 § 21z.8). */
describe('real client: my lists', () => {
  beforeEach(() => {
    authed.mockReset();
    authed.mockResolvedValue({ ok: true, data: null });
  });
  it('asks the member routes with the kind / type and cursor only', async () => {
    const c = apiSocialClient('en');
    await c.myPosts('all', null);
    await c.myPosts('question', 'c1');
    await c.myReactions('useful', 'c2');
    const paths = (authed.mock.calls as [string, string][]).map((x) => x[1]);
    expect(paths).toEqual([
      '/ustaad/me/posts?kind=all',
      '/ustaad/me/posts?kind=question&cursor=c1',
      '/ustaad/me/reactions?type=useful&cursor=c2',
    ]);
  });
});

describe('demo client: my lists', () => {
  it('shows every state (live, removed) and counts per kind; kind filter works', async () => {
    const c = demoSocialClient();
    const all = await c.myPosts('all', null);
    expect(all.ok).toBe(true);
    if (!all.ok) return;
    expect(new Set(all.data.items.map((i) => i.status))).toContain('removed');
    expect(all.data.counts?.question).toBeGreaterThan(0);
    const qs = await c.myPosts('question', null);
    expect(qs.ok && qs.data.items.every((i) => i.kind === 'question')).toBe(true);
  });
  it('liked lists only posts I liked, kaam ka only posts I marked', async () => {
    const c = demoSocialClient();
    const liked = await c.myReactions('like', null);
    const useful = await c.myReactions('useful', null);
    expect(liked.ok && liked.data.items.every((p) => p.likedByMe)).toBe(true);
    expect(useful.ok && useful.data.items.every((p) => p.usefulByMe)).toBe(true);
  });
});

describe('mine-view helpers', () => {
  it('opens a post, a question thread, or (removed) the standing page', () => {
    const id = '0193a900-0000-7000-8000-000000000001';
    expect(myItemHref({ kind: 'post', id, code: null, status: 'live' }, 'hi')).toBe(`/hi/ustaad/p/${id}`);
    expect(myItemHref({ kind: 'answer', id, code: 'UQ-RPR-2026-K7QM2D', status: 'held' }, 'en')).toBe(
      '/ustaad/q/UQ-RPR-2026-K7QM2D',
    );
    expect(myItemHref({ kind: 'post', id, code: null, status: 'removed' }, 'en')).toBe('/ustaad/me/standing');
  });
  it('tabs: All always, a kind only when I have one (or it is open)', () => {
    expect(myTabs(null, 'all')).toEqual(['all']);
    expect(myTabs({ post: 2, question: 0, answer: 1 }, 'all')).toEqual(['all', 'post', 'answer']);
    expect(myTabs({ post: 0, question: 0, answer: 0 }, 'question')).toEqual(['all', 'question']);
  });
  it('kind words, reason words and the reactions tab', () => {
    expect(myKindKey({ kind: 'post', postKind: 'photo', template: null })).toEqual({
      ns: 'feed',
      key: 'kindName_photo',
    });
    expect(myKindKey({ kind: 'post', postKind: 'text', template: 'fix_log' }).key).toBe('tpl_fix_log');
    expect(myKindKey({ kind: 'question', postKind: null, template: null })).toEqual({
      ns: 'mine',
      key: 'kind_question',
    });
    expect(myReasonKey('spam')).toBe('reason_spam');
    expect(myReasonKey('nope')).toBe('reason_other');
    expect(myReasonKey(null)).toBe('reason_other');
    expect(reactionTypeOf('useful')).toBe('useful');
    expect(reactionTypeOf(['useful'])).toBe('like');
    expect(reactionTypeOf(undefined)).toBe('like');
  });
});

describe('Me entries and words', () => {
  const src = readFileSync(new URL('../src/components/ustaad/card/next-level.tsx', import.meta.url), 'utf8');
  it('Me links to My posts and Liked / Kaam ka next to Saved, with the shortcut event', () => {
    expect(src).toContain("href: '/ustaad/me/posts'");
    expect(src).toContain("href: '/ustaad/me/reactions'");
    expect(CLIENT_EVENT_SCHEMAS.ustaad_me_shortcut.safeParse({ to: 'my_posts' }).success).toBe(true);
    expect(CLIENT_EVENT_SCHEMAS.ustaad_me_shortcut.safeParse({ to: 'reactions' }).success).toBe(true);
    expect(CLIENT_EVENT_SCHEMAS.ustaad_my_posts_filter.safeParse({ kind: 'answer' }).success).toBe(true);
    expect(CLIENT_EVENT_SCHEMAS.ustaad_my_reactions_viewed.safeParse({ type: 'useful' }).success).toBe(true);
  });
  it('every ustaad.mine word exists in English and Hindi; Hindi has no English words', () => {
    const e = (en as unknown as { ustaad: { mine: Record<string, string> } }).ustaad.mine;
    const h = (hi as unknown as { ustaad: { mine: Record<string, string> } }).ustaad.mine;
    expect(Object.keys(h).sort()).toEqual(Object.keys(e).sort());
    for (const [k, v] of Object.entries(h)) {
      const words = v.replace(/\{[^{}]*\}/g, '').replace(/\{|\}|plural|other|count|#/g, '');
      expect(words, k).not.toMatch(/[A-Za-z]{2,}/);
    }
  });
});
