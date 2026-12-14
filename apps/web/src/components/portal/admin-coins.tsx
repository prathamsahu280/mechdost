'use client';

import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { Part, useSectionParts } from './admin-ia/sub-sections';
import { useState, type SyntheticEvent } from 'react';
import { adjustCoins, coinBalanceOf, useCoinEntries } from '@/demo/coins';
import { findAccount, normalisePhone, useAccounts } from '@/demo/session';
import { AUTH_MODE } from '@/lib/auth/mode';
import { track } from '@/lib/analytics';
import { formatDate } from '@/lib/format';
import { portalField, portalPrimary } from './portal-styles';
import { adminCard } from './admin-ui';

// Real sign-in builds: the API desk (accounts, activity, adjustments), loaded only there.
const AdminCoinsApi = dynamic(() => import('./admin-coins-api').then((m) => m.AdminCoinsApi), {
  loading: () => <div className="skeleton h-72 rounded-card" aria-hidden="true" />,
});

/** Admin → Coins: the API desk in real sign-in builds, the browser demo otherwise (spec 20). */
export function AdminCoins({ actor }: { actor: string }) {
  return AUTH_MODE === 'firebase' ? <AdminCoinsApi /> : <DemoCoins actor={actor} />;
}

/**
 * Admin coins desk, browser demo (spec 20, permission `coins:adjust`): grant or deduct MechDost Coins for one
 * customer with a reason, and see recent coin activity.
 */
function DemoCoins({ actor }: { actor: string }) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const entries = useCoinEntries().slice(0, 15);
  const accounts = useAccounts();
  const [error, setError] = useState<{ message: string; field: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);

  function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const text = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    setDone(null);
    const phone = normalisePhone(text('phone'));
    const account = phone ? findAccount(phone) : undefined;
    if (account?.role !== 'customer') {
      setError({ message: t('coinsErrCustomer'), field: 'coins-phone' });
      document.getElementById('coins-phone')?.focus();
      return;
    }
    const amount = Number(text('amount'));
    const delta = text('direction') === 'remove' ? -amount : amount;
    const result = adjustCoins(account.id, delta, text('reason'), actor);
    if (!result.ok) {
      const field = result.reason === 'reason' ? 'coins-reason' : 'coins-amount';
      setError({
        message: t(`coinsErr_${result.reason}`, { balance: coinBalanceOf(account.id) }),
        field,
      });
      document.getElementById(field)?.focus();
      return;
    }
    setError(null);
    setDone(t('coinsDone', { name: account.name, balance: coinBalanceOf(account.id) }));
    track('click', {
      id: delta > 0 ? 'admin_coins_granted' : 'admin_coins_removed',
      path: window.location.pathname,
    });
    form.reset();
  }

  const nameOf = (id: string) => accounts.find((a) => a.id === id)?.name ?? id;
  const shell = useTranslations('adminShell');
  useSectionParts([
    { id: 'adjust', label: shell('part_adjust') },
    { id: 'activity', label: shell('part_activity') },
  ]);
  const invalid = (f: string) => (error?.field === f ? true : undefined);

  return (
    <section aria-labelledby="admin-page-title" className="space-y-4">
      <p className="rounded-lg bg-private-bg p-3 text-sm text-private">{t('coinsRulesPending')}</p>

      <Part id="adjust">
        <form noValidate onSubmit={onSubmit} className={adminCard}>
          <h3 className="font-heading text-lg font-extrabold text-ink">{t('coinsAdjustTitle')}</h3>
          <div className="mt-3 grid gap-4 tab:grid-cols-2">
            <div>
              <label htmlFor="coins-phone" className="text-sm font-bold text-ink">
                {t('coinsPhone')}
              </label>
              <input
                id="coins-phone"
                name="phone"
                inputMode="numeric"
                maxLength={14}
                aria-invalid={invalid('coins-phone')}
                aria-describedby={error?.field === 'coins-phone' ? 'coins-error' : undefined}
                className={portalField}
              />
            </div>
            <fieldset>
              <legend className="text-sm font-bold text-ink">{t('coinsDirection')}</legend>
              <div className="mt-1 flex gap-4">
                {(['add', 'remove'] as const).map((d) => (
                  <label key={d} className="inline-flex min-h-11 items-center gap-2 text-sm text-ink">
                    <input
                      type="radio"
                      name="direction"
                      value={d}
                      defaultChecked={d === 'add'}
                      className="size-6 shrink-0 accent-[var(--color-accent-button)]"
                    />
                    {t(`coinsDirection_${d}`)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor="coins-amount" className="text-sm font-bold text-ink">
                {t('coinsAmount')}
              </label>
              <input
                id="coins-amount"
                name="amount"
                inputMode="numeric"
                maxLength={6}
                aria-invalid={invalid('coins-amount')}
                aria-describedby={error?.field === 'coins-amount' ? 'coins-error' : undefined}
                className={portalField}
              />
            </div>
            <div>
              <label htmlFor="coins-reason" className="text-sm font-bold text-ink">
                {t('coinsReason')}
              </label>
              <input
                id="coins-reason"
                name="reason"
                maxLength={200}
                aria-invalid={invalid('coins-reason')}
                aria-describedby={error?.field === 'coins-reason' ? 'coins-error' : undefined}
                className={portalField}
              />
            </div>
          </div>
          {error ? (
            <p id="coins-error" role="alert" className="mt-3 text-sm font-bold text-error">
              {error.message}
            </p>
          ) : null}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="submit" className={portalPrimary}>
              {t('coinsSave')}
            </button>
            <p role="status" className="text-sm font-bold text-success">
              {done ?? ''}
            </p>
          </div>
        </form>
      </Part>

      <Part id="activity">
        <section aria-labelledby="coins-activity" className={adminCard}>
          <h3 id="coins-activity" className="font-heading text-lg font-extrabold text-ink">
            {t('coinsActivity')}
          </h3>
          {entries.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{t('coinsActivityEmpty')}</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {entries.map((e) => (
                <li
                  key={e.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm"
                >
                  <span className="min-w-0 text-ink">
                    <span data-user-content className="font-bold">
                      {nameOf(e.accountId)}
                    </span>{' '}
                    · {t(`coinsKind_${e.kind}`)} ·{' '}
                    {e.orderCode ? (
                      <span className="text-muted">{e.orderCode}</span>
                    ) : e.kind === 'adjust' ? (
                      <span data-user-content className="text-muted">
                        {e.reason}
                      </span>
                    ) : (
                      <span className="text-muted">{t('coinsReasonSeed')}</span>
                    )}
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="text-xs text-muted">{formatDate(e.at, locale)}</span>
                    <span
                      className={`font-heading font-extrabold tabular-nums ${e.delta > 0 ? 'text-success' : 'text-ink'}`}
                    >
                      {e.delta > 0 ? '+' : '−'}
                      {Math.abs(e.delta)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </Part>
    </section>
  );
}
