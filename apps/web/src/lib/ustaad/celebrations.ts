import { celebrationKey, celebrationsDue, type Celebration } from '@mechdost/shared/ustaad/medals';
import type { MyCard } from '@mechdost/shared/ustaad/dto/verification';

/** Per-device memory of moments already shown (a convenience only: losing it at worst replays a recent moment). */
export const CELEBRATED_KEY = 'mechdost.ustaad.celebrated';
const MAX_KEPT = 60;

export function readCelebrated(storage: Pick<Storage, 'getItem'> | null): Set<string> {
  try {
    const raw = storage?.getItem(CELEBRATED_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function markCelebrated(storage: Pick<Storage, 'getItem' | 'setItem'> | null, c: Celebration): void {
  try {
    const seen = [...readCelebrated(storage), celebrationKey(c)];
    storage?.setItem(CELEBRATED_KEY, JSON.stringify([...new Set(seen)].slice(-MAX_KEPT)));
  } catch {
    // Storage blocked (private window): the moment may show again next time, nothing breaks.
  }
}

/** Moments due for this card on this device, from real award and level dates only. */
export function momentsFor(card: MyCard, seen: ReadonlySet<string>, now = new Date()): Celebration[] {
  return celebrationsDue(
    {
      badges: card.badges.filter((b) => b.held).map((b) => ({ code: b.code, awardedAt: b.awardedAt })),
      level: card.current,
      levelSince: card.levelSince,
    },
    seen,
    now,
  );
}
