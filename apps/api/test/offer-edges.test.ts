/** The website is told at the moment a public offer starts or ends (2026-12-25, spec 03 "First order offer"). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OFFER_EDGE_WINDOW, offerEdgeWatch } from '../src/offer-edges';

const END = '2027-01-05T18:29:59.999Z';
let found: { at: string; inMs: number }[] = [];
const refreshWebsite = vi.fn(() => Promise.resolve());
const log = vi.fn();
const edges = vi.fn(() => Promise.resolve(found));
const watch = () => offerEdgeWatch({ edges, refreshWebsite, log });

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  found = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe('offerEdgeWatch', () => {
  it('waits for the end and tells the website right after it, once', async () => {
    const w = watch();
    found = [{ at: END, inMs: 40_000 }];
    await w.tick();
    await vi.advanceTimersByTimeAsync(39_999);
    expect(refreshWebsite).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(refreshWebsite).toHaveBeenCalledTimes(1);
    // The next ticks still see it (they look back): told already.
    found = [{ at: END, inMs: -20_000 }];
    await w.tick();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refreshWebsite).toHaveBeenCalledTimes(1);
  });

  it('a moment that passed while the worker was starting is told at once', async () => {
    found = [{ at: END, inMs: -90_000 }];
    await watch().tick();
    await vi.advanceTimersByTimeAsync(50);
    expect(refreshWebsite).toHaveBeenCalledTimes(1);
  });

  it('looks further than one minute both ways, so a tick that comes late misses nothing', () => {
    expect(OFFER_EDGE_WINDOW.aheadSeconds).toBeGreaterThan(60);
    expect(OFFER_EDGE_WINDOW.pastSeconds).toBeGreaterThan(120);
  });

  it('a moved or removed end is forgotten, and stopping cancels what waits', async () => {
    const w = watch();
    found = [{ at: END, inMs: 40_000 }];
    await w.tick();
    found = [];
    await w.tick();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refreshWebsite).not.toHaveBeenCalled();
    found = [{ at: END, inMs: 40_000 }];
    await w.tick();
    w.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refreshWebsite).not.toHaveBeenCalled();
  });

  it('a failed read is logged and the next tick tries again', async () => {
    const w = watch();
    edges.mockRejectedValueOnce(new Error('database away'));
    await w.tick();
    expect(log).toHaveBeenCalledWith('error', 'offer_edges_failed', expect.anything());
    found = [{ at: END, inMs: 0 }];
    await w.tick();
    await vi.advanceTimersByTimeAsync(50);
    expect(refreshWebsite).toHaveBeenCalledTimes(1);
  });
});
