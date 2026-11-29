/**
 * Email-verification sync helpers (SIM-LEAD-1, 2026-11-27). No Firebase import: these run on pages that never load
 * it. The Firebase ID token carries `email_verified` as of its last refresh, so a tab or device that was already
 * open keeps saying "verify your email" until something forces a refresh. This file holds the two small pieces
 * that decide when to ask (a throttle, and a same-browser ping from the tab where the link was opened).
 */

/** Focus-triggered re-checks happen at most this often (one Google round trip each). */
export const RECHECK_MIN_GAP_MS = 60_000;

export const EMAIL_VERIFIED_CHANNEL = 'mechdost-email-verified';

/** A throttle: returns true when a check may run now, and then holds for `gapMs`. */
export function createRecheckThrottle(gapMs: number, now: () => number = Date.now): () => boolean {
  let last = Number.NEGATIVE_INFINITY;
  return () => {
    const t = now();
    if (t - last < gapMs) return false;
    last = t;
    return true;
  };
}

export interface VerifiedPing {
  type: 'email_verified';
  at: number;
}

/** Where pings travel; the default is BroadcastChannel with a `storage`-event fallback. Injectable for tests. */
export interface PingPort {
  post: (message: VerifiedPing) => void;
  listen: (onPing: (message: VerifiedPing) => void) => () => void;
}

function browserPort(): PingPort | null {
  if (typeof window === 'undefined') return null;
  return {
    post(message) {
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel(EMAIL_VERIFIED_CHANNEL);
          ch.postMessage(message);
          ch.close();
        }
      } catch {
        // no BroadcastChannel: the storage event below still reaches other tabs
      }
      try {
        window.localStorage.setItem(EMAIL_VERIFIED_CHANNEL, String(message.at));
      } catch {
        // storage blocked: nothing else to do
      }
    },
    listen(onPing) {
      let ch: BroadcastChannel | null = null;
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          ch = new BroadcastChannel(EMAIL_VERIFIED_CHANNEL);
          ch.onmessage = () => {
            onPing({ type: 'email_verified', at: Date.now() });
          };
        }
      } catch {
        ch = null;
      }
      const onStorage = (e: StorageEvent) => {
        if (e.key === EMAIL_VERIFIED_CHANNEL) onPing({ type: 'email_verified', at: Date.now() });
      };
      window.addEventListener('storage', onStorage);
      return () => {
        window.removeEventListener('storage', onStorage);
        ch?.close();
      };
    },
  };
}

/** Tell the other tabs of this browser that the email was just verified here. */
export function announceEmailVerified(port: PingPort | null = browserPort()): void {
  port?.post({ type: 'email_verified', at: Date.now() });
}

/** Call `onPing` when another tab announces a verification. Returns the stop function. */
export function watchEmailVerified(onPing: () => void, port: PingPort | null = browserPort()): () => void {
  if (!port) return () => undefined;
  return port.listen(() => {
    onPing();
  });
}
