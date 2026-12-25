import { describe, expect, it } from 'vitest';
import { ADMIN_SEARCH_KINDS } from '@mechdost/shared/admin-search-api';
import en from '../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { recordPath } from '@/lib/admin-record-search';

describe('where a record of the admin search opens', () => {
  it('opens that record on its own screen', () => {
    expect(recordPath('orders', 'MD-RPR-2026-7K3M9Q-1', true)).toBe(
      '/admin/orders?open=MD-RPR-2026-7K3M9Q-1',
    );
    expect(recordPath('requests', 'SR-RPR-2026-23456K', false)).toBe(
      '/admin/services?open=SR-RPR-2026-23456K',
    );
    expect(recordPath('tickets', 'REQ-RPR-2026-7K3M9Q', false)).toBe(
      '/admin/support?open=REQ-RPR-2026-7K3M9Q',
    );
    expect(recordPath('customers', 'u1', false)).toBe('/admin/customers?tab=accounts&open=u1');
    expect(recordPath('shops', 's1', false)).toBe('/admin/partners?tab=list&open=s1');
    expect(recordPath('workshops', 'w1', false)).toBe('/admin/partners?tab=list&open=w1');
  });

  it('opens a product’s price form only for somebody who may change prices', () => {
    expect(recordPath('products', 'a-b', true)).toBe('/admin/catalogue?price=a-b');
    expect(recordPath('products', 'a-b', false)).toBe('/admin/catalogue?product=a-b');
  });

  it('has a heading and a failure sentence for every kind, in both languages', () => {
    for (const texts of [en.adminShell, hi.adminShell] as Record<string, string>[])
      for (const kind of ADMIN_SEARCH_KINDS) {
        expect(texts[`records_${kind}`], kind).toBeTruthy();
        expect(texts[`records_failed_${kind}`], kind).toBeTruthy();
      }
  });
});
