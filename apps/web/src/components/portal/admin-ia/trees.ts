import { ALL_ADMIN_SECTIONS, type AdminSection } from '@/lib/sections';

/**
 * The admin side tree (spec 08 "Admin shell", founder 2026-12-13): Home and six workspaces, each a collapsible group
 * of sections. Every section is placed exactly once (`admin-ia-trees.test.ts` pins it against `ALL_ADMIN_SECTIONS`),
 * so a new section cannot be forgotten. Group names are `adminShell.group_<id>`; section names stay `portal.nav_<id>`.
 */
export type GroupId =
  'b_home' | 'b_operate' | 'b_people' | 'b_catalogue' | 'b_storefront' | 'b_money' | 'b_system';

export interface AdminGroup {
  readonly id: GroupId;
  readonly sections: readonly AdminSection[];
}

export const ADMIN_TREE: readonly AdminGroup[] = [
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

export function treeSections(tree: readonly AdminGroup[]): AdminSection[] {
  return tree.flatMap((g) => [...g.sections]);
}

export function groupOf(tree: readonly AdminGroup[], section: AdminSection): AdminGroup | undefined {
  return tree.find((g) => g.sections.includes(section));
}

export const EVERY_SECTION: readonly AdminSection[] = ALL_ADMIN_SECTIONS;

/**
 * Settings categories grouped by area: the 13 flat categories become four headed areas, so the list reads as areas
 * first. Category ids are the registry's (pinned by a test).
 */
export const SETTINGS_AREAS: readonly {
  readonly id: 'sell' | 'people' | 'talk' | 'platform';
  readonly categories: readonly string[];
}[] = [
  { id: 'sell', categories: ['store', 'orders', 'payments', 'coins', 'catalogue'] },
  { id: 'people', categories: ['partners', 'service', 'area', 'roadside'] },
  { id: 'talk', categories: ['notifications', 'support'] },
  { id: 'platform', categories: ['limits', 'other'] },
];
