import { getTranslations } from 'next-intl/server';
import type { WelcomeLabels } from '@/components/home/welcome-reminder';

/**
 * The home page reminder's texts, read on the server (its chunk carries no messages). The name and the email are only
 * known in the browser, so those two come raw with their `{name}` / `{email}` placeholders.
 */
export async function welcomeLabels(): Promise<WelcomeLabels> {
  const t = await getTranslations('account');
  const raw = (key: 'welcomeTitle' | 'verifyEmailBody'): string => {
    const value: unknown = t.raw(key);
    return typeof value === 'string' ? value : '';
  };
  return {
    title: raw('welcomeTitle'),
    titleNoName: t('welcomeTitleNoName'),
    body: raw('verifyEmailBody'),
    verify: t('welcomeVerify'),
    dismiss: t('welcomeDismiss'),
  };
}
