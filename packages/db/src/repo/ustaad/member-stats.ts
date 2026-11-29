/**
 * SIM-G14: the members and joins counter of the community console. One grouped query over `ustaad_members`
 * (index on city and level, status, last active) in the caller's city scope: members now (not left), joined today
 * (India day), in the last 7 and 30 days, and active in the last 7 days; one row per city so a city manager sees
 * only their cities and a super admin sees every city and the total. Counts only, no member is named.
 */
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { MemberStats } from '@mechdost/shared/ustaad/dto/console';
import { cities, ustaadMembers } from '../../schema';
import type { Tx } from '../orders';
import type { UstaadStaff } from './moderation';

const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 330 * 60_000;

/** Midnight in India as an instant (business days are IST days). */
export function istDayStart(now: Date): Date {
  const shifted = now.getTime() + IST_OFFSET_MS;
  return new Date(Math.floor(shifted / DAY_MS) * DAY_MS - IST_OFFSET_MS);
}

export async function ustaadMemberStats(tx: Tx, staff: UstaadStaff, now = new Date()): Promise<MemberStats> {
  const today = istDayStart(now);
  const d7 = new Date(now.getTime() - 7 * DAY_MS);
  const d30 = new Date(now.getTime() - 30 * DAY_MS);
  const at = (d: Date) => sql`${d.toISOString()}::timestamptz`;
  const scope = staff.scope.all
    ? sql`true`
    : staff.scope.cityIds.length === 0
      ? sql`false`
      : inArray(ustaadMembers.cityId, staff.scope.cityIds);
  const rows = await tx
    .select({
      cityCode: cities.code,
      total: sql<number>`count(*)::int`,
      today: sql<number>`(count(*) filter (where ${ustaadMembers.joinedAt} >= ${at(today)}))::int`,
      week: sql<number>`(count(*) filter (where ${ustaadMembers.joinedAt} >= ${at(d7)}))::int`,
      month: sql<number>`(count(*) filter (where ${ustaadMembers.joinedAt} >= ${at(d30)}))::int`,
      active: sql<number>`(count(*) filter (where ${ustaadMembers.lastActiveAt} >= ${at(d7)}))::int`,
    })
    .from(ustaadMembers)
    .innerJoin(cities, eq(cities.id, ustaadMembers.cityId))
    .where(and(ne(ustaadMembers.status, 'left'), scope))
    .groupBy(cities.code)
    .orderBy(asc(cities.code));
  const byCity = rows.map((r) => ({
    cityCode: r.cityCode,
    total: r.total,
    joinedToday: r.today,
    joined7d: r.week,
    joined30d: r.month,
    activeWeek: r.active,
  }));
  const sum = (key: 'total' | 'joinedToday' | 'joined7d' | 'joined30d' | 'activeWeek') =>
    byCity.reduce((n, r) => n + r[key], 0);
  return {
    total: sum('total'),
    joinedToday: sum('joinedToday'),
    joined7d: sum('joined7d'),
    joined30d: sum('joined30d'),
    activeWeek: sum('activeWeek'),
    byCity,
  };
}
