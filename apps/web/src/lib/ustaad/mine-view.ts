import type {
  MyContentCounts,
  MyContentFilter,
  MyContentItem,
  MyReactionType,
} from '@mechdost/shared/ustaad/dto/mine';
import { REPORT_REASONS } from '@mechdost/shared/ustaad/codes';
import { localePath } from '../locale-path';

/**
 * Pure helpers of Me → My posts and Me → Liked / Kaam ka (founder 2026-11-30, spec 23 § 21z.8): where a row opens,
 * which kind tabs show (All always; a kind only when I have one), the word key of a row's kind and of a removal reason,
 * and the reactions tab from the address.
 */

/** Where a row opens: the post, the question thread, or (removed) the standing page with the reason and Appeal. */
export function myItemHref(
  item: Pick<MyContentItem, 'kind' | 'id' | 'code' | 'status'>,
  locale: string,
): string {
  if (item.status === 'removed') return localePath('/ustaad/me/standing', locale);
  if (item.kind === 'post') return localePath(`/ustaad/p/${item.id}`, locale);
  return localePath(item.code ? `/ustaad/q/${item.code}` : '/ustaad', locale);
}

/** The tabs: All, then Posts / Questions / Answers only when that kind has something (or is the open tab). */
export function myTabs(counts: MyContentCounts | null, current: MyContentFilter): MyContentFilter[] {
  const kinds = (['post', 'question', 'answer'] as const).filter(
    (k) => k === current || (counts !== null && counts[k] > 0),
  );
  return ['all', ...kinds];
}

/** The `ustaad.feed` word key of a row's kind ("Fix log", "Photo post", …) or the `ustaad.mine` one for Q&A. */
export function myKindKey(item: Pick<MyContentItem, 'kind' | 'postKind' | 'template'>): {
  ns: 'feed' | 'mine';
  key: string;
} {
  if (item.kind !== 'post') return { ns: 'mine', key: `kind_${item.kind}` };
  if (item.template) return { ns: 'feed', key: `tpl_${item.template}` };
  return { ns: 'feed', key: `kindName_${item.postKind ?? 'text'}` };
}

/** The `ustaad.standing` reason word key (an unknown or missing code reads "other"). */
export function myReasonKey(code: string | null): string {
  const known = REPORT_REASONS.find((r) => r === code);
  return `reason_${known ?? 'other'}`;
}

/** `?type=useful` opens Kaam ka; anything else is Liked. */
export function reactionTypeOf(raw: string | string[] | undefined): MyReactionType {
  return raw === 'useful' ? 'useful' : 'like';
}
