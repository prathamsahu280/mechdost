import { useTranslations } from 'next-intl';

/** The applications a guest sees a preview of before signing in (founder 2026-12-18). Counts match `applyPrep` copy. */
export const APPLY_PREP = {
  mechanic: { need: 4, next: 2 },
  garage: { need: 5, next: 2 },
  delivery_agent: { need: 4, next: 2 },
} as const;
export type ApplyPrepKind = keyof typeof APPLY_PREP;

/**
 * "What you will need / what happens next" above the sign-in button of an application (founder 2026-12-18: a guest
 * could not see what would be asked). Facts come from the real form fields and the review flow; sign-in stays the one
 * primary action.
 */
export function ApplyPrep({ kind }: { kind: ApplyPrepKind }) {
  const t = useTranslations('applyPrep');
  const count = APPLY_PREP[kind];
  const list = (part: 'need' | 'next') =>
    Array.from({ length: count[part] }, (_, i) => (
      <li key={i}>{t(`${kind}_${part}_${String(i + 1)}` as 'garage_need_1')}</li>
    ));
  return (
    <div className="grid gap-4 text-[15px] text-ink" data-apply-prep={kind}>
      <section aria-labelledby={`prep-need-${kind}`}>
        <h2 id={`prep-need-${kind}`} className="font-heading text-base font-extrabold">
          {t('needTitle')}
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-muted">{list('need')}</ul>
      </section>
      <section aria-labelledby={`prep-next-${kind}`}>
        <h2 id={`prep-next-${kind}`} className="font-heading text-base font-extrabold">
          {t('nextTitle')}
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-muted">{list('next')}</ul>
      </section>
    </div>
  );
}
