import type { Metadata } from 'next';
import './ustaad.css';
import './home.css';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { BRAND_LOGO, BRAND_LOGO_SIZE, BRAND_MARK, BRAND_MARK_SIZE } from '@/components/site/header';
import { ButtonLink } from '@/components/ui/button-link';
import { Container, EmptyState } from '@/components/ui/page-intro';
import { NeutralFrame } from '@/components/ustaad/common/shape-skeleton';
import { UstaadIcon } from '@/components/ustaad/shell/icons';
import { ThemeIconButton } from '@/components/site/theme-switch';
import { IzzatChip } from '@/components/ustaad/shell/izzat-chip';
import { RouteShape, UstaadGate } from '@/components/ustaad/shell/ustaad-gate';
import { ClientMessages } from '@/components/ui/client-messages';
import { UstaadEntryCard } from '@/components/ustaad/entry-card';
import { UstaadPreviewFrame, UstaadSignedOutPreview } from '@/components/ustaad/signed-out-preview';
import { UstaadNav, type UstaadTab } from '@/components/ustaad/shell/ustaad-nav';
import { UstaadPublicSwitch } from '@/components/ustaad/shell/public-switch';
import { USTAAD_TABS } from '@/components/ustaad/shell/tabs';
import type { Locale } from '@/i18n/routing';
import { DATA_MODE } from '@/lib/data-mode';
import { localePath } from '@/lib/locale-path';
import { StaffViewBadge } from '@/components/ustaad/staff/staff-view-badge';
import { MemberOnly } from '@/components/ustaad/staff/read-only';
import { SIGNED_IN_HINT, ustaadHiddenOnServer } from '@/lib/signed-in-hint';
import { UstaadReaderHint, USTAAD_READER_HINT } from '@/lib/ustaad/staff-reader-state';
import { publishedUstaadAccess } from '@/lib/site-config-content';

/** Mechanics only: never indexed, never in the sitemap (spec 23 § 13). */
export const metadata: Metadata = { robots: { index: false, follow: false } };

interface Props {
  children: ReactNode;
  params: Promise<{ locale: Locale }>;
}

/** Header buttons: one class constant so the visual-language pass changes them in one place. */
const HEADER_BTN =
  'press inline-flex size-12 items-center justify-center rounded-full text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus';

/**
 * The Ustaad Network shell (spec 23 § 5; UI upgrade U1, design § 3.0 / § 7). Inside `/ustaad` the storefront strip,
 * site header and phone parts search step aside **in the server HTML** (the name-free `data-shell-compact` marker +
 * `html:has()` in globals.css), and one 56 px network header takes their place; the dock (Home · Ask · + Create · Jobs
 * · Me, founder Q-UI-1) sits under 1024 px and a rail above. Access (`ustaad.access`): `off` → a real 404; `open` →
 * header and dock are server-rendered (they hold no member data) and the gate wraps only the content column, showing
 * the page's shape skeleton until it knows the viewer; `staff_preview` → the gate shows a neutral frame with the final
 * geometry and no network words until it knows the viewer, then the shell for staff and testers and the site's "page
 * not found" for everyone else. Either way nothing below moves when the gate answers (CLS < 0.05).
 */
export default async function UstaadLayout({ children, params }: Props) {
  const { locale } = await params;
  // The request first (see guardUstaadPage): the gate is decided per request, never baked in at build time.
  const jar = await cookies();
  const hint = jar.get(SIGNED_IN_HINT)?.value;
  // The staff reader's menu from the first byte (the cookie is a guess; `/ustaad/me` corrects it, see staff-reader-state).
  const readerHint = hint === '1' && jar.get(USTAAD_READER_HINT)?.value === '1';
  const access = await publishedUstaadAccess();
  if (access === 'off') notFound();
  // SIM-B1: signed out during the staff preview → no shell and nothing of the network rendered. The Home answers with
  // the static placeholder (founder 2026-12-01); every other network page 404s itself (`guardUstaadPage`).
  if (ustaadHiddenOnServer(access, hint, DATA_MODE)) return <>{children}</>;
  const [t, nf, common] = await Promise.all([
    getTranslations({ locale, namespace: 'ustaad.shell' }),
    getTranslations({ locale, namespace: 'pages.notFound' }),
    getTranslations({ locale, namespace: 'common' }),
  ]);
  const tabs: UstaadTab[] = USTAAD_TABS.map((tab) => {
    const icon = tab.key === 'ask' ? 'ask' : tab.key;
    return {
      key: tab.key,
      path: tab.path,
      href: localePath(tab.path, locale),
      label: t(`tab_${tab.key}`),
      ...(tab.key === 'create' ? { ariaLabel: t('tab_create_aria') } : {}),
      icon: <UstaadIcon name={icon} size={tab.key === 'create' ? 24 : 20} />,
      iconCurrent: <UstaadIcon name={icon} size={20} filled />,
    };
  });

  const notFoundView = (
    <Container className="py-16">
      <h1 className="font-heading text-[clamp(30px,3.4vw,44px)] font-extrabold tracking-[-0.03em] text-ink">
        {nf('title')}
      </h1>
      <div className="mt-8">
        <EmptyState
          body={nf('body')}
          action={
            <ButtonLink href="/" data-track="not_found_home">
              {nf('action')}
            </ButtonLink>
          }
        />
      </div>
    </Container>
  );
  // Open network, signed out: the same static placeholder as the staff-preview Home (founder 2026-12-01).
  // During the staff preview the gate sits outside the shell (it draws the placeholder only on the Home, where the
  // server does the same in API mode), so it takes the Home's own page frame.
  const signIn =
    access === 'open' ? (
      <UstaadSignedOutPreview locale={locale} />
    ) : (
      <div className="mx-auto w-full max-w-[1200px] px-4 py-6 tab:px-6 tab:py-10">
        <UstaadSignedOutPreview locale={locale} />
      </div>
    );
  // Signed in but not a member (founder 2026-12-01): the same placeholder, with apply or verification progress.
  const entry = (
    <UstaadPreviewFrame locale={locale}>
      <ClientMessages namespaces={['ustaad.signedOutPreview']}>
        <UstaadEntryCard />
      </ClientMessages>
    </UstaadPreviewFrame>
  );
  const preview = (
    <p
      role="note"
      className="mx-auto mt-6 w-full max-w-2xl rounded-2xl border border-line-card bg-surface-alt px-4 py-3 text-sm leading-relaxed text-ink"
    >
      <strong className="font-extrabold">{t('previewTitle')}: </strong>
      {t('previewBody')}
    </p>
  );

  const extras = (['discover', 'learn', 'network', 'messages', 'saved', 'orders', 'services'] as const).map(
    (key) => ({
      key,
      href: localePath(`/ustaad/${key}`, locale),
      label: t(key),
      icon: <UstaadIcon name={key === 'messages' ? 'message' : key} size={20} />,
    }),
  );

  /** One compact network header (56 px, sticky): MechDost mark (back to the store), the network's name, Messages, bell. */
  const header = (
    <header
      data-ustaad-header
      className="sticky top-0 z-30 h-14 border-b border-line bg-surface/95 backdrop-blur-[14px]"
    >
      <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center gap-2 px-2 tab:px-4">
        {/* "Back to MechDost" (founder 2026-12-03: "there should be a clear back to mechdost button"): the chevron
            says it leaves the network, the label and tooltip name the place. Client navigation (no reload feel). */}
        <Link
          href={localePath('/', locale)}
          aria-label={t('backToSite')}
          title={t('backToSite')}
          data-track="ustaad_back_to_site"
          className="press inline-flex min-h-12 shrink-0 items-center min-w-11 rounded-button pr-2 min-[480px]:gap-1 text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
        >
          <UstaadIcon name="chevronLeft" size={16} />
          {/* Under 480 px the square mark stands in for the 121 px wordmark: with Messages and the bell the network's
              name had about 49 px at 320 px and printed under the Messages button (UI state audit 2026-11-29). */}
          <span className="hidden min-[480px]:contents">
            <img
              src={BRAND_LOGO.light}
              alt={common('brand')}
              {...BRAND_LOGO_SIZE}
              decoding="async"
              className="brand-logo-light h-[22px] w-auto"
            />
            <img
              src={BRAND_LOGO.dark}
              alt={common('brand')}
              {...BRAND_LOGO_SIZE}
              decoding="async"
              className="brand-logo-dark h-[22px] w-auto"
            />
          </span>
          <span className="contents min-[480px]:hidden">
            <img
              src={BRAND_MARK.light}
              alt={common('brand')}
              {...BRAND_MARK_SIZE}
              decoding="async"
              className="brand-logo-light h-6 w-auto"
            />
            <img
              src={BRAND_MARK.dark}
              alt={common('brand')}
              {...BRAND_MARK_SIZE}
              decoding="async"
              className="brand-logo-dark h-6 w-auto"
            />
          </span>
        </Link>
        <span aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-line min-[480px]:block" />
        {/* Under 360 px the Izzat chip leaves the name about 60 px ("Mecha…"): the name is then for screen readers
            only and the spacer keeps the chip and buttons on the right (UI state audit 2026-11-30). */}
        {/* The name opens the network home (founder 2026-12-01). Where it is visible it is a link; where it is
            screen-reader text only, a plain line keeps the name without an invisible tab stop. */}
        <p className="sr-only min-[360px]:hidden min-[480px]:block min-[640px]:hidden">{t('brand')}</p>
        <div className="hidden min-w-0 flex-1 min-[360px]:block min-[480px]:hidden min-[640px]:block">
          <Link
            href={localePath('/ustaad', locale)}
            data-track="ustaad_header_name"
            className="inline-flex min-h-12 max-w-full items-center rounded-button font-heading text-[16px] leading-normal font-extrabold text-ink focus-visible:outline-3 focus-visible:outline-focus min-[480px]:text-[17px]"
          >
            <span className="truncate">{t('brand')}</span>
          </Link>
        </div>
        <span aria-hidden="true" className="flex-1 min-[360px]:hidden min-[480px]:block min-[640px]:hidden" />
        {/* Izzat on every network screen (redesign 2026-11-30); renders nothing until the server sends a number. */}
        {/* Izzat and Messages are a member's own: not drawn for a staff reader (Q-U-STAFF1). */}
        <MemberOnly>
          <IzzatChip template={t('izzatChip', { count: '{count}' })} locale={locale} />
          <Link
            href={localePath('/ustaad/messages', locale)}
            aria-label={t('messages')}
            data-track="ustaad_header_messages"
            className={HEADER_BTN}
          >
            <UstaadIcon name="message" />
          </Link>
        </MemberOnly>
        {/* Theme switch in the header from 768 px; under that the name, Izzat chip, Messages and bell fill it (audits 2026-12-01) and the switch lives in
            Me > My choices (founder 2026-12-01). */}
        <ThemeIconButton
          label={t('themeDark')}
          track="ustaad_theme_toggle"
          className={`${HEADER_BTN} hidden min-[768px]:inline-flex`}
        />
        <Link
          href={localePath('/notifications', locale)}
          aria-label={t('bell')}
          data-track="ustaad_bell"
          className={HEADER_BTN}
        >
          <UstaadIcon name="bell" />
        </Link>
      </div>
    </header>
  );

  const shell = (content: ReactNode) => (
    <>
      {header}
      {/* The bottom padding sits in the content column, not under the grid: the rail's column then reaches the page
          end and the sticky rail stays in place there (founder 2026-12-03; state audit `pageend`). */}
      <div className="mx-auto w-full max-w-[1200px] px-4 pt-4 tab:px-6 nav:grid nav:grid-cols-[220px_minmax(0,1fr)] nav:gap-10 nav:pt-8">
        {/* One navigation: the dock (fixed, under 1024 px) and the rail (this column, above). */}
        <div>
          <UstaadNav
            tabs={tabs}
            extras={extras}
            label={t('navLabel')}
            back={{
              href: localePath('/', locale),
              label: t('backToSite'),
              icon: <UstaadIcon name="chevronLeft" size={20} />,
            }}
          />
        </div>
        <div className="u-content min-h-[calc(100dvh-56px-64px)] min-w-0 pb-8 nav:min-h-[calc(100dvh-56px)] nav:pb-14">
          {/* Staff only (founder 2026-12-02): a note above the page, never in the crowded header. */}
          <StaffViewBadge label={t('staffView')} hint={t('staffViewHint')} />
          {content}
        </div>
      </div>
    </>
  );
  const gate = (placeholder: ReactNode, content: ReactNode) => (
    <UstaadGate
      locale={locale}
      access={access}
      notFound={notFoundView}
      signIn={signIn}
      entry={entry}
      preview={preview}
      placeholder={placeholder}
    >
      {content}
    </UstaadGate>
  );

  return (
    <UstaadPublicSwitch open={children} enabled={access === 'open'}>
      <UstaadReaderHint reader={readerHint}>
        <div>
          {/* Name-free marker: storefront chrome steps aside in the server HTML (globals.css), no shift after load. */}
          <span data-shell-compact hidden />
          {access === 'open'
            ? shell(gate(<RouteShape />, children))
            : gate(<NeutralFrame />, shell(children))}
        </div>
      </UstaadReaderHint>
    </UstaadPublicSwitch>
  );
}
