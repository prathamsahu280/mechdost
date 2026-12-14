import type { ReplyStyle } from '@mechdost/shared/assistant';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { WA_INTERACTIVE_BODY_MAX, WA_REPLY_MAX } from '@mechdost/shared/whatsapp-autoreply';
import { siteUrl } from './whatsapp-format';

/**
 * The sign-up invite of the WhatsApp sales mode (founder 2026-12-14, spec 18 "Sales mode"): one short line with the
 * tagged sign-up link, in the customer's language, added after the answer. Built here, never by the model: the link is
 * the site's own `/login` page (the create-an-account flow), tagged `utm_content=signup` by `siteUrl`.
 */
export function signupLine(style: ReplyStyle, origin: string, locale: 'en' | 'hi'): string | null {
  const url = siteUrl(origin, locale === 'hi' ? '/hi/login' : '/login', 'signup');
  if (!url) return null;
  const text =
    style === 'hinglish'
      ? en.assistant.srv_wa_signup_hinglish
      : (style === 'hi' ? hi : en).assistant.srv_wa_signup;
  return text.replace('{link}', url);
}

/** The reply with the invite appended, or null when it would not fit the message type (then no invite is sent). */
export function withSignupLine(body: string, line: string, interactive: boolean): string | null {
  const joined = `${body}\n\n${line}`;
  return joined.length <= (interactive ? WA_INTERACTIVE_BODY_MAX : WA_REPLY_MAX) ? joined : null;
}
