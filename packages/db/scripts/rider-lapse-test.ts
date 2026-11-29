/**
 * Rider offer-lapse live test switch (Q-DC-B11-RUN, founder approved 2026-11-28 "run the 2-minute live offer test now"
 * and 2026-11-29 "tell me when to pay and ill pay"). Uses the repositories only (audit, versions, mode history).
 *
 *   pnpm --filter @mechdost/db exec tsx scripts/rider-lapse-test.ts status
 *   pnpm --filter @mechdost/db exec tsx scripts/rider-lapse-test.ts on    # Raipur riders on, 2-min offers, shop -> agents, rider online
 *   pnpm --filter @mechdost/db exec tsx scripts/rider-lapse-test.ts off   # everything back as it was before `on`
 *
 * `on` saves what it changed to a local state file next to this script's working directory, and `off` restores exactly
 * that. Never prints connection strings or phone numbers.
 */
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { and, eq } from 'drizzle-orm';
import { createDb } from '../src/client';
import { cities, deliveryAgents, settings, shops, users } from '../src/schema';
import { saveOperationalSetting, setAgentOnline, setShopDeliveryMode } from '../src/repo';

const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
try {
  process.loadEnvFile(rootEnv);
} catch {
  // env from the shell
}
const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) throw new Error('DATABASE_URL is missing');

const SHOP = 'Sharma Auto Parts';
const RIDER_PHONE_SUFFIX = '000006'; // Raju QA (bike), test account 06
const STAFF_NAME = 'QA Admin';
const STATE = process.env.RIDER_TEST_STATE ?? 'rider-lapse-test.state.json';

interface Saved {
  agentsEnabled: unknown;
  timeout: unknown;
  shopMode: 'agents' | 'self';
  riderOnline: boolean;
}

const { db, sql } = createDb(url, { max: 1 });
const mode = process.argv[2] ?? 'status';
try {
  const [city] = await db.select({ id: cities.id }).from(cities).where(eq(cities.code, 'RPR'));
  if (!city) throw new Error('Raipur not found');
  const [staff] = await db.select({ id: users.id }).from(users).where(eq(users.name, STAFF_NAME));
  if (!staff) throw new Error('QA Admin not found');
  const [shop] = await db
    .select({ id: shops.id, version: shops.version, mode: shops.deliveryMode })
    .from(shops)
    .where(eq(shops.name, SHOP));
  if (!shop) throw new Error('shop not found');
  const riders = await db
    .select({
      userId: deliveryAgents.userId,
      version: deliveryAgents.version,
      online: deliveryAgents.online,
      phone: users.phone,
    })
    .from(deliveryAgents)
    .innerJoin(users, eq(users.id, deliveryAgents.userId));
  const rider = riders.find((r) => (r.phone ?? '').endsWith(RIDER_PHONE_SUFFIX));
  if (!rider) throw new Error('test rider not found');
  const setting = async (key: string) => {
    const [row] = await db
      .select({ value: settings.value, version: settings.version })
      .from(settings)
      .where(and(eq(settings.key, key), eq(settings.cityId, city.id)));
    return row ?? null;
  };
  const enabled = await setting('delivery.agents_enabled');
  const timeout = await setting('delivery.offer_timeout_min');
  const show = (): void => {
    console.log(
      JSON.stringify({
        agentsEnabled: enabled?.value,
        offerTimeoutMin: timeout?.value,
        shopMode: shop.mode,
        riderOnline: rider.online,
      }),
    );
  };

  if (mode === 'status') show();
  else if (mode === 'on') {
    if (existsSync(STATE)) throw new Error(`${STATE} exists: run "off" first`);
    const saved: Saved = {
      agentsEnabled: enabled?.value ?? false,
      timeout: timeout?.value ?? 15,
      shopMode: shop.mode as 'agents' | 'self',
      riderOnline: rider.online,
    };
    writeFileSync(STATE, JSON.stringify(saved));
    await saveOperationalSetting(db, {
      key: 'delivery.agents_enabled',
      cityId: city.id,
      value: true,
      expectedVersion: enabled?.version ?? null,
      staffUserId: staff.id,
    });
    await saveOperationalSetting(db, {
      key: 'delivery.offer_timeout_min',
      cityId: city.id,
      value: 2,
      expectedVersion: timeout?.version ?? null,
      staffUserId: staff.id,
    });
    await setShopDeliveryMode(db, {
      scope: { all: true },
      staffUserId: staff.id,
      shopId: shop.id,
      mode: 'agents',
      note: 'Rider offer-lapse live test (Q-DC-B11-RUN), switched back after',
      expectedVersion: shop.version,
    });
    await setAgentOnline(db, { userId: rider.userId, online: true, expectedVersion: rider.version });
    console.log(
      'ON: Raipur riders on, 2-minute offers, Sharma Auto Parts uses MechDost riders, test rider online',
    );
  } else if (mode === 'off') {
    if (!existsSync(STATE)) throw new Error(`${STATE} not found: nothing to restore`);
    const saved = JSON.parse(readFileSync(STATE, 'utf8')) as Saved;
    const [s] = await db.select({ version: shops.version }).from(shops).where(eq(shops.id, shop.id));
    const [r] = await db
      .select({ version: deliveryAgents.version })
      .from(deliveryAgents)
      .where(eq(deliveryAgents.userId, rider.userId));
    await setAgentOnline(db, {
      userId: rider.userId,
      online: saved.riderOnline,
      expectedVersion: r?.version ?? rider.version,
    });
    await setShopDeliveryMode(db, {
      scope: { all: true },
      staffUserId: staff.id,
      shopId: shop.id,
      mode: saved.shopMode,
      note: 'Rider offer-lapse live test finished: mode restored',
      expectedVersion: s?.version ?? shop.version,
    });
    const t2 = await setting('delivery.offer_timeout_min');
    await saveOperationalSetting(db, {
      key: 'delivery.offer_timeout_min',
      cityId: city.id,
      value: saved.timeout,
      expectedVersion: t2?.version ?? null,
      staffUserId: staff.id,
    });
    const e2 = await setting('delivery.agents_enabled');
    await saveOperationalSetting(db, {
      key: 'delivery.agents_enabled',
      cityId: city.id,
      value: saved.agentsEnabled,
      expectedVersion: e2?.version ?? null,
      staffUserId: staff.id,
    });
    unlinkSync(STATE);
    console.log('OFF: everything restored');
  } else throw new Error('use status | on | off');
} finally {
  await sql.end();
}
