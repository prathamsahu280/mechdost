'use client';

import { useTranslations } from 'next-intl';

/**
 * The text under a video (spec 23 § 10a; WCAG 1.2.2): the author's typed summary as a labelled card, and a visible
 * "No captions" note when the video has none, so nobody has to discover it by playing.
 */
export function MediaTextNote({
  summary,
  captioned,
  video,
  tone = 'light',
}: {
  summary: string | null;
  captioned: boolean;
  video?: boolean;
  /** `dark` on the story viewer's navy screen (UI state audit 2026-11-29: ink text on navy failed contrast). */
  tone?: 'light' | 'dark';
}) {
  const t = useTranslations('ustaad.media');
  const text = summary?.trim() ? summary.trim() : null;
  if (!text && (!video || captioned)) return null;
  return (
    <div className="grid gap-1 px-4 pt-2 text-[15px] leading-relaxed">
      {text ? (
        <p className={tone === 'dark' ? 'text-white' : 'text-ink'} data-user-content>
          <span className="font-bold">{t('summaryOf')}: </span>
          {text}
        </p>
      ) : null}
      {video && !captioned ? (
        <p className={`text-sm ${tone === 'dark' ? 'text-white/85' : 'text-muted'}`}>{t('noCaptions')}</p>
      ) : null}
    </div>
  );
}
