/**
 * Editing my own words on the network (founder 2026-12-01, Q-U-MINE1, spec 23 § 21z.9). Text only: a post's body, fix
 * log fields and (until anyone votes) poll option words; a question's title and body; an answer's body. The new words
 * pass the same first-pass screen as a new post. Strict at the boundary (SR-5): status, counts, author and media are
 * never accepted. `version` is the version the member was looking at: a stale edit gets 409 and the screen reloads.
 */
import { VersionInt } from '../../version';
import { z } from 'zod';
import { CORRECTION_APPLIED } from '../codes';
import { PostMediaViewDto } from './feed';

export const USTAAD_EDITABLE_KINDS = ['post', 'question', 'answer'] as const;
export type UstaadEditableKind = (typeof USTAAD_EDITABLE_KINDS)[number];

const text = (max: number) => z.string().trim().min(1).max(max);
const version = VersionInt;
const correction = {
  bodyOriginal: text(3000).optional(),
  correction: z.enum(CORRECTION_APPLIED).default('none'),
};

/** What the edit form loads: the full current words (My posts rows only carry a short preview). */
export const EditableContentDto = z.object({
  kind: z.enum(USTAAD_EDITABLE_KINDS),
  id: z.uuid(),
  version,
  /** A question's title; null for posts and answers (and for a voice-only question). */
  title: z.string().nullable(),
  body: z.string().nullable(),
  fixSymptom: z.string().nullable(),
  fixCause: z.string().nullable(),
  fixFix: z.string().nullable(),
  /** A poll post's option words in order; null for every other post. */
  pollOptions: z.array(z.string()).nullable(),
  /** True once anyone voted: the options can no longer change (the body still can). */
  pollLocked: z.boolean(),
  /** A post's attached media (read-only in the edit sheet, which shows them as a strip); empty for Q&A. */
  media: z.array(PostMediaViewDto),
  /** True for a held item: an edit keeps it held until a community manager decides. */
  held: z.boolean(),
  /** The time of the last edit; null when never edited. */
  editedAt: z.string().nullable(),
});
export type EditableContent = z.infer<typeof EditableContentDto>;

const noOrphanOriginal = (v: { correction: string; bodyOriginal?: string | undefined }) =>
  v.correction !== 'none' || v.bodyOriginal === undefined;

export const EditContentDto = z.discriminatedUnion('kind', [
  z
    .strictObject({
      kind: z.literal('post'),
      version,
      body: text(3000).optional(),
      ...correction,
      fixSymptom: text(500).optional(),
      fixCause: text(500).optional(),
      fixFix: text(500).optional(),
      pollOptions: z.array(text(80)).min(2).max(4).optional(),
    })
    .refine(noOrphanOriginal, { error: 'No correction was used', path: ['bodyOriginal'] })
    .refine((v) => [v.body, v.fixSymptom, v.fixCause, v.fixFix, v.pollOptions].some((x) => x !== undefined), {
      error: 'Change something first',
      path: ['body'],
    }),
  z
    .strictObject({
      kind: z.literal('question'),
      version,
      title: text(200).optional(),
      body: text(2000).optional(),
      ...correction,
    })
    .refine(noOrphanOriginal, { error: 'No correction was used', path: ['bodyOriginal'] })
    .refine((v) => v.title !== undefined || v.body !== undefined, {
      error: 'Change something first',
      path: ['title'],
    }),
  z
    .strictObject({
      kind: z.literal('answer'),
      version,
      body: text(2000),
      ...correction,
    })
    .refine(noOrphanOriginal, { error: 'No correction was used', path: ['bodyOriginal'] }),
]);
export type EditContent = z.infer<typeof EditContentDto>;

export const EditResultDto = z.object({
  kind: z.enum(USTAAD_EDITABLE_KINDS),
  id: z.uuid(),
  version,
  /** `held` when the first pass held the new words (a post or answer then waits for a community manager). */
  status: z.string(),
  editedAt: z.string(),
});
export type EditResult = z.infer<typeof EditResultDto>;

/** One earlier version, as staff see it in the moderation view. */
export const ContentRevisionDto = z.object({
  revisionNo: z.number().int(),
  editedAt: z.string(),
  title: z.string().nullable(),
  body: z.string().nullable(),
  bodyOriginal: z.string().nullable(),
  fixSymptom: z.string().nullable(),
  fixCause: z.string().nullable(),
  fixFix: z.string().nullable(),
  pollOptions: z.array(z.string()).nullable(),
  screen: z.enum(['ok', 'hold']),
});
export type ContentRevision = z.infer<typeof ContentRevisionDto>;
