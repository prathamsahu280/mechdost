import { REPORT_REASONS } from '@mechdost/shared/ustaad/codes';
import type { StandingView } from '@mechdost/shared/ustaad/dto/moderation';

/**
 * Pure helpers for the member's standing (QA 2026-11-27: SIM-P19 strike notices, SIM-P23 one restriction wording,
 * SIM-P27 banned screen). The screens show a plain label for each reason, never the code.
 */
export type StandingReasonKey = `reason_${(typeof REPORT_REASONS)[number]}`;

export function standingReasonKey(code: string): StandingReasonKey {
  const known = REPORT_REASONS.find((r) => r === code);
  return `reason_${known ?? 'other'}`;
}

export type StandingSummary =
  | { kind: 'banned'; until: string | null }
  | { kind: 'restricted'; until: string | null }
  | { kind: 'review'; until: null }
  | { kind: 'clear'; until: null };

/** One wording for every screen: banned, restricted until a date, limited while staff check, or clear. */
export function standingSummary(v: Omit<StandingView, 'items'> & { items?: unknown }): StandingSummary {
  if (v.status === 'banned') return { kind: 'banned', until: v.bannedUntil };
  if (v.status === 'restricted') return { kind: 'restricted', until: v.restrictedUntil };
  if (v.restrictedMode !== 'none') return { kind: 'review', until: null };
  return { kind: 'clear', until: null };
}

type GateLoad =
  | { state: 'loading' }
  | { state: 'error'; status: number; code: string }
  | {
      state: 'ok';
      data: {
        member: { status: string; restrictedMode?: string } | null;
        staffPreview: boolean;
        staffReadOnly?: boolean | undefined;
      };
    };

/**
 * What the member gate draws (SIM-P27): a banned member gets the banned screen (reason, end date, appeal) on every
 * network page instead of each page's "check your internet"; a restricted or under-review member gets the page with
 * the one limited banner (SIM-P23); a non-member the join card. Any other failure lets the page show its own error.
 */
export type MemberGateView =
  | 'loading'
  | 'banned'
  | 'limited'
  | 'join'
  | 'not_eligible'
  | 'staff_2fa'
  | 'staff'
  | 'staff_read'
  | 'member';

export function memberGateView(loaded: GateLoad): MemberGateView {
  if (loaded.state === 'loading') return 'loading';
  if (loaded.state === 'error') {
    if (loaded.code === 'USTAAD_BANNED') return 'banned';
    // Founder 2026-11-30: only workshops (owner, staff) and approved mechanics; the card says how to get in.
    if (loaded.code === 'USTAAD_NOT_ELIGIBLE') return 'not_eligible';
    // Founder 2026-12-02: staff whose staff session ended are asked to sign in again, not called ineligible.
    if (loaded.code === 'STAFF_2FA_REQUIRED') return 'staff_2fa';
    if (loaded.code === 'USTAAD_NOT_MEMBER') return 'join';
    return 'member';
  }
  const m = loaded.data.member;
  // Founder 2026-12-03 ("It shows me join button but I'm admin"): the API answers `member: null, staffPreview: true`
  // only to staff without a membership. They cannot join (joining needs a workshop or mechanic link) and member routes
  // 404 for them, so they get the staff card, never "Join now".
  // Founder 2026-12-03 (Q-U-STAFF1): staff who may read the network see it read-only; other staff keep the card.
  if (!m) {
    if (!loaded.data.staffPreview) return 'join';
    return loaded.data.staffReadOnly === true ? 'staff_read' : 'staff';
  }
  if (m.status === 'banned') return 'banned';
  if (m.status === 'restricted' || (m.restrictedMode ?? 'none') !== 'none') return 'limited';
  return 'member';
}

/**
 * What a member gate draws for a view (founder 2026-12-03: the join card printed three times down the Home, once per
 * gated section). A `page` gate owns the screen and shows the one card for the viewer; a `section` gate is a block
 * inside a page that already decided (the Home's `BannedGate`), so for anyone who is not a member it draws nothing.
 */
export type GateContent =
  | 'loading'
  | 'banned'
  | 'staff_2fa'
  | 'not_eligible'
  | 'join'
  | 'staff'
  | 'staff_read'
  | 'staff_member_only'
  | 'limited'
  | 'children'
  | 'nothing';

export function gateContent(
  view: MemberGateView,
  place: 'page' | 'section',
  /** The page is one a staff reader may read (feed, Ask, Jobs, profiles, posts, tags, Discover); default deny. */
  staffRead = false,
): GateContent {
  if (view === 'member') return 'children';
  // The page draws the one limited banner; its sections show their content under it (no banner per section).
  if (view === 'limited') return place === 'section' ? 'children' : 'limited';
  // A staff reader: the page draws the one "Staff view, read only" banner over the real content (Q-U-STAFF1).
  if (view === 'staff_read')
    return place === 'section' ? 'children' : staffRead ? 'staff_read' : 'staff_member_only';
  if (view === 'loading') return 'loading';
  return place === 'section' ? 'nothing' : view;
}
