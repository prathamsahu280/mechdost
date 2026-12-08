import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { backstopGate } from '../src/backstop';

/** Egress 2026-12-08: backstop timers slow down only while the LISTEN wake-up is up. */
describe('backstop gate', () => {
  it('runs every tick while LISTEN is not up (the old behaviour)', () => {
    const gate = backstopGate(5, () => false);
    expect(Array.from({ length: 6 }, () => gate())).toEqual([true, true, true, true, true, true]);
  });

  it('runs every n-th tick while LISTEN is up, and every tick again once it drops', () => {
    let up = true;
    const gate = backstopGate(5, () => up);
    expect(Array.from({ length: 10 }, () => gate())).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      false,
      true,
    ]);
    up = false;
    expect([gate(), gate()]).toEqual([true, true]);
  });

  it('n of 1 or less never skips', () => {
    const gate = backstopGate(0, () => true);
    expect([gate(), gate(), gate()]).toEqual([true, true, true]);
  });
});

describe('worker wiring (egress 2026-12-08)', () => {
  const worker = readFileSync(new URL('../src/worker.ts', import.meta.url), 'utf8');
  it('the relay and the WhatsApp bridge slow their backstop only while LISTEN is ready', () => {
    expect(worker).toMatch(/listener\?\.ready\s*\.then\(\(\) => \{\s*listen\.ready = true;/);
    expect(worker).toMatch(/startRelay\(\{ db, publisher, shouldSweep: backstopGate\(/);
    expect(worker).toMatch(/if \(bridgeBackstop\(\)\) runWhatsAppBridgeOnce\(\);/);
  });
  it('the notification dispatcher keeps its 2 s tick (customer messages; the idle tick is one read)', () => {
    expect(worker).not.toMatch(/startDispatcher\(\{[^}]*intervalMs/);
  });
});
