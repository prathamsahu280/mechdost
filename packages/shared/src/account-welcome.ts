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

/**
 * EVERY welcome template, in one list (review 2026-12-17): the gates all derive from it, so a new `account.*` welcome can never be
 * left out of one. Each is default OFF in Admin -> Notifications, is never switched on by "enable all" (`wa-enable-all.ts`), counts
 * as a welcome for the dispatcher's send-time re-check (`isWelcomeEvent` / `welcomeStillAllowed`: Meta may recategorise any of
 * them to MARKETING, and then only a person with the marketing consent gets it), and goes out at most once per account.
 */
export const WELCOME_TEMPLATE_KEYS = [
  'account.welcome_photo',
  'account.welcome',
  'account.ready_photo',
  'account.ready',
  'account.mechanic_welcome',
] as const;
export type WelcomeTemplateKey = (typeof WELCOME_TEMPLATE_KEYS)[number];

/**
 * Welcomes whose admin event switch starts ON (founder 2026-12-20): plain account information that Meta approved as UTILITY, so
 * it starts as soon as Meta approves it. `wa-enable-all` creates and enables these; every other welcome stays off.
 */
export const WELCOME_DEFAULT_ON_KEYS = [
  'account.ready_photo',
] as const satisfies readonly WelcomeTemplateKey[];

/** The new CUSTOMER's welcome, in order of preference (the mechanic welcome is never queued for a customer). */
export const CUSTOMER_WELCOME_ORDER = [
  'account.welcome_photo',
  'account.welcome',
  'account.ready_photo',
  'account.ready',
] as const satisfies readonly WelcomeTemplateKey[];

/** The Mechanic Network member's welcome (queued once when they finish joining). */
export const MECHANIC_WELCOME = 'account.mechanic_welcome' as const satisfies WelcomeTemplateKey;
