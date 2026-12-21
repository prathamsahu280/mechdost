import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { OrderView } from '@/components/commerce/order-view';
import { OrderViewApi } from '@/components/commerce/order-view-api';
import { ClientMessages } from '@/components/ui/client-messages';
import { PushSoftAskSlot } from '@/components/notices/push-softask-slot';
import { WhatsAppPromptSlot } from '@/components/notices/whatsapp-prompt-slot';
import { Container } from '@/components/ui/page-intro';
import { withCode } from '@/components/ui/code-text';
import type { Locale } from '@/i18n/routing';
import { DATA_MODE } from '@/lib/data-mode';
import { orderPageCode } from '@/lib/record-links';
import { publishedSavings } from '@/lib/savings-content';

interface Props {
  params: Promise<{ locale: Locale; code: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, code } = await params;
  const t = await getTranslations({ locale, namespace: 'order' });
  return { title: t('title', { code }), robots: { index: false } };
}

/**
 * Order tracking (spec 04). Codes are MD-{CITY}-{YYYY}-{6 base32}, or that plus -N for one shop's part; anything else is not looked up. Real data mode
 * (`NEXT_PUBLIC_DATA_MODE=api`) reads the order from the API for the signed-in customer; demo mode from the browser.
 */
export default async function OrderPage({ params }: Props) {
  const { code, locale } = await params;
  const safe = orderPageCode(code);
  const [t, savings] = await Promise.all([getTranslations('order'), publishedSavings(locale)]);
  const savingsOverride = savings['savings.order'] ?? null;
  return (
    <Container className="py-10 tab:py-14">
      <h1 className="font-heading text-[clamp(22px,3vw,40px)] font-extrabold tracking-[-0.02em] break-words text-ink">
        {withCode(t('title', { code: safe || code.slice(0, 40) }), safe || code.slice(0, 40))}
      </h1>
      <div className="mt-8">
        <ClientMessages
          namespaces={
            DATA_MODE === 'api'
              ? [
                  'order',
                  'receipt',
                  'coinsMoment',
                  'account.coinsRule3',
                  'cart',
                  'demo',
                  'waPrompt',
                  'softAsk',
                  'reviews',
                  'supportThread',
                  'refunds',
                  'savings',
                  'delivery.customerStage',
                  'delivery.vehicle',
                  'delivery.failReason',
                  'deliveryCustomer',
                ]
              : [
                  'order',
                  'receipt',
                  'coinsMoment',
                  'account.coinsRule3',
                  'cart',
                  'demo',
                  'savings',
                  'delivery.customerStage',
                  'delivery.vehicle',
                  'delivery.failReason',
                  'deliveryCustomer',
                ]
          }
        >
          <Suspense>
            {/* Inline env, not the imported DATA_MODE: the build folds it and ships only one view's client code
                (JS budget, Q-RCPT-1 2026-12-05; learning L233). */}
            {process.env.NEXT_PUBLIC_DATA_MODE === 'api' ? (
              <OrderViewApi code={safe} savingsOverride={savingsOverride} />
            ) : (
              <OrderView code={safe} savingsOverride={savingsOverride} />
            )}
          </Suspense>
          {/* The occasional WhatsApp opt-in card (spec 10): below the order, real mode only, one card at most. */}
          <div className="mt-6">
            <WhatsAppPromptSlot surface="order" />
          </div>
          {/* The notification soft-ask sheet (spec 10, 2026-12-21): only right after placing (?new=1), signed in, after ~1.5 s. */}
          <PushSoftAskSlot moment="order" />
        </ClientMessages>
      </div>
    </Container>
  );
}
