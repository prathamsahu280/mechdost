/**
 * The two pop-ups that come by themselves (founder 2026-12-26; spec 23 § 4a-sexies): "fill the mechanic form" for a
 * person we invited, and "your name is needed to post" for a visitor who has been reading for a while. Both rest 3 days
 * after being shown and stop for good after 3 showings.
 */
import { z } from 'zod';

export const MECHANIC_NUDGE_KINDS = ['mechanic_form', 'visitor_join'] as const;
export type MechanicNudgeKind = (typeof MECHANIC_NUDGE_KINDS)[number];

export const NUDGE_GAP_DAYS = 3;
export const NUDGE_MAX_SHOWS = 3;

/** May this one come by itself now? `shownAt` = when it was shown before, in any order. */
export function nudgeDue(shownAt: readonly Date[], now: Date): boolean {
  if (shownAt.length >= NUDGE_MAX_SHOWS) return false;
  const last = Math.max(0, ...shownAt.map((d) => d.getTime()));
  return last <= now.getTime() - NUDGE_GAP_DAYS * 86_400_000;
}

/** The answer says only which pop-up is due, never why (no list membership or number leaves the API). */
export const MechanicNudgeViewDto = z.object({ prompt: z.enum(MECHANIC_NUDGE_KINDS).nullable() }).strict();
export type MechanicNudgeView = z.infer<typeof MechanicNudgeViewDto>;

export const MechanicNudgeShownDto = z.object({ kind: z.enum(MECHANIC_NUDGE_KINDS) }).strict();
export type MechanicNudgeShown = z.infer<typeof MechanicNudgeShownDto>;
export const MechanicNudgeResultDto = z.object({ ok: z.literal(true) }).strict();
