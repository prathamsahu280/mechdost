import { createHash } from 'node:crypto';
import {
  claimWhatsAppAiReply,
  finishWhatsAppAiReply,
  markWhatsAppAiSending,
  recordServerEvent,
  mediaPromptSentSince,
  recoverStaleWhatsAppAiReplies,
  whatsAppAiRepliesDue,
  retryWhatsAppAiReply,
  whatsAppAutoReplyGate,
  whatsAppConversation,
  type ClaimedWaReply,
  type Tx,
} from '@mechdost/db/repo';
import { detectReplyStyle, type ReplyStyle } from '@mechdost/shared/assistant';
import { alreadyInvited, salesAllowed } from '@mechdost/shared/assistant-sales';
import {
  WA_CONVERSATION_MS,
  WA_SERVICE_WINDOW_MS,
  WA_MEDIA_PROMPT_GAP_MS,
  insideServiceWindow,
  parseWaPickId,
  type WaAiOutcome,
} from '@mechdost/shared/whatsapp-autoreply';
import { log, safeError } from '../logger';
import { ChannelError } from '../notify/dispatcher';
import type { WhatsAppLinkButton, WhatsAppListMessage, WhatsAppTextSender } from '../notify/whatsapp';
import { RateLimitUnavailable, type RateLimiter, type RateRule } from '../rate-limit/limiter';
import { answerQuestion, fixedText, mentionsSupport, type AnswerTurn } from './answer';
import type { AssistantModel } from './provider';
import type { AssistantRuntime } from './runtime';
import { signupLine, withSignupLine } from './sales';
import type { AssistantData } from './tools';
import {
  buildWhatsAppReply,
  formatWhatsAppPick,
  formatWhatsAppReply,
  productListRows,
  waPhotoUrl,
} from './whatsapp-format';

/**
 * The WhatsApp AI reply job (spec 18 "WhatsApp channel", founder 2026-12-06), run by the worker every few seconds.
 * The webhook only stores the signed, deduplicated message; the ticket bridge routes it; this job answers it, never
 * inside the webhook request. Per job: re-check the admin switch and test list → Meta's 24-hour window → the "agent"
 * acknowledgement or the "please type" reply → the per-number rate limit → the shared assistant pipeline (FAQ, caps,
 * model, page links, question log with channel `whatsapp`) → one free-form text (never a template) → finish. Any hand-off
 * pauses AI on the thread and hands the message to the existing support-ticket flow. No transaction or row lock is held
 * across the model or Meta call; the `sending` marker makes the send at most once.
 */
export interface WhatsAppAutoReplyDeps {
  db: Tx;
  model: AssistantModel;
  runtime: AssistantRuntime;
  data: AssistantData;
  limiter: RateLimiter;
  send: WhatsAppTextSender;
  /**
   * Marks the customer's message read and shows "typing…" (founder 2026-12-08: replies should feel faster). Best effort:
   * fired without waiting, so a slow or refused call never delays or blocks the answer. Absent in tests that do not care.
   */
  typing?: (messageId: string) => Promise<void>;
  /** Public site origin for links (`WEB_BASE_URL`, e.g. https://mechdost.com). */
  siteOrigin: string;
  /** Public https address of the API (`PUBLIC_API_URL`): where WhatsApp fetches a product card's photo. Null = text header. */
  apiOrigin?: string | null;
  now?: () => Date;
}

/** Per WhatsApp number: 20 messages per 10 minutes reach the assistant (the web chat's per-IP rule); more go to support. */
export const WA_NUMBER_RATE: RateRule = { name: 'assistant_wa_number', limit: 20, windowSeconds: 600 };

/** Counter key for a number: hashed, never the number itself. */
export const waNumberKey = (phone: string) =>
  `wa:${createHash('sha256').update(phone).digest('hex').slice(0, 32)}`;

export async function runWhatsAppAutoReplies(
  deps: WhatsAppAutoReplyDeps,
  opts: { max?: number } = {},
): Promise<{ handled: number; retried: number; failed: number }> {
  const clock = deps.now ?? (() => new Date());
  // Egress (2026-12-08): an idle run is one plain read instead of the stale read + a claim transaction.
  if (!(await whatsAppAiRepliesDue(deps.db, clock()))) return { handled: 0, retried: 0, failed: 0 };
  const stale = await recoverStaleWhatsAppAiReplies(deps.db, clock());
  let handled = 0;
  for (let i = 0; i < (opts.max ?? 20); i += 1) {
    const job = await claimWhatsAppAiReply(deps.db, clock());
    if (!job) break;
    await handleOne(deps, job, clock());
    handled += 1;
  }
  return { handled, ...stale };
}

async function handleOne(deps: WhatsAppAutoReplyDeps, job: ClaimedWaReply, now: Date): Promise<void> {
  // Step timing (live 2026-12-07: every reply hung with no error): which step a stuck reply stopped at.
  const t0 = Date.now();
  const step = (name: string) => {
    log('info', 'wa_reply_step', { jobId: job.id, step: name, ms: Date.now() - t0 });
  };
  step('claimed');
  // A tapped product row ("p:<slug>", founder 2026-12-07) carries no words: its reply follows the account language.
  const pickSlug = job.kind === 'text' ? parseWaPickId(job.question?.trim() ?? '') : null;
  const style: ReplyStyle = pickSlug ? job.language : detectReplyStyle(job.question ?? '', job.language);
  // The "agent" message is already in a ticket: never hand it over a second time.
  let handBack = job.kind !== 'handoff_ack';
  const finish = (x: Omit<Parameters<typeof finishWhatsAppAiReply>[1], 'id' | 'now'>) =>
    finishWhatsAppAiReply(deps.db, { id: job.id, now, ...x });
  const skip = (outcome: WaAiOutcome, release = handBack) =>
    finish({ status: 'skipped', outcome, release, style });

  // Sales mode (founder 2026-12-14): what this reply carried, recorded as server events once it is sent.
  const sold = { invited: false, products: [] as string[] };
  const recordSales = async () => {
    try {
      if (sold.invited)
        await recordServerEvent(deps.db, 'assistant_signup_invited', { props: { channel: 'whatsapp' } });
      if (sold.products.length > 0)
        await recordServerEvent(deps.db, 'assistant_products_suggested', {
          userId: job.userId,
          props: { channel: 'whatsapp', count: sold.products.length, slugs: sold.products.slice(0, 10) },
        });
    } catch (err) {
      log('warn', 'assistant_sales_event_failed', { jobId: job.id, ...safeError(err) });
    }
  };

  const send = async (
    body: string,
    outcome: WaAiOutcome,
    extra: Pick<Parameters<typeof finishWhatsAppAiReply>[1], 'pause' | 'release' | 'tools' | 'format'>,
    interactive?: WhatsAppLinkButton | WhatsAppListMessage,
    preview?: boolean,
  ) => {
    step('answered');
    if (!(await markWhatsAppAiSending(deps.db, job.id))) return;
    try {
      const { providerId } = await deps.send(job.phone, body, interactive, preview);
      step('sent');
      await finish({ status: 'sent', outcome, reply: body, providerId, style, ...extra });
      await recordSales();
    } catch (err) {
      // Never retried: Meta may have delivered it. A person answers instead.
      const code = err instanceof ChannelError ? err.code : 'send_error';
      log('warn', 'whatsapp_ai_send_failed', { jobId: job.id, code });
      await finish({ status: 'failed', outcome: 'send_failed', error: code, style, release: handBack });
    }
  };

  try {
    const gate = await whatsAppAutoReplyGate(deps.db, job.phone);
    step('gate');
    // Tickets off (founder 2026-12-07): nothing is handed back to a ticket and nothing pauses the AI.
    if (!gate.tickets) handBack = false;
    const handoffText = fixedText(style, gate.tickets ? 'srv_wa_handoff' : 'srv_wa_no_agent');
    if (!gate.on || !gate.allowed) {
      await skip('switch_off');
      return;
    }
    if (!insideServiceWindow(job.inboundAt, now)) {
      await skip('window_closed');
      return;
    }
    // Answering it: blue ticks and "typing…" at once, while the assistant works (never awaited).
    if (deps.typing) {
      deps.typing(job.eventId.replace(/^wa:/u, '')).catch((err: unknown) => {
        log('info', 'whatsapp_typing_failed', {
          jobId: job.id,
          code: err instanceof ChannelError ? err.code : 'error',
        });
      });
      step('typing');
    }

    if (job.kind === 'handoff_ack') {
      await send(handoffText, 'handoff_ack', { release: false });
      return;
    }

    if (job.kind === 'media') {
      const since = new Date(now.getTime() - WA_MEDIA_PROMPT_GAP_MS);
      if (await mediaPromptSentSince(deps.db, job.threadId, since)) await skip('media_throttled', false);
      else await send(fixedText(style, 'srv_wa_media'), 'media_prompt', { release: false });
      return;
    }

    let question = job.question?.trim() ?? '';
    if (question === '') {
      await skip('error');
      return;
    }
    const key = waNumberKey(job.phone);
    let allowed: boolean;
    try {
      allowed = (await deps.limiter.hit({ ...WA_NUMBER_RATE, failClosed: true }, key)).allowed;
    } catch (err) {
      if (!(err instanceof RateLimitUnavailable)) throw err;
      allowed = false;
    }
    if (!allowed) {
      await skip('rate_limited');
      return;
    }

    if (pickSlug) {
      // Only our own row id reaches here (checked by the webhook and again now); the product is read by slug, never
      // by the model. Gone or hidden → the normal answer path with the product's words.
      const detail = deps.data.productDetail ? await deps.data.productDetail(pickSlug, job.language) : null;
      if (detail) {
        const pick = formatWhatsAppPick(detail, style, deps.siteOrigin, {
          photoUrl: waPhotoUrl(detail.photoId, deps.apiOrigin),
        });
        await send(pick.body, 'answer', { release: false, tools: 0, format: 'pick' }, pick.button);
        return;
      }
      question = pickSlug.replace(/-/gu, ' ');
    }

    const history = await whatsAppConversation(deps.db, {
      threadId: job.threadId,
      excludeId: job.id,
      since: new Date(now.getTime() - WA_CONVERSATION_MS),
    });
    step('history');
    const turns: AnswerTurn[] = [
      ...history.flatMap((h): AnswerTurn[] => [
        // An earlier tapped row is shown to the model as the product's words, not our row code.
        { role: 'user', text: parseWaPickId(h.question)?.replace(/-/gu, ' ') ?? h.question },
        { role: 'assistant', text: h.reply },
      ]),
      { role: 'user', text: question },
    ];
    // Sales mode: the whole 24-hour conversation decides whether promotion is allowed (one "no" or a complaint ends it)
    // and whether the sign-up invite went already; only a number with no account is ever invited.
    let sales: 'on' | 'paused' | undefined;
    let invite: string | null = null;
    if ((await deps.runtime.settings()).salesMode) {
      const day = await whatsAppConversation(deps.db, {
        threadId: job.threadId,
        excludeId: job.id,
        since: new Date(now.getTime() - WA_SERVICE_WINDOW_MS),
      });
      sales = salesAllowed(
        question,
        day.map((h) => h.question),
      )
        ? 'on'
        : 'paused';
      if (sales === 'on' && job.userId === null && !alreadyInvited(day.map((h) => h.reply)))
        invite = signupLine(style, deps.siteOrigin, style === 'hi' ? 'hi' : job.language);
    }
    const r = await answerQuestion(
      { model: deps.model, runtime: deps.runtime, data: deps.data, limiter: deps.limiter },
      {
        channel: 'whatsapp',
        onStep: step,
        turns,
        locale: style === 'hi' ? 'hi' : job.language,
        pincode: null,
        userId: job.userId,
        dailyKey: job.userId ?? key,
        partnerRoles: [],
        navRoles: job.userId ? ['customer'] : [],
        requestId: job.id,
        ...(sales ? { sales } : {}),
      },
    );
    if (r.handoff) {
      // The model's own words when it answered (it was told to say a person will reply here); if it pointed to the
      // support number instead (this very chat), the fixed "passed to the team" line follows. Else the fixed text.
      const handedOver = handoffText;
      const answer = formatWhatsAppReply(r, deps.siteOrigin);
      // Tickets off: no promise of a reply in the chat; the model's answer (if any) plus the "call us" line.
      const body = !gate.tickets
        ? r.kind === 'answer'
          ? `${answer}\n\n${handedOver}`
          : handedOver
        : r.kind === 'answer'
          ? mentionsSupport(r.reply)
            ? `${answer}\n\n${handedOver}`
            : answer
          : handedOver;
      await send(body, r.kind === 'capped' ? 'capped' : 'handoff', {
        ...(gate.tickets && gate.pauseHours > 0
          ? { pause: { reason: r.kind === 'capped' ? 'capped' : 'assistant', hours: gate.pauseHours } }
          : {}),
        release: gate.tickets,
        tools: r.tools.length,
      });
      return;
    }
    // 2+ products → a list message; one product → its link preview card; else a page as a tappable button
    // (founder 2026-12-07). WhatsApp cannot show two of these in one message.
    const out = buildWhatsAppReply(r, style, deps.siteOrigin);
    // The invite and the product suggestion only follow a real answer (hand-offs returned above): never a cap, order lookup or paused sales.
    const selling = sales === 'on' && (r.kind === 'answer' || r.kind === 'faq');
    const orderLookup = r.tools.some((t) => t === 'my_orders' || t === 'my_service_requests');
    const addInvite = (body: string, interactive: boolean): string => {
      if (!selling || orderLookup || !invite) return body;
      const joined = withSignupLine(body, invite, interactive);
      if (joined === null) return body;
      sold.invited = true;
      return joined;
    };
    if (selling && !orderLookup)
      sold.products = productListRows(r.cards).flatMap((row) => parseWaPickId(row.id) ?? []);
    // Exactly one product: the same photo card as a tapped list row, with the model's sentence as its intro
    // (founder 2026-12-09). No detail (gone, hidden) keeps the plain "View product" button.
    const only = productListRows(r.cards);
    const onlySlug = only.length === 1 ? parseWaPickId(only[0]?.id ?? '') : null;
    const detail =
      onlySlug && deps.data.productDetail ? await deps.data.productDetail(onlySlug, job.language) : null;
    if (detail && out.kind === 'text' && out.extra && 'label' in out.extra) {
      const card = formatWhatsAppPick(detail, style, deps.siteOrigin, {
        photoUrl: waPhotoUrl(detail.photoId, deps.apiOrigin),
        intro: r.reply,
      });
      await send(
        addInvite(card.body, true),
        'answer',
        { release: false, tools: r.tools.length, format: 'pick' },
        card.button,
      );
      return;
    }
    await send(
      addInvite(out.body, out.extra !== undefined),
      r.kind === 'faq' ? 'faq' : 'answer',
      { release: false, tools: r.tools.length, format: out.kind },
      out.extra,
      out.preview,
    );
  } catch (err) {
    log('error', 'whatsapp_ai_reply_failed', { jobId: job.id, ...safeError(err) });
    await retryWhatsAppAiReply(deps.db, {
      id: job.id,
      attempts: job.attempts,
      error: err instanceof Error ? err.name.slice(0, 60) : 'error',
      now,
    });
  }
}
