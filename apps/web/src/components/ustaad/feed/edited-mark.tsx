'use client';

import { useTranslations } from 'next-intl';

/** "Edited" next to the time of a post, question or answer that its author changed (founder 2026-12-01). */
export function EditedMark({ edited }: { edited: boolean }) {
  const t = useTranslations('ustaad.feed');
  if (!edited) return null;
  return <span className="font-bold">{` · ${t('editedMark')}`}</span>;
}
