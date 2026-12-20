'use client';

import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import type { MeResponse } from '@mechdost/shared/ustaad/dto/members';
import { ustaadClient } from './client';

/** Admin switches for voice first (founder 2026-12-08; `ustaad.media.voice_first`, `ustaad.media.dictation`). */
export interface VoicePrefs {
  /** The mic is the biggest control on typing screens; off = the layout before. */
  first: boolean;
  /** Speak to type buttons (only while `first` is on; off by default until the founder answers Q-VOICE-1). */
  dictation: boolean;
  /** Speak to type goes through Sarvam AI on the server (founder 2026-12-20); false = the browser's own speech service. */
  cloud: boolean;
}

/** The defaults: voice-first layout on, Speak to type off (lead 2026-12-08, Q-VOICE-1). */
const DEFAULT: VoicePrefs = { first: true, dictation: false, cloud: false };

/** From the membership answer; anything missing means the defaults (older API, a failed read). */
export function voicePrefsFrom(me: { voice?: MeResponse['voice'] } | null): VoicePrefs {
  const v = me?.voice;
  if (!v) return DEFAULT;
  const dictation = v.first && v.dictation;
  return { first: v.first, dictation, cloud: dictation && v.cloud === true };
}

let cached: { at: number; prefs: Promise<VoicePrefs> } | null = null;
const TTL_MS = 5 * 60_000;

function loadPrefs(locale: string): Promise<VoicePrefs> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.prefs;
  const prefs = ustaadClient(locale)
    .then(async (c) => {
      const r = await c.me();
      return r.ok ? voicePrefsFrom(r.data) : DEFAULT;
    })
    .catch(() => DEFAULT);
  cached = { at: Date.now(), prefs };
  return prefs;
}

/**
 * The switches for this page (one read per five minutes, shared by every mic on the page). Starts at the defaults
 * (voice first on, Speak to type off), so the default layout renders first and never moves; only an admin who changed
 * a switch sees the change after the read.
 */
export function useVoicePrefs(): VoicePrefs {
  const locale = useLocale();
  const [prefs, setPrefs] = useState<VoicePrefs>(DEFAULT);
  useEffect(() => {
    let live = true;
    void loadPrefs(locale).then((p) => {
      if (live)
        setPrefs((cur) =>
          cur.first === p.first && cur.dictation === p.dictation && cur.cloud === p.cloud ? cur : p,
        );
    });
    return () => {
      live = false;
    };
  }, [locale]);
  return prefs;
}
