import { statusMarkdown, tally, type ArchivedRow, type ReportBrand, type RowResult } from '../battery-import';
import { lubeReportBrand } from './report';
import type { MotulPlan } from './motul';
import { discountedPaise } from './motul-prices';

const inr = (paise: number) => `Rs ${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const BASE = lubeReportBrand({
  name: 'Motul lubricants and care products',
  stem: 'motul',
  sourceNote:
    '`motul_products.csv` and `motul_pack_sizes.csv` (Motul India website and price list, collected 2026-12-17)',
});

/** The Motul report: the shared lubricant sections plus merged pages, packs left out and photo problems. */
export const MOTUL_REPORT_BRAND: ReportBrand<MotulPlan> = {
  ...BASE,
  extraSections: (plan) => [
    ...(BASE.extraSections?.(plan) ?? []),
    `### Pages merged into one product: ${String(plan.merged.length)}`,
    '',
    ...plan.merged.map((m) => `- ${m.name} (${m.slug}): pages ${m.ids.join(' + ')}. ${m.why}`),
    '',
    `### Packs left out: ${String(plan.droppedPacks.length)}`,
    '',
    ...plan.droppedPacks.map(
      (d) => `- ${d.name}: SKU ${d.sku}${d.size === '' ? '' : ` (${d.size})`}: ${d.reason}`,
    ),
    '',
    `### Photos not used or missing: ${String(plan.photoProblems.length)}`,
    '',
    ...plan.photoProblems.map((p) => `- ${p.name} (${p.slug}): ${p.reason}: ${p.detail}`),
    '',
  ],
};

export const motulStatusMarkdown = (
  plan: MotulPlan,
  meta: {
    run: 'plan only' | 'dry run' | 'real run';
    archived?: readonly ArchivedRow[];
    results?: ReadonlyMap<string, RowResult>;
  },
): string => statusMarkdown(MOTUL_REPORT_BRAND, plan, meta);

/** The plain summary the founder reads after a plan-only or dry run: counts, drafts, prices, what customers see. */
export function motulFounderSummary(plan: MotulPlan, opts: { discountBp?: number } = {}): string {
  const live = plan.products.filter((p) => p.status === 'live');
  const packs = live.flatMap((p) => p.variants);
  const withMrp = packs.filter((v) => v.mrpPaise !== null);
  const lines: string[] = [];
  lines.push('Motul import summary');
  lines.push(
    `Products planned: ${String(plan.products.length)} (live ${String(live.length)}, draft ${String(plan.products.length - live.length)}); left out: ${String(plan.skipped.length)}; pages merged: ${String(plan.merged.length)}.`,
  );
  lines.push(
    `Packs of the live products: ${String(packs.length)}; with an MRP ${String(withMrp.length)}; price on request ${String(packs.length - withMrp.length)} (customers see "Price on request", no amount, and an ask link).`,
  );
  lines.push(
    `Live products: with a photo ${String(live.filter((p) => p.photos.length > 0).length)}; with at least one MRP ${String(live.filter((p) => p.variants.some((v) => v.mrpPaise !== null)).length)}; with no MRP at all ${String(live.filter((p) => p.variants.every((v) => v.mrpPaise === null)).length)}.`,
  );
  lines.push('Products per category (live / draft):');
  for (const [cat] of tally(plan.products.map((p) => p.category.slug))) {
    const of = plan.products.filter((p) => p.category.slug === cat);
    lines.push(
      `  ${cat}: ${String(of.filter((p) => p.status === 'live').length)} / ${String(of.filter((p) => p.status !== 'live').length)}`,
    );
  }
  lines.push(`Drafts: ${String(plan.drafts.length)}`);
  for (const d of plan.drafts) lines.push(`  ${d.name}: ${d.reason}`);
  lines.push(`Left out: ${String(plan.skipped.length)}`);
  for (const s of plan.skipped) lines.push(`  ${s.name}: ${s.reason}: ${s.detail}`);
  lines.push(
    `Packs left out: ${String(plan.droppedPacks.length)} (no size on the site, or a bulk pack above 210 L).`,
  );
  const mrps = withMrp.flatMap((v) => (v.mrpPaise === null ? [] : [v.mrpPaise]));
  if (mrps.length > 0)
    lines.push(`MRP: lowest ${inr(Math.min(...mrps))}, highest ${inr(Math.max(...mrps))}.`);
  const flagged = plan.products.filter((p) => p.spec.hsnStatus === 'proposed_needs_confirmation');
  lines.push(
    `HSN and GST to confirm (care products, additives and sprays; GST 18 % proposed for all): ${String(flagged.length)} products.`,
  );
  if (opts.discountBp !== undefined) {
    const rows = live.flatMap((p) =>
      p.variants.flatMap((v) =>
        v.mrpPaise === null ? [] : [{ name: p.name, label: v.model, mrp: v.mrpPaise }],
      ),
    );
    lines.push(
      `Customer prices with --discount ${String(opts.discountBp / 100)} % (only set with --prices on): ${String(rows.length)} packs.`,
    );
    for (const r of rows.slice(0, 5))
      lines.push(
        `  ${r.name} ${r.label}: MRP ${inr(r.mrp)} -> ${inr(discountedPaise(r.mrp, opts.discountBp))}`,
      );
  } else
    lines.push(
      'Customer prices: OFF (no --discount given). A pack with an MRP shows "MRP Rs x" and "Out of stock" (not orderable) until a shop stocks it or a customer price is set; a pack with no MRP shows "Price on request".',
    );
  return lines.join('\n');
}
