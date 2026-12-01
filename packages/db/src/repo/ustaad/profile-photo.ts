/**
 * The optional profile photo of a network member (spec 23 § 5, decision 2026-12-01). The photo is a normal media row
 * (client-cleaned, quarantined, classified, `verified`) that `ustaad_members.photo_media_id` points to. Setting it is a
 * conditional update on the member's version; the media must be the caller's own, an image in the live bucket, cleared
 * by the safety pass (status `verified`, no `safety_flagged` event) and not used anywhere else. Clearing, or staff
 * taking the photo down, writes the column back to null so every screen falls back to the initials.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { MemberView } from '@mechdost/shared/ustaad/dto/members';
import { ustaadEvents, ustaadMedia, ustaadMembers } from '../../schema';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors';
import type { Tx } from '../orders';
import { rowsOf } from '../sql-rows';
import { recordUstaadEvent } from './events';
import { sqlTrue } from './feed-common';
import { ustaadMemberRowOfUser, ustaadMemberViewOf } from './members';
import { readUstaadSettingValues } from './settings';

type MemberRow = typeof ustaadMembers.$inferSelect;

async function ownRow(tx: Tx, userId: string): Promise<MemberRow> {
  const row = await ustaadMemberRowOfUser(tx, userId);
  if (!row || row.status === 'left') throw new NotFoundError('Not a member');
  if (row.status === 'banned')
    throw new ForbiddenError('This account cannot use the network', 'USTAAD_BANNED');
  return row;
}

/** Why a file cannot be a profile photo, as a code; null when it can. Pure on the loaded row. */
export function profilePhotoRefusal(
  media: { owner: string; kind: string; status: string; bucket: string } | undefined,
  memberId: string,
  flagged: boolean,
): 'USTAAD_MEDIA_INVALID' | 'PHOTO_NOT_CLEARED' | 'PHOTO_FLAGGED' | null {
  // A foreign or missing id looks the same as a bad one (no probing of other members' uploads).
  if (media?.owner !== memberId || media.kind !== 'image') return 'USTAAD_MEDIA_INVALID';
  if (flagged) return 'PHOTO_FLAGGED';
  if (media.status !== 'verified' || media.bucket !== 'media') return 'PHOTO_NOT_CLEARED';
  return null;
}

/** `PUT /ustaad/me/photo`: use one of my own cleared images as my profile photo (replaces the old one). */
export async function setUstaadProfilePhoto(
  db: Tx,
  actor: { userId: string },
  input: { mediaId: string },
): Promise<MemberView> {
  return db.transaction(async (tx) => {
    const on = (await readUstaadSettingValues(tx, ['ustaad.profile.photos_enabled']))[
      'ustaad.profile.photos_enabled'
    ];
    if (!on) throw new ForbiddenError('Profile photos are switched off', 'PHOTOS_OFF');
    const m = await ownRow(tx, actor.userId);
    const [media] = await tx
      .select({
        owner: ustaadMedia.ownerMemberId,
        kind: ustaadMedia.kind,
        status: ustaadMedia.status,
        bucket: ustaadMedia.bucket,
      })
      .from(ustaadMedia)
      .where(eq(ustaadMedia.id, input.mediaId))
      .limit(1);
    const [flag] = await tx
      .select({ id: ustaadEvents.id })
      .from(ustaadEvents)
      .where(
        and(
          eq(ustaadEvents.entityType, 'media'),
          eq(ustaadEvents.entityId, input.mediaId),
          eq(ustaadEvents.kind, 'safety_flagged'),
        ),
      )
      .limit(1);
    const refusal = profilePhotoRefusal(media, m.id, Boolean(flag));
    if (refusal) throw new ValidationError('This photo cannot be used', refusal);
    // One file, one place: a post or message already using it is not reused as an avatar.
    const used = await tx.execute(sql`select (
        exists (select 1 from ustaad_post_media where media_id = ${input.mediaId})
        or exists (select 1 from ustaad_comments where media_id = ${input.mediaId})
        or exists (select 1 from ustaad_messages where media_id = ${input.mediaId})
        or exists (select 1 from ustaad_members where photo_media_id = ${input.mediaId} and id <> ${m.id})
      ) as used`);
    if (sqlTrue(rowsOf<{ used: unknown }>(used)[0]?.used))
      throw new ValidationError('This photo cannot be used', 'USTAAD_MEDIA_INVALID');
    const [row] = await tx
      .update(ustaadMembers)
      .set({ photoMediaId: input.mediaId })
      .where(
        and(
          eq(ustaadMembers.id, m.id),
          eq(ustaadMembers.version, m.version),
          inArray(ustaadMembers.status, ['active', 'restricted']),
        ),
      )
      .returning();
    if (!row) throw new ConflictError('Your profile changed meanwhile; try again', 'STALE_MEMBER');
    await recordUstaadEvent(
      tx,
      {
        entityType: 'member',
        entityId: m.id,
        kind: 'photo_set',
        actorId: actor.userId,
        actorRole: 'member',
        cityId: m.cityId,
        props: { mediaId: input.mediaId, replaced: m.photoMediaId !== null },
      },
      {
        name: 'ustaad_profile_photo_set',
        memberId: m.id,
        userId: actor.userId,
        props: { memberId: m.id, replaced: m.photoMediaId !== null },
      },
    );
    return ustaadMemberViewOf(tx, row);
  });
}

async function clearPhoto(
  tx: Tx,
  m: MemberRow,
  by: { role: 'member' | 'staff'; userId: string },
  reasonCode: string | null,
): Promise<MemberRow> {
  if (!m.photoMediaId) return m;
  const [row] = await tx
    .update(ustaadMembers)
    .set({ photoMediaId: null })
    .where(and(eq(ustaadMembers.id, m.id), eq(ustaadMembers.version, m.version)))
    .returning();
  if (!row) throw new ConflictError('The profile changed meanwhile; try again', 'STALE_MEMBER');
  await recordUstaadEvent(
    tx,
    {
      entityType: 'member',
      entityId: m.id,
      kind: 'photo_removed',
      reasonCode,
      actorId: by.userId,
      actorRole: by.role === 'member' ? 'member' : 'admin',
      cityId: m.cityId,
      props: { mediaId: m.photoMediaId },
    },
    {
      name: 'ustaad_profile_photo_removed',
      memberId: by.role === 'member' ? m.id : null,
      userId: by.role === 'member' ? by.userId : null,
      props: { memberId: m.id, by: by.role },
    },
  );
  return row;
}

/** `DELETE /ustaad/me/photo`: back to the initials. Idempotent (no photo = no change). */
export async function clearUstaadProfilePhoto(db: Tx, actor: { userId: string }): Promise<MemberView> {
  return db.transaction(async (tx) => {
    const m = await ownRow(tx, actor.userId);
    const row = await clearPhoto(tx, m, { role: 'member', userId: actor.userId }, null);
    return ustaadMemberViewOf(tx, row);
  });
}

/** Staff takes a member's photo down (moderation); the member can add another one later. */
export async function removeUstaadMemberPhotoByStaff(
  db: Tx,
  staff: { userId: string },
  input: { memberId: string; reasonCode: string },
): Promise<{ removed: boolean }> {
  return db.transaction(async (tx) => {
    const [m] = await tx.select().from(ustaadMembers).where(eq(ustaadMembers.id, input.memberId)).limit(1);
    if (!m) throw new NotFoundError('Member not found');
    if (m.userId === staff.userId)
      throw new ForbiddenError('Another staff member must decide on your own content', 'SELF_MODERATION');
    const row = await clearPhoto(tx, m, { role: 'staff', userId: staff.userId }, input.reasonCode);
    return { removed: m.photoMediaId !== null && row.photoMediaId === null };
  });
}
