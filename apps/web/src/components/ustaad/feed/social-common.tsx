'use client';

import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiResult } from '@/lib/orders-api';
import { avatarFace, createUrlCache } from '@/lib/ustaad/avatar';
import { initialSocial, rememberSocial } from '@/lib/ustaad/social-cache';
import { socialClient, type MediaKind, type SocialClient } from '@/lib/ustaad/social-client';
import type { Loaded } from '../common';

/**
 * Shared bits of the Ustaad feed and social screens (workstream D web): the loader hook on the social seam, error
 * words from API codes, the round initial avatar, and a signed picture that loads only when it nears the screen
 * (low data: nothing is fetched for cards the member never scrolls to; the box keeps its size, no layout shift).
 */

export function useSocial<T>(
  fn: (c: SocialClient) => Promise<ApiResult<T>>,
  key: string,
  /**
   * `keep`: start from the last answer this key saw and refresh quietly (no skeleton flash on coming back).
   * `hold`: when the key changes and nothing is remembered for the new one, keep showing the previous answer (flagged
   * `pending`) until the new one is ready, instead of wiping to a skeleton (Home's For you / Following, 2026-12-15).
   */
  opts: { keep?: boolean; hold?: boolean } = {},
): {
  loaded: Loaded<T>;
  /** The key `loaded` belongs to: the screen remounts its body when it changes, so no frame mixes two lists. */
  shownKey: string;
  /** True while a held answer of the previous key is on screen and the new key's answer is on its way. */
  pending: boolean;
  reload: () => void;
  refresh: () => void;
  sample: boolean;
  set: (data: T) => void;
} {
  const locale = useLocale();
  const keep = opts.keep === true;
  const hold = opts.hold === true;
  // The latest answer and the key it was asked for: a late answer of an old key can never land on a new one.
  const [answer, setAnswer] = useState<{ key: string; loaded: Loaded<T> }>(() => ({
    key,
    // The remembered value is what this same hook stored for this key, so it has this hook's type.
    loaded: keep ? (initialSocial(locale, key) as Loaded<T>) : { state: 'loading' },
  }));
  const [sample, setSample] = useState(false);
  const [tick, setTick] = useState(0);
  const remembered = keep ? (initialSocial(locale, key) as Loaded<T>) : null;
  let loaded: Loaded<T> = { state: 'loading' };
  let shownKey = key;
  let pending = false;
  if (answer.key === key) loaded = answer.loaded;
  else if (remembered?.state === 'ok') loaded = remembered;
  else if (hold && answer.loaded.state === 'ok') {
    loaded = answer.loaded;
    shownKey = answer.key;
    pending = true;
  }
  const silent = useRef(keep && initialSocial(locale, key).state === 'ok');
  const asked = useRef<string | null>(null);
  const showing = useRef(false);
  showing.current = loaded.state === 'ok';
  const run = useRef(fn);
  run.current = fn;
  useEffect(() => {
    let live = true;
    const changed = asked.current !== key;
    asked.current = key;
    // Quiet: something good is on screen for this key (remembered, or held from the last one): no skeleton.
    const quiet = silent.current || (changed && showing.current);
    const cached = keep && initialSocial(locale, key).state === 'ok';
    silent.current = false;
    if (!quiet) setAnswer({ key, loaded: { state: 'loading' } });
    socialClient(locale)
      .then(async (c) => {
        const r = await run.current(c);
        if (!live) return;
        setSample(c.sample);
        if (r.ok && keep) rememberSocial(locale, key, r.data);
        // A quiet refresh that fails keeps what is on screen when it was a remembered answer; a held list's failure shows.
        if (!r.ok && cached && quiet) return;
        setAnswer({
          key,
          loaded: r.ok ? { state: 'ok', data: r.data } : { state: 'error', status: r.status, code: r.code },
        });
      })
      .catch(() => {
        if (live && !(cached && quiet))
          setAnswer({ key, loaded: { state: 'error', status: 0, code: 'NETWORK' } });
      });
    return () => {
      live = false;
    };
  }, [locale, key, tick, keep]);
  const reload = useCallback(() => {
    setTick((n) => n + 1);
  }, []);
  const refresh = useCallback(() => {
    silent.current = true;
    setTick((n) => n + 1);
  }, []);
  const set = useCallback(
    (data: T) => {
      if (keep) rememberSocial(locale, key, data);
      setAnswer({ key, loaded: { state: 'ok', data } });
    },
    [keep, locale, key],
  );
  return { loaded, shownKey, pending, reload, refresh, sample, set };
}

/** The social client for event handlers (likes, sends): one per locale, loaded on demand. */
export function useSocialAction() {
  const locale = useLocale();
  return useCallback(() => socialClient(locale), [locale]);
}

/** Error words for an API code: the screen's own `err_CODE` first, then the shared ones, then the generic. */
export function useSocialError(ns: 'feed' | 'social') {
  const t = useTranslations(`ustaad.${ns}`);
  const l = useTranslations('ustaad.labels');
  const m = useTranslations('ustaad.media');
  return (code: string): string => {
    const key = `err_${code}`;
    if (t.has(key as 'send')) return t(key as 'send');
    if (m.has(key as 'err_MEDIA_TYPE')) return m(key as 'err_MEDIA_TYPE');
    if (l.has(key as 'err_generic')) return l(key as 'err_generic');
    if (code === 'RATE_LIMITED' || code === 'HTTP_429') return l('err_RATE_LIMITED');
    return l('err_generic');
  };
}

/** Name in the page's language when the member gave one (user content either way). */
export function useMemberName() {
  const locale = useLocale();
  return (m: { displayName: string; displayNameHi: string | null }): string =>
    locale === 'hi' && m.displayNameHi ? m.displayNameHi : m.displayName;
}

/** The first letter as the reader sees it (a whole Devanagari cluster, not half of one). */
function firstLetter(name: string): string {
  const first = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    .segment(name.trim())
    [Symbol.iterator]()
    .next();
  return first.done ? '?' : first.value.segment.toUpperCase();
}

// Background + text pairs that read in both themes: `success` and `ink` turn light in dark mode, so white initials on
// them failed contrast (UI state audit 2026-12-01); the soft tints use their own token text colour.
const AVATAR_TINTS = [
  'bg-navy text-white',
  'bg-accent-button text-white',
  'bg-success-bg text-success',
  'bg-info-bg text-info',
] as const;

/** The locale the avatar URL lookups run in (the cache is shared by every avatar on the page). */
let avatarLocale = 'en';
const avatarUrls = createUrlCache(async (mediaId) => {
  const r = await (await socialClient(avatarLocale)).mediaUrl(mediaId, 'image');
  return r.ok ? r.data.url : null;
});

/**
 * The member's own photo over the initials (optional profile photo, decision 2026-12-01). The box is the avatar's own
 * fixed size, so nothing moves; the signed URL is asked for only when the box nears the screen (200 px) and shared by
 * every avatar of the same member; a missing, removed or blocked photo leaves the initials showing. `alt=""`: the
 * name is always next to it.
 */
export function AvatarPhoto({ mediaId, size }: { mediaId: string; size: number }) {
  const locale = useLocale();
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (near || !box.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: '200px' },
    );
    io.observe(box.current);
    return () => {
      io.disconnect();
    };
  }, [near]);
  useEffect(() => {
    if (!near) return;
    let live = true;
    avatarLocale = locale;
    void avatarUrls.get(mediaId).then((u) => {
      if (!live) return;
      setUrl(u);
      setFailed(u === null);
    });
    return () => {
      live = false;
    };
  }, [near, locale, mediaId]);
  return (
    <span ref={box} aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-full">
      {url && avatarFace(mediaId, failed) === 'photo' ? (
        <Image
          src={url}
          alt=""
          width={size}
          height={size}
          unoptimized
          className="size-full object-cover"
          onError={() => {
            avatarUrls.forget(mediaId);
            setFailed(true);
          }}
        />
      ) : null}
    </span>
  );
}

/**
 * A round avatar: the member's optional photo when they added one, else their initial. Decorative; the name is always
 * next to it. The box has its final size from the start (no layout shift).
 */
const AVATAR_FONT_STEPS = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36] as const;

/** The initial's size: 42 % of the circle, snapped to the type scale (a 21 px or 9 px letter is off-scale). */
export function avatarFontSize(size: number): number {
  const want = size * 0.42;
  return AVATAR_FONT_STEPS.reduce(
    (best, step) => (Math.abs(step - want) < Math.abs(best - want) ? step : best),
    10,
  );
}

export function Avatar({
  name,
  id,
  size = 44,
  photoMediaId,
}: {
  name: string;
  id: string;
  size?: number;
  photoMediaId?: string | null | undefined;
}) {
  const tint = AVATAR_TINTS[id.charCodeAt(id.length - 1) % AVATAR_TINTS.length] ?? 'bg-navy text-white';
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: avatarFontSize(size) }}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-heading font-extrabold ${tint}`}
    >
      {firstLetter(name)}
      {photoMediaId ? <AvatarPhoto mediaId={photoMediaId} size={size} /> : null}
    </span>
  );
}

/**
 * A member's picture by media id: the signed URL is asked for only when the box comes near the screen (200 px), the
 * box has its final size from the start (width/height from the API), and `next/image` runs `unoptimized` (the URL is
 * already a sized, signed WebP from the pipeline).
 */
export function SignedImage({
  mediaId,
  alt,
  width,
  height,
  kind = 'image',
  className = '',
  eager = false,
  fill = false,
  sizes,
}: {
  mediaId: string;
  alt: string;
  width: number | null;
  height: number | null;
  kind?: MediaKind;
  className?: string;
  eager?: boolean;
  /** Fill a parent box that sets its own size (the feed's photo mosaic tiles); the photo is cropped to cover it. */
  fill?: boolean;
  sizes?: string;
}) {
  const locale = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [near, setNear] = useState(eager);
  const w = width ?? 1080;
  const h = height ?? 810;
  useEffect(() => {
    if (near || !box.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: '200px' },
    );
    io.observe(box.current);
    return () => {
      io.disconnect();
    };
  }, [near]);
  useEffect(() => {
    if (!near) return;
    let live = true;
    void socialClient(locale)
      .then((c) => c.mediaUrl(mediaId, kind))
      .then((r) => {
        if (live && r.ok) setUrl(r.data.url);
      });
    return () => {
      live = false;
    };
  }, [near, locale, mediaId, kind]);
  return (
    <div
      ref={box}
      style={fill ? undefined : { aspectRatio: `${String(w)} / ${String(h)}` }}
      className={`${fill ? 'absolute inset-0' : 'relative w-full'} overflow-hidden bg-surface-alt ${className}`}
    >
      {url && fill ? (
        <Image src={url} alt={alt} fill sizes={sizes ?? '100vw'} unoptimized className="object-cover" />
      ) : url ? (
        <Image src={url} alt={alt} width={w} height={h} unoptimized className="size-full object-cover" />
      ) : alt ? (
        <span role="img" aria-label={alt} aria-busy="true" className="skeleton absolute inset-0" />
      ) : (
        <span aria-hidden="true" className="skeleton absolute inset-0" />
      )}
    </div>
  );
}
