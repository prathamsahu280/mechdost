import { describe, expect, it } from 'vitest';
import { POPULAR } from '../src/lib/garage/page-model';
import { latinOffenders } from './hindi-allowlist';

// Audit 2026-12-01 (ACC-MYGARAGE-ADD, /hi): the add-vehicle sheet's brand names were flagged as English.
describe('Hindi allowlist covers My Garage makes and models', () => {
  it('no popular make or model is an offender on /hi', () => {
    const text = Object.values(POPULAR)
      .flatMap((m) => Object.entries(m).flatMap(([make, models]) => [make, ...models]))
      .join(' ');
    expect(latinOffenders(text)).toEqual([]);
  });
});
