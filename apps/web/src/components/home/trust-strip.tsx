import { BadgeCheck, MessageCircle, ReceiptText, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Container } from '../ui/page-intro';

/** Line icons, like the rest of the page (founder 2026-11-30: no emoji tiles on the home page). */
const ITEMS: { key: 'approve' | 'checked' | 'support'; Icon: LucideIcon }[] = [
  { key: 'approve', Icon: ReceiptText },
  { key: 'checked', Icon: BadgeCheck },
  { key: 'support', Icon: MessageCircle },
];

/** Three promises right under the hero (concept "promise strip", promoted to the home page). */
export function TrustStrip() {
  const t = useTranslations('home.trust');
  return (
    <section aria-label={t('label')} className="pt-6">
      <Container>
        <ul className="card-rows grid gap-3 [--card-gap:0.75rem] tab:grid-cols-3">
          {ITEMS.map(({ key, Icon }) => (
            <li
              key={key}
              className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 rounded-tile border border-line-card bg-surface p-4 shadow-card"
            >
              <span
                aria-hidden="true"
                className="row-span-2 flex size-10 items-center justify-center self-start rounded-xl bg-accent-soft text-accent-soft-text"
              >
                <Icon className="size-5" strokeWidth={1.9} />
              </span>
              <span data-row="title" className="block font-heading text-[15px] font-bold text-ink">
                {t(`${key}Title`)}
              </span>
              <span data-row="body" className="mt-0.5 block text-sm text-muted">
                {t(`${key}Body`)}
              </span>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
