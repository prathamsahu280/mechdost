import { BadgeCheck, MessageCircleQuestion, UsersRound } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { LocalLink } from '../ui/local-link';
import { Container, Eyebrow } from '../ui/page-intro';
import { MechanicsMemberCard } from './mechanics-member-card';
import { publishedUstaadAccess } from '@/lib/site-config-content';

const BENEFITS = [
  { key: 'b1', Icon: MessageCircleQuestion },
  { key: 'b2', Icon: BadgeCheck },
  { key: 'b3', Icon: UsersRound },
] as const;

const primary =
  'press inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white transition-colors duration-200 hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';
const secondary =
  'inline-flex min-h-11 items-center justify-center rounded-button px-3 text-sm font-bold text-ink underline underline-offset-4 hover:text-accent-soft-text focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

/**
 * "For mechanics" on the home page (founder 2026-11-30: "promote mechanic network a lot bit more … even for the users
 * that are signed out … verify as a mechanic and sign up for mechanic network and connect with several other
 * mechanics"; copy researched in docs/research/mechanic-network-promo-copy.md).
 *
 * - Signed out: a join pitch, three benefits and one action (Join as a mechanic → the mechanic application), with
 *   "See how it works" → /mechanics. Server-rendered, so it paints with the page.
 * - Signed in: the pitch is hidden before first paint (`html[data-signed-in]`, set from the sign-in hint cookie) and a
 *   small client card shows "Open Mechanic Network" only to members. Since 2026-12-03 (founder: customers "can't
 *   really get to mechanic network preview easily") non-members get one slim server-rendered row into the preview
 *   instead of nothing (supersedes "no nagging"; one row, no button colour, no repeat).
 *
 * The page stays static; the hint is presentation only, the network itself is gated by the API.
 */
export async function MechanicsBand() {
  const [t, locale, access] = await Promise.all([
    getTranslations('home.mechanicsBand'),
    getLocale(),
    publishedUstaadAccess(),
  ]);
  // The network 404s while it is off: no link to it then (founder 2026-12-03 entry links follow the switch).
  const network = access !== 'off';
  return (
    <Container>
      <section aria-labelledby="mechanics-band-title" className="mn-out mt-10 tab:mt-12">
        <div className="rounded-hero border border-line-card bg-surface p-6 shadow-card tab:p-8 nav:grid nav:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] nav:items-center nav:gap-10">
          <div>
            <Eyebrow>{t('eyebrow')}</Eyebrow>
            <h2
              id="mechanics-band-title"
              className="mt-2 font-heading text-2xl font-extrabold tracking-[-0.02em] text-ink tab:text-3xl"
            >
              {t('title')}
            </h2>
            <p className="mt-2 max-w-md text-muted">{t('lead')}</p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <LocalLink href="/partners/apply/mechanic" data-track="home_mechanics_join" className={primary}>
                {t('join')}
              </LocalLink>
              {/* Founder 2026-12-03: signed-out visitors look inside (the static preview) in one tap. */}
              {network ? (
                <LocalLink href="/ustaad" data-track="home_mechanics_network" className={secondary}>
                  {t('seeNetwork')}
                </LocalLink>
              ) : null}
              <LocalLink href="/mechanics" data-track="home_mechanics_how" className={secondary}>
                {t('how')}
              </LocalLink>
            </div>
          </div>
          <ul className="mt-6 grid gap-4 tab:grid-cols-3 nav:mt-0">
            {BENEFITS.map(({ key, Icon }) => (
              <li key={key} className="flex gap-3 tab:flex-col">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-text">
                  <Icon aria-hidden="true" className="size-5 shrink-0" />
                </span>
                <span className="min-w-0">
                  <span className="block font-heading font-extrabold text-ink">{t(`${key}Title`)}</span>
                  <span className="mt-1 block text-sm text-muted">{t(`${key}Body`)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <div className="mn-in">
        {/* Signed-in non-members (founder 2026-12-03: customers "can't really get to mechanic network preview
            easily"): one slim, server-rendered row into the preview. CSS hides it for network partners (pre-paint
            hint) and once the member card below draws (`:has([data-mn-member])`), so members never see both. */}
        {network ? (
          <section
            aria-labelledby="mechanics-teaser-title"
            className="mn-teaser mt-10 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-hero border border-line-card bg-surface p-5 shadow-card tab:mt-12 tab:px-6"
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-text">
              <UsersRound aria-hidden="true" className="size-5 shrink-0" />
            </span>
            <span className="min-w-0 flex-1 basis-56">
              <h2 id="mechanics-teaser-title" className="font-heading font-extrabold text-ink">
                {t('teaserTitle')}
              </h2>
              <span className="mt-0.5 block text-sm text-muted">{t('teaserBody')}</span>
            </span>
            <LocalLink href="/ustaad" data-track="home_mechanics_teaser" className={secondary}>
              {t('teaserAction')}
            </LocalLink>
          </section>
        ) : null}
        <MechanicsMemberCard
          locale={locale}
          copy={{
            eyebrow: t('eyebrow'),
            title: t('memberTitle'),
            body: t('memberBody'),
            izzat: t('memberIzzat', { izzat: 0 }).replace(/0/, '{izzat}'),
            open: t('open'),
          }}
        />
      </div>
    </Container>
  );
}
