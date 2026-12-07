'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ConsoleCaps } from '@mechdost/shared/ustaad/dto/console';
import {
  AdminAwardsDto,
  MonthShareDto,
  PickResultDto,
  ShortlistDto,
  type AdminMonthAward,
  type MonthShare,
  type Shortlist,
  type ShortlistRow,
} from '@mechdost/shared/ustaad/dto/recognition';
import { istMonthOf, previousIstMonth } from '@mechdost/shared/ustaad/recognition';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { downloadMonthImage, monthOptions } from '@/lib/admin-ustaad-month';
import { monthWords } from '@/lib/ustaad/recognition';
import { LoadState } from '../admin-site-api';
import { adminCard, EmptyState } from '../admin-ui';
import { portalField } from '../portal-styles';
import { labelClass, useErrorText } from './console-common';

const btn =
  'press inline-flex min-h-11 items-center justify-center rounded-button px-4 text-sm font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';
const primary = `${btn} bg-accent-button text-white hover:bg-accent-button-hover aria-disabled:opacity-60`;
const quiet = `${btn} border border-input-border bg-surface text-ink hover:bg-pill aria-disabled:opacity-60`;

/**
 * Admin → Ustaad → Ustaad of the Month (founder 2026-12-08; spec 23 § 9.8): pick a city and a month (last month by
 * default), read the ranked shortlist (monthly Hunar, best answers, helpful %, active days, strikes; the excluded with
 * the reason), pick one winner with an inline confirm (no modal), then download the Instagram images and copy the
 * captions. The pick button shows only for `ustaad:recognition`; the API checks every call.
 */
export function MonthSection({ caps, headId }: { caps: ConsoleCaps; headId: string }) {
  const t = useTranslations('ustaad.month');
  const errorText = useErrorText();
  const locale = useLocale();
  const ids = useId();
  const cities = caps.cities ?? [];
  const [city, setCity] = useState<string>(cities[0] ?? 'RPR');
  const [month, setMonth] = useState(() => previousIstMonth(istMonthOf(new Date())));
  const [data, setData] = useState<Shortlist | null>(null);
  const [error, setError] = useState<CommonErrorKey | null>(null);
  const [status, setStatus] = useState('');
  const [failure, setFailure] = useState('');
  const [confirm, setConfirm] = useState<ShortlistRow | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<AdminMonthAward[]>([]);
  // A11y review 2026-12-08: focus moves into the inline confirm, back to its Pick button on Cancel, and to the
  // section heading after a pick; a refresh keeps the old table on screen instead of unmounting it.
  const pickButtons = useRef(new Map<string, HTMLButtonElement>());
  const confirmText = useRef<HTMLParagraphElement>(null);
  const nameOf = (r: Pick<ShortlistRow, 'displayName' | 'displayNameHi'>) =>
    locale === 'hi' && r.displayNameHi ? r.displayNameHi : r.displayName;

  useEffect(() => {
    if (confirm) confirmText.current?.focus();
  }, [confirm]);

  useEffect(() => {
    setData(null);
  }, [city, month]);

  const load = useCallback(async () => {
    const res = await adminApi(
      locale,
      `/admin/ustaad/month/shortlist?city=${city}&month=${month}`,
      ShortlistDto,
    );
    if (!res.ok) {
      setError(commonErrorKey(res.code));
      return;
    }
    setError(null);
    setData(res.data);
    track('admin_ustaad_month_shortlist_viewed', {
      candidates: res.data.items.filter((r) => !r.excluded).length,
      excluded: res.data.items.filter((r) => r.excluded).length,
      closed: res.data.closed,
    });
    const h = await adminApi(locale, `/admin/ustaad/month/awards?city=${city}`, AdminAwardsDto);
    if (h.ok) setHistory(h.data.items);
  }, [locale, city, month]);

  useEffect(() => {
    void load();
  }, [load]);

  async function pick(row: ShortlistRow) {
    if (busy) return;
    setBusy(true);
    const res = await adminApi(locale, '/admin/ustaad/month/awards', PickResultDto, {
      method: 'POST',
      body: { city, month, memberId: row.memberId, ...(note.trim() ? { note: note.trim() } : {}) },
    });
    setBusy(false);
    setConfirm(null);
    setStatus('');
    setFailure('');
    if (!res.ok) {
      setFailure(res.code === 'USTAAD_MONTH_TAKEN' ? t('already_picked') : errorText(res.code));
    } else {
      setStatus(
        `${t('picked', { name: nameOf(row) })}. ${res.data.posted ? t('post_done') : t('post_skipped')}`,
      );
    }
    await load();
    requestAnimationFrame(() => document.getElementById(headId)?.focus());
  }

  async function retryPost(award: AdminMonthAward) {
    const res = await adminApi(locale, `/admin/ustaad/month/awards/${award.id}/post`, PickResultDto, {
      method: 'POST',
    });
    setStatus(res.ok ? (res.data.posted ? t('post_done') : t('post_skipped')) : '');
    setFailure(res.ok ? '' : errorText(res.code));
    if (res.ok) await load();
  }

  return (
    <section aria-labelledby={headId} className="grid gap-4">
      <div className="grid gap-1">
        <h2 id={headId} tabIndex={-1} className="font-heading text-xl font-extrabold text-ink">
          {t('admin_title')}
        </h2>
        <p className="text-sm text-muted">{t('admin_intro')}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <div className="grid gap-1">
          <label htmlFor={`${ids}-city`} className={labelClass}>
            {t('admin_city')}
          </label>
          <select
            id={`${ids}-city`}
            className={portalField}
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
            }}
          >
            {(cities.length ? cities : [city]).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor={`${ids}-month`} className={labelClass}>
            {t('admin_month')}
          </label>
          <select
            id={`${ids}-month`}
            className={portalField}
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
            }}
          >
            {monthOptions(new Date(), 12).map((m) => (
              <option key={m} value={m}>
                {monthWords(m, locale)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p role="status" className="text-sm font-bold text-success empty:sr-only">
        {status}
      </p>
      <p role="alert" className="text-sm font-bold text-error empty:sr-only">
        {failure}
      </p>
      {error ? (
        <LoadState error={error} onRetry={() => void load()} />
      ) : !data ? (
        <LoadState error={null} onRetry={() => void load()} />
      ) : !data.enabled ? (
        <p className={`${adminCard} text-sm text-ink`}>{t('admin_off')}</p>
      ) : (
        <>
          {!data.closed ? <p className="text-sm font-bold text-warning">{t('admin_open_month')}</p> : null}
          {data.award ? (
            <AwardPanel
              award={data.award}
              onRetryPost={(a) => void retryPost(a)}
              canPick={caps.recognition === true}
            />
          ) : null}
          {!(caps.recognition === true) && !data.award ? (
            <p className="text-sm text-muted">{t('pick_only_super')}</p>
          ) : null}
          {data.items.length === 0 ? (
            <EmptyState title={t('admin_empty')} />
          ) : (
            <div
              className="overflow-x-auto focus-visible:outline-3 focus-visible:outline-focus"
              role="region"
              tabIndex={0}
              aria-labelledby={`${ids}-cap`}
            >
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <caption id={`${ids}-cap`} className="sr-only">
                  {t('admin_shortlist')}
                </caption>
                <thead>
                  <tr className="border-b border-line-card text-muted">
                    {(
                      [
                        'col_rank',
                        'col_member',
                        'col_hunar',
                        'col_best',
                        'col_helpful',
                        'col_days',
                        'col_status',
                      ] as const
                    ).map((k) => (
                      <th key={k} scope="col" className="px-2 py-2 font-bold">
                        {t(k)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((r) => (
                    <tr key={r.memberId} className="border-b border-line-card align-top">
                      <td className="px-2 py-2 font-bold text-ink">{r.rank}</td>
                      <th scope="row" className="px-2 py-2 text-left font-bold text-ink">
                        <span data-user-content>
                          {locale === 'hi' && r.displayNameHi ? r.displayNameHi : r.displayName}
                        </span>
                        <span className="block text-xs font-normal text-muted">@{r.handle}</span>
                      </th>
                      <td className="px-2 py-2 text-ink">{r.hunar}</td>
                      <td className="px-2 py-2 text-ink">{r.bestAnswers}</td>
                      <td className="px-2 py-2 text-ink">
                        {r.helpfulPct === null ? (
                          <>
                            <span aria-hidden="true">-</span>
                            <span className="sr-only">{t('no_votes')}</span>
                          </>
                        ) : (
                          `${String(r.helpfulPct)}%`
                        )}
                      </td>
                      <td className="px-2 py-2 text-ink">{r.activeDays}</td>
                      <td className="px-2 py-2">
                        {r.excluded ? (
                          <span className="text-muted">
                            {t(`excl_${r.excluded}`, {
                              n: r.excluded === 'recent_winner' ? data.noRepeatMonths : data.minActiveDays,
                            })}
                          </span>
                        ) : data.canPick && (data.closed || month === istMonthOf(new Date())) ? (
                          confirm?.memberId === r.memberId ? (
                            <div className="grid gap-2">
                              <p
                                ref={confirmText}
                                tabIndex={-1}
                                className="text-ink focus-visible:outline-3 focus-visible:outline-focus"
                              >
                                {t('pick_confirm', {
                                  name: nameOf(r),
                                  month: monthWords(month, locale),
                                  coins: data.coins,
                                })}
                              </p>
                              <label htmlFor={`${ids}-note`} className={labelClass}>
                                {t('pick_note')}
                              </label>
                              <input
                                id={`${ids}-note`}
                                className={portalField}
                                maxLength={200}
                                value={note}
                                onChange={(e) => {
                                  setNote(e.target.value);
                                }}
                              />
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  className={primary}
                                  aria-disabled={busy}
                                  onClick={() => void pick(r)}
                                  data-track="admin_ustaad_month_pick"
                                >
                                  {t('pick_go')}
                                </button>
                                <button
                                  type="button"
                                  className={quiet}
                                  onClick={() => {
                                    setConfirm(null);
                                    requestAnimationFrame(() => pickButtons.current.get(r.memberId)?.focus());
                                  }}
                                >
                                  {t('pick_cancel')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className={quiet}
                              ref={(el) => {
                                if (el) pickButtons.current.set(r.memberId, el);
                                else pickButtons.current.delete(r.memberId);
                              }}
                              onClick={() => {
                                setConfirm(r);
                                setNote('');
                              }}
                            >
                              {t('pick')}
                              <span className="sr-only">: {nameOf(r)}</span>
                            </button>
                          )
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {history.length > 0 ? (
            <div className="grid gap-2">
              <h3 className="font-heading text-lg font-extrabold text-ink">{t('admin_history')}</h3>
              <ul role="list" className="grid gap-2">
                {history.map((a) => (
                  <li key={a.id} className={`${adminCard} text-sm text-ink`}>
                    <span className="font-bold">{monthWords(a.month, locale)}</span> ·{' '}
                    <span data-user-content>{a.displayName}</span> · {t(`consent_${a.consent}`)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

/** The picked winner: consent state, the post, the two image downloads and the two captions (editable, copyable). */
function AwardPanel({
  award,
  onRetryPost,
  canPick,
}: {
  award: AdminMonthAward;
  onRetryPost: (a: AdminMonthAward) => void;
  canPick: boolean;
}) {
  const t = useTranslations('ustaad.month');
  const locale = useLocale();
  const ids = useId();
  const [share, setShare] = useState<MonthShare | null>(null);
  const [en, setEn] = useState('');
  const [hi, setHi] = useState('');
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState('');

  useEffect(() => {
    let live = true;
    void adminApi(locale, `/admin/ustaad/month/awards/${award.id}/share`, MonthShareDto).then((r) => {
      if (!live || !r.ok) return;
      setShare(r.data);
      setEn(r.data.captionEn);
      setHi(r.data.captionHi);
    });
    return () => {
      live = false;
    };
  }, [locale, award.id, award.version]);

  async function download(format: 'portrait' | 'square') {
    setNote('');
    setFailed('');
    const ok = await downloadMonthImage(locale, award.id, format);
    if (ok) track('admin_ustaad_month_image_downloaded', { format });
    else setFailed(t('download_error'));
  }

  async function copy(which: 'en' | 'hi') {
    setNote('');
    setFailed('');
    try {
      await navigator.clipboard.writeText(which === 'en' ? en : hi);
      setNote(t('copied'));
      track('admin_ustaad_month_caption_copied', { locale: which });
    } catch {
      setFailed(t('copy_error'));
    }
  }

  return (
    <div className={`${adminCard} grid gap-3 border-accent`}>
      <h3 className="font-heading text-lg font-extrabold text-ink">
        {t('picked', { name: share?.shownName ?? award.displayName })}
      </h3>
      {award.coins > 0 ? (
        <p className="text-sm text-ink">{t('picked_coins', { coins: award.coins })}</p>
      ) : null}
      <p className="text-sm text-ink">{t(`consent_${award.consent}`)}</p>
      {award.postId ? (
        <p className="text-sm text-ink">{t('post_done')}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-ink">{t('post_skipped')}</p>
          {canPick ? (
            <button
              type="button"
              className={quiet}
              onClick={() => {
                onRetryPost(award);
              }}
            >
              {t('create_post')}
            </button>
          ) : null}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} onClick={() => void download('portrait')}>
          {t('download_portrait')}
        </button>
        <button type="button" className={quiet} onClick={() => void download('square')}>
          {t('download_square')}
        </button>
      </div>
      <p className="text-sm text-muted">{t('caption_help')}</p>
      {(['en', 'hi'] as const).map((l) => (
        <div key={l} className="grid gap-1">
          <label htmlFor={`${ids}-${l}`} className={labelClass}>
            {t(l === 'en' ? 'caption_en' : 'caption_hi')}
          </label>
          <textarea
            id={`${ids}-${l}`}
            className={`${portalField} min-h-24`}
            value={l === 'en' ? en : hi}
            lang={l}
            onChange={(e) => {
              if (l === 'en') setEn(e.target.value);
              else setHi(e.target.value);
            }}
          />
          <button type="button" className={`${quiet} justify-self-start`} onClick={() => void copy(l)}>
            {t('copy')}
            <span className="sr-only">: {t(l === 'en' ? 'caption_en' : 'caption_hi')}</span>
          </button>
        </div>
      ))}
      <p role="status" className="text-sm font-bold text-ink empty:sr-only">
        {note}
      </p>
      <p role="alert" className="text-sm font-bold text-error empty:sr-only">
        {failed}
      </p>
    </div>
  );
}
