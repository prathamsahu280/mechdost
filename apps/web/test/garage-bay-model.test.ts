import { describe, expect, it } from 'vitest';
import { bayLightsSvg, spotFor, spotParts, SPOT_COLOURS } from '../src/lib/garage/bay-model';
import { VEHICLE_PHOTOS } from '../src/content/vehicle-photos';
import type { GarageVehicleDto, PaperDto, PartHealthDto } from '../src/lib/garage/types';

/**
 * The bay's check points (demo v2, built on real data 2026-12-02): tyres, battery, engine oil and papers read the
 * vehicle's own parts and papers; a point the vehicle does not have is not drawn; status never comes from a guess.
 */
function part(over: Partial<PartHealthDto>): PartHealthDto {
  return {
    code: 'engine_oil',
    name: 'Engine oil',
    safetyCritical: false,
    status: 'good',
    lifeLeftPct: 80,
    measurement: null,
    replaceBy: null,
    lastCheckedAt: '2026-10-01',
    source: 'workshop',
    workshopName: null,
    flagged: false,
    checkId: 'c1',
    ...over,
  };
}
function paper(over: Partial<PaperDto>): PaperDto {
  return {
    id: 'p1',
    version: 1,
    kind: 'puc',
    status: 'good',
    validUntil: '2027-01-01',
    daysLeft: 34,
    issuer: null,
    last4: null,
    facts: [],
    hasCopy: false,
    ...over,
  };
}
const vehicle = (parts: PartHealthDto[], papers: PaperDto[] = []) =>
  ({ parts, papers }) as unknown as GarageVehicleDto;

describe('bay check points', () => {
  it('reads each point from the vehicle parts, worst status first', () => {
    const v = vehicle([
      part({ code: 'tyre_front', status: 'good' }),
      part({ code: 'tyre_rear', status: 'due' }),
      part({ code: 'battery_12v', status: 'watch' }),
      part({ code: 'engine_oil', status: 'not_checked', lifeLeftPct: null }),
    ]);
    expect(spotFor(v, 'tyre')).toMatchObject({ tone: 'due' });
    expect(spotFor(v, 'tyre')?.parts.map((p) => p.code)).toEqual(['tyre_front', 'tyre_rear']);
    expect(spotFor(v, 'battery')).toMatchObject({ tone: 'soon' });
    expect(spotFor(v, 'oil')).toMatchObject({ tone: 'none' });
  });

  it('draws no point for a part the vehicle does not track (an electric scooter has no engine oil)', () => {
    const v = vehicle([part({ code: 'ev_battery_pack' }), part({ code: 'tyre' })]);
    expect(spotFor(v, 'oil')).toBeNull();
    expect(spotFor(v, 'battery')?.parts[0]?.code).toBe('ev_battery_pack');
    expect(spotParts(v, VEHICLE_PHOTOS['ola-electric-s1-2w']?.spots ?? {})).toEqual([
      'tyre',
      'battery',
      'papers',
    ]);
  });

  it('papers always show: the insurance or PUC that runs out first sets the tone; none added is not checked', () => {
    expect(spotFor(vehicle([]), 'papers')).toMatchObject({ tone: 'none' });
    const v = vehicle(
      [],
      [paper({ kind: 'puc', status: 'good' }), paper({ kind: 'insurance_tp', status: 'watch', daysLeft: 9 })],
    );
    expect(spotFor(v, 'papers')).toMatchObject({ tone: 'soon' });
    expect(spotFor(vehicle([], [paper({ status: 'due', daysLeft: -2 })]), 'papers')).toMatchObject({
      tone: 'due',
    });
  });

  it('has a colour for every tone', () => {
    expect(Object.keys(SPOT_COLOURS).sort()).toEqual(['due', 'none', 'ok', 'soon']);
  });
});

describe('bay lights', () => {
  it('draws a beam and glow per headlight and a red glow per tail light, all hidden until the lamp is off', () => {
    const svg = bayLightsSvg('t', {
      head: [
        [17, 43.5, 2.2],
        [34.6, 45.5, 2.7],
      ],
      tail: [[86, 31, 1.8]],
      beam: 177,
      len: 820,
      g: 0.87,
    });
    expect(svg.match(/class="gb-on gb-beam"/g)?.length).toBe(2);
    expect(svg).toContain('fill="#ff2a1f"');
    expect(svg).toContain('viewBox="0 0 1600 1000"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).not.toMatch(/NaN|undefined/);
  });

  it('points the beam the way the vehicle faces', () => {
    const left = bayLightsSvg('l', { head: [[20, 50, 2]], tail: [], beam: 180, len: 800, g: 0.9 });
    const right = bayLightsSvg('r', { head: [[80, 50, 2]], tail: [], beam: 0, len: 800, g: 0.9 });
    const x2 = (s: string) => Number(/x2="(-?[\d.]+)"/.exec(s)?.[1]);
    expect(x2(left)).toBeLessThan(320);
    expect(x2(right)).toBeGreaterThan(1280);
  });
});
