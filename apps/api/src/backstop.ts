/**
 * Backstop ticks for loops that also have a LISTEN wake-up (egress 2026-12-08). The live relay (`live_outbox`) and the
 * WhatsApp bridge (`wa_inbound`) run at once on a Postgres NOTIFY; their timers only catch what a wake-up missed
 * (a lease that lapsed, the second wipe pass, a notify lost while the LISTEN connection reconnected). While LISTEN is
 * up, only every `everyNth` timer tick runs; while it is not (not configured, not yet ready, or failed) every tick
 * runs, exactly as before. So the fast timer stays the fallback and the quiet database is asked far less often.
 */
export function backstopGate(everyNth: number, listening: () => boolean): () => boolean {
  const n = Math.max(1, Math.floor(everyNth));
  let skipped = 0;
  return () => {
    if (!listening()) {
      skipped = 0;
      return true;
    }
    skipped += 1;
    if (skipped < n) return false;
    skipped = 0;
    return true;
  };
}
