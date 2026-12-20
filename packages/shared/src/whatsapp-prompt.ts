import { z } from 'zod';

/**
 * The occasional "get WhatsApp updates / offers" card (founder 2026-12-20; spec 10 "WhatsApp opt-in prompts"). One calm card,
 * never a modal, on the order page and the Account page only. `updates` = order and booking updates (the transactional WhatsApp
 * switch), `offers` = offers and deals (the marketing consent). The wording of both is in the `bell` locale namespace.
 */
export const WHATSAPP_PROMPT_KINDS = ['updates', 'offers'] as const;
export type WhatsAppPromptKind = (typeof WHATSAPP_PROMPT_KINDS)[number];

/** Where the card can appear. Checkout and the cart are deliberately not in the list. */
export const WHATSAPP_PROMPT_SURFACES = ['order', 'account'] as const;
export type WhatsAppPromptSurface = (typeof WHATSAPP_PROMPT_SURFACES)[number];

/** What the person did with the card; `shown` is sent once when the card appears (it starts the interval). */
export const WHATSAPP_PROMPT_ACTIONS = ['shown', 'accept', 'dismiss'] as const;
export type WhatsAppPromptAction = (typeof WHATSAPP_PROMPT_ACTIONS)[number];

/**
 * A person who turned WhatsApp updates off (the message "stop notifications" or the website switch) is never asked again within
 * this many days. A fixed floor in code, not an admin setting: the admin intervals can only make the card rarer than this.
 */
export const WHATSAPP_PROMPT_STOP_RESPECT_DAYS = 90;

/**
 * Version of the wording the sign-up checkbox and the offers card show next to the consent they record (DPDP). Bump it when
 * either wording changes. The Account switch keeps `MARKETING_NOTICE_VERSION`.
 */
export const WHATSAPP_OFFERS_NOTICE_VERSION = '2026-12-20';

export const WhatsAppPromptViewDto = z
  .object({ prompt: z.object({ kind: z.enum(WHATSAPP_PROMPT_KINDS) }).nullable() })
  .strict();
export type WhatsAppPromptView = z.infer<typeof WhatsAppPromptViewDto>;

export const WhatsAppPromptRespondDto = z
  .object({
    kind: z.enum(WHATSAPP_PROMPT_KINDS),
    surface: z.enum(WHATSAPP_PROMPT_SURFACES),
    action: z.enum(WHATSAPP_PROMPT_ACTIONS),
  })
  .strict();
export type WhatsAppPromptRespond = z.infer<typeof WhatsAppPromptRespondDto>;

export const WhatsAppPromptResultDto = z.object({ ok: z.literal(true) }).strict();
