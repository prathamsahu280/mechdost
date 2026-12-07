/**
 * Area leaderboard filters from the address (spec 23 § 9.7). No browser imports, so the server page and the client
 * helpers share it (build fix 2026-12-08: the page imported this through `recognition.ts`, which pulls the browser
 * sign-in code into a server module).
 */
import type { BoardPeriod } from '@mechdost/shared/ustaad/recognition';

export type BoardScope = 'city' | 'area';
export interface BoardFilters {
  period: BoardPeriod;
  scope: BoardScope;
  city: string | null;
}

/** The board's filters from the address (anything unknown reads as the default). */
export function parseBoardFilters(q: { period?: string; scope?: string; city?: string }): BoardFilters {
  return {
    period: q.period === 'all' ? 'all' : 'month',
    scope: q.scope === 'area' ? 'area' : 'city',
    city: q.city && /^[A-Z]{3}$/.test(q.city) ? q.city : null,
  };
}
