import en from './notify-templates/en.json';
import hi from './notify-templates/hi.json';
import type { WhatsAppLocale } from './whatsapp';

/**
 * The words in the rejection message to an applicant (founder 2026-12-22: "Yes, WhatsApp on rejection"). The reason comes from
 * the rejection CODE only (`APPLICATION_REJECT_REASONS`), through the locale files (`partnerRejectReason`), never from the staff
 * member's free-text note. An unknown code reads as "other". Server only (it reads the template locale files).
 */
const WORDS = { en: en.partnerRejectReason, hi: hi.partnerRejectReason } as const;

export function rejectReasonWord(locale: WhatsAppLocale, code: string | null | undefined): string {
  const table: Record<string, string> = WORDS[locale];
  return (code ? table[code] : undefined) ?? table.other ?? '';
}
