import {
  WHATSAPP_TEMPLATES,
  classifyWhatsAppError,
  isWhatsAppTemplateKey,
  toWhatsAppNumber,
  whatsAppParamProblem,
  whatsAppTemplateLanguages,
  whatsAppTemplateOver,
} from '@mechdost/shared/whatsapp';
import {
  WA_BUTTON_LABEL_MAX,
  WA_HEADER_TEXT_MAX,
  WA_INTERACTIVE_BODY_MAX,
  WA_LIST_BUTTON_MAX,
  WA_LIST_DESCRIPTION_MAX,
  WA_LIST_ID_MAX,
  WA_LIST_ROWS_MAX,
  WA_LIST_SECTION_MAX,
  WA_LIST_TITLE_MAX,
  clipWaText,
} from '@mechdost/shared/whatsapp-autoreply';
import type { OutboxRow } from '@mechdost/db/repo';
import {
  STAFF_WA_HELD_PHOTO_EVENT,
  STAFF_WA_USTAAD_EVENT,
  type StaffWaActionName,
} from '@mechdost/shared/staff-wa';
import { campaignImageUrl, campaignTemplate } from '@mechdost/shared/whatsapp-campaign';
import { isWelcomeImageVariant, welcomeImageUrl } from '@mechdost/shared/whatsapp-welcome-image';
import { ChannelError, type ChannelAdapter } from './dispatcher';
import { log } from '../logger';
import type { HeldPhotoSource } from './held-photo';
import { signStaffWaToken } from './staff-wa-token';

/**
 * Meta WhatsApp Cloud API, called directly (decision 2026-11-02: cheapest, no provider markup).
 * POST https://graph.facebook.com/{version}/{phone-number-id}/messages with a System User token (Secret Manager).
 * Only approved templates are sent from here; free-form replies inside the 24 h window come with the ticket bridge.
 */
export interface WhatsAppConfig {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
  /** Signs the staff alert buttons (`WA_ACTION_SECRET`); null = those alerts cannot be sent. */
  actionSecret?: string | null;
}

interface GraphError {
  error?: { code?: number; error_subcode?: number; message?: string };
}

interface GraphSend {
  messages?: { id?: string }[];
}

export function createWhatsAppAdapter(
  cfg: WhatsAppConfig,
  opts: {
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    /** The photo of a held-post alert; null = no media store here, so those alerts go as text. */
    heldPhoto?: HeldPhotoSource | null;
  } = {},
): ChannelAdapter {
  return {
    channel: 'whatsapp',
    async send(row: OutboxRow) {
      if (row.templateKey === STAFF_WA_HELD_PHOTO_EVENT)
        return sendHeldPhotoAlert(row, opts.heldPhoto ?? null, sendTemplate);
      return sendTemplate(row);
    },
  };

  async function sendTemplate(row: OutboxRow, providerImageId?: string): Promise<{ providerId: string }> {
    if (!isWhatsAppTemplateKey(row.templateKey)) throw new ChannelError('permanent', 'unknown_template');
    const template = WHATSAPP_TEMPLATES[row.templateKey];
    // An offer that ended while the message waited is never announced.
    if (whatsAppTemplateOver(row.templateKey, new Date()))
      throw new ChannelError('permanent', 'template_over');
    // A template that Meta knows in one language only is never tried in the other.
    if (!whatsAppTemplateLanguages(row.templateKey).includes(row.locale === 'hi' ? 'hi' : 'en'))
      throw new ChannelError('permanent', 'template_language');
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
    // Picture welcomes (2026-12-17): an image header by https link. The queue names the picture (`payload.image`); the reader's
    // language picks the file. A missing or unknown name is refused for good: never a message sent without its picture.
    if (providerImageId !== undefined) {
      components.unshift({
        type: 'header',
        parameters: [{ type: 'image', image: { id: providerImageId } }],
      });
    } else if ('header' in template) {
      const link = headerImageLink(row);
      if (link === null) throw new ChannelError('permanent', 'bad_image');
      components.unshift({ type: 'header', parameters: [{ type: 'image', image: { link } }] });
    }
    // Staff alerts (2026-12-10): button 0 is the quick reply carrying the signed one-time action token, button 1 the View link.
    // A held Mechanic Network post (2026-12-22) has a second quick reply (Remove, its own token): the link is then button 2.
    let urlIndex = '0';
    if ('action' in template) {
      const token = staffActionPayload(cfg, template.action, row.payload);
      components.push({
        type: 'button',
        sub_type: 'quick_reply',
        index: '0',
        parameters: [{ type: 'payload', payload: token }],
      });
      urlIndex = '1';
    }
    if ('action2' in template) {
      const token = staffActionPayload(cfg, template.action2, {
        ...row.payload,
        actionNonce: row.payload.actionNonce2,
        actionExp: row.payload.actionExp2,
      });
      components.push({
        type: 'button',
        sub_type: 'quick_reply',
        index: '1',
        parameters: [{ type: 'payload', payload: token }],
      });
      urlIndex = '2';
    }
    if ('urlParam' in template) {
      const rawSuffix = row.payload[template.urlParam];
      const suffix = typeof rawSuffix === 'string' ? rawSuffix : '';
      if (whatsAppParamProblem(suffix)) throw new ChannelError('permanent', 'bad_url_param');
      components.push({
        type: 'button',
        sub_type: 'url',
        index: urlIndex,
        parameters: [{ type: 'text', text: suffix }],
      });
    }

    return sendWhatsAppTemplate(cfg, { to, name: template.name, locale: row.locale, components }, opts);
  }
}

/**
 * The picture of a template with an image header: a campaign goes out with its own and no other (a row that names another picture is
 * a mistake of whoever queued it), a welcome with the one the queue named. null = refuse.
 */
function headerImageLink(row: OutboxRow): string | null {
  const locale = row.locale === 'hi' ? 'hi' : 'en';
  const named = row.payload.image;
  const campaign = campaignTemplate(row.templateKey);
  if (campaign) {
    const { image } = campaign;
    return image && (named === undefined || named === image) ? campaignImageUrl(image, locale) : null;
  }
  return isWelcomeImageVariant(named) ? welcomeImageUrl(named, locale) : null;
}

/**
 * Meta codes that mean "this photo template or this picture cannot be used", not "this person cannot be reached": template
 * missing, paused, disabled or not matching its parameters (1320xx), and media or parameter problems. The words go instead.
 */
const PHOTO_REFUSED = new Set(
  [
    100, 131_008, 131_009, 131_051, 131_052, 131_053, 132_000, 132_001, 132_005, 132_007, 132_012, 132_015,
    132_016,
  ].map((code) => `meta_${String(code)}`),
);

/**
 * A held post with a photo (founder 2026-12-22): the photo template when the picture is ready, else the text template with the
 * same words and buttons, once. What the person was really shown is recorded only after Meta took the photo message, so
 * their Publish button never counts on a picture that did not arrive.
 */
async function sendHeldPhotoAlert(
  row: OutboxRow,
  source: HeldPhotoSource | null,
  send: (row: OutboxRow, providerImageId?: string) => Promise<{ providerId: string }>,
): Promise<{ providerId: string }> {
  const { actionEntity, actionVersion, actionNonce } = row.payload;
  const photo = source
    ? await source.prepare({ reportId: String(actionEntity), version: Number(actionVersion) })
    : null;
  if (source && photo) {
    try {
      const sent = await send(row, photo.providerMediaId);
      await source.shown({ nonce: String(actionNonce), mediaId: photo.mediaId });
      return sent;
    } catch (error) {
      if (!(error instanceof ChannelError) || !PHOTO_REFUSED.has(error.code)) throw error;
      log('warn', 'staff_wa_photo_fallback', { code: error.code });
    }
  }
  return send({ ...row, templateKey: STAFF_WA_USTAAD_EVENT.held_post });
}

/**
 * The signed button token of a staff alert, from the fields the queue wrote into the payload. Refuses (permanently, so the
 * row is marked failed and nothing is retried) when `WA_ACTION_SECRET` is not set: a button is never sent unsigned.
 */
function staffActionPayload(
  cfg: WhatsAppConfig,
  action: StaffWaActionName,
  payload: Record<string, unknown>,
): string {
  if (!cfg.actionSecret) throw new ChannelError('permanent', 'action_secret_missing');
  const shop = payload.actionShop;
  try {
    return signStaffWaToken(cfg.actionSecret, {
      action,
      entityId: String(payload.actionEntity),
      version: Number(payload.actionVersion),
      shopId: typeof shop === 'string' && shop !== '-' ? shop : null,
      nonce: String(payload.actionNonce),
      exp: Number(payload.actionExp),
    });
  } catch {
    throw new ChannelError('permanent', 'bad_action_payload');
  }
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
    throw new ChannelError(
      classifyWhatsAppError(code, res.status),
      `meta_${String(code ?? res.status)}`,
      res.status,
    );
  }
  const id = body.messages?.[0]?.id;
  if (!id) throw new ChannelError('retry', 'meta_no_id');
  return { providerId: id };
}

/** A link button under the text (WhatsApp `cta_url`, founder 2026-12-07): ≤ 20 characters, a mechdost.com address. */
export interface WhatsAppLinkButton {
  label: string;
  url: string;
  /**
   * The card's header (founder 2026-12-09): the product photo by https link (JPEG or PNG: Meta takes nothing else), or a
   * short text when there is no photo. A header that does not pass the checks below is left out, never sent.
   */
  header?: { image: string } | { text: string };
}
/** One row of a list message: `id` is our `p:<slug>` code (echoed back by WhatsApp when tapped). */
export interface WhatsAppListRow {
  id: string;
  title: string;
  description: string;
}
/** A list message (founder 2026-12-07): a button that opens one section of up to 10 rows. */
export interface WhatsAppListMessage {
  button: string;
  section: string;
  rows: WhatsAppListRow[];
}
/** Sends one free-form message (WhatsApp AI auto-reply): text, optionally with a link button or a list. Never a template. */
export type WhatsAppTextSender = (
  to: string,
  body: string,
  extra?: WhatsAppLinkButton | WhatsAppListMessage,
  /** Show the link preview of the first address in the text (a product page's photo card, 2026-12-07). */
  preview?: boolean,
) => Promise<{ providerId: string }>;

/** The Graph API header of a link button: an https image link, or a text cut to Meta's 60; else none. */
function linkHeader(h: WhatsAppLinkButton['header']): Record<string, unknown> | null {
  if (!h) return null;
  if ('image' in h)
    return /^https:\/\/[^\s]{1,1900}$/u.test(h.image) ? { type: 'image', image: { link: h.image } } : null;
  const text = clipWaText(h.text.replace(/\s+/gu, ' '), WA_HEADER_TEXT_MAX);
  return text ? { type: 'text', text } : null;
}

const isList = (x: WhatsAppLinkButton | WhatsAppListMessage): x is WhatsAppListMessage => 'rows' in x;

/** The Graph API message for a text, a `cta_url` button or a `list`, with Meta's limits enforced here too. */
export function whatsAppMessage(
  body: string,
  extra?: WhatsAppLinkButton | WhatsAppListMessage,
  preview = false,
): Record<string, unknown> {
  const rows = extra && isList(extra) ? extra.rows.slice(0, WA_LIST_ROWS_MAX) : [];
  if (extra && body.length <= WA_INTERACTIVE_BODY_MAX && (!isList(extra) || rows.length > 0)) {
    if (!isList(extra)) {
      const header = linkHeader(extra.header);
      return {
        type: 'interactive',
        interactive: {
          type: 'cta_url',
          ...(header ? { header } : {}),
          body: { text: body },
          action: {
            name: 'cta_url',
            parameters: { display_text: clipWaText(extra.label, WA_BUTTON_LABEL_MAX), url: extra.url },
          },
        },
      };
    }
    return {
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: body },
        action: {
          button: clipWaText(extra.button, WA_LIST_BUTTON_MAX),
          sections: [
            {
              title: clipWaText(extra.section, WA_LIST_SECTION_MAX),
              rows: rows.map((r) => {
                const description = clipWaText(r.description, WA_LIST_DESCRIPTION_MAX);
                return {
                  id: r.id.slice(0, WA_LIST_ID_MAX),
                  title: clipWaText(r.title, WA_LIST_TITLE_MAX),
                  ...(description ? { description } : {}),
                };
              }),
            },
          ],
        },
      },
    };
  }
  // Plain text: a list's rows follow as lines (they have no address; the reply job adds product links itself).
  const lines = rows.map((r) => `• ${r.title}${r.description ? ` (${r.description})` : ''}`);
  const text = lines.length ? `${body}\n\n${lines.join('\n')}` : body;
  return { type: 'text', text: { body: text.slice(0, 4096), preview_url: preview && lines.length === 0 } };
}

/**
 * Read receipt + typing indicator for an inbound message (founder 2026-12-08). Meta shows "typing…" for up to 25 s or
 * until our reply arrives. Short timeout; the caller never waits on it. Errors come back as `ChannelError`, token-free.
 */
export function createWhatsAppTypingIndicator(
  cfg: Pick<WhatsAppConfig, 'phoneNumberId' | 'accessToken' | 'apiVersion'>,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): (messageId: string) => Promise<void> {
  return async (messageId) => {
    if (!/^[A-Za-z0-9._=:+/-]{8,200}$/u.test(messageId))
      throw new ChannelError('permanent', 'bad_message_id');
    let res: Response;
    try {
      res = await (opts.fetchImpl ?? fetch)(
        `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: { authorization: `Bearer ${cfg.accessToken}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            status: 'read',
            message_id: messageId,
            typing_indicator: { type: 'text' },
          }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 3000),
        },
      );
    } catch {
      throw new ChannelError('retry', 'network');
    }
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as GraphError;
      const code = json.error?.code;
      throw new ChannelError(classifyWhatsAppError(code, res.status), `meta_${String(code ?? res.status)}`);
    }
  };
}

/**
 * A free-form text message inside the 24-hour customer service window (spec 18 "WhatsApp channel", 2026-12-06).
 * `preview_url: false` so a link never pulls a page preview. Meta's outside-window error (131047) and other permanent
 * codes come back as `ChannelError('permanent' | 'later')`; the caller never retries a send (at most once).
 */
export function createWhatsAppTextSender(
  cfg: Pick<WhatsAppConfig, 'phoneNumberId' | 'accessToken' | 'apiVersion'>,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): WhatsAppTextSender {
  return async (to, body, extra, preview) => {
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
          ...whatsAppMessage(body, extra, preview === true),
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
