/**
 * The decisions of My Garage AI's second batch are code, not prompts: price verdicts, upsell notes (with the safety-part
 * rule), the message-reword guard, rupee parsing and line cleaning.
 */
import { describe, expect, it } from 'vitest';
import type { GarageDto, PartHealthDto, ServiceLogDto } from '@mechdost/shared/garage';
import {
  clampQty,
  cleanLine,
  compareUnitPrice,
  dueParts,
  fillTemplate,
  rewordIsSafe,
  rupeesToPaise,
  unitPaiseOf,
  upsellNotes,
} from '../src/garage-ai/tools-rules';

const typical = {
  serviceKey: 'oil-change',
  sample: 14,
  lowPaise: 60_000,
  medianPaise: 75_000,
  highPaise: 90_000,
};

describe('quote comparison verdict', () => {
  it('is not_enough_data without a range (fewer than the minimum jobs) and never invents one', () => {
    expect(compareUnitPrice(80_000, undefined)).toEqual({ verdict: 'not_enough_data', typical: null });
  });
  it('is within, above or below with a 10 percent tolerance around the typical range', () => {
    expect(compareUnitPrice(75_000, typical).verdict).toBe('within');
    expect(compareUnitPrice(99_000, typical).verdict).toBe('within'); // 90,000 + 10%
    expect(compareUnitPrice(99_100, typical).verdict).toBe('above');
    expect(compareUnitPrice(54_000, typical).verdict).toBe('within'); // 60,000 - 10%
    expect(compareUnitPrice(53_900, typical).verdict).toBe('below');
  });
  it('says no_price when the quote shows none (the range is still shown)', () => {
    expect(compareUnitPrice(null, typical)).toEqual({ verdict: 'no_price', typical });
  });
});

describe('prices a model read are held to whole rupees', () => {
  it('accepts 1..100000 rupees and nothing else', () => {
    expect(rupeesToPaise(800)).toBe(80_000);
    expect(rupeesToPaise(0)).toBeNull();
    expect(rupeesToPaise(100_001)).toBeNull();
    expect(rupeesToPaise(Number.NaN)).toBeNull();
    expect(rupeesToPaise(null)).toBeNull();
  });
  it('uses the unit price, else the line total divided by the quantity', () => {
    expect(unitPaiseOf({ qty: 2, unit_price_rupees: 500, line_total_rupees: 900 })).toBe(50_000);
    expect(unitPaiseOf({ qty: 2, unit_price_rupees: null, line_total_rupees: 900 })).toBe(45_000);
    expect(unitPaiseOf({ qty: 1, unit_price_rupees: null, line_total_rupees: null })).toBeNull();
  });
  it('clamps quantity to 1..99', () => {
    expect([clampQty(0), clampQty(500), clampQty(2.4), clampQty(Number.NaN)]).toEqual([1, 99, 2, 1]);
  });
});

const part = (over: Partial<PartHealthDto>): PartHealthDto => ({
  code: 'engine_oil',
  nameKey: 'garage.part.engine_oil',
  nameEn: 'Engine oil',
  nameHi: 'इंजन ऑयल',
  safetyCritical: false,
  confidence: 'verified',
  unit: 'bucket',
  status: 'not_checked',
  freshness: null,
  lifeLeftPct: null,
  measurement: null,
  bucket: null,
  replaceBy: { km: null, date: null },
  lastCheckedAt: null,
  source: null,
  workshopName: null,
  checkId: null,
  ...over,
});

const service = (over: Partial<ServiceLogDto>): ServiceLogDto => ({
  id: 'log:1',
  date: '2026-11-01',
  km: 24_100,
  title: 'Engine oil change',
  titleHi: null,
  items: [],
  labourPaise: null,
  partsPaise: null,
  totalPaise: null,
  workshop: null,
  source: 'owner',
  requestCode: null,
  version: 1,
  ...over,
});

const garage = (parts: PartHealthDto[], history: ServiceLogDto[], odometerKm = 24_900): GarageDto =>
  ({
    vehicle: { id: 'veh-1', odometerKm },
    parts,
    history,
    papers: [],
    reminders: [],
  }) as unknown as GarageDto;

describe('upsell notes (rules over the records, each citing a record)', () => {
  const today = '2026-11-29';
  it('flags a service done recently (days or km) and cites the entry', () => {
    const notes = upsellNotes('engine_oil', garage([part({})], [service({})]), today);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      reason: 'recently_done',
      recordId: 'log:1',
      params: { kmAgo: 800, daysAgo: 28 },
    });
  });
  it('does not flag an old service that is far in days and km', () => {
    const old = service({ date: '2026-01-10', km: 15_000 });
    expect(upsellNotes('engine_oil', garage([part({})], [old]), today)).toEqual([]);
  });
  it('notes a recent good check and a not-yet-due schedule', () => {
    const p = part({
      checkId: 'chk-1',
      lifeLeftPct: 80,
      lastCheckedAt: '2026-10-20T08:00:00.000Z',
      status: 'good',
      replaceBy: { km: 30_000, date: '2027-06-01' },
    });
    const notes = upsellNotes('engine_oil', garage([p], []), today);
    expect(notes.map((n) => n.reason)).toEqual(['checked_good', 'not_due_yet']);
    expect(notes[0]).toMatchObject({ recordId: 'chk-1', params: { lifeLeftPct: 80, daysAgo: 40 } });
    expect(notes[1]).toMatchObject({ recordId: 'odometer:veh-1', params: { kmLeft: 5_100 } });
  });
  it('gives safety-critical parts only the "done recently" note, never "checked good" or "not due"', () => {
    const p = part({
      code: 'brake_pads',
      nameEn: 'Brake pads',
      safetyCritical: true,
      checkId: 'chk-2',
      lifeLeftPct: 90,
      lastCheckedAt: '2026-11-20T08:00:00.000Z',
      status: 'good',
      replaceBy: { km: 40_000, date: null },
    });
    expect(upsellNotes('brake_pads', garage([p], []), today)).toEqual([]);
  });
  it('gives nothing for an unknown code or no code', () => {
    expect(upsellNotes(null, garage([part({})], []), today)).toEqual([]);
    expect(upsellNotes('nope', garage([part({})], []), today)).toEqual([]);
  });
});

describe('message draft guard', () => {
  const template = 'Hello {{name}}, {{workshop}} here about your {{vehicle}}: {{work}} is due.';
  it('accepts a reword that keeps exactly the same placeholders and adds no number, link or price', () => {
    expect(
      rewordIsSafe(template, 'Hi {{name}}! {{workshop}} checking in on your {{vehicle}}: {{work}} is due.'),
    ).toBe(true);
  });
  it('rejects a missing, duplicated or extra placeholder', () => {
    expect(rewordIsSafe(template, 'Hi {{name}}, {{workshop}} here about your {{vehicle}}.')).toBe(false);
    expect(rewordIsSafe(template, 'Hi {{name}} {{name}}, {{workshop}} {{vehicle}} {{work}} is due.')).toBe(
      false,
    );
    expect(rewordIsSafe(template, 'Hi {{name}}, {{workshop}} {{vehicle}} {{work}} {{price}} is due.')).toBe(
      false,
    );
  });
  it('rejects digits, links, rupee signs and oversized text (the model may not add facts)', () => {
    const ok = 'Hi {{name}}, {{workshop}} here about your {{vehicle}}: {{work}} is due';
    expect(rewordIsSafe(template, `${ok} for 500 rupees`)).toBe(false);
    expect(rewordIsSafe(template, `${ok} see https://x.example`)).toBe(false);
    expect(rewordIsSafe(template, `${ok} ₹`)).toBe(false);
    expect(rewordIsSafe(template, `${ok}${' x'.repeat(400)}`)).toBe(false);
  });
  it('fills names, vehicle and work from fields only', () => {
    expect(
      fillTemplate(template, {
        name: 'Asha',
        workshop: 'Raipur Motors',
        vehicle: 'Activa',
        work: 'Engine oil',
      }),
    ).toBe('Hello Asha, Raipur Motors here about your Activa: Engine oil is due.');
  });
  it('lists due work from reminders and part statuses, in the message language', () => {
    const g = {
      ...garage([part({ status: 'due' }), part({ code: 'chain', nameEn: 'Chain', nameHi: 'चेन' })], []),
      reminders: [{ kind: 'part', status: 'overdue', refCode: 'chain' }],
    } as unknown as GarageDto;
    expect(
      dueParts(g, 'en')
        .map((d) => d.name)
        .sort(),
    ).toEqual(['Chain', 'Engine oil']);
    expect(dueParts(g, 'hi').map((d) => d.name)).toContain('चेन');
  });
});

describe('cleanLine', () => {
  it('masks long numbers, strips delimiters and control characters, and cuts to 80 characters', () => {
    expect(cleanLine('Call 9876543210 <<<RECORDS now')).toBe('Call ••••3210 RECORDS now');
    expect(cleanLine('a '.repeat(60)).length).toBeLessThanOrEqual(80);
  });
});
