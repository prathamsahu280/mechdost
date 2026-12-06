import type { AssistantCard, AssistantReplyKind, AssistantTool } from '@mechdost/shared/assistant';
import { SIGNED_IN_HINT } from '@/lib/signed-in-hint';
import { detectIntent, type Intent } from './intents';
import { isSitePath, parsePageLinks, type ReplyPageLink } from './reply-links';

export interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface AssistantReply {
  /** Drives the follow-up action link of the built-in answers (shop, workshops, bulk quote …); detected locally. */
  intent: Intent;
  /** Text from the API (free FAQ answer, model answer or hand-off); absent = the widget shows its built-in answer. */
  text?: string;
  /** Who answered: the API's kind, or `static` (built-in answers while the API is off or unreachable). */
  source: AssistantReplyKind | 'static';
  style?: 'en' | 'hi' | 'hinglish';
  /** Show the "Contact support on WhatsApp" button. */
  handoff?: boolean;
  tools?: AssistantTool[];
  cards?: AssistantCard[];
  link?: { href: string; label: string } | null;
  /** Pages named in the text (linked in place) and "Open {page}" requests (spec 18, 2026-12-06). */
  links?: ReplyPageLink[];
  /** For thumbs up/down (null when the API logged nothing). */
  id?: string | null;
  /** The API could not be reached for this message (the panel offers "Try again"). */
  failed?: boolean;
}

/**
 * How the widget gets answers. `staticTransport`: keyword intents → translated built-in answers, no network. The API
 * transport calls `POST /v1/assistant/messages` (free FAQ answers first, then the model with read-only tools; the key
 * stays on the server) and falls back to the built-in answers when the API is off (503) or unreachable.
 */
export interface AssistantTransport {
  reply(history: readonly ChatMessage[]): Promise<AssistantReply>;
  vote?(id: string, vote: 1 | -1): Promise<void>;
}

export const staticTransport: AssistantTransport = {
  reply(history) {
    const last = [...history].reverse().find((m) => m.role === 'user');
    return Promise.resolve({ intent: last ? detectIntent(last.text) : 'fallback', source: 'static' });
  },
};

const MAX_TURNS = 20;
const MAX_TEXT = 500;
const TIMEOUT_MS = 20_000;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const KINDS: readonly string[] = ['faq', 'answer', 'handoff', 'capped'];

/** Reads the API answer defensively (never trusts its shape). */
export function parseAnswer(body: unknown): Omit<AssistantReply, 'intent'> | null {
  if (!isRecord(body) || typeof body.reply !== 'string' || !body.reply.trim()) return null;
  const kind =
    typeof body.kind === 'string' && KINDS.includes(body.kind) ? (body.kind as AssistantReplyKind) : 'answer';
  const cards = Array.isArray(body.cards)
    ? body.cards.filter(
        (c): c is AssistantCard =>
          isRecord(c) && typeof c.title === 'string' && typeof c.href === 'string' && isSitePath(c.href),
      )
    : [];
  const link =
    isRecord(body.link) &&
    typeof body.link.href === 'string' &&
    isSitePath(body.link.href) &&
    typeof body.link.label === 'string'
      ? { href: body.link.href, label: body.link.label }
      : null;
  return {
    text: body.reply.trim(),
    source: kind,
    style: body.style === 'hi' || body.style === 'hinglish' ? body.style : 'en',
    handoff: body.handoff === true,
    tools: Array.isArray(body.tools)
      ? (body.tools.filter((t) => typeof t === 'string') as AssistantTool[])
      : [],
    cards: cards.slice(0, 5),
    link,
    links: parsePageLinks(body.links),
    id: typeof body.id === 'string' ? body.id : null,
  };
}

const signedInHere = () =>
  typeof document !== 'undefined' && document.cookie.split('; ').includes(`${SIGNED_IN_HINT}=1`);

/**
 * HTTP transport (spec 18): `POST {apiUrl}/v1/assistant/messages`. Signed-in people send their ID token (their own
 * orders and context); Firebase is only loaded when the signed-in hint says someone is signed in. A 503 switches the
 * API off for the rest of the visit; other failures answer with the built-in text and `failed: true`.
 */
export function createApiTransport(apiUrl: string, locale: 'en' | 'hi'): AssistantTransport {
  let disabled = false;
  const base = apiUrl.replace(/\/$/, '');
  async function headers(): Promise<Record<string, string>> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (!signedInHere()) return h;
    try {
      const { currentIdToken } = await import('@/lib/auth/firebase-client');
      const token = await currentIdToken(locale);
      if (token) h.Authorization = `Bearer ${token}`;
    } catch {
      // Answer as a guest: the API then has no account context.
    }
    return h;
  }
  return {
    async reply(history) {
      const fallback = await staticTransport.reply(history);
      if (disabled) return fallback;
      const recent = history.slice(-MAX_TURNS);
      const firstUser = recent.findIndex((m) => m.role === 'user');
      const messages = recent
        .slice(Math.max(0, firstUser))
        .map((m) => ({ role: m.role, text: m.text.slice(0, MAX_TEXT) }));
      const controller = new AbortController();
      const timer = setTimeout(() => {
        controller.abort();
      }, TIMEOUT_MS);
      try {
        const res = await fetch(`${base}/v1/assistant/messages`, {
          method: 'POST',
          headers: await headers(),
          body: JSON.stringify({ messages, locale }),
          signal: controller.signal,
        });
        if (res.status === 503) disabled = true;
        if (!res.ok) return res.status === 503 ? fallback : { ...fallback, failed: true };
        const parsed = parseAnswer(await res.json());
        return parsed ? { intent: fallback.intent, ...parsed } : { ...fallback, failed: true };
      } catch {
        return { ...fallback, failed: true };
      } finally {
        clearTimeout(timer);
      }
    },
    async vote(id, vote) {
      try {
        await fetch(`${base}/v1/assistant/feedback`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, vote }),
        });
      } catch {
        // A lost vote is fine.
      }
    },
  };
}

/** API transport when the web app knows the API URL, static answers otherwise (local demo, tests). */
export function defaultTransport(locale: 'en' | 'hi'): AssistantTransport {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  return apiUrl ? createApiTransport(apiUrl, locale) : staticTransport;
}
