import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  API_LIMIT_KEYS,
  apiLimitRelationProblem,
  apiLimitsFrom,
  OPERATIONAL_SETTINGS,
  isGlobalOnly,
  needsCoinGuard,
  SETTING_KEYS,
  settingProblem,
  type ApiLimitKey,
  type ApiLimits,
  type SettingKey,
} from '@mechdost/shared/settings';
import { auditLog, cities, settings } from '../schema';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import { recordServerEvent } from './events';
import { cachedLookup, forgetLookups } from './lookup-cache';
import { forgetSellOnOrderSettings } from './sell-on-order';
import { affectsRanking, forgetRankingWeights } from './ranking';
import { affectsProof, forgetProofSettings } from './social-proof';
import type { Tx } from './orders';

/**
 * Admin settings (hard rule 8; registry `@mechdost/shared/settings`). A global value per key, optionally
 * overridden per city; the city value wins. Writes are validated against the registry, compare-and-set on
 * `version`, and audited (before/after) in the same transaction. Clearing a city override falls back to global.
 */
export interface SettingRow {
  key: SettingKey;
  default: unknown;
  global: { value: unknown; version: number } | null;
  city: { value: unknown; version: number } | null;
  /** What the system uses for this city (or globally when no city is given). */
  effective: unknown;
}

export async function listOperationalSettings(db: Tx, cityId: string | null): Promise<SettingRow[]> {
  const rows = await db
    .select({ key: settings.key, cityId: settings.cityId, value: settings.value, version: settings.version })
    .from(settings)
    .where(cityId ? or(isNull(settings.cityId), eq(settings.cityId, cityId)) : isNull(settings.cityId));
  return SETTING_KEYS.map((key) => {
    const g = rows.find((r) => r.key === key && r.cityId === null);
    const c = cityId ? rows.find((r) => r.key === key && r.cityId === cityId) : undefined;
    const fallback = OPERATIONAL_SETTINGS[key].default;
    return {
      key,
      default: fallback,
      global: g ? { value: g.value, version: g.version } : null,
      city: c ? { value: c.value, version: c.version } : null,
      effective: c ? c.value : g ? g.value : fallback,
    };
  });
}

const scopeWhere = (key: string, cityId: string | null) =>
  and(eq(settings.key, key), cityId ? eq(settings.cityId, cityId) : isNull(settings.cityId));

/** A whole-site number setting: the admin's global value, else the registry default. */
export async function globalIntSetting(db: Tx, key: SettingKey): Promise<number> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.key, key), isNull(settings.cityId)))
    .limit(1);
  const v = row?.value;
  const spec = OPERATIONAL_SETTINGS[key];
  if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) return v;
  return spec.kind === 'int' && typeof spec.default === 'number' ? spec.default : 0;
}

/** The API request limits in effect: the admin's global values (invalid ones ignored), else the defaults. One query. */
export async function readApiLimits(db: Tx): Promise<ApiLimits> {
  const rows = await db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(and(inArray(settings.key, [...API_LIMIT_KEYS]), isNull(settings.cityId)));
  const raw: Partial<Record<ApiLimitKey, unknown>> = {};
  for (const r of rows) for (const k of API_LIMIT_KEYS) if (r.key === k) raw[k] = r.value;
  return apiLimitsFrom(raw);
}

/** A whole-site yes/no setting: the admin's global value, else the registry default. */
export async function globalFlagSetting(db: Tx, key: SettingKey): Promise<boolean> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.key, key), isNull(settings.cityId)))
    .limit(1);
  if (typeof row?.value === 'boolean') return row.value;
  const spec = OPERATIONAL_SETTINGS[key];
  return spec.kind === 'boolean' && spec.default;
}

/** A whole-site phone list (`kind: 'phones'`): the admin's global value when valid, else the registry default. */
export async function globalPhonesSetting(db: Tx, key: SettingKey): Promise<string[]> {
  const spec = OPERATIONAL_SETTINGS[key];
  if (spec.kind !== 'phones') return [];
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.key, key), isNull(settings.cityId)))
    .limit(1);
  if (row && settingProblem(key, row.value) === null && Array.isArray(row.value))
    return row.value.filter((v): v is string => typeof v === 'string');
  return [...spec.default];
}

/** The PIN code lists are read through a 30 s process cache (the quote and the catalogue read them per request); a save here drops it. */
const PINCODES_CACHE = 'pincodes-settings';
const PINCODES_TTL_MS = 30_000;

/** A whole-site PIN code list (`kind: 'pincodes'`): the admin's global value when valid, else the registry default. */
export function globalPincodesSetting(db: Tx, key: SettingKey): Promise<string[]> {
  if (OPERATIONAL_SETTINGS[key].kind !== 'pincodes') return Promise.resolve([]);
  return cachedLookup(db, PINCODES_CACHE, key, { ttlMs: PINCODES_TTL_MS }, () => readGlobalPincodes(db, key));
}

async function readGlobalPincodes(db: Tx, key: SettingKey): Promise<string[]> {
  const spec = OPERATIONAL_SETTINGS[key];
  if (spec.kind !== 'pincodes') return [];
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.key, key), isNull(settings.cityId)))
    .limit(1);
  if (row && settingProblem(key, row.value) === null && Array.isArray(row.value))
    return row.value.filter((v): v is string => typeof v === 'string');
  return [...spec.default];
}

/** Phone numbers never go into the audit log in full (rule 16): `+91•••••3210`. */
const auditValue = (key: SettingKey, value: unknown): unknown =>
  OPERATIONAL_SETTINGS[key].kind === 'phones' && Array.isArray(value)
    ? (value as unknown[]).map((v): unknown =>
        typeof v === 'string' ? `${v.slice(0, 3)}•••••${v.slice(-4)}` : v,
      )
    : value;

/** Create (`expectedVersion` null) or change the global value or one city's override. */
async function saveSetting(
  db: Tx,
  input: {
    key: SettingKey;
    cityId: string | null;
    value: unknown;
    expectedVersion: number | null;
    staffUserId: string;
  },
): Promise<{ version: number }> {
  if (input.cityId && isGlobalOnly(input.key))
    throw new ValidationError(
      `${input.key} applies to every city; set the global value`,
      'SETTING_GLOBAL_ONLY',
    );
  const problem = settingProblem(input.key, input.value);
  if (problem)
    throw new ValidationError(
      `Invalid value for ${input.key}`,
      problem === 'range' ? 'SETTING_RANGE' : 'SETTING_TYPE',
    );
  // Order rewards can be farmed until an anti-abuse guard is chosen (user 2026-11-14: "decide when enabling").
  if (needsCoinGuard(input.key, input.value))
    throw new ValidationError(
      `${input.key} stays 0 until an anti-abuse guard for order rewards is chosen`,
      'COIN_GUARD_REQUIRED',
    );
  // `value` is a NOT NULL jsonb column: a null setting is stored as JSON null, not SQL NULL.
  const stored = input.value === null ? sql`'null'::jsonb` : input.value;
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(settings).where(scopeWhere(input.key, input.cityId));
    // The flood guard must stay at or above the guest limit (decision 2026-11-16): checked against the stored values.
    if ((API_LIMIT_KEYS as readonly string[]).includes(input.key)) {
      const rows = await tx
        .select({ key: settings.key, value: settings.value })
        .from(settings)
        .where(and(inArray(settings.key, [...API_LIMIT_KEYS]), isNull(settings.cityId)));
      const others: Partial<Record<ApiLimitKey, unknown>> = {};
      for (const r of rows) for (const k of API_LIMIT_KEYS) if (r.key === k) others[k] = r.value;
      if (apiLimitRelationProblem(input.key, input.value, others))
        throw new ValidationError(
          'The per-IP flood guard cannot be lower than the guest limit',
          'SETTING_RANGE',
        );
    }
    let saved: { version: number } | undefined;
    if (input.expectedVersion === null) {
      [saved] = await tx
        .insert(settings)
        .values({ key: input.key, cityId: input.cityId, value: stored, updatedBy: input.staffUserId })
        .onConflictDoNothing()
        .returning({ version: settings.version });
    } else {
      [saved] = await tx
        .update(settings)
        .set({ value: stored, updatedBy: input.staffUserId })
        .where(and(scopeWhere(input.key, input.cityId), eq(settings.version, input.expectedVersion)))
        .returning({ version: settings.version });
    }
    if (!saved)
      throw new ConflictError('Someone else changed this setting; reload and try again', 'STALE_SETTING');
    await tx.insert(auditLog).values({
      actorUserId: input.staffUserId,
      actorRole: 'staff',
      action: 'setting.saved',
      entity: 'setting',
      entityId: input.cityId ? `${input.key}@${input.cityId}` : input.key,
      before: before ? { value: auditValue(input.key, before.value), version: before.version } : null,
      after: { value: auditValue(input.key, input.value), version: saved.version },
    });
    if (input.cityId)
      await recordServerEvent(tx, 'admin_setting_city_changed', {
        userId: input.staffUserId,
        cityId: input.cityId,
        props: { key: input.key, action: 'overridden' },
      });
    return saved;
  });
}

/** Remove one city's override (the global value applies again). */
async function clearSetting(
  db: Tx,
  input: { key: SettingKey; cityId: string; expectedVersion: number; staffUserId: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    const [gone] = await tx
      .delete(settings)
      .where(and(scopeWhere(input.key, input.cityId), eq(settings.version, input.expectedVersion)))
      .returning({ value: settings.value, version: settings.version });
    if (!gone)
      throw new ConflictError('Someone else changed this setting; reload and try again', 'STALE_SETTING');
    await tx.insert(auditLog).values({
      actorUserId: input.staffUserId,
      actorRole: 'staff',
      action: 'setting.cleared',
      entity: 'setting',
      entityId: `${input.key}@${input.cityId}`,
      before: { value: gone.value, version: gone.version },
      after: null,
    });
    await recordServerEvent(tx, 'admin_setting_city_changed', {
      userId: input.staffUserId,
      cityId: input.cityId,
      props: { key: input.key, action: 'reset' },
    });
  });
}

/** The cities a staff member may set values for (the picker on the settings screen): code and both names. */
export async function listCitiesInScope(
  db: Tx,
  scope: { all: true } | { all: false; cityIds: readonly string[] },
): Promise<{ code: string; name: string; nameHi: string | null }[]> {
  if (!scope.all && scope.cityIds.length === 0) return [];
  return db
    .select({ code: cities.code, name: cities.name, nameHi: cities.nameHi })
    .from(cities)
    .where(scope.all ? undefined : inArray(cities.id, [...scope.cityIds]))
    .orderBy(cities.name);
}

/** How long a city's id is remembered by its code: a city's code and id never change once it exists. */
export const CITY_ID_TTL_MS = 5 * 60_000;

/**
 * City id by its public code (RPR), or 404. Cached in the process for `CITY_ID_TTL_MS` (egress 2026-12-08: read about
 * 5,000 times a day by the catalogue and settings for a pair that never changes); an unknown code is never cached,
 * so a city added later is found at once.
 */
/** The price-history switch is read through a 30 s process cache (`repo/price-history.ts`); a save here drops it. */
const PRICE_HISTORY_KEY = 'catalogue.price_history_enabled';
const PRICE_HISTORY_CACHE = 'price-history-settings';
const affectsSellOnOrder = (key: string) =>
  key.startsWith('catalogue.sell_on_order_') || key === 'partners.default_shipping_paise';

/** Save one setting value (global or one city's override); compare-and-set on `version`, audited. */
export async function saveOperationalSetting(
  db: Tx,
  input: Parameters<typeof saveSetting>[1],
): Promise<{ version: number }> {
  const saved = await saveSetting(db, input);
  // The catalogue reads the sell-on-order switch through a short process cache: this process sees the edit at once.
  if (affectsSellOnOrder(input.key)) forgetSellOnOrderSettings();
  if (input.key === PRICE_HISTORY_KEY) forgetLookups(PRICE_HISTORY_CACHE);
  if (OPERATIONAL_SETTINGS[input.key].kind === 'pincodes') forgetLookups(PINCODES_CACHE);
  if (affectsRanking(input.key)) forgetRankingWeights();
  if (affectsProof(input.key)) forgetProofSettings();
  return saved;
}

/** Remove one city's override (the global value applies again). */
export async function clearCitySetting(db: Tx, input: Parameters<typeof clearSetting>[1]): Promise<void> {
  await clearSetting(db, input);
  if (affectsSellOnOrder(input.key)) forgetSellOnOrderSettings();
  if (input.key === PRICE_HISTORY_KEY) forgetLookups(PRICE_HISTORY_CACHE);
  if (OPERATIONAL_SETTINGS[input.key].kind === 'pincodes') forgetLookups(PINCODES_CACHE);
  if (affectsRanking(input.key)) forgetRankingWeights();
  if (affectsProof(input.key)) forgetProofSettings();
}

export async function cityIdByCode(db: Tx, code: string): Promise<string> {
  return cachedLookup(db, 'city_id_by_code', code, { ttlMs: CITY_ID_TTL_MS }, async () => {
    const [row] = await db.select({ id: cities.id }).from(cities).where(eq(cities.code, code)).limit(1);
    if (!row) throw new NotFoundError('City not found');
    return row.id;
  });
}

/**
 * Staff access window in seconds (decision 2026-12-09): the admin's global idle and absolute values, else the defaults.
 * One query; read only when a two-step staff session loads (the session cache holds the answer).
 */
export async function readStaffSessionLimits(db: Tx): Promise<{ idleSeconds: number; maxSeconds: number }> {
  const keys = ['staff.session_idle_days', 'staff.session_max_days'] as const;
  const rows = await db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(and(inArray(settings.key, [...keys]), isNull(settings.cityId)));
  const days = (key: (typeof keys)[number]): number => {
    const v = rows.find((r) => r.key === key)?.value;
    if (typeof v === 'number' && settingProblem(key, v) === null) return v;
    const fallback = OPERATIONAL_SETTINGS[key].default;
    return typeof fallback === 'number' ? fallback : 0;
  };
  return { idleSeconds: days(keys[0]) * 86_400, maxSeconds: days(keys[1]) * 86_400 };
}
