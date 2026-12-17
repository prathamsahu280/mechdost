import type { WhatsAppLocale } from './whatsapp';

/**
 * The pictures of the two picture welcomes (founder 2026-12-17; spec 10 "Picture welcomes"). A WhatsApp template with an image
 * header takes the picture as an https link at SEND time, so the six files are served from the site itself at a stable address
 * (`apps/web/public/wa/welcome/<variant>-<language>.png`): a key for the customer welcome, a garage or a parts picture for the
 * mechanic welcome, each in English and Hindi. PNG, well under 1 MB (Meta takes JPEG or PNG only).
 */
export const WELCOME_IMAGE_VARIANTS = ['key', 'garage', 'parts'] as const;
export type WelcomeImageVariant = (typeof WELCOME_IMAGE_VARIANTS)[number];

export const isWelcomeImageVariant = (v: unknown): v is WelcomeImageVariant =>
  typeof v === 'string' && (WELCOME_IMAGE_VARIANTS as readonly string[]).includes(v);

/** Site origin the picture links use (the same fixed origin as the template buttons). */
export const WELCOME_IMAGE_ORIGIN = 'https://mechdost.com';

/** The https address of one picture; the language picks the file. */
export const welcomeImageUrl = (variant: WelcomeImageVariant, locale: WhatsAppLocale): string =>
  `${WELCOME_IMAGE_ORIGIN}/wa/welcome/${variant}-${locale}.png`;

/**
 * The mechanic welcome alternates between the garage and the parts picture. The choice comes from the account id alone (its last
 * hex digit, even or odd), so a retry or a second queue attempt sends the same one.
 */
export function mechanicWelcomeImage(userId: string): 'garage' | 'parts' {
  const last = userId.replace(/[^0-9a-f]/gi, '').slice(-1);
  return Number.parseInt(last === '' ? '0' : last, 16) % 2 === 0 ? 'garage' : 'parts';
}
