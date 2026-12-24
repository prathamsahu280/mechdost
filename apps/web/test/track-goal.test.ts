/**
 * Goals per link (links report, 2026-12-24): a form that worked sends one `goal_reached` with the public code of what was made
 * and the first link, exactly as sign-up and orders do; every goal of the catalogue is sent from one place.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import { GOAL_EVENT_GOALS } from '@mechdost/shared/tracked-links';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics', () => ({ track }));
vi.mock('@/lib/first-touch', () => ({ firstTouchProps: () => ({ ftSource: 'qr', ftCampaign: 'quote' }) }));

beforeEach(() => {
  track.mockReset();
});

describe('trackGoal', () => {
  it('sends the goal, the code and the first link, in the shape the API accepts', async () => {
    const { trackGoal } = await import('@/lib/track-goal');
    trackGoal('bulk_price', 'QT-RPR-2026-ABC123');
    expect(track.mock.calls).toEqual([
      [
        'goal_reached',
        { goal: 'bulk_price', code: 'QT-RPR-2026-ABC123', ftSource: 'qr', ftCampaign: 'quote' },
      ],
    ]);
    expect(CLIENT_EVENT_SCHEMAS.goal_reached.safeParse(track.mock.calls[0]?.[1]).success).toBe(true);
  });

  it('every goal is sent by exactly one form, and the booking event carries the first link', () => {
    const root = join(__dirname, '..', 'src', 'components');
    const sources = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => readFileSync(join(root, f), 'utf8'));
    for (const goal of GOAL_EVENT_GOALS)
      expect(sources.filter((s) => s.includes(`trackGoal('${goal}', `)).length, goal).toBe(1);
    const booking = sources.filter(
      (s) => s.includes("track('booking_confirmed'") && s.includes('demo: false'),
    );
    expect(booking).toHaveLength(1);
    expect(booking[0]).toMatch(/demo: false,\s+...firstTouchProps\(\)/u);
  });
});
