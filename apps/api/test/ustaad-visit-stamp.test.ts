/** The per-process memory in front of the visit stamp (review 2026-12-24, R1 and R2); over HTTP: `ustaad-qa-api.test.ts`. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLogSink } from '../src/logger';
import type { AppDeps } from '../src/types';
import { VisitStamp } from '../src/ustaad/visit-stamp';

const db = {} as unknown as AppDeps['db'];
const member = (n: number) => ({ id: `m${String(n)}`, userId: `u${String(n)}` });
const START = Date.parse('2026-12-28T06:00:00Z');
let lines: string[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: START });
  lines = [];
  setLogSink((line) => void lines.push(line));
});
afterEach(() => {
  vi.useRealTimers();
  setLogSink((line) => process.stdout.write(`${line}\n`));
});

describe('visit stamp', () => {
  it('one statement a minute per member, with the time of the visit', () => {
    const touch = vi.fn(() => Promise.resolve());
    const stamp = new VisitStamp(touch);
    for (let i = 0; i < 20; i += 1) stamp.mark(db, member(1));
    stamp.mark(db, member(2));
    vi.setSystemTime(START + 60_000);
    stamp.mark(db, member(1));
    expect(touch.mock.calls).toEqual([
      [db, 'u1', new Date(START)],
      [db, 'u2', new Date(START)],
    ]);
    vi.setSystemTime(START + 61_000);
    stamp.mark(db, member(1));
    expect(touch).toHaveBeenLastCalledWith(db, 'u1', new Date(START + 61_000));
    expect(touch).toHaveBeenCalledTimes(3);
  });

  it('the memory stays small: old entries go first, and all of them when every one is fresh', () => {
    const touch = vi.fn(() => Promise.resolve());
    const stamp = new VisitStamp(touch, 3);
    stamp.mark(db, member(1));
    stamp.mark(db, member(2));
    vi.setSystemTime(START + 61_000);
    stamp.mark(db, member(3));
    stamp.mark(db, member(4));
    expect(stamp.remembered).toBe(2);
    stamp.mark(db, member(3));
    expect(touch).toHaveBeenCalledTimes(4);
    for (let n = 5; n < 100; n += 1) stamp.mark(db, member(n));
    expect(stamp.remembered).toBeLessThanOrEqual(3);
  });

  it('failures are logged at most once a minute, without the member, and not tried again at once', async () => {
    const failed = Object.assign(new Error('Failed query: update … params: u1'), {
      cause: Object.assign(new Error('terminating connection'), { code: '57P01' }),
    });
    const touch = vi.fn(() => Promise.reject(failed));
    const stamp = new VisitStamp(touch);
    const settle = () => new Promise((r) => setTimeout(r, 0));
    for (let n = 1; n <= 5; n += 1) stamp.mark(db, member(n));
    stamp.mark(db, member(1));
    await settle();
    expect(touch).toHaveBeenCalledTimes(5);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      severity: 'WARN',
      message: 'ustaad_visit_stamp_failed',
      pgCode: '57P01',
    });
    expect(lines[0]).not.toMatch(/u1|m1|params/);
    vi.setSystemTime(START + 61_000);
    stamp.mark(db, member(1));
    await settle();
    expect(lines).toHaveLength(2);
  });
});
