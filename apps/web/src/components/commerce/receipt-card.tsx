'use client';

import { Download, Share2, Volume2, VolumeX } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { track } from '@/lib/analytics';
import { formatDate, formatPrice } from '@/lib/format';
import { claimReceipt, releaseReceipt, setSoundOn, soundOn } from '@/lib/receipt/arm';
import type { ReceiptModel } from '@/lib/receipt/model';
import type { ReceiptEngine } from './receipt-engine';
import s from './receipt.module.css';

type State = 'idle' | 'printing' | 'tearing' | 'torn';

const quiet =
  'press inline-flex min-h-11 items-center gap-2 rounded-button border border-line-input bg-surface px-4 text-sm font-bold text-ink hover:border-ink';

/**
 * The order-placed receipt (decision 2026-12-04, receipt A; admin switch `checkout.receipt_print_animation`). After
 * the customer's own Place-order tap it prints in seven steps with a soft printer sound, tears itself off and stays as
 * a card with Save as PDF and Share. Without that tap (reload, a pasted link), with reduced motion or on a slow phone
 * it simply appears, silently. The markup is complete without JS motion; the motion and sound load as their own chunk.
 */
export function ReceiptCard({
  model,
  head = true,
}: {
  model: ReceiptModel;
  /** "Order placed" header with the tick; off where the page already has its own success heading. */
  head?: boolean;
}) {
  const t = useTranslations('receipt');
  const locale = useLocale();
  const headId = useId();
  const [claim] = useState(() => claimReceipt(model.code));
  const [state, setState] = useState<State>(claim.animate ? 'idle' : 'torn');
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const [sound, setSound] = useState<boolean>(() => soundOn());
  const [status, setStatus] = useState('');
  const soundRef = useRef(sound);
  const engine = useRef<ReceiptEngine | null>(null);
  const shown = useRef(false);
  const skipFocused = useRef(false);
  const root = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const lift = useRef<HTMLDivElement>(null);
  const curl = useRef<HTMLDivElement>(null);
  const cshade = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const tick = useRef<SVGPathElement>(null);
  const code = model.code;
  const total = formatPrice(model.totalPaise);
  const payment = t(`pay_${model.payment}`);

  /** Say something in the status line; cleared first so the same words are read again. */
  const announce = useCallback((text: string) => {
    setStatus('');
    window.setTimeout(() => {
      setStatus(text);
    }, 250);
  }, []);

  // Once per order on this page: the event, and either focus on "Order placed" (after the customer's own tap) or a
  // status message (reload, a pasted link, the payment panel), never both, so it is not read twice.
  useEffect(() => {
    if (shown.current) return;
    shown.current = true;
    track('receipt_shown', { code, animated: claim.animate });
    if (claim.animate && head) title.current?.focus({ preventScroll: true });
    else announce(t(head ? 'ready' : 'live', { code }));
  }, [announce, claim.animate, code, head, t]);

  // The print ended: say the receipt is ready, and keep keyboard focus if it was on the Skip button (now gone).
  useEffect(() => {
    if (state !== 'torn' || !claim.animate) return;
    announce(t('ready', { code }));
    if (skipFocused.current) {
      skipFocused.current = false;
      (title.current ?? root.current)?.focus({ preventScroll: true });
    }
  }, [announce, claim.animate, code, state, t]);

  /** Jump to the end; before the motion has loaded, simply show the card. */
  const skip = useCallback(() => {
    if (engine.current) {
      engine.current.skip();
      return;
    }
    setState('torn');
    releaseReceipt(code);
  }, [code]);

  useEffect(() => {
    if (!claim.animate) return;
    let cancelled = false;
    import('./receipt-engine')
      .then(({ playReceipt }) => {
        if (cancelled || stateRef.current === 'torn' || !lift.current || !curl.current || !cshade.current)
          return;
        engine.current = playReceipt(
          { lift: lift.current, curl: curl.current, cshade: cshade.current, tick: tick.current },
          {
            ctx: claim.ctx,
            soundOn: () => soundRef.current,
            onState: setState,
            onDone: () => {
              releaseReceipt(code);
            },
          },
        );
      })
      .catch(() => {
        // The motion chunk failed to load: the receipt is complete without it.
        setState('torn');
        releaseReceipt(code);
      });
    return () => {
      cancelled = true;
      // Left mid-print (back button, another page): never print this order again without a new tap. React's strict
      // mode cleanup runs before the chunk resolves, so it does not release here.
      if (engine.current) releaseReceipt(code);
      engine.current?.stop();
      engine.current = null;
    };
  }, [claim, code]);

  // Escape skips the print (keyboard users cannot tap the paper), unless another layer used it.
  useEffect(() => {
    if (state !== 'printing' && state !== 'idle') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('dialog,[role=dialog],[role=menu],[role=listbox],input,textarea,select')) return;
      skip();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [skip, state]);

  function toggleSound() {
    const next = !sound;
    setSound(next);
    soundRef.current = next;
    setSoundOn(next);
    if (!next) engine.current?.mute();
    track('receipt_sound_toggled', { on: next });
  }

  function savePdf() {
    track('receipt_pdf_clicked', { code });
    const node = paper.current;
    if (!node) return;
    let box = document.getElementById('receipt-print-box');
    if (!box) {
      box = document.createElement('div');
      box.id = 'receipt-print-box';
      document.body.append(box);
    }
    box.replaceChildren(node.cloneNode(true));
    const root = document.documentElement;
    root.classList.add('receipt-printing');
    window.addEventListener(
      'afterprint',
      () => {
        root.classList.remove('receipt-printing');
        document.getElementById('receipt-print-box')?.remove();
      },
      { once: true },
    );
    window.print();
  }

  async function share() {
    const text = t('shareText', { code, total, payment });
    const canShare = 'share' in navigator;
    const method = canShare ? 'share' : 'copy';
    try {
      if (canShare) {
        await navigator.share({ title: t('shareTitle'), text });
        announce(t('shared'));
      } else {
        await navigator.clipboard.writeText(text);
        announce(t('copied'));
      }
      track('receipt_shared', { code, method, outcome: 'done' });
    } catch (err) {
      const cancelled = err instanceof DOMException && err.name === 'AbortError';
      if (!cancelled) announce(t('shareFailed'));
      track('receipt_shared', { code, method, outcome: cancelled ? 'cancelled' : 'failed' });
    }
  }

  const Root = head ? 'section' : 'div';
  return (
    <Root
      ref={(el: HTMLElement | null) => {
        root.current = el;
      }}
      tabIndex={-1}
      className={`${s.rc} ${claim.animate ? '' : s.appear}`}
      data-state={state}
      aria-labelledby={head ? headId : undefined}
    >
      {head ? (
        <div className={s.head}>
          <svg className={s.check} viewBox="0 0 40 40" aria-hidden="true">
            <circle cx="20" cy="20" r="20" />
            <path ref={tick} d="M12 20.5l5.5 5.5L28.5 15" />
          </svg>
          <div>
            <h2 ref={title} id={headId} tabIndex={-1} className="font-heading text-lg font-extrabold">
              {t('title')}
            </h2>
            <p className="text-sm text-ink">{t('next')}</p>
          </div>
        </div>
      ) : null}
      <div className={s.printer} aria-hidden="true">
        <div className={s.slot} />
        <div className={s.stub} />
      </div>
      {/* A tap on the paper while it prints skips to the end (Skip button and Escape for keyboards). */}
      <div
        className={s.clip}
        onPointerDown={() => {
          if (stateRef.current === 'printing') skip();
        }}
      >
        <div ref={lift} className={s.lift}>
          <div className={s.shade} aria-hidden="true" />
          <div ref={curl} className={s.curl}>
            <div
              ref={paper}
              className={`${s.paper} text-sm`}
              role="group"
              aria-label={t('paperLabel', { code, total })}
            >
              <p className={`${s.row} ${s.muted} text-xs`}>
                <span translate="no">MechDost</span>
                <span>{formatDate(model.placedAt, locale)}</span>
              </p>
              <div className="py-1">
                <p className={`${s.muted} text-xs`}>{t('code')}</p>
                <p className={s.code} translate="no">
                  {code}
                </p>
              </div>
              <ul>
                {model.items.map((it, i) => (
                  <li key={`${it.label}-${String(i)}`} className={`${s.row} ${s.item}`}>
                    <span className="min-w-0 break-words">
                      {it.label}{' '}
                      <span className={s.muted}>
                        <span aria-hidden="true">× {it.qty}</span>
                        <span className="sr-only">{t('qty', { qty: it.qty })}</span>
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums">{formatPrice(it.amountPaise)}</span>
                  </li>
                ))}
              </ul>
              <dl>
                {model.deliveryPaise !== null ? (
                  <div className={s.row}>
                    <dt>{t('delivery')}</dt>
                    <dd className="tabular-nums">
                      {model.deliveryPaise === 0 ? t('free') : formatPrice(model.deliveryPaise)}
                    </dd>
                  </div>
                ) : null}
                {model.offer ? (
                  <div className={s.row}>
                    <dt className="min-w-0 break-words">{model.offer.title}</dt>
                    <dd className="tabular-nums">−{formatPrice(model.offer.discountPaise)}</dd>
                  </div>
                ) : null}
                {model.coins ? (
                  <div className={s.row}>
                    <dt>{t('coins', { coins: model.coins.coins })}</dt>
                    <dd className="tabular-nums">−{formatPrice(model.coins.discountPaise)}</dd>
                  </div>
                ) : null}
                <div className={`${s.row} ${s.total}`}>
                  <dt>{t('total')}</dt>
                  <dd className="font-heading text-2xl font-extrabold tabular-nums">{total}</dd>
                </div>
              </dl>
              <p className={`${s.muted} text-xs`}>{payment}</p>
              {model.business ? (
                <p className={`${s.muted} mt-1 text-xs`}>
                  {t.rich('gstFor', {
                    business: model.business.businessName,
                    gstin: model.business.gstin,
                    name: (chunks) => <span data-user-content>{chunks}</span>,
                  })}
                </p>
              ) : null}
              <p className={`${s.muted} pt-2 text-center text-xs`}>{t('keep')}</p>
            </div>
            <div ref={cshade} className={s.curlshade} aria-hidden="true" />
          </div>
        </div>
      </div>
      <div className="mt-1 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={savePdf} className={`${quiet} ${s.after}`}>
          <Download aria-hidden="true" className="size-4 shrink-0" />
          {t('pdf')}
        </button>
        <button
          type="button"
          onClick={() => {
            void share();
          }}
          className={`${quiet} ${s.after}`}
        >
          <Share2 aria-hidden="true" className="size-4 shrink-0" />
          {t('share')}
        </button>
        <button type="button" aria-pressed={sound} onClick={toggleSound} className={quiet}>
          {sound ? (
            <Volume2 aria-hidden="true" className="size-4 shrink-0" />
          ) : (
            <VolumeX aria-hidden="true" className="size-4 shrink-0" />
          )}
          {t('sound')}
        </button>
      </div>
      <div className="mt-2 flex min-h-11 flex-wrap items-center justify-center gap-x-2 text-center text-sm text-muted">
        {state === 'printing' || state === 'idle' ? (
          <>
            <span aria-hidden="true">{t('printing')}</span>
            <button
              type="button"
              onFocus={() => {
                skipFocused.current = true;
              }}
              onBlur={() => {
                skipFocused.current = false;
              }}
              onClick={skip}
              className="inline-flex min-h-11 items-center px-2 font-bold text-accent-soft-text underline-offset-4 hover:underline"
            >
              {t('skip')}
            </button>
          </>
        ) : null}
        <p role="status" className={state === 'printing' || state === 'idle' ? 'sr-only' : undefined}>
          {status}
        </p>
      </div>
    </Root>
  );
}
