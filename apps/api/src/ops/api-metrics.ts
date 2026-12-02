/**
 * The API's own request numbers for the ops alerts (founder 2026-12-02): counted in memory on the request path (two
 * integer adds and one array push, no I/O), handed to the database once a minute by a timer (`flushApiMetrics`), read
 * by the worker over all instances' last 5 minutes (5xx rate, p95, Razorpay webhook failures).
 */
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import type { OpsApiSample } from '@mechdost/db/repo';

/** At most this many latencies per minute are kept (a uniform sample past that), so memory stays flat under load. */
const MAX_LATENCIES = 4_000;

export function createApiMetrics(instance = `${hostname().slice(0, 40)}-${randomUUID().slice(0, 8)}`) {
  let requests = 0;
  let errors5xx = 0;
  let webhookFailures = 0;
  let latencies: number[] = [];
  return {
    instance,
    record(status: number, ms: number) {
      requests += 1;
      if (status >= 500) errors5xx += 1;
      if (latencies.length < MAX_LATENCIES) latencies.push(ms);
      else {
        // Reservoir sampling: every request has the same chance to be in the sample.
        const j = Math.floor(Math.random() * requests);
        if (j < MAX_LATENCIES) latencies[j] = ms;
      }
    },
    webhookFailure() {
      webhookFailures += 1;
    },
    /** The minute so far, and a fresh start. Null when nothing happened (no row is written). */
    take(now: Date): OpsApiSample | null {
      if (requests === 0 && webhookFailures === 0) return null;
      const sorted = latencies.sort((a, b) => a - b);
      const p95 =
        sorted.length === 0
          ? 0
          : (sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] ?? 0);
      const sample = {
        instance,
        windowEnd: now,
        requests,
        errors5xx: Math.min(errors5xx, requests),
        p95Ms: Math.round(p95),
        webhookFailures,
      };
      requests = 0;
      errors5xx = 0;
      webhookFailures = 0;
      latencies = [];
      return sample;
    },
  };
}

export type ApiMetrics = ReturnType<typeof createApiMetrics>;

/** The process-wide counter the request log and the webhook routes write to. */
export const apiMetrics = createApiMetrics();
