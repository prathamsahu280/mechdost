/** One product to put back: its slug and the date it was saved. */
export interface Restorable {
  slug: string;
  addedAt: string;
}
export interface RestoreAnswer {
  code: string | null;
  retryAfterSeconds?: number | undefined;
}

/**
 * Undo after a bulk removal (review finding B, 2026-12-16): put the products back a few requests at a time (the API
 * allows 120 a minute per person, a whole list is up to 100). A 429 waits for its Retry-After (default 5 s, at most
 * 30 s) and asks again for that product, up to `maxTries`; any other refusal counts as failed and is not repeated. If
 * the signed-in account changed (`STALE_SESSION`) nothing more is sent. Resolves to the products that did not return.
 */
export async function restoreMany(
  list: readonly Restorable[],
  send: (item: Restorable) => Promise<RestoreAnswer>,
  options: { concurrency?: number; maxTries?: number; wait?: (ms: number) => Promise<void> } = {},
): Promise<Restorable[]> {
  const {
    concurrency = 4,
    maxTries = 5,
    wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  } = options;
  const failed: Restorable[] = [];
  let next = 0;
  let stop = false;
  async function worker(): Promise<void> {
    while (!stop) {
      const item = list[next];
      next += 1;
      if (!item) return;
      for (let tries = 1; ; tries += 1) {
        const answer = await send(item);
        if (answer.code === null) break;
        if (answer.code === 'STALE_SESSION') {
          stop = true;
          return;
        }
        if (answer.code === 'RATE_LIMITED' && tries < maxTries) {
          await wait(Math.min(30, answer.retryAfterSeconds ?? 5) * 1000);
          continue;
        }
        failed.push(item);
        break;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, () => worker()));
  return failed;
}
