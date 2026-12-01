import { describe, expect, it } from 'vitest';
import { leavesReactionList, reactionOfList, removeItem, restoreItem } from '../src/lib/ustaad/list-removal';

const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

describe('list removal with undo', () => {
  it('removes a row and remembers where it was', () => {
    const r = removeItem(rows, 'b');
    expect(r?.items.map((x) => x.id)).toEqual(['a', 'c']);
    expect(r?.removed).toEqual({ item: { id: 'b' }, index: 1 });
  });
  it('returns null for a row that is not there', () => {
    expect(removeItem(rows, 'z')).toBeNull();
  });
  it('restores at the old place (undo, or rollback after a failed call)', () => {
    const r = removeItem(rows, 'b');
    if (!r) throw new Error('expected removal');
    expect(restoreItem(r.items, r.removed).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });
  it('restores at the end when the list got shorter, and never twice', () => {
    const r = removeItem(rows, 'c');
    if (!r) throw new Error('expected removal');
    expect(restoreItem([{ id: 'a' }], r.removed).map((x) => x.id)).toEqual(['a', 'c']);
    expect(restoreItem(rows, r.removed)).toHaveLength(3);
  });
  it('a post leaves the Liked list when unliked, the Kaam ka list when un-marked', () => {
    expect(leavesReactionList('like', { likedByMe: false, usefulByMe: true })).toBe(true);
    expect(leavesReactionList('like', { likedByMe: true, usefulByMe: false })).toBe(false);
    expect(leavesReactionList('useful', { likedByMe: true, usefulByMe: false })).toBe(true);
    expect(leavesReactionList('useful', { likedByMe: false, usefulByMe: true })).toBe(false);
    expect(reactionOfList('like')).toBe('like');
    expect(reactionOfList('useful')).toBe('useful');
  });
});
