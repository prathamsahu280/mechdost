import type { Context } from 'hono';
import { NotFoundError, shopIdsFrom } from '@mechdost/db/repo';
import type { Permission } from '@mechdost/shared/rbac';
import { Forbidden } from '../errors';
import type { AppEnv } from '../types';

/**
 * Owner-only shop actions (team, busy switch, "who delivers your orders"; audit batch B 2026-12-02): a shop outside
 * the caller's `permission` grants is 404 (actor-scoped, hard rule 3); a staff member of the shop is 403
 * `OWNER_ONLY`. Owning another shop never makes someone the owner of this one. Returns every shop the caller owns,
 * for the repository's own scope check.
 */
export function ownedShopIds(c: Context<AppEnv>, shopId: string, permission: Permission): string[] {
  const grants = c.get('auth').grants;
  if (!shopIdsFrom(grants, permission).includes(shopId)) throw new NotFoundError('Shop not found');
  const ids = grants
    .filter((g) => g.role === 'seller_owner')
    .map((g) => g.shopId)
    .filter((id): id is string => id !== null);
  if (!ids.includes(shopId)) throw Forbidden('OWNER_ONLY', 'Only the shop owner can do this');
  return ids;
}
