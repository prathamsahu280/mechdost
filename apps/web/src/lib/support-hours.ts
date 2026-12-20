import { clockWords } from '@mechdost/shared/support-sla';
import { getTranslations } from 'next-intl/server';
import { publishedSupportHours } from '@/lib/site-config-content';

/**
 * "Support: 9 am – 9 pm, every day" (founder 2026-12-20) in the page's language, from the admin's support hours. For Server
 * Components only; the footer and the support pages show the same sentence.
 */
export async function supportHoursLine(locale: string): Promise<string> {
  const lang = locale === 'hi' ? 'hi' : 'en';
  const [hours, t] = await Promise.all([
    publishedSupportHours(),
    getTranslations({ locale: lang, namespace: 'footer' }),
  ]);
  return t('supportHours', {
    from: clockWords(hours.startMinute, lang),
    to: clockWords(hours.endMinute, lang),
  });
}
