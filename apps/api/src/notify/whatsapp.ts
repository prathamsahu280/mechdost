import {
  WHATSAPP_TEMPLATES,
  classifyWhatsAppError,
  isWhatsAppTemplateKey,
  toWhatsAppNumber,
  whatsAppParamProblem,
} from '@mechdost/shared/whatsapp';
import type { OutboxRow } from '@mechdost/db/repo';
import { ChannelError, type ChannelAdapter } from './dispatcher';

/**
 * Meta WhatsApp Cloud API, called directly (decision 2026-11-02: cheapest, no provider markup).
 * POST https://graph.facebook.com/{version}/{phone-number-id}/messages with a System User token (Secret Manager).
 * Only approved templates are sent from here; free-form replies inside the 24 h window come with the ticket bridge.
 */
export interface WhatsAppConfig {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
}

interface GraphError {
  error?: { code?: number; error_subcode?: number; message?: string };
}

interface GraphSend {
  messages?: { id?: string }[];
}

export function createWhatsAppAdapter(
  cfg: WhatsAppConfig,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): ChannelAdapter {
  return {
    channel: 'whatsapp',
    async send(row: OutboxRow) {
      if (!isWhatsAppTemplateKey(row.templateKey)) throw new ChannelError('permanent', 'unknown_template');
      const template = WHATSAPP_TEMPLATES[row.templateKey];
      const to = row.recipient ? toWhatsAppNumber(row.recipient) : null;
      if (!to) throw new ChannelError('permanent', 'bad_recipient');
      const values: string[] = [];
      for (const key of template.params) {
        const raw = row.payload[key];
        const value = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw : '';
        if (whatsAppParamProblem(value)) throw new ChannelError('permanent', `bad_param_${key}`);
        values.push(value);
      }
      const components: unknown[] = [
        { type: 'body', parameters: values.map((text) => ({ type: 'text', text })) },
      ];
      if ('urlParam' in template) {
        const rawSuffix = row.payload[template.urlParam];
        const suffix = typeof rawSuffix === 'string' ? rawSuffix : '';
        if (whatsAppParamProblem(suffix)) throw new ChannelError('permanent', 'bad_url_param');
        components.push({
          type: 'button',
          sub_type: 'url',
          index: '0',
          parameters: [{ type: 'text', text: suffix }],
        });
      }

      return sendWhatsAppTemplate(cfg, { to, name: template.name, locale: row.locale, components }, opts);
    },
  };
}

/**
 * One template message through the Graph API (shared by the outbox adapter and the ops alert sender). Throws a
 * `ChannelError` with Meta's error code only; the response body (which can echo the number) is never returned or logged.
 */
export async function sendWhatsAppTemplate(
  cfg: Pick<WhatsAppConfig, 'phoneNumberId' | 'accessToken' | 'apiVersion'>,
  msg: { to: string; name: string; locale: string; components: unknown[] },
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<{ providerId: string }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const url = `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`;
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${cfg.accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: msg.to,
        type: 'template',
        template: { name: msg.name, language: { code: msg.locale }, components: msg.components },
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
    });
  } catch {
    throw new ChannelError('retry', 'network');
  }
  const body = (await res.json().catch(() => ({}))) as GraphError & GraphSend;
  if (!res.ok) {
    const code = body.error?.code;
    throw new ChannelError(classifyWhatsAppError(code, res.status), `meta_${String(code ?? res.status)}`);
  }
  const id = body.messages?.[0]?.id;
  if (!id) throw new ChannelError('retry', 'meta_no_id');
  return { providerId: id };
}

/** Sends one free-form text (WhatsApp AI auto-reply). Text only: this path can never send a template. */
/** A link button under the text (WhatsApp `cta_url`, founder 2026-12-07): ≤ 20 characters, a mechdost.com address. */
export interface WhatsAppLinkButton {
  label: string;
  url: string;
}
export type WhatsAppTextSender = (
  to: string,
  body: string,
  button?: WhatsAppLinkButton,
  /** Show the link preview of the first address in the text (a product page's photo card, 2026-12-07). */
  preview?: boolean,
) => Promise<{ providerId: string }>;

/** WhatsApp's limit for the body of an interactive message; longer text goes as plain text without the button. */
const WA_INTERACTIVE_BODY_MAX = 1024;

/**
 * A free-form text message inside the 24-hour customer service window (spec 18 "WhatsApp channel", 2026-12-06).
 * `preview_url: false` so a link never pulls a page preview. Meta's outside-window error (131047) and other permanent
 * codes come back as `ChannelError('permanent' | 'later')`; the caller never retries a send (at most once).
 */
export function createWhatsAppTextSender(
  cfg: Pick<WhatsAppConfig, 'phoneNumberId' | 'accessToken' | 'apiVersion'>,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): WhatsAppTextSender {
  return async (to, body, button, preview) => {
    const fetchImpl = opts.fetchImpl ?? fetch;
    const digits = to.replace(/^\+/u, '');
    if (!/^[1-9][0-9]{7,14}$/u.test(digits)) throw new ChannelError('permanent', 'bad_recipient');
    let res: Response;
    try {
      res = await fetchImpl(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`, {
        method: 'POST',
        headers: { authorization: `Bearer ${cfg.accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: digits,
          ...(button && body.length <= WA_INTERACTIVE_BODY_MAX
            ? {
                type: 'interactive',
                interactive: {
                  type: 'cta_url',
                  body: { text: body },
                  action: { name: 'cta_url', parameters: { display_text: button.label, url: button.url } },
                },
              }
            : { type: 'text', text: { body: body.slice(0, 4096), preview_url: preview === true } }),
        }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
      });
    } catch {
      throw new ChannelError('retry', 'network');
    }
    const json = (await res.json().catch(() => ({}))) as GraphError & GraphSend;
    if (!res.ok) {
      const code = json.error?.code;
      throw new ChannelError(classifyWhatsAppError(code, res.status), `meta_${String(code ?? res.status)}`);
    }
    const id = json.messages?.[0]?.id;
    if (!id) throw new ChannelError('retry', 'meta_no_id');
    return { providerId: id };
  };
}
