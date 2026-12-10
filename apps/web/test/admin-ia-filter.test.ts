import { describe, expect, it } from 'vitest';
import { matchesFilter } from '@/components/portal/admin-ia/list-filter';

describe('admin IA list filter', () => {
  it('matches every typed word anywhere in the row, ignoring case', () => {
    expect(matchesFilter('MD-RPR-2026-V10HTJ Pooja Tiwari ₹1,480 PIN 492001', 'pooja 4920')).toBe(true);
    expect(matchesFilter('MD-RPR-2026-V10HTJ Pooja Tiwari', 'meena')).toBe(false);
  });
  it('shows everything for an empty query and matches Hindi text', () => {
    expect(matchesFilter('anything', '  ')).toBe(true);
    expect(matchesFilter('ऑर्डर पक्का हुआ', 'पक्का')).toBe(true);
  });
});
