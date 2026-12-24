/**
 * When a member was last in the network (`ustaad_members.last_active_at`; spec 23 § 21-SET). Every member request passes here, so
 * this process remembers whom it stamped in the last minute and sends nothing for the rest: no pooled connection is taken, and
 * parallel requests of one member never queue for the same row. The condition inside the statement stays the guard between
 * processes. The answer never waits for the stamp and never fails because of it; a stamp that keeps failing is logged, at most
 * once a minute and without the member.
 */
import { touchUstaadMemberActive, USTAAD_ACTIVE_REFRESH_MS } from '@mechdost/db/repo';
import { log, safeError } from '../logger';
import type { AppDeps } from '../types';

const MAX_REMEMBERED = 5000;
const WARN_EVERY_MS = 60_000;

export class VisitStamp {
  /** Member id → when this process last sent the statement (also a failed one: a broken database is not asked again at once). */
  private readonly sent = new Map<string, number>();
  private warnedAt = -Infinity;

  constructor(
    private readonly touch: typeof touchUstaadMemberActive = touchUstaadMemberActive,
    private readonly max = MAX_REMEMBERED,
  ) {}

  get remembered(): number {
    return this.sent.size;
  }

  mark(db: AppDeps['db'], member: { id: string; userId: string }): void {
    const now = Date.now();
    const last = this.sent.get(member.id);
    if (last !== undefined && now - last <= USTAAD_ACTIVE_REFRESH_MS) return;
    if (this.sent.size >= this.max) this.makeRoom(now);
    this.sent.set(member.id, now);
    this.touch(db, member.userId, new Date(now)).catch((err: unknown) => {
      this.warn(err);
    });
  }

  /** Entries older than a minute decide nothing any more. All of them fresh: start empty, the statement's own condition holds. */
  private makeRoom(now: number): void {
    for (const [id, at] of this.sent) if (now - at > USTAAD_ACTIVE_REFRESH_MS) this.sent.delete(id);
    if (this.sent.size >= this.max) this.sent.clear();
  }

  private warn(err: unknown): void {
    const now = Date.now();
    if (now - this.warnedAt < WARN_EVERY_MS) return;
    this.warnedAt = now;
    log('warn', 'ustaad_visit_stamp_failed', safeError(err));
  }
}

/** One for the whole process: the member guards of all route files share it. */
export const visitStamp = new VisitStamp();
