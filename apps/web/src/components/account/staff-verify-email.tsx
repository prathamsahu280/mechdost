'use client';

import { useLocale } from 'next-intl';
import { useEmailStatus } from '@/lib/auth/use-email-status';
import { VerifyEmailCard } from './verify-email';

const card = 'rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6';

/**
 * The verify card for a staff email that is not verified yet (spec 01: verified once; staff actions need it). The
 * shared card: resend the link, check again after opening it elsewhere.
 */
export function StaffVerifyEmail({ email, level = 3 }: { email: string; level?: 2 | 3 }) {
  const locale = useLocale();
  const { state, recheck } = useEmailStatus(locale);
  if (state.kind === 'verified') return null;
  return (
    <VerifyEmailCard
      email={state.kind === 'unverified' ? state.email : email}
      onCheck={async () => (await recheck()).kind === 'verified'}
      className={card}
      onFocusInside={() => undefined}
      level={level}
    />
  );
}
