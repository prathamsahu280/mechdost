/**
 * The receipt "arm" (decision 2026-12-04): the print and its sound follow only the customer's own Place-order tap.
 * The tap arms it synchronously (creating the audio context inside the gesture); the success screen claims it once per
 * order code. A reload, the back button or a pasted `?new=1` link has no arm, so the receipt simply appears, silently.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeCtx {
  state: string;
  closed: boolean;
  resume: () => Promise<void>;
  close: () => Promise<void>;
}

let store: Record<string, string>;
let reduce: boolean;
let created: FakeCtx[];

function install(
  opts: { saveData?: boolean; deviceMemory?: number; audio?: boolean; reduce?: boolean } = {},
) {
  const win = {
    localStorage: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
    },
    matchMedia: () => ({ matches: reduce }),
    AudioContext:
      opts.audio === false
        ? undefined
        : class {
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
              this.state = 'closed';
              return Promise.resolve();
            }
          },
  };
  vi.stubGlobal('window', win);
  vi.stubGlobal('navigator', {
    connection: opts.saveData ? { saveData: true } : undefined,
    deviceMemory: opts.deviceMemory,
  });
}

describe('receipt arm', () => {
  beforeEach(() => {
    vi.resetModules();
    store = {};
    reduce = false;
    created = [];
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('without a tap the receipt does not print and makes no sound', async () => {
    install();
    const { claimReceipt } = await import('../src/lib/receipt/arm');
    expect(claimReceipt('MD-RPR-2026-AAAAAA', 0)).toEqual({ animate: false, ctx: null });
    expect(created).toHaveLength(0);
  });

  it('a tap arms one print with sound; the same order may claim it again (strict mode), another order not', async () => {
    install();
    const { armReceipt, claimReceipt, releaseReceipt } = await import('../src/lib/receipt/arm');
    armReceipt(1_000);
    expect(created).toHaveLength(1);
    const first = claimReceipt('MD-RPR-2026-AAAAAA', 2_000);
    expect(first.animate).toBe(true);
    expect(first.ctx).toBe(created[0]);
    expect(claimReceipt('MD-RPR-2026-AAAAAA', 2_001).animate).toBe(true);
    expect(claimReceipt('MD-RPR-2026-BBBBBB', 2_002).animate).toBe(false);
    releaseReceipt('MD-RPR-2026-AAAAAA');
    expect(created[0]?.closed).toBe(true);
    expect(claimReceipt('MD-RPR-2026-AAAAAA', 2_003).animate).toBe(false);
  });

  it('an old tap (over 15 minutes) no longer prints', async () => {
    install();
    const { armReceipt, claimReceipt } = await import('../src/lib/receipt/arm');
    armReceipt(0);
    expect(claimReceipt('MD-RPR-2026-AAAAAA', 15 * 60_000 + 1).animate).toBe(false);
  });

  it('sound off on this device: the print still plays, no audio context is made', async () => {
    install();
    store['md-sound'] = 'off';
    const { armReceipt, claimReceipt } = await import('../src/lib/receipt/arm');
    armReceipt(0);
    expect(created).toHaveLength(0);
    expect(claimReceipt('MD-RPR-2026-AAAAAA', 1)).toEqual({ animate: true, ctx: null });
  });

  it.each([
    ['reduced motion', { reduce: true }],
    ['Save-Data', { saveData: true }],
    ['a 2 GB phone', { deviceMemory: 2 }],
  ])('%s: the receipt simply appears, no sound', async (_n, o) => {
    reduce = 'reduce' in o;
    install(o);
    const { armReceipt, claimReceipt } = await import('../src/lib/receipt/arm');
    armReceipt(0);
    expect(created).toHaveLength(0);
    expect(claimReceipt('MD-RPR-2026-AAAAAA', 1)).toEqual({ animate: false, ctx: null });
  });

  it('remembers the sound switch on the device; the default follows reduced motion', async () => {
    install();
    const { setSoundOn, soundOn } = await import('../src/lib/receipt/arm');
    expect(soundOn()).toBe(true);
    setSoundOn(false);
    expect(store['md-sound']).toBe('off');
    expect(soundOn()).toBe(false);
    setSoundOn(true);
    expect(soundOn()).toBe(true);
    reduce = true;
    delete store['md-sound'];
    expect(soundOn()).toBe(false);
  });

  it('a browser without Web Audio still prints, silently', async () => {
    install({ audio: false });
    const { armReceipt, claimReceipt } = await import('../src/lib/receipt/arm');
    armReceipt(0);
    expect(claimReceipt('MD-RPR-2026-AAAAAA', 1)).toEqual({ animate: true, ctx: null });
  });
});
