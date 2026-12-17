import type { NetQuantity } from '@mechdost/shared/product-attributes';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { cleanSpecText, pictureExistsIn, readCsvFile, type CsvRow } from '../battery-import';
import { readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { planLubeItems, type LubeBrand } from './build';
import { mergePacks, pictureHashIn } from './adapter';
import { ALLOWED_LATIN } from './hindi-allowed';
import { MOTUL_BRAND_HI, motulNameHi } from './motul-hindi';
import {
  MOTUL_FAMILIES,
  MOTUL_KEPT_APART,
  MOTUL_MERGES,
  MOTUL_NAMES,
  MOTUL_NOT_AUTOMOTIVE,
  MOTUL_PHOTO_REMARKS,
  MOTUL_RULES_BY_ID,
  MOTUL_TYPE_BY_FAMILY,
  MOTUL_UNCLEAR_PACKS,
  type MotulRule,
} from './motul-rules';
import { MOTUL_TEXTS } from './motul-texts';
import { canonicalPack, cleanLubeName, titleLubeName } from './text';
import type { DraftReason, LubeCheck, LubeItem, LubePack, LubePlan, SkippedRow } from './types';

/**
 * Motul plan (founder 2026-12-17, runbook `catalogue-import.md` "Motul import"): the 100 product pages and 136 SKUs of
 * `motul_lubricants/` become one product per real product (pages that are the same product are merged), one pack per size,
 * the MRP from the price list where it matches, the maker's SKU as the pack SKU. The dealer price list file of the folder
 * is never read: this importer takes only `motul_products.csv`, `motul_pack_sizes.csv` and `pictures/`.
 *
 * Packs: a SKU with no readable size ("KIT", blank) is left out and reported; a pack above {@link MOTUL_MAX_PACK_ML} is a
 * bulk pack no customer orders and is left out (the siblings keep drums up to 210 L, so that is the line); a pack with no MRP
 * stays at price on request, like the siblings'. A product with no usable pack, contradicting packs or no clean photo is a
 * draft with the reason; nothing is guessed.
 */
export const MOTUL_BRAND: LubeBrand = { slug: 'motul', name: 'Motul', nameHi: MOTUL_BRAND_HI };

/** The largest pack kept (BPCL's 210 L drum is the largest the sibling importers keep); a bigger pack is left out. */
export const MOTUL_MAX_PACK_ML = 210_000;

const ACRONYMS = new Set([
  'GP',
  'SUV',
  'CVTF',
  'DCTF',
  'DS',
  'APP',
  'RBF',
  'LHM',
  'LD',
  'MC',
  'EZ',
  'LE',
  'FL',
]);

/** Oil categories: their HSN and GST are the siblings'; every other category is a proposal the founder confirms. */
const LUBRICANT_CATEGORIES: ReadonlySet<string> = new Set([
  'car-engine-oil',
  'motorcycle-oil',
  'diesel-engine-oil',
  'heavy-duty-oils',
  'gear-oils',
  'tractor-agri-oils',
  'greases',
  'coolants',
  'brake-fluid-fork-oil',
]);

/** "MOTUL 7100 4T 10W30" -> "Motul 7100 4T 10W-30"; never "Motul Motul". */
export function motulName(raw: string): string {
  const titled = titleLubeName(raw)
    .split(' ')
    .map((token) =>
      token.replace(/[A-Za-z]+/g, (run) => (ACRONYMS.has(run.toUpperCase()) ? run.toUpperCase() : run)),
    )
    .join(' ')
    .replace(/ And /g, ' and ');
  return `Motul ${titled.replace(/^Motul\s+/i, '')}`;
}

const RANGE_TYPES: Readonly<Record<string, VehicleType>> = { Car: '4W', 'Motorcycle and scooter': '2W' };

/** The vehicle types a "Range" states ("Car, Motorcycle and scooter" -> 4W, 2W); trucks, buses and farm give none. */
export function rangeVehicleTypes(range: string): VehicleType[] {
  const out: VehicleType[] = [];
  for (const part of range.split(/,\s*/)) {
    const t = RANGE_TYPES[part.trim()];
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

/** The category rule of a page: the hand table, else by the page's own category, range and name. Unknown pages throw. */
export function motulRule(row: CsvRow, name: string): MotulRule {
  const own = MOTUL_RULES_BY_ID[row['Product ID'] ?? ''];
  if (own) return own;
  const cat = row.Category ?? '';
  const range = row.Range ?? '';
  const fail = () =>
    new Error(`Motul "${name}" (${row['Product ID'] ?? ''}): no category rule for "${cat}" / "${range}"`);
  if (cat.includes('Engine Lubricants')) {
    if (/\bAgri\b/i.test(name)) return { category: 'tractor-agri-oils' };
    if (/\bTekma\b/i.test(name)) return { category: 'heavy-duty-oils' };
    if (range === 'Motorcycle and scooter') return { category: 'motorcycle-oil' };
    if (range === 'Car') return { category: 'car-engine-oil' };
    throw fail();
  }
  if (cat === 'Transmission Fluids') return { category: 'gear-oils' };
  if (cat === 'Brake Fluids' || cat === 'Shock & Fork Lubricants')
    return { category: 'brake-fluid-fork-oil' };
  if (cat === 'Coolants & Antifreezes') return { category: 'coolants' };
  throw fail();
}

const baseTypeOf = (description: string): string | null => {
  if (/100%\s*synthetic|fully synthetic/i.test(description)) return 'synthetic';
  if (/technosynth|semi[\s-]*synthetic/i.test(description)) return 'semi_synthetic';
  if (/\bmineral\b/i.test(description)) return 'mineral';
  return null;
};

/** "0.150L" -> 150 ml; "PCE" -> one piece; "" and "KIT" -> null (no size). */
function motulPack(sizeText: string): { label: string; net: NetQuantity } | null {
  const text = sizeText.trim();
  if (/^PCE$/i.test(text)) return { label: '1 pc', net: { qty: 1, unit: 'piece' } };
  return canonicalPack(text);
}

const inPaise = (rupees: string): number | null => {
  const t = rupees.trim();
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : null;
};

export interface MotulPlanInput {
  products: readonly CsvRow[];
  packs: readonly CsvRow[];
  /** Every picture of the folder, as paths relative to it (the gallery photos are found by their names). */
  pictureFiles?: readonly string[];
  pictureExists?: (file: string) => boolean;
  pictureHash?: (file: string) => string | null;
}

export interface MotulPlan extends LubePlan {
  merged: { slug: string; name: string; ids: string[]; why: string }[];
  droppedPacks: { slug: string; name: string; sku: string; size: string; reason: string }[];
  /** Products with no photo or a photo that is not used, with the reason in words. */
  photoProblems: { slug: string; name: string; reason: DraftReason | 'none'; detail: string }[];
}

interface Group {
  ids: string[];
  rows: CsvRow[];
  why: string | null;
  name?: string;
}

const dirOf = (file: string) => posix.dirname(file);
const stemOf = (file: string) => posix.basename(file).replace(/\.[^.]+$/, '');

export function planMotul(input: MotulPlanInput): MotulPlan {
  const exists = input.pictureExists ?? (() => true);
  const hashOf = input.pictureHash;
  const allFiles = input.pictureFiles ?? [];
  const skipped: SkippedRow[] = [];
  const checks: LubeCheck[] = [];
  const droppedPacks: MotulPlan['droppedPacks'] = [];
  const merged: MotulPlan['merged'] = [];
  const photoProblems: MotulPlan['photoProblems'] = [];
  const byId = new Map<string, { row: CsvRow; sourceRow: number }>();
  input.products.forEach((row, i) => byId.set(row['Product ID'] ?? '', { row, sourceRow: i + 2 }));

  // 1. Left out, then groups (merged pages) in source order.
  const groups: Group[] = [];
  const taken = new Set<string>();
  const mergeOf = new Map(MOTUL_MERGES.flatMap((m) => m.ids.map((id) => [id, m] as const)));
  for (const row of input.products) {
    const id = row['Product ID'] ?? '';
    if (taken.has(id)) continue;
    const reason = MOTUL_NOT_AUTOMOTIVE[id];
    if (reason !== undefined) {
      taken.add(id);
      skipped.push({
        sourceRow: byId.get(id)?.sourceRow ?? 0,
        name: motulName(cleanLubeName(row.Product ?? '')),
        listedRange: row.Range ?? '',
        listedCategory: row.Category ?? '',
        reason: 'not_automotive',
        detail: reason,
      });
      continue;
    }
    const merge = mergeOf.get(id);
    const ids = merge ? merge.ids.filter((x) => byId.has(x)) : [id];
    for (const x of ids) taken.add(x);
    groups.push({
      ids,
      rows: ids.flatMap((x) => {
        const page = byId.get(x);
        return page ? [page.row] : [];
      }),
      why: merge && ids.length > 1 ? merge.why : null,
      name: merge?.name,
    });
  }

  // Skipped pages' pictures count as "also used by a product that is not imported" (generic photos).
  const skippedFiles = new Set(
    Object.keys(MOTUL_NOT_AUTOMOTIVE).flatMap((id) => {
      const file = byId.get(id)?.row['Picture file'];
      return file ? [file] : [];
    }),
  );
  // 2. Which picture file belongs to which products: by bytes. A picture on two products is a generic photo (checked by eye).
  const wrongNote = (r: CsvRow) => /Wrong product in photo/i.test(r['Picture note'] ?? '');
  const usable = (r: CsvRow) => (r['Picture file'] ?? '') !== '' && !wrongNote(r);
  const owners = new Map<string, Set<number>>();
  const keyOfFile = (file: string) => hashOf?.(file) ?? file;
  groups.forEach((g, gi) => {
    for (const r of g.rows)
      if (usable(r)) {
        const k = keyOfFile(r['Picture file'] ?? '');
        owners.set(k, (owners.get(k) ?? new Set()).add(gi));
      }
  });
  for (const f of skippedFiles) {
    const k = keyOfFile(f);
    owners.set(k, (owners.get(k) ?? new Set()).add(-1));
  }

  const items: LubeItem[] = [];
  groups.forEach((g) => {
    const primary = g.rows[0];
    if (!primary) return;
    const id = g.ids[0] ?? '';
    const sourceRow = byId.get(id)?.sourceRow ?? 0;
    const named = g.name ?? MOTUL_NAMES[id]?.name;
    const name = named ?? motulName(cleanLubeName(primary.Product ?? ''));
    const note = (text: string) => checks.push({ slug: '', name, note: text });
    if (MOTUL_NAMES[id] && g.name === undefined)
      note(`Name: ${MOTUL_NAMES[id].why} (page name "${primary.Product ?? ''}").`);
    if (g.why) {
      note(`Merged pages ${g.ids.join(' + ')}: ${g.why}`);
      merged.push({ slug: '', name, ids: g.ids, why: g.why });
    }
    const kept = MOTUL_KEPT_APART[id];
    if (kept) note(kept);

    const rule = motulRule(primary, name);
    const rangeTypes = rangeVehicleTypes(primary.Range ?? '');
    const vehicleTypes = rule.vehicleTypes ?? rangeTypes;
    const family = MOTUL_FAMILIES.find(([re]) => re.test(name))?.[1];
    const text = family ? MOTUL_TEXTS[family] : undefined;
    if (!text) throw new Error(`Motul "${name}": no text family`);

    // What the product is: scooter oils (JASO MB, or Motul's page names scooters only) and motorcycle oils are told apart;
    // an MA or MA2 wet-clutch oil never says scooter, an MB oil never says motorcycle.
    const bike = rule.category === 'motorcycle-oil';
    const scooter =
      bike && (/JASO MB/i.test(primary.Standards ?? '') || (primary['Used for'] ?? '').trim() === 'Scooter');
    const familyType = family ? MOTUL_TYPE_BY_FAMILY[family] : undefined;
    const kind: { en?: string; hi?: string; summary?: { en: string; hi: string } } = bike
      ? scooter
        ? { en: 'scooter engine oil', hi: 'स्कूटर इंजन ऑयल', summary: { en: 'Scooter oil', hi: 'स्कूटर ऑयल' } }
        : { en: 'motorcycle engine oil', hi: 'मोटरसाइकिल इंजन ऑयल' }
      : { en: rule.typeEn ?? familyType?.en, hi: rule.typeHi ?? familyType?.hi };
    // The category's own words are too general for these ("Brake fluid and fork oil", "Car engine oil" on a three-wheeler oil).
    if (
      kind.en !== undefined &&
      kind.hi !== undefined &&
      (rule.category === 'brake-fluid-fork-oil' ||
        (rule.category === 'car-engine-oil' && vehicleTypes.includes('3W')))
    )
      kind.summary = { en: kind.en.charAt(0).toUpperCase() + kind.en.slice(1), hi: kind.hi };

    // Packs: this group's SKUs.
    const ids = new Set(g.ids);
    const packRows = input.packs.filter((p) => ids.has(p['Product ID'] ?? ''));
    const kept2: LubePack[] = [];
    const skuOf = new Map<string, string[]>();
    let bulkDropped = 0;
    for (const p of packRows) {
      const sku = (p.SKU ?? '').trim();
      const size = (p['Pack size'] ?? '').trim();
      const canon = motulPack(size);
      const drop = (reason: string) => droppedPacks.push({ slug: '', name, sku, size, reason });
      if (!canon) {
        drop(
          size === '' || /^kit$/i.test(size)
            ? `the site gives no pack size${size === '' ? '' : ` ("${size}")`}`
            : `"${size}" is not a size`,
        );
        continue;
      }
      if (canon.net.unit !== 'piece' && canon.net.qty > MOTUL_MAX_PACK_ML) {
        bulkDropped += 1;
        drop(
          `bulk pack of ${canon.label}: larger than ${String(MOTUL_MAX_PACK_ML / 1000)} L, the largest pack the sibling importers keep`,
        );
        continue;
      }
      const ean = (p['EAN barcode'] ?? '').trim();
      kept2.push({
        label: canon.label,
        net: canon.net,
        mrpPaise: inPaise(p['MRP (Rs)'] ?? ''),
        sourceText: size,
        sku: `MOTUL-${sku}`,
        barcode: /^\d{13}$/.test(ean) ? ean : null,
      });
      skuOf.set(canon.label, [...(skuOf.get(canon.label) ?? []), `MOTUL-${sku}`]);
    }
    const packs = mergePacks(kept2, note);
    const otherSkus: Record<string, string[]> = {};
    for (const [label, list] of skuOf) {
      const first = packs.find((x) => x.label === label)?.sku;
      const rest = list.filter((s) => s !== first);
      if (rest.length > 0) {
        otherSkus[label] = rest;
        note(
          `Pack ${label}: ${String(list.length)} Motul SKUs for the same size; ${first ?? ''} is the pack, the others (${rest.join(', ')}) are kept in the private source data.`,
        );
      }
    }
    if (packs.some((x) => x.mrpPaise === null))
      note(
        `Packs with no MRP (${packs
          .filter((x) => x.mrpPaise === null)
          .map((x) => x.label)
          .join(
            ', ',
          )}): ${packRows.find((p) => inPaise(p['MRP (Rs)'] ?? '') === null)?.['Price note'] ?? 'not in the price list'}; shown as price on request.`,
      );

    // Photos.
    const files = g.rows.flatMap((r) => (usable(r) ? [r['Picture file'] ?? ''] : []));
    let photoFile: string | null = null;
    let photoReason: DraftReason | null = null;
    let detail = '';
    const wrong = g.rows.filter(wrongNote);
    const first = files[0];
    if (first === undefined) {
      if (wrong.length > 0) {
        photoReason = 'photo_of_another_product';
        detail =
          `Motul's own page shows another product's pack: ${wrong[0]?.['Data checks'] ?? 'Wrong product in photo'}`.replace(
            /�/g,
            "'",
          );
      } else {
        photoReason = 'no_photo_on_site';
        detail = 'The page has no picture.';
      }
    } else if ((owners.get(keyOfFile(first))?.size ?? 1) > 1) {
      photoReason = 'generic_photo_only';
      detail =
        'The same picture is on another product page (a plain red can with no product name); not a product photo.';
    } else if (!exists(first)) {
      photoReason = 'no_photo_file';
      detail = 'The picture file is missing from the folder.';
    } else photoFile = first;

    // Gallery: files named "<main> - N" in the same folder, plus the other merged pages' own pictures.
    const extra: string[] = [];
    if (photoFile !== null) {
      const seen = new Set([keyOfFile(photoFile)]);
      const galleryOf = (f: string) =>
        allFiles.filter(
          (a) =>
            dirOf(a) === dirOf(f) &&
            stemOf(a).startsWith(`${stemOf(f)} - `) &&
            /^\d+$/.test(stemOf(a).slice(stemOf(f).length + 3)),
        );
      for (const c of files.flatMap((f) => [f, ...galleryOf(f)])) {
        const k = keyOfFile(c);
        if (c === photoFile || seen.has(k) || !exists(c) || (owners.get(k)?.size ?? 1) > 1) continue;
        seen.add(k);
        extra.push(c);
      }
    }
    for (const rid of g.ids) {
      const remark = MOTUL_PHOTO_REMARKS[rid];
      if (remark && photoFile !== null) note(`Photo: ${remark}`);
    }

    // Draft decisions: packs first, then the photo.
    let draftReason: DraftReason | null = photoReason;
    const unclear = MOTUL_UNCLEAR_PACKS[id];
    if (packs.length === 0) {
      draftReason = bulkDropped > 0 ? 'bulk_only' : 'no_usable_pack';
      note(
        `Draft: no pack a customer can order (${draftReason === 'bulk_only' ? 'only bulk packs' : 'no pack with a readable size'}).`,
      );
    } else if (unclear) {
      draftReason = 'unclear_packs';
      note(`Draft: ${unclear}`);
    }
    if (photoReason !== null && draftReason !== photoReason) note(`Photo not used: ${detail}`);
    if (photoReason !== null) {
      photoProblems.push({ slug: '', name, reason: photoReason, detail });
      if (draftReason === photoReason) note(`Draft: ${detail}`);
    }

    const description = g.rows.map((r) => r.Description ?? '').find((d) => d !== '') ?? '';
    const usedFor = (primary['Used for'] ?? '')
      .split(/,\s*/)
      .map((x) => x.trim())
      .filter((x) => x !== '');
    const standards = cleanSpecText(primary.Standards ?? '').replace(/;\s*/g, ', ');
    const extraSpec: Record<string, unknown> = { maker: 'Motul', motulProductIds: g.ids };
    // An MA or MA2 wet-clutch oil is not listed for scooters here even if the page does (scooters need JASO MB).
    const usedForShown = bike && !scooter ? usedFor.filter((u) => u !== 'Scooter') : usedFor;
    if (usedForShown.length > 0) extraSpec.usedFor = usedForShown;
    if ((primary['Engine type'] ?? '') !== '') extraSpec.engineType = primary['Engine type'];
    if (Object.keys(otherSkus).length > 0) extraSpec.otherSkus = otherSkus;
    if (!LUBRICANT_CATEGORIES.has(rule.category) || rule.hsn !== undefined)
      extraSpec.hsnStatus = 'proposed_needs_confirmation';
    extraSpec.rangeListed = primary.Range ?? '';

    items.push({
      sourceRows: g.ids.map((x) => byId.get(x)?.sourceRow ?? sourceRow),
      listedRange: primary.Range ?? '',
      listedCategory: cleanSpecText(primary.Category ?? ''),
      name,
      nameHi: motulNameHi(name),
      category: rule.category,
      vehicleTypes,
      typeEn: kind.en,
      typeHi: kind.hi,
      summaryLabel: kind.summary,
      hsn: rule.hsn,
      grade:
        (primary.Viscosity ?? '') !== ''
          ? (primary.Viscosity ?? null)
          : (/\bDOT \d(?:\.\d)?\b/.exec(name)?.[0] ?? null),
      specsMet: standards,
      application: null,
      shortDescription: text.short,
      features: text.features ?? [],
      packs,
      photoFile,
      extraPhotoFiles: extra,
      baseType: baseTypeOf(description),
      draftReason,
      photoSharedBy: 1,
      properties: {},
      sourceDocs: {
        productPage: (primary['Product page'] ?? '').trim(),
        dataSheetUrl: '',
        pictureUrl: '',
      },
      extraSpec,
      checks: [],
    });
  });

  // Live products first, so a draft twin with the same name gets the numbered slug, never the live product.
  items.sort((a, b) => Number(a.draftReason !== null) - Number(b.draftReason !== null));
  const plan = planLubeItems(items, {
    brand: MOTUL_BRAND,
    source: 'motul',
    skipped,
    checks,
    untranslated: [],
    allowedWords: ALLOWED_LATIN,
  });
  // The slugs exist only after planning: fill them into the notes by name.
  const slugOfName = new Map(plan.products.map((p) => [p.name, p.slug] as const));
  for (const c of plan.checks) if (c.slug === '') c.slug = slugOfName.get(c.name) ?? '';
  for (const d of droppedPacks) d.slug = slugOfName.get(d.name) ?? '';
  for (const m of merged) m.slug = slugOfName.get(m.name) ?? '';
  for (const p of photoProblems) p.slug = slugOfName.get(p.name) ?? '';
  return { ...plan, merged, droppedPacks, photoProblems };
}

/** All picture files under `pictures/`, relative to the folder with forward slashes. */
export function listPictures(dir: string): string[] {
  const out: string[] = [];
  const walk = (rel: string) => {
    for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const p = posix.join(rel, entry.name);
      if (entry.isDirectory()) walk(p);
      else out.push(p);
    }
  };
  walk('pictures');
  return out.sort();
}

/** The motul_lubricants folder: the two CSVs and `pictures/`. The dealer price list in the folder is never opened. */
export function planMotulDir(dir: string): MotulPlan {
  return planMotul({
    products: readCsvFile(dir, 'motul_products.csv'),
    packs: readCsvFile(dir, 'motul_pack_sizes.csv'),
    pictureFiles: listPictures(dir),
    pictureExists: pictureExistsIn(dir),
    pictureHash: pictureHashIn(dir),
  });
}
