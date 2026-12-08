'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { localePath } from '@/lib/locale-path';
import { ACCOUNT_DELETION_HOOK } from '@/lib/privacy-hooks';

const quiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill disabled:opacity-60';

/**
 * "Delete my account" request, the last block of the customer Security card (moved from Privacy, 2026-11-22): it opens
 * the one deletion request in Account → Support (staff confirm). Not on the staff page (2026-12-08).
 */
export function DeletionRequest() {
  const p = useTranslations('privacy');
  const locale = useLocale();
  return (
    <div className="border-t border-line pt-5">
      <h3 className="font-heading text-base font-extrabold text-ink">{p('deleteTitle')}</h3>
      <p className="mt-1 max-w-prose text-sm text-muted">{p('deleteHelp')}</p>
      <Link
        href={`${localePath(ACCOUNT_DELETION_HOOK.path, locale)}#${ACCOUNT_DELETION_HOOK.hash}`}
        data-track="privacy_delete_request"
        className={`${quiet} mt-4 border-error text-error`}
      >
        {p('deleteButton')}
      </Link>
    </div>
  );
}
