import { log, safeError } from '../logger';

/**
 * Off the reply path (founder 2026-12-01: "make sure u don't slow the api down"): `push` only appends to an array;
 * rows are written in one multi-row insert every `intervalMs` or when `maxRows` are waiting. A failed write is logged
 * and dropped (cost estimates and the masked chat log are not worth retrying into a broken database). Bounded: past
 * `capacity` waiting rows, new rows are dropped and counted.
 */
export class BufferedWriter<T> {
  private rows: T[] = [];
  private timer: NodeJS.Timeout | null = null;
  private flushing: Promise<void> | null = null;
  private dropped = 0;

  constructor(
    private readonly name: string,
    private readonly write: (rows: T[]) => Promise<void>,
    private readonly opts: { intervalMs?: number; maxRows?: number; capacity?: number } = {},
  ) {}

  push(row: T): void {
    if (this.rows.length >= (this.opts.capacity ?? 5_000)) {
      this.dropped++;
      return;
    }
    this.rows.push(row);
    if (this.rows.length >= (this.opts.maxRows ?? 100)) void this.flush();
    else if (!this.timer) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.flush();
      }, this.opts.intervalMs ?? 5_000);
      this.timer.unref();
    }
  }

  /** Write what is waiting now (also on shutdown). Never throws. */
  async flush(): Promise<void> {
    if (this.flushing) await this.flushing;
    if (this.rows.length === 0) return;
    const batch = this.rows;
    this.rows = [];
    this.flushing = this.write(batch)
      .catch((err: unknown) => {
        log('warn', `${this.name}_write_failed`, { rows: batch.length, ...safeError(err) });
      })
      .finally(() => {
        this.flushing = null;
      });
    await this.flushing;
    if (this.dropped > 0) {
      log('warn', `${this.name}_dropped`, { rows: this.dropped });
      this.dropped = 0;
    }
  }

  get waiting(): number {
    return this.rows.length;
  }
}
