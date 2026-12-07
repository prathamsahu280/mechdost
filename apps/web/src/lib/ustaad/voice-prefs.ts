'use client';

import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import type { MeResponse } from '@mechdost/shared/ustaad/dto/members';
import { ustaadClient } from './client';

/** Admin switches for voice first (founder 2026-12-08; `ustaad.media.voice_first`, `ustaad.media.dictation`). */
export interface VoicePrefs {
  /** The mic is the biggest control on typing screens; off = the layout before. */
  first: boolean;
  /** Speak to type buttons (only while `first` is on). */
  dictation: boolean;
}

const ON: VoicePrefs = { first: true, dictation: true };

/** From the membership answer; anything missing means on (older API, the demo, a failed read). */
export function voicePrefsFrom(me: { voice?: MeResponse['voice'] } | null): VoicePrefs {
  const v = me?.voice;
  if (!v) return ON;
  return { first: v.first, dictation: v.first && v.dictation };
}

let cached: { at: number; prefs: Promise<VoicePrefs> } | null = null;
const TTL_MS = 5 * 60_000;

function loadPrefs(locale: string): Promise<VoicePrefs> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.prefs;
  const prefs = ustaadClient(locale)
    .then(async (c) => {
      const r = await c.me();
      return r.ok ? voicePrefsFrom(r.data) : ON;
    })
    .catch(() => ON);
  cached = { at: Date.now(), prefs };
  return prefs;
}

/**
 * The switches for this page (one read per five minutes, shared by every mic on the page). Starts as "on", the default
 * for both, so the normal layout never moves when the answer arrives; only a switched-off network changes after load.
 */
export function useVoicePrefs(): VoicePrefs {
  const locale = useLocale();
  const [prefs, setPrefs] = useState<VoicePrefs>(ON);
  useEffect(() => {
    let live = true;
    void loadPrefs(locale).then((p) => {
      if (live) setPrefs((cur) => (cur.first === p.first && cur.dictation === p.dictation ? cur : p));
    });
    return () => {
      live = false;
    };
  }, [locale]);
  return prefs;
}
