import type { UserRecord } from '@mechdost/db/repo';
import type { CustomerBlockLevel } from '@mechdost/shared/customers';
import type { Grant } from '@mechdost/shared/rbac';

/** The staff access clock of one two-step staff session (seconds for the window, ms for the last activity). */
export interface StaffWindow {
  lastActiveAtMs: number | null;
  idleSeconds: number;
  maxSeconds: number;
  /** The stored end of this window (set the first time it was seen): staff powers stay refused whatever the settings say. */
  endedReason: 'idle_expired' | 'max_age_expired' | null;
}

interface Entry {
  value: {
    user: UserRecord;
    grants: Grant[];
    blocks: CustomerBlockLevel[];
    sessionId: string | null;
    /** Staff access clock (two-step staff sessions only): the row's last activity and the admin's window (seconds). */
    staffWindow?: StaffWindow | null;
  };
  expiresAt: number;
}

/**
 * Per-instance cache of the resolved user + grants, keyed by the token's identity facts, so a signed-in
 * user costs zero DB queries per request for `ttlMs` (spec 13: "cache 60 s"). The key includes the sign-in time,
 * so every new sign-in loads fresh; within one sign-in, role changes and
 * deactivations therefore apply within `ttlMs` on every instance; sensitive routes also check revocation.
 * Holds no state that must be shared (rule 7) — losing it only costs a query.
 */
export class SessionCache {
  private readonly entries = new Map<string, Entry>();
  /** Invalidations per user since the epoch began (only users invalidated on this instance are listed). */
  private readonly generations = new Map<string, number>();
  private epoch = 0;

  constructor(
    private readonly ttlMs = 60_000,
    private readonly maxEntries = 20_000,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string) {
    const e = this.entries.get(key);
    if (!e) return undefined;
    if (e.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return e.value;
  }

  set(key: string, value: Entry['value']) {
    if (this.entries.size >= this.maxEntries) {
      // Maps iterate in insertion order: evict the oldest tenth.
      for (const k of [...this.entries.keys()].slice(0, Math.ceil(this.maxEntries / 10)))
        this.entries.delete(k);
    }
    this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }

  /**
   * The person's generation now. A session load captures it before it reads anything and stores its result with
   * `setIfCurrent`, so a load that raced an invalidation (sign-out, role change) never puts its stale session back
   * (security review 2026-12-08). Read as `<epoch>:<count>`: trimming the table starts a new epoch, so every load
   * in flight then is dropped too (it only costs a reload).
   */
  generation(userId: string): string {
    return `${String(this.epoch)}:${String(this.generations.get(userId) ?? 0)}`;
  }

  /** Stores the session only when no invalidation of that person happened since `generation` was read. */
  setIfCurrent(key: string, value: Entry['value'], generation: string): boolean {
    if (this.generation(value.user.id) !== generation) return false;
    this.set(key, value);
    return true;
  }

  /** Drop every entry for a user (after a role change, profile update or sign-out on this instance). */
  invalidateUser(userId: string) {
    for (const [k, e] of this.entries) if (e.value.user.id === userId) this.entries.delete(k);
    if (this.generations.size >= this.maxEntries) {
      this.generations.clear();
      this.epoch += 1;
    }
    this.generations.set(userId, (this.generations.get(userId) ?? 0) + 1);
  }
}
