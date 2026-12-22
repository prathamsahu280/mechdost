import { and, eq, sql } from 'drizzle-orm';
import { STAFF_WA_HELD_PHOTO_EVENT, STAFF_WA_USTAAD_EVENT } from '@mechdost/shared/staff-wa';
import type { UstaadMediaBucket } from '@mechdost/shared/ustaad/codes';
import { staffWaPhotoUploads, staffWhatsappActions } from '../schema';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/**
 * The photo of a held Mechanic Network post in the staff WhatsApp alert (founder 2026-12-22, "ok build it"). This file decides
 * which file may be shown, keeps the one upload to Meta per alert, and records what each person really saw; the bytes are
 * handled in the worker (`apps/api/src/notify/held-photo.ts`). The held file stays in its private bucket throughout.
 *
 * Never shown (the text alert goes instead): a video, any file under a legal hold or outside the live private bucket, any
 * file the image-safety classifier flagged (`safety_flagged`: its score cannot tell an adult from a child), a post or an
 * author with an open child-safety report, and an author with any file held for the law. Checked when the alert is queued
 * and again right before each send.
 */

export interface HeldPostFile {
  id: string;
  kind: string;
  status: string;
  bucket: string;
  objectKey: string;
  legalHold: string | null;
  /** Readers see words with this file (a typed summary, captions, a before / after label) that no alert shows. */
  hasWords: boolean;
}

/** The files of a post, in the order the member put them. */
export async function heldPostFiles(tx: Tx, postId: string): Promise<HeldPostFile[]> {
  const rows = rowsOf<
    Omit<HeldPostFile, 'objectKey' | 'legalHold' | 'hasWords'> & {
      key: string;
      hold: string | null;
      words: boolean;
    }
  >(
    await tx.execute(sql`select m.id, m.kind, m.status, m.bucket, m.object_key as key, m.legal_hold as hold,
        (coalesce(m.summary, '') <> '' or coalesce(m.captions, '') <> '' or pm.role is not null) as words
      from ustaad_post_media pm join ustaad_media m on m.id = pm.media_id
      where pm.post_id = ${postId} order by pm.position, m.id`),
  );
  return rows.map(({ key, hold, words, ...r }) => ({
    ...r,
    objectKey: key,
    legalHold: hold,
    hasWords: words,
  }));
}

/** The photo an alert about this post may show, or null (see the file comment for what is never shown). */
export async function heldPostPhoto(
  tx: Tx,
  input: { postId: string; authorId: string; files: readonly HeldPostFile[] },
): Promise<HeldPostFile | null> {
  const photo = input.files.find((f) => f.kind === 'image');
  if (!photo || input.files.some((f) => f.kind === 'video')) return null;
  if (input.files.some((f) => f.legalHold !== null || f.status !== 'verified')) return null;
  if (photo.bucket !== 'media') return null;
  const [blocked] = rowsOf<{ yes: boolean }>(
    await tx.execute(sql`select (
      exists (select 1 from ustaad_events e where e.entity_type = 'media' and e.kind = 'safety_flagged'
        and e.entity_id in (select media_id from ustaad_post_media where post_id = ${input.postId}))
      or exists (select 1 from ustaad_reports r where r.status in ('open', 'in_review')
        and (r.reason_code = 'minor' or r.source = 'auto_safety')
        and ((r.target_type = 'post' and r.target_id = ${input.postId})
          or (r.target_type = 'member' and r.target_id = ${input.authorId})))
      or exists (select 1 from ustaad_media m where m.owner_member_id = ${input.authorId} and m.legal_hold is not null)
      or exists (select 1 from ustaad_removed_archive a where a.target_type = 'post' and a.target_id = ${input.postId}
        and a.legal_hold is not null)
    ) as yes`),
  );
  return blocked?.yes === false ? photo : null;
}

export const isHeldPostEvent = (key: string): boolean =>
  key === STAFF_WA_USTAAD_EVENT.held_post || key === STAFF_WA_HELD_PHOTO_EVENT;

/**
 * Should a queued held-post alert still go out? Only while its report is open at the version the alert was written for and the
 * post is still held: an edit, a decision or the author deleting the post makes the waiting alert wrong. Read by the
 * dispatcher right before the send.
 */
export async function heldPostAlertStillWanted(tx: Tx, payload: Record<string, unknown>): Promise<boolean> {
  const { actionEntity, actionVersion } = payload;
  if (typeof actionEntity !== 'string') return false;
  const rows = rowsOf(
    await tx.execute(sql`select 1 from ustaad_reports r join ustaad_posts p on p.id = r.target_id
      where r.id = ${actionEntity} and r.version = ${Number(actionVersion)}
        and r.status in ('open', 'in_review') and p.status = 'held'`),
  );
  return rows.length > 0;
}

export type HeldPhotoClaim =
  /** This caller uploads the file, then calls `finishHeldPhotoUpload`. */
  | { state: 'upload'; mediaId: string; bucket: UstaadMediaBucket; objectKey: string }
  | { state: 'ready'; mediaId: string; providerMediaId: string }
  /** Another worker is uploading it right now: try again shortly. */
  | { state: 'busy' }
  /** Not allowed, not possible or already failed once: send the text alert. */
  | { state: 'none' };

/** An upload that has not reported back after this long counts as failed. */
const UPLOAD_STALE_SECONDS = 60;

/**
 * Claims the single upload of an alert (one row per report version, so two recipients share one file at Meta). The photo is
 * checked again first, for every recipient. A failed upload is final for that version: nothing loops.
 */
export async function claimHeldPhotoUpload(
  tx: Tx,
  input: { reportId: string; version: number },
): Promise<HeldPhotoClaim> {
  const [r] = rowsOf<{ post_id: string; author_id: string }>(
    await tx.execute(sql`select p.id as post_id, p.author_id from ustaad_reports r
      join ustaad_posts p on p.id = r.target_id
      where r.id = ${input.reportId} and r.version = ${input.version} and r.target_type = 'post' and p.status = 'held'`),
  );
  if (!r) return { state: 'none' };
  const files = await heldPostFiles(tx, r.post_id);
  const photo = await heldPostPhoto(tx, { postId: r.post_id, authorId: r.author_id, files });
  if (!photo) return { state: 'none' };
  const claimed = await tx
    .insert(staffWaPhotoUploads)
    .values({ reportId: input.reportId, reportVersion: input.version, mediaId: photo.id })
    .onConflictDoNothing({ target: [staffWaPhotoUploads.reportId, staffWaPhotoUploads.reportVersion] })
    .returning({ id: staffWaPhotoUploads.id });
  if (claimed.length > 0)
    return {
      state: 'upload',
      mediaId: photo.id,
      bucket: photo.bucket as UstaadMediaBucket,
      objectKey: photo.objectKey,
    };
  const [seen] = await tx
    .select({
      status: staffWaPhotoUploads.status,
      mediaId: staffWaPhotoUploads.mediaId,
      providerMediaId: staffWaPhotoUploads.providerMediaId,
      stale: sql<boolean>`${staffWaPhotoUploads.createdAt} < now() - make_interval(secs => ${UPLOAD_STALE_SECONDS})`,
    })
    .from(staffWaPhotoUploads)
    .where(
      and(
        eq(staffWaPhotoUploads.reportId, input.reportId),
        eq(staffWaPhotoUploads.reportVersion, input.version),
      ),
    )
    .limit(1);
  if (seen?.mediaId !== photo.id) return { state: 'none' };
  if (seen.status === 'ready' && seen.providerMediaId)
    return { state: 'ready', mediaId: seen.mediaId, providerMediaId: seen.providerMediaId };
  return seen.status === 'uploading' && !seen.stale ? { state: 'busy' } : { state: 'none' };
}

/** Records the outcome of the one upload: Meta's media id, or a failure (`null`). */
export async function finishHeldPhotoUpload(
  tx: Tx,
  input: { reportId: string; version: number; providerMediaId: string | null },
): Promise<void> {
  await tx
    .update(staffWaPhotoUploads)
    .set({
      status: input.providerMediaId === null ? 'failed' : 'ready',
      providerMediaId: input.providerMediaId,
    })
    .where(
      and(
        eq(staffWaPhotoUploads.reportId, input.reportId),
        eq(staffWaPhotoUploads.reportVersion, input.version),
        eq(staffWaPhotoUploads.status, 'uploading'),
      ),
    );
}

/** Meta accepted the photo message for this person: their Publish button may count on that photo having been shown. */
export async function recordShownPhoto(tx: Tx, input: { nonce: string; mediaId: string }): Promise<void> {
  await tx
    .update(staffWhatsappActions)
    .set({ shownMediaId: input.mediaId })
    .where(and(eq(staffWhatsappActions.nonce, input.nonce), eq(staffWhatsappActions.status, 'issued')));
}
