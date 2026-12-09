import { describe, expect, it } from 'vitest';
import { REMOTE_SERVICE_RADIUS_KM } from '../src/geo';
import { NEARBY_DEFAULT_RADIUS_KM } from '../src/service-requests';

describe('Open Chhattisgarh service radius', () => {
  it('is the nearby-workshops search radius (the db package cannot import the Zod module, so it keeps a copy)', () => {
    expect(REMOTE_SERVICE_RADIUS_KM).toBe(NEARBY_DEFAULT_RADIUS_KM);
  });
});
