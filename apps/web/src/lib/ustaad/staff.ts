'use client';

/**
 * Staff view inside the network (founder 2026-12-02). Only a signed-in staff session (`role === 'admin'`) asks the API
 * what it may do (`GET /admin/ustaad/console`), once per page load (shared promise), so members never make the call
 * and never get any staff control. The API checks every staff action again; this only decides what to render.
 */
import { useEffect, useState } from 'react';
import { ConsoleCapsDto, type ConsoleCaps } from '@mechdost/shared/ustaad/dto/console';
import type { StaffItemTarget } from '@mechdost/shared/ustaad/dto/staff-items';
import { useSession } from '@/demo/session';
import { adminApi } from '@/lib/admin-api';
import { onAccountChange } from '../auth/account-switch';

let pending: Promise<ConsoleCaps | null> | null = null;

function loadCaps(locale: string): Promise<ConsoleCaps | null> {
  pending ??= adminApi(locale, '/admin/ustaad/console', ConsoleCapsDto).then((r) => (r.ok ? r.data : null));
  return pending;
}

/** Forget the cached answer (sign-out and a session that ended, `forgetAccountOnDevice`). */
export function resetUstaadStaffCaps(): void {
  pending = null;
}

// Another person: the previous one's capabilities are forgotten at once.
onAccountChange(resetUstaadStaffCaps);

/** The staff member's network capabilities, or null for members (and while unknown). */
export function useUstaadStaffCaps(locale: string): ConsoleCaps | null {
  const session = useSession();
  const staff = session?.role === 'admin';
  const [caps, setCaps] = useState<ConsoleCaps | null>(null);
  useEffect(() => {
    if (!staff) {
      setCaps(null);
      return;
    }
    let live = true;
    void loadCaps(locale).then((c) => {
      if (live) setCaps(c);
    });
    return () => {
      live = false;
    };
  }, [staff, locale]);
  return caps;
}

/** Staff tools show for moderators and read-only staff (read-only see report counts and the Admin link only). */
export function showsStaffTools(caps: ConsoleCaps | null): boolean {
  return !!caps && (caps.moderate || caps.read);
}

/** Decisions offered in place: keep only when the item has an open report; pin/feature are posts only. */
export function staffDecisionsFor(
  caps: ConsoleCaps | null,
  target: StaffItemTarget,
  openReports: number,
): ('keep' | 'remove' | 'warn' | 'restrict' | 'ban')[] {
  if (!caps?.moderate) return [];
  const base: ('keep' | 'remove' | 'warn' | 'restrict' | 'ban')[] =
    target === 'member' ? ['warn', 'restrict', 'ban'] : ['remove', 'warn', 'restrict', 'ban'];
  return openReports > 0 && target !== 'member' ? ['keep', ...base] : base;
}

export const BAN_DAY_CHOICES = [1, 7, 30, null] as const;
