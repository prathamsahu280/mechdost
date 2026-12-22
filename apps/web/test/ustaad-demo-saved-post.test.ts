/**
 * The browser demo's Saved screen lists feed posts (2026-12-22): a post card saves through the social client, the
 * Saved screen reads the other demo client, so the first tells the second, with the post's own words.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ustaadClient } from '@/lib/ustaad/client';
import { demoSocialClient } from '../src/demo/ustaad-social';

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { lang: 'en' } });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const savedPosts = async () => {
  const res = await (await ustaadClient('en')).savedList({ kind: 'post' });
  return res.ok ? res.data.items : [];
};

describe('a sample feed post saved from its card', () => {
  it('appears in Saved with its words, and leaves it when unsaved', async () => {
    const social = demoSocialClient();
    const feed = await social.feed('for_you', null);
    const post = feed.ok ? feed.data.items[0] : undefined;
    expect(post).toBeDefined();
    if (!post) return;
    await social.save(post.id, true);
    await vi.waitFor(async () => {
      expect((await savedPosts()).map((i) => i.id)).toEqual([post.id]);
    });
    const [row] = await savedPosts();
    expect(row?.text).toBe((post.body ?? post.fix?.symptom ?? '').slice(0, 160));
    await social.save(post.id, false);
    await vi.waitFor(async () => {
      expect(await savedPosts()).toEqual([]);
    });
  });
});
