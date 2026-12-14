/**
 * Browser analytics events of the Raipur mechanic pilot landing page (`/raipur`, `/hi/raipur`; spec 12 and spec 02
 * "Raipur pilot page"; hard rule 9). Codes only: no phone number, no message text, no name. Merged into
 * `CLIENT_EVENT_SCHEMAS` (`./analytics.ts`). The language switch on the page reuses the existing `click` ids
 * `language_en` and `language_hi`.
 */
import { z } from 'zod';

/** Which "order on WhatsApp" button was pressed (the page has two; a sticky bar was ruled out, decisions 2026-12-14). */
export const RAIPUR_WHATSAPP_POSITIONS = ['hero', 'final'] as const;
export type RaipurWhatsappPosition = (typeof RAIPUR_WHATSAPP_POSITIONS)[number];

export const RAIPUR_CLIENT_EVENT_SCHEMAS = {
  /** The pilot page was opened (once per page load), in the language shown. */
  raipur_pilot_viewed: z.object({ locale: z.enum(['en', 'hi']) }).strict(),
  /** An "Order on WhatsApp" button was pressed. */
  raipur_whatsapp_clicked: z.object({ position: z.enum(RAIPUR_WHATSAPP_POSITIONS) }).strict(),
  /** The "Call" button was pressed. */
  raipur_call_clicked: z.object({}).strict(),
  /** "Open Ustaad Adda" was pressed. */
  raipur_adda_clicked: z.object({}).strict(),
} as const;
