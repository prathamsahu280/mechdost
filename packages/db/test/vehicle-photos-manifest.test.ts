/**
 * My Garage vehicle photos (founder 2026-12-02): every photo is free-licensed (Wikimedia Commons CC0 / PD / CC BY /
 * CC BY-SA, or the Unsplash, Pexels, Pixabay licences), names a catalogue slug (or a generic- body fallback), records
 * author, licence, licence URL, source page and modification codes, and the app credits file matches the manifest
 * (an edited CC BY-SA photo keeps CC BY-SA). Pipeline: packages/db/scripts/vehicle-photos/process.py.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface PhotoEntry {
  slug: string;
  generic?: boolean;
  source: string;
  fileUrl: string;
  pageUrl: string;
  author: string;
  licence: string;
  licenceUrl: string;
  modifications: string[];
  plateBoxes?: number[][];
}
interface CandidateEntry {
  slug: string;
  status: string;
  generation: string;
  source: string;
  fileUrl: string;
  pageUrl: string;
  thumbUrl: string;
  author: string;
  licence: string;
  licenceUrl: string;
}
interface Manifest {
  version: number;
  photos: PhotoEntry[];
  gaps: { slug: string; reason: string }[];
  candidates?: CandidateEntry[];
}
interface CreditRow {
  slug: string;
  author: string;
  licence: string;
  licenceUrl: string;
  pageUrl: string;
  modifications: string[];
  files: string[];
}

const read = (rel: string): unknown => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));

const manifest = read('../seed/vehicle-photos/manifest.json') as Manifest;
const catalogue = read('../seed/vehicle-catalogue.json') as { models: { slug: string }[] };
const credits = read('../../../apps/web/src/content/vehicle-photo-credits.json') as {
  photos: CreditRow[];
  modificationCodes: string[];
};

const ALLOWED = new Set([
  'CC0 1.0',
  'Public domain',
  'CC BY 2.0',
  'CC BY 3.0',
  'CC BY 4.0',
  'CC BY-SA 2.0',
  'CC BY-SA 2.5',
  'CC BY-SA 3.0',
  'CC BY-SA 4.0',
  'Unsplash',
  'Pexels',
  'Pixabay',
]);
const BANNED_HOSTS = [
  'cred.club',
  'cardekho',
  'carwale',
  'bikewale',
  'zigwheels',
  'autocarindia',
  'overdrive',
];
const MOD_CODES = new Set([
  'bg_removed',
  'plate_blurred',
  'cropped',
  'resized',
  'shadow_added',
  'recentred',
  'flipped',
]);

describe('vehicle photo manifest', () => {
  const slugs = new Set(catalogue.models.map((m) => m.slug));

  it('names catalogue slugs (or generic- fallbacks) once each', () => {
    const seen = new Set<string>();
    for (const p of manifest.photos) {
      expect(seen.has(p.slug), p.slug).toBe(false);
      seen.add(p.slug);
      if (p.generic) expect(p.slug.startsWith('generic-'), p.slug).toBe(true);
      else expect(slugs.has(p.slug), p.slug).toBe(true);
    }
  });

  it('uses only free licences from allowed sources, with full attribution', () => {
    for (const p of manifest.photos) {
      expect(ALLOWED.has(p.licence), `${p.slug}: ${p.licence}`).toBe(true);
      expect(p.author.trim().length, p.slug).toBeGreaterThan(0);
      expect(p.licenceUrl, p.slug).toMatch(/^https:\/\//);
      expect(p.pageUrl, p.slug).toMatch(
        /^https:\/\/(commons\.wikimedia\.org|unsplash\.com|www\.pexels\.com|pixabay\.com)\//,
      );
      for (const host of BANNED_HOSTS) {
        expect(p.fileUrl.toLowerCase().includes(host), p.slug).toBe(false);
        expect(p.pageUrl.toLowerCase().includes(host), p.slug).toBe(false);
      }
      for (const m of p.modifications) expect(MOD_CODES.has(m), `${p.slug}: ${m}`).toBe(true);
      if (p.plateBoxes?.length) expect(p.modifications).toContain('plate_blurred');
    }
  });

  it('keeps gaps separate from covered models', () => {
    const covered = new Set(manifest.photos.map((p) => p.slug));
    for (const g of manifest.gaps) expect(covered.has(g.slug), g.slug).toBe(false);
  });
});

describe('vehicle photo credits', () => {
  it('mirrors the manifest: same author, licence (CC BY-SA stays CC BY-SA) and modifications', () => {
    const bySlug = new Map(credits.photos.map((c) => [c.slug, c]));
    expect(credits.photos.length).toBe(manifest.photos.length);
    for (const p of manifest.photos) {
      const c = bySlug.get(p.slug);
      expect(c, p.slug).toBeDefined();
      if (!c) continue;
      expect(c.author).toBe(p.author);
      expect(c.licence).toBe(p.licence);
      expect(c.licenceUrl).toBe(p.licenceUrl);
      expect(c.pageUrl).toBe(p.pageUrl);
      expect(c.modifications).toEqual(p.modifications);
    }
  });

  it('lists exactly the four processed files of each photo, all on disk', () => {
    for (const c of credits.photos) {
      expect(c.files.length, c.slug).toBe(4);
      for (const f of c.files) {
        expect(f, c.slug).toMatch(/^\/vehicles\/[a-z0-9-]+-(640|1280)\.(webp|avif)$/);
        const onDisk = new URL(`../../../apps/web/public${f}`, import.meta.url);
        expect(existsSync(onDisk), f).toBe(true);
        expect(readFileSync(onDisk).length, f).toBeGreaterThan(0);
      }
    }
  });

  it('ships no orphan file: every file in public/vehicles belongs to a credited photo', () => {
    const listed = new Set(credits.photos.flatMap((c) => c.files.map((f) => f.replace('/vehicles/', ''))));
    // The 160 px add-flow thumbnail of each credited photo (founder 2026-12-08; process.py writes it, WebP only).
    for (const c of credits.photos) listed.add(`${c.slug}-160.webp`);
    const dir = new URL('../../../apps/web/public/vehicles/', import.meta.url);
    for (const name of readdirSync(dir)) expect(listed.has(name), name).toBe(true);
  });
});

describe('vehicle photo candidates (2026-12-08: founder reviews before anything ships)', () => {
  const candidates = manifest.candidates ?? [];
  const slugs = new Set(catalogue.models.map((m) => m.slug));
  const covered = new Set(manifest.photos.map((p) => p.slug));

  it('are free-licensed Commons files for catalogue models without a photo, once each, with a generation', () => {
    const seen = new Set<string>();
    for (const c of candidates) {
      expect(seen.has(c.slug), c.slug).toBe(false);
      seen.add(c.slug);
      expect(slugs.has(c.slug), c.slug).toBe(true);
      expect(covered.has(c.slug), c.slug).toBe(false);
      expect(['candidate', 'approved', 'rejected']).toContain(c.status);
      expect(ALLOWED.has(c.licence), `${c.slug}: ${c.licence}`).toBe(true);
      expect(c.author.trim().length, c.slug).toBeGreaterThan(0);
      expect(c.generation.trim().length, c.slug).toBeGreaterThan(0);
      expect(c.licenceUrl, c.slug).toMatch(
        /^https:\/\/creativecommons\.org\/|^https:\/\/commons\.wikimedia\.org\//,
      );
      expect(c.pageUrl, c.slug).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(c.thumbUrl, c.slug).toMatch(/^https:\/\/(upload|thumb)\.wikimedia\.org\//);
    }
  });

  it('never ship: no processed file exists for a candidate', () => {
    for (const c of candidates) {
      const onDisk = new URL(`../../../apps/web/public/vehicles/${c.slug}-640.webp`, import.meta.url);
      expect(existsSync(onDisk), c.slug).toBe(false);
    }
  });
});

describe('vehicle photo gaps', () => {
  const REASONS = new Set([
    'no_free_photo',
    'photo_quality',
    'people_overlap',
    'provenance_doubt',
    'wrong_model',
    'not_processed',
  ]);
  it('give a known reason code for every model without a photo', () => {
    for (const g of manifest.gaps) expect(REASONS.has(g.reason), `${g.slug}: ${g.reason}`).toBe(true);
  });
});
