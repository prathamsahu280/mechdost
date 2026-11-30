'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import type { BestAnswerItem } from '@mechdost/shared/ustaad/dto/qa';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { btnQuiet, card, LoadFailed, LoadingBlock, SampleNote, useCodeLabel } from '../common';
import { UstaadIcon } from '../shell/icons';
import { useSocial, useSocialAction, useSocialError } from './social-common';

/**
 * Profile "Best answers" tab (approved prototype 2026-11-30): the member's answers that the asker chose as the best,
 * newest first, each opening its question. Real data from `GET /ustaad/members/{id}/best-answers` (questions the viewer
 * may see only); an honest empty state when there are none.
 */
export function BestAnswersList({ memberId }: { memberId: string }) {
  const t = useTranslations('ustaad.feed');
  const locale = useLocale();
  const nf = new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN');
  const client = useSocialAction();
  const errorText = useSocialError('feed');
  const { loaded, reload, sample } = useSocial(
    (c) => c.memberBestAnswers(memberId, null),
    `best-${memberId}`,
  );
  const [items, setItems] = useState<BestAnswerItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const codeLabel = useCodeLabel();

  useEffect(() => {
    if (loaded.state !== 'ok') return;
    setItems(loaded.data.items);
    setCursor(loaded.data.nextCursor);
  }, [loaded]);

  async function more() {
    if (!cursor || busy) return;
    setBusy(true);
    const r = await (await client()).memberBestAnswers(memberId, cursor);
    setBusy(false);
    if (!r.ok) {
      setStatus(errorText(r.code));
      return;
    }
    setItems((xs) => [...xs, ...r.data.items.filter((i) => !xs.some((x) => x.answerId === i.answerId))]);
    setCursor(r.data.nextCursor);
  }

  if (loaded.state === 'loading') return <LoadingBlock />;
  if (loaded.state === 'error') return <LoadFailed message={errorText(loaded.code)} onRetry={reload} />;
  if (items.length === 0) return <p className={`${card} text-[15px] text-muted`}>{t('noBestAnswers')}</p>;
  return (
    <div className="grid gap-3">
      <SampleNote show={sample} />
      <ul className="grid gap-3">
        {items.map((i) => {
          const tag = [i.segmentCode, i.workCode]
            .map((c) => codeLabel(c))
            .filter((c): c is string => c !== null)
            .join(' · ');
          return (
            <li key={i.answerId}>
              <Link
                href={localePath(`/ustaad/q/${i.questionCode}`, locale)}
                onClick={() => {
                  track('ustaad_best_answer_opened', {});
                }}
                className={`${card} u-best-frame grid gap-2 hover:border-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus`}
              >
                <span className="u-best-stamp inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-extrabold">
                  <UstaadIcon name="medal" size={16} />
                  {t('bestAnswerStamp')}
                </span>
                <span className="font-heading text-[16px] font-extrabold text-ink">
                  {i.questionTitle ?? t('voiceQuestion')}
                </span>
                {i.excerpt ? (
                  <span data-user-content className="line-clamp-3 text-[15px] text-ink">
                    {i.excerpt}
                  </span>
                ) : i.hasVoice ? (
                  <span className="text-sm text-muted">{t('voiceAnswer')}</span>
                ) : null}
                <span className="flex flex-wrap gap-x-3 text-sm text-muted">
                  {tag ? <span>{tag}</span> : null}
                  <span className="tabular-nums">{t('bestHelpful', { n: nf.format(i.helpful) })}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p role="status" className="text-sm font-bold text-ink empty:sr-only">
        {status}
      </p>
      {cursor ? (
        <button type="button" onClick={() => void more()} disabled={busy} className={btnQuiet}>
          {t('loadMore')}
        </button>
      ) : null}
    </div>
  );
}
