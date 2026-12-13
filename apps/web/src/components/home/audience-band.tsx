import { Building2, CarFront, UsersRound, Wrench } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { LocalLink } from '../ui/local-link';
import { Container, Eyebrow } from '../ui/page-intro';

const CARDS = [
  { key: 'retail', href: '/shop', track: 'home_audience_retail', Icon: CarFront },
  { key: 'garages', href: '/business/garages', track: 'home_audience_garages', Icon: Wrench },
  { key: 'fleets', href: '/business/fleets', track: 'home_audience_fleets', Icon: Building2 },
  // The Mechanic Network (founder 2026-11-30: mechanics could not find it). Its href is chosen per render below.
  { key: 'mechanics', href: '/mechanics', track: 'home_audience_mechanics', Icon: UsersRound },
] as const;

/**
 * "Who are you shopping for?" (design 2026-11-22): four entry paths (the Mechanic Network added 2026-11-30) right after the hero. Server component, no
 * client code (home JS budget). Each card IS one link, named by all its visible text (WCAG 2.5.3 label in name), focus
 * ring on the link itself; a stretched ::after overlay painted over the title and hid the ring from the focused element (state
 * audit 2026-11-22). No nested interactive elements.
 */
export function AudienceBand({ network }: { network: boolean }) {
  const t = useTranslations('home.audiences');
  // Founder 2026-12-03 (customers "can't really get to mechanic network preview easily"): the card opens the network
  // itself (the preview for guests and customers, the feed for members) unless the network is off (it 404s then).
  const hrefOf = (key: string, href: string) =>
    key === 'mechanics' ? (network ? '/ustaad' : '/mechanics') : href;
  return (
    <section aria-labelledby="audiences-title" className="pt-10 tab:pt-12">
      <Container>
        <Eyebrow>{t('eyebrow')}</Eyebrow>
        <h2
          id="audiences-title"
          className="mt-2 font-heading text-2xl font-extrabold tracking-[-0.02em] text-ink"
        >
          {t('title')}
        </h2>
        <ul className="card-rows mt-5 grid gap-4 tab:grid-cols-2 nav:grid-cols-4">
          {CARDS.map(({ key, href, track, Icon }) => (
            <li key={key}>
              {/* Icon tile left across both rows, title and body in the list's shared rows (`.card-rows`), so a
                  title that wraps pushes every body in its row down alike. The card hovers as a whole (border), no
                  title underline on any card. */}
              <LocalLink
                href={hrefOf(key, href)}
                data-track={track}
                className="card-rows-item min-h-11 grid-cols-[3rem_minmax(0,1fr)] gap-x-4 rounded-card border border-line-card bg-surface p-5 shadow-card transition-colors duration-200 hover:border-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <span className="row-span-2 flex size-12 items-center justify-center self-start rounded-2xl bg-accent-soft text-accent-soft-text">
                  <Icon aria-hidden="true" className="size-6" />
                </span>
                <span
                  id={`audience-${key}-title`}
                  data-row="title"
                  className="block font-heading text-lg font-extrabold text-ink"
                >
                  {t(`${key}Title`)}
                </span>
                <span id={`audience-${key}-body`} data-row="body" className="mt-1 block text-sm text-muted">
                  {t(`${key}Body`)}
                </span>
              </LocalLink>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
