/**
 * Workshop inspection (My Garage v3, builder D): the part lists per vehicle type, the body the form sends, the
 * summary line and the error mapping. A part that was not touched is never sent, and never defaults to Good.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { InspectionInput } from '@mechdost/shared/garage';
import { describe, expect, it } from 'vitest';
import {
  INSPECTION_NOTE_MAX,
  buildInspectionBody,
  inspectionAllowedFor,
  inspectionErrorKey,
  inspectionSummary,
  partsFor,
  toApiBody,
  type PartDraft,
} from '../src/lib/garage/inspection';

const blank: PartDraft = { value: '', bucket: null, note: '' };

describe('partsFor', () => {
  it('lists parts per vehicle type with en and hi names, unique codes', () => {
    for (const type of ['2W', '3W', '4W'] as const) {
      const parts = partsFor(type);
      expect(parts.length).toBeGreaterThan(8);
      expect(new Set(parts.map((p) => p.code)).size).toBe(parts.length);
      for (const p of parts) {
        expect(p.en.length).toBeGreaterThan(0);
        expect(/[ऀ-ॿ]/.test(p.hi), p.code).toBe(true);
      }
    }
  });
  it('gives measuring parts a unit and the others buckets only', () => {
    const car = partsFor('4W');
    expect(car.find((p) => p.code === 'tyre')?.unit).toBe('mm');
    expect(car.find((p) => p.code === 'battery_12v')?.unit).toBe('volt');
    expect(car.find((p) => p.code === 'brake_fluid')?.unit).toBe('percent');
    expect(car.find((p) => p.code === 'engine_oil')?.unit).toBeUndefined();
  });
  it('only a two-wheeler has a drive chain, only a car has a cabin filter', () => {
    expect(partsFor('2W').some((p) => p.code === 'drive_chain')).toBe(true);
    expect(partsFor('4W').some((p) => p.code === 'drive_chain')).toBe(false);
    expect(partsFor('4W').some((p) => p.code === 'cabin_filter')).toBe(true);
  });
});

describe('buildInspectionBody', () => {
  const parts = partsFor('4W');
  it('sends only the parts the mechanic touched', () => {
    const r = buildInspectionBody('42,100', parts, {
      tyre: { value: '5.1', bucket: null, note: '' },
      engine_oil: { value: '', bucket: 'fair', note: ' dark ' },
      lights: blank,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.body.odometerKm).toBe(42100);
    expect(r.body.checks).toEqual([
      { partCode: 'engine_oil', bucket: 'fair', note: 'dark' },
      { partCode: 'tyre', measurement: { value: 5.1, unit: 'mm' } },
    ]);
  });
  it('never defaults an untouched part to good', () => {
    const r = buildInspectionBody('1000', parts, { tyre: { value: '3', bucket: null, note: '' } });
    if (!r.ok) throw new Error('expected ok');
    expect(r.body.checks.every((c) => c.bucket !== 'good')).toBe(true);
  });
  it('accepts a decimal comma', () => {
    const r = buildInspectionBody('1000', parts, { battery_12v: { value: '12,4', bucket: null, note: '' } });
    if (!r.ok) throw new Error('expected ok');
    expect(r.body.checks[0]?.measurement).toEqual({ value: 12.4, unit: 'volt' });
  });
  it('refuses nothing checked, a bad odometer, an out of range or non numeric value, a long note', () => {
    expect(buildInspectionBody('1000', parts, {})).toEqual({ ok: false, errors: { checks: true } });
    const odo = buildInspectionBody('abc', parts, { tyre: { value: '3', bucket: null, note: '' } });
    expect(!odo.ok && odo.errors.odometer).toBe(true);
    const bad = buildInspectionBody('1000', parts, {
      tyre: { value: '99', bucket: null, note: '' },
      brake_pads: { value: 'x', bucket: null, note: '' },
      engine_oil: { value: '', bucket: 'good', note: 'a'.repeat(INSPECTION_NOTE_MAX + 1) },
    });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.errors.parts).toEqual({ tyre: 'value', brake_pads: 'value', engine_oil: 'note' });
  });
});

describe('inspectionSummary', () => {
  it('counts checked parts and parts to replace now', () => {
    expect(
      inspectionSummary([
        { partCode: 'a', bucket: 'replace_now' },
        { partCode: 'b', bucket: 'good' },
        { partCode: 'c', measurement: { value: 1, unit: 'mm' } },
      ]),
    ).toEqual({ checked: 3, replaceNow: 1 });
  });
});

describe('inspectionErrorKey', () => {
  it('maps 404, 403 and 409 to words and everything else to the generic one', () => {
    expect(inspectionErrorKey(404, 'NOT_FOUND')).toBe('err_notFound');
    expect(inspectionErrorKey(403, 'FORBIDDEN')).toBe('err_forbidden');
    expect(inspectionErrorKey(409, 'STALE_REQUEST')).toBe('err_stale');
    expect(inspectionErrorKey(0, 'NETWORK')).toBe('err_network');
    expect(inspectionErrorKey(500, 'HTTP_500')).toBe('err_generic');
  });
});

describe('inspectionAllowedFor', () => {
  it('is open from vehicle received until the bill, not before', () => {
    expect(inspectionAllowedFor('confirmed')).toBe(false);
    expect(inspectionAllowedFor('vehicle_received')).toBe(true);
    expect(inspectionAllowedFor('in_progress')).toBe(true);
    expect(inspectionAllowedFor('ready')).toBe(true);
    expect(inspectionAllowedFor('billed')).toBe(false);
  });
});

describe('the API contract', () => {
  it('tells the business-rule codes in words', () => {
    expect(inspectionErrorKey(409, 'JOB_CLOSED')).toBe('err_closed');
    expect(inspectionErrorKey(409, 'INSPECTION_STATE')).toBe('err_state');
    expect(inspectionErrorKey(409, 'ODOMETER_ALREADY_SET')).toBe('err_odometerSet');
    expect(inspectionErrorKey(422, 'ODOMETER_BELOW_LAST')).toBe('err_odometerLow');
    expect(inspectionErrorKey(422, 'UNKNOWN_PART')).toBe('err_part');
  });

  it('sends a measurement as its number and parses with the shared body schema', () => {
    const api = toApiBody({
      odometerKm: 42100,
      checks: [
        { partCode: 'tyre', measurement: { value: 5.1, unit: 'mm' } },
        { partCode: 'engine_oil', bucket: 'fair', note: 'dark' },
      ],
    });
    expect(api.checks).toEqual([
      { partCode: 'tyre', measurementValue: 5.1, bucket: null, note: null },
      { partCode: 'engine_oil', measurementValue: null, bucket: 'fair', note: 'dark' },
    ]);
    expect(InspectionInput.safeParse(api).success).toBe(true);
  });

  it('only offers part codes the API catalogue tracks, and the right unit for each', () => {
    const seed = JSON.parse(
      readFileSync(resolve(__dirname, '../../../packages/db/seed/garage-parts.json'), 'utf8'),
    ) as { code: string; unit: string }[];
    const known = new Set(seed.map((s) => s.code));
    const word: Record<string, string> = {
      mm: 'mm',
      mm_slack: 'mm',
      volt_cca: 'volt',
      percent_water: 'percent',
      percent_soh: 'percent',
    };
    for (const type of ['2W', '3W', '4W'] as const) {
      for (const p of partsFor(type)) {
        expect(known.has(p.code), p.code).toBe(true);
        if (p.unit) {
          const units = seed.filter((s) => s.code === p.code).map((s) => word[s.unit]);
          expect(units, p.code).toContain(p.unit);
        }
      }
    }
  });
});
