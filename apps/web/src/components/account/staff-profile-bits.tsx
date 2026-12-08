'use client';

import { BadgeCheck, MailWarning } from 'lucide-react';
import { useTranslations } from 'next-intl';

/**
 * Admin → My account (founder 2026-12-08): the staff-only lines the admin screen puts into the shared profile card's
 * slots. Their texts live in the `staffAccount` namespace, which only the admin console loads.
 */

/** Whether the email is verified: the word carries the state, the icon only repeats it (WCAG 1.4.1). */
export function StaffEmailState({ verified }: { verified: boolean }) {
  const t = useTranslations('staffAccount');
  const Icon = verified ? BadgeCheck : MailWarning;
  return (
    <p
      className={`mt-1 flex items-start gap-1.5 text-xs font-bold ${verified ? 'text-success' : 'text-error'}`}
    >
      <Icon aria-hidden="true" className="mt-px size-4 shrink-0" />
      <span>{verified ? t('emailVerified') : t('emailNotVerified')}</span>
    </p>
  );
}

/** The phone is the staff second factor: it is not changed here. */
export function StaffPhoneNote() {
  return useTranslations('staffAccount')('phoneNoteStaff');
}
