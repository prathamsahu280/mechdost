/**
 * Security review 2026-12-08: the picture queue is capped. Two pictures are decoded at a time per instance and at most
 * `MAX_WAITING_PHOTOS` wait; one more is refused at once with 503 PHOTOS_BUSY and a 10 s Retry-After, so a burst of
 * 8 MB uploads cannot pile up in memory.
 */
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { ApiError, handleError } from '../src/errors';
import type { AppEnv } from '../src/types';
import { MAX_WAITING_PHOTOS, photoQueue, processVehiclePhoto } from '../src/photos/image';

describe('picture queue cap', () => {
  it('refuses the request past 2 running + MAX_WAITING_PHOTOS waiting with 503 and Retry-After', async () => {
    const jpeg = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#357' } })
      .jpeg()
      .toBuffer();
    const total = 2 + MAX_WAITING_PHOTOS + 3;
    const runs = Array.from({ length: total }, () =>
      processVehiclePhoto(jpeg).then(
        () => 'ok' as const,
        (e: unknown) => e,
      ),
    );
    expect(photoQueue().waiting).toBe(MAX_WAITING_PHOTOS);
    const results = await Promise.all(runs);
    const busy = results.filter((r): r is ApiError => r instanceof ApiError);
    expect(busy).toHaveLength(3);
    for (const b of busy) {
      expect(b.status).toBe(503);
      expect(b.code).toBe('PHOTOS_BUSY');
      expect(b.retryAfterSec).toBe(10);
    }
    expect(results.filter((r) => r === 'ok')).toHaveLength(2 + MAX_WAITING_PHOTOS);
    expect(photoQueue()).toEqual({ running: 0, waiting: 0 });
  }, 60_000);

  it('the error handler sends Retry-After with the 503', async () => {
    const app = new Hono<AppEnv>();
    app.onError(handleError);
    app.get('/x', () => {
      throw new ApiError(503, 'PHOTOS_BUSY', 'busy', undefined, 10);
    });
    const res = await app.request('/x');
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('10');
  });
});
