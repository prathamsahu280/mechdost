import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { ADMIN_TREE, groupOf } from '../src/components/portal/admin-ia/trees';

/**
 * The three menu names the founder approved on 2026-12-25: a menu entry says what is behind it. The customers' own
 * pages keep their names, and the addresses (`/admin/ustaad`, `/admin/garage`, `/admin/refunds`) did not change.
 */
describe('admin menu names (founder, 2026-12-25)', () => {
  it('the Mechanic Network is called what the public pages call it', () => {
    expect(en.portal.nav_ustaad).toBe('Mechanic Network');
    expect(hi.portal.nav_ustaad).toBe(hi.siteSearch.dest_mechanic_network);
  });

  it("customers' vehicle records say whose vehicles they are; the customer's own page does not change", () => {
    expect(en.portal.nav_garage).toBe("Customers' vehicles");
    expect(hi.portal.nav_garage).toBe('ग्राहकों के वाहन');
    expect(en.account.nav_garage).toBe('My Vehicles');
    expect(hi.account.nav_garage).toBe('मेरे वाहन');
  });

  it('Refunds stands with the daily work, right after Support', () => {
    const operate = ADMIN_TREE.find((g) => g.id === 'b_operate')?.sections ?? [];
    expect(operate.indexOf('refunds')).toBe(operate.indexOf('support') + 1);
    expect(groupOf(ADMIN_TREE, 'refunds')?.id).toBe('b_operate');
  });

  it('the first page has one name in the menu, the header and the search', () => {
    expect(en.portal.nav_overview).toBe(en.adminShell.home);
    expect(hi.portal.nav_overview).toBe(hi.adminShell.home);
    expect(en.adminShell.homeTitle).toBe(en.adminShell.home);
    expect(hi.adminShell.homeTitle).toBe(hi.adminShell.home);
  });
});
