/**
 * The monthly "update your km" card (founder 2026-11-30) and the one-time set-up strip after parking a vehicle
 * (simulation r2): when each shows and what the strip still lists.
 */
import { describe, expect, it } from 'vitest';
import { kmPrompt, setupStrip } from '../src/lib/garage/page-model';
import type { GarageVehicleDto, ReminderDto } from '../src/lib/garage/types';

const rem = (over: Partial<ReminderDto> = {}): ReminderDto => ({
  id: 'km:update',
  kind: 'km',
  subject: 'km',
  why: 'km_update',
  whyValue: 40,
  dueDate: null,
  daysLeft: null,
  status: 'open',
  snoozedUntil: null,
  ...over,
});
const vehicle = (over: Partial<GarageVehicleDto> = {}): GarageVehicleDto =>
  ({
    id: 'v1',
    odometerKm: 12_450,
    odometerUpdatedAt: '2026-10-21T05:00:00.000Z',
    papers: [],
    reminders: [],
    reminderPrefs: { inApp: false, push: false, email: false, leadDays: 'standard' },
    ...over,
  }) as GarageVehicleDto;

describe('update-your-km card', () => {
  it('shows while the km reminder is open, with the last reading and its date', () => {
    expect(kmPrompt(vehicle({ reminders: [rem()] }))).toEqual({ km: 12_450, on: '2026-10-21', days: 40 });
  });
  it('hides once ticked off or snoozed, and when there is no km reminder', () => {
    expect(kmPrompt(vehicle({ reminders: [rem({ status: 'done' })] }))).toBeNull();
    expect(kmPrompt(vehicle({ reminders: [rem({ status: 'snoozed' })] }))).toBeNull();
    expect(kmPrompt(vehicle())).toBeNull();
  });
});

describe('set-up strip after parking', () => {
  const now = new Date('2026-11-30T06:00:00Z');
  it('lists km, papers and reminders that are still to do', () => {
    expect(setupStrip(vehicle({ odometerUpdatedAt: null }), now, false)).toEqual([
      'km',
      'papers',
      'reminders',
    ]);
  });
  it('drops each step once done and hides when all are done or it was dismissed', () => {
    const ready = vehicle({
      odometerUpdatedAt: '2026-11-29T05:00:00.000Z',
      papers: [{ kind: 'puc', validUntil: '2027-05-01' } as GarageVehicleDto['papers'][number]],
      reminderPrefs: { inApp: true, push: false, email: false, leadDays: 'standard' },
    });
    expect(setupStrip(ready, now, false)).toEqual([]);
    expect(setupStrip(vehicle({ odometerUpdatedAt: null }), now, true)).toEqual([]);
  });
});
