'use client';

import { CreditCard, MessageCircle, Truck, Wallet } from 'lucide-react';
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { deliveryFee, deliveryPromise, istDayOf } from '@mechdost/shared/delivery-estimate';
import type { CheckoutQuote } from '@mechdost/shared/checkout-api';
import { useWhatsappLink } from '@/components/site/contact-provider';
import { track } from '@/lib/analytics';
import type { DeliveryLabels } from '@/lib/delivery/labels';
import { savePin } from '@/lib/delivery/pin-save';
import { usePin } from '@/lib/delivery/pin-store';
import { fill, promiseText, QUOTE_MEMO_MS, showsAnswer } from '@/lib/delivery/text';
import { formatPrice } from '@/lib/format';

export interface DeliveryPanelProps {
  surface: 'product' | 'cart';
  labels: DeliveryLabels;
  locale: string;
  /** What to price: the one pack (product page, qty 1) or the whole cart. */
  lines: readonly { sku: string; qty: number }[] | undefined;
  /** Product page: the name for the WhatsApp message. */
  productName?: string;
}

type Answer = { key: string; quote: CheckoutQuote | null; error: string | null } | null;

const PIN = /^[1-9]\d{5}$/;

const MEMO_PREFIX = 'mechdost-quote:';

/** A quote asked for the same PIN and lines in the last minute, from this tab's session storage. */
function memoRead(key: string): Answer {
  try {
    const raw = window.sessionStorage.getItem(MEMO_PREFIX + key);
    if (!raw) return null;
    const hit = JSON.parse(raw) as { at: number; quote: CheckoutQuote };
    return Date.now() - hit.at < QUOTE_MEMO_MS ? { key, quote: hit.quote, error: null } : null;
  } catch {
    return null;
  }
}

function memoWrite(key: string, quote: CheckoutQuote): void {
  try {
    window.sessionStorage.setItem(MEMO_PREFIX + key, JSON.stringify({ at: Date.now(), quote }));
  } catch {
    // Storage blocked or full: the next view simply asks again.
  }
}

/** The checkout quote for `lines` at `pin` (the same prices and PIN rules an order uses); null while it is on its way. */
function useQuote(pin: string | null, lines: DeliveryPanelProps['lines'], locale: string): Answer {
  const [answer, setAnswer] = useState<Answer>(null);
  const body = (lines ?? []).map((l) => `${l.sku}:${String(l.qty)}`).join(',');
  const key = `${pin ?? ''}|${body}|${locale}`;
  useEffect(() => {
    if (!pin || body === '') return;
    const memo = memoRead(key);
    if (memo) {
      setAnswer(memo);
      return;
    }
    let live = true;
    // A cart changing quantities asks again after a short pause, like the cart's own pricing.
    const timer = window.setTimeout(() => {
      void import('@/lib/orders-api').then(async ({ quoteCart }) => {
        const asked = body.split(',').map((x) => {
          const [sku = '', qty = '1'] = x.split(':');
          return { sku, qty: Number(qty) };
        });
        const res = await quoteCart(locale, pin, asked);
        if (res.ok) memoWrite(key, res.data);
        if (live)
          setAnswer(res.ok ? { key, quote: res.data, error: null } : { key, quote: null, error: res.code });
      });
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [pin, body, locale, key]);
  return answer?.key === key ? answer : null;
}

/**
 * "Deliver to [PIN] · Check" (founder 2026-12-21): the delivery day, what delivery costs and how to pay for this PIN,
 * before checkout. Everything comes from the checkout quote (the same prices and PIN rules the order uses), so nothing
 * here is promised that checkout would not honour. Loaded on first use (its own chunk, spec 16 budget).
 */
export default function DeliveryPanel({ surface, labels, locale, lines, productName }: DeliveryPanelProps) {
  const remembered = usePin();
  // The PIN being checked: the remembered one at first, then whatever the customer types. Only a PIN we deliver to is
  // remembered (the cart is priced at it), so a mistyped one never breaks the cart.
  const [pin, setPin] = useState<string | null>(remembered);
  const [editing, setEditing] = useState(remembered === null);
  const [draft, setDraft] = useState(remembered ?? '');
  const [invalid, setInvalid] = useState(false);
  const field = useId();
  const answer = useQuote(pin, lines, locale);
  const input = useRef<HTMLInputElement>(null);
  const asked = useRef(false);
  const [submits, setSubmits] = useState(0);
  const whatsapp = useWhatsappLink();

  const checking = pin !== null && (lines?.length ?? 0) > 0 && answer === null;
  const quote = answer?.quote ?? null;
  const code = answer?.error ?? null;
  const issue = quote?.lines.some((l) => l.issue !== null) === true;
  const outcome: 'ok' | 'not_serviceable' | 'unavailable' | 'error' | null =
    pin === null || checking
      ? null
      : code === 'PINCODE_NOT_SERVICEABLE'
        ? 'not_serviceable'
        : code !== null
          ? 'error'
          : quote
            ? issue
              ? 'unavailable'
              : 'ok'
            : null;
  const served = outcome === 'ok' || outcome === 'unavailable';
  useEffect(() => {
    if (served && pin !== null && pin !== remembered) savePin(pin);
  }, [served, pin, remembered]);

  const promise = quote ? deliveryPromise(quote, quote.istDay ?? istDayOf(new Date())) : null;
  const when = promise ? promiseText(promise, labels, locale) : null;
  const fee = quote ? deliveryFee(quote) : null;
  const cod = quote?.cod.allowed === true;

  // One event per answer to a check the customer asked for (not for a remembered PIN's quiet first answer).
  useEffect(() => {
    if (!asked.current || outcome === null) return;
    asked.current = false;
    track('pin_check_submitted', {
      surface,
      result: outcome,
      promise: promise?.kind ?? 'none',
      cod,
      free: fee?.free ?? false,
    });
  }, [outcome, submits, surface, promise?.kind, cod, fee?.free]);

  function submit(e: SyntheticEvent) {
    e.preventDefault();
    const value = draft.trim();
    if (!PIN.test(value)) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    setInvalid(false);
    asked.current = true;
    setSubmits((n) => n + 1);
    setPin(value);
    setEditing(false);
  }

  const ask =
    surface === 'cart'
      ? fill(labels.askTextCart, { pin: pin ?? '' })
      : fill(labels.askText, { product: productName ?? '', pin: pin ?? '' });
  const row = 'flex items-center gap-2';

  return (
    <div
      className="min-h-[8.5rem]"
      data-delivery-check={surface}
      data-delivery-answered={showsAnswer(outcome, editing) ? '' : undefined}
    >
      {editing ? (
        <form onSubmit={submit} noValidate>
          <label htmlFor={field} className="text-xs font-bold text-muted">
            {labels.pinLabel}
          </label>
          <div className="mt-1 flex gap-2">
            <input
              ref={input}
              id={field}
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={6}
              value={draft}
              placeholder={labels.pinPlaceholder}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? `${field}-error` : undefined}
              onChange={(e) => {
                setDraft(e.target.value.replace(/\D/g, ''));
                setInvalid(false);
              }}
              className="min-h-11 w-full min-w-0 rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted"
            />
            <button
              type="submit"
              className="press inline-flex min-h-11 shrink-0 items-center rounded-button border border-input-border bg-surface px-4 text-sm font-bold text-ink hover:bg-pill"
            >
              {labels.submit}
            </button>
            {remembered !== null ? (
              <button
                type="button"
                data-panel-cancel="delivery-pin"
                data-track="delivery_check_cancel"
                onClick={() => {
                  setInvalid(false);
                  setEditing(false);
                }}
                className="press inline-flex min-h-11 shrink-0 items-center rounded-button px-3 text-sm font-bold text-ink hover:bg-pill"
              >
                {labels.cancel}
              </button>
            ) : null}
          </div>
          {invalid ? (
            <p id={`${field}-error`} role="alert" className="mt-1 text-xs font-bold text-error">
              {labels.pinInvalid}
            </p>
          ) : null}
        </form>
      ) : (
        <p className="flex flex-wrap items-center gap-x-2 text-sm font-bold text-ink">
          <Truck aria-hidden="true" className="size-4 shrink-0 text-muted" />
          {fill(labels.deliverTo, { pin: pin ?? '' })}
          <span aria-hidden="true" className="text-muted">
            ·
          </span>
          <button
            type="button"
            data-disclosure-trigger="delivery-pin"
            onClick={() => {
              setDraft(pin ?? '');
              setEditing(true);
            }}
            className="min-h-11 text-sm font-bold text-accent-soft-text underline-offset-4 hover:underline"
          >
            {labels.change}
          </button>
        </p>
      )}

      <div aria-live="polite" className="text-sm">
        {checking && !editing ? <p className="text-muted">{labels.checking}</p> : null}
        {outcome === 'ok' && !editing ? (
          <ul className="space-y-1.5">
            {when ? (
              <li className={`${row} font-bold text-ink`}>
                <Truck aria-hidden="true" className="size-4 shrink-0 text-success" />
                {when}
              </li>
            ) : (
              <li className="text-muted">{labels.noDate}</li>
            )}
            {surface === 'product' && fee ? (
              <li className="text-ink">
                {fee.free ? (
                  <span className="font-bold text-success">{labels.free}</span>
                ) : (
                  <>
                    {fill(labels.fee, { price: formatPrice(fee.feePaise) })}
                    {fee.freeAbovePaise !== null ? (
                      <span className="block text-xs text-muted">
                        {fill(labels.freeAbove, { price: formatPrice(fee.freeAbovePaise) })}
                      </span>
                    ) : null}
                  </>
                )}
              </li>
            ) : null}
            {surface === 'product' && quote ? (
              <li className="font-bold text-ink">
                {fill(labels.total, { price: formatPrice(quote.onlineTotalPaise) })}
              </li>
            ) : null}
            {cod ? (
              <li className={`${row} text-ink`}>
                <Wallet aria-hidden="true" className="size-4 shrink-0 text-muted" />
                {labels.cod}
              </li>
            ) : null}
            <li className={`${row} text-ink`}>
              <CreditCard aria-hidden="true" className="size-4 shrink-0 text-muted" />
              {labels.online}
            </li>
          </ul>
        ) : null}
        {(outcome === 'not_serviceable' || outcome === 'unavailable' || outcome === 'error') && !editing ? (
          <div>
            <p className="font-bold text-warning">
              {outcome === 'not_serviceable'
                ? fill(labels.notServiceable, { pin: pin ?? '' })
                : outcome === 'unavailable'
                  ? fill(labels.unavailable, { pin: pin ?? '' })
                  : labels.error}
            </p>
            {outcome !== 'error' ? (
              <a
                href={whatsapp(ask)}
                target="_blank"
                rel="noopener noreferrer"
                data-track="delivery_check_whatsapp"
                className="press mt-2 inline-flex min-h-11 items-center gap-2 rounded-button bg-whatsapp px-4 text-sm font-bold text-white"
              >
                <MessageCircle aria-hidden="true" className="size-4" />
                {labels.askWhatsapp}
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
