import {
  archivedCsv,
  statusCsv,
  statusMarkdown,
  tally,
  type ArchivedRow,
  type ReportBrand,
  type RowResult,
  type ReportRow,
} from '../battery-import';
import type { SkfPlan } from './plan';

const inr = (paise: number) => `Rs ${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const BRAND: ReportBrand<SkfPlan> = {
  name: 'SKF',
  sourceNote: 'the SKF price-list CSV (founder, 2026-12-17)',
  stem: 'skf',
  sharedPictures: {
    heading: 'Products whose main picture is shared with other products',
    note: 'None: no SKF photo is used (SKF forbids reuse without written permission); every product shows the shop placeholder.',
  },
  extraSections: (plan) => [
    `### Held back, not imported: ${String(plan.held.length)}`,
    '',
    ...plan.held.map((h) => `- ${h.partNo} (${h.type})`),
    ...plan.holdNotFound.map((h) => `- ${h} was named to hold but is not in the file`),
    '',
    `### Rows not read: ${String(plan.problems.length)}`,
    '',
    ...plan.problems.map(
      (p) => `- ${p.file} record ${String(p.record)} (${p.code}): ${p.message}${p.raw ? ` [${p.raw}]` : ''}`,
    ),
    '',
    `### Conflicts, not imported: ${String(plan.conflicts.length)}`,
    '',
    ...plan.conflicts.map(
      (c) => `- ${c.partNo} (${c.field}): ${c.values.map((v) => `"${v.value}" at ${v.where}`).join(' vs ')}`,
    ),
    '',
    `### Types with no category, not imported: ${String(plan.unmappedTypes.length)}`,
    '',
    ...plan.unmappedTypes.map((t) => `- ${t.type}: ${t.parts.join(', ')}`),
    '',
    `### Vehicle models printed but not matched to the vehicle catalogue: ${String(plan.unmatchedModels.length)}`,
    '',
    'Shown to customers as printed, never as a fit line.',
    '',
    ...plan.unmatchedModels.map((u) => `- ${u.partNo}: ${u.label} (${u.reason})`),
    '',
    '### HSN proposed (needs confirmation)',
    '',
    ...Object.entries(plan.hsnByKind).map(([k, parts]) => `- ${k}: ${String(parts.length)} parts`),
    '',
    `### Price issues: ${String(plan.priceIssues.length)}`,
    '',
    ...plan.priceIssues.map((i) => `- ${i.partNo} (${i.code}${i.blocked ? ', not set' : ''}): ${i.message}`),
    '',
  ],
};

export function skfStatusCsv(rows: readonly ReportRow[], results?: ReadonlyMap<string, RowResult>): string {
  return statusCsv(rows, results);
}
export const skfArchivedCsv = (archived: readonly ArchivedRow[]) => archivedCsv(archived);

export function skfStatusMarkdown(
  plan: SkfPlan,
  meta: {
    run: 'plan only' | 'dry run' | 'real run';
    archived?: readonly ArchivedRow[];
    results?: ReadonlyMap<string, RowResult>;
  },
): string {
  return statusMarkdown(BRAND, plan, meta);
}

/** The plain summary the founder reads after a dry run (products per category, prices, skipped rows, odd prices). */
export function skfFounderSummary(plan: SkfPlan): string {
  const lines: string[] = [];
  lines.push(`SKF import summary (${plan.file})`);
  lines.push(
    `Products planned: ${String(plan.products.length)}. Rows merged into an earlier row of the same part: ${String(plan.mergedRows)}.`,
  );
  lines.push('Products per category:');
  for (const [cat, n] of tally(plan.products.map((p) => p.category.name)))
    lines.push(`  ${cat}: ${String(n)}`);
  const priced = plan.products.flatMap((p) => {
    const sp = (p.spec.skfPrice as { sellingPaise?: number } | undefined)?.sellingPaise;
    return sp !== undefined && p.variant.mrpPaise !== null
      ? [{ sp, mrp: p.variant.mrpPaise, name: p.name }]
      : [];
  });
  const mrps = plan.products.flatMap((p) => (p.variant.mrpPaise === null ? [] : [p.variant.mrpPaise]));
  if (mrps.length > 0)
    lines.push(`MRP: lowest ${inr(Math.min(...mrps))}, highest ${inr(Math.max(...mrps))}.`);
  if (priced.length > 0) {
    const sps = priced.map((x) => x.sp);
    const disc = priced.map((x) => Math.round((1 - x.sp / x.mrp) * 1000) / 10);
    lines.push(
      `Selling price (only set with --prices on): lowest ${inr(Math.min(...sps))}, highest ${inr(Math.max(...sps))}; discount from MRP ${String(Math.min(...disc))}% to ${String(Math.max(...disc))}%.`,
    );
  }
  if (plan.held.length > 0 || plan.holdNotFound.length > 0)
    lines.push(
      `Held back, not imported: ${plan.held.map((h) => h.partNo).join(', ') || 'none'}${plan.holdNotFound.length > 0 ? `; named but not in the file: ${plan.holdNotFound.join(', ')}` : ''}`,
    );
  lines.push(`Prices that would be set: ${String(plan.priceRows.length)}.`);
  lines.push(
    `Rows skipped: ${String(plan.problems.length + plan.conflicts.length + plan.unmappedTypes.reduce((n, t) => n + t.parts.length, 0))}`,
  );
  for (const p of plan.problems) lines.push(`  ${p.file} record ${String(p.record)}: ${p.message}`);
  for (const c of plan.conflicts) lines.push(`  ${c.partNo}: two different ${c.field} values in the list`);
  for (const t of plan.unmappedTypes) lines.push(`  ${t.parts.join(', ')}: type "${t.type}" has no category`);
  lines.push(`Odd prices: ${String(plan.priceIssues.length)}`);
  for (const i of plan.priceIssues) lines.push(`  ${i.partNo} [${i.code}]: ${i.message}`);
  lines.push(
    `Models printed but not matched to the vehicle catalogue: ${String(plan.unmatchedModels.length)} (shown as printed, no fit claim).`,
  );
  return lines.join('\n');
}
