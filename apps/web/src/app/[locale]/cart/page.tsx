import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { CartRecommendations } from '@/components/catalogue/recommendations-cart';
import { CartView } from '@/components/commerce/cart-view';
import { RecentlyViewedLazy } from '@/components/personalisation/recently-viewed-lazy';
import { recentLabels } from '@/lib/recent-labels';
import { TrustLine } from '@/components/site/trust-line';
import { ClientMessages } from '@/components/ui/client-messages';
import { Container } from '@/components/ui/page-intro';
import type { Locale } from '@/i18n/routing';
import { DATA_MODE } from '@/lib/data-mode';
import type { CartOffer } from '@/components/commerce/cart-offer-card';
import { UstaadTagSmall } from '@/components/home/ustaad-tag';
import { offerEnd, offerUntilKey } from '@/lib/first-order-offer';
import { formatPrice } from '@/lib/format';
import { offerForSpot } from '@/lib/offers-source';
import { savingsLineText } from '@mechdost/shared/content';
import { deliveryLabelsIfOn } from '@/lib/delivery/labels';
import { publishedSavings } from '@/lib/savings-content';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'cart' });
  return { title: t('title'), robots: { index: false } };
}

/** Product slugs the browser mirrored into its cookie (`demo/store.ts`); anything that is not a slug is dropped. */
async function cartSlugs(): Promise<string[]> {
  const raw = (await cookies()).get('mechdost-cart-slugs')?.value ?? '';
  return raw
    .split(',')
    .filter((s) => /^[a-z0-9][a-z0-9-]{0,78}$/.test(s))
    .slice(0, 20);
}

async function CartSuggestions({ locale }: { locale: Locale }) {
  const slugs = await cartSlugs();
  if (slugs.length === 0) return null;
  return <CartRecommendations slugs={slugs} locale={locale} />;
}

/** Cart (spec 03) — demo store until the server cart with re-pricing ships in Phase 1. */
export default async function CartPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  const [t, to, ts, published, recent, delivery, found] = await Promise.all([
    getTranslations('cart'),
    getTranslations('home.firstOrder'),
    getTranslations('savings'),
    publishedSavings(locale),
    recentLabels(),
    deliveryLabelsIfOn(),
    offerForSpot('cart', locale),
  ]);
  // The running first order offer (founder 2026-12-25): picture and sentences are made here, but for the two sums of the cart.
  const cartOffer = (): CartOffer | null => {
    if (!found) return null;
    const { offer: o, readAt } = found;
    const amount = formatPrice(o.amountPaise);
    const minimum = formatPrice(o.minimumPaise);
    const end = o.endsAt === null ? null : offerEnd(o.endsAt, locale);
    return {
      id: o.id,
      title: o.title,
      amountPaise: o.amountPaise,
      minimumPaise: o.minimumPaise,
      endsAt: o.endsAt,
      readAt,
      until: end && to(offerUntilKey(end), { day: end.day, time: end.time ?? '' }),
      below: t('offerBelow', { more: '{more}', amount }),
      reached: t('offerReached', { amount }),
      reachedLater: t('offerReachedLater', { amount }),
      takenLater: t('offerTakenLater'),
      lineLater: t('offerLineLater', { amount }),
      progress: t('offerProgress', { have: '{have}', minimum }),
      taken: t('offerTaken'),
      empty: o.minimumPaise > 0 ? t('offerEmpty', { amount, minimum }) : t('offerEmptyAll', { amount }),
      art: (
        <UstaadTagSmall
          amountPaise={o.amountPaise}
          off={to('tagOff')}
          hindi={locale === 'hi'}
          className="h-auto w-full"
        />
      ),
    };
  };
  // "Your savings" estimate (decision 2026-11-26): wording resolved here, so the cart ships no extra i18n or fetch.
  const savings = {
    label: savingsLineText('savings.cart', published['savings.cart'], ts('cart'), ''),
    note: ts('cartNote'),
    // Placeholders filled in the browser with the quote's parts (simulation B12).
    split: ts('cartSplit', { mrp: '{mrp}', delivery: '{delivery}' }),
  };
  return (
    <Container className="py-10 tab:py-14">
      <h1 className="font-heading text-[clamp(30px,3.4vw,44px)] font-extrabold tracking-[-0.03em] text-ink">
        {t('title')}
      </h1>
      <TrustLine placement="checkout" className="mt-3 max-w-prose text-[15px] text-muted" />
      <div className="mt-8">
        <ClientMessages namespaces={['cart', 'catalogue', 'quote', 'categories', 'checkout']}>
          <CartView savings={savings} delivery={delivery} offer={cartOffer()} />
        </ClientMessages>
      </div>
      {/* "Add before checkout" (spec 11): a Server Component under the cart, real data mode only. */}
      {DATA_MODE === 'api' ? (
        <Suspense fallback={null}>
          <CartSuggestions locale={locale} />
        </Suspense>
      ) : null}
      {/* Recently viewed (personalisation phase 2): a lazy island under everything else. */}
      <RecentlyViewedLazy surface="cart" locale={locale} labels={recent} />
    </Container>
  );
}
