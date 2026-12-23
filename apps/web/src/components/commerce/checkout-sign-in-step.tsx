'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { track } from '@/lib/analytics';

const button =
  'press inline-flex min-h-12 w-full items-center justify-center rounded-button px-6 text-sm font-bold';
const primary = `${button} bg-accent-button text-white hover:bg-accent-button-hover`;
const secondary = `${button} border border-input-border bg-surface text-ink hover:bg-pill`;

/**
 * The first step of the checkout for someone who is not signed in (spec 03 "Sign in before the form", founder
 * 2026-12-23): said before any field, not after the last button. A new buyer goes straight to "Create account"; whoever
 * has an account signs in with one tap; both come back here with the cart. `ended`: this browser's sign-in was ended from
 * outside (`session-ended.ts`) while they were here, so they have an account and only sign in again.
 */
export default function CheckoutSignInStep({
  prefix,
  ended,
  typed,
}: {
  prefix: string;
  ended: boolean;
  /** The form was already being filled in: say that nothing has to be typed twice. */
  typed: boolean;
}) {
  const t = useTranslations('checkout');
  const heading = useRef<HTMLHeadingElement>(null);
  const reason = ended ? 'session_ended' : 'guest';
  useEffect(() => {
    track('checkout_sign_in_shown', { reason });
    // It took the place of the form the person was typing in: their keyboard and screen reader follow. On an ordinary
    // visit the focus is left alone.
    if (ended && document.activeElement === document.body) heading.current?.focus();
  }, [ended, reason]);
  const login = `${prefix}/login`;
  const next = `next=${encodeURIComponent(`${prefix}/checkout`)}`;
  const signIn = (
    <Link
      href={`${login}?${next}`}
      className={ended ? primary : secondary}
      onClick={() => {
        track('checkout_sign_in_chosen', { choice: 'sign_in', reason });
      }}
    >
      {t('signInCta')}
    </Link>
  );
  return (
    <section
      aria-labelledby="checkout-sign-in-title"
      className="rounded-card border border-line-card bg-surface p-6 shadow-card tab:p-8"
    >
      <h2
        id="checkout-sign-in-title"
        ref={heading}
        tabIndex={-1}
        className="font-heading text-xl font-extrabold text-ink"
      >
        {t(ended ? 'signInAgainTitle' : 'signInTitle')}
      </h2>
      <p className="mt-2 max-w-prose text-[15px] leading-6 text-ink">
        {t(ended ? 'signInAgainBody' : 'signInBody')} {typed ? t('signInTyped') : null}
      </p>
      {ended ? (
        <div className="mt-6 max-w-sm">{signIn}</div>
      ) : (
        <div className="mt-6 max-w-sm">
          <Link
            href={`${login}?mode=signup&${next}`}
            className={primary}
            onClick={() => {
              track('checkout_sign_in_chosen', { choice: 'create_account', reason });
            }}
          >
            {t('signUpCta')}
          </Link>
          <p className="mt-2 text-xs text-muted">{t('signUpHint')}</p>
          <p className="mt-6 mb-2 text-sm font-bold text-ink">{t('haveAccount')}</p>
          {signIn}
        </div>
      )}
    </section>
  );
}
