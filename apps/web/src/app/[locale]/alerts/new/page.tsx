import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ALERT_KINDS, type AlertKind } from '@mechdost/shared/engagement';
import { AlertAsk } from '@/components/alerts/alert-ask';
import { ClientMessages } from '@/components/ui/client-messages';
import { Container } from '@/components/ui/page-intro';
import type { Locale } from '@/i18n/routing';
import { AUTH_MODE } from '@/lib/auth/mode';
import { CITY, fetchCatalogueProduct } from '@/lib/catalogue/api-source';
import { DATA_MODE } from '@/lib/data-mode';
import { formatPrice } from '@/lib/format';
import { localePath } from '@/lib/locale-path';
import { productFullName } from '@/lib/product-name';
import { loginHref } from '@/lib/record-links';

interface Props {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ slug?: string; sku?: string; kind?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'alerts' });
  // A personal page reached from a product: not for search engines.
  return { title: t('pageTitleDrop'), robots: { index: false } };
}

const isKind = (k: string | undefined): k is AlertKind => ALERT_KINDS.some((x) => x === k);

/**
 * "Alert me when the price drops" / "Tell me when it is back in stock" (founder 2026-12-21; spec 10 "Cart reminders and alerts"). Opened
 * from a plain link on the product page (no script on the product page for it). The product facts come from the catalogue, never
 * from the address bar. Real data and real sign-in builds only.
 */
export default async function NewAlertPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const { slug, sku, kind } = await searchParams;
  if (DATA_MODE !== 'api' || AUTH_MODE !== 'firebase' || !slug || !sku || !isKind(kind)) notFound();
  const product = await fetchCatalogueProduct(slug, locale);
  const variant = product?.variants.find((v) => v.sku === sku);
  if (!product || !variant) notFound();
  const t = await getTranslations('alerts');
  const prefix = locale === 'hi' ? '/hi' : '';
  const here = `/alerts/new?${new URLSearchParams({ slug, sku, kind }).toString()}`;
  const size = product.variants.length > 1 ? ` · ${variant.label}` : '';
  return (
    <Container className="py-10 tab:py-14">
      <div className="mx-auto max-w-xl">
        <h1 className="font-heading text-2xl font-extrabold text-ink tab:text-3xl">
          {t(kind === 'price_drop' ? 'pageTitleDrop' : 'pageTitleStock')}
        </h1>
        <p className="mt-3 font-bold text-ink">
          {productFullName(product.brand, product.name)}
          {size}
        </p>
        <div className="mt-6 rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6">
          <ClientMessages namespaces={['alerts']}>
            <AlertAsk
              sku={sku}
              city={CITY}
              kind={kind}
              priceText={
                variant.pricePaise !== null && variant.inStock ? formatPrice(variant.pricePaise) : null
              }
              productHref={`${prefix}/shop/${encodeURIComponent(slug)}${variant.sku === product.defaultSku ? '' : `?size=${encodeURIComponent(sku)}`}`}
              alertsHref={localePath('/account/alerts', locale)}
              loginHref={loginHref(prefix, `${prefix}${here}`)}
            />
          </ClientMessages>
        </div>
      </div>
    </Container>
  );
}
