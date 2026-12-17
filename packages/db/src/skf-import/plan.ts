import { slugify } from '@mechdost/shared/catalogue-import';
import {
  mfrPart,
  planHindiLeftovers,
  type BatteryPlan,
  type PlannedProduct,
  type PlannedVariant,
  type ReportRow,
} from '../battery-import';
import { FITTING_ENDS, fittingEndsSummary, fittingEndsText } from './fitting-ends';
import { latinWordsOf, partTextHi, vehicleHi } from './hindi';
import { hsnOf, kindOf, SKF_CATEGORIES, typeLabel, type SkfKind } from './kinds';
import type { SkfFileRead, SkfProblem, SkfRow } from './read';
import {
  fitOf,
  segmentOf,
  splitMakes,
  VehicleIndex,
  type CatalogueVehicles,
  type FitLine,
  type UnmatchedReason,
} from './vehicles';

/**
 * SKF parts plan (founder 2026-12-17; runbook `catalogue-import.md` "SKF import"): the pure step that turns the rows of
 * the SKF price-list CSV into what the database should hold: one product per part number with one pack, the MRP, the
 * part number (searchable with and without the space), English and Hindi texts, the printed vehicle list, and the
 * models that match the vehicle catalogue exactly. "Selling Price" is kept in the private `spec.skfPrice` and becomes an
 * admin price only behind `--prices on`. Nothing is guessed: a row, type, price or model that cannot be read or matched is
 * reported, not imported or not claimed. No I/O here.
 */
export const BRAND = { slug: 'skf', name: 'SKF' } as const;

export interface SkfConflict {
  partNo: string;
  field: 'type' | 'application' | 'mrp' | 'selling_price';
  values: { value: string; where: string }[];
}

export type SkfPriceIssueCode = 'ABOVE_MRP' | 'NO_MRP' | 'UNDER_40_PERCENT' | 'TWO_PRICES';

export interface SkfPriceIssue {
  partNo: string;
  code: SkfPriceIssueCode;
  message: string;
  /** true = the price is not set (above the MRP, no MRP, or two prices); false = set but worth a look. */
  blocked: boolean;
}

export interface SkfPriceRow {
  sku: string;
  partNo: string;
  mrpPaise: number;
  sellingPaise: number;
}

export interface SkfPlan extends BatteryPlan {
  file: string;
  problems: SkfProblem[];
  conflicts: SkfConflict[];
  /** Types with no category rule: the parts are not imported. */
  unmappedTypes: { type: string; parts: string[] }[];
  unmatchedModels: { partNo: string; label: string; reason: UnmatchedReason }[];
  /** Source rows beyond the first of a part number (same data, more vehicles). */
  mergedRows: number;
  /** Selling prices that may be set as admin prices (`--prices on`). */
  priceRows: SkfPriceRow[];
  priceIssues: SkfPriceIssue[];
  /** Words of Hindi texts with no dictionary entry (the product is still planned). */
  missingWords: string[];
  hsnByKind: Record<string, string[]>;
  /** Parts left out on request (`--hold`). */
  held: { partNo: string; type: string }[];
  /** Held numbers that are not in the file. */
  holdNotFound: string[];
}

export interface SkfPlanInput {
  file: SkfFileRead;
  vehicles: CatalogueVehicles;
  /** Part numbers (with or without the space) to leave out and report: a part held back until it is confirmed. */
  hold?: readonly string[];
}

const alnum = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');
const lc = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
const rupees = (paise: number) => String(paise / 100);
const unique = <T>(list: readonly T[]) => [...new Set(list)];

interface Group {
  key: string;
  rows: SkfRow[];
}

export function planSkf(input: SkfPlanInput): SkfPlan {
  const { file } = input;
  const index = new VehicleIndex(input.vehicles);
  const groups = new Map<string, Group>();
  for (const r of file.rows) {
    const key = alnum(r.partNo);
    const g = groups.get(key) ?? { key, rows: [] };
    g.rows.push(r);
    groups.set(key, g);
  }

  const vehicleWords = new Set(['skf']);
  const plan: SkfPlan = {
    file: file.file,
    products: [],
    rows: [],
    untranslated: [],
    vehicleWords,
    slugCollisions: 0,
    skuCollisions: 0,
    orphanFitment: 0,
    problems: [...file.problems],
    conflicts: [],
    unmappedTypes: [],
    unmatchedModels: [],
    mergedRows: 0,
    priceRows: [],
    priceIssues: [],
    missingWords: [],
    hsnByKind: {},
    held: [],
    holdNotFound: [],
  };
  const hold = new Set((input.hold ?? []).map(alnum));
  const slugs = new Set<string>();
  const unmapped = new Map<string, string[]>();
  const missing = new Set<string>();

  for (const g of groups.values()) {
    const first = g.rows[0];
    if (!first) continue;
    const partNo = first.partNo;
    if (hold.has(g.key)) {
      plan.held.push({ partNo, type: first.type });
      hold.delete(g.key);
      continue;
    }
    const where = (r: SkfRow) => `${r.file} record ${String(r.record)}`;

    // The same part must agree on its type, contents and prices; only the vehicles may differ.
    const check = (
      field: SkfConflict['field'],
      pick: (r: SkfRow) => string | null,
      same: (v: string) => string,
    ): boolean => {
      const seen = new Map<string, { value: string; where: string }[]>();
      for (const r of g.rows) {
        const v = pick(r);
        if (v === null || v === '') continue;
        const k = same(v);
        seen.set(k, [...(seen.get(k) ?? []), { value: v, where: where(r) }]);
      }
      if (seen.size <= 1) return false;
      plan.conflicts.push({
        partNo,
        field,
        values: [...seen.values()].map((v) => v[0] ?? { value: '', where: '' }),
      });
      return true;
    };
    const conflicted = [
      check('type', (r) => r.type, lc),
      check('application', (r) => r.application, lc),
      check('mrp', (r) => (r.mrpPaise === null ? null : rupees(r.mrpPaise)), String),
      check('selling_price', (r) => (r.sellingPaise === null ? null : rupees(r.sellingPaise)), String),
    ].some(Boolean);
    if (conflicted) {
      if (
        plan.conflicts.some((c) => c.partNo === partNo && (c.field === 'mrp' || c.field === 'selling_price'))
      )
        plan.priceIssues.push({
          partNo,
          code: 'TWO_PRICES',
          message: 'The same part has two different prices in the list; it is not imported',
          blocked: true,
        });
      continue;
    }

    const type = first.type;
    const kind: SkfKind | null = kindOf(type);
    if (!kind) {
      unmapped.set(type, [...(unmapped.get(type) ?? []), partNo]);
      continue;
    }
    plan.mergedRows += g.rows.length - 1;
    const label = typeLabel(type);
    const application = g.rows.map((r) => r.application).find((a) => a !== '') ?? '';
    const mrpPaise = g.rows.map((r) => r.mrpPaise).find((m) => m !== null) ?? null;
    const sellingPaise = g.rows.map((r) => r.sellingPaise).find((m) => m !== null) ?? null;
    const segments = new Set(g.rows.flatMap((r) => segmentOf(r.segment) ?? []));
    const vehicleTypes = (['2W', '3W', '4W'] as const).filter((s) => segments.has(s));

    // Vehicles: what is printed (per make text), what matches the catalogue exactly, what does not.
    const printed = new Map<string, string[]>();
    const fitment: FitLine[] = [];
    const unmatched: { label: string; reason: UnmatchedReason }[] = [];
    for (const r of g.rows) {
      const fit = fitOf(index, r);
      if (r.make !== '' || fit.models.length > 0) {
        const makeKey = r.make;
        printed.set(makeKey, unique([...(printed.get(makeKey) ?? []), ...fit.models.map((m) => m.label)]));
      }
      for (const f of fit.fitment)
        if (!fitment.some((x) => x.make === f.make && x.model === f.model && x.vehicleType === f.vehicleType))
          fitment.push(f);
      for (const u of fit.unmatched) if (!unmatched.some((x) => x.label === u.label)) unmatched.push(u);
    }
    for (const u of unmatched) plan.unmatchedModels.push({ partNo, ...u });
    const printedList = [...printed.entries()].map(([make, models]) => ({ make, models }));
    for (const p of printedList)
      for (const w of [...latinWordsOf(p.make), ...p.models.flatMap(latinWordsOf)]) vehicleWords.add(w);
    for (const w of latinWordsOf(partNo)) vehicleWords.add(w);

    const miss = new Set<string>();
    const labelHi = partTextHi(label, miss);
    const applicationHi = application === '' ? '' : partTextHi(application, miss);
    for (const w of miss) missing.add(w);

    // Texts.
    const compat = printedList
      .map((p) => `${p.make}${p.make !== '' && p.models.length > 0 ? ': ' : ''}${p.models.join(', ')}`)
      .filter((t) => t !== '')
      .join('; ');
    const compatHi = printedList
      .map((p) => {
        const make = p.make
          .split(/\s*\/\s*/)
          .map((m) => vehicleHi(m))
          .join(' / ');
        return `${make}${p.make !== '' && p.models.length > 0 ? ': ' : ''}${p.models.map((m) => vehicleHi(m)).join(', ')}`;
      })
      .filter((t) => t !== '')
      .join('; ');
    const makes = unique(printedList.map((p) => lc(p.make)).filter((m) => m !== ''));
    const allModels = printedList.flatMap((p) => p.models);
    // One make only: a list of makes ("Hero / Honda / TVS") does not say which model belongs to which make, so no "for" clause.
    const single =
      makes.length === 1 && splitMakes(printedList[0]?.make ?? '').length === 1 && allModels.length > 0
        ? printedList[0]
        : undefined;
    const shown = single ? single.models.slice(0, 3) : [];
    const more = single !== undefined && single.models.length > 3;
    const forEn = single ? ` for ${single.make} ${shown.join(', ')}${more ? ' and more' : ''}` : '';
    const forHi = single
      ? ` ${vehicleHi(single.make)} ${shown.map((m) => vehicleHi(m)).join(', ')}${more ? ' और अन्य' : ''} के लिए`
      : '';
    const headEn = `SKF ${label} ${partNo}`;
    const headHi = `SKF ${labelHi} ${partNo}`;
    const name = `${headEn}${forEn}`;
    const nameHi = `${headHi}${forHi}`;

    const ends = FITTING_ENDS[g.key];
    const endsEn = ends ? fittingEndsText(ends, false) : '';
    const endsHi = ends ? fittingEndsText(ends, true) : '';
    // Customer-facing contents (a part with fitting ends may replace SKF's printed wording; the printed text stays private).
    const contentsEn = ends?.contents?.en ?? application;
    const contentsHi = ends?.contents?.hi ?? applicationHi;
    const endsLineEn = ends ? [`Fitting end, from SKF's price list: ${endsEn}.`] : [];
    const endsLineHi = ends ? [`SKF की सूची के अनुसार कौन-सा सिरा: ${endsHi}।`] : [];
    // Where SKF says which end a part fits, the Front / Rear lines come first (a wrong-end fitting is a brake safety matter).
    const descEn = [
      `${headEn}: part number ${partNo}.`,
      ...endsLineEn,
      ...(contentsEn !== '' ? [`Contents: ${contentsEn}.`] : []),
      ...(compat !== '' ? [`Listed by SKF for: ${compat}.`] : []),
      'Check the part number against your old part before ordering.',
    ];
    const descHi = [
      `${headHi}: पार्ट नंबर ${partNo}।`,
      ...endsLineHi,
      ...(contentsHi !== '' ? [`इसमें: ${contentsHi}।`] : []),
      ...(compatHi !== '' ? [`SKF की सूची के अनुसार: ${compatHi}।`] : []),
      'ऑर्डर से पहले पार्ट नंबर अपने पुराने पार्ट से मिला लें।',
    ];
    const hl: [string, string][] = [
      [`Part number: ${partNo}`, `पार्ट नंबर: ${partNo}`],
      [`Type: ${label}`, `प्रकार: ${labelHi}`],
    ];
    if (contentsEn !== '') hl.push([`Contents: ${contentsEn}`, `इसमें: ${contentsHi}`]);
    if (single)
      hl.push([
        `Listed for: ${single.make} ${shown.join(', ')}${more ? ' and more' : ''}`,
        `इनके लिए: ${vehicleHi(single.make)} ${shown.map((m) => vehicleHi(m)).join(', ')}${more ? ' और अन्य' : ''}`,
      ]);
    if (ends) {
      for (const w of [...ends.front, ...ends.rear, ...ends.both].flatMap(latinWordsOf)) vehicleWords.add(w);
      hl.unshift([endsEn, endsHi]);
    }
    const bearingNumbers =
      kind === 'wheelBearings' || kind === 'engineBearings'
        ? unique(application.match(/\b\d{4,5}(?:-[A-Z0-9]+)?\b/g) ?? [])
        : [];

    // SKU, slug, HSN.
    let sku = `SKF-${g.key}`;
    if (plan.products.some((p) => p.variant.sku === sku)) {
      plan.skuCollisions += 1;
      sku = `${sku}-${String(first.record)}`;
    }
    let slug = slugify(`skf ${label} ${partNo}`);
    if (slugs.has(slug)) {
      plan.slugCollisions += 1;
      let n = 2;
      while (slugs.has(`${slug}-${String(n)}`)) n += 1;
      slug = `${slug}-${String(n)}`;
    }
    slugs.add(slug);
    const hsn = hsnOf(kind, segments);
    plan.hsnByKind[`${kind} -> ${hsn}`] = [...(plan.hsnByKind[`${kind} -> ${hsn}`] ?? []), partNo];

    // Prices: the selling price is kept; it is set only behind --prices on.
    if (sellingPaise !== null) {
      if (mrpPaise === null)
        plan.priceIssues.push({
          partNo,
          code: 'NO_MRP',
          message: 'A selling price but no MRP: the price is not set',
          blocked: true,
        });
      else if (sellingPaise > mrpPaise)
        plan.priceIssues.push({
          partNo,
          code: 'ABOVE_MRP',
          message: `Selling price ${rupees(sellingPaise)} is above the MRP ${rupees(mrpPaise)}: the price is not set`,
          blocked: true,
        });
      else {
        plan.priceRows.push({ sku, partNo, mrpPaise, sellingPaise });
        if (sellingPaise * 100 < mrpPaise * 40)
          plan.priceIssues.push({
            partNo,
            code: 'UNDER_40_PERCENT',
            message: `Selling price ${rupees(sellingPaise)} is under 40% of the MRP ${rupees(mrpPaise)}`,
            blocked: false,
          });
      }
    }

    const spec: Record<string, unknown> = {
      source: 'skf',
      skfPartNo: partNo,
      partType: kind,
      typeAsPrinted: type,
      hsnStatus: 'proposed_needs_confirmation',
    };
    if (contentsEn !== '') spec.application = contentsEn;
    if (ends?.contents && application !== '') spec.printedApplication = application;
    if (bearingNumbers.length > 0) spec.bearingNumbers = bearingNumbers;
    if (segments.size > 0) spec.segments = [...segments];
    if (printedList.length > 0) spec.printedVehicles = printedList;
    if (fitment.length > 0) spec.fitment = fitment;
    if (unmatched.length > 0) spec.unmatchedModels = unmatched;
    if (ends) spec.fittingEnds = ends;
    if (sellingPaise !== null)
      spec.skfPrice = { sellingPaise, gstIncluded: true, status: 'founder_said_final_price' };

    const pack: PlannedVariant = {
      sku,
      model: partNo,
      mrpPaise,
      weightG: null,
      netQuantity: { qty: 1, unit: 'piece' },
      options: { model: partNo },
      barcode: null,
      partNumbers: [mfrPart(partNo)],
    };
    const twoWheelerOnly = segments.size > 0 && [...segments].every((s) => s === '2W');
    const range = twoWheelerOnly
      ? { slug: 'skf-two-wheeler-parts', name: 'SKF two-wheeler parts', nameHi: 'SKF दोपहिया पार्ट्स' }
      : { slug: 'skf-vehicle-parts', name: 'SKF vehicle parts', nameHi: 'SKF वाहन पार्ट्स' };
    const product: PlannedProduct = {
      sourceRow: first.record,
      productType: kind,
      slug,
      range,
      category: SKF_CATEGORIES[kind],
      name,
      nameHi,
      description: descEn.join('\n\n'),
      descriptionHi: descHi.join('\n\n'),
      specSummary: [partNo, contentsEn, ends ? fittingEndsSummary(ends, false) : '']
        .filter((x) => x !== '')
        .join(' · '),
      specSummaryHi: [partNo, contentsHi, ends ? fittingEndsSummary(ends, true) : '']
        .filter((x) => x !== '')
        .join(' · '),
      compatibility: compat === '' ? null : compat,
      compatibilityHi: compatHi === '' ? null : compatHi,
      highlights: hl.map((h) => h[0]),
      highlightsHi: hl.map((h) => h[1]),
      vehicleTypes,
      spec,
      warranty: null,
      hsn,
      gstRateBp: 1800,
      status: 'live',
      variants: [pack],
      variant: pack,
      partNumbers: pack.partNumbers,
      partNumber: mfrPart(partNo),
      photos: [],
      photo: null,
      fitmentCount: fitment.length,
    };
    plan.products.push(product);
    const row: ReportRow = {
      sourceRow: first.record,
      productType: type,
      range: range.name,
      model: partNo,
      name,
      slug,
      sku,
      category: SKF_CATEGORIES[kind].slug,
      mrpRupees: mrpPaise === null ? '' : rupees(mrpPaise),
      warrantyMonths: '',
      fitmentCount: fitment.length,
      photoFile: '',
      photoKind: 'model',
      status: 'live',
    };
    plan.rows.push(row);
  }

  plan.holdNotFound = (input.hold ?? []).filter((h) => hold.has(alnum(h)));
  plan.unmappedTypes = [...unmapped].map(([type, parts]) => ({ type, parts }));
  plan.missingWords = [...missing].sort();
  plan.untranslated = plan.missingWords.map(
    (w) => `no Hindi for the word "${w}" (packages/db/src/skf-import/hindi.ts)`,
  );
  return plan;
}

/** Hindi texts of the plan that still hold English words (hard rule 10; vehicle names, SKF and part prefixes may stay Latin). */
export const skfHindiLeftovers = planHindiLeftovers;
