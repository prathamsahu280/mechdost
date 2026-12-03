/**
 * Who is reading the network (founder 2026-12-03, Q-U-STAFF1; spec 23 § 21-SV). A read repository takes a
 * `UstaadViewer`: a member (`UstaadActor`, unchanged) or a staff reader (a staff session holding `ustaad:read` or
 * `ustaad:moderate`, no membership). Writes keep taking `UstaadActor` / member ids, so a staff reader cannot be passed
 * to a write: the type has no `memberId`.
 *
 * Inside the reads, a staff reader is resolved to `NO_MEMBER` as its id: the nil uuid, which no member row carries (ids
 * are uuid v7 and the column is a FK target), so every "my follows / likes / saves / votes / blocks / mutes / own"
 * predicate is simply false and nothing personal is invented. It is never written (writes never see a staff viewer).
 * The staff reader's city (for the member-shaped "my city" parts of the feed, Q&A, jobs, Discover) is their first
 * scoped city, or the first live city for an all-cities grant; their content reach is their city scope.
 */
import { asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { cities, ustaadMembers } from '../../schema';
import { NotFoundError } from '../errors';
import type { Tx } from '../orders';
import type { CityScope } from '../routing';
import type { UstaadActor } from './qa';

export interface UstaadStaffViewer {
  kind: 'staff';
  userId: string;
  /** The grants' city scope for `ustaad:read | ustaad:moderate` (never empty: the API checks before). */
  scope: CityScope;
}

export type UstaadViewer = UstaadActor | UstaadStaffViewer;

export const isUstaadStaffViewer = (v: UstaadViewer): v is UstaadStaffViewer =>
  'kind' in v && v.kind === 'staff';

/** "No member": the viewer id a staff reader resolves to (see the file comment). */
export const NO_MEMBER = '00000000-0000-0000-0000-000000000000';

type MemberRow = typeof ustaadMembers.$inferSelect;

export interface ResolvedUstaadViewer {
  /** The member id, or `NO_MEMBER` for a staff reader. */
  id: string;
  /** The city the member-shaped reads treat as "mine". */
  cityId: string;
  /** Set for a staff reader. */
  staff: UstaadStaffViewer | null;
  /** The member row, null for a staff reader. */
  row: MemberRow | null;
}

/** The city a staff reader's "my city" reads use; 404 when the scope names no city. */
export async function ustaadStaffHomeCity(tx: Tx, scope: CityScope): Promise<string> {
  if (!scope.all) {
    const [first] = scope.cityIds;
    if (!first) throw new NotFoundError('Not found');
    return first;
  }
  const [c] = await tx
    .select({ id: cities.id })
    .from(cities)
    .where(eq(cities.status, 'live'))
    .orderBy(asc(cities.createdAt), asc(cities.id))
    .limit(1);
  if (!c) throw new NotFoundError('Not found');
  return c.id;
}

/** The member's row (404 when they left or are banned) or the staff reader's lens. */
export async function resolveUstaadViewer(tx: Tx, viewer: UstaadViewer): Promise<ResolvedUstaadViewer> {
  if (isUstaadStaffViewer(viewer))
    return { id: NO_MEMBER, cityId: await ustaadStaffHomeCity(tx, viewer.scope), staff: viewer, row: null };
  const [row] = await tx.select().from(ustaadMembers).where(eq(ustaadMembers.id, viewer.memberId)).limit(1);
  if (!row || row.status === 'left' || row.status === 'banned') throw new NotFoundError('Member not found');
  return { id: row.id, cityId: row.cityId, staff: null, row };
}

/** SQL: the city column is inside the staff scope (always true for an all-cities grant). */
export function inUstaadStaffScope(scope: CityScope, cityCol: AnyPgColumn | SQL): SQL {
  if (scope.all) return sql`true`;
  if (scope.cityIds.length === 0) return sql`false`;
  return inArray(cityCol as AnyPgColumn, scope.cityIds);
}

/** True when the city id is inside the staff scope. */
export const ustaadStaffSees = (scope: CityScope, cityId: string): boolean =>
  scope.all || scope.cityIds.includes(cityId);
