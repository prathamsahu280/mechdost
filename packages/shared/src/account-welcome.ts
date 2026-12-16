import en from './notify-templates/en.json';
import hi from './notify-templates/hi.json';
import { cleanParam } from './staff-wa-words';
import type { WhatsAppLocale } from './whatsapp';

/**
 * The welcome message to a new account (founder 2026-12-15; spec 10 "Welcome message"). The one parameter is the first name;
 * with no name it is a neutral word that reads naturally in each language (`notify-templates` `accountWords.welcomeName`:
 * "Hi there," / "नमस्ते जी,"), never an empty value (Meta refuses one).
 */
export function welcomeName(fullName: string | null | undefined, locale: WhatsAppLocale): string {
  const fallback = (locale === 'hi' ? hi : en).accountWords.welcomeName;
  const first = (fullName ?? '').trim().split(/\s+/u)[0] ?? '';
  return cleanParam(first, fallback);
}
