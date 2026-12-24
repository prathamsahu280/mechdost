import type { ClientEvents } from '@mechdost/shared/analytics';
import { track } from './analytics';
import { firstTouchProps } from './first-touch';

/**
 * Something a poster, QR code or link asks for has happened: an application, a bulk price request, a roadside request (links
 * report, 2026-12-24). Call it once, after the API said yes, with the public code of what was made; the report counts it only when
 * that row exists. Orders, sign-ups and workshop bookings have their own events.
 */
export function trackGoal(goal: ClientEvents['goal_reached']['goal'], code: string): void {
  track('goal_reached', { goal, code, ...firstTouchProps() });
}
