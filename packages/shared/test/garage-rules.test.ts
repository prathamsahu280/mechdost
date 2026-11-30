import { describe, expect, it } from 'vitest';
import {
  daysBetween,
  garageSegment,
  guessBodyStyle,
  isSuspectOdometerJump,
  servicingCompliance,
  garageReminders,
  healthScore,
  kmPerMonth,
  leadBucket,
  lifeFromMeasurement,
  nextServiceDue,
  paperStatus,
  partFreshness,
  partLifeLeft,
  partStatus,
  partWeight,
  replaceBy,
  overrideKey,
  applyPartOverride,
  pickPartOverrides,
  type PartOverride,
  type PartSpec,
} from '../src/garage';

const spec = (over: Partial<PartSpec> = {}): PartSpec => ({
  code: 'engine_oil',
  kmInterval: 4000,
  monthInterval: 6,
  severeFactor: 0.6,
  unit: 'bucket',
  newValue: null,
  limitValue: null,
  warnValue: null,
  safetyCritical: false,
  ...over,
});

describe('servicingCompliance', () => {
  const interval = { km: 4000, months: 6 };
  it('counts a service done within the interval plus grace as on time', () => {
    const r = servicingCompliance(
      [
        { on: '2025-11-01', km: 10000 },
        { on: '2026-04-20', km: 13500 },
      ],
      interval,
      '2026-11-29',
    );
    // Due 2026-05-01 (fell due inside the window), next done 2026-04-20: on time. The 2026-04-20 one falls due 2026-10-20, no next, grace ended 2026-11-19: late.
    expect(r).toEqual({ due: 2, onTime: 1 });
  });
  it('a late next service is due but not on time', () => {
    const r = servicingCompliance(
      [
        { on: '2025-10-01', km: null },
        { on: '2026-06-01', km: null },
      ],
      interval,
      '2026-11-29',
    );
    expect(r.onTime).toBe(0);
    expect(r.due).toBeGreaterThanOrEqual(1);
  });
  it('ignores a service still inside its grace period and anything that fell due before the window', () => {
    expect(servicingCompliance([{ on: '2026-05-25', km: null }], interval, '2026-12-10')).toEqual({
      due: 0,
      onTime: 0,
    });
    expect(servicingCompliance([{ on: '2024-01-01', km: null }], interval, '2026-11-29').due).toBe(1);
    expect(servicingCompliance([], interval, '2026-11-29')).toEqual({ due: 0, onTime: 0 });
  });
});

describe('isSuspectOdometerJump', () => {
  it('allows the larger of 5,000 km and 3x the 30-day pace', () => {
    expect(isSuspectOdometerJump({ lastKm: 14000, km: 18900, paceKmPer30Days: 0 })).toBe(false);
    expect(isSuspectOdometerJump({ lastKm: 14000, km: 19001, paceKmPer30Days: 0 })).toBe(true);
    // pace 3000 km / 30 days: 3x = 9,000 km allowed
    expect(isSuspectOdometerJump({ lastKm: 14000, km: 22900, paceKmPer30Days: 3000 })).toBe(false);
    expect(isSuspectOdometerJump({ lastKm: 14000, km: 23001, paceKmPer30Days: 3000 })).toBe(true);
    expect(isSuspectOdometerJump({ lastKm: 14000, km: 999999, paceKmPer30Days: 0 })).toBe(true);
  });
  it('is never suspect without a previous reading', () => {
    expect(isSuspectOdometerJump({ lastKm: null, km: 999999, paceKmPer30Days: 0 })).toBe(false);
  });
});

describe('garageSegment', () => {
  it('maps type, fuel and body style to a catalogue segment', () => {
    expect(garageSegment('2W', 'petrol', null)).toBe('2w_motorcycle');
    expect(garageSegment('2W', 'petrol', 'scooter')).toBe('2w_scooter');
    expect(garageSegment('2W', 'electric', 'scooter')).toBe('ev_2w');
    expect(garageSegment('4W', 'diesel', null)).toBe('car');
    expect(garageSegment('4W', 'electric', null)).toBe('ev_4w');
    expect(garageSegment('3W', 'cng_lpg', null)).toBe('3w');
  });

  it('a two-wheeler saved before body style existed: a known scooter model gets the scooter list (simulation B7)', () => {
    expect(garageSegment('2W', 'petrol', null, 'Activa 6G')).toBe('2w_scooter');
    expect(garageSegment('2W', 'petrol', null, 'Pleasure+')).toBe('2w_scooter');
    expect(garageSegment('2W', 'petrol', null, 'Splendor Plus')).toBe('2w_motorcycle');
    // What the owner chose always wins over the name.
    expect(garageSegment('2W', 'petrol', 'motorcycle', 'Activa 6G')).toBe('2w_motorcycle');
    expect(guessBodyStyle('Jupiter')).toBe('scooter');
    expect(guessBodyStyle('Classic 350')).toBe('motorcycle');
  });
});

describe('daysBetween', () => {
  it('counts calendar days between ISO dates', () => {
    expect(daysBetween('2026-11-29', '2026-12-09')).toBe(10);
    expect(daysBetween('2026-12-09', '2026-11-29')).toBe(-10);
  });
});

describe('lifeFromMeasurement', () => {
  it('maps tread depth between limit and new', () => {
    const tyre = spec({ code: 'tyre', unit: 'mm', newValue: 5, limitValue: 1.6 });
    expect(lifeFromMeasurement(tyre, 5)).toBe(100);
    expect(lifeFromMeasurement(tyre, 1.6)).toBe(0);
    expect(lifeFromMeasurement(tyre, 3.3)).toBe(50);
    expect(lifeFromMeasurement(tyre, 9)).toBe(100);
    expect(lifeFromMeasurement(tyre, 1)).toBe(0);
  });
  it('maps water percent in brake fluid (replace at 3%)', () => {
    const fluid = spec({ code: 'brake_fluid', unit: 'percent_water', newValue: 0, limitValue: 3 });
    expect(lifeFromMeasurement(fluid, 0)).toBe(100);
    expect(lifeFromMeasurement(fluid, 1.5)).toBe(50);
    expect(lifeFromMeasurement(fluid, 3)).toBe(0);
  });
  it('uses state of health directly for the EV pack', () => {
    const pack = spec({ code: 'ev_battery_pack', unit: 'percent_soh', newValue: 100, limitValue: 70 });
    expect(lifeFromMeasurement(pack, 86)).toBe(86);
  });
  it('maps chain slack where bigger is worse', () => {
    const chain = spec({ code: 'drive_chain', unit: 'mm_slack', newValue: 25, limitValue: 35 });
    expect(lifeFromMeasurement(chain, 30)).toBe(50);
  });
  it('returns null for bucket parts (a condition bucket is used instead)', () => {
    expect(lifeFromMeasurement(spec(), 3)).toBeNull();
  });
});

describe('partLifeLeft', () => {
  it('decays by km or months, whichever first', () => {
    const oil = spec({ severeFactor: 1 });
    // 2000 of 4000 km used (50%), 1 of 6 months (17%): km wins.
    expect(
      partLifeLeft(
        oil,
        { lifeLeftPct: 100, odometerKm: 10000, checkedOn: '2026-10-29' },
        { odometerKm: 12000, today: '2026-11-29' },
      ),
    ).toBe(50);
  });
  it('uses time when the odometer is unknown', () => {
    const oil = spec({ severeFactor: 1, kmInterval: null, monthInterval: 12 });
    const life = partLifeLeft(
      oil,
      { lifeLeftPct: 100, odometerKm: null, checkedOn: '2026-05-29' },
      { odometerKm: null, today: '2026-11-29' },
    );
    expect(life).toBeGreaterThan(48);
    expect(life).toBeLessThan(52);
  });
  it('severe use shortens the interval', () => {
    const oil = spec({ severeFactor: 0.5 });
    expect(
      partLifeLeft(
        oil,
        { lifeLeftPct: 100, odometerKm: 0, checkedOn: '2026-11-29' },
        { odometerKm: 1000, today: '2026-11-29' },
        true,
      ),
    ).toBe(50);
  });
  it('never goes below 0 or above the measured life', () => {
    const oil = spec({ severeFactor: 1 });
    expect(
      partLifeLeft(
        oil,
        { lifeLeftPct: 40, odometerKm: 0, checkedOn: '2026-11-29' },
        { odometerKm: 99999, today: '2026-11-29' },
      ),
    ).toBe(0);
    expect(
      partLifeLeft(
        oil,
        { lifeLeftPct: 40, odometerKm: 5000, checkedOn: '2026-11-29' },
        { odometerKm: 4000, today: '2026-11-29' },
      ),
    ).toBe(40);
  });
});

describe('replaceBy', () => {
  it('gives the km and date where life reaches zero', () => {
    const oil = spec({ severeFactor: 1 });
    const r = replaceBy(oil, { lifeLeftPct: 50, odometerKm: 10000, checkedOn: '2026-11-29' });
    expect(r.km).toBe(12000);
    expect(r.date).toBe('2027-02-28');
  });
});

describe('partStatus and freshness', () => {
  const brakes = spec({ code: 'brake_pads', safetyCritical: true });
  it('buckets by life left', () => {
    expect(partStatus(spec(), 80, '2026-11-20', '2026-11-29')).toBe('good');
    expect(partStatus(spec(), 59, '2026-11-20', '2026-11-29')).toBe('watch');
    expect(partStatus(spec(), 29, '2026-11-20', '2026-11-29')).toBe('due');
  });
  it('never shows a number for an unchecked part', () => {
    expect(partStatus(spec(), null, null, '2026-11-29')).toBe('not_checked');
  });
  it('a safety part with an old check is not Good', () => {
    expect(partStatus(brakes, 90, '2026-01-01', '2026-11-29')).toBe('watch');
    expect(partStatus(brakes, 90, '2026-11-01', '2026-11-29')).toBe('good');
  });
  it('freshness labels', () => {
    expect(partFreshness('2026-11-20', '2026-11-29')).toBe('checked');
    expect(partFreshness('2026-08-01', '2026-11-29')).toBe('estimated');
    expect(partFreshness('2025-08-01', '2026-11-29')).toBe('needs_check');
  });
  it('weights by criticality', () => {
    expect(partWeight(brakes)).toBe(3);
    expect(partWeight(spec({ code: 'battery_12v' }))).toBe(1.5);
    expect(partWeight(spec())).toBe(1);
  });
});

describe('paperStatus', () => {
  const today = '2026-11-29';
  it('Due when expired, Watch inside the lead window, Good otherwise', () => {
    expect(paperStatus('insurance_tp', '2026-11-28', today)).toMatchObject({ status: 'due', daysLeft: -1 });
    expect(paperStatus('insurance_tp', '2026-11-29', today)).toMatchObject({ status: 'watch', daysLeft: 0 });
    expect(paperStatus('insurance_tp', '2026-12-29', today)).toMatchObject({ status: 'watch', daysLeft: 30 });
    expect(paperStatus('insurance_tp', '2026-12-30', today)).toMatchObject({ status: 'good', daysLeft: 31 });
    expect(paperStatus('puc', '2026-12-14', today).status).toBe('watch');
    expect(paperStatus('puc', '2026-12-15', today).status).toBe('good');
  });
  it('Add when no date and Not needed when marked', () => {
    expect(paperStatus('rc', null, today)).toMatchObject({ status: 'add', daysLeft: null });
    expect(paperStatus('permit', null, today, { notNeeded: true }).status).toBe('not_needed');
  });
  it('a lead override wins', () => {
    expect(paperStatus('rc', '2026-12-29', today, { leadDays: [45, 10] }).status).toBe('watch');
  });
});

describe('leadBucket', () => {
  it('returns the smallest lead that covers the days left; 0 once expired', () => {
    expect(leadBucket([30, 7, 1], 25)).toBe(30);
    expect(leadBucket([30, 7, 1], 7)).toBe(7);
    expect(leadBucket([30, 7, 1], 0)).toBe(1);
    expect(leadBucket([30, 7, 1], -3)).toBe(0);
    expect(leadBucket([30, 7, 1], 40)).toBeNull();
  });
});

const checked = (weight: number, lifeLeft: number, safetyCritical = false) => ({
  weight,
  lifeLeft,
  safetyCritical,
});

describe('healthScore (research worked examples)', () => {
  it('Example A: 69 from parts 56.4, papers 86.7, servicing 75', () => {
    const score = healthScore({
      parts: [
        checked(3, 70, true),
        checked(3, 40, true),
        checked(3, 55, true),
        checked(1.5, 60),
        checked(1.5, 80),
        checked(1, 35),
        checked(1, 50),
      ],
      papers: ['good', 'watch', 'good'],
      servicing: { due: 4, onTime: 3 },
    });
    expect(score.parts.value).toBeCloseTo(56.4, 1);
    expect(score.papers.value).toBeCloseTo(86.7, 1);
    expect(score.servicing.value).toBe(75);
    expect(score.total).toBe(69);
    expect(score.capped).toBe(false);
  });

  it('Example B: a safety part at 8% caps the total at 60', () => {
    const score = healthScore({
      parts: [checked(3, 8, true), checked(3, 100, true), checked(3, 100), checked(3, 100)],
      papers: ['good', 'good'],
      servicing: { due: 2, onTime: 2 },
    });
    expect(score.total).toBe(60);
    expect(score.capped).toBe(true);
    expect(score.capReason).toBe('safety_part');
  });

  it('Example C: papers only gives no number', () => {
    const score = healthScore({
      parts: [{ weight: 3, lifeLeft: null, safetyCritical: true }],
      papers: ['good', 'good'],
      servicing: { due: 0, onTime: 0 },
    });
    expect(score.total).toBeNull();
    expect(score.parts.reason).toBe('not_checked');
    expect(score.servicing.reason).toBe('no_history');
    expect(score.reason).toBe('add_more');
  });

  it('Example D: checked weight under half leaves Parts out and renormalises', () => {
    const score = healthScore({
      parts: [
        checked(3, 90, true),
        checked(3, 90, true),
        checked(3, 90, true),
        ...Array.from({ length: 11 }, () => ({ weight: 1, lifeLeft: null, safetyCritical: false })),
      ],
      papers: ['good'],
      servicing: { due: 2, onTime: 2 },
    });
    expect(score.parts.value).toBeNull();
    expect(score.parts.reason).toBe('not_enough_checked');
    // papers 100 (25) + servicing 100 (25) renormalised to 100.
    expect(score.total).toBe(100);
    expect(score.basis).toMatchObject({ partsChecked: 3, partsTotal: 14 });
  });

  it('an expired paper scores 0, a paper not yet added scores 0 once any is added, not needed is left out', () => {
    const score = healthScore({
      parts: [checked(1, 100)],
      papers: ['due', 'add', 'not_needed'],
      servicing: { due: 0, onTime: 0 },
    });
    expect(score.papers.value).toBe(0);
    expect(score.basis.papersRecorded).toBe(1);
    expect(score.basis.papersTotal).toBe(2);
  });

  it('Papers is the mean of all four core papers (design spec): insurance + PUC good, RC and road tax missing = 50 (simulation B10)', () => {
    const score = healthScore({
      parts: [checked(1, 100)],
      papers: ['good', 'good', 'add', 'add'],
      servicing: { due: 0, onTime: 0 },
    });
    expect(score.papers.value).toBe(50);
    expect(score.basis).toMatchObject({ papersRecorded: 2, papersTotal: 4 });
  });

  it('no paper added at all: Papers is left out, not 0', () => {
    const score = healthScore({
      parts: [checked(1, 100)],
      papers: ['add', 'add', 'add', 'add'],
      servicing: { due: 0, onTime: 0 },
    });
    expect(score.papers.value).toBeNull();
    expect(score.papers.reason).toBe('no_papers');
  });
});

describe('kmPerMonth', () => {
  it('needs two readings at least two weeks apart', () => {
    expect(kmPerMonth([{ km: 1000, readOn: '2026-11-01' }])).toBeNull();
    expect(
      kmPerMonth([
        { km: 1000, readOn: '2026-11-20' },
        { km: 1100, readOn: '2026-11-25' },
      ]),
    ).toBeNull();
  });
  it('averages between the first and last reading', () => {
    const v = kmPerMonth([
      { km: 10000, readOn: '2026-05-01' },
      { km: 11500, readOn: '2026-07-01' },
      { km: 13000, readOn: '2026-11-01' },
    ]);
    expect(v).toBeGreaterThan(490);
    expect(v).toBeLessThan(510);
  });
});

describe('nextServiceDue', () => {
  const base = { serviceKm: 4000, serviceMonths: 6, today: '2026-11-29' };
  it('is null without a last service', () => {
    expect(
      nextServiceDue({
        ...base,
        lastServiceKm: null,
        lastServiceOn: null,
        odometerKm: 5000,
        kmPerMonth: null,
      }),
    ).toBeNull();
  });
  it('due by km', () => {
    const r = nextServiceDue({
      ...base,
      lastServiceKm: 10000,
      lastServiceOn: '2026-10-01',
      odometerKm: 13700,
      kmPerMonth: null,
    });
    expect(r).toMatchObject({ dueKm: 14000, status: 'due' });
  });
  it('overdue by date', () => {
    const r = nextServiceDue({
      ...base,
      lastServiceKm: 10000,
      lastServiceOn: '2026-04-01',
      odometerKm: 10500,
      kmPerMonth: null,
    });
    expect(r?.status).toBe('overdue');
    expect(r?.dueDate).toBe('2026-10-01');
  });
  it('estimates the date from the trend when it is sooner', () => {
    const r = nextServiceDue({
      ...base,
      lastServiceKm: 10000,
      lastServiceOn: '2026-11-01',
      odometerKm: 12000,
      kmPerMonth: 2000,
    });
    expect(r?.dueDate).toBe('2026-12-29');
    expect(r?.status).toBe('upcoming');
  });
});

describe('garageReminders', () => {
  it('lists papers, parts and service with why', () => {
    const list = garageReminders({
      today: '2026-11-29',
      papers: [
        { kind: 'insurance_tp', validUntil: '2026-12-10', notNeeded: false },
        { kind: 'puc', validUntil: '2026-11-01', notNeeded: false },
        { kind: 'rc', validUntil: '2030-01-01', notNeeded: false },
      ],
      parts: [
        {
          spec: spec({ code: 'engine_oil', severeFactor: 1 }),
          check: { lifeLeftPct: 100, odometerKm: 10000, checkedOn: '2026-08-01' },
          severe: false,
        },
      ],
      odometerKm: 13800,
      service: {
        lastServiceKm: 10000,
        lastServiceOn: '2026-08-01',
        serviceKm: 4000,
        serviceMonths: 6,
        kmPerMonth: null,
      },
    });
    const keys = list.map((r) => r.key);
    expect(keys).toContain('paper:insurance_tp');
    expect(keys).toContain('paper:puc');
    expect(keys).not.toContain('paper:rc');
    expect(keys).toContain('part:engine_oil');
    expect(keys).toContain('service:next');
    const puc = list.find((r) => r.key === 'paper:puc');
    expect(puc).toMatchObject({ status: 'overdue', lead: 0 });
    const ins = list.find((r) => r.key === 'paper:insurance_tp');
    expect(ins).toMatchObject({ status: 'due', lead: 30, dueDate: '2026-12-10' });
    expect(ins?.why).toMatchObject({ daysLeft: 11 });
  });
});

describe('monthly km reminder (founder 2026-11-30)', () => {
  const none = { papers: [], parts: [], odometerKm: 12450, service: null } as const;
  it('is due once the last reading is 30 days old, keyed by the IST month', () => {
    const list = garageReminders({ ...none, today: '2026-11-30', lastReadingOn: '2026-10-31' });
    const km = list.find((r) => r.kind === 'km');
    expect(km).toMatchObject({
      key: 'km:update',
      refCode: '2026-11',
      status: 'due',
      lead: null,
      dueDate: null,
    });
    expect(km?.why).toMatchObject({ lastKm: 12450, lastReadOn: '2026-10-31', daysSince: 30 });
  });
  it('is not due inside 30 days, or with no reading at all', () => {
    expect(
      garageReminders({ ...none, today: '2026-11-30', lastReadingOn: '2026-11-01' }).some(
        (r) => r.kind === 'km',
      ),
    ).toBe(false);
    expect(
      garageReminders({ ...none, today: '2026-11-30', lastReadingOn: null }).some((r) => r.kind === 'km'),
    ).toBe(false);
    expect(garageReminders({ ...none, today: '2026-11-30' }).some((r) => r.kind === 'km')).toBe(false);
  });
  it('changes its refCode each month, so a tick-off lasts one month and the next month sends again', () => {
    const dec = garageReminders({ ...none, today: '2026-12-15', lastReadingOn: '2026-10-31' });
    expect(dec.find((r) => r.kind === 'km')?.refCode).toBe('2026-12');
  });
});

describe('per-model interval overrides', () => {
  const o = (over: Partial<PartOverride> = {}): PartOverride => ({
    code: 'engine_oil',
    makeKey: 'royalenfield',
    modelKey: 'classic350',
    yearFrom: null,
    yearTo: null,
    kmInterval: 10_000,
    monthInterval: 12,
    confidence: 'verified',
    ...over,
  });
  const re = { make: 'Royal Enfield', model: 'Classic 350' };
  it('makes one key out of any spelling of a make or model', () => {
    expect(overrideKey(' Royal  Enfield ')).toBe('royalenfield');
    expect(overrideKey('Classic-350')).toBe('classic350');
    expect(overrideKey('')).toBe('');
  });
  it('matches on make and model, ignoring case and spacing', () => {
    const got = pickPartOverrides([o()], { make: 'ROYAL ENFIELD', model: 'classic 350', year: 2022 });
    expect(got.get('engine_oil')?.kmInterval).toBe(10_000);
    expect(pickPartOverrides([o()], { make: 'Royal Enfield', model: 'Bullet 350', year: 2022 }).size).toBe(0);
  });
  it('honours the year range, and a vehicle without a year only matches open ranges', () => {
    const ranged = o({ yearFrom: 2020, yearTo: 2023 });
    expect(pickPartOverrides([ranged], { ...re, year: 2021 }).size).toBe(1);
    expect(pickPartOverrides([ranged], { ...re, year: 2019 }).size).toBe(0);
    expect(pickPartOverrides([ranged], { ...re, year: null }).size).toBe(0);
    expect(pickPartOverrides([o()], { ...re, year: null }).size).toBe(1);
  });
  it('prefers the narrower year range over an open one', () => {
    const list = [o({ kmInterval: 8000 }), o({ yearFrom: 2020, yearTo: 2023, kmInterval: 9000 })];
    expect(pickPartOverrides(list, { ...re, year: 2021 }).get('engine_oil')?.kmInterval).toBe(9000);
    expect(pickPartOverrides(list, { ...re, year: 2024 }).get('engine_oil')?.kmInterval).toBe(8000);
  });
  it('changes only the intervals it states', () => {
    const base = spec({ kmInterval: 4000, monthInterval: 6 });
    expect(applyPartOverride(base, o({ monthInterval: null }))).toMatchObject({
      kmInterval: 10_000,
      monthInterval: 6,
    });
    expect(applyPartOverride(base, o({ kmInterval: null, monthInterval: 12 }))).toMatchObject({
      kmInterval: 4000,
      monthInterval: 12,
    });
  });
  it('is what the replace-by estimate uses', () => {
    const point = { lifeLeftPct: 100, odometerKm: 1000, checkedOn: '2026-01-01' };
    expect(replaceBy(spec(), point, false).km).toBe(5000);
    expect(replaceBy(applyPartOverride(spec(), o()), point, false).km).toBe(11_000);
  });
});
