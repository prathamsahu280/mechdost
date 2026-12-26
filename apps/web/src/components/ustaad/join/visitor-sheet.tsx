'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { myMechanicApplication } from '@/lib/mechanic-application-api';
import type { JoinAsk } from '@/lib/ustaad/visitor-state';
import { OneScreenJoin, type JoinFacts } from './one-screen-join';

/**
 * The one small sheet a visitor gets (founder 2026-12-26; spec 23 § 4a-quinquies): when they tap something only members
 * do, or once after two minutes of reading. It can always be closed and reading goes on.
 */
export default function VisitorSheet({
  source,
  onDone,
}: {
  source: JoinAsk;
  onDone: (joined: boolean, how: 'later' | 'close') => void;
}) {
  const t = useTranslations('ustaad.join');
  const locale = useLocale();
  const titleId = useId();
  // `null`: not everything is known (an old free-text application), so the full steps are needed.
  const [facts, setFacts] = useState<JoinFacts | null | undefined>(undefined);

  useEffect(() => {
    const run = { live: true };
    void myMechanicApplication(locale).then((res) => {
      if (run.live) setFacts(res.ok ? (res.data.application?.join ?? null) : null);
    });
    return () => {
      run.live = false;
    };
  }, [locale]);

  return (
    <BottomSheet
      labelledBy={titleId}
      onClose={() => {
        onDone(false, 'close');
      }}
      className="pb-[max(22px,env(safe-area-inset-bottom))]"
    >
      <div className="grid gap-4 p-[18px] pb-0 lg:p-[22px] lg:pb-0" data-visitor-sheet={source}>
        <h2
          id={titleId}
          tabIndex={-1}
          data-sheet-title=""
          data-dialog-title=""
          className="font-heading text-xl font-extrabold text-ink"
        >
          {t('oneTitle')}
        </h2>
        <p className="text-sm leading-relaxed text-muted">{t('oneLead')}</p>
        {facts === undefined ? <div className="skeleton h-40 rounded-card" aria-hidden="true" /> : null}
        {facts ? (
          <OneScreenJoin
            facts={facts}
            source={source}
            onJoined={() => {
              track('mechanic_nudge_choice', { kind: 'visitor_join', choice: 'open' });
              onDone(true, 'close');
            }}
          />
        ) : null}
        {facts === null ? (
          <Link
            href={localePath('/ustaad/join', locale)}
            onClick={() => {
              onDone(false, 'close');
            }}
            className="press inline-flex min-h-12 items-center justify-center rounded-button bg-accent-button px-6 text-base font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
          >
            {t('enter')}
          </Link>
        ) : null}
        <button
          type="button"
          className="press inline-flex min-h-11 items-center justify-center rounded-button text-sm font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
          onClick={() => {
            onDone(false, 'later');
          }}
        >
          {t('later')}
        </button>
      </div>
    </BottomSheet>
  );
}
