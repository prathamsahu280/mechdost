/**
 * The real Motul folder (founder 2026-12-17), when it is on this machine: the same plan as the committed fixture, the
 * picture files exist and are each used once, and the base oil of a product is claimed only where the source description
 * states it. Skipped where the folder is not present (CI).
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { csvRows, planHindiLeftovers } from '../src/battery-import';
import { planMotulDir } from '../src/lube-import';
import { fixturePlan } from './fixtures/motul/plan';

const DIR = process.env.MOTUL_DIR ?? 'C:/Users/Lenovo/Desktop/autoparts/motul_lubricants';
const present = existsSync(`${DIR}/motul_products.csv`);

describe.skipIf(!present)('the real Motul folder', () => {
  const plan = present ? planMotulDir(DIR) : null;
  const fixture = fixturePlan();
  const products = present ? csvRows(readFileSync(`${DIR}/motul_products.csv`, 'utf8')) : [];

  it('plans the same products, packs and categories as the fixture (only the base oil comes from the descriptions)', () => {
    const strip = (p: {
      name: string;
      slug: string;
      status: string;
      category: { slug: string };
      variants: { sku: string; mrpPaise: number | null }[];
      photos: { file: string }[];
    }) => ({
      name: p.name,
      slug: p.slug,
      status: p.status,
      category: p.category.slug,
      packs: p.variants.map((v) => [v.sku, v.mrpPaise]),
      photos: p.photos.map((x) => x.file),
    });
    expect(plan?.products.map(strip)).toEqual(fixture.products.map(strip));
    expect(plan?.products).toHaveLength(92);
  });

  it('every planned picture exists, each is used by one product only, the 4 marked-wrong pages show none', () => {
    const files = plan?.products.flatMap((p) => p.photos.map((x) => x.file)) ?? [];
    expect(files).toHaveLength(110);
    expect(new Set(files).size).toBe(110);
    expect(files.every((f) => existsSync(`${DIR}/${f}`))).toBe(true);
    const wrong = products.filter((r) => (r['Picture note'] ?? '').includes('Wrong product in photo'));
    expect(wrong).toHaveLength(4);
    for (const w of wrong) {
      const owner = plan?.products.find((p) =>
        (p.spec.motulProductIds as string[]).includes(w['Product ID'] ?? ''),
      );
      // Agri Turbo 15W-40 has the same bytes as the wrong Agri Plus file, but its own file is the one used.
      expect(owner?.photos.map((x) => x.file) ?? []).not.toContain(w['Picture file']);
    }
  });

  it('the base oil is stated for 38 products, each by its description, and for no others', () => {
    const stated = plan?.products.filter((p) => p.spec.baseType !== undefined) ?? [];
    expect(stated).toHaveLength(38);
    for (const p of stated) {
      const page = products.find((r) => (p.spec.motulProductIds as string[]).includes(r['Product ID'] ?? ''));
      const d = page?.Description ?? '';
      const word = {
        mineral: /mineral/i,
        semi_synthetic: /technosynth|semi[\s-]*synthetic/i,
        synthetic: /synthetic/i,
      }[p.spec.baseType as 'mineral' | 'semi_synthetic' | 'synthetic'];
      expect(word.test(d), `${p.name}: ${d.slice(0, 80)}`).toBe(true);
    }
    expect(plan?.products.find((p) => p.name === 'Motul 300V 4T 10W-40')?.spec.baseType).toBeUndefined();
  });

  it('has no Hindi text with stray English', () => {
    expect(planHindiLeftovers(plan ?? fixture)).toEqual([]);
  });
});
