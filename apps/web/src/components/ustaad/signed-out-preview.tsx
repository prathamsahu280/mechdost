import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui/button-link';
import type { Locale } from '@/i18n/routing';
import { localePath } from '@/lib/locale-path';

/** Eight made-up posts (the four texts cycled) so the preview is long enough to scroll under the pinned card. */
const SAMPLES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
/** Fake photo blocks: plain gradients from the info tokens, no images (founder 2026-12-01). */
const PHOTO_TONES = [
  'from-info-bg to-pill',
  'from-pill to-surface-alt',
  'from-surface-alt to-info-bg',
  'from-info-bg to-surface-alt',
] as const;

/**
 * What a signed-out visitor sees at `/ustaad` instead of "page not found" (founder 2026-12-01: "show like a lil blue
 * demo preview … ask them to get verified as a mechanic … make sure it's not the real mechanic network").
 *
 * It is a static placeholder: made-up posts from the locale files (`ustaad.signedOutPreview`), a blurred and dimmed
 * stack that is `inert` and `aria-hidden`, a shield and one card on top. Nothing is fetched and no network component is
 * imported, so deleting the blur in DevTools reveals only this placeholder text. The API remains the real boundary.
 * Server component, no client JS. The card is pinned (`position: sticky`, below the site header) while the long sample scrolls beneath it, and it
 * leaves with the section's end so it never covers the footer. The clip is `overflow-x: clip` (not `hidden`), which
 * keeps the page the scroll container; any `overflow-hidden/auto` ancestor would break the pin.
 */
export function UstaadSignedOutPreview({ locale }: { locale: Locale }) {
  return (
    <UstaadPreviewFrame locale={locale}>
      <UstaadPreviewGuestCard locale={locale} />
    </UstaadPreviewFrame>
  );
}

/**
 * The placeholder itself (blurred sample + shield + the card box). The card's content is the caller's: the guest card
 * below, or the signed-in non-member card (`entry-card.tsx`: apply, or verification progress). Still static: it takes
 * no data, so nothing real can sit behind the blur whoever is looking.
 */
export async function UstaadPreviewFrame({ locale, children }: { locale: Locale; children: ReactNode }) {
  const t = await getTranslations({ locale, namespace: 'ustaad.signedOutPreview' });
  return (
    <section
      aria-labelledby="ustaad-preview-title"
      className="relative isolate mx-auto grid w-full max-w-2xl grid-cols-[minmax(0,1fr)] overflow-x-clip px-4 tab:px-0"
    >
      {/* The sample: decorative, not focusable, not read out. One shrinkable column and a clipped edge: at 320 px the
          blurred stack scrolled the page sideways by 6 px (UI state audit run 46578019076). */}
      <div
        aria-hidden="true"
        inert
        className="pointer-events-none col-start-1 row-start-1 grid gap-3 opacity-70 blur-[5px] select-none"
      >
        {SAMPLES.map((i) => {
          const n = (((i - 1) % 4) + 1) as 1 | 2 | 3 | 4;
          return (
            <article key={i} className="rounded-2xl border border-line-card bg-surface p-4 shadow-card">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-navy font-heading text-sm font-extrabold text-white">
                  {t(`p${n}Name`).slice(-1)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-bold text-ink">{t(`p${n}Name`)}</p>
                  <p className="truncate text-xs text-muted">{t(`p${n}Role`)}</p>
                </div>
                <span className="rounded-full bg-info-bg px-2.5 py-1 text-xs font-bold text-info">
                  {t('sampleTag')}
                </span>
              </div>
              <p className="mt-3 text-[15px] leading-relaxed text-ink">{t(`p${n}Text`)}</p>
              {n % 2 === 1 ? (
                <div className={`mt-3 h-36 rounded-xl bg-linear-to-br ${PHOTO_TONES[n - 1]}`} />
              ) : null}
              <div className="mt-3 flex gap-5 text-sm font-bold text-muted">
                <span>{t('likes')}</span>
                <span>{t('comments')}</span>
              </div>
            </article>
          );
        })}
      </div>
      {/* The shield: a blue wash over the sample, and the one card. pb-28 keeps the card clear of the phone dock. */}
      <div className="relative z-10 col-start-1 row-start-1 flex items-start justify-center rounded-2xl bg-linear-to-b from-info-bg/50 via-info-bg/75 to-info-bg/90 px-3 pt-10 pb-28 tab:pt-16">
        <div
          data-pinned-card
          className="sticky top-[88px] grid w-full max-w-md justify-items-center gap-3 rounded-card border border-line-card bg-surface p-6 text-center shadow-float tab:p-8"
        >
          {children}
        </div>
      </div>
    </section>
  );
}

/** The signed-out card: what the network is, "Apply as a mechanic" (primary) and "Sign in" (returns to /ustaad). */
async function UstaadPreviewGuestCard({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: 'ustaad.signedOutPreview' });
  return (
    <>
      <h1
        id="ustaad-preview-title"
        className="font-heading text-xl font-extrabold tracking-[-0.02em] text-ink tab:text-2xl"
      >
        {t('title')}
      </h1>
      <p className="text-[15px] leading-relaxed text-muted">{t('body')}</p>
      <p className="sr-only">{t('previewLabel')}</p>
      <ButtonLink
        href="/partners/apply/mechanic"
        arrow={false}
        data-track="ustaad_preview_apply"
        className="mt-1 min-h-12 w-full"
      >
        {t('apply')}
      </ButtonLink>
      <ButtonLink
        href={`/login?next=${encodeURIComponent(localePath('/ustaad', locale))}`}
        variant="quiet"
        arrow={false}
        data-track="ustaad_preview_sign_in"
        className="min-h-11 w-full underline"
      >
        {t('signIn')}
      </ButtonLink>
    </>
  );
}
