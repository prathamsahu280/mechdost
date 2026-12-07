import { describe, expect, it, vi } from 'vitest';
import { createStuckCounter } from '../src/ops/loops';

/**
 * Founder 2026-12-07: after a deploy the worker's database connections broke ("CONNECTION_DESTROYED") and nothing
 * ran until a manual restart (WhatsApp messages sat unhandled). Three failed heartbeats in a row (3 minutes) now end
 * the process on purpose so Docker (`restart: unless-stopped`) starts it with fresh connections.
 */
describe('worker heartbeat stuck counter', () => {
  it('fires once after the limit of failures in a row', () => {
    const onStuck = vi.fn();
    const c = createStuckCounter(3, onStuck);
    c.fail();
    c.fail();
    expect(onStuck).not.toHaveBeenCalled();
    c.fail();
    expect(onStuck).toHaveBeenCalledTimes(1);
    c.fail();
    expect(onStuck).toHaveBeenCalledTimes(1);
  });

  it('a success in between starts the count again', () => {
    const onStuck = vi.fn();
    const c = createStuckCounter(3, onStuck);
    c.fail();
    c.fail();
    c.ok();
    c.fail();
    c.fail();
    expect(onStuck).not.toHaveBeenCalled();
  });
});
