import { z } from '@hono/zod-openapi';
import type { UserRecord } from '@mechdost/db/repo';
import { TRADE_STATUSES, type TradeStatus } from '@mechdost/shared/business-codes';
import { allCitiesPermissionsOf, permissionsOf, type Grant } from '@mechdost/shared/rbac';

/**
 * The signed-in user as `GET /v1/me` answers it. Password sign-in returns the same view with its token (sign-in speed,
 * founder 2026-12-02), so the browser can navigate without a `/v1/me` round trip first.
 */
export const Me = z
  .object({
    id: z.uuid(),
    name: z.string().nullable(),
    phone: z.string().nullable(),
    email: z.string().nullable(),
    phoneVerified: z.boolean(),
    emailVerified: z.boolean(),
    language: z.string(),
    version: z.number().int(),
    roles: z.array(
      z.object({
        role: z.string(),
        cityId: z.string().nullable(),
        shopId: z.string().nullable(),
        workshopId: z.string().nullable(),
      }),
    ),
    permissions: z.array(z.string()),
    /**
     * The permissions held through an all-cities staff grant (audit batch B 2026-12-02): admin menus hide platform-wide
     * screens (errors, usage, customer accounts) from city-scoped staff. A UI hint only; the API checks every call.
     */
    allCitiesPermissions: z.array(z.string()),
    /** Trade account status (audience entry design 2026-11-22): `verified` shows the badge. */
    trade: z.object({ status: z.enum(TRADE_STATUSES) }),
    /** True when the user holds a staff grant whose staff session (password + phone code) expired; no permissions leak. */
    staffSessionExpired: z.boolean(),
  })
  .openapi('Me');

export type MeView = z.infer<typeof Me>;

/** `grants` are the ones this session may use (staff grants only for a two-step staff session). */
export function meView(
  user: UserRecord,
  grants: readonly Grant[],
  trade: TradeStatus,
  /** `auth.staffWithheld` has a staff grant (GET /v1/me); a fresh sign-in answer is never expired. */
  staffSessionExpired = false,
): MeView {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    email: user.email,
    phoneVerified: user.phoneVerifiedAt !== null,
    emailVerified: user.emailVerifiedAt !== null,
    language: user.language,
    version: user.version,
    roles: grants.map((g) => ({
      role: g.role,
      cityId: g.cityId,
      shopId: g.shopId,
      workshopId: g.workshopId,
    })),
    permissions: [...permissionsOf(grants)].sort(),
    allCitiesPermissions: [...allCitiesPermissionsOf(grants)].sort(),
    trade: { status: trade },
    staffSessionExpired,
  };
}
