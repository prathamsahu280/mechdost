'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import type { CampaignDetail } from '@mechdost/shared/admin-campaigns-api';
import { formatCount } from '@/lib/admin-analytics-view';
import { pressCampaign, testCampaign } from '@/lib/admin-campaigns-api';
import { campaignButtons, messageLanguages, type CampaignButton } from '@/lib/admin-campaigns-view';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { formatPrice } from '@/lib/format';
import { adminCard } from '../admin-ui';
import { portalPrimary, portalQuiet } from '../portal-styles';

type Refusal =
  | 'stale'
  | 'no_phone'
  | 'not_approved'
  | 'not_tested'
  | 'no_picture'
  | 'blocked_template_over'
  | 'blocked_offer_off';
type Said =
  | { ok: true; what: CampaignButton | 'create' }
  | { ok: false; what: Refusal }
  | { ok: false; common: CommonErrorKey };

const REFUSED: Readonly<Record<string, Refusal>> = {
  STALE_CAMPAIGN: 'stale',
  ILLEGAL_TRANSITION: 'stale',
  CAMPAIGN_TEST_NO_PHONE: 'no_phone',
  CAMPAIGN_NOT_APPROVED: 'not_approved',
  CAMPAIGN_OVER: 'blocked_template_over',
  CAMPAIGN_NOT_TESTED: 'not_tested',
  CAMPAIGN_PICTURE: 'no_picture',
  CAMPAIGN_OFFER_OFF: 'blocked_offer_off',
};

/**
 * The buttons of a campaign. Each says in one line what it does, and each asks once more in the same place before it does it (no dialog):
 * the question takes the place of the buttons and gets the focus; Cancel gives it back to the button that was pressed.
 */
export function CampaignActions({
  c,
  made,
  onChanged,
}: {
  c: CampaignDetail;
  made: boolean;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('adminCampaigns');
  const p = useTranslations('portal');
  const locale = useLocale();
  const id = useId();
  const [asking, setAsking] = useState<CampaignButton | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(made ? { ok: true, what: 'create' } : null);
  const result = useRef<HTMLParagraphElement>(null);
  const { main, others } = campaignButtons(c);
  const next = (run: () => void) => void window.requestAnimationFrame(run);

  function ask(what: CampaignButton) {
    setSaid(null);
    setAsking(what);
    next(() => document.getElementById(`${id}-question`)?.focus());
  }
  function cancel(what: CampaignButton) {
    setAsking(null);
    next(() => document.getElementById(`${id}-${what}`)?.focus());
  }
  async function doIt(what: CampaignButton) {
    if (busy) return;
    setBusy(true);
    const [language = 'hi'] = messageLanguages(c);
    const res =
      what === 'test'
        ? await testCampaign(locale, c.id, language)
        : await pressCampaign(locale, c.id, what, c.version);
    // Read again either way: a refusal mostly means that somebody was faster.
    await onChanged();
    setBusy(false);
    setAsking(null);
    const refused = res.ok ? undefined : REFUSED[res.code];
    setSaid(
      res.ok
        ? { ok: true, what }
        : refused
          ? { ok: false, what: refused }
          : { ok: false, common: commonErrorKey(res.code) },
    );
    next(() => result.current?.focus());
  }

  const button = (what: CampaignButton, primary: boolean) => (
    <div key={what} className="flex flex-col gap-x-4 gap-y-1 tab:flex-row tab:items-center">
      <button
        type="button"
        id={`${id}-${what}`}
        data-disclosure-trigger={id}
        data-track={`admin_campaign_${what}`}
        aria-describedby={`${id}-${what}-does`}
        className={`${primary ? portalPrimary : portalQuiet} shrink-0 tab:min-w-44`}
        onClick={() => {
          ask(what);
        }}
      >
        {t(`action_${what}`)}
      </button>
      <div id={`${id}-${what}-does`} className="text-sm text-muted">
        {t(`does_${what}`)}
      </div>
    </div>
  );

  return (
    <div>
      {main === null && others.length === 0 ? null : (
        <div className={adminCard}>
          {asking ? (
            <div role="group" aria-labelledby={`${id}-question`}>
              <h3
                id={`${id}-question`}
                tabIndex={-1}
                className="font-heading text-base font-extrabold text-ink"
              >
                {t(`sure_${asking}`, {
                  count: formatCount(c.counts.pending + c.counts.queued, locale),
                  cost: formatPrice(c.estimatePaise),
                })}
              </h3>
              <div className="mt-1 text-sm text-muted">{t(`does_${asking}`)}</div>
              <div className="mt-3 flex flex-wrap gap-3">
                <button
                  type="button"
                  aria-disabled={busy}
                  data-track={`admin_campaign_${asking}_yes`}
                  className={portalPrimary}
                  onClick={() => void doIt(asking)}
                >
                  {busy ? t('working') : t(`yes_${asking}`)}
                </button>
                <button
                  type="button"
                  data-panel-cancel
                  className={portalQuiet}
                  onClick={() => {
                    if (!busy) cancel(asking);
                  }}
                >
                  {t('cancel')}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {c.startProblems.length > 0 && c.status !== 'draft' ? (
                <div>
                  <h3 className="font-heading text-base font-extrabold text-ink">{t('blocked_title')}</h3>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink">
                    {c.startProblems.map((x) => (
                      <li key={x}>{t(`blocked_${x}`)}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {main ? button(main, true) : null}
              {others.map((what) => button(what, false))}
            </div>
          )}
        </div>
      )}
      <p
        ref={result}
        tabIndex={-1}
        role="status"
        className={`text-sm font-bold ${said ? 'mt-3' : ''} ${said?.ok === false ? 'text-error' : 'text-success'}`}
      >
        {said === null
          ? ''
          : said.ok
            ? t(`done_${said.what}`)
            : 'what' in said
              ? t(said.what)
              : p(said.common)}
      </p>
    </div>
  );
}
