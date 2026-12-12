import { describe, expect, it } from 'vitest';
import { compactRupees } from '@/components/portal/admin-ia/compact-number';
import { settingGroup } from '@/components/portal/admin-ia/settings-cards';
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

  it('formats money compactly from paise', () => {
    expect(compactRupees(56_900)).toBe('₹569');
    expect(compactRupees(148_000)).toBe('₹1.5K');
    expect(compactRupees(12_345_000)).toBe('₹1.2L');
    expect(compactRupees(2_500_000_000)).toBe('₹2.5Cr');
  });

  it('groups settings by the key prefix for the settings cards', () => {
    expect(settingGroup('api-setting-orders.cod_enabled')).toBe('orders');
    expect(settingGroup('setting-checkout.min_order_paise')).toBe('checkout');
    expect(settingGroup('motion-header')).toBe('other');
  });
});
