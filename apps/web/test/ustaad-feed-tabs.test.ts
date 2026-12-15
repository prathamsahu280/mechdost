import { beforeEach, describe, expect, it } from 'vitest';
import { feedTabOf } from '@/lib/ustaad/home-tab';
import { bindSocialOwner } from '@/lib/ustaad/social-owner';
import {
  FEED_KEY_PREFIX,
  forgetSocial,
  forgetSocialFeeds,
  initialSocial,
  rememberSocial,
} from '@/lib/ustaad/social-cache';
import { staffReaderRefusal } from '@/lib/ustaad/staff-reader';
import { readerFromMe, setUstaadStaffReader } from '@/lib/ustaad/staff-reader-state';

/**
 * Home's For you / Following switch (founder 2026-12-15): the tab comes from the address, a tab seen before is
 * remembered (and forgotten when an action changes what a feed holds), and the staff-reader menu only changes on a real
 * answer. The browser behaviour (nothing moves, no skeleton) is `e2e/state-audit/ustaad-feed-tabs.shots.ts`.
 */
describe('feedTabOf', () => {
  it('names Following only for tab=following', () => {
    expect(feedTabOf('following')).toBe('following');
    expect(feedTabOf('for_you')).toBe('for_you');
    expect(feedTabOf(null)).toBe('for_you');
    expect(feedTabOf('anything')).toBe('for_you');
  });
});

describe('remembered lists', () => {
  beforeEach(() => {
    forgetSocial();
    bindSocialOwner('account-a');
  });

  it('belongs to the signed-in account: another account, or nobody, starts empty', () => {
    rememberSocial('en', `${FEED_KEY_PREFIX}for_you`, { items: [1] });
    expect(initialSocial('en', `${FEED_KEY_PREFIX}for_you`).state).toBe('ok');
    bindSocialOwner('account-b');
    expect(initialSocial('en', `${FEED_KEY_PREFIX}for_you`).state).toBe('loading');
    bindSocialOwner(null);
    rememberSocial('en', `${FEED_KEY_PREFIX}for_you`, { items: [2] });
    expect(initialSocial('en', `${FEED_KEY_PREFIX}for_you`).state).toBe('loading');
  });

  it('hands back the same object until the answer changes (effects keyed on it must not loop)', () => {
    rememberSocial('en', `${FEED_KEY_PREFIX}following`, { items: [] });
    expect(initialSocial('en', `${FEED_KEY_PREFIX}following`)).toBe(
      initialSocial('en', `${FEED_KEY_PREFIX}following`),
    );
    expect(initialSocial('en', 'nothing-here')).toEqual({ state: 'loading' });
  });

  it('forgets every feed list, in every language, and nothing else', () => {
    rememberSocial('en', `${FEED_KEY_PREFIX}for_you`, { items: [1] });
    rememberSocial('hi', `${FEED_KEY_PREFIX}following`, { items: [2] });
    rememberSocial('en', 'izzat', 5);
    forgetSocialFeeds();
    expect(initialSocial('en', `${FEED_KEY_PREFIX}for_you`).state).toBe('loading');
    expect(initialSocial('hi', `${FEED_KEY_PREFIX}following`).state).toBe('loading');
    expect(initialSocial('en', 'izzat').state).toBe('ok');
  });
});

describe('readerFromMe', () => {
  it('is a reader only for staff without a membership who may read', () => {
    expect(readerFromMe({ ok: true, data: { member: null, staffReadOnly: true } })).toBe(true);
    expect(readerFromMe({ ok: true, data: { member: null, staffReadOnly: false } })).toBe(false);
    expect(readerFromMe({ ok: true, data: { member: { id: 'm' }, staffReadOnly: false } })).toBe(false);
  });

  it('is not a reader on a definitive refusal, and says nothing on a failed request', () => {
    expect(readerFromMe({ ok: false, status: 403 })).toBe(false);
    expect(readerFromMe({ ok: false, status: 404 })).toBe(false);
    for (const status of [0, 429, 500, 503]) expect(readerFromMe({ ok: false, status })).toBeNull();
  });

  it('never reads the reader\'s own read-only refusal as "not a reader"', () => {
    expect(readerFromMe({ ok: false, status: 403, code: 'USTAAD_STAFF_READ_ONLY' })).toBeNull();
    expect(readerFromMe({ ok: false, status: 403, code: 'USTAAD_NOT_ELIGIBLE' })).toBe(false);
  });

  it('lets GET /ustaad/me through to a known reader (root cause of the menu flipping), but not member writes', () => {
    setUstaadStaffReader(true);
    expect(staffReaderRefusal('GET', '/ustaad/me')).toBeNull();
    expect(staffReaderRefusal('GET', '/ustaad/me?x=1')).toBeNull();
    expect(staffReaderRefusal('GET', '/ustaad/me/choices')).toEqual({
      status: 403,
      code: 'USTAAD_STAFF_READ_ONLY',
    });
    expect(staffReaderRefusal('POST', '/ustaad/me')).toEqual({ status: 403, code: 'USTAAD_STAFF_READ_ONLY' });
    expect(staffReaderRefusal('GET', '/ustaad/feed')).toBeNull();
    setUstaadStaffReader(false);
  });
});
