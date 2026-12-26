import type { Metadata, Viewport } from 'next';
import { CompareTrayLoader } from '@/components/catalogue/compare-tray-loader';
import { DM_Sans, Manrope, Noto_Sans_Devanagari } from 'next/font/google';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { ERROR_COPY_ID } from '@/lib/error-copy';
import type { ReactNode } from 'react';
import { assistantCopy } from '@/assistant/server-copy';
import { AssistantLauncher } from '@/components/assistant/assistant-launcher';
import { PanelDismiss } from '@/components/site/panel-dismiss';
import { AnalyticsListener } from '@/components/site/analytics-listener';
import { ConsentBanner } from '@/components/site/consent-banner';
import { CONSENT_INIT_SCRIPT } from '@/lib/consent-init';
import { SIGNED_IN_INIT_SCRIPT } from '@/lib/signed-in-hint';
import { IMG_FALLBACK_SCRIPT } from '@/lib/item-placeholder';
import { Footer } from '@/components/site/footer';
import { AnnouncementBar, Header } from '@/components/site/header';
import { MobileTabBar } from '@/components/site/mobile-tab-bar';
import type { MechanicFormPopupLabels } from '@/components/site/mechanic-form-popup';
import { MechanicNudgeLoader } from '@/components/site/mechanic-nudge-loader';
import { IntentPrefetchLoader } from '@/components/site/intent-prefetch-loader';
import { navIcon } from '@/components/site/nav-icons';
import type { NavItem } from '@/components/site/nav-links';
import { routing } from '@/i18n/routing';
import {
  BUSINESS_NAV,
  MECHANICS_NAV,
  MX_NAV,
  MX_TAB_REPLACES,
  NETWORK_TAB,
  PRIMARY_NAV,
  ROADSIDE_NAV,
} from '@/lib/nav';
import { mechanicModeAttrs } from '@/lib/mechanic-mode';
import { motionOffAttr } from '@mechdost/shared/motion-switches';
import {
  publishedCompany,
  publishedMechanicMode,
  publishedMotion,
  publishedRoadside,
  publishedSearchNav,
} from '@/lib/site-config-content';
import { offerForStrip } from '@/lib/offers-source';
import { ANNOUNCEMENT_KEYS, publishedContent } from '@/lib/published-content';
import { site } from '@/lib/site';
import { contactFacts } from '@/lib/contact';
import { supportHoursLine } from '@/lib/support-hours';
import { ContactProvider } from '@/components/site/contact-provider';
import { SITE_LAYOUT_SCRIPT } from '@/lib/site-layout';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import { ZOD_JITLESS_SCRIPT } from '@/lib/zod-jitless';
import './globals.css';
import { localePath } from '@/lib/locale-path';
import { siteOrigin } from '@/lib/seo';

const manrope = Manrope({ subsets: ['latin'], weight: ['600', '700', '800'], variable: '--font-manrope' });
const dmSans = DM_Sans({ subsets: ['latin'], weight: ['400', '500', '700'], variable: '--font-dm-sans' });
// Devanagari glyphs download only when Hindi text renders (unicode-range), so it is not preloaded.
const devanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  weight: ['400', '600', '700'],
  variable: '--font-devanagari',
  preload: false,
  // The device's own Hindi font at the web font's width until it arrives, so nothing jumps (hindi-font.css).
  fallback: ['Hindi Nirmala', 'Hindi FreeSans'],
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#101f34' },
    { media: '(prefers-color-scheme: dark)', color: '#0a1424' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'meta' });
  const region = (await getTranslations({ locale, namespace: 'regions' }))(site.defaultRegion);
  const title = t('title', { region });
  return {
    metadataBase: new URL(siteOrigin()),
    title: { default: title, template: `%s · MechDost` },
    description: t('description', { region }),
    applicationName: 'MechDost',
    icons: {
      icon: [
        { url: '/brand/favicon.svg', type: 'image/svg+xml' },
        { url: '/favicon.ico', sizes: '32x32' },
      ],
      apple: [{ url: '/brand/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    },
    openGraph: {
      siteName: 'MechDost',
      locale: locale === 'hi' ? 'hi_IN' : 'en_IN',
      alternateLocale: locale === 'hi' ? ['en_IN'] : ['hi_IN'],
      type: 'website',
      images: [{ url: '/brand/icons/og-image.png', width: 1200, height: 630, alt: 'MechDost' }],
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const t = await getTranslations('common');
  const nav = await getTranslations('nav');
  const tabs = await getTranslations('tabs');
  // next-intl stays on the server: client islands get localised hrefs and translated labels as props, so no
  // i18n runtime or message catalogue ships to the browser (spec 16 JS budget).
  const localised = (href: string) => localePath(href, locale);
  const navItems: NavItem[] = [
    ...PRIMARY_NAV.map((item) => ({
      ...item,
      href: localised(item.href),
      // The short tab words ("Shop", "Workshops", "Vehicles"): with the roadside item the six labels no longer fit
      // one line at 1440 px with the long ones (spec 22, 2026-11-24).
      label: tabs(item.key),
      icon: navIcon(item.key, 17),
      // Mechanic mode (founder 2026-12-08): a mechanic does not book workshops or keep a customer's vehicle list here.
      ...(item.key === 'workshops' || item.key === 'vehicles' ? { className: 'mx-hide' } : {}),
    })),
    // One header-only link (design 2026-11-22); the tab bar below stays at four.
    {
      key: BUSINESS_NAV.key,
      href: localised(BUSINESS_NAV.href),
      activePrefix: localised(BUSINESS_NAV.activePrefix),
      label: nav('business'),
      icon: navIcon(BUSINESS_NAV.key, 17),
      className: 'mx-hide',
    },
    // The public way into the Mechanic Network (founder 2026-11-30); header only, the tab bar stays as it is. Hidden
    // for a workshop account before paint (founder 2026-12-06: no Mechanic Network for workshop owners; globals.css).
    {
      key: MECHANICS_NAV.key,
      href: localised(MECHANICS_NAV.href),
      activePrefix: localised(MECHANICS_NAV.activePrefix),
      label: nav('mechanics'),
      icon: navIcon(MECHANICS_NAV.key, 17),
      // A mechanic gets the network itself (below), not its public sales page.
      className: 'net-hide-workshop mx-hide',
    },
    // Mechanic mode (founder 2026-12-08, PROPOSED; spec 23 § 4c): उस्ताद अड्डा, Jobs and My orders take the freed
    // slots, shown before paint only to a signed-in mechanic while the admin switch is on (globals.css `.mx-only`).
    ...MX_NAV.map((item) => ({
      key: item.key,
      href: localised(item.href),
      activePrefix: localised(item.activePrefix),
      label: tabs(item.label),
      icon: navIcon(item.key, 17),
      className: 'mx-only',
    })),
  ];
  // Roadside help (spec 22, user 2026-11-24): a header link and the fifth tab, only where the city has it switched on.
  // One cached read each, in parallel (the search palette's admin-edited pages ride along with the header).
  // The admin's motion switches (2026-12-04) ride along: switched-off animations are listed on <html data-motion-off>.
  const [roadside, searchNav, motion, mechanicMode] = await Promise.all([
    publishedRoadside(),
    publishedSearchNav(),
    publishedMotion(),
    publishedMechanicMode(),
  ]);
  const motionOff = motionOffAttr(motion);
  // Words for the lazy mechanic pop-up (no client message provider on these pages: JS budget).
  const mechanicPopup = ((await getMessages()) as unknown as { mechanicPopup: MechanicFormPopupLabels })
    .mechanicPopup;
  if (roadside.enabled)
    navItems.splice(PRIMARY_NAV.length, 0, {
      key: ROADSIDE_NAV.key,
      href: localised(ROADSIDE_NAV.href),
      activePrefix: localised(ROADSIDE_NAV.activePrefix),
      label: nav('roadside'),
      icon: navIcon(ROADSIDE_NAV.key, 17),
      emphasis: true,
      // Founder 2026-12-08: roadside stays in the footer and search for a mechanic, not in the header.
      className: 'mx-hide',
    });
  const tabItems: NavItem[] = [
    ...PRIMARY_NAV.flatMap((item): NavItem[] => {
      const tab = {
        ...item,
        href: localised(item.href),
        label: tabs(item.key),
        icon: navIcon(item.key, 20),
        emphasis: false,
      };
      // Mechanic mode: "Vehicles" gives its slot to "Orders" (re-ordering parts is what a mechanic does here).
      if (item.key === MX_TAB_REPLACES.replaces)
        return [
          { ...tab, className: 'mx-hide' },
          {
            key: MX_TAB_REPLACES.key,
            href: localised(MX_TAB_REPLACES.href),
            activePrefix: localised(MX_TAB_REPLACES.activePrefix),
            label: tabs(MX_TAB_REPLACES.label),
            icon: navIcon(MX_TAB_REPLACES.key, 20),
            emphasis: false,
            className: 'mx-only',
          },
        ];
      if (item.key !== NETWORK_TAB.replaces) return [tab];
      // Mechanic Network members get "Network" in this slot (founder 2026-12-01); CSS picks one before paint.
      return [
        { ...tab, className: 'tab-guest-only' },
        {
          key: NETWORK_TAB.key,
          href: localised(NETWORK_TAB.href),
          activePrefix: localised(NETWORK_TAB.activePrefix),
          label: tabs('network'),
          icon: navIcon(NETWORK_TAB.key, 20),
          emphasis: false,
          className: 'tab-member-only',
        },
      ];
    }),
    ...(roadside.enabled
      ? [
          {
            key: ROADSIDE_NAV.key,
            href: localised(ROADSIDE_NAV.href),
            activePrefix: localised(ROADSIDE_NAV.activePrefix),
            label: tabs('roadside'),
            icon: navIcon(ROADSIDE_NAV.key, 20),
            emphasis: true,
            className: 'mx-hide',
          },
        ]
      : []),
  ];
  const region = (await getTranslations('regions'))(site.defaultRegion);
  const consent = await getTranslations('consent');
  const compare = await getTranslations('compare');
  const errorCopy = (await getMessages()).errorPage;
  const [contact, supportHours, company, announcement, offer] = await Promise.all([
    contactFacts(),
    supportHoursLine(locale),
    publishedCompany(),
    publishedContent(locale, ANNOUNCEMENT_KEYS),
    offerForStrip(locale),
  ]);

  return (
    // suppressHydrationWarning: the pre-paint script may set data-theme before React hydrates.
    <html
      lang={locale}
      data-motion-off={motionOff || undefined}
      {...mechanicModeAttrs(mechanicMode)}
      suppressHydrationWarning
      className={`${manrope.variable} ${dmSans.variable} ${devanagari.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* Marks a device without a privacy choice before first paint, so the banner paints with the page. */}
        <script dangerouslySetInnerHTML={{ __html: CONSENT_INIT_SCRIPT }} />
        {/* Admin home layout (demo, browser-stored) applied as CSS before first paint — no React JS. */}
        <script dangerouslySetInnerHTML={{ __html: SITE_LAYOUT_SCRIPT }} />
        {/* Marks a signed-in browser before first paint (cookie hint), for blocks that differ by sign-in. */}
        <script dangerouslySetInnerHTML={{ __html: SIGNED_IN_INIT_SCRIPT }} />
        {/* Shows the placeholder in place of any product picture that fails to load (before React, no page JS). */}
        <script dangerouslySetInnerHTML={{ __html: IMG_FALLBACK_SCRIPT }} />
        {/* Zod's `new Function` probe is blocked by our CSP and logs an eval error; jitless skips it (lib/zod-jitless.ts). */}
        <script dangerouslySetInnerHTML={{ __html: ZOD_JITLESS_SCRIPT }} />
      </head>
      <body>
        <a
          href="#content"
          className="sr-only z-50 rounded-button bg-navy px-4 py-3 text-sm font-bold text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          {t('skipToContent')}
        </a>
        <AnnouncementBar region={region} published={announcement} offer={offer} />
        <Header navItems={navItems} roadside={roadside.enabled} searchNav={searchNav} />
        {/* The root error page's strings as a data block (not executed): no i18n runtime on every page (JS budget). */}
        <script
          id={ERROR_COPY_ID}
          type="application/json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(errorCopy).replace(/</g, '\\u003c') }}
        />
        <main id="content" tabIndex={-1} className="outline-none">
          <ContactProvider contact={contact} supportHours={supportHours}>
            {children}
          </ContactProvider>
        </main>
        <Footer
          roadside={roadside.enabled}
          contact={contact}
          instagram={company.instagramUrl}
          supportHours={supportHours}
        />
        <MobileTabBar label={tabs('label')} items={tabItems} />
        <IntentPrefetchLoader />
        {/*
          The compare tray floats on every page once something is picked (user 2026-11-13). Mounted here, outside
          the animated page wrapper, so no transform can pin it to the end of the page; renders nothing when empty.
        */}
        <MechanicNudgeLoader labels={mechanicPopup} locale={locale} />
        <CompareTrayLoader
          prefix={locale === 'hi' ? '/hi' : ''}
          labels={{
            label: compare('trayLabel'),
            link: compare('trayLink', { count: '{count}' }),
            clear: compare('trayClear'),
            switchTitle: compare('switchTitle', { to: '{to}' }),
            switchTitleNoName: compare('switchTitleNoName'),
            switchOne: compare('switchOne', { from: '{from}' }),
            switchMany: compare('switchMany', { from: '{from}', count: '{count}' }),
            switchOneNoName: compare('switchOneNoName'),
            switchManyNoName: compare('switchManyNoName', { count: '{count}' }),
            switchStart: compare('switchStart'),
            switchKeep: compare('switchKeep'),
            added: compare('added', { count: '{count}' }),
            full: compare('full'),
            saveFailed: (await getTranslations('catalogue'))('saveFailed'),
            dismiss: compare('dismiss'),
          }}
        />
        <AssistantLauncher copy={await assistantCopy(locale)} />
        <AnalyticsListener locale={locale} />
        <PanelDismiss />
        <ConsentBanner
          copy={{
            label: consent('label'),
            title: consent('title'),
            body: consent('body'),
            allow: consent('allow'),
            essential: consent('essential'),
            policy: consent('policy'),
            policyHref: localised('/policies/privacy'),
          }}
        />
      </body>
    </html>
  );
}
