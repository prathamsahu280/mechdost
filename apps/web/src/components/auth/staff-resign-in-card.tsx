'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

const card = 'rounded-2xl border border-line-card bg-surface p-4 shadow-card tab:p-5';
const btnPrimary =
  'press inline-flex min-h-12 items-center justify-center gap-2 rounded-button bg-accent-button px-6 text-[15px] font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus';

/** The action: sign out and come back through the login, returning to this page (founder 2026-12-02). */
export function useStaffResignIn(): () => void {
  const pathname = usePathname();
  return () => {
    void import('@/lib/auth/sign-out').then((m) => m.signOutEverywhere(pathname));
  };
}

/**
 * One calm card when the staff session ended: one action. `ns` is the message namespace holding
 * `staffExpiredTitle`, `staffExpiredBody` and `staffExpiredAction`.
 */
export function StaffResignInCard({
  ns,
  track = 'staff_resignin_click',
}: {
  ns: 'portal' | 'ustaad.shell';
  track?: string;
}) {
  const t = useTranslations(ns);
  const resign = useStaffResignIn();
  // The admin console already has its page title (h1); the network pages have none.
  const Heading = ns === 'portal' ? 'h2' : 'h1';
  return (
    <section
      aria-labelledby="staff-resignin-title"
      className={`${card} mx-auto grid max-w-2xl justify-items-center gap-3 text-center`}
    >
      <Heading id="staff-resignin-title" className="font-heading text-xl font-extrabold text-ink">
        {t('staffExpiredTitle')}
      </Heading>
      <p className="text-[15px] text-muted">{t('staffExpiredBody')}</p>
      <button type="button" onClick={resign} className={btnPrimary} data-track={track}>
        {t('staffExpiredAction')}
      </button>
    </section>
  );
}
