import type { ReplyStyle } from '@mechdost/shared/assistant';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

/**
 * The fixed reply to a message WhatsApp could not deliver (founder 2026-12-16: some messages arrive from Meta as "unsupported", e.g. an ordinary photo sent from WhatsApp Web or Desktop):
 * no model, no ticket, no sales line. With the photo lookup on it asks to send the photo again or to type the part's name or number; with it
 * off (or no reader configured) only for the name or number. In the thread's language (English by default).
 */
export function cannotOpenText(style: ReplyStyle, photoLookup: boolean): string {
  const key = photoLookup ? 'srv_wa_cannot_open' : 'srv_wa_cannot_open_text';
  return style === 'hinglish' ? en.assistant[`${key}_hinglish`] : (style === 'hi' ? hi : en).assistant[key];
}
