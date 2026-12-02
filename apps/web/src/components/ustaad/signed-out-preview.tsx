import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { BrakeDiscArt, PreviewIcon, VerifiedMark, WheelStarArt } from '@/components/ustaad/preview-art';
import { ButtonLink } from '@/components/ui/button-link';
import type { Locale } from '@/i18n/routing';
import { localePath } from '@/lib/locale-path';

/** Eight made-up posts (the four kinds cycled) so the preview is long enough to scroll under the pinned card. */
const SAMPLES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
/** One grid row per post (literal classes so Tailwind sees them). */
const ROW = [
  'row-start-1',
  'row-start-2',
  'row-start-3',
  'row-start-4',
  'row-start-5',
  'row-start-6',
  'row-start-7',
  'row-start-8',
] as const;
/**
 * Progressive reveal (founder 2026-12-02: "make it less opaque … tempt the users"): the first post and the top of the
 * second are sharp, then each post is a little more blurred, so a visitor reads real value and must join for the rest.
 */
const REVEAL = [
  '',
  '',
  'blur-[1px]',
  'blur-[2px]',
  'blur-[3px] opacity-90',
  'blur-[4px] opacity-80',
  'blur-[5px] opacity-75',
  'blur-[5px] opacity-70',
] as const;

type Sample = Awaited<ReturnType<typeof getTranslations<'ustaad.previewSample'>>>;

/**
 * What a signed-out visitor sees at `/ustaad` instead of "page not found" (founder 2026-12-01: "show like a lil blue
 * demo preview … ask them to get verified as a mechanic … make sure it's not the real mechanic network").
 *
 * It is a static placeholder: made-up posts from the locale files (`ustaad.previewSample`, server-only: it never ships
 * to the client), drawn with the line art of `preview-art.tsx`, `inert` and `aria-hidden`, and one card on top. Nothing
 * is fetched and no network component is imported, so removing the blur in DevTools reveals only this placeholder
 * text. The API remains the real boundary. Server component, no client JS.
 *
 * Layout (founder 2026-12-02): one grid, one row per post. Post 1 is sharp and unwashed; the shield with the card
 * starts at row 2 (from 768 px it leaves the top of post 2 readable above the card; on phones only 16 px, so Apply
 * stays in the first screen); its wash starts clear and deepens downwards while each post is a little more blurred. The card is pinned (`position: sticky`, below the site header) while the
 * sample scrolls beneath it, and it leaves with the section's end so it never covers the footer. The clip is
 * `overflow-x: clip` (not `hidden`), which keeps the page the scroll container; any `overflow-hidden/auto` ancestor
 * would break the pin.
 */
export function UstaadSignedOutPreview({ locale }: { locale: Locale }) {
  return (
    <UstaadPreviewFrame locale={locale}>
      <UstaadPreviewGuestCard locale={locale} />
    </UstaadPreviewFrame>
  );
}

/**
 * The placeholder itself (sample + shield + the card box). The card's content is the caller's: the guest card below,
 * or the signed-in non-member card (`entry-card.tsx`: apply, or verification progress). Still static: it takes no
 * data, so nothing real can sit behind the blur whoever is looking.
 */
export async function UstaadPreviewFrame({ locale, children }: { locale: Locale; children: ReactNode }) {
  const t = await getTranslations({ locale, namespace: 'ustaad.previewSample' });
  return (
    <section
      aria-labelledby="ustaad-preview-title"
      className="relative isolate mx-auto grid w-full max-w-2xl grid-cols-[minmax(0,1fr)] grid-rows-[repeat(8,auto)] gap-3 overflow-x-clip px-4 tab:px-0"
    >
      {/* The sample: decorative, not focusable, not read out (each post `aria-hidden` + `inert`), exempt from the UI
          consistency gates as a picture of the network. One shrinkable column and a clipped edge: at 320 px a
          blurred stack scrolled the page sideways by 6 px (UI state audit run 46578019076). */}
      {SAMPLES.map((i) => {
        const n = (((i - 1) % 4) + 1) as 1 | 2 | 3 | 4;
        return (
          <article
            key={i}
            aria-hidden="true"
            inert
            data-consistency-exempt="decorative sample feed (aria-hidden, inert)"
            className={`pointer-events-none col-start-1 rounded-2xl border border-line-card bg-surface p-4 shadow-card select-none ${ROW[i - 1]} ${REVEAL[i - 1]}`}
          >
            <SampleHeader t={t} n={n} />
            {n === 1 ? <AskPost t={t} /> : null}
            {n === 2 ? <FixPost t={t} /> : null}
            {n === 3 ? <JobPost t={t} /> : null}
            {n === 4 ? <TipPost t={t} /> : null}
          </article>
        );
      })}
      {/* The shield: from post 2 down, a wash that starts clear and deepens, and the one card. Its top padding leaves
          the head of post 2 readable from 768 px (16 px on phones, so Apply stays above the dock); pb-28 keeps the
          card clear of the phone dock. */}
      <div className="relative z-10 col-start-1 row-[2/-1] flex items-start justify-center rounded-2xl bg-linear-to-b from-transparent from-0% via-info-bg/45 via-[480px] to-info-bg/80 px-3 pt-4 pb-28 tab:pt-24">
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

const KIND = { 1: 'askKind', 2: 'fixKind', 3: 'jobKind', 4: 'tipKind' } as const;
const CHIP = 'rounded-full px-2.5 py-1 text-xs font-bold';
const COUNT = 'inline-flex items-center gap-1.5';

/** Author row: initial, made-up name and role, and the "Sample" tag. */
function SampleHeader({ t, n }: { t: Sample; n: 1 | 2 | 3 | 4 }) {
  const name = t(`p${n}Name`);
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-navy font-heading text-sm font-extrabold text-white">
        {name.slice(-1)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-bold text-ink">{name}</p>
        <p className="truncate text-xs text-muted">{t(`p${n}Role`)}</p>
      </div>
      <span className={`${CHIP} bg-info-bg text-info`}>{t('sampleTag')}</span>
    </div>
  );
}

/** The post text, led by its kind ("Ask an Ustaad", "Fixed it", "Job", "Tip") as a small chip. */
function PostText({ t, n }: { t: Sample; n: 1 | 2 | 3 | 4 }) {
  return (
    <p className="mt-3 text-[15px] leading-relaxed text-ink">
      <span className={`${CHIP} mr-1.5 bg-accent-soft text-accent-soft-text`}>{t(KIND[n])}</span>
      {t(`p${n}Text`)}
    </p>
  );
}

/** "Ask an Ustaad": the question and a verified Ustaad's best answer, with level and points. */
function AskPost({ t }: { t: Sample }) {
  return (
    <>
      <PostText t={t} n={1} />
      <div className="mt-3 rounded-xl border border-line-card bg-surface-alt p-3">
        <div className="flex items-center gap-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-success font-heading text-xs font-extrabold text-success-bg">
            {t('p1AnswerName').slice(-1)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-ink">{t('p1AnswerName')}</p>
            <p className="truncate text-xs text-muted">{t('p1AnswerPoints')}</p>
          </div>
          <span className={`${CHIP} shrink-0 border border-success bg-success-bg text-success`}>
            {t('bestAnswer')}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <span className={`${CHIP} inline-flex items-center gap-1 bg-success-bg text-success`}>
            <VerifiedMark />
            {t('verified')}
          </span>
          <span className={`${CHIP} bg-brass-tint text-brass-text`}>{t('p1AnswerLevel')}</span>
        </div>
        <p className="mt-2 text-[15px] leading-relaxed text-ink">{t('p1AnswerText')}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm font-bold text-muted">
        <span className={COUNT}>
          <PreviewIcon name="helpful" />
          {t('p1Helpful')}
        </span>
        <span className={COUNT}>
          <PreviewIcon name="answers" />
          {t('p1Answers')}
        </span>
      </div>
    </>
  );
}

/** "Fixed it": before and after drawings of the brake disc. */
function FixPost({ t }: { t: Sample }) {
  return (
    <>
      <PostText t={t} n={2} />
      <div className="mt-3 grid grid-cols-2 gap-2">
        {([true, false] as const).map((worn) => (
          <figure
            key={String(worn)}
            className="grid gap-1 rounded-xl border border-line-card bg-surface-alt p-2"
          >
            <span
              className={`justify-self-start ${CHIP} ${worn ? 'bg-warning-bg text-warning' : 'bg-success-bg text-success'}`}
            >
              {t(worn ? 'before' : 'after')}
            </span>
            <BrakeDiscArt worn={worn} />
          </figure>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm font-bold text-muted">
        <span className={COUNT}>
          <PreviewIcon name="like" />
          {t('p2Likes')}
        </span>
        <span className={COUNT}>
          <PreviewIcon name="comment" />
          {t('p2Comments')}
        </span>
      </div>
    </>
  );
}

/** A job post: role, place, monthly pay, terms and an apply button (drawn, not a control). */
function JobPost({ t }: { t: Sample }) {
  return (
    <>
      <PostText t={t} n={3} />
      <div className="mt-3 grid gap-2 rounded-xl border border-line-card bg-surface-alt p-3">
        <p className="font-heading text-base font-extrabold text-ink">{t('p3JobTitle')}</p>
        <p className="inline-flex items-center gap-1.5 text-sm text-muted">
          <PreviewIcon name="pin" />
          {t('p3JobPlace')}
        </p>
        <p className="text-base font-extrabold text-ink">{t('p3JobPay')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`${CHIP} bg-surface text-muted`}>{t('p3JobType')}</span>
          <span className={`${CHIP} bg-surface text-muted`}>{t('p3JobExp')}</span>
          <span className="ml-auto rounded-[9px] bg-accent-button px-4 py-2 text-sm font-bold text-white">
            {t('p3JobApply')}
          </span>
        </div>
      </div>
      <p className="mt-3 text-sm font-bold text-muted">{t('p3Applied')}</p>
    </>
  );
}

/** A tip: the star-pattern wheel drawing, hashtags and counts. */
function TipPost({ t }: { t: Sample }) {
  return (
    <>
      <PostText t={t} n={4} />
      <div className="mt-3 rounded-xl border border-line-card bg-surface-alt p-3">
        <WheelStarArt />
      </div>
      <p className="mt-3 text-sm font-bold text-info">{t('p4Tags')}</p>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm font-bold text-muted">
        <span className={COUNT}>
          <PreviewIcon name="like" />
          {t('p4Likes')}
        </span>
        <span className={COUNT}>
          <PreviewIcon name="comment" />
          {t('p4Comments')}
        </span>
        <span className={COUNT}>
          <PreviewIcon name="save" />
          {t('p4Saves')}
        </span>
      </div>
    </>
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
