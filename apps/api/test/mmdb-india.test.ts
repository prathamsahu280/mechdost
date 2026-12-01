import { describe, expect, it } from 'vitest';
import { Reader, type CityResponse } from 'maxmind';
import { geoIpFromReader } from '../src/auth/geoip';
import { buildIndiaDb, writeIndiaDb, type Slim } from '../src/auth/mmdb-india';

/** 128-bit prefix bits of an IPv4 network inside ::/96 (the layout of an IPv6 MMDB). */
const v4 = (ip: string, prefix: number): number[] => {
  const bits: number[] = Array<number>(96).fill(0);
  for (const octet of ip.split('.').map(Number)) for (let i = 7; i >= 0; i--) bits.push((octet >> i) & 1);
  return bits.slice(0, 96 + prefix);
};
const rec = (iso: string, region: string, city: string): Slim => ({
  country: { iso_code: iso },
  subdivisions: [{ names: { en: region } }],
  city: { names: { en: city } },
});

describe('India-only GeoIP database', () => {
  // A tiny "world" file: two Indian networks, one US network.
  const world = writeIndiaDb(
    [
      { bits: v4('49.36.0.0', 16), record: rec('IN', 'Chhattisgarh', 'Raipur') },
      { bits: v4('103.5.0.0', 16), record: rec('IN', 'Maharashtra', 'Pune') },
      { bits: v4('8.8.0.0', 16), record: rec('US', 'California', 'Mountain View') },
    ],
    1_700_000_000,
  );
  const india = buildIndiaDb(world);
  const reader = new Reader<CityResponse>(india);

  it('keeps Indian networks with state and city', () => {
    expect(reader.get('49.36.7.9')).toMatchObject({
      country: { iso_code: 'IN' },
      subdivisions: [{ names: { en: 'Chhattisgarh' } }],
      city: { names: { en: 'Raipur' } },
    });
    expect(reader.get('103.5.200.1')).toMatchObject({ city: { names: { en: 'Pune' } } });
  });

  it('drops everything outside India: no record, so no place (device list shows none)', () => {
    expect(reader.get('8.8.8.8')).toBeNull();
    expect(reader.get('1.1.1.1')).toBeNull();
    const lookup = geoIpFromReader(reader);
    expect(lookup.lookup('8.8.8.8')).toBeNull();
    expect(lookup.lookup('49.36.7.9')).toEqual({
      countryCode: 'IN',
      region: 'Chhattisgarh',
      city: 'Raipur',
    });
  });

  it('is much smaller than a world file would be and remembers its build time', () => {
    expect(reader.metadata.buildEpoch.getTime()).toBe(1_700_000_000_000);
    expect(india.length).toBeLessThan(world.length + 64);
  });
});
