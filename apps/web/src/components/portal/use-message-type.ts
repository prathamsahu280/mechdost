'use client';

import { useTranslations } from 'next-intl';
import { EVENT_LABEL } from './notify-labels';

const isKnown = (key: string): key is keyof typeof EVENT_LABEL => Object.hasOwn(EVENT_LABEL, key);

/**
 * The words for a WhatsApp message type, the same as in Admin → Notifications. Some names there end with a remark in brackets for
 * whoever switches the message ("new customer; utility"): it is handed over apart, so that a table can set it smaller. A type we no
 * longer send has no name: it says so, with its code.
 */
export function useMessageType(): (template: string) => {
  name: string;
  note: string | null;
  code: string | null;
} {
  const t = useTranslations('portal');
  const w = useTranslations('adminWhatsapp');
  return (template) => {
    if (!isKnown(template)) return { name: w('type_old'), note: null, code: template };
    const words = t(EVENT_LABEL[template]);
    const [, name = words, note = null] = /^(.+?) \((.+)\)$/u.exec(words) ?? [];
    return { name, note, code: null };
  };
}
