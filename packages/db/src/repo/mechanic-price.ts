import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';
import {
  isPerkMinLevel,
  ustaadPerkProblem,
  type PerkMinLevel,
  type UstaadPerkProblem,
} from '@mechdost/shared/ustaad/ladder';
import { settings, ustaadMembers } from '../schema';
import type { Tx } from './orders';
import { readUstaadSettingValues } from './ustaad/settings';

/**
 * Mechanic price on parts (founder 2026-12-08, closes PENDING #27; spec 07 § Mechanic price). Server-side only: the
 * checkout quote and `placeOrder` (same transaction, re-checked at placing) call this with the signed-in user; the
 * client never says who is a mechanic. The price itself is `mechanicUnitPaise` (shared, pure), floored at the chosen
 * shop's approved price.
 */
export interface MechanicPriceStatus {
  /** The city's switch (`checkout.mechanic_price_enabled`). */
  enabled: boolean;
  discountBp: number;
  minLevel: PerkMinLevel;
  /** Null when this person gets the mechanic price; otherwise why not (for the "how to get it" line). */
  problem: UstaadPerkProblem | 'off' | 'signed_out' | null;
}

const ENABLED = 'checkout.mechanic_price_enabled';
const DISCOUNT = 'checkout.mechanic_price_discount_bp';

/** Operational setting values for a city: the city row wins, then the global row; missing keys are absent. */
export async function citySettingValues(
  db: Tx,
  cityId: string,
  keys: readonly string[],
): Promise<Map<string, unknown>> {
  const rows = await db
    .select({ key: settings.key, cityId: settings.cityId, value: settings.value })
    .from(settings)
    .where(and(inArray(settings.key, [...keys]), or(eq(settings.cityId, cityId), isNull(settings.cityId))));
  const out = new Map<string, unknown>();
  for (const key of keys) {
    const row =
      rows.find((r) => r.key === key && r.cityId === cityId) ??
      rows.find((r) => r.key === key && r.cityId === null);
    if (row) out.set(key, row.value);
  }
  return out;
}

/** The city's mechanic price rule and whether `userId` gets it now. One settings query, one member query. */
export async function mechanicPriceStatus(
  db: Tx,
  input: { userId: string | null; cityId: string; now?: Date },
): Promise<MechanicPriceStatus> {
  const values = await citySettingValues(db, input.cityId, [ENABLED, DISCOUNT]);
  const on = values.get(ENABLED);
  const bp = values.get(DISCOUNT);
  const enabled = typeof on === 'boolean' ? on : OPERATIONAL_SETTINGS[ENABLED].default;
  const spec = OPERATIONAL_SETTINGS[DISCOUNT];
  const discountBp =
    typeof bp === 'number' && Number.isSafeInteger(bp) && bp >= spec.min && bp <= spec.max
      ? bp
      : spec.default;
  const u = await readUstaadSettingValues(db, ['ustaad.perks.mechanic_price_min_level']);
  const lvl = u['ustaad.perks.mechanic_price_min_level'];
  const minLevel: PerkMinLevel = isPerkMinLevel(lvl) ? lvl : 'bada';
  const base = { enabled, discountBp, minLevel };
  if (!enabled || discountBp === 0) return { ...base, problem: 'off' };
  if (!input.userId) return { ...base, problem: 'signed_out' };
  const [m] = await db
    .select({
      verificationState: ustaadMembers.verificationState,
      status: ustaadMembers.status,
      level: ustaadMembers.level,
      restrictedMode: ustaadMembers.restrictedMode,
      perksFrozenUntil: ustaadMembers.perksFrozenUntil,
    })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.userId, input.userId))
    .limit(1);
  return { ...base, problem: ustaadPerkProblem(m ?? null, minLevel, input.now ?? new Date()) };
}
