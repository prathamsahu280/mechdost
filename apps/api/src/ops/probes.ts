/**
 * Probes for the ops alerts that talk to the outside world (founder 2026-12-02; runbook monitoring.md "Ops alerts"):
 * TLS certificate expiry and the WhatsApp number's health. Read-only, short timeouts, nothing secret returned or
 * logged. The callers cache them (hourly) so Meta and the hosts are not asked every 5 minutes.
 */
import { connect } from 'node:tls';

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
};

export interface WhatsAppHealth {
  /** 0 green, 1 yellow, 2 red or not connected; null = Meta did not say. */
  quality: number | null;
  /** People per 24 h; null = unlimited or unknown. */
  tierLimit: number | null;
  /** Days until the access token expires; null = never expires or unknown. */
  tokenDays: number | null;
}

interface PhoneFields {
  quality_rating?: string;
  messaging_limit_tier?: string;
  status?: string;
}
interface BusinessLimit {
  whatsapp_business_manager_messaging_limit?: string;
}
interface DebugToken {
  data?: { expires_at?: number; is_valid?: boolean };
}

/**
 * Phone number fields `quality_rating`, `messaging_limit_tier`, `status` and the token's `expires_at` from
 * `debug_token` (0 = never expires, a System User token). Each part is optional: a failure leaves it null.
 */
export async function whatsAppHealth(
  cfg: { phoneNumberId: string; accessToken: string; apiVersion: string },
  now: Date,
  fetchImpl: typeof fetch = fetch,
): Promise<WhatsAppHealth> {
  const base = `https://graph.facebook.com/${cfg.apiVersion}`;
  const auth = { authorization: `Bearer ${cfg.accessToken}` };
  const get = async <T>(url: string): Promise<T | null> => {
    try {
      const res = await fetchImpl(url, { headers: auth, signal: AbortSignal.timeout(8000) });
      return res.ok ? ((await res.json()) as T) : null;
    } catch {
      return null;
    }
  };
  const [phone, token] = await Promise.all([
    get<PhoneFields>(`${base}/${cfg.phoneNumberId}?fields=quality_rating,messaging_limit_tier,status`),
    get<DebugToken>(`${base}/debug_token?input_token=${encodeURIComponent(cfg.accessToken)}`),
  ]);
  let quality: number | null = null;
  if (phone) {
    const q = phone.quality_rating?.toUpperCase();
    quality = q === 'GREEN' ? 0 : q === 'YELLOW' ? 1 : q === 'RED' ? 2 : null;
    if (phone.status && !['CONNECTED', 'MIGRATED'].includes(phone.status.toUpperCase())) quality = 2;
  }
  // Meta moved the limit from the number to the business and calls the old field deprecated (read 2026-12-25): when it is gone, the new one
  // is asked for on its own, so that an answer without it costs nothing else.
  let tier = phone?.messaging_limit_tier;
  if (phone && tier === undefined) {
    const field = 'whatsapp_business_manager_messaging_limit';
    tier = (await get<BusinessLimit>(`${base}/${cfg.phoneNumberId}?fields=${field}`))?.[field];
  }
  const tierLimit = tier === undefined ? null : (TIER_LIMIT[tier] ?? null);
  let tokenDays: number | null = null;
  const expires = token?.data?.expires_at;
  if (token?.data?.is_valid === false) tokenDays = 0;
  else if (typeof expires === 'number' && expires > 0)
    tokenDays = (expires * 1000 - now.getTime()) / 86_400_000;
  return { quality, tierLimit, tokenDays };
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
