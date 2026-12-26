'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { localePath } from '@/lib/locale-path';

/**
 * The signed-out start of an application (founder 2026-12-26: the invited mechanics must get to the form). Most people here are new,
 * so the first button creates the account. With "Sign in" alone, invited mechanics met a password they never had and
 * ended in "Forgot password". Both ways come back to the form.
 */
export function ApplyStart({ path }: { path: string }) {
  const t = useTranslations('apply');
  const locale = useLocale();
  const login = localePath('/login', locale);
  const next = `next=${encodeURIComponent(localePath(path, locale))}`;
  return (
    <>
      <p className="text-base text-ink">{t('startNew')}</p>
      <Link
        href={`${login}?mode=signup&${next}`}
        data-track="apply_create_account"
        className="press inline-flex min-h-12 items-center justify-center rounded-button bg-accent-button px-5 text-base font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {t('startNewCta')}
      </Link>
      <p className="text-center text-base text-muted">
        {t('startHave')}{' '}
        <Link
          href={`${login}?${next}`}
          data-track="apply_sign_in"
          className="inline-flex min-h-11 items-center font-bold text-accent-soft-text underline-offset-4 hover:underline aria-disabled:cursor-default aria-disabled:no-underline aria-disabled:text-muted"
        >
          {t('startHaveCta')}
        </Link>
      </p>
    </>
  );
}
