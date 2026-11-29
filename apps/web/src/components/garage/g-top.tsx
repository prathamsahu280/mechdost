'use client';

import { ChevronLeft, Globe, Plus } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { MAX_BAYS } from '@/lib/garage/page-model';
import { LanguageSwitcher } from '../site/language-switcher';
import type { SiteLocale } from '@/lib/locale-path';

/**
 * My Garage's own top bar (founder 2026-11-29: full-screen like the demo; "its own top bar with back to MechDost, no
 * site header, no bottom tab bar, no account menus"): back to MechDost, the title with the bay count, the language
 * switch and "add vehicle". The theme follows the site's, so there is no toggle here.
 */
export function GTop({
  bays,
  onAdd,
  canAdd,
}: {
  bays: number | null;
  onAdd: (() => void) | null;
  canAdd: boolean;
}) {
  const t = useTranslations('garage');
  const lang = useTranslations('language');
  const locale = useLocale();
  const target: SiteLocale = locale === 'hi' ? 'en' : 'hi';
  const prefix = locale === 'hi' ? '/hi' : '';
  return (
    <header className="sticky top-0 z-20 print:hidden border-b border-(--g-edge) bg-(--g-night)/90 backdrop-blur-md">
      <div className="mx-auto flex min-h-14 max-w-[1080px] items-center gap-2 px-[max(12px,env(safe-area-inset-left))] py-1.5">
        <Link
          href={`${prefix}/`}
          data-track="garage_back"
          aria-label={t('g_backLabel')}
          className="g-icon-btn g-press shrink-0 no-underline"
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
          <span className="hidden min-[380px]:inline">{t('g_back')}</span>
        </Link>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="font-heading text-[22px] leading-tight font-extrabold">{t('title')}</h1>
          {bays === null ? null : (
            <p className="g-meta tabular-nums" aria-live="polite">
              {t('g_bays', { count: bays })}
            </p>
          )}
        </div>
        <LanguageSwitcher
          target={target}
          text={lang('other')}
          icon={<Globe aria-hidden="true" size={16} />}
        />
        {onAdd ? (
          <button
            type="button"
            data-track="garage_add_open"
            disabled={!canAdd}
            onClick={onAdd}
            aria-label={canAdd ? t('g_add') : t('g_limit', { max: MAX_BAYS })}
            className="g-icon-btn g-press shrink-0 disabled:opacity-40"
          >
            <Plus aria-hidden="true" className="size-5" />
          </button>
        ) : null}
      </div>
    </header>
  );
}
