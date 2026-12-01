import { UsersRound } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { LocalLink } from '@/components/ui/local-link';

/**
 * The Mechanic Network on the workshop portal's Today tab (founder 2026-11-30: mechanics could not find the network;
 * workshop owners and their staff may use it, founder ruling the same day). One quiet card with one link to
 * `/mechanics`, which decides what the account can do (the network stays behind the API gate). Server component.
 */
export async function WorkshopNetworkCard() {
  const t = await getTranslations('partnerWorkshop');
  return (
    <section
      aria-labelledby="workshop-network-title"
      className="mt-6 flex flex-wrap items-center gap-4 rounded-card border border-line-card bg-surface p-5 shadow-card"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-text">
        <UsersRound aria-hidden="true" className="size-5" />
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <h2 id="workshop-network-title" className="font-heading text-lg font-extrabold text-ink">
          {t('networkTitle')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('networkBody')}</p>
      </div>
      <LocalLink
        href="/mechanics"
        data-track="workshop_portal_mechanic_network"
        className="press inline-flex min-h-11 items-center justify-center rounded-button border border-line-card px-5 text-sm font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {t('networkAction')}
      </LocalLink>
    </section>
  );
}
