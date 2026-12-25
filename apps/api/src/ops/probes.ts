/**
 * Probes for the ops alerts that talk to the outside world (founder 2026-12-02; runbook monitoring.md "Ops alerts"):
 * TLS certificate expiry and the WhatsApp number's health. Read-only, short timeouts, nothing secret returned or
 * logged. The callers cache them (hourly) so Meta and the hosts are not asked every 5 minutes.
 */
import { connect } from 'node:tls';
import { NO_DAILY_LIMIT } from '@mechdost/shared/whatsapp-campaign';

/** Whole days until the host's certificate expires (negative = expired); throws on a connection failure. */
export function tlsDaysLeft(
  host: string,
  now: Date,
  opts: { port?: number; timeoutMs?: number } = {},
): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = connect(
      {
        host,
        port: opts.port ?? 443,
        servername: host,
        timeout: opts.timeoutMs ?? 8000,
        rejectUnauthorized: false,
      },
      () => {
        const cert = socket.getPeerCertificate();
        socket.end();
        const until = cert.valid_to ? Date.parse(cert.valid_to) : NaN;
        if (!Number.isFinite(until)) {
          reject(new Error('no_certificate'));
          return;
        }
        resolve((until - now.getTime()) / 86_400_000);
      },
    );
    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error('timeout'));
    });
    socket.on('error', (err) => {
      socket.destroy();
      reject(err instanceof Error ? err : new Error('tls_error'));
    });
  });
}

/** Meta's messaging limit tiers: unique people a business may message in 24 hours. */
const TIER_LIMIT: Record<string, number> = {
  TIER_50: 50,
  TIER_250: 250,
  TIER_1K: 1_000,
  TIER_2K: 2_000,
  TIER_10K: 10_000,
  TIER_100K: 100_000,
  TIER_UNLIMITED: NO_DAILY_LIMIT,
};

export interface WhatsAppHealth {
  /** 0 green, 1 yellow, 2 red or not connected; null = Meta did not say. */
  quality: number | null;
  /** People per 24 h (`NO_DAILY_LIMIT` = no limit); null = Meta did not say. */
  tierLimit: number | null;
  /** Days until the access token expires; null = never expires or unknown. */
  tokenDays: number | null;
}

interface PhoneFields {
  quality_rating?: string;
  status?: string;
}
interface DebugToken {
  data?: { expires_at?: number; is_valid?: boolean };
}

interface MetaNumber {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
}

/** Fields of our number on Meta's side; null = no answer. */
async function numberFields<T>(cfg: MetaNumber, fields: string, fetchImpl: typeof fetch): Promise<T | null> {
  try {
    const res = await fetchImpl(
      `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}?fields=${fields}`,
      { headers: { authorization: `Bearer ${cfg.accessToken}` }, signal: AbortSignal.timeout(8000) },
    );
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** The rating and the state of our number: 0 green, 1 yellow, 2 red or not connected; `quality: null` = no rating yet. null = no answer. */
export async function whatsAppRating(
  cfg: MetaNumber,
  fetchImpl: typeof fetch = fetch,
): Promise<{ quality: number | null } | null> {
  const phone = await numberFields<PhoneFields>(cfg, 'quality_rating,status', fetchImpl);
  if (!phone) return null;
  if (phone.status && !['CONNECTED', 'MIGRATED'].includes(phone.status.toUpperCase())) return { quality: 2 };
  const q = phone.quality_rating?.toUpperCase();
  return { quality: q === 'GREEN' ? 0 : q === 'YELLOW' ? 1 : q === 'RED' ? 2 : null };
}

/**
 * How many new people a day Meta lets us write to; null = no answer, or a word we do not know. The limit belongs to the business now
 * (`whatsapp_business_manager_messaging_limit`); the number's own field is deprecated and only asked for when the new one says nothing
 * (docs "Messaging limits" and our own number, both read 2026-12-25). Asked apart from the rating, so that neither can cost us the other.
 */
export async function whatsAppDailyLimit(
  cfg: MetaNumber,
  fetchImpl: typeof fetch = fetch,
): Promise<number | null> {
  for (const field of ['whatsapp_business_manager_messaging_limit', 'messaging_limit_tier'] as const) {
    const tier = (await numberFields<Partial<Record<typeof field, string>>>(cfg, field, fetchImpl))?.[field];
    const limit = tier === undefined ? undefined : TIER_LIMIT[tier];
    if (limit !== undefined) return limit;
  }
  return null;
}

/**
 * The rating, the daily limit and the token's `expires_at` from `debug_token` (0 = never expires, a System User token). Each part is
 * optional: a failure leaves it null.
 */
export async function whatsAppHealth(
  cfg: { phoneNumberId: string; accessToken: string; apiVersion: string },
  now: Date,
  fetchImpl: typeof fetch = fetch,
): Promise<WhatsAppHealth> {
  const debugToken = async (): Promise<DebugToken | null> => {
    try {
      const res = await fetchImpl(
        `https://graph.facebook.com/${cfg.apiVersion}/debug_token?input_token=${encodeURIComponent(cfg.accessToken)}`,
        { headers: { authorization: `Bearer ${cfg.accessToken}` }, signal: AbortSignal.timeout(8000) },
      );
      return res.ok ? ((await res.json()) as DebugToken) : null;
    } catch {
      return null;
    }
  };
  const [rating, tierLimit, token] = await Promise.all([
    whatsAppRating(cfg, fetchImpl),
    whatsAppDailyLimit(cfg, fetchImpl),
    debugToken(),
  ]);
  let tokenDays: number | null = null;
  const expires = token?.data?.expires_at;
  if (token?.data?.is_valid === false) tokenDays = 0;
  else if (typeof expires === 'number' && expires > 0)
    tokenDays = (expires * 1000 - now.getTime()) / 86_400_000;
  return { quality: rating?.quality ?? null, tierLimit, tokenDays };
}

/** A value refreshed at most every `ttlMs`; a failure keeps the last value until it is twice as old. */
export function cachedProbe<T>(ttlMs: number, read: () => Promise<T>, now: () => number = Date.now) {
  let value: T | null = null;
  let at = 0;
  return async (): Promise<T | null> => {
    if (value !== null && now() - at < ttlMs) return value;
    try {
      value = await read();
      at = now();
    } catch {
      if (now() - at >= 2 * ttlMs) value = null;
    }
    return value;
  };
}
