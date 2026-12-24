'use client';

import { useTranslations } from 'next-intl';

/**
 * Where Google's reCAPTCHA badge sits. The badge is hidden (SIM-LEAD-8; it was a 256 px grey box inside the sign-in
 * form on phones) and `RecaptchaNotice` shows Google's required text with its two links next to the form, which is
 * what Google's terms ask for in exchange (reCAPTCHA FAQ: "hide the badge ... include the following text"). The
 * verifier still renders into this element, only invisibly and without taking room.
 */
export const RECAPTCHA_HOST_CLASS = 'h-0 overflow-hidden [&_.grecaptcha-badge]:invisible';

// A 24 px tall target on a 24 px line (WCAG 2.5.8; audit 2026-12-02: the links were 16 px).
const link =
  'inline-block min-h-6 font-bold text-accent-soft-text underline underline-offset-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

export function RecaptchaNotice({ className = '' }: { className?: string }) {
  const t = useTranslations('auth');
  return (
    <p
      data-consistency-exempt="24 px lines: its links are 24 px tall targets (WCAG 2.5.8)"
      className={`text-xs leading-6 text-muted ${className}`}
    >
      {t.rich('recaptchaNotice', {
        privacy: (chunks) => (
          <a
            href="https://policies.google.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className={link}
          >
            {chunks}
          </a>
        ),
        terms: (chunks) => (
          <a
            href="https://policies.google.com/terms"
            target="_blank"
            rel="noopener noreferrer"
            className={link}
          >
            {chunks}
          </a>
        ),
      })}
    </p>
  );
}
