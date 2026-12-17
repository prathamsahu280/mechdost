'use client';

import type { ApplicationStatusView as SharedStatusView } from '@mechdost/shared/shop-tools';
import { useLocale, useTranslations } from 'next-intl';
import { formatDate } from '@/lib/format';
import { stageIndex } from '@/lib/shop-tools-view';
import { StatusTimeline } from '../commerce/status-timeline';

/** Delivery-agent applications (spec 24) share the lookup: the shared status kind includes `delivery_agent` (G3). */
export type ApplicationStatusView = SharedStatusView;

const quiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill disabled:opacity-60';

/** The review timeline of one application: stage only, never the reviewer, reason or contact details. */
export function StatusResult({ view, onAgain }: { view: ApplicationStatusView; onAgain?: () => void }) {
  const t = useTranslations('shopTier2');
  const locale = useLocale();
  const steps: { key: string; title: string; detail: string }[] = (
    ['new', 'in_review', 'approved'] as const
  ).map((s) => ({ key: s, title: t(`stage_${s}`), detail: t(`detail_${s}`) }));
  const rejected = view.stage === 'rejected';
  if (rejected)
    steps.splice(2, 1, { key: 'rejected', title: t('stage_rejected'), detail: t('detail_rejected') });
  const current = view.stage === 'approved' ? steps.length : stageIndex(view.stage);
  return (
    <section
      aria-labelledby="status-result"
      className="max-w-xl rounded-card border border-line-card bg-surface p-6 shadow-card"
    >
      <h2 id="status-result" className="font-heading text-lg font-extrabold text-ink">
        {t(`statusKind_${view.kind}`)}
      </h2>
      <p className="text-sm text-muted">
        {view.code} · {t('statusUpdated', { date: formatDate(view.updatedAt, locale) })}
      </p>
      <div className="mt-5">
        <StatusTimeline
          label={t(`statusKind_${view.kind}`)}
          steps={steps}
          current={rejected ? 2 : current}
          currentLabel={t('statusCurrent')}
        />
      </div>
      {onAgain ? (
        <button type="button" onClick={onAgain} className={`${quiet} mt-5`}>
          {t('statusAgain')}
        </button>
      ) : null}
    </section>
  );
}
