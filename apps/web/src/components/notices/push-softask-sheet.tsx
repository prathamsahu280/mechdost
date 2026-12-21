'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { KindTile, type SpriteKind } from '@/components/ui/kind-tile';
import { track } from '@/lib/analytics';
import { fetchNoticePreferences } from '@/lib/notices-api';
import {
  PUSH_CONFIGURED,
  SOFTASK_DELAY_MS,
  SOFTASK_RETURN_WINDOW_MS,
  clearPushSnooze,
  clickOutsideBox,
  dismissalFor,
  engagementReached,
  markSoftAskShown,
  probeBrowser,
  pushEnvironment,
  pushSnoozed,
  savedPushDeviceId,
  setSoftAskDismissedCount,
  snoozePush,
  softAskDismissedCount,
  softAskEligible,
  softAskShownBefore,
  type SoftAskMoment,
} from '@/lib/push/push-state';

const primary =
  'press inline-flex min-h-11 w-full items-center justify-center rounded-button bg-accent-button px-4 text-sm font-bold text-white hover:bg-accent-button-hover disabled:opacity-60';
const quiet =
  'press inline-flex min-h-11 w-full items-center justify-center rounded-button border border-input-border px-4 text-sm font-bold text-ink hover:bg-pill disabled:opacity-60';

const PREVIEW: Record<
  SoftAskMoment,
  { text: 'previewOrder' | 'previewBooking' | 'previewGeneric' | 'previewEngaged'; tile: SpriteKind }
> = {
  order: { text: 'previewOrder', tile: 'lubricant' },
  booking: { text: 'previewBooking', tile: 'workshop' },
  account: { text: 'previewGeneric', tile: 'part' },
  general: { text: 'previewEngaged', tile: 'lubricant' },
};
const BENEFITS = ['benefit1', 'benefit2', 'benefit3'] as const;
const MARK = { light: '/brand/mechdost-mark.svg', dark: '/brand/mechdost-mark-dark.svg' } as const;

type Phase = 'allow' | 'ios' | 'done';

/** One session-storage value: read it, or write it when a value is given (storage may be blocked). */
function session(key: string, value?: string): string | null {
  try {
    if (value === undefined) return sessionStorage.getItem(key);
    sessionStorage.setItem(key, value);
    return value;
  } catch {
    return null;
  }
}

/**
 * Counts this visit's engagement for the general moment: one more page view now, then one second for every second the tab is
 * visible (a timer that skips hidden tabs). Lives in the sheet's own chunk, so a page that does not host the sheet pays nothing.
 */
function startCounter() {
  const KEY = 'md.push.eng';
  const load = (): { pages: number; seconds: number; returning: boolean } => {
    try {
      const raw = session(KEY);
      if (raw) return JSON.parse(raw) as { pages: number; seconds: number; returning: boolean };
    } catch {
      // fall through to a fresh visit
    }
    let returning = false;
    try {
      const last = Number(localStorage.getItem('md.push.lastVisit'));
      returning = last > 0 && Date.now() - last < SOFTASK_RETURN_WINDOW_MS;
      localStorage.setItem('md.push.lastVisit', String(Date.now()));
    } catch {
      // storage blocked: a first visit
    }
    return { pages: 0, seconds: 0, returning };
  };
  const state = load();
  state.pages += 1;
  const save = () => session(KEY, JSON.stringify(state));
  save();
  const timer = setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    state.seconds += 1;
    save();
  }, 1000);
  return {
    read: () => ({ ...state }),
    stop: () => {
      clearInterval(timer);
    },
  };
}
type Closing = 'not_now' | 'esc' | 'backdrop' | 'ios_done';

/** The mock lock-screen notification: real UI, not a picture, in the site's own tokens. Decorative (the text above says it all). */
function Preview({ moment, t }: { moment: SoftAskMoment; t: (key: string) => string }) {
  const { text, tile } = PREVIEW[moment];
  const [head, ...rest] = t(text).split(' · ');
  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-sm px-3 pt-2 pb-1">
      {/* A second card peeking out behind, the way a phone stacks notifications. */}
      <div className="absolute inset-x-6 top-0 h-6 rounded-inset bg-pill" />
      <div className="relative flex items-center gap-3 rounded-inset border border-line-card bg-surface p-3 shadow-card">
        <span className="grid size-10 shrink-0 place-items-center rounded-button bg-surface-alt ring-1 ring-line ring-inset">
          <img src={MARK.light} alt="" width={27} height={24} className="brand-logo-light h-5 w-auto" />
          <img src={MARK.dark} alt="" width={27} height={24} className="brand-logo-dark h-5 w-auto" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2 text-[11px] font-semibold text-muted">
            <span>{t('previewTag')} · MechDost</span>
            <span>{t('previewNow')}</span>
          </span>
          <span className="mt-0.5 block text-[13px] leading-snug font-bold text-ink">{head}</span>
          {rest.length > 0 ? (
            <span className="block text-[13px] leading-snug text-muted">{rest.join(' · ')}</span>
          ) : null}
        </span>
        <KindTile kind={tile} size="md" />
      </div>
    </div>
  );
}

/**
 * The notification soft-ask (founder 2026-12-21: "make it like a prompt … in the prompt make it attractive"; spec 10).
 * A pre-permission sheet: it explains what the person gets, in the site's own look, and only the "Allow" button calls the
 * browser's real permission question (so the one-shot browser prompt is not spent on someone who was never asked properly).
 * Bottom sheet on phones, centred card from 1024 px, on one native `<dialog>` (focus trap, Esc and the backdrop both mean
 * "Not now"). Honest by design (CCPA dark-pattern rules 2023): two equal buttons, neutral "Not now", no countdown, nothing
 * pre-ticked, and the line that offers need their own consent. It shows nothing until the API confirms a signed-in person
 * and the admin switch, waits for the page to settle, and steps aside when another prompt card is on the page.
 */
type Say = (key: string) => string;

/** Text from the page's message provider (order, service request and account pages). */
function FromProvider({ moment }: { moment: SoftAskMoment }) {
  const translate = useTranslations('softAsk');
  const locale = useLocale();
  return <SheetBody moment={moment} locale={locale} t={(key) => translate(key as never)} />;
}

export default function PushSoftAskSheet({
  moment,
  labels,
  locale,
}: {
  moment: SoftAskMoment;
  /** With `labels`: the page's language (no client provider there to ask). */
  locale?: string;
  /** The sheet's text as props, where the page has no client message provider (home, shop, product, workshops). */
  labels?: Record<string, string> | undefined;
}) {
  if (labels && locale) return <SheetBody moment={moment} locale={locale} t={(key) => labels[key] ?? key} />;
  return <FromProvider moment={moment} />;
}

function SheetBody({ moment, locale, t }: { moment: SoftAskMoment; locale: string; t: Say }) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const settings = useRef({ snoozeDays: 14, maxDismiss: 2 });
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>('allow');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // Decide, then wait for the page to settle: signed in (the API says so), switched on, nothing else asking.
  useEffect(() => {
    const general = moment === 'general';
    // The cheap checks on this device first: only the pages right after placing (`?new=1`), the account page and (general)
    // the browse pages, and only a browser that could be asked. Nothing is fetched otherwise.
    if (!general && moment !== 'account' && !new URLSearchParams(window.location.search).has('new')) return;
    // General: once per visit, and not again for a guest in this visit (the API answered "not signed in").
    if (general && (session('md.push.softaskVisitShown') || session('md.push.softaskGuest'))) return;
    const here = pushEnvironment(probeBrowser());
    const could = softAskEligible({
      configured: PUSH_CONFIGURED,
      env: here,
      enabled: here === 'granted' && savedPushDeviceId() !== null,
      snoozed: pushSnoozed(),
      moment,
      shownBefore: softAskShownBefore(),
    });
    if (!could) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tick: ReturnType<typeof setInterval> | undefined;
    const started = Date.now();
    const show = () => {
      // One prompt per page: the WhatsApp card, the old inline card and any open sheet win.
      if (document.querySelector('[data-wa-prompt-card], #push-prompt-title, dialog[open]')) return false;
      // Re-read the browser now (permission may have changed in another tab).
      const env = pushEnvironment(probeBrowser());
      if (env !== 'default' && env !== 'ios-needs-home-screen') return false;
      setPhase(env === 'ios-needs-home-screen' ? 'ios' : 'allow');
      if (general) session('md.push.softaskVisitShown', '1');
      setOpen(true);
      return true;
    };
    // The engagement counter of this visit (this tab, this session only): page views, visible seconds, second visit.
    const counter = general ? startCounter() : null;
    void fetchNoticePreferences(locale).then((res) => {
      if (!live) return;
      if (!res.ok) {
        if (general) session('md.push.softaskGuest', '1');
        return;
      }
      if (!res.data.softAskEnabled) return;
      settings.current = { snoozeDays: res.data.promptSnoozeDays, maxDismiss: res.data.softAskMaxDismiss };
      if (counter) {
        const { softAskGeneralMinPages: minPages, softAskGeneralMinSeconds: minSeconds } = res.data;
        tick = setInterval(() => {
          const c = counter.read();
          const settled = Date.now() - started >= SOFTASK_DELAY_MS;
          if (settled && engagementReached({ ...c, minPages, minSeconds })) {
            clearInterval(tick);
            show();
          }
        }, 1000);
        return;
      }
      timer = setTimeout(
        () => {
          if (live) show();
        },
        Math.max(0, SOFTASK_DELAY_MS - (Date.now() - started)),
      );
    });
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
      if (tick) clearInterval(tick);
      counter?.stop();
    };
  }, [locale, moment]);

  useEffect(() => {
    const d = ref.current;
    if (!open || !d) return;
    const opener = document.activeElement;
    if (!d.open) d.showModal();
    // Initial focus is the dialog's title (WAI dialog guidance for content that explains before it asks): neither button is
    // focused, so no ring shows on open (founder 2026-12-21), the name is read first, and a stray Enter or Space while the person
    // is typing cannot start the browser's permission prompt. Both buttons keep their normal focus rings when tabbed to.
    titleRef.current?.focus();
    markSoftAskShown();
    track('push_softask_shown', { moment, variant: phase === 'ios' ? 'ios' : 'normal' });
    return () => {
      if (d.open) d.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
    // Opened once; `phase` is fixed when it opens.
  }, [open]);

  // The buttons are swapped when "Allow" succeeds: keep focus inside the sheet, on "Done".
  useEffect(() => {
    if (open && phase === 'done') titleRef.current?.focus();
  }, [open, phase]);

  if (!open) return null;

  function dismiss(how: Closing) {
    // While the browser's permission question is open (after Allow) Esc and the backdrop do nothing.
    if (busy && how !== 'not_now') return;
    track('push_softask_dismissed', { moment, how });
    const next = dismissalFor(
      how,
      softAskDismissedCount(),
      settings.current.maxDismiss,
      settings.current.snoozeDays,
    );
    setSoftAskDismissedCount(next.count);
    snoozePush(next.restDays);
    setOpen(false);
  }

  async function allow() {
    setBusy(true);
    setFailed(false);
    track('push_softask_allowed', { moment });
    const { enablePush } = await import('@/lib/push/enable-push');
    const res = await enablePush(locale);
    setBusy(false);
    if (res.ok) {
      clearPushSnooze();
      setSoftAskDismissedCount(0);
      track('push_permission_result', { result: 'granted' });
      track('push_enabled', { source: 'softask' });
      setPhase('done');
    } else if (res.reason === 'denied') {
      track('push_permission_result', { result: 'denied' });
      setOpen(false);
    } else setFailed(true);
  }

  return (
    <dialog
      ref={ref}
      data-push-softask=""
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (busy) return;
        if (phase === 'done') setOpen(false);
        else dismiss('esc');
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget || busy) return;
        // A tap on the dialog's own padding is not a backdrop tap: only a point outside its box is.
        if (!clickOutsideBox(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())) return;
        if (phase === 'done') setOpen(false);
        else dismiss('backdrop');
      }}
      className="softask-sheet m-0 mt-auto max-h-[92%] w-full max-w-none overflow-auto rounded-t-[18px] border border-line bg-surface p-[18px] pb-[max(22px,env(safe-area-inset-bottom))] text-ink backdrop:bg-[#0a142499] lg:m-auto lg:max-w-[440px] lg:rounded-[18px] lg:p-[22px]"
    >
      {phase === 'done' ? (
        <div className="space-y-4">
          <h2
            id={titleId}
            ref={titleRef}
            tabIndex={-1}
            data-softask-title=""
            className="font-heading text-lg font-extrabold"
          >
            {t('doneTitle')}
          </h2>
          <p className="text-sm text-muted">{t('doneBody')}</p>
          <button
            type="button"

            className={primary}
            onClick={() => {
              setOpen(false);
            }}
          >
            {t('done')}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <Preview moment={moment} t={t} />
          <h2
            id={titleId}
            ref={titleRef}
            tabIndex={-1}
            data-softask-title=""
            className="font-heading text-lg font-extrabold"
          >
            {phase === 'ios' ? t('iosTitle') : moment === 'general' ? t('generalTitle') : t('title')}
          </h2>
          {phase === 'ios' ? (
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted marker:font-bold marker:text-ink">
              <li>{t('iosStep1')}</li>
              <li>{t('iosStep2')}</li>
            </ol>
          ) : (
            <>
              <ul className="space-y-2 text-sm text-muted">
                {BENEFITS.map((k) => (
                  <li key={k} className="flex gap-2">
                    <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                    {t(k === 'benefit3' && moment === 'general' ? 'generalBenefit3' : k)}
                  </li>
                ))}
              </ul>
              <p className="text-[13px] text-muted">{t('promise')}</p>
            </>
          )}
          {failed ? (
            <p role="alert" className="text-sm font-bold text-error">
              {t('failed')}
            </p>
          ) : null}
          {phase === 'ios' ? (
            <button
              type="button"

              className={primary}
              onClick={() => {
                dismiss('ios_done');
              }}
            >
              {t('iosDone')}
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className={primary} disabled={busy} onClick={() => void allow()}>
                {busy ? t('working') : t('allow')}
              </button>
              <button
                type="button"

                className={quiet}
                disabled={busy}
                onClick={() => {
                  dismiss('not_now');
                }}
              >
                {t('notNow')}
              </button>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
