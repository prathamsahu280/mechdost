import type { PostView } from '@mechdost/shared/ustaad/dto/feed';
import type { MyReactionType } from '@mechdost/shared/ustaad/dto/mine';
import type { Reaction } from './reactions';

/**
 * Pure parts of "a row leaves the list now, with Undo" (founder 2026-12-01: unliking on the Liked list must not need
 * a reload). The list removes the card at once (optimistic), the API stays the truth: if the API refuses, the card
 * is put back at its old place; "Undo" puts it back at its old place and repeats the reaction through the same API.
 */
export interface Removed<T> {
  item: T;
  index: number;
}

/** The reaction that keeps a post on a "my reactions" list. */
export function reactionOfList(type: MyReactionType): Reaction {
  return type === 'like' ? 'like' : 'useful';
}

/** True when this post no longer belongs on the list (the viewer just took the reaction off). */
export function leavesReactionList(
  type: MyReactionType,
  post: Pick<PostView, 'likedByMe' | 'usefulByMe'>,
): boolean {
  return type === 'like' ? !post.likedByMe : !post.usefulByMe;
}

/** Takes the item out; null when it is not there (already gone). */
export function removeItem<T extends { id: string }>(
  items: readonly T[],
  id: string,
): { items: T[]; removed: Removed<T> } | null {
  const index = items.findIndex((x) => x.id === id);
  const item = items[index];
  if (item === undefined) return null;
  return { items: items.filter((_, i) => i !== index), removed: { item, index } };
}

/** Puts a removed item back where it was (or at the end when the list got shorter); never twice. */
export function restoreItem<T extends { id: string }>(items: readonly T[], r: Removed<T>): T[] {
  if (items.some((x) => x.id === r.item.id)) return [...items];
  const at = Math.min(r.index, items.length);
  return [...items.slice(0, at), r.item, ...items.slice(at)];
}
