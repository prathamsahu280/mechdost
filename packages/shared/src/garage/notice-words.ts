/**
 * Words of the My Garage reminder notices in the recipient's language (locale files, `garageNotice.*`; hard rule 10).
 * SERVER ONLY, like the notice catalogue: it reads the locale files, so the website must not import it.
 */
import en from '../i18n/en.json';
import hi from '../i18n/hi.json';
import type { PaperKind } from './codes';

type Locale = 'en' | 'hi';

interface Words {
  paper: Record<PaperKind, string>;
  when: { expired: string; today: string; tomorrow: string; days: string };
}
const words = (locale: Locale): Words => (locale === 'hi' ? hi : en).garageNotice;

export function paperWord(locale: Locale, kind: PaperKind): string {
  return words(locale).paper[kind];
}

/** "has expired", "expires today", "expires tomorrow", "expires in 7 days" from the days left. */
export function paperWhen(locale: Locale, daysLeft: number): string {
  const w = words(locale).when;
  if (daysLeft < 0) return w.expired;
  if (daysLeft === 0) return w.today;
  if (daysLeft === 1) return w.tomorrow;
  return w.days.replace('{days}', String(daysLeft));
}
