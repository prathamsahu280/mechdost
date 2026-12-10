import { getLocale, getTranslations } from 'next-intl/server';
import { Container } from '../ui/page-intro';
import { MechanicCounterIsland, type MechanicCounterCopy } from './mechanic-counter-island';
import { QUOTES_AVAILABLE } from '@/lib/data-mode';
import { localePath } from '@/lib/locale-path';

/**
 * The "Mechanic counter" (founder 2026-12-08; balanced look chosen and polished 2026-12-09; spec 23 § 4c): one band for
 * a signed-in mechanic, built only from features that exist (level and Hunar Points with the real progress toward the
 * next level, open jobs, questions waiting for an answer, the monthly rank, parts and orders). One primary action: open
 * उस्ताद अड्डा. Shown before paint by CSS only for a mechanic (`.mx-only`, globals.css "Mechanic mode"); everyone else
 * never sees it (display: none, no request). The island fills in the numbers after hydration inside boxes of fixed
 * size, so nothing below moves.
 */
export async function MechanicCounter() {
  const [t, locale, bands] = await Promise.all([
    getTranslations('home.mechanicCounter'),
    getLocale(),
    getTranslations('home.mechanicsBand'),
  ]);
  const levels = await getTranslations('ustaad.card');
  const copy: MechanicCounterCopy = {
    eyebrow: t('eyebrow'),
    greeting: t('greeting', { name: '{name}' }),
    greetingNoName: t('greetingNoName'),
    hunar: t('hunar', { hunar: '{hunar}' }),
    toNext: t('toNext', { percent: '{percent}', level: '{level}' }),
    topLevel: t('topLevel'),
    rank: t('rank', { rank: '{rank}' }),
    leaderboard: t('leaderboard'),
    open: bands('open'),
    jobsTitle: t('jobsTitle'),
    jobsEmpty: t('jobsEmpty'),
    jobsAll: t('jobsAll'),
    jobPay: t('jobPay', { pay: '{pay}' }),
    questionsTitle: t('questionsTitle'),
    questionsCount: t('questionsCount', { count: '{count}' }),
    questionsMore: t('questionsMore', { count: '{count}' }),
    questionsEmpty: t('questionsEmpty'),
    questionsOpen: t('questionsOpen'),
    partsTitle: t('partsTitle'),
    partsShop: t('partsShop'),
    partsOrders: t('partsOrders'),
    roadsideJobs: t('roadsideJobs'),
    partsBulk: t('partsBulk'),
    joinTitle: t('joinTitle'),
    joinBody: t('joinBody'),
    joinCta: t('joinCta'),
    sample: t('sample'),
    loading: t('loading'),
    levels: Object.fromEntries(
      (['apprentice', 'ustaad_pending', 'naya', 'pakka', 'bada', 'master'] as const).map((l) => [
        l,
        levels(`level_${l}`),
      ]),
    ),
  };
  return (
    <div className="mx-only">
      <Container>
        <MechanicCounterIsland
          locale={locale}
          copy={copy}
          hrefs={{
            network: localePath('/ustaad', locale),
            jobs: localePath('/ustaad/jobs', locale),
            ask: localePath('/ustaad/ask', locale),
            leaderboard: localePath('/ustaad/leaderboard', locale),
            shop: localePath('/shop', locale),
            orders: localePath('/account/orders', locale),
            roadsideJobs: localePath('/partner/mechanic', locale),
            bulk: QUOTES_AVAILABLE ? localePath('/quotes/new', locale) : null,
          }}
        />
      </Container>
    </div>
  );
}
