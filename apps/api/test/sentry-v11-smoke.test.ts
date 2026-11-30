import * as Sentry from '@sentry/node';
import { afterEach, describe, expect, it } from 'vitest';
import { sentryOptions } from '../src/monitoring/sentry';

/**
 * Sentry major update (2026-11-30, v10 → v11): an error still reaches Sentry's pipeline, scrubbed, with our options,
 * and nothing leaves this machine — a fake transport records the envelopes instead of sending them.
 */
describe('Sentry v11 with our options', () => {
  afterEach(async () => {
    await Sentry.close(0);
  });

  it('captures an exception through beforeSend into the transport, without personal data', async () => {
    const sent: unknown[] = [];
    const opts = sentryOptions(
      { dsn: 'https://public@o0.ingest.de.sentry.io/1', environment: 'test', release: 'smoke' },
      'api',
      [Sentry.linkedErrorsIntegration(), Sentry.dedupeIntegration()],
    );
    Sentry.init({
      ...opts,
      transport: () => ({
        send: (envelope) => {
          sent.push(envelope);
          return Promise.resolve({});
        },
        flush: () => Promise.resolve(true),
      }),
    });
    Sentry.setUser({ id: 'u1', email: 'someone@example.com' });
    Sentry.captureException(new Error('order failed for 9876543210 someone@example.com'), {
      tags: { route: '/v1/orders' },
    });
    await Sentry.flush(2000);

    expect(sent.length).toBe(1);
    const body = JSON.stringify(sent[0]);
    expect(body).toContain('order failed');
    expect(body).toContain('/v1/orders');
    expect(body).not.toContain('9876543210');
    expect(body).not.toContain('someone@example.com');
    expect(body).not.toContain('"user"');
  });
});
