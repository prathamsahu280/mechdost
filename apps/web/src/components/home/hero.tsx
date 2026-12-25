import { Search } from 'lucide-react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import heroImage from '../../../public/images/automotive-hero.jpg';
import insetImage from '../../../public/images/motorcycle.jpg';
import { SiteText } from '../site/site-overrides';
import { TrustLine } from '../site/trust-line';
import { OrdersDeliveredLine } from './orders-delivered-line';
import { ButtonLink } from '../ui/button-link';
import { DATA_MODE } from '@/lib/data-mode';
import { localePath } from '@/lib/locale-path';
import type { PublishedHero } from '@/lib/published-content';

const HERO_BULLET = "before:mr-2 before:font-bold before:text-accent-light before:content-['•']";

/**
 * Concept hero (docs/concept/customer-site.md §3.1): navy panel, copy + search on the left, workshop photo with
 * a rotated motorcycle inset on the right. Static imports give width/height + blur placeholders (no CLS, LQIP);
 * only the main photo is preloaded (LCP). The search form is a plain GET to /shop, so it works before JS loads.
 */
export function Hero({ region, published = {} }: { region: string; published?: PublishedHero }) {
  const t = useTranslations('home.hero');
  const trust = useTranslations('trust');
  const locale = useLocale();
  const shopPath = localePath('/shop', locale);
  /**
   * What staff published in Admin -> Site content, as plain text from the server, else the locale file's. `{region}` is filled
   * as in the built-in lead, which the editor shows as its example. The demo has no API: its texts are in this browser.
   */
  const text = (k: keyof PublishedHero, own: string) =>
    DATA_MODE === 'api' ? (
      (published[k]?.replaceAll('{region}', region) ?? own)
    ) : (
      <SiteText k={k} locale={locale} fallback={own} />
    );

  return (
    <section aria-labelledby="hero-title" className="px-[3%] pt-5 tab:pt-6">
      <div className="mx-auto grid max-w-[1600px] overflow-hidden rounded-[18px] bg-navy text-white tab:rounded-hero nav:grid-cols-2">
        {/* `min-w-0` + `break-words`: a long word staff type wraps instead of widening the panel. */}
        <div className="min-w-0 px-[7%] py-12 break-words tab:py-14 nav:px-[6%] nav:py-16">
          <p className="eyebrow text-accent-light">{text('hero.eyebrow', t('eyebrow'))}</p>
          <h1
            id="hero-title"
            className="mt-5 font-heading text-[40px] tab:text-[48px] nav:text-[60px] leading-[1.02] font-extrabold tracking-[-0.045em]"
          >
            {text('hero.titleLine1', t('titleLine1'))}
            <br />
            <em className="text-accent-light not-italic">{text('hero.titleLine2', t('titleLine2'))}</em>
          </h1>
          <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-hero-copy tab:text-base">
            {text('hero.lead', t('lead', { region }))}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/shop" data-track="hero_explore_products" className="min-h-12 px-6">
              {t('exploreProducts')}
            </ButtonLink>
            <ButtonLink
              href="/workshops"
              variant="outlineOnDark"
              data-track="hero_find_workshop"
              className="mx-hide min-h-12 px-5"
            >
              {t('findWorkshop')}
            </ButtonLink>
            {/* Mechanic mode (founder 2026-12-08, PROPOSED): a mechanic gets उस्ताद अड्डा here, not workshop booking. */}
            <ButtonLink
              href="/ustaad"
              variant="outlineOnDark"
              data-track="hero_open_network"
              className="mx-only min-h-12 px-5"
            >
              {t('openNetwork')}
            </ButtonLink>
          </div>

          <form
            role="search"
            action={shopPath}
            method="get"
            data-track-search="hero"
            // Phones: the search box stops short of the "Ask MechDost" button's lane (Q-LAUNCH-1 B, 2026-12-03).
            className="mt-8 max-w-md max-sm:mr-[60px]"
          >
            <label htmlFor="hero-search" className="text-[13px] text-hero-copy">
              {t('searchLabel')}
            </label>
            <div
              data-focus-host
              className="mt-3 flex flex-col gap-2 rounded-[12px] border-2 border-white/80 bg-surface p-1.5 focus-within:border-focus-field min-[480px]:flex-row"
            >
              <input
                id="hero-search"
                name="q"
                type="search"
                maxLength={120}
                autoComplete="off"
                enterKeyHint="search"
                placeholder={t('searchPlaceholder')}
                className="min-h-11 w-full min-w-0 flex-1 rounded-input px-3 text-[15px] text-ink placeholder:text-muted"
              />
              <button
                type="submit"
                aria-label={t('searchSubmit')}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-input bg-accent-button px-4 text-white hover:bg-accent-button-hover"
              >
                <Search aria-hidden="true" className="size-5 shrink-0" strokeWidth={2.5} />
              </button>
            </div>
          </form>

          {/* Trust lines (design 2026-11-15): admin-editable per language, hidden when the admin hides all three. */}
          <ul
            aria-label={trust('homeLabel')}
            className="mt-6 flex max-w-md flex-col gap-2 text-[13px] text-hero-copy empty:hidden"
          >
            {(['homeGenuine', 'homeBill', 'homeEstimates'] as const).map((placement) => (
              <TrustLine key={placement} placement={placement} as="li" className={HERO_BULLET} />
            ))}
            <OrdersDeliveredLine className={HERO_BULLET} />
          </ul>
        </div>

        <figure className="relative aspect-[16/10] nav:aspect-auto nav:min-h-full">
          <Image
            src={heroImage}
            alt={t('imageAlt')}
            fill
            preload
            fetchPriority="high"
            placeholder="blur"
            sizes="(min-width: 1024px) 50vw, 100vw"
            className="object-cover"
          />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-navy/50 to-transparent" />
          <figcaption className="eyebrow absolute top-6 left-6 max-w-[calc(100%-3rem)] rounded-lg bg-navy/85 px-3 py-2 text-[10px] text-white">
            {t('imageLabel')}
          </figcaption>
          <div className="absolute right-[4%] bottom-[5%] w-[min(320px,58%)] -rotate-3 overflow-hidden rounded-xl border-[6px] border-white shadow-dialog">
            <Image
              src={insetImage}
              alt={t('insetAlt')}
              placeholder="blur"
              sizes="320px"
              className="aspect-[16/10] h-auto w-full object-cover"
            />
            <p className="eyebrow absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy/90 to-transparent px-3 pt-6 pb-2 text-[10px] text-white">
              {t('insetLabel')}
            </p>
          </div>
        </figure>
      </div>
    </section>
  );
}
