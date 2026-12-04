/**
 * The Coins moment on the order page (founder 2026-12-04, coins v3 variant 4). Covers: the sound arm (only the
 * customer's own tap on this page that delivers the order, with a short max age), once per part (shown state kept on
 * the device), when the coin rolls at all (admin switch, coins on the way, reduced motion / Save-Data / slow phone),
 * and the browser demo earning coins on delivery exactly like `createOrderRewards` (admin rates, unlock days,
 * first-order bonus once, never invented: 0 until the admin sets a rate).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let store: Record<string, string>;
let reduce: boolean;
let created: { closed: boolean }[];

function install(opts: { saveData?: boolean; deviceMemory?: number } = {}) {
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
    },
    matchMedia: () => ({ matches: reduce }),
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    AudioContext: class {
      state = 'running';
      closed = false;
      constructor() {
        created.push(this);
      }
      resume() {
        return Promise.resolve();
      }
      close() {
        this.closed = true;
        return Promise.resolve();
      }
    },
  });
  vi.stubGlobal('navigator', {
    connection: opts.saveData ? { saveData: true } : undefined,
    deviceMemory: opts.deviceMemory,
  });
}

beforeEach(() => {
  vi.resetModules();
  store = {};
  reduce = false;
  created = [];
  install();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('coins moment arm (sound only after the customer’s own tap)', () => {
  it('a tap that delivers this order arms sound for that order only', async () => {
    const { armCoinsMoment, claimCoinsMoment } = await import('../src/lib/coins-moment/arm');
    armCoinsMoment('MD-RPR-2026-AAAAAA', 1_000);
    expect(claimCoinsMoment('MD-RPR-2026-BBBBBB', 1_500).ctx).toBeNull();
    const c = claimCoinsMoment('MD-RPR-2026-AAAAAA', 2_000);
    expect(c.ctx).not.toBeNull();
    expect(created).toHaveLength(1);
  });

  it('no tap, an old tap or a claim already used: silent', async () => {
    const { armCoinsMoment, claimCoinsMoment, releaseCoinsMoment } =
      await import('../src/lib/coins-moment/arm');
    expect(claimCoinsMoment('MD-RPR-2026-AAAAAA').ctx).toBeNull();
    armCoinsMoment('MD-RPR-2026-AAAAAA', 0);
    expect(claimCoinsMoment('MD-RPR-2026-AAAAAA', 120_000).ctx).toBeNull();
    expect(created[0]?.closed).toBe(true);
    armCoinsMoment('MD-RPR-2026-AAAAAA', 0);
    expect(claimCoinsMoment('MD-RPR-2026-AAAAAA', 10).ctx).not.toBeNull();
    releaseCoinsMoment('MD-RPR-2026-AAAAAA');
    expect(claimCoinsMoment('MD-RPR-2026-AAAAAA', 20).ctx).toBeNull();
  });

  it('an arm nobody claims (nothing earned on that delivery) closes its audio after a minute', async () => {
    vi.useFakeTimers();
    try {
      const { armCoinsMoment } = await import('../src/lib/coins-moment/arm');
      armCoinsMoment('MD-RPR-2026-AAAAAA');
      expect(created[0]?.closed).toBe(false);
      vi.advanceTimersByTime(60_000);
      expect(created[0]?.closed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the shared Sound switch (md-sound, same as the receipt) off: no audio context is opened', async () => {
    store['md-sound'] = 'off';
    const { armCoinsMoment, claimCoinsMoment } = await import('../src/lib/coins-moment/arm');
    armCoinsMoment('MD-RPR-2026-AAAAAA', 0);
    expect(claimCoinsMoment('MD-RPR-2026-AAAAAA', 10).ctx).toBeNull();
    expect(created).toHaveLength(0);
  });

  it('reduced motion, Save-Data or a 2 GB phone: never armed', async () => {
    install({ deviceMemory: 2 });
    const { armCoinsMoment, claimCoinsMoment } = await import('../src/lib/coins-moment/arm');
    armCoinsMoment('MD-RPR-2026-AAAAAA', 0);
    expect(claimCoinsMoment('MD-RPR-2026-AAAAAA', 10).ctx).toBeNull();
    expect(created).toHaveLength(0);
  });
});

describe('coins moment plays once per part', () => {
  it('remembers shown parts on this device; a reload gets the settled card', async () => {
    const { coinsMomentShown, markCoinsMomentShown } = await import('../src/lib/coins-moment/arm');
    expect(coinsMomentShown('MD-RPR-2026-AAAAAA-1')).toBe(false);
    markCoinsMomentShown('MD-RPR-2026-AAAAAA-1');
    expect(coinsMomentShown('MD-RPR-2026-AAAAAA-1')).toBe(true);
    expect(coinsMomentShown('MD-RPR-2026-AAAAAA-2')).toBe(false);
  });

  it('keeps only the latest 100 codes and ignores a broken saved value', async () => {
    store['md-coins-shown'] = '{not json';
    const { coinsMomentShown, markCoinsMomentShown } = await import('../src/lib/coins-moment/arm');
    expect(coinsMomentShown('X')).toBe(false);
    for (let i = 0; i < 105; i++) markCoinsMomentShown(`C${String(i)}`);
    expect(coinsMomentShown('C0')).toBe(false);
    expect(coinsMomentShown('C104')).toBe(true);
    expect((JSON.parse(store['md-coins-shown'] ?? '[]') as unknown[]).length).toBe(100);
  });

  it('rolls only with the admin switch on, coins on the way, not shown yet and a capable device', async () => {
    const { coinsMomentPlays } = await import('../src/lib/coins-moment/arm');
    const base = { switchOn: true, pendingCoins: 40, shown: false };
    expect(coinsMomentPlays(base)).toBe(true);
    expect(coinsMomentPlays({ ...base, switchOn: false })).toBe(false);
    expect(coinsMomentPlays({ ...base, pendingCoins: 0 })).toBe(false);
    expect(coinsMomentPlays({ ...base, shown: true })).toBe(false);
    reduce = true;
    expect(coinsMomentPlays(base)).toBe(false);
    reduce = false;
    install({ saveData: true });
    expect(coinsMomentPlays(base)).toBe(false);
  });
});

describe('browser demo earns coins on delivery like the API (createOrderRewards)', () => {
  const order = (over: Record<string, unknown> = {}) =>
    ({
      code: 'MD-RPR-2026-AAAAAA',
      stage: 5,
      subtotalPaise: 124_900,
      coins: { accountId: 'c1', coins: 0, discountPaise: 0 },
      customer: { name: 'Ravi', phone: '+919876543210', address: 'x', pincode: '492004' },
      delivery: { code: '1234', attempts: 0, confirmedAt: '2026-12-04T09:00:00.000Z', method: 'code' },
      ...over,
    }) as never;
  const rules = { coinValuePaise: 100, coinEarnOrderBp: 200, coinFirstOrderBonus: 16, coinUnlockDays: 8 };

  it('nothing while the admin has set no reward (the default)', async () => {
    const { earnOnDelivery } = await import('../src/demo/coin-rewards');
    const next = earnOnDelivery(order(), [], { ...rules, coinEarnOrderBp: 0, coinFirstOrderBonus: 0 });
    expect((next as { earnedCoins?: unknown }).earnedCoins ?? null).toBeNull();
  });

  it('rate of what the products cost after coins + first-order bonus, usable after the unlock days', async () => {
    const { earnOnDelivery } = await import('../src/demo/coin-rewards');
    const next = earnOnDelivery(order(), [], rules) as { earnedCoins: unknown };
    // 2% of ₹1,249 = 24 coins, plus the 16-coin first-order bonus; usable 8 days after delivery.
    expect(next.earnedCoins).toEqual({ coins: 40, availableAt: '2026-12-12T09:00:00.000Z' });
  });

  it('the first-order bonus only once per customer, and coins used at checkout are not rewarded', async () => {
    const { earnOnDelivery } = await import('../src/demo/coin-rewards');
    const earlier = order({ code: 'MD-RPR-2026-EARLY1' });
    const next = earnOnDelivery(
      order({ coins: { accountId: 'c1', coins: 100, discountPaise: 10_000 } }),
      [earlier],
      rules,
    ) as { earnedCoins: unknown };
    // 2% of (₹1,249 − ₹100) = 22 coins, no bonus (an earlier delivered order of the same phone).
    expect(next.earnedCoins).toEqual({ coins: 22, availableAt: '2026-12-12T09:00:00.000Z' });
  });

  it('not delivered, or already stamped: unchanged', async () => {
    const { earnOnDelivery } = await import('../src/demo/coin-rewards');
    const open = order({ stage: 4, delivery: null });
    expect(earnOnDelivery(open, [], rules)).toBe(open);
    const stamped = order({ earnedCoins: { coins: 5, availableAt: '2026-12-01T00:00:00.000Z' } });
    expect(earnOnDelivery(stamped, [], rules)).toBe(stamped);
  });
});

describe('the coin rolls like a wheel (coins-engine path)', () => {
  it('hops out, lands, bounces once, then rolls to the row and stops there', async () => {
    const { coinPath } = await import('../src/components/commerce/coins-engine');
    const P = coinPath({
      xL: 30,
      xE: 300,
      H: 60,
      R: 11,
      F: 380,
      vf: 0.06,
      v0: 0.42,
      vb: 0.2,
      h: 10,
      hop: 30,
      k: 0,
      Lmax: 1250,
    });
    expect(P.pos(0).y).toBeCloseTo(-60);
    expect(P.pos(P.F).y).toBeCloseTo(0); // lands on the divider
    expect(P.pos(P.F + P.B / 2).y).toBeCloseTo(-10); // the one bounce
    expect(P.pos(P.T).x).toBeCloseTo(300); // ends at the row
    expect(P.pos(P.T).y).toBe(0);
    // Rolling like a wheel: the angle is distance / radius.
    const a = P.pos(P.F + P.B);
    const b = P.pos(P.T);
    expect(b.deg - a.deg).toBeCloseTo(((b.x - a.x) / 11) * 57.2958, 3);
    // It slows to a stop (k = 0) and never rolls backwards.
    expect(P.vel(P.T)).toBeCloseTo(0);
    for (let t = P.F + P.B; t < P.T; t += 50) expect(P.pos(t + 50).x).toBeGreaterThanOrEqual(P.pos(t).x);
    expect(P.L).toBeLessThanOrEqual(1250);
  });
});
