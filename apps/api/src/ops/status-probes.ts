/** The status report's reachability probes: the public website and the database-backed API routes, timed. */
import type { StatusProbe } from '@mechdost/shared/ops-copy';
import type { ProbeResult } from './status-report';

export function statusProbeTargets(
  webBaseUrl: string,
  apiUrl: string | null,
): { name: StatusProbe; url: string }[] {
  const web = webBaseUrl.replace(/\/$/, '');
  const targets: { name: StatusProbe; url: string }[] = [{ name: 'web', url: `${web}/` }];
  if (apiUrl) {
    const api = apiUrl.replace(/\/$/, '');
    targets.push(
      { name: 'api', url: `${api}/ready` },
      { name: 'catalogue', url: `${api}/v1/catalogue/products?limit=1` },
      { name: 'pincode', url: `${api}/v1/geo/pincode/492001` },
    );
  }
  return targets;
}

export function createStatusProbes(
  targets: { name: StatusProbe; url: string }[],
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 8_000,
): () => Promise<ProbeResult[]> {
  return () =>
    Promise.all(
      targets.map(async (t): Promise<ProbeResult> => {
        const started = performance.now();
        try {
          const res = await fetchImpl(t.url, {
            headers: { 'user-agent': 'mechdost-status-report' },
            signal: AbortSignal.timeout(timeoutMs),
          });
          await res.body?.cancel().catch(() => undefined);
          return { name: t.name, ok: res.ok, ms: performance.now() - started };
        } catch {
          return { name: t.name, ok: false, ms: performance.now() - started };
        }
      }),
    );
}
