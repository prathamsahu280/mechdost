import { ADMIN_REFUND_VIEWS } from '@mechdost/shared/refunds-api';
import { describe, expect, it } from 'vitest';
import { buildCases } from '../e2e/state-audit/cases.ts';
import { ADMIN_PARTS } from '../e2e/state-audit/model-api.ts';
import {
  NOTIFICATION_PARTS,
  ORDER_PARTS,
  PARTNER_PARTS,
} from '../src/components/portal/admin-ia/section-parts';

/** State-audit row API-ADM-TABS opens every declared admin part from its address (`?tab=`). */
describe('API-ADM-TABS row', () => {
  const parts = new Set<string>(ADMIN_PARTS);
  it('lists the parts the code exports', () => {
    for (const p of ORDER_PARTS) expect(parts.has(`orders/${p}`)).toBe(true);
    for (const p of NOTIFICATION_PARTS) expect(parts.has(`notifications/${p}`)).toBe(true);
    for (const p of PARTNER_PARTS.filter((x) => x !== 'history'))
      expect(parts.has(`partners/${p}`)).toBe(true);
    for (const v of ADMIN_REFUND_VIEWS) expect(parts.has(`refunds/${v}`)).toBe(true);
  });
  it('expands to one case per part and width with a ?tab= address', () => {
    const rows = buildCases().filter((c) => c.code === 'API-ADM-TABS');
    expect(rows.length).toBe(ADMIN_PARTS.length * 2);
    for (const c of rows) expect(c.path).toMatch(/^\/admin\/[a-z]+\?tab=[a-z_]+$/);
    expect(rows.every((c) => c.realApi)).toBe(true);
  });
});
