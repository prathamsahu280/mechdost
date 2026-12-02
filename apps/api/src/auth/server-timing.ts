/**
 * Stage timing of one request, for the `Server-Timing` header and the API log (sign-in speed, founder 2026-12-02).
 * Stages that run side by side are each timed on their own, so their sum can exceed `total`. Names are short codes,
 * never ids or typed text. Callers set the header on successful answers only (a failed sign-in's split could tell a
 * known account from an unknown one).
 */
export class StageTimer {
  private readonly began: number;
  private readonly stages = new Map<string, number>();

  constructor(private readonly now: () => number = () => performance.now()) {
    this.began = now();
  }

  /** Awaits `work`, adding its duration to `name` (a stage that runs twice adds up), whether it settles or throws. */
  async time<T>(name: string, work: Promise<T> | (() => Promise<T>)): Promise<T> {
    const at = this.now();
    try {
      return await (typeof work === 'function' ? work() : work);
    } finally {
      this.stages.set(name, (this.stages.get(name) ?? 0) + (this.now() - at));
    }
  }

  /** Whole milliseconds per stage plus `total`, for a log line. */
  props(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [name, ms] of this.stages) out[`${name}Ms`] = Math.round(ms);
    out.totalMs = Math.round(this.now() - this.began);
    return out;
  }

  /** `name;dur=12.3, …, total;dur=…` (RFC: W3C Server Timing). */
  header(): string {
    const parts = [...this.stages].map(([name, ms]) => `${name};dur=${ms.toFixed(1)}`);
    parts.push(`total;dur=${(this.now() - this.began).toFixed(1)}`);
    return parts.join(', ');
  }
}
