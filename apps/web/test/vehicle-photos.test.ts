import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import credits from '@/content/vehicle-photo-credits.json';
import { PHOTO_PARTS, photoFor, photoSources, VEHICLE_PHOTOS } from '@/content/vehicle-photos';

/**
 * My Garage real photos (founder 2026-12-02): one data module maps a catalogue model (make + model + type, exactly as
 * the vehicle picker saves them) to its reviewed cut-out, with the lamp, light and check-point positions placed on
 * that photo. Every shown photo has its credit; anything else keeps the drawing.
 */
const catalogue = JSON.parse(
  readFileSync(join(__dirname, '..', '..', '..', 'packages', 'db', 'seed', 'vehicle-catalogue.json'), 'utf8'),
) as { models: { slug: string; make: string; name: string; type: string }[] };
const bySlug = new Map(catalogue.models.map((m) => [m.slug, m]));
const slugs = Object.keys(VEHICLE_PHOTOS);

describe('vehicle photo mapping', () => {
  it('maps exactly the credited photos, and every file is on disk', () => {
    const credited = credits.photos.map((c) => c.slug).sort();
    expect(slugs.slice().sort()).toEqual(credited);
    const files = new Set(readdirSync(join(__dirname, '..', 'public', 'vehicles')));
    for (const s of slugs) for (const f of photoSources(s).files) expect(files.has(f), f).toBe(true);
    // The 160 px list thumbnail (VehicleThumb small, the picture chooser) is not in photoSources: it must exist too,
    // else every list row logs a 404 (state audit console rule, 2026-12-13).
    for (const s of slugs) expect(files.has(`${s}-160.webp`), `${s}-160.webp`).toBe(true);
  });

  it('finds the photo for the catalogue make and model the picker saves', () => {
    for (const s of slugs) {
      const m = bySlug.get(s);
      expect(m, s).toBeDefined();
      if (!m) continue;
      const hit = photoFor({ ...nameOf(s), year: VEHICLE_PHOTOS[s]?.years?.[0] ?? null }, true);
      expect(hit?.slug, s).toBe(s);
    }
  });

  it('tolerates case and spacing but never guesses from aliases or another type', () => {
    expect(photoFor({ make: ' maruti  suzuki', model: 'SWIFT ', type: '4W' }, true)?.slug).toBe(
      'maruti-suzuki-swift-4w',
    );
    // "Activa" alone is the 2001-08 model; the owner's typed "Activa 6G" has no photo yet.
    expect(photoFor({ make: 'Honda', model: 'Activa 6G', type: '2W' }, true)).toBeNull();
    expect(photoFor({ make: 'Maruti', model: 'Swift', type: '4W' }, true)).toBeNull();
    expect(photoFor({ make: 'Maruti Suzuki', model: 'Swift', type: '2W' }, true)).toBeNull();
  });

  it('shows an older or newer generation only for the model years its body matches', () => {
    const limited = slugs.filter((s) => VEHICLE_PHOTOS[s]?.years);
    expect(limited.length).toBeGreaterThan(0);
    for (const s of limited) {
      const years = VEHICLE_PHOTOS[s]?.years;
      if (!years) continue;
      const base = nameOf(s);
      expect(photoFor({ ...base, year: years[0] }, true)?.slug, s).toBe(s);
      expect(photoFor({ ...base, year: years[0] - 1 }, true), `${s} year before`).toBeNull();
      if (years[1] !== null)
        expect(photoFor({ ...base, year: years[1] + 1 }, true), `${s} year after`).toBeNull();
      // no year saved: the drawing, never a guess
      expect(photoFor({ ...base, year: null }, true), `${s} no year`).toBeNull();
      expect(photoFor(base, true), `${s} year missing`).toBeNull();
    }
  });

  it('shows no photo at all when the admin switch is off', () => {
    expect(photoFor({ make: 'Maruti Suzuki', model: 'Swift', type: '4W' }, false)).toBeNull();
  });

  it('carries a credit with author, licence and the Commons page for every photo', () => {
    for (const s of slugs) {
      const p = photoFor({ ...nameOf(s), year: VEHICLE_PHOTOS[s]?.years?.[0] ?? null }, true);
      expect(p?.credit.author.length, s).toBeGreaterThan(0);
      expect(p?.credit.licence, s).toMatch(/^(CC|Public domain)/);
      expect(p?.credit.pageUrl, s).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
  });

  it('places lights and check points inside the photo, with taps far enough apart', () => {
    for (const s of slugs) {
      const p = VEHICLE_PHOTOS[s];
      if (!p) continue;
      expect(p.g, s).toBeGreaterThan(0.7);
      expect(p.g, s).toBeLessThanOrEqual(0.95);
      expect(p.lights.head.length, s).toBeGreaterThan(0);
      for (const [x, y, r] of [...p.lights.head, ...p.lights.tail]) {
        expect(x, s).toBeGreaterThanOrEqual(0);
        expect(x, s).toBeLessThanOrEqual(100);
        expect(y, s).toBeGreaterThanOrEqual(0);
        expect(y, s).toBeLessThanOrEqual(100);
        expect(r, s).toBeGreaterThan(0);
      }
      const points = PHOTO_PARTS.flatMap((k) => {
        const at = p.spots[k];
        return at ? [at] : [];
      });
      expect(points.length, s).toBeGreaterThanOrEqual(3);
      for (const [x, y] of points) {
        expect(x, s).toBeGreaterThanOrEqual(5);
        expect(x, s).toBeLessThanOrEqual(95);
        expect(y, s).toBeGreaterThanOrEqual(5);
        expect(y, s).toBeLessThanOrEqual(95);
      }
      // 44 px targets on a 300 px wide photo (320 px screen): centres at least 9 % of the width apart (y is 10:16).
      for (let i = 0; i < points.length; i++)
        for (let j = i + 1; j < points.length; j++) {
          const a = points[i];
          const b = points[j];
          if (!a || !b) continue;
          const d = Math.hypot(a[0] - b[0], ((a[1] - b[1]) * 10) / 16);
          expect(d, `${s} ${String(i)}-${String(j)}`).toBeGreaterThanOrEqual(9);
        }
    }
  });

  it('offers no engine-oil point on an electric vehicle', () => {
    expect(VEHICLE_PHOTOS['ola-electric-s1-2w']?.spots.oil).toBeUndefined();
  });

  it('serves AVIF and WebP at 640 and 1280 px from /vehicles', () => {
    const src = photoSources('tvs-jupiter-2w');
    expect(src.avif).toBe('/vehicles/tvs-jupiter-2w-640.avif 640w, /vehicles/tvs-jupiter-2w-1280.avif 1280w');
    expect(src.webp).toBe('/vehicles/tvs-jupiter-2w-640.webp 640w, /vehicles/tvs-jupiter-2w-1280.webp 1280w');
    expect(src.fallback).toBe('/vehicles/tvs-jupiter-2w-1280.webp');
  });
});

function nameOf(slug: string): { make: string; model: string; type: '2W' | '3W' | '4W' } {
  const m = bySlug.get(slug);
  if (!m) throw new Error(slug);
  return { make: m.make, model: m.name, type: m.type as '2W' | '3W' | '4W' };
}
