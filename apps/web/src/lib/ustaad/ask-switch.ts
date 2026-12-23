'use client';

import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import type { MeResponse } from '@mechdost/shared/ustaad/dto/members';
import { ustaadClient } from './client';

/** Whether questions can be asked (admin switch `ustaad.posts.types.question`): only a clear "no" hides asking. */
export function canAskFrom(me: Pick<MeResponse, 'canAsk'> | null): boolean {
  return me?.canAsk !== false;
}

let cached: { at: number; on: Promise<boolean> } | null = null;
const TTL_MS = 5 * 60_000;

function load(locale: string): Promise<boolean> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.on;
  const on = ustaadClient(locale)
    .then(async (c) => {
      const r = await c.me();
      return canAskFrom(r.ok ? r.data : null);
    })
    .catch(() => true);
  cached = { at: Date.now(), on };
  return on;
}

/**
 * The switch for every "ask" entry of the page (one read per five minutes for all of them). Starts on, so the usual page never
 * moves; the API refuses a question while it is off, whatever the screen shows.
 */
export function useCanAsk(): boolean {
  const locale = useLocale();
  const [on, setOn] = useState(true);
  useEffect(() => {
    let live = true;
    void load(locale).then((v) => {
      if (live) setOn(v);
    });
    return () => {
      live = false;
    };
  }, [locale]);
  return on;
}
