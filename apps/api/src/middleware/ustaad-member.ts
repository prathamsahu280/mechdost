/**
 * Ustaad Network gates (spec 23 § 3; founder 2026-11-26 "staff preview"). Two layers, in this order:
 *
 * 1. `ustaadGate` — who may reach the network at all, from the setting `ustaad.access` (`off | staff_preview | open`).
 *    Anyone refused gets exactly the response of a path that does not exist (the app's generic 404), whether they are
 *    signed out, signed in as a customer or carry a broken token, so nobody can tell the network is there. Only when
 *    the network is `open` does a signed-out caller get the usual 401. Staff = a staff grant in a staff (two-step)
 *    session (`isStaffGrant`). During `staff_preview` a preview tester (admin-edited list, founder 2026-11-27) is let
 *    through too: this gate only; a tester is not staff anywhere else.
 * 2. `requireUstaadMember` — member routes: an active member row (404 otherwise; `USTAAD_BANNED` 403). A staff
 *    reader without a membership (`ustaad:read | ustaad:moderate`) passes on the GET allowlist of
 *    `@mechdost/shared/ustaad/staff-read` and gets 403 `USTAAD_STAFF_READ_ONLY` elsewhere (Q-U-STAFF1). The row and
 *    the `mechanic` grant are written in one transaction, so the guard reads the row (fresh) and never trusts a cached
 *    session: a member who just left is out at once, a member who just joined is in at once.
 *    An approved mechanic with no membership reads as a visitor while the switch is on (§ 4a-quinquies).
 * 3. Eligibility (founder 2026-12-06, reverses 2026-11-30; `@mechdost/shared/ustaad/eligibility`): only approved
 *    mechanics, a workshop owner or staff grant never counts. Read fresh with the member row; a member who lost the link is treated as not a member (404,
 *    content kept). Staff in a staff session preview without a link.
 */
import type { Context, MiddlewareHandler } from 'hono';
import { createMiddleware } from 'hono/factory';
import {
  cityScopeFrom,
  readUstaadAccess,
  readUstaadPreviewTesterIds,
  readUstaadSettingValues,
  ustaadEligibilityOf,
  ustaadMemberOfUser,
  ustaadVisitorOf,
  type CityScope,
  type UstaadStaffViewer,
  type UstaadViewer,
} from '@mechdost/db/repo';
import { isUstaadStaffReadCall, USTAAD_STAFF_READ_ONLY } from '@mechdost/shared/ustaad/staff-read';
import { isStaffGrant } from '@mechdost/shared/auth';
import { isUstaadVisitorReadCall, USTAAD_JOIN_NEEDED } from '@mechdost/shared/ustaad/visitor';
import { ustaadAccessDecision } from '@mechdost/shared/ustaad/access';
import type { UstaadAccessMode } from '@mechdost/shared/ustaad/codes';
import type { SessionCache } from '../auth/session-cache';
import { ApiError, handleNotFound } from '../errors';
import type { AppDeps, AppEnv } from '../types';
import { visitStamp } from '../ustaad/visit-stamp';
import { authenticate, BEARER } from './auth';

/** What the gate needs: the mode and, during the staff preview, the preview testers' user ids. */
export interface UstaadAccessSnapshot {
  mode: UstaadAccessMode;
  testers: ReadonlySet<string>;
}

/**
 * Per-instance cache of the access mode and the preview testers list (10 s); an admin save on this instance clears it
 * at once, other instances follow within the TTL (rule 7). One load reads both, so a refused caller costs no extra
 * query.
 */
export class UstaadAccessCache {
  private value: (UstaadAccessSnapshot & { until: number }) | null = null;
  constructor(
    private readonly load: () => Promise<UstaadAccessSnapshot>,
    private readonly ttlMs = 10_000,
    private readonly now: () => number = Date.now,
  ) {}
  async snapshot(): Promise<UstaadAccessSnapshot> {
    if (this.value && this.value.until > this.now()) return this.value;
    const snap = await this.load();
    this.value = { ...snap, until: this.now() + this.ttlMs };
    return snap;
  }
  async get(): Promise<UstaadAccessMode> {
    return (await this.snapshot()).mode;
  }
  clear(): void {
    this.value = null;
  }
}

export function ustaadAccessCache(deps: Pick<AppDeps, 'db'>): UstaadAccessCache {
  return new UstaadAccessCache(async () => {
    const mode = await readUstaadAccess(deps.db);
    // The list matters only during the staff preview (off hides everyone, open lets everyone in).
    const testers = mode === 'staff_preview' ? await readUstaadPreviewTesterIds(deps.db) : [];
    return { mode, testers: new Set(testers) };
  });
}

/** True when the signed-in caller holds a staff grant in a staff session (the grants exclude withheld ones). */
export const isUstaadStaff = (c: Context<AppEnv>): boolean => c.get('auth').grants.some(isStaffGrant);

export function ustaadGate(
  deps: Pick<AppDeps, 'db' | 'verifier'>,
  sessions: SessionCache,
  access: UstaadAccessCache,
): MiddlewareHandler<AppEnv> {
  const auth = authenticate(deps, sessions);
  return createMiddleware<AppEnv>(async (c, next) => {
    const { mode, testers } = await access.snapshot();
    if (mode === 'off') return handleNotFound(c);
    const hasToken = BEARER.test(c.req.header('authorization') ?? '');
    if (!hasToken) {
      if (ustaadAccessDecision(mode, { signedIn: false, staff: false, tester: false }) === 'sign_in')
        throw new ApiError(401, 'AUTH_REQUIRED', 'Sign in to continue');
      return handleNotFound(c);
    }
    let authenticated = false as boolean;
    try {
      await auth(c, () => {
        authenticated = true;
        return Promise.resolve();
      });
    } catch (err) {
      // A bad token, a blocked or deactivated account: an outsider still learns nothing while the network is closed.
      if (mode === 'open') throw err;
      return handleNotFound(c);
    }
    if (!authenticated) return handleNotFound(c);
    const viewer = {
      signedIn: true,
      staff: isUstaadStaff(c),
      // A tester is let through this gate only: never staff, so no staff preview, no `general.enabled` bypass.
      tester: testers.has(c.get('auth').user.id),
    };
    if (ustaadAccessDecision(mode, viewer) !== 'allow') return handleNotFound(c);
    await next();
  });
}

/** A staff member whose staff session expired: grants withheld until the password and phone code again (founder 2026-12-02). */
export const isStaffSessionExpired = (c: Context<AppEnv>): boolean =>
  c.get('auth').staffWithheld.some(isStaffGrant);

/** An approved mechanic application (founder 2026-12-06: a workshop grant never counts), or staff in a staff session. */
export async function linkedOrStaff(deps: Pick<AppDeps, 'db'>, c: Context<AppEnv>): Promise<boolean> {
  if (isUstaadStaff(c)) return true;
  return (await ustaadEligibilityOf(deps.db, c.get('auth').user.id)).eligible;
}

/**
 * The city scope in which this staff session reads the network (`ustaad:read` or `ustaad:moderate`, union of both),
 * or null when it holds neither (finance, marketing, catalogue, a withheld staff grant: the network stays invisible).
 */
export function ustaadStaffReadScope(c: Context<AppEnv>): CityScope | null {
  const grants = c.get('auth').grants;
  const scopes = [cityScopeFrom(grants, 'ustaad:read'), cityScopeFrom(grants, 'ustaad:moderate')];
  if (scopes.some((s) => s.all)) return { all: true };
  const ids = [...new Set(scopes.flatMap((s) => (s.all ? [] : s.cityIds)))];
  return ids.length > 0 ? { all: false, cityIds: ids } : null;
}

/** 403 for a staff reader on anything but the allowlist (enforced here, never only hidden in the web). */
function refuseStaffWrite(): never {
  throw new ApiError(403, USTAAD_STAFF_READ_ONLY, 'Staff read the network; they cannot act as a member');
}

/**
 * A caller with no membership (none, or left): a staff reader (Q-U-STAFF1) passes on the shared allowlist of GET
 * routes as a read-only viewer and gets 403 `USTAAD_STAFF_READ_ONLY` on every other member route; anyone else gets
 * the generic 404 (`not_found`).
 */
function asStaffReader(c: Context<AppEnv>): 'next' | 'not_found' {
  const scope = ustaadStaffReadScope(c);
  if (!scope) return 'not_found';
  if (!isUstaadStaffReadCall(c.req.method, c.req.path)) refuseStaffWrite();
  const mod = cityScopeFrom(c.get('auth').grants, 'ustaad:moderate');
  c.set('ustaadStaffViewer', {
    kind: 'staff',
    userId: c.get('auth').user.id,
    scope,
    // Security review M1: only moderators open held and removed items by id.
    moderate: mod.all || mod.cityIds.length > 0 ? mod : null,
  });
  return 'next';
}

/**
 * An approved mechanic who has not joined (founder 2026-12-26; § 4a-quinquies): reads the allowlisted GET routes as a
 * visitor; every other member route answers `USTAAD_JOIN_NEEDED`, which the web turns into the one-screen join.
 */
async function asVisitor(deps: Pick<AppDeps, 'db'>, c: Context<AppEnv>): Promise<boolean> {
  const userId = c.get('auth').user.id;
  const visitor = await ustaadVisitorOf(deps.db, userId);
  if (!visitor) return false;
  if (!isUstaadVisitorReadCall(c.req.method, c.req.path))
    throw new ApiError(403, USTAAD_JOIN_NEEDED, 'Join the network to do this');
  c.set('ustaadVisitor', { kind: 'visitor', userId, ...visitor });
  return true;
}

/** The viewer of an allow-listed read route: the member, the staff reader or the visitor; 404 otherwise. */
export function ustaadViewerOf(c: Context<AppEnv>): UstaadViewer {
  const staff = c.get('ustaadStaffViewer');
  if (staff) return staff;
  const visitor = c.get('ustaadVisitor');
  if (visitor) return visitor;
  const member = c.get('ustaadMember');
  if (!member) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  return { userId: c.get('auth').user.id, memberId: member.id };
}

/** The visitor of this request, if any. */
export const ustaadVisitorViewerOf = (c: Context<AppEnv>) => c.get('ustaadVisitor') ?? null;

/** The staff reader of this request, if any. */
export const ustaadStaffViewerOf = (c: Context<AppEnv>): UstaadStaffViewer | null =>
  c.get('ustaadStaffViewer') ?? null;

/**
 * The member is in the network now: the weekly summary counts from here, the WhatsApp cooldown skips a member who is in the app
 * (founder 2026-12-01), and the active-member figures count the day. At most one statement a minute per member and process, also
 * when two path patterns run the guard twice for one request.
 */
function markVisit(deps: Pick<AppDeps, 'db'>, c: Context<AppEnv>, memberId: string): void {
  visitStamp.mark(deps.db, { id: memberId, userId: c.get('auth').user.id });
}

/**
 * The member's own standing and appeal routes only (SIM-P27): like `requireUstaadMember`, but a banned member is let
 * through, so the banned screen can say why and offer the appeal. Members who left and non-members still get 404.
 */
export function requireUstaadMemberAnyStanding(deps: Pick<AppDeps, 'db'>): MiddlewareHandler<AppEnv> {
  return createMiddleware<AppEnv>(async (c, next) => {
    const member = await ustaadMemberOfUser(deps.db, c.get('auth').user.id);
    if (!member || member.status === 'left') {
      // Standing and appeals are a member's own: a staff reader is refused like every write.
      if (ustaadStaffReadScope(c)) refuseStaffWrite();
      return handleNotFound(c);
    }
    if (!(await linkedOrStaff(deps, c))) return handleNotFound(c);
    const s = await readUstaadSettingValues(deps.db, ['ustaad.general.enabled']);
    if (!s['ustaad.general.enabled'] && !isUstaadStaff(c)) return handleNotFound(c);
    c.set('ustaadMember', member);
    markVisit(deps, c, member.id);
    await next();
  });
}

/** Member routes: an active member (or restricted: the repositories decide what restricted members may do). */
export function requireUstaadMember(deps: Pick<AppDeps, 'db'>): MiddlewareHandler<AppEnv> {
  return createMiddleware<AppEnv>(async (c, next) => {
    const member = await ustaadMemberOfUser(deps.db, c.get('auth').user.id);
    if (!member || member.status === 'left') {
      if (asStaffReader(c) === 'not_found' && !(await asVisitor(deps, c))) return handleNotFound(c);
      await next();
      return;
    }
    // A member who lost the mechanic approval is not a member any more (content kept; founder 2026-11-30, 2026-12-06).
    if (!(await linkedOrStaff(deps, c))) return handleNotFound(c);
    if (member.status === 'banned')
      throw new ApiError(403, 'USTAAD_BANNED', 'This account cannot use the network');
    // `general.enabled` off hides the network from members; staff keep their preview.
    const s = await readUstaadSettingValues(deps.db, ['ustaad.general.enabled']);
    if (!s['ustaad.general.enabled'] && !isUstaadStaff(c)) return handleNotFound(c);
    c.set('ustaadMember', member);
    markVisit(deps, c, member.id);
    await next();
  });
}
