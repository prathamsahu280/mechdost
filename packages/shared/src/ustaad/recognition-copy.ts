/**
 * SERVER ONLY (reads the locale files): the words of the Ustaad of the Month caption and appreciation post in both
 * languages (hard rule 10), from `ustaad.month.*`. Placeholders are the shown name (initials without consent), the
 * month and the city; never a phone, garage or location.
 */
import en from '../i18n/en.json';
import hi from '../i18n/hi.json';

type Locale = 'en' | 'hi';
const fill = (s: string, vars: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
const tree = (l: Locale) => (l === 'hi' ? hi.ustaad.month : en.ustaad.month);

/** "November 2026" / "नवंबर 2026" (IST month, no day). */
export function monthName(locale: Locale, month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, 1)));
}

export interface MonthCopyVars {
  name: string;
  month: string;
  city: string;
}

/** The Instagram caption the admin copies (editable on the admin screen before posting). */
export function monthCaption(locale: Locale, v: MonthCopyVars): string {
  return fill(tree(locale).caption, { name: v.name, month: monthName(locale, v.month), city: v.city });
}

/** The appreciation post body: Hindi first, then English (the network's default language is Hindi). */
export function monthPostBody(v: { en: MonthCopyVars; hi: MonthCopyVars; runnersUp?: string[] }): string {
  const one = (l: Locale, x: MonthCopyVars) =>
    fill(tree(l).post_body, { name: x.name, month: monthName(l, x.month), city: x.city });
  const ru = v.runnersUp?.length
    ? [
        fill(tree('hi').post_runners_up, { names: v.runnersUp.join(', ') }),
        fill(tree('en').post_runners_up, { names: v.runnersUp.join(', ') }),
      ]
    : [];
  return [one('hi', v.hi), ru[0], '', one('en', v.en), ru[1]].filter((x) => x !== undefined).join('\n');
}
