import { useLocale, useTranslations } from 'next-intl';
import { ButtonLink } from '@/components/ui/button-link';
import { Container, EmptyState } from '@/components/ui/page-intro';

/**
 * The one "Page not found" (server-rendered), also used where a hidden area must look like an unknown address (the
 * Mechanic Network's preview gate, the admin gate). Every unknown address offers the same quiet "Sign in" to
 * everyone, so staff who open an alert's link have a way in and nobody else learns anything (founder 2026-12-22). Shown
 * to a browser that is signed in too: a staff role granted since its last sign-in, or a sign-in service session that
 * ended while the site still says "signed in", needs exactly this link (review 2026-12-22). A plain `<a>` on purpose: the full load hands the sign-in page this address as its referrer.
 */
export function NotFoundView() {
  const t = useTranslations('pages.notFound');
  const prefix = useLocale() === 'hi' ? '/hi' : '';
  return (
    <Container className="py-16">
      <h1 className="font-heading text-[clamp(30px,3.4vw,44px)] font-extrabold tracking-[-0.03em] text-ink">
        {t('title')}
      </h1>
      <div className="mt-8">
        <EmptyState
          body={t('body')}
          action={
            <ButtonLink href="/" data-track="not_found_home">
              {t('action')}
            </ButtonLink>
          }
        />
      </div>
      <p className="mt-6 text-center text-sm text-muted">
        {t('signInLead')}{' '}
        <a
          href={`${prefix}/login?from=missing`}
          data-track="not_found_sign_in"
          className="inline-flex min-h-11 items-center font-bold text-accent-soft-text underline underline-offset-2"
        >
          {t('signIn')}
        </a>
      </p>
    </Container>
  );
}
