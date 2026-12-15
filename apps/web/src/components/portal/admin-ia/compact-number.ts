/**
 * Compact money for scan-reading (founder 2026-12-10: "numbers formatted compactly"): Indian lakh and thousand
 * units from integer paise, one decimal at most, exact rupees below one thousand. Display only; the data stays paise.
 */
export function compactRupees(paise: number): string {
  const rupees = Math.round(paise / 100);
  const one = (n: number) => String(Math.round(n * 10) / 10);
  if (rupees >= 10_000_000) return `₹${one(rupees / 10_000_000)}Cr`;
  if (rupees >= 100_000) return `₹${one(rupees / 100_000)}L`;
  if (rupees >= 1_000) return `₹${one(rupees / 1_000)}K`;
  return `₹${String(rupees)}`;
}
