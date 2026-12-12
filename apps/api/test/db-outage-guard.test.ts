/**
 * Incident 2026-12-11..12 guards: the deep health check, the pool recycle trigger and the in-process outage watchdog.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDbHealth } from '../src/ops/db-health';
import { createOutageWatchdog, createRequestWindow, OUTAGE_504_LIMIT } from '../src/ops/outage-watchdog';
import { systemRoutes } from '../src/routes/system';
import { createRecycleGuard } from '@mechdost/db';
import type { AppDeps } from '../src/types';
import type { OpsSendInput, OpsSender } from '../src/ops/sender';

afterEach(() => {
  vi.useRealTimers();
});

const never = () => new Promise<never>(() => undefined);

describe('deep health (/ready)', () => {
  it('answers 503 {db:"timeout"} when the pool query hangs, within the 2 s deadline', async () => {
    vi.useFakeTimers();
    const dbHealth = createDbHealth({ ping: never });
    const app = systemRoutes({ dbHealth } as unknown as AppDeps);
    const pending = Promise.resolve(app.request('/ready'));
    await vi.advanceTimersByTimeAsync(2100);
    const res = await pending;
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 'unavailable', db: 'timeout' });
  });

  it('answers 200 when the pool answers, and /health never touches the database', async () => {
    const ping = vi.fn(() => Promise.resolve());
    const app = systemRoutes({ dbHealth: createDbHealth({ ping }) } as unknown as AppDeps);
    expect(await (await app.request('/health')).json()).toEqual({ status: 'ok' });
    expect(ping).not.toHaveBeenCalled();
    const res = await app.request('/ready');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', db: 'ok' });
  });

  it('caches for 5 s and shares one query between concurrent callers (cannot hammer the database)', async () => {
    let t = 0;
    const ping = vi.fn(() => Promise.resolve());
    const h = createDbHealth({ ping, now: () => t });
    await Promise.all([h.check(), h.check(), h.check()]);
    t = 4000;
    await h.check();
    expect(ping).toHaveBeenCalledTimes(1);
    t = 5100;
    await h.check();
    expect(ping).toHaveBeenCalledTimes(2);
  });

  it('feeds the recycle guard: three failed checks in a minute swap the pool, one blip does not', async () => {
    let t = 0;
    const onRecycle = vi.fn();
    const guard = createRecycleGuard({ onRecycle, now: () => t });
    let failing = true;
    const h = createDbHealth({
      ping: () => (failing ? Promise.reject(new Error('x')) : Promise.resolve()),
      onFailure: (r) => guard.noteFailure(r),
      onSuccess: () => {
        guard.noteSuccess();
      },
      now: () => t,
    });
    await h.check();
    t += 6000;
    failing = false;
    await h.check();
    failing = true;
    t += 6000;
    await h.check();
    t += 6000;
    await h.check();
    expect(onRecycle).not.toHaveBeenCalled();
    t += 6000;
    await h.check();
    expect(onRecycle).toHaveBeenCalledExactlyOnceWith('health_ping_error');
  });

  it('suspect() forces a fresh look but at most once per 2 s', async () => {
    let t = 0;
    const ping = vi.fn(() => Promise.resolve());
    const h = createDbHealth({ ping, now: () => t });
    h.suspect();
    h.suspect();
    await new Promise((r) => setImmediate(r));
    t = 1000;
    h.suspect();
    await new Promise((r) => setImmediate(r));
    t = 2500;
    h.suspect();
    await new Promise((r) => setImmediate(r));
    expect(ping).toHaveBeenCalledTimes(2);
  });
});

describe('outage watchdog', () => {
  const recipients = { whatsapp: ['+919999900000'], emails: [], whatsappLocale: 'en' as const };
  function setup() {
    let t = 1_000_000;
    const sent: OpsSendInput[] = [];
    const sender: Pick<OpsSender, 'send'> = {
      send: (i) => {
        sent.push(i);
        return Promise.resolve({ whatsapp: 'sent', email: 'sent' });
      },
    };
    const window = createRequestWindow(() => t);
    let db: 'ok' | 'timeout' | null = 'ok';
    const w = createOutageWatchdog({ window, dbState: () => db, sender, recipients, now: () => t });
    return {
      sent,
      window,
      w,
      advance: (ms: number) => {
        t += ms;
      },
      setDb: (s: 'ok' | 'timeout') => {
        db = s;
      },
    };
  }

  it('alerts once for a 504 storm and sends one recovery when it stops', async () => {
    const s = setup();
    for (let i = 0; i < OUTAGE_504_LIMIT + 1; i++) s.window.record(504);
    await s.w.tick();
    await s.w.tick();
    await s.w.tick();
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]?.code).toBe('outage_errors');
    expect(s.sent[0]?.message('hi').level).not.toBe(s.sent[0]?.message('en').level);
    // the storm ages out of the 2 minute window, then 2 calm ticks
    s.advance(3 * 60_000);
    await s.w.tick();
    expect(s.sent).toHaveLength(1);
    s.advance(60_000);
    await s.w.tick();
    expect(s.sent).toHaveLength(2);
    expect(s.sent[1]?.code).toBe('outage_errors');
    await s.w.tick();
    expect(s.sent).toHaveLength(2);
    expect(s.w.open).toBeNull();
  });

  it('does not alert for a few errors or a quiet server', async () => {
    const s = setup();
    for (let i = 0; i < 5; i++) s.window.record(504);
    for (let i = 0; i < 100; i++) s.window.record(200);
    await s.w.tick();
    expect(s.sent).toHaveLength(0);
  });

  it('alerts on more than 30 % 5xx of at least 20 requests', async () => {
    const s = setup();
    for (let i = 0; i < 14; i++) s.window.record(200);
    for (let i = 0; i < 7; i++) s.window.record(500);
    await s.w.tick();
    expect(s.sent).toHaveLength(1);
  });

  it('alerts when the deep health check fails on two ticks in a row, not on one', async () => {
    const s = setup();
    s.setDb('timeout');
    await s.w.tick();
    expect(s.sent).toHaveLength(0);
    await s.w.tick();
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]?.code).toBe('outage_db');
    expect(s.sent[0]?.channels).toEqual({ whatsapp: true, email: true });
  });
});
