import type { ReplyStyle } from '@mechdost/shared/assistant';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

/**
 * The fixed reply to a message WhatsApp could not deliver (founder 2026-12-16: a "view once" photo arrives as "unsupported"):
 * no model, no ticket, no sales line. With the photo lookup on it asks for a normal photo or the part's name or number; with it
 * off (or no reader configured) only for the name or number. In the thread's language (English by default).
 */
export function cannotOpenText(style: ReplyStyle, photoLookup: boolean): string {
  const key = photoLookup ? 'srv_wa_cannot_open' : 'srv_wa_cannot_open_text';
  return style === 'hinglish' ? en.assistant[`${key}_hinglish`] : (style === 'hi' ? hi : en).assistant[key];
}
