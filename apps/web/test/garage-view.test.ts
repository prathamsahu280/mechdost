import { describe, expect, it } from 'vitest';
import {
  attentionItems,
  costPerKmPaise,
  roadAhead,
  daysSince,
  filterParts,
  maskedNumber,
  partCounts,
  scoreWorkings,
  strengthsAndShortcomings,
  timeline,
} from '../src/lib/garage/view';
import type {
  GarageVehicleDto,
  HealthScoreDto,
  PaperDto,
  PartHealthDto,
  ServiceLogDto,
} from '../src/lib/garage/types';

const part = (over: Partial<PartHealthDto>): PartHealthDto => ({
  code: 'x',
  name: 'X',
  safetyCritical: false,
  status: 'good',
  lifeLeftPct: 80,
  measurement: null,
  replaceBy: null,
  lastCheckedAt: '2026-11-01',
  source: 'owner',
  workshopName: null,
  flagged: false,
  checkId: null,
  ...over,
});
const paper = (over: Partial<PaperDto>): PaperDto => ({
  id: null,
  version: null,
  kind: 'insurance_tp',
  status: 'good',
  validUntil: '2027-01-01',
  daysLeft: 100,
  issuer: null,
  last4: null,
  facts: [],
  hasCopy: false,
  ...over,
});

describe('daysSince', () => {
  it('counts whole days between a date and now', () => {
    expect(daysSince('2026-11-19', new Date('2026-11-29T10:00:00Z'))).toBe(10);
    expect(daysSince('2026-11-29', new Date('2026-11-29T10:00:00Z'))).toBe(0);
  });
});

describe('maskedNumber', () => {
  it('shows only the last four characters', () => {
    expect(maskedNumber('4821')).toBe('•••• 4821');
    expect(maskedNumber(null)).toBeNull();
    expect(maskedNumber('')).toBeNull();
  });
});

describe('partCounts and filterParts', () => {
  const parts = [
    part({ code: 'a', status: 'due' }),
    part({ code: 'b', status: 'watch' }),
    part({ code: 'c', status: 'good' }),
    part({ code: 'd', status: 'not_checked', lifeLeftPct: null, lastCheckedAt: null }),
  ];
  it('counts every status and the total', () => {
    expect(partCounts(parts)).toEqual({ all: 4, due: 1, watch: 1, good: 1, not_checked: 1 });
  });
  it('filters by status; all keeps everything', () => {
    expect(filterParts(parts, 'all')).toHaveLength(4);
    expect(filterParts(parts, 'due').map((p) => p.code)).toEqual(['a']);
    expect(filterParts(parts, 'not_checked').map((p) => p.code)).toEqual(['d']);
  });
});

describe('attentionItems', () => {
  it('puts due before watch, then the sooner or lower first; ignores good and unchecked', () => {
    const items = attentionItems({
      papers: [
        paper({ kind: 'puc', status: 'watch', daysLeft: 9 }),
        paper({ kind: 'insurance_tp', status: 'due', daysLeft: -3 }),
        paper({ kind: 'rc', status: 'good' }),
        paper({ kind: 'licence', status: 'add', validUntil: null, daysLeft: null }),
      ],
      parts: [
        part({ code: 'tyre', status: 'watch', lifeLeftPct: 40 }),
        part({ code: 'brake', status: 'due', lifeLeftPct: 12 }),
        part({ code: 'oil', status: 'not_checked', lifeLeftPct: null }),
      ],
    });
    expect(items.map((i) => i.subject)).toEqual(['insurance_tp', 'brake', 'puc', 'tyre']);
    expect(items[0]?.level).toBe('due');
    expect(items[2]?.level).toBe('watch');
  });
  it('returns nothing when everything is fine', () => {
    expect(attentionItems({ papers: [paper({})], parts: [part({})] })).toEqual([]);
  });
});

describe('scoreWorkings', () => {
  const comp = (score: number | null, weight: number) => ({ score, weight, reason: null });
  const base = (over: Partial<HealthScoreDto>): HealthScoreDto => ({
    total: 80,
    parts: comp(80, 50),
    papers: comp(80, 25),
    servicing: comp(80, 25),
    cap: null,
    ...over,
  });
  it('shows each component with its points, summing to the total', () => {
    const w = scoreWorkings(
      base({ total: 85, parts: comp(80, 50), papers: comp(100, 25), servicing: comp(80, 25) }),
    );
    expect(w.lines.map((l) => [l.key, l.weight, l.points])).toEqual([
      ['parts', 50, 40],
      ['papers', 25, 25],
      ['servicing', 25, 20],
    ]);
    expect(w.sum).toBe(85);
  });
  it('renormalises openly when a component is left out', () => {
    const w = scoreWorkings(
      base({ parts: { score: null, weight: 50, reason: 'not_enough_checked' }, papers: comp(100, 25) }),
    );
    const parts = w.lines.find((l) => l.key === 'parts');
    expect(parts?.included).toBe(false);
    expect(w.lines.filter((l) => l.included).map((l) => l.weight)).toEqual([50, 50]);
    expect(w.sum).toBe(90);
  });
  it('reports a cap', () => {
    const w = scoreWorkings(base({ total: 60, cap: { limit: 60, partCode: 'brake_pads_front' } }));
    expect(w.cap?.limit).toBe(60);
  });
});

describe('costPerKmPaise', () => {
  it('divides the 12-month cost by the km; null without km', () => {
    expect(
      costPerKmPaise({ labourPaise: 100_000, partsPaise: 200_000, insurancePaise: 100_000, km12m: 4000 }),
    ).toBe(100);
    expect(costPerKmPaise({ labourPaise: 1, partsPaise: 1, insurancePaise: 1, km12m: null })).toBeNull();
    expect(costPerKmPaise({ labourPaise: 1, partsPaise: 1, insurancePaise: 1, km12m: 0 })).toBeNull();
  });
});

describe('strengthsAndShortcomings', () => {
  it('uses only parts with a dated check', () => {
    const r = strengthsAndShortcomings([
      part({ code: 'a', status: 'good', lastCheckedAt: '2026-11-01' }),
      part({ code: 'b', status: 'due', lastCheckedAt: '2026-11-01' }),
      part({ code: 'c', status: 'good', lastCheckedAt: null }),
      part({ code: 'd', status: 'watch', lastCheckedAt: '2026-10-01' }),
    ] satisfies GarageVehicleDto['parts']);
    expect(r.strengths.map((p) => p.code)).toEqual(['a']);
    expect(r.shortcomings.map((p) => p.code)).toEqual(['b', 'd']);
  });
});

describe('roadAhead', () => {
  it('lists the next service and part replacements by km, nearest first, never more than the limit', () => {
    const stops = roadAhead(
      {
        odometerKm: 18_450,
        nextService: { dueKm: 20_000, dueDate: null },
        parts: [
          part({ code: 'oil', replaceBy: { km: 19_000, date: null } }),
          part({ code: 'tyre', replaceBy: { km: 24_000, date: null } }),
          part({ code: 'belt', status: 'not_checked', lifeLeftPct: null, replaceBy: null }),
          part({ code: 'late', replaceBy: { km: 17_900, date: null } }),
        ],
      },
      3,
    );
    expect(stops.map((s) => [s.subject, s.away])).toEqual([
      ['late', 0],
      ['oil', 550],
      ['service', 1_550],
    ]);
  });
  it('is empty when nothing has a km', () => {
    expect(roadAhead({ odometerKm: 100, nextService: null, parts: [part({ replaceBy: null })] }, 5)).toEqual(
      [],
    );
  });
});

describe('timeline', () => {
  it('sorts newest first, keeping MechDost and owner entries together', () => {
    const log = (id: string, date: string, source: 'mechdost' | 'owner'): ServiceLogDto => ({
      id,
      date,
      km: null,
      workshopName: null,
      source,
      code: null,
      totalPaise: null,
      labourPaise: null,
      partsPaise: null,
      items: [],
      note: null,
      version: source === 'owner' ? 1 : null,
    });
    const t = timeline([log('a', '2026-01-01', 'owner'), log('b', '2026-06-01', 'mechdost')]);
    expect(t.map((e) => e.id)).toEqual(['b', 'a']);
  });
});

describe('parts done at a logged service (I1, 2026-11-29)', () => {
  it('marks the chosen parts checked by the owner on the service day, condition good', async () => {
    const { markPartsDone } = await import('../src/lib/garage/view');
    const parts = [
      part({ code: 'engine_oil', status: 'due', lifeLeftPct: 5, source: 'workshop', checkId: 'c1' }),
      part({ code: 'air_filter', status: 'not_checked', lifeLeftPct: null, lastCheckedAt: null }),
    ];
    const out = markPartsDone(parts, ['engine_oil'], '2026-11-20');
    expect(out[0]).toMatchObject({
      code: 'engine_oil',
      status: 'good',
      lifeLeftPct: 85,
      source: 'owner',
      lastCheckedAt: '2026-11-20',
      measurement: null,
      flagged: false,
    });
    expect(out[1]).toBe(parts[1]);
  });

  it('offers the usual service parts first as chips', async () => {
    const { partsDoneChoices } = await import('../src/lib/garage/view');
    const parts = ['tyre', 'spark_plug', 'engine_oil', 'brake_pads', 'oil_filter'].map((code) =>
      part({ code }),
    );
    expect(partsDoneChoices(parts).map((p) => p.code)).toEqual([
      'engine_oil',
      'oil_filter',
      'spark_plug',
      'brake_pads',
      'tyre',
    ]);
  });
});

describe('print sheet (I8, 2026-11-29)', () => {
  it('lists every paper an owner should keep, added or not, without the not-needed ones', async () => {
    const { printModel } = await import('../src/lib/garage/view');
    const m = printModel({
      registration: 'CG 04 HX 30 02',
      parts: [
        part({ code: 'engine_oil', lifeLeftPct: 80 }),
        part({ code: 'air_filter', status: 'not_checked', lifeLeftPct: null, lastCheckedAt: null }),
        part({ code: 'spark_plug', status: 'not_checked', lifeLeftPct: null, lastCheckedAt: null }),
      ],
      papers: [
        paper({ kind: 'puc', validUntil: '2027-02-01' }),
        paper({ kind: 'insurance_tp', status: 'add', validUntil: null }),
        paper({ kind: 'permit', status: 'not_needed', validUntil: null }),
      ],
      services: [],
    });
    expect(m.plate).toBe('•••• 3002');
    expect(m.papers.map((p) => [p.kind, p.added])).toEqual([
      ['insurance_tp', false],
      ['puc', true],
      ['rc', false],
      ['road_tax', false],
    ]);
    expect(m.checkedParts.map((p) => p.code)).toEqual(['engine_oil']);
    expect(m.notCheckedCount).toBe(2);
    expect(m.history).toEqual([]);
  });

  it('keeps a paper the owner added outside the core four (licence) in order', async () => {
    const { printModel } = await import('../src/lib/garage/view');
    const m = printModel({
      registration: '',
      parts: [],
      papers: [paper({ kind: 'licence', validUntil: '2030-01-01' })],
      services: [],
    });
    expect(m.plate).toBeNull();
    expect(m.papers.map((p) => p.kind)).toEqual(['insurance_tp', 'puc', 'rc', 'road_tax', 'licence']);
  });
});
