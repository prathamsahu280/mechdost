import {
  ADMIN_ACTION_ACCESS,
  ADMIN_PANEL_ACCESS,
  ADMIN_SECTION_ACCESS,
  adminCan,
  adminPanelsFor,
  adminSectionsFor,
  type AdminAccessView,
  type AdminAction,
  type AdminPanel,
  type AdminPanelSection,
} from '@mechdost/shared/admin-access';
import type { AdminSection } from './sections';

/**
 * What the admin console may show, from the ONE shared table `@mechdost/shared/admin-access` that the API tests hold
 * equal to the route guards (audit batch B 2026-12-02; SIM-B5, DC-B1). The API still refuses every call (hard rule
 * 4), so a wrong entry here can only hide or show a control, never leak data.
 *
 * - `loading`: real sign-in, `/v1/me` not answered yet: nothing gated is shown (no click can reach a 403 first).
 * - `unknown`: the demo, or `/v1/me` failed or carried no permissions: everything is listed, as before.
 * - `ready`: the live permissions and the all-cities ones.
 */
export type AdminAccessState =
  | { readonly status: 'loading' }
  | { readonly status: 'unknown' }
  | { readonly status: 'ready'; readonly view: AdminAccessView };

export const ACCESS_LOADING: AdminAccessState = { status: 'loading' };
export const ACCESS_UNKNOWN: AdminAccessState = { status: 'unknown' };

/** Every section has a rule (pinned by a test against `ALL_ADMIN_SECTIONS`). */
export const SECTION_ACCESS: Record<AdminSection, (typeof ADMIN_SECTION_ACCESS)[AdminSection]> =
  ADMIN_SECTION_ACCESS;

/** The sections to list for this state. */
export function sectionsFor<S extends AdminSection>(sections: readonly S[], access: AdminAccessState): S[] {
  if (access.status === 'unknown') return [...sections];
  if (access.status === 'loading') return sections.filter((s) => SECTION_ACCESS[s] === null);
  return adminSectionsFor(sections, access.view);
}

/** The panels (tabs, cards) of a section to show for this state, in table order. */
export function panelsFor<S extends AdminPanelSection>(
  section: S,
  access: AdminAccessState,
): AdminPanel<S>[] {
  if (access.status === 'unknown') return Object.keys(ADMIN_PANEL_ACCESS[section]) as AdminPanel<S>[];
  if (access.status === 'loading') return [];
  return adminPanelsFor(section, access.view);
}

/** May this button show? Hidden while loading; shown when unknown (the API decides). */
export function canDo(action: AdminAction, access: AdminAccessState): boolean {
  if (access.status === 'unknown') return ADMIN_ACTION_ACCESS[action].length > 0;
  if (access.status === 'loading') return false;
  return adminCan(action, access.view);
}

const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((p) => typeof p === 'string');

/** The access view of a live `/v1/me` answer, checked by hand; anything else is "not known" (`null`). */
export function accessOf(me: unknown): AdminAccessView | null {
  if (typeof me !== 'object' || me === null || !('permissions' in me)) return null;
  const { permissions } = me;
  if (!strings(permissions)) return null;
  // An older API without the field: treat every permission as all-cities (the API still refuses).
  const all = 'allCitiesPermissions' in me ? me.allCitiesPermissions : permissions;
  return { permissions, allCities: strings(all) ? all : permissions };
}

/** The `permissions` array of a live `/v1/me` answer; anything else is "not known". */
export function permissionsOf(me: unknown): string[] | null {
  return accessOf(me)?.permissions.slice() ?? null;
}
