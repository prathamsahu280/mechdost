import type { WhatsAppConfig } from './whatsapp';

/**
 * The link that opens our own WhatsApp chat, for a text that says "send it to us on WhatsApp" (review 2026-12-25: an email named
 * the chat and gave no number). The number is the one we send from, asked from Meta with the sender's own phone number id and
 * token, so the two can never differ and no number is written down here. Kept for a day; after a failure asked again in ten
 * minutes. Null: WhatsApp is off, or Meta did not answer (the texts then name the website only).
 */
const FRESH_MS = 86_400_000;
const RETRY_MS = 600_000;

export type ChatLink = () => Promise<string | null>;

export function chatLinkReader(
  cfg: Pick<WhatsAppConfig, 'phoneNumberId' | 'accessToken' | 'apiVersion'> | null,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
  now: () => number = Date.now,
): ChatLink {
  let kept: { link: string | null; until: number } | null = null;
  return async () => {
    if (!cfg) return null;
    if (kept && now() < kept.until) return kept.link;
    let link: string | null = null;
    try {
      const res = await fetchImpl(
        `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}?fields=display_phone_number`,
        { headers: { authorization: `Bearer ${cfg.accessToken}` }, signal: AbortSignal.timeout(3000) },
      );
      const said = res.ok ? ((await res.json()) as { display_phone_number?: unknown }) : {};
      const digits =
        typeof said.display_phone_number === 'string' ? said.display_phone_number.replace(/\D/g, '') : '';
      if (/^[1-9][0-9]{9,14}$/.test(digits)) link = `https://wa.me/${digits}`;
    } catch {
      // Not reachable: the texts name the website.
    }
    // A number we knew stays better than none while Meta does not answer.
    link ??= kept?.link ?? null;
    kept = { link, until: now() + (link ? FRESH_MS : RETRY_MS) };
    return link;
  };
}
