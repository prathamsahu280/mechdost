'use client';

/**
 * A React key that changes only when another person takes over this page load (account A, then B, also through a
 * signed-out gap): whatever is under it is remounted, so none of A's component state is drawn as B's, and A's late
 * answers land on components that are gone. The same person (token refresh, tab focus), a guest signing in and a
 * sign-out keep the key, so a normal session never flickers, refetches or loses what was typed.
 */
import { useState } from 'react';

export interface AccountKey {
  /** The last signed-in account; kept while signed out. */
  id: string | null;
  n: number;
}

export function nextAccountKey(prev: AccountKey, id: string | null): AccountKey {
  if (id === null || id === prev.id) return prev;
  return { id, n: prev.id === null ? prev.n : prev.n + 1 };
}

export function useAccountKey(id: string | null): number {
  const [kept, setKept] = useState<AccountKey>({ id, n: 0 });
  const next = nextAccountKey(kept, id);
  // Adjusted while rendering (React's own pattern), so the old state is never drawn once with the new account.
  if (next !== kept) setKept(next);
  return next.n;
}
