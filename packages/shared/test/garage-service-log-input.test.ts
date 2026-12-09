import { describe, expect, it } from 'vitest';
import { ServiceLogInput } from '../src/garage';

const base = { date: '2026-11-20', title: 'General service' };

describe('ServiceLogInput parts done (simulation I1, 2026-11-29)', () => {
  it('defaults to no parts done', () => {
    expect(ServiceLogInput.parse(base).partsDone).toEqual([]);
  });

  it('keeps part codes once each, in order', () => {
    const parsed = ServiceLogInput.parse({ ...base, partsDone: ['engine_oil', 'oil_filter', 'engine_oil'] });
    expect(parsed.partsDone).toEqual(['engine_oil', 'oil_filter']);
  });

  it('refuses a code that is not a part code shape', () => {
    expect(ServiceLogInput.safeParse({ ...base, partsDone: ['Engine Oil!'] }).success).toBe(false);
  });

  it('refuses more than 20 parts', () => {
    const many = Array.from({ length: 21 }, (_, i) => `part_${String(i)}`);
    expect(ServiceLogInput.safeParse({ ...base, partsDone: many }).success).toBe(false);
  });
});

describe('ISO dates that do not exist (audit 2026-12-09)', () => {
  it('refuses 2026-02-31 and 2026-13-01 instead of letting Postgres answer 500', () => {
    expect(ServiceLogInput.safeParse({ ...base, date: '2026-02-31' }).success).toBe(false);
    expect(ServiceLogInput.safeParse({ ...base, date: '2026-13-01' }).success).toBe(false);
    expect(ServiceLogInput.safeParse({ ...base, date: '2028-02-29' }).success).toBe(true);
    expect(ServiceLogInput.safeParse({ ...base, date: '2026-02-29' }).success).toBe(false);
  });
});
