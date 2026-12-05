import { describe, expect, it } from 'vitest';
import { clockFor, timeLeft } from '../src/lib/undo-clock';

/** 7C (founder pick 2026-12-04): the bar shows the real Undo time, so a pause keeps the time left. */
describe('undo clock', () => {
  it('keeps the time left across a pause and starts again for a new message', () => {
    let clock = clockFor({ message: 'a', ms: 20_000 }, 'a', 20_000);
    expect(clock.ms).toBe(20_000);
    // Ran 7 s, then the pointer rested on the toast (pause).
    clock = { message: 'a', ms: timeLeft(clock.ms, 1_000, 8_000) };
    expect(clock.ms).toBe(13_000);
    // Resumed: the same message keeps 13 s.
    expect(clockFor(clock, 'a', 20_000).ms).toBe(13_000);
    // A new message is a new 20 s.
    expect(clockFor(clock, 'b', 20_000)).toEqual({ message: 'b', ms: 20_000 });
  });

  it('never goes below zero and ignores a clock that ran backwards', () => {
    expect(timeLeft(500, 0, 2_000)).toBe(0);
    expect(timeLeft(500, 2_000, 1_000)).toBe(500);
  });
});
