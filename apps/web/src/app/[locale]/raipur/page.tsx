import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { BatteryIcon, BearingIcon, OilIcon, PhoneIcon, WhatsappIcon } from '@/components/raipur/raipur-icons';
import { PilotLink, RaipurLanguageSwitch, RaipurPageEffects } from '@/components/raipur/raipur-client';
import type { Locale } from '@/i18n/routing';
import { localePath } from '@/lib/locale-path';
import { alternatesFor, openGraphFor } from '@/lib/seo';
import { site, whatsappLink } from '@/lib/site';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'seo' });
  const title = t('raipurTitle');
  const description = t('raipurDescription');
  return {
    // The title already names the brand: no " · MechDost" suffix from the layout template.
    title: { absolute: title },
    description,
    alternates: alternatesFor('/raipur', locale),
    openGraph: openGraphFor({ href: '/raipur', locale, title, description }),
  };
}

const BTN =
  'press inline-flex items-center justify-center gap-3 rounded-button text-center font-bold transition-colors duration-200 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';
const BTN_WA = `${BTN} min-h-14 bg-whatsapp px-6 text-[18px] text-white hover:brightness-110`;
const BTN_LINE = `${BTN} min-h-12 border-[1.5px] border-white/40 px-6 text-[17px] font-semibold text-white hover:bg-white/10`;
const WRAP = 'mx-auto w-full max-w-[1120px] px-5';
const CARD = 'rounded-card border border-line-card bg-surface shadow-card';

/** The support number as the founder's page prints it: five digits, a space, five digits. */
function spacedPhone(): string {
  return `${site.supportPhone.slice(0, 5)} ${site.supportPhone.slice(5)}`;
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="pt-12">
      <div className={WRAP}>
        <h2
          id={id}
          className="mb-5 font-heading text-[28px] leading-tight font-extrabold text-ink tab:text-[30px]"
        >
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
}

function ProductCard({
  icon,
  tone,
  title,
  body,
}: {
  icon: ReactNode;
  tone: 'green' | 'amber' | 'blue';
  title: string;
  body: string;
}) {
  const toneClass = {
    green: 'bg-tone-green-bg text-tone-green',
    amber: 'bg-tone-amber-bg text-tone-amber',
    blue: 'bg-tone-blue-bg text-tone-blue',
  }[tone];
  return (
    <li className={`${CARD} flex items-start gap-4 p-6`}>
      <span className={`grid size-14 shrink-0 place-items-center rounded-tile ${toneClass}`}>{icon}</span>
      <div className="min-w-0">
        <h3 className="font-heading text-[20px] leading-snug font-bold text-ink min-[861px]:min-h-[2.75em]">
          {title}
        </h3>
        <p className="mt-0.5 text-[15px] text-muted">{body}</p>
      </div>
    </li>
  );
}

/**
 * The Raipur mechanic pilot landing page (founder 2026-12-14: "upload it so it opens at www.mechdost.com/raipur").
 * Shared by direct link only: not in the header, footer, tab bar or sitemap, but indexable. English at `/raipur`,
 * Hindi at `/hi/raipur`, with a switch on the page. Server-rendered; the only client parts are the analytics events,
 * the language switch and the Ustaad link. Copy lives in the locale files (`raipur`); phone and WhatsApp number come
 * from `lib/site.ts`.
 */
export default async function RaipurPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'raipur' });
  const wa = whatsappLink(t('waText'));
  const phone = spacedPhone();
  return (
    <div className="pb-28 nav:pb-16">
      <RaipurPageEffects locale={locale} />
      <div className="bg-navy text-white">
        <div className={`${WRAP} flex flex-wrap items-center justify-between gap-3 pt-5`}>
          <p className="rounded-pill bg-white/10 px-3.5 py-1 text-sm font-semibold">{t('pill')}</p>
          <RaipurLanguageSwitch
            current={locale}
            label={t('langLabel')}
            english={t('langEn')}
            hindi={t('langHi')}
          />
        </div>
        <div
          className={`${WRAP} grid items-center gap-8 pt-8 pb-14 min-[861px]:grid-cols-[1.2fr_1fr] min-[861px]:gap-10 min-[861px]:pt-10`}
        >
          <div>
            <p className="mb-2 text-base font-bold text-accent-light">{t('eyebrow')}</p>
            <h1 className="mb-4 font-heading text-[34px] leading-[1.15] font-extrabold tracking-[-0.01em] min-[861px]:text-[48px]">
              {t('title')}
            </h1>
            <p className="mb-6 max-w-xl text-[18px] leading-relaxed text-hero-copy min-[861px]:text-[19px]">
              {t('lead')}
            </p>
            <div className="flex max-w-[420px] flex-col gap-3 max-[860px]:max-w-none">
              <PilotLink kind="whatsapp-hero" href={wa} external className={BTN_WA}>
                <WhatsappIcon />
                {t('whatsappCta')}
                <span className="sr-only"> ({t('whatsappNote')})</span>
              </PilotLink>
              <PilotLink kind="call" href={`tel:${site.supportPhoneE164}`} external className={BTN_LINE}>
                <PhoneIcon />
                {t('callCta', { phone })}
              </PilotLink>
            </div>
          </div>
          <div className="rounded-hero bg-accent-button p-6 text-white tab:p-7">
            <p className="font-heading text-[30px] leading-[1.1] font-extrabold min-[861px]:text-[40px]">
              {t('offerBig')}
            </p>
            <p className="mt-1.5 text-[17px] font-semibold">{t('offerSmall')}</p>
            <ul aria-label={t('offerList')} className="mt-[18px] text-[16px] font-semibold">
              {(['offer1', 'offer2', 'offer3'] as const).map((key) => (
                <li key={key} className="flex items-center gap-3 border-t border-white/35 py-2">
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-white" />
                  {t(key)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <Section id="raipur-what" title={t('whatTitle')}>
        <ul className="grid gap-4 min-[861px]:grid-cols-3">
          <ProductCard
            icon={<BatteryIcon />}
            tone="green"
            title={t('batteryTitle')}
            body={t('batteryBody')}
          />
          <ProductCard icon={<OilIcon />} tone="amber" title={t('oilTitle')} body={t('oilBody')} />
          <ProductCard icon={<BearingIcon />} tone="blue" title={t('bearingTitle')} body={t('bearingBody')} />
        </ul>
      </Section>

      <Section id="raipur-how" title={t('howTitle')}>
        <ol className="grid gap-4 min-[861px]:grid-cols-3">
          {(['step1', 'step2', 'step3'] as const).map((key, i) => (
            <li key={key} className={`${CARD} p-6`}>
              <span
                aria-hidden="true"
                className="mb-3 grid size-10 place-items-center rounded-full bg-navy text-[19px] font-extrabold text-white"
              >
                {i + 1}
              </span>
              <p className="text-[18px] leading-relaxed text-ink">{t(key)}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="raipur-why" title={t('whyTitle')}>
        <ul className="grid grid-cols-2 gap-4 min-[861px]:grid-cols-4">
          {(['why1', 'why2', 'why3', 'why4'] as const).map((key) => (
            <li key={key} className={`${CARD} p-5 text-[17px] leading-snug font-semibold text-ink`}>
              {t(key)}
            </li>
          ))}
        </ul>
      </Section>

      <section aria-labelledby="raipur-adda" className="pt-12">
        <div className={WRAP}>
          <div className="grid items-center gap-6 rounded-hero bg-navy p-6 text-white tab:p-8 min-[861px]:grid-cols-[1.5fr_1fr]">
            <div>
              <p className="text-base font-bold text-accent-light">{t('addaEyebrow')}</p>
              <h2
                id="raipur-adda"
                className="mt-1 mb-2 font-heading text-[28px] leading-tight font-extrabold tab:text-[30px]"
              >
                {t('addaTitle')}
              </h2>
              <p className="text-[17px] leading-relaxed text-hero-copy">{t('addaBody')}</p>
            </div>
            <PilotLink
              kind="adda"
              href={localePath('/ustaad', locale)}
              className={`${BTN} min-h-14 bg-white px-6 text-[18px] text-navy hover:bg-accent-pale`}
            >
              {t('addaCta')}
            </PilotLink>
          </div>
        </div>
      </section>

      <section aria-label={t('finalCta')} className={`${WRAP} pt-14 text-center`}>
        <PilotLink
          kind="whatsapp-final"
          href={wa}
          external
          className={`${BTN_WA} mx-auto mb-3 w-full max-w-[420px]`}
        >
          <WhatsappIcon />
          {t('finalCta')}
        </PilotLink>
        <p className="text-muted">{t('finalNote')}</p>
        <div className="mt-8 flex justify-center">
          <RaipurLanguageSwitch
            tone="onPage"
            current={locale}
            label={t('langLabel')}
            english={t('langEn')}
            hindi={t('langHi')}
          />
        </div>
      </section>
    </div>
  );
}
