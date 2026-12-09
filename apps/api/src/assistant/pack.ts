import type { NetQuantity } from '@mechdost/shared/product-attributes';

/** "1 L", "3.5 L", "500 ml", "2 kg", "4 pcs": a pack's net quantity as one short unit-bearing text (units stay Latin). */
export function formatPack(q: NetQuantity | null): string | null {
  if (!q) return null;
  const trim = (n: number) => String(Math.round(n * 100) / 100);
  switch (q.unit) {
    case 'ml':
      return q.qty >= 1000 ? `${trim(q.qty / 1000)} L` : `${String(q.qty)} ml`;
    case 'g':
      return q.qty >= 1000 ? `${trim(q.qty / 1000)} kg` : `${String(q.qty)} g`;
    case 'piece':
      return q.qty === 1 ? '1 pc' : `${String(q.qty)} pcs`;
    case 'm':
      return `${String(q.qty)} m`;
  }
}
