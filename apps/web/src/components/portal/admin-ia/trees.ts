import { ALL_ADMIN_SECTIONS, type AdminSection } from '@/lib/sections';

/**
 * The two proposed sidebar trees (admin IA proposal 2026-12-10). Every existing section is placed exactly once in each
 * tree (checked by `admin-ia-trees.test.ts`); nothing is dropped and nothing is invented. Group ids index the copy in
 * `copy.ts` (en + hi). Section names stay the existing `portal.nav_<section>` texts.
 */
export interface IaGroup {
  readonly id: string;
  readonly sections: readonly AdminSection[];
}

/** Option A: a task-first Today home and the bar grouped by job. */
export const TREE_A: readonly IaGroup[] = [
  { id: 'today', sections: ['overview'] },
  { id: 'a_orders', sections: ['orders', 'delivery', 'services', 'quotes'] },
  { id: 'a_roadside', sections: ['roadside'] },
  { id: 'a_partners', sections: ['applications', 'partners', 'ustaad'] },
  { id: 'a_customers', sections: ['customers', 'support', 'reviews', 'garage', 'chatbot'] },
  { id: 'a_catalogue', sections: ['catalogue', 'coupons', 'coins'] },
  { id: 'a_money', sections: ['refunds', 'exports'] },
  { id: 'a_content', sections: ['content', 'layout', 'notifications'] },
  { id: 'a_analytics', sections: ['analytics'] },
  { id: 'a_system', sections: ['settings', 'staff', 'audit', 'errors', 'usage', 'ai_cost'] },
  { id: 'a_me', sections: ['account'] },
];

/** Option B: Home (the Command centre) and six workspaces on a top bar; each opens its own short side list. */
export const TREE_B: readonly IaGroup[] = [
  { id: 'b_home', sections: ['overview'] },
  { id: 'b_operate', sections: ['orders', 'delivery', 'services', 'roadside', 'quotes', 'support'] },
  {
    id: 'b_people',
    sections: ['applications', 'partners', 'ustaad', 'customers', 'reviews', 'garage', 'staff'],
  },
  { id: 'b_catalogue', sections: ['catalogue', 'coupons', 'coins'] },
  { id: 'b_storefront', sections: ['content', 'layout', 'notifications', 'chatbot'] },
  { id: 'b_money', sections: ['refunds', 'exports', 'analytics', 'ai_cost'] },
  { id: 'b_system', sections: ['settings', 'audit', 'errors', 'usage', 'account'] },
];

export function treeSections(tree: readonly IaGroup[]): AdminSection[] {
  return tree.flatMap((g) => [...g.sections]);
}

export function groupOf(tree: readonly IaGroup[], section: AdminSection): IaGroup | undefined {
  return tree.find((g) => g.sections.includes(section));
}

export const EVERY_SECTION: readonly AdminSection[] = ALL_ADMIN_SECTIONS;

/**
 * Settings categories grouped by area (both options): the 13 flat categories become four headings, so the list reads
 * as areas first. Category ids are the registry's.
 */
export const SETTINGS_AREAS: readonly { readonly id: string; readonly categories: readonly string[] }[] = [
  { id: 'sell', categories: ['store', 'orders', 'payments', 'coins', 'catalogue'] },
  { id: 'people', categories: ['partners', 'service', 'area', 'roadside'] },
  { id: 'talk', categories: ['notifications', 'support'] },
  { id: 'platform', categories: ['limits', 'other'] },
];
