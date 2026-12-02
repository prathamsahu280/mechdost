/**
 * Sign-in speed pass 2 (2026-12-02): while the sign-in form is being filled in, ask the API to open its connections to
 * Cloudflare and Firebase (`POST /v1/auth/warm`), so the sign-in request skips the TLS handshakes (production
 * `srvBotMs` median 487 ms was a cold connection; warm ~40 ms). No body, no account, no effect on any state; at most
 * once per {@link WARM_API_EVERY_MS} per page (the API also throttles for the whole process). Light: no Firebase.
 */
export const WARM_API_EVERY_MS = 15_000;

let last = -Infinity;

/** True when a warm request should go now (and remembers it went). Exported for tests. */
export function shouldWarm(now: number): boolean {
  if (now - last < WARM_API_EVERY_MS) return false;
  last = now;
  return true;
}

/** Fire and forget; a failure changes nothing (the sign-in just opens its own connections). */
export function warmSignInApi(apiOrigin: string | null, now: number = Date.now()): void {
  if (!apiOrigin || !shouldWarm(now)) return;
  void fetch(`${apiOrigin}/v1/auth/warm`, { method: 'POST', credentials: 'omit', keepalive: true }).catch(
    () => undefined,
  );
}

/** Tests only: forget the last warm-up. */
export function resetWarmForTests(): void {
  last = -Infinity;
}
