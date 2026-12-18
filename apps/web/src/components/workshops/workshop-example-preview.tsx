import { MapPin, Star } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { formatPrice } from '@/lib/format';

/** Made-up workshops (founder 2026-12-18). Prices in integer paise; names, areas and services live in the `workshopExample` locale keys (its own namespace, so the client finder bundle does not carry them). */
const EXAMPLES = [
  { id: 'a', rating: '4.6', reviews: 24, fromPaise: 59_900, toPaise: 349_900 },
  { id: 'b', rating: '4.4', reviews: 17, fromPaise: 29_900, toPaise: 199_900 },
  { id: 'c', rating: '4.7', reviews: 31, fromPaise: 79_900, toPaise: 549_900 },
] as const;

const CHIP = 'rounded-lg bg-pill px-2 py-1 text-[11px] font-bold text-ink';

/**
 * What the workshop list will look like, shown under the "no workshop near you" message while no workshop is published
 * there (founder 2026-12-18: "yes the workshops tab, add the preview"). Static and honest: every card is labelled
 * "Example", has no link, button or booking, and its workshops are made up. Same card shape and tokens as the real
 * card in `workshop-finder-api.tsx`, so the page shows what to expect. No client code of its own (translations only).
 */
export function WorkshopExamplePreview() {
  const t = useTranslations('workshopExample');
  return (
    <section aria-labelledby="workshop-example-note" className="mt-6" data-workshop-example-preview>
      <p
        id="workshop-example-note"
        className="flex items-start gap-2 rounded-card border border-line-card bg-surface-alt p-3 text-sm text-muted"
      >
        <span className="shrink-0 rounded-full border border-line-card bg-surface px-2.5 py-1 text-xs font-bold text-ink">
          {t('tag')}
        </span>
        <span>{t('note')}</span>
      </p>
      <ul className="mt-4 grid gap-4 tab:grid-cols-2 nav:grid-cols-3">
        {EXAMPLES.map((ex) => {
          const name = t(`${ex.id}.name`);
          return (
            <li key={ex.id}>
              <article
                aria-label={t('cardLabel', { name })}
                data-consistency-exempt="example card, no actions"
                className="flex h-full flex-col rounded-card border border-line-card bg-surface p-5 shadow-card"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-line-card bg-surface-alt px-2 py-0.5 text-xs font-bold text-muted">
                        {t('tag')}
                      </span>
                    </p>
                    <h3 className="mt-1 font-heading text-lg leading-snug font-extrabold text-ink">{name}</h3>
                    <p className="mt-1 flex items-start gap-1 text-sm text-muted">
                      <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                      <span>{t(`${ex.id}.area`)}</span>
                    </p>
                  </div>
                  <p className="flex shrink-0 items-center gap-1 rounded-lg bg-success-bg px-2 py-1 text-xs font-bold text-success">
                    <Star aria-hidden="true" className="size-4 fill-current" />
                    {ex.rating}
                    <span className="sr-only">{t('rating', { rating: ex.rating, count: ex.reviews })}</span>
                  </p>
                </div>
                <ul className="mt-3 flex flex-wrap gap-2">
                  <li className={CHIP}>{t(`${ex.id}.s1`)}</li>
                  <li className={CHIP}>{t(`${ex.id}.s2`)}</li>
                </ul>
                <p className="mt-auto pt-4 text-sm font-bold text-ink">
                  {t('range', { from: formatPrice(ex.fromPaise), to: formatPrice(ex.toPaise) })}
                </p>
              </article>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
