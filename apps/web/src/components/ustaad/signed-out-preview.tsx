import Image, { type StaticImageData } from 'next/image';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PreviewIcon, VerifiedMark } from '@/components/ustaad/preview-art';
// Real work photos (founder 2026-12-03), free-licensed from Wikimedia Commons: credits in
// src/content/ustaad-preview-photo-credits.json and on /photo-credits. No faces, plates or prominent brand marks.
import askEngine from '../../../public/ustaad-preview/ask-engine.webp';
import fixAfter from '../../../public/ustaad-preview/fix-after.webp';
import fixBefore from '../../../public/ustaad-preview/fix-before.webp';
import jobGarage from '../../../public/ustaad-preview/job-garage.webp';
import tipWheel from '../../../public/ustaad-preview/tip-wheel.webp';
import { ButtonLink } from '@/components/ui/button-link';
import type { Locale } from '@/i18n/routing';
import { localePath } from '@/lib/locale-path';

/**
 * The teased posts under the join card (founder 2026-12-03: "make the users more curious with the blur — catfish
 * them"). The first ones are sharp but hold back the part worth reading (names, the garage, the end of the fix); the
 * rest blur more and more, so the feed reads as "much more inside". Literal classes so Tailwind sees them.
 */
const TEASED = [
  { kind: 'near', blur: '' },
  { kind: 'job', blur: '' },
  { kind: 'fix', blur: '' },
  { kind: 'tip', blur: 'blur-[2px]' },
  { kind: 'ask', blur: 'blur-[3px] opacity-90' },
  { kind: 'job', blur: 'blur-[4px] opacity-80' },
  { kind: 'fix', blur: 'blur-[5px] opacity-70' },
] as const;

type Kind = (typeof TEASED)[number]['kind'];
type Sample = Awaited<ReturnType<typeof getTranslations<'ustaad.previewSample'>>>;

/** Every sample post: decorative, not focusable, not read out, exempt from the UI consistency gates. */
const POST =
  'pointer-events-none min-w-0 rounded-2xl border border-line-card bg-surface p-4 shadow-card select-none';
const POST_PROPS = {
  'aria-hidden': true,
  inert: true,
  'data-consistency-exempt': 'decorative sample feed (aria-hidden, inert)',
} as const;

/**
 * What a signed-out visitor sees at `/ustaad` instead of "page not found" (founder 2026-12-01: "show like a lil blue
 * demo preview … ask them to get verified as a mechanic … make sure it's not the real mechanic network").
 *
 * It is a static placeholder: made-up posts from the locale files (`ustaad.previewSample`, server-only: it never ships
 * to the client), with real free-licensed work photos from `public/ustaad-preview` (founder 2026-12-03; credits on
 * /photo-credits), each post `inert` and `aria-hidden`. Founder 2026-12-03 chose to remove the "Sample" tag and the
 * "Sample …" prefixes completely; the placeholder stays static and claims no live activity (no "now" numbers).
 * Nothing is fetched and no network component is imported, so removing the blur in DevTools reveals only this
 * placeholder. The API remains the real boundary. Server component (next/image is its only client part).
 *
 * Layout (founder 2026-12-03: the floating box was "too offset"): one feed column. Post 1 (a question with a verified
 * Ustaad's answer, its key part locked) → the join card, in the column with the posts' width and left edge → the
 * teased posts. A slim bar (`data-pinned-card`, `position: sticky` to the bottom, above the phone tab bar) lives at
 * the end of the teased posts: it rises into view once the join card has scrolled away and leaves with the feed, so it
 * never covers the footer. The clip is `overflow-x: clip` (not `hidden`), which keeps the page the scroll container;
 * any `overflow-hidden/auto` ancestor would break the bar.
 */
export function UstaadSignedOutPreview({ locale }: { locale: Locale }) {
  return (
    <UstaadPreviewFrame locale={locale} bar={<UstaadPreviewGuestBar locale={locale} />}>
      <UstaadPreviewGuestCard locale={locale} />
    </UstaadPreviewFrame>
  );
}

/**
 * The placeholder itself (sample feed + the join card's box + the bar). The card's content is the caller's: the guest
 * card below, or the signed-in non-member card (`entry-card.tsx`: apply, or verification progress); without a `bar`
 * the bar points back to that card ("See your next step"), which knows the viewer's state. Still static: it takes no
 * data, so nothing real can sit behind the blur whoever is looking.
 */
export async function UstaadPreviewFrame({
  locale,
  children,
  bar,
}: {
  locale: Locale;
  children: ReactNode;
  bar?: ReactNode;
}) {
  const [t, p] = await Promise.all([
    getTranslations({ locale, namespace: 'ustaad.previewSample' }),
    getTranslations({ locale, namespace: 'ustaad.signedOutPreview' }),
  ]);
  return (
    <section
      aria-labelledby="ustaad-preview-title"
      className="u-preview mx-auto grid w-full max-w-2xl grid-cols-[minmax(0,1fr)] gap-3 overflow-x-clip px-4 nav:pb-4 tab:px-0"
    >
      {/* Founder 2026-12-18: the made-up members must not pass for real ones, so the preview says so in plain sight
          (not aria-hidden, not blurred) before any post. */}
      <p
        data-example-note
        className="flex items-start gap-2 rounded-2xl border border-line-card bg-surface-alt p-3 text-sm text-muted"
      >
        <span className={`${CHIP} shrink-0 border border-line-card bg-surface text-ink`}>
          {t('exampleTag')}
        </span>
        <span>{t('exampleNote')}</span>
      </p>
      <article {...POST_PROPS} className={POST}>
        <SampleHeader name={t('p1Name')} subtitle={t('p1Role')} />
        <AskPost t={t} locked />
      </article>

      {/* The join card: in the feed column, same width and left edge as the posts. */}
      <div
        id="ustaad-join"
        data-join-card
        className="u-preview-join grid scroll-mt-24 justify-items-start gap-3 rounded-2xl border border-line-card bg-surface p-5 text-left shadow-card tab:p-6 tab:[&>a]:w-auto"
      >
        {children}
      </div>

      {/* An explicit `minmax(0, 1fr)` column: an implicit `auto` one grows to the photos' min-content width and pushed
          the posts and the bar past a 320 px screen (state audit 2026-12-03). */}
      <div className="relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
        {TEASED.map((post, i) => (
          <article key={i} {...POST_PROPS} className={`${POST} ${post.blur}`}>
            <TeasedPost t={t} kind={post.kind} />
          </article>
        ))}
        {/* A light wash over the far end of the feed: clear at first, deeper towards the bottom. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-[880px] bottom-0 rounded-2xl bg-linear-to-b from-transparent to-info-bg/80"
        />
        <div
          data-pinned-card
          className="u-preview-bar sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 flex min-h-14 items-center gap-3 rounded-2xl border border-line-card bg-surface p-2 pl-4 shadow-float nav:bottom-4"
        >
          {bar ?? (
            <>
              <p className="min-w-0 flex-1 truncate text-sm font-bold text-ink">{p('barEntryTitle')}</p>
              <a
                href="#ustaad-join"
                data-track="ustaad_entry_bar_next"
                className="inline-flex min-h-11 shrink-0 items-center rounded-button px-3 text-sm font-bold text-ink underline underline-offset-4"
              >
                {p('barNext')}
              </a>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

const CHIP = 'rounded-full px-2.5 py-1 text-xs font-bold';
const COUNT = 'inline-flex items-center gap-1.5';
const LOCK = `${CHIP} inline-flex items-center gap-1 bg-ink text-surface`;
/** The avatar letter: the name's last character ("Mechanic A" gives A; Devanagari gives its consonant). */
const initial = (name: string) => Array.from(name).at(-1) ?? '';
const KIND_KEY = { ask: 'askKind', fix: 'fixKind', job: 'jobKind', tip: 'tipKind' } as const;

/** "Join to …" lock chip laid over a held-back part. */
function Lock({ label }: { label: string }) {
  return (
    <span className={LOCK}>
      <PreviewIcon name="lock" />
      {label}
    </span>
  );
}

/**
 * A work photo inside a post: decorative (the post is `aria-hidden` and `inert`), lazy, blurred placeholder while it
 * loads, its box reserved by the static import's width and height (no layout shift).
 */
function PostPhoto({ src, className = '' }: { src: StaticImageData; className?: string }) {
  return (
    <Image
      src={src}
      alt=""
      placeholder="blur"
      sizes="(min-width: 768px) 640px, 92vw"
      className={`h-auto w-full rounded-xl bg-surface-alt object-cover ${className}`}
    />
  );
}

/**
 * Author row: initial, made-up name (blurred when `hideName`) and role. No "Sample" tag: founder 2026-12-03 chose to
 * remove it completely; the posts stay static and make no live-looking claims.
 */
function SampleHeader({
  name,
  subtitle,
  hideName = false,
}: {
  name: string;
  subtitle: string;
  hideName?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`flex size-10 shrink-0 items-center justify-center rounded-full bg-navy font-heading text-sm font-extrabold text-white ${hideName ? 'blur-[3px]' : ''}`}
      >
        {initial(name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-[15px] font-bold text-ink ${hideName ? 'blur-[4px]' : ''}`}>{name}</p>
        <p className="truncate text-xs text-muted">{subtitle}</p>
      </div>
    </div>
  );
}

/** The post text, led by its kind ("Ask an Ustaad", "Fixed it", "Job", "Tip") as a small chip. */
function PostText({ t, kind, text }: { t: Sample; kind: Exclude<Kind, 'near'>; text: ReactNode }) {
  return (
    <p className="mt-3 text-[15px] leading-relaxed text-ink">
      <span className={`${CHIP} mr-1.5 bg-accent-soft text-accent-soft-text`}>{t(KIND_KEY[kind])}</span>
      {text}
    </p>
  );
}

function TeasedPost({ t, kind }: { t: Sample; kind: Kind }) {
  if (kind === 'near') return <NearPost t={t} />;
  if (kind === 'job') return <JobPost t={t} />;
  if (kind === 'fix') return <FixPost t={t} />;
  if (kind === 'tip') return <TipPost t={t} />;
  return (
    <>
      <SampleHeader name={t('p1Name')} subtitle={t('p1Role')} />
      <AskPost t={t} locked={false} />
    </>
  );
}

/**
 * "Ask an Ustaad": the question and a verified Ustaad's best answer, with level and points. `locked`: the answer's
 * first words are readable, the rest is blurred under "Join to read the answer".
 */
function AskPost({ t, locked }: { t: Sample; locked: boolean }) {
  return (
    <>
      <PostText t={t} kind="ask" text={t('p1Text')} />
      <PostPhoto src={askEngine} className="mt-3 aspect-[16/9]" />
      <div className="mt-3 rounded-xl border border-line-card bg-surface-alt p-3">
        <div className="flex items-center gap-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-success font-heading text-xs font-extrabold text-success-bg">
            {initial(t('p1AnswerName'))}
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
        <div className="relative mt-2">
          <p className="text-[15px] leading-relaxed text-ink">
            {t('p1AnswerLead')} <span className={locked ? 'blur-[5px]' : ''}>{t('p1AnswerRest')}</span>
          </p>
          {locked ? (
            <div className="absolute inset-x-0 bottom-0 flex justify-center">
              <Lock label={t('lockAnswer')} />
            </div>
          ) : null}
        </div>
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

/** "Ustaads near Telibandha": a row of member faces, blurred, with the note that names show after joining. */
function NearPost({ t }: { t: Sample }) {
  return (
    <>
      <p className="min-w-0 truncate font-heading text-base font-extrabold text-ink">{t('nearTitle')}</p>
      <div className="mt-3 flex">
        {['A', 'B', 'C', 'D', 'E', 'F'].map((letter) => (
          <span
            key={letter}
            className="-ml-2 flex size-11 shrink-0 first:ml-0 items-center justify-center rounded-full border-2 border-brass bg-navy font-heading text-sm font-extrabold text-white blur-[3px]"
          >
            {letter}
          </span>
        ))}
      </div>
      <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-muted">
        <PreviewIcon name="lock" />
        {t('nearNote')}
      </p>
    </>
  );
}

/** "Fixed it": the story stops mid-sentence ("The real cause was …"), the rest and the before/after photos blurred. */
function FixPost({ t }: { t: Sample }) {
  return (
    <>
      <SampleHeader name={t('p2Name')} subtitle={t('p2Role')} />
      <PostText
        t={t}
        kind="fix"
        text={
          <>
            {t('p2Text')} <span className="blur-[5px]">{t('p2Rest')}</span>
          </>
        }
      />
      <div className="relative mt-3">
        <div className="grid grid-cols-2 gap-2 blur-[2px]">
          {([true, false] as const).map((worn) => (
            <figure key={String(worn)} className="relative">
              <Image
                src={worn ? fixBefore : fixAfter}
                alt=""
                placeholder="blur"
                sizes="(min-width: 768px) 320px, 46vw"
                className="aspect-square h-auto w-full rounded-xl bg-surface-alt object-cover"
              />
              <span
                className={`absolute top-2 left-2 ${CHIP} ${worn ? 'bg-warning-bg text-warning' : 'bg-success-bg text-success'}`}
              >
                {t(worn ? 'before' : 'after')}
              </span>
            </figure>
          ))}
        </div>
        <div className="absolute inset-0 flex items-center justify-center">
          <Lock label={t('lockFix')} />
        </div>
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

/** A job post: role, place and monthly pay readable; the garage's name blurred under "Join to see the garage". */
function JobPost({ t }: { t: Sample }) {
  return (
    <>
      <SampleHeader name={t('p3Name')} subtitle={t('p3Role')} hideName />
      <PostText t={t} kind="job" text={t('p3Text')} />
      <PostPhoto src={jobGarage} className="mt-3 aspect-[16/9]" />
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
          <span className="ml-auto">
            <Lock label={t('lockGarage')} />
          </span>
        </div>
      </div>
      <p className="mt-3 text-sm font-bold text-muted">{t('jobNote')}</p>
    </>
  );
}

/** A tip: a wheel-nut photo, hashtags and counts. */
function TipPost({ t }: { t: Sample }) {
  return (
    <>
      <SampleHeader name={t('p4Name')} subtitle={t('p4Role')} />
      <PostText t={t} kind="tip" text={t('p4Text')} />
      <PostPhoto src={tipWheel} className="mt-3 aspect-[4/3]" />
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

/** The signed-out join card: what the network is, "Apply as a mechanic" (primary) and "Sign in" (returns to /ustaad). */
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
      <ButtonLink
        href="/partners/apply/mechanic"
        arrow={false}
        data-track="ustaad_preview_apply"
        className="mt-1 min-h-12 w-full tab:px-8"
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

/** The slim bar for signed-out visitors: one line, "Apply as a mechanic" (primary) and "Sign in". */
async function UstaadPreviewGuestBar({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: 'ustaad.signedOutPreview' });
  return (
    <>
      <p className="hidden min-w-0 flex-1 truncate text-sm font-bold text-ink min-[480px]:block">
        {t('barTitle')}
      </p>
      <ButtonLink
        href="/partners/apply/mechanic"
        arrow={false}
        data-track="ustaad_preview_bar_apply"
        className="min-w-0 flex-1 text-center leading-tight min-[480px]:flex-none"
      >
        {t('apply')}
      </ButtonLink>
      <ButtonLink
        href={`/login?next=${encodeURIComponent(localePath('/ustaad', locale))}`}
        variant="quiet"
        arrow={false}
        data-track="ustaad_preview_bar_sign_in"
        className="shrink-0 px-3 underline"
      >
        {t('barSignIn')}
      </ButtonLink>
    </>
  );
}
