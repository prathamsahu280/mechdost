'use client';

import { BadgeCheck, Send } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { useAutoGrow } from '@/lib/use-auto-grow';
import type { QuoteDetail, QuoteOffer, QuotePay } from '@mechdost/shared/quote-api';
import { QUOTE_DECLINE_REASONS, type QuoteDeclineReason, type QuoteStatus } from '@mechdost/shared/state';
import { track } from '@/lib/analytics';
import { formatDate, formatPrice } from '@/lib/format';
import { payNoteShown, type PayNote } from '@/lib/pay-note';
import { loginHref } from '@/lib/record-links';
import { useSignedOut } from '@/lib/use-signed-out';
import {
  acceptBlocked,
  newQuoteKey,
  quoteErrorKey,
  quoteIsOpen,
  quotePhotoProblem,
  quoteStatusKey,
  type QuoteMessageKey,
} from '@/lib/quote-views';
import { PhotoPicker, QuoteAttachments, SeenMark } from './quote-attachments';

type Load = { kind: 'loading' } | { kind: 'error'; code: string } | { kind: 'ok'; quote: QuoteDetail };
const POLL_MS = 20_000;
const card = 'rounded-card border border-line-card bg-surface p-6 shadow-card';
const primary =
  'press inline-flex min-h-11 items-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover';

const STATUS_STYLE: Record<QuoteStatus, string> = {
  open: 'bg-warning-bg text-warning',
  negotiating: 'bg-warning-bg text-warning',
  offered: 'bg-accent-soft text-accent-soft-text',
  accepted: 'bg-success-bg text-success',
  declined: 'bg-pill text-muted',
  expired: 'bg-pill text-muted',
  withdrawn: 'bg-pill text-muted',
};

/**
 * Bulk quote thread on the API (real data mode; spec 19): `GET /v1/quotes/{code}` for the signed-in customer — the
 * active offer pinned on top with "Accept offer" as the single primary action (cash on delivery), the chat with
 * MechDost below, and "Close quote" with a reason. Accepting sends the offer version the customer saw (a replaced
 * offer is refused) and an Idempotency-Key (a double tap is one order). Refreshes every 20 s while visible.
 */
export function QuoteThreadApi({ code }: { code: string }) {
  const t = useTranslations('quote');
  const locale = useLocale();
  const isNew = useSearchParams().get('new') === '1';
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const prefix = locale === 'hi' ? '/hi' : '';
  const here = usePathname();
  const signedOut = useSignedOut(!code, locale);

  const refresh = useCallback(async () => {
    const { fetchMyQuote } = await import('@/lib/quote-api');
    const res = await fetchMyQuote(locale, code);
    setLoad(res.ok ? { kind: 'ok', quote: res.data } : { kind: 'error', code: res.code });
  }, [code, locale]);

  // Online payment of the accepted quote's order (spec 19): the checkout runs here so the result survives the offer
  // card leaving the screen once the quote is accepted.
  const [payNote, setPayNote] = useState<PayNote | null>(null);
  const [paying, setPaying] = useState(false);
  const startPayment = useCallback(
    async (handle: NonNullable<QuotePay['razorpay']> | null, orderCode: string, prefill: Prefill) => {
      if (!handle) {
        // Paid meanwhile, or the payment window closed: the refreshed thread tells which.
        setPayNote('expired');
        await refresh();
        return;
      }
      setPaying(true);
      setPayNote(null);
      const { checkoutQuote } = await import('@/lib/payments/pay-quote');
      const result = await checkoutQuote({ locale, orderCode, handle, prefill });
      setPaying(false);
      setPayNote(result.ok ? 'paid' : result.reason);
      track('click', {
        id: result.ok ? 'quote_paid_online' : `quote_pay_${result.reason}`,
        path: window.location.pathname,
      });
      await refresh();
    },
    [locale, refresh],
  );

  const serverPaid = load.kind === 'ok' && load.quote.orderPayment?.status === 'paid';
  // The payment went through at the bank but our confirmation has not arrived: look again every few seconds until the
  // order says paid (QA pass 4, bug 4), instead of waiting for the slow poll.
  const awaitingConfirmation = payNote === 'not_confirmed' && !serverPaid;
  useEffect(() => {
    if (!awaitingConfirmation) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 4_000);
    return () => {
      window.clearInterval(id);
    };
  }, [awaitingConfirmation, refresh]);

  useEffect(() => {
    if (!code) return;
    void refresh();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, POLL_MS);
    return () => {
      window.clearInterval(id);
    };
  }, [code, refresh]);

  const needsSignIn = signedOut || (load.kind === 'error' && quoteErrorKey(load.code) === 'api_err_auth');
  if (!needsSignIn && (!code || (load.kind === 'error' && quoteErrorKey(load.code) === 'api_err_notFound')))
    return (
      <div className={card}>
        <p className="text-muted">{t('api_notFound')}</p>
        <Link href={`${prefix}/account/quotes`} className={`${primary} mt-5`}>
          {t('api_allQuotes')}
        </Link>
      </div>
    );
  if (needsSignIn)
    return (
      <div className={card}>
        <p className="text-ink">{t('api_signIn')}</p>
        <Link href={loginHref(prefix, here)} className={`${primary} mt-4`}>
          {t('api_signInLink')}
        </Link>
      </div>
    );
  if (load.kind === 'error')
    return (
      <div className={`${card} flex flex-wrap items-center gap-3`}>
        <p role="alert" className="font-bold text-ink">
          {t(quoteErrorKey(load.code))}
        </p>
        <button
          type="button"
          onClick={() => void refresh()}
          className="press inline-flex min-h-11 items-center rounded-button border border-input-border px-4 text-sm font-bold text-ink hover:bg-pill"
        >
          {t('api_retry')}
        </button>
      </div>
    );
  if (load.kind === 'loading')
    return (
      <p role="status" className={`${card} text-muted`}>
        {t('api_loading')}
      </p>
    );

  const quote = load.quote;
  const open = quoteIsOpen(quote.status);
  const offer = quote.currentOffer;

  return (
    <div className="space-y-6">
      <p className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <span className={`rounded-pill px-3 py-1 text-xs font-extrabold ${STATUS_STYLE[quote.status]}`}>
          {t(quoteStatusKey(quote.status))}
        </span>
        <span>{formatDate(quote.createdAt, locale)}</span>
      </p>

      {isNew && quote.status === 'open' ? (
        <div role="status" className="animate-page-in flex gap-3 rounded-tile bg-success-bg p-5 text-success">
          <BadgeCheck aria-hidden="true" className="size-6 shrink-0" />
          <div>
            <p className="font-heading font-bold">{t('sent')}</p>
            <p className="mt-1 text-sm">{t('sentBody')}</p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 nav:grid-cols-[minmax(0,1fr)_400px] nav:items-start">
        <div className="space-y-6 nav:order-2 nav:sticky nav:top-28">
          {quote.status === 'accepted' && quote.orderCode ? (
            <AcceptedCard
              quote={quote}
              orderCode={quote.orderCode}
              note={payNoteShown(payNote, serverPaid)}
              paying={paying}
              onPay={startPayment}
            />
          ) : null}
          <ClosedNote quote={quote} />
          {offer && (quote.status === 'offered' || quote.status === 'accepted') ? (
            <OfferCard quote={quote} offer={offer} onChanged={refresh} onPay={startPayment} />
          ) : (
            <RequestedLines quote={quote} waiting={open} />
          )}
          {open && quote.status !== 'offered' ? <CloseQuote code={quote.code} onChanged={refresh} /> : null}
        </div>
        <Chat quote={quote} open={open} onChanged={refresh} />
      </div>
    </div>
  );
}

interface Prefill {
  name: string;
  phone: string;
}
type OnPay = (
  handle: NonNullable<QuotePay['razorpay']> | null,
  orderCode: string,
  prefill: Prefill,
) => Promise<void>;
const PAY_NOTE_KEY = {
  paid: 'api_payPaid',
  cancelled: 'api_payCancelled',
  failed: 'api_payFailed',
  unavailable: 'api_err_payUnavailable',
  not_confirmed: 'api_payNotConfirmed',
  expired: 'api_payExpired',
} as const satisfies Record<PayNote, string>;
/** Payment states of an online order that still waits for money. */
const UNPAID: readonly string[] = ['created', 'attempted', 'failed'];

/** The accepted quote: the order, and for an unpaid online order "Pay now" (the one primary action then). */
function AcceptedCard({
  quote,
  orderCode,
  note,
  paying,
  onPay,
}: {
  quote: QuoteDetail;
  orderCode: string;
  note: PayNote | null;
  paying: boolean;
  onPay: OnPay;
}) {
  const t = useTranslations('quote');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const [problem, setProblem] = useState<QuoteMessageKey | null>(null);
  const [starting, setStarting] = useState(false);
  const waiting = quote.orderPayment?.method === 'online' && UNPAID.includes(quote.orderPayment.status);
  const paid = quote.orderPayment?.method === 'online' && quote.orderPayment.status === 'paid';

  async function payNow() {
    setStarting(true);
    setProblem(null);
    const { fetchQuotePay } = await import('@/lib/quote-api');
    const res = await fetchQuotePay(locale, quote.code);
    setStarting(false);
    if (!res.ok) {
      setProblem(quoteErrorKey(res.code));
      return;
    }
    await onPay(res.data.razorpay, orderCode, {
      name: quote.address.contactName,
      phone: quote.address.contactPhone,
    });
  }

  return (
    <section className={card} aria-labelledby="accepted-title">
      <h2 id="accepted-title" className="font-heading text-lg font-extrabold text-success">
        {t('acceptedTitle')}
      </h2>
      <p className="mt-2 text-sm text-ink">{t('acceptedBody', { code: orderCode })}</p>
      {waiting ? <p className="mt-3 text-sm text-ink">{t('api_payWaiting', { code: orderCode })}</p> : null}
      {paid && note !== 'paid' ? (
        <p role="status" className="mt-3 text-sm font-bold text-success">
          {t('api_payPaid', { code: orderCode })}
        </p>
      ) : null}
      {note ? (
        <p
          role={note === 'paid' ? 'status' : 'alert'}
          className={`mt-3 rounded-lg p-3 text-sm font-bold ${note === 'paid' ? 'bg-success-bg text-success' : 'bg-warning-bg text-warning'}`}
        >
          {t(PAY_NOTE_KEY[note], { code: orderCode })}
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="mt-3 rounded-lg bg-warning-bg p-3 text-sm font-bold text-warning">
          {t(problem)}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {waiting ? (
          <button
            type="button"
            onClick={() => void payNow()}
            disabled={paying || starting}
            className={`${primary} disabled:opacity-70`}
          >
            {paying || starting ? t('api_paying') : t('api_payNow')}
          </button>
        ) : null}
        <Link
          href={`${prefix}/orders/${orderCode}`}
          className={
            waiting
              ? 'inline-flex min-h-11 items-center px-2 text-sm font-bold text-muted underline-offset-4 hover:underline'
              : primary
          }
        >
          {t('viewOrder')}
        </Link>
      </div>
    </section>
  );
}

function ClosedNote({ quote }: { quote: QuoteDetail }) {
  const t = useTranslations('quote');
  // Exhaustive (no `default`): a new quote state must say here what the customer reads.
  switch (quote.status) {
    case 'declined':
      return <p className={`${card} text-sm text-muted`}>{t('declinedBody')}</p>;
    case 'expired':
      return <p className={`${card} text-sm text-muted`}>{t('api_expiredBody')}</p>;
    case 'withdrawn':
      return (
        <div className={`${card} text-sm`}>
          <p className="font-bold text-ink">{t('api_withdrawnBody')}</p>
          {quote.closingMessage ? (
            <p data-user-content className="mt-2 rounded-lg bg-surface-alt p-3 text-ink">
              {quote.closingMessage}
            </p>
          ) : null}
        </div>
      );
    case 'open':
    case 'negotiating':
    case 'offered':
    case 'accepted':
      return null;
  }
}

function RequestedLines({ quote, waiting }: { quote: QuoteDetail; waiting: boolean }) {
  const t = useTranslations('quote');
  return (
    <section className={card}>
      <h2 className="font-heading text-lg font-extrabold text-ink">{t('requested')}</h2>
      <ul className="mt-4 divide-y divide-line text-sm">
        {quote.lineItems.map((l) => (
          <li key={l.lineNo} className="flex justify-between gap-3 py-2.5">
            <span className="min-w-0 font-bold text-ink">{l.title}</span>
            <span className="shrink-0 font-bold text-ink tabular-nums">× {l.qty}</span>
          </li>
        ))}
      </ul>
      {waiting ? (
        <p className="mt-4 rounded-lg bg-surface-alt p-3 text-sm text-muted">{t('waiting')}</p>
      ) : null}
    </section>
  );
}

function OfferCard({
  quote,
  offer,
  onChanged,
  onPay,
}: {
  quote: QuoteDetail;
  offer: QuoteOffer;
  onChanged: () => Promise<void>;
  onPay: OnPay;
}) {
  const t = useTranslations('quote');
  const locale = useLocale();
  const [problem, setProblem] = useState<QuoteMessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [stockBlockedAt, setStockBlockedAt] = useState<number | null>(null);
  const [closing, setClosing] = useState(false);
  const [method, setMethod] = useState<'cod' | 'online'>('cod');
  const declineButton = useRef<HTMLButtonElement>(null);
  // One key per offer version and method: a retry after a network error never places a second order.
  const keys = useRef(new Map<string, string>());
  const unitOf = (lineNo: number) => offer.lines.find((x) => x.lineNo === lineNo)?.unitPaise ?? 0;
  const listTotal = quote.listTotalPaise;
  const saving = listTotal === null ? 0 : listTotal + offer.deliveryPaise - offer.totalPaise;
  const canAccept = quote.status === 'offered' && !offer.expired;
  // The server refused for stock: no use pressing again for this offer version (a new offer version re-enables it).
  const blocked = acceptBlocked(problem) && stockBlockedAt === offer.version;

  async function accept() {
    const slot = `${String(offer.version)}:${method}`;
    const key = keys.current.get(slot) ?? newQuoteKey();
    keys.current.set(slot, key);
    setBusy(true);
    setProblem(null);
    const { acceptQuote } = await import('@/lib/quote-api');
    const res = await acceptQuote(locale, quote.code, offer.version, key, method);
    if (res.ok) {
      track('click', { id: `quote_accepted_${method}`, path: window.location.pathname });
      await onChanged();
      // Online: the order exists and is held; Razorpay opens now (and "Pay now" stays on the accepted card).
      if (res.data.paymentMethod === 'online')
        await onPay(res.data.razorpay ?? null, res.data.orderCode, {
          name: quote.address.contactName,
          phone: quote.address.contactPhone,
        });
      setBusy(false);
      return;
    }
    setBusy(false);
    const k = quoteErrorKey(res.code);
    // Too large for cash: the way forward is already on the screen, so select it.
    if (k === 'api_err_codCap') setMethod('online');
    setProblem(k);
    if (acceptBlocked(k)) setStockBlockedAt(offer.version);
    track('click', { id: `quote_accept_failed_${k}`, path: window.location.pathname });
    // A replaced, expired or closed offer: show the latest state.
    if (k === 'stale' || k === 'expired' || k === 'api_err_closed') await onChanged();
  }

  return (
    <section
      aria-labelledby="offer-title"
      className="overflow-hidden rounded-card border border-accent-button/40 bg-surface shadow-card-hover"
    >
      <div className="blueprint px-6 py-4 text-white">
        <h2 id="offer-title" className="font-heading text-lg font-extrabold">
          {t('offerTitle', { version: offer.version })}
        </h2>
        <p className="mt-0.5 text-xs text-white/80">
          {t('validUntil', { date: formatDate(offer.validUntil, locale) })}
        </p>
      </div>
      <div className="p-6">
        <ul className="divide-y divide-line text-sm">
          {quote.lineItems.map((l) => {
            const unit = unitOf(l.lineNo);
            return (
              <li key={l.lineNo} className="grid grid-cols-[1fr_auto] gap-x-3 py-2.5">
                <span className="min-w-0 font-bold text-ink">
                  {l.title} <span className="font-normal text-muted">× {l.qty}</span>
                </span>
                <span className="font-bold text-ink tabular-nums">{formatPrice(unit * l.qty)}</span>
                <span className="text-xs text-muted">
                  {t('each', { price: formatPrice(unit) })}
                  {l.listUnitPaise !== null && unit < l.listUnitPaise ? (
                    <span className="ml-2 line-through">
                      {t('list', { price: formatPrice(l.listUnitPaise) })}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
        <dl className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">{t('delivery')}</dt>
            <dd className="font-bold text-ink">
              {offer.deliveryPaise === 0 ? t('free') : formatPrice(offer.deliveryPaise)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between">
            <dt className="font-bold text-ink">{t('total')}</dt>
            <dd className="font-heading text-2xl font-extrabold text-ink">{formatPrice(offer.totalPaise)}</dd>
          </div>
        </dl>
        {saving > 0 ? (
          <p className="mt-2 text-right text-xs font-bold text-success">
            {t('saving', { price: formatPrice(saving) })}
          </p>
        ) : null}
        {offer.terms ? (
          <p data-user-content className="mt-3 rounded-lg bg-surface-alt p-3 text-sm text-ink">
            {offer.terms}
          </p>
        ) : null}
        {canAccept ? (
          <fieldset className="mt-4">
            <legend className="text-sm font-bold text-ink">{t('api_payMethod')}</legend>
            <div className="mt-1 flex flex-col gap-1">
              <label className="flex min-h-11 items-start gap-3 py-1.5 text-sm text-ink">
                <input
                  type="radio"
                  name="quote-pay-method"
                  value="cod"
                  checked={method === 'cod'}
                  onChange={() => {
                    setMethod('cod');
                  }}
                  className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent-button)]"
                />
                <span>
                  <span className="font-bold">{t('api_payCod')}</span>
                  <span className="block text-xs text-muted">{t('api_cod')}</span>
                </span>
              </label>
              <label className="flex min-h-11 items-start gap-3 py-1.5 text-sm text-ink">
                <input
                  type="radio"
                  name="quote-pay-method"
                  value="online"
                  checked={method === 'online'}
                  onChange={() => {
                    setMethod('online');
                  }}
                  className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent-button)]"
                />
                <span>
                  <span className="font-bold">{t('api_payOnline')}</span>
                  <span className="block text-xs text-muted">{t('api_payOnlineNote')}</span>
                </span>
              </label>
            </div>
          </fieldset>
        ) : null}
        {problem ? (
          <p
            id="quote-accept-problem"
            role="alert"
            className="mt-4 rounded-lg bg-warning-bg p-3 text-sm font-bold text-warning"
          >
            {t(problem)}
          </p>
        ) : null}
        {offer.expired && quote.status === 'offered' && problem !== 'expired' ? (
          <p className="mt-4 rounded-lg bg-warning-bg p-3 text-sm font-bold text-warning">{t('expired')}</p>
        ) : null}

        {quote.status === 'offered' && !closing ? (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {canAccept ? (
              <button
                type="button"
                onClick={() => {
                  if (blocked) {
                    document.getElementById('quote-message')?.focus();
                    return;
                  }
                  void accept();
                }}
                disabled={busy}
                aria-busy={busy}
                aria-describedby={blocked ? 'quote-accept-problem' : undefined}
                className="press inline-flex min-h-12 flex-1 items-center justify-center rounded-button bg-accent-button px-6 text-sm font-bold text-white hover:bg-accent-button-hover disabled:opacity-70"
              >
                {blocked
                  ? t('api_askSource')
                  : busy
                    ? method === 'online'
                      ? t('api_paying')
                      : t('api_accepting')
                    : method === 'online'
                      ? t('api_acceptPay')
                      : t('accept')}
              </button>
            ) : null}
            <button
              ref={declineButton}
              data-disclosure-trigger="quote-decline"
              type="button"
              onClick={() => {
                setClosing(true);
              }}
              className="inline-flex min-h-12 items-center px-2 text-sm font-bold text-muted underline-offset-4 hover:underline"
            >
              {t('decline')}
            </button>
          </div>
        ) : null}
        {closing ? (
          <CloseQuote
            code={quote.code}
            onChanged={onChanged}
            onCancel={() => {
              setClosing(false);
              // Focus returns to the button that opened the panel once it is back on screen.
              window.setTimeout(() => declineButton.current?.focus(), 0);
            }}
            inline
          />
        ) : null}
      </div>
    </section>
  );
}

/** "Close quote" with a reason code (one quiet action; the reasons open only when asked). */
function CloseQuote({
  code,
  onChanged,
  onCancel,
  inline = false,
}: {
  code: string;
  onChanged: () => Promise<void>;
  onCancel?: () => void;
  inline?: boolean;
}) {
  const t = useTranslations('quote');
  const locale = useLocale();
  const [open, setOpen] = useState(inline);
  const [reason, setReason] = useState<QuoteDeclineReason | null>(null);
  const [problem, setProblem] = useState<QuoteMessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  // Cancel and Escape close the panel; focus goes back to the button that opened it.
  function close() {
    setOpen(false);
    onCancel?.();
    window.setTimeout(() => trigger.current?.focus(), 0);
  }

  if (!open)
    return (
      <button
        ref={trigger}
        type="button"
        onClick={() => {
          setOpen(true);
        }}
        className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-muted underline-offset-4 hover:underline"
      >
        {t('decline')}
      </button>
    );

  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    // The reason is optional (dark-pattern audit 2026-11-15, "forced action"): none given is recorded as "other".
    const chosen: QuoteDeclineReason = reason ?? 'other';
    setBusy(true);
    const { declineQuote } = await import('@/lib/quote-api');
    const res = await declineQuote(locale, code, chosen);
    setBusy(false);
    if (res.ok) {
      track('click', { id: `quote_declined_${chosen}`, path: window.location.pathname });
      await onChanged();
    } else setProblem(quoteErrorKey(res.code));
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      }}
      className={inline ? 'mt-5 space-y-3' : `${card} space-y-3`}
    >
      <fieldset>
        <legend className="text-sm font-bold text-ink">{t('api_declineTitle')}</legend>
        <div className="mt-2 space-y-1">
          {QUOTE_DECLINE_REASONS.map((r) => (
            <label key={r} className="flex min-h-11 items-center gap-3 text-sm text-ink">
              <input
                type="radio"
                name="quote-close-reason"
                value={r}
                checked={reason === r}
                onChange={() => {
                  setReason(r);
                }}
                className="size-5 accent-[var(--color-accent-button)]"
              />
              {t(`api_reason_${r}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {problem ? (
        <p role="alert" className="text-sm font-bold text-warning">
          {t(problem)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="press inline-flex min-h-11 items-center rounded-button border border-input-border px-4 text-sm font-bold text-ink hover:bg-pill disabled:opacity-50"
        >
          {t('decline')}
        </button>
        <button
          data-panel-cancel="quote-decline"
          type="button"
          onClick={close}
          className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-muted underline-offset-4 hover:underline"
        >
          {t('api_keepOpen')}
        </button>
      </div>
    </form>
  );
}

function Chat({
  quote,
  open,
  onChanged,
}: {
  quote: QuoteDetail;
  open: boolean;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('quote');
  const locale = useLocale();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const draftField = useRef<HTMLTextAreaElement>(null);
  // One line that grows to about five, then scrolls (sweep 2026-12-01: a fixed one-row box clipped long text).
  useAutoGrow(draftField, draft);
  const [problem, setProblem] = useState<QuoteMessageKey | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const end = useRef<HTMLLIElement>(null);
  const count = quote.messages.length;
  const newest = quote.messages.at(-1);

  useEffect(() => {
    if (count > 0) end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [count]);

  // The customer has now seen the thread: tell MechDost (once per newest message; a failure changes nothing).
  const markedFor = useRef<string | null>(null);
  const code = quote.code;
  const newestId = newest?.id ?? null;
  useEffect(() => {
    if (!newestId || markedFor.current === newestId || document.visibilityState !== 'visible') return;
    markedFor.current = newestId;
    void import('@/lib/quote-api').then(({ markQuoteRead }) => markQuoteRead(locale, code));
  }, [newestId, code, locale]);

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = draft.trim();
    if (busy || (!body && files.length === 0)) return;
    setProblem(null);
    if (files.length > 0) {
      const bad = quotePhotoProblem(files);
      if (bad) {
        setProblem(quoteErrorKey(bad));
        return;
      }
      if (!body) {
        setProblem('api_err_photoNote');
        return;
      }
    }
    setBusy(true);
    const { postQuoteMessage, sendQuotePhotoMessage } = await import('@/lib/quote-api');
    const res =
      files.length > 0
        ? await sendQuotePhotoMessage(locale, quote.code, body, files)
        : await postQuoteMessage(locale, quote.code, body);
    setBusy(false);
    if (res.ok) {
      track('click', {
        id: files.length > 0 ? 'quote_photo_message_sent' : 'quote_message_sent',
        path: window.location.pathname,
      });
      setDraft('');
      setFiles([]);
      await onChanged();
    } else setProblem(quoteErrorKey(res.code));
  }

  return (
    <section
      aria-labelledby="chat-title"
      className="flex flex-col rounded-card border border-line-card bg-surface shadow-card nav:order-1"
    >
      <h2
        id="chat-title"
        className="border-b border-line px-6 py-4 font-heading text-lg font-extrabold text-ink"
      >
        {t('chat')}
      </h2>
      <ol aria-live="polite" className="max-h-[480px] min-h-48 space-y-3 overflow-y-auto px-4 py-5 tab:px-6">
        {count === 0 ? <li className="text-sm text-muted">{t('noMessages')}</li> : null}
        {quote.messages.map((m) => {
          const mine = m.from === 'customer';
          return (
            <li key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                  mine ? 'rounded-br-lg bg-accent-soft text-ink' : 'rounded-bl-lg bg-surface-alt text-ink'
                }`}
              >
                <p className="text-[11px] font-extrabold text-muted">
                  {mine ? t('you') : t('team')} · {formatDate(m.at, locale)}
                </p>
                <p data-user-content className="mt-0.5 whitespace-pre-wrap">
                  {m.body}
                </p>
                <QuoteAttachments attachments={m.attachments} />
                {m.seen ? (
                  <p className="text-right">
                    <SeenMark />
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
        <li ref={end} aria-hidden="true" />
      </ol>
      {open ? (
        <form onSubmit={(e) => void onSubmit(e)} className="border-t border-line p-3 tab:p-4">
          {quote.status === 'offered' ? (
            <p id="quote-message-hint" className="mb-2 text-xs text-muted">
              {t('api_reopenHint')}
            </p>
          ) : null}
          {problem ? (
            <p role="alert" className="mb-2 text-sm font-bold text-warning">
              {t(problem)}
            </p>
          ) : null}
          <div className="mb-2">
            <PhotoPicker files={files} onChange={setFiles} disabled={busy} describedBy="quote-attach-hint" />
            <p id="quote-attach-hint" className="mt-1 text-xs text-muted">
              {t('api_attachHint')}
            </p>
          </div>
          <div className="flex items-end gap-2">
            <label htmlFor="quote-message" className="sr-only">
              {t('messageLabel')}
            </label>
            <textarea
              id="quote-message"
              ref={draftField}
              rows={1}
              maxLength={1000}
              value={draft}
              placeholder={t('messagePlaceholder')}
              aria-describedby={quote.status === 'offered' ? 'quote-message-hint' : undefined}
              onChange={(e) => {
                setDraft(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              className="min-h-11 flex-1 resize-none overflow-y-auto rounded-input border border-input-border bg-surface px-3 py-[9px] text-[15px] leading-6 text-ink placeholder:text-muted"
            />
            <button
              type="submit"
              aria-label={t('send')}
              disabled={(!draft.trim() && files.length === 0) || busy}
              className="press inline-flex size-11 shrink-0 items-center justify-center rounded-button bg-accent-button text-white hover:bg-accent-button-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send aria-hidden="true" className="size-4 shrink-0" />
            </button>
          </div>
        </form>
      ) : (
        <p className="border-t border-line px-6 py-4 text-sm text-muted">{t('closedChat')}</p>
      )}
    </section>
  );
}
