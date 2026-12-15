'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { track } from '@/lib/analytics';
import { switchLocalePath, type SiteLocale } from '@/lib/locale-path';

/** Where the language switch parks the scroll position for the page it is about to open (this tab only). */
export const RAIPUR_SCROLL_KEY = 'mechdost-raipur-scroll';

/** Writes the page view event and puts the page back where the language switch left it. Renders nothing. */
export function RaipurPageEffects({ locale }: { locale: SiteLocale }) {
  useEffect(() => {
    track('raipur_pilot_viewed', { locale });
    try {
      const saved = window.sessionStorage.getItem(RAIPUR_SCROLL_KEY);
      if (saved === null) return;
      window.sessionStorage.removeItem(RAIPUR_SCROLL_KEY);
      const y = Number(saved);
      // The two languages have the same sections, so the same offset lands on the same place.
      if (Number.isFinite(y) && y > 0) window.scrollTo({ top: y, behavior: 'instant' });
    } catch {
      // Storage can be blocked; the page then simply opens at the top.
    }
  }, [locale]);
  return null;
}

type LinkKind = 'whatsapp-hero' | 'whatsapp-final' | 'call' | 'adda';

function trackKind(kind: LinkKind): void {
  if (kind === 'whatsapp-hero') track('raipur_whatsapp_clicked', { position: 'hero' });
  else if (kind === 'whatsapp-final') track('raipur_whatsapp_clicked', { position: 'final' });
  else if (kind === 'call') track('raipur_call_clicked', {});
  else track('raipur_adda_clicked', {});
}

/**
 * A button-styled link that writes one analytics event when pressed (hard rule 9). WhatsApp and phone links are plain
 * anchors; the Ustaad Adda link is a client-side navigation so the page does not reload.
 */
export function PilotLink({
  kind,
  href,
  className,
  external = false,
  children,
}: {
  kind: LinkKind;
  href: string;
  className: string;
  external?: boolean;
  children: ReactNode;
}) {
  if (!external)
    return (
      <Link
        href={href}
        className={className}
        onClick={() => {
          trackKind(kind);
        }}
      >
        {children}
      </Link>
    );
  return (
    <a
      href={href}
      className={className}
      onClick={() => {
        trackKind(kind);
      }}
      {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener' } : {})}
    >
      {children}
    </a>
  );
}

/**
 * English / हिंदी switch for the pilot page: two large segments, the current one filled (colour only, no tick). The
 * other opens the same page in that language. A full document load on purpose, like the footer switch
 * (`language-switcher.tsx`: the locale proxy updates the language cookie only on a document request); the scroll
 * position travels in sessionStorage so the visitor stays on the same section.
 */
export function RaipurLanguageSwitch({
  current,
  label,
  english,
  hindi,
  tone = 'onNavy',
}: {
  current: SiteLocale;
  label: string;
  english: string;
  hindi: string;
  /** `onNavy` in the hero; `onPage` for the second switch at the foot of the page (the one a scrolled reader reaches). */
  tone?: 'onNavy' | 'onPage';
}) {
  const pathname = usePathname();
  const onNavy = tone === 'onNavy';
  const base =
    'press inline-flex min-h-11 min-w-20 items-center justify-center rounded-pill px-4 text-[15px] font-bold';
  const segment = (target: SiteLocale, text: string) => {
    if (target === current)
      return (
        <span
          aria-current="true"
          lang={target}
          className={`${base} ${onNavy ? 'bg-white text-navy' : 'bg-navy text-white'}`}
        >
          {text}
        </span>
      );
    const href = switchLocalePath(pathname, target);
    return (
      <a
        href={href}
        lang={target}
        hrefLang={target}
        data-track={`language_${target}`}
        className={`${base} ${onNavy ? 'text-white hover:bg-white/15' : 'text-ink hover:bg-line'} focus-visible:outline-3 focus-visible:outline-focus`}
        onClick={(e) => {
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          try {
            window.sessionStorage.setItem(RAIPUR_SCROLL_KEY, String(Math.round(window.scrollY)));
          } catch {
            // Blocked storage: the other language simply opens at the top.
          }
          window.location.assign(href + window.location.search + window.location.hash);
        }}
      >
        {text}
      </a>
    );
  };
  // One navigation landmark per page: the switch at the foot is a plain group.
  const Wrapper = onNavy ? 'nav' : 'div';
  return (
    <Wrapper
      aria-label={label}
      {...(onNavy ? {} : { role: 'group' })}
      className={`inline-flex items-center gap-1 rounded-pill p-1 ${onNavy ? 'bg-white/10' : 'bg-pill'}`}
    >
      {segment('en', english)}
      {segment('hi', hindi)}
    </Wrapper>
  );
}
