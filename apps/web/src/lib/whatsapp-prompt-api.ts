import {
  WhatsAppPromptResultDto,
  WhatsAppPromptViewDto,
  type WhatsAppPromptRespond,
  type WhatsAppPromptSurface,
  type WhatsAppPromptView,
} from '@mechdost/shared/whatsapp-prompt';
import { authed, type ApiResult } from './orders-api';

/** Which WhatsApp opt-in card (if any) to show on this page. The server decides every rule (spec 10 "WhatsApp opt-in prompts"). */
export const fetchWhatsAppPrompt = (
  locale: string,
  surface: WhatsAppPromptSurface,
): Promise<ApiResult<WhatsAppPromptView>> =>
  authed(locale, `/me/whatsapp-prompt?surface=${surface}`, WhatsAppPromptViewDto);

/** The card was shown, accepted or dismissed. */
export const answerWhatsAppPrompt = (
  locale: string,
  answer: WhatsAppPromptRespond,
): Promise<ApiResult<{ ok: true }>> =>
  authed(locale, '/me/whatsapp-prompt', WhatsAppPromptResultDto, { method: 'POST', body: answer });
