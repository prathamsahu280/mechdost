import { describe, expect, it } from 'vitest';
import {
  jobGroup,
  nextUp,
  paperVital,
  roadGroups,
  roadLanes,
  roadLaneTops,
  serviceVital,
  setupItems,
  shopCategory,
  shopHref,
  spendDelta,
  detailTabs,
  spends,
  inSentence,
  typicalCostRupees,
  vehicleKind,
} from '../src/lib/garage/page-model';
import type { GarageVehicleDto, PaperDto, PartHealthDto, ServiceLogDto } from '../src/lib/garage/types';

const NOW = new Date('2026-11-28T06:30:00Z');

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
function vehicle(over: Partial<GarageVehicleDto> = {}): GarageVehicleDto {
  return {
    id: 'v1',
    version: 1,
    type: '2W',
    make: 'Honda',
    model: 'Activa 6G',
    year: 2021,
    fuel: 'petrol',
    registration: 'CG04MK2817',
    colour: null,
    odometerKm: 12_180,
    odometerUpdatedAt: '2026-11-20',
    nextService: { dueKm: 12_400, dueDate: null },
    score: {
      total: 70,
      parts: { score: 70, weight: 50, reason: null },
      papers: { score: 70, weight: 25, reason: null },
      servicing: { score: 70, weight: 25, reason: null },
      cap: null,
    },
    parts: [],
    papers: [],
    services: [],
    reminders: [],
    cost: { labourPaise: 0, partsPaise: 0, insurancePaise: 0, km12m: null },
    reminderPrefs: { inApp: true, push: false, email: false, leadDays: 'standard' },
    ...over,
  };
}

describe('vehicleKind', () => {
  it('draws a scooter, a bike and a car by type and model', () => {
    expect(vehicleKind({ type: '2W', model: 'Activa 6G' })).toBe('scooter');
    expect(vehicleKind({ type: '2W', model: 'Pulsar 150' })).toBe('bike');
    expect(vehicleKind({ type: '4W', model: 'Swift' })).toBe('car');
    expect(vehicleKind({ type: '3W', model: 'Treo' })).toBe('car');
  });
});

describe('serviceVital', () => {
  it('is none without a next service', () => {
    expect(serviceVital(vehicle({ nextService: null }), NOW)).toEqual({ kind: 'none' });
  });
  it('is soon within 500 km, due at or past the mark, ok otherwise', () => {
    expect(serviceVital(vehicle(), NOW)).toMatchObject({ kind: 'set', tone: 'soon', kmLeft: 220 });
    expect(serviceVital(vehicle({ nextService: { dueKm: 12_180, dueDate: null } }), NOW)).toMatchObject({
      tone: 'due',
    });
    expect(serviceVital(vehicle({ nextService: { dueKm: 15_000, dueDate: null } }), NOW)).toMatchObject({
      tone: 'ok',
    });
  });
  it('turns due when only the date has passed', () => {
    const v = vehicle({ nextService: { dueKm: null, dueDate: '2026-11-01' } });
    expect(serviceVital(v, NOW)).toMatchObject({ tone: 'due', kmLeft: null });
  });
});

describe('paperVital', () => {
  it('asks to add a date when the group has none', () => {
    expect(paperVital(vehicle(), 'puc')).toEqual({ kind: 'add', paper: 'puc' });
    expect(paperVital(vehicle(), 'insurance')).toEqual({ kind: 'add', paper: 'insurance_tp' });
  });
  it('uses the insurance paper that runs out first', () => {
    const v = vehicle({
      papers: [
        paper({ kind: 'insurance_od', daysLeft: 200 }),
        paper({ kind: 'insurance_tp', daysLeft: 10, status: 'watch' }),
      ],
    });
    const r = paperVital(v, 'insurance');
    expect(r).toMatchObject({ kind: 'set', tone: 'soon' });
    if (r.kind === 'set') expect(r.paper.kind).toBe('insurance_tp');
  });
  it('says not needed for an electric vehicle', () => {
    expect(
      paperVital(
        vehicle({ papers: [paper({ status: 'not_needed', validUntil: null, daysLeft: null })] }),
        'puc',
      ),
    ).toEqual({ kind: 'na' });
  });
});

describe('roadGroups and nextUp', () => {
  const v = vehicle({
    parts: [
      part({ code: 'engine_oil', status: 'watch', replaceBy: { km: 12_400, date: null } }),
      part({ code: 'tyres', status: 'good', replaceBy: { km: 20_000, date: null } }),
    ],
  });
  it('groups a service and a part due at the same km under one lamp', () => {
    const g = roadGroups(v);
    expect(g[0]).toMatchObject({ km: 12_400, subjects: ['service', 'engine_oil'] });
    expect(g[1]?.km).toBe(20_000);
  });
  it('picks the most urgent job next', () => {
    const n = nextUp(vehicle({ ...v, nextService: { dueKm: 12_100, dueDate: null } }), NOW);
    expect(n).toMatchObject({ subject: 'service', tone: 'due', kmLeft: -80 });
    expect(nextUp(vehicle({ nextService: null }), NOW)).toBeNull();
  });
});

describe('spends', () => {
  it('sums this year by month, last year, and the split', () => {
    const log = (
      date: string,
      total: number,
      labour: number | null,
      parts: number | null,
    ): ServiceLogDto => ({
      id: date,
      date,
      km: null,
      workshopName: null,
      source: 'owner',
      code: null,
      totalPaise: total,
      labourPaise: labour,
      partsPaise: parts,
      items: [],
      note: null,
      version: 1,
    });
    const s = spends(
      vehicle({
        services: [
          log('2026-07-14', 118_000, 60_000, 40_000),
          log('2026-03-02', 64_000, null, null),
          log('2025-05-01', 99_000, null, null),
        ],
      }),
      NOW,
    );
    expect(s.year).toBe(2026);
    expect(s.months[6]).toBe(118_000);
    expect(s.months[2]).toBe(64_000);
    expect(s.totalPaise).toBe(182_000);
    expect(s.lastYearPaise).toBe(99_000);
    expect(s.labourPaise).toBe(60_000);
    expect(s.otherPaise).toBe(82_000);
    expect(spendDelta(s)).toBe(83_000);
  });

  it('no spend last year: no "more than last year" line (simulation B8)', () => {
    expect(spendDelta({ totalPaise: 160_050, lastYearPaise: 0 })).toBeNull();
    expect(spendDelta({ totalPaise: 10_000, lastYearPaise: 30_000 })).toBe(-20_000);
  });
});

describe('inSentence', () => {
  it('lowers the first letter of an English paper name, keeps PUC and Hindi (simulation B10)', () => {
    expect(inSentence('Third-party insurance', 'en')).toBe('third-party insurance');
    expect(inSentence('PUC', 'en')).toBe('PUC');
    expect(inSentence('Pollution check (PUC)', 'en')).toBe('pollution check (PUC)');
    expect(inSentence('थर्ड पार्टी बीमा', 'hi')).toBe('थर्ड पार्टी बीमा');
  });
});

describe('setupItems', () => {
  it('marks details, a recent km, dated papers and reminders', () => {
    const items = setupItems(vehicle({ papers: [paper({ kind: 'puc' })] }), NOW);
    expect(Object.fromEntries(items.map((i) => [i.key, i.done]))).toEqual({
      details: true,
      km: true,
      ins: false,
      puc: true,
      rc: false,
      rem: true,
    });
  });
});

describe('shop links and costs', () => {
  it('maps a job to a shop category and the vehicle segment', () => {
    expect(jobGroup('tyre_front')).toBe('tyres');
    expect(jobGroup('oil_filter')).toBe('filter');
    expect(shopCategory('battery_12v')).toBe('batteries');
    expect(shopCategory('service')).toBeNull();
    expect(shopHref('/hi', '4W', 'tyres')).toBe('/hi/shop?category=tyres&segment=car_suv');
  });
  it('has a typical cost for the common jobs only', () => {
    expect(typicalCostRupees('2W', 'engine_oil')).toBe(450);
    expect(typicalCostRupees('4W', 'spark_plug')).toBeNull();
  });
});

describe('roadLanes (stops on the road never print over each other)', () => {
  const overlaps = (pos: number[], span: number[], lane: number[]) => {
    for (let i = 0; i < pos.length; i += 1)
      for (let j = i + 1; j < pos.length; j += 1) {
        if (lane[i] !== lane[j]) continue;
        const gap = Math.abs((pos[i] ?? 0) - (pos[j] ?? 0)) - ((span[i] ?? 0) + (span[j] ?? 0)) / 2;
        if (gap < 0) return true;
      }
    return false;
  };
  it('keeps well-spaced stops on the first lane', () => {
    expect(roadLanes([10, 50, 90], [20, 20, 20])).toEqual([0, 0, 0]);
  });
  it('drops close stops to further lanes (live 2026-11-29: 3,100 / 3,500 / 4,000 / 4,300 km at 320 px)', () => {
    const pos = [20, 30, 41, 52, 60];
    const span = [33, 33, 33, 33, 33];
    const lanes = roadLanes(pos, span);
    expect(overlaps(pos, span, lanes)).toBe(false);
    expect(Math.max(...lanes)).toBeGreaterThan(0);
  });
  it('reuses a lane once the stop before it has ended', () => {
    expect(roadLanes([10, 12, 60], [20, 20, 20])).toEqual([0, 1, 0]);
  });
  it('answers an empty road', () => {
    expect(roadLanes([], [])).toEqual([]);
  });
});

describe('roadLaneTops (a lane starts below the tallest stop of the lane above)', () => {
  it('puts the first lane on the road and stacks the next ones under the measured heights', () => {
    // Live 2026-11-29 (UI state audit, 320 px Hindi): three-line labels in lane 0 ran into lane 1 at a fixed 120 px.
    expect(roadLaneTops([0, 1, 0, 2], [60, 40, 30, 50])).toEqual({ tops: [70, 140, 190], height: 248 });
  });
  it('answers one lane', () => {
    expect(roadLaneTops([0, 0], [40, 52])).toEqual({ tops: [70], height: 130 });
  });
  it('answers an empty road', () => {
    expect(roadLaneTops([], [])).toEqual({ tops: [70], height: 120 });
  });
});

describe('detailTabs', () => {
  it('hides the Ask tab (every AI tool and the AI consent) while AI is off (simulation B3)', () => {
    expect(detailTabs(false)).toEqual(['parts', 'papers', 'reminders']);
    expect(detailTabs(true)).toEqual(['parts', 'papers', 'reminders', 'ask']);
  });
});
