import { createHash } from 'node:crypto';
import {
  claimWhatsAppAiReply,
  finishWhatsAppAiReply,
  markWhatsAppAiSending,
  recordServerEvent,
  whatsAppRegisteredUserId,
  mediaPromptSentSince,
  saveWhatsAppHeardWords,
  firstOrderOfferRuns,
  whatsAppNumberStanding,
  whatsAppRepliesSince,
  whatsAppTemplatesSent,
  cannotOpenSent,
  unsupportedCodes,
  recoverStaleWhatsAppAiReplies,
  whatsAppAiRepliesDue,
  retryWhatsAppAiReply,
  whatsAppAutoReplyGate,
  whatsAppConversation,
  whatsAppFollowUpsOn,
  followUpsSentSince,
  createWaLinkCode,
  saveShownProduct,
  type ClaimedWaReply,
  type Tx,
} from '@mechdost/db/repo';
import { detectReplyStyle, detectThreadStyle, type ReplyStyle } from '@mechdost/shared/assistant';
import type { ServerEventProps } from '@mechdost/shared/analytics';
import { inviteTurn, salesAllowed } from '@mechdost/shared/assistant-sales';
import {
  WA_CONVERSATION_MS,
  WA_SERVICE_WINDOW_MS,
  WA_MEDIA_PROMPT_GAP_MS,
  WA_CANNOT_OPEN_DAY_MAX,
  WA_CANNOT_OPEN_GAP_MS,
  WA_CANNOT_OPEN_MEDIA_ID,
  WA_INTERACTIVE_BODY_MAX,
  WA_REPLY_MAX,
  WA_VOICE_ECHO_MAX,
  clipWaText,
  insideServiceWindow,
  isWaVoiceJob,
  wantsHumanAgent,
  parseWaPickId,
  type WaAiOutcome,
} from '@mechdost/shared/whatsapp-autoreply';
import { WA_LINK_CODE_PARAM } from '@mechdost/shared/wa-follow-up';
import { log, safeError } from '../logger';
import { ChannelError } from '../notify/dispatcher';
import type { WhatsAppLinkButton, WhatsAppListMessage, WhatsAppTextSender } from '../notify/whatsapp';
import { RateLimitUnavailable, type RateLimiter, type RateRule } from '../rate-limit/limiter';
import { answerQuestion, fixedText, mentionsSupport, type AnswerTurn } from './answer';
import type { AssistantModel } from './provider';
import type { AssistantRuntime } from './runtime';
import { cannotOpenText } from './cannot-open';
import { runPhotoLookup, type PhotoLookupDeps } from './photo-part';
import { hearVoiceNote, type VoiceNoteDeps } from './voice-note';
import { isAutoGreeting } from './auto-greeting';
import {
  asksAboutBuying,
  asksAboutJoining,
  inviteNotes,
  inviteReplyProblem,
  mayApply,
  mentionsAdda,
  readInviteAnswer,
  type InviteAnswer,
} from './invite-reply';
import {
  WA_LAST_SENT_MS,
  isCampaign,
  isMechanicInvite,
  knownTemplates,
  lastSentContext,
  type SentTemplate,
} from './last-sent';
import { looksLikeProductQuery } from './presearch';
import { whatsAppTemplateOver } from '@mechdost/shared/whatsapp';
import { asksDelivery } from './delivery';
import { resolvePin } from './customer-pin';
import { finalizeOutgoing, type OutgoingContext } from './outgoing';
import { hadMissLine, taggedWebsiteUrl, unmatchedAgentLine, unmatchedLinkLine } from './unmatched';
import { signupLine, signupReason, withSignupLine, type SignupReason } from './sales';
import type { AssistantData } from './tools';
import {
  buildWhatsAppReply,
  formatWhatsAppPick,
  formatWhatsAppReply,
  neutraliseLinkable,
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
  /**
   * Photo lookup (founder 2026-12-14; spec 18 "Photo lookup"): downloads and reads a customer's photo of a part. Absent
   * (no Anthropic key, or tests that do not need it) = a photo gets the old "please type" reply.
   */
  photo?: PhotoLookupDeps;
  /**
   * Voice notes (founder 2026-12-26; spec 18 "Voice notes"): downloads and transcribes. Absent (no Sarvam key, or tests that
   * do not need it) = a voice note gets the "please type" reply.
   */
  voice?: VoiceNoteDeps;
  /** Public site origin for links (`WEB_BASE_URL`, e.g. https://mechdost.com). */
  siteOrigin: string;
  /** Public https address of the API (`PUBLIC_API_URL`): where WhatsApp fetches a product card's photo. Null = text header. */
  apiOrigin?: string | null;
  now?: () => Date;
}

/** Per WhatsApp number: 20 messages per 10 minutes reach the assistant (the web chat's per-IP rule); more go to support. */
export const WA_NUMBER_RATE: RateRule = { name: 'assistant_wa_number', limit: 20, windowSeconds: 600 };

/** The join page of the Mechanic Network, marked as the assistant's answer to an invite (`KNOWN_LINKS`). */
const JOIN_PATH =
  '/partners/apply/mechanic?utm_source=whatsapp&utm_medium=bot&utm_campaign=mechanic-invite&utm_content=reply';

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
  let style: ReplyStyle = pickSlug ? job.language : detectReplyStyle(job.question ?? '', job.language);
  // The "agent" message is already in a ticket: never hand it over a second time.
  let handBack = job.kind !== 'handoff_ack';
  const finish = (x: Omit<Parameters<typeof finishWhatsAppAiReply>[1], 'id' | 'now'>) =>
    finishWhatsAppAiReply(deps.db, { id: job.id, now, ...x });
  const skip = (outcome: WaAiOutcome, release = handBack) =>
    finish({ status: 'skipped', outcome, release, style });

  // Registered or not, read again for every message (founder 2026-12-15): someone who registers in the middle of a
  // conversation is treated as registered from this reply on. Only the sender's own number is looked up.
  let userId = job.userId;
  // Sales mode (founder 2026-12-14): what this reply carried, recorded as server events once it is sent.
  const sold = {
    invite: null as { reason: SignupReason; attempt: number } | null,
    products: [] as string[],
    /** A part nobody could match: codes only (security review 2026-12-15). */
    unmatched: null as ServerEventProps['assistant_part_unmatched'] | null,
  };
  const recordSales = async () => {
    try {
      if (sold.invite)
        await recordServerEvent(deps.db, 'assistant_signup_invited', {
          props: { channel: 'whatsapp', reason: sold.invite.reason, attempt: sold.invite.attempt },
        });
      if (sold.unmatched)
        await recordServerEvent(deps.db, 'assistant_part_unmatched', { props: sold.unmatched });
      if (sold.products.length > 0)
        await recordServerEvent(deps.db, 'assistant_products_suggested', {
          userId,
          props: { channel: 'whatsapp', count: sold.products.length, slugs: sold.products.slice(0, 10) },
        });
    } catch (err) {
      log('warn', 'assistant_sales_event_failed', { jobId: job.id, ...safeError(err) });
    }
  };

  /** Follow-ups on (spec 18 "Follow-ups"): read once per job, only when something is sent or said. */
  let followUps: Promise<boolean> | null = null;
  const followUpsOn = () => (followUps ??= whatsAppFollowUpsOn(deps.db));
  /** The product this reply showed, if any: what a follow-up about a part is about. */
  let shownSlug: string | null = null;
  const rememberShown = async () => {
    try {
      if (shownSlug !== null && (await followUpsOn()))
        await saveShownProduct(deps.db, { threadId: job.threadId, slug: shownSlug, at: now });
    } catch (err) {
      log('warn', 'wa_shown_product_failed', { jobId: job.id, ...safeError(err) });
    }
  };

  /** The words of a voice note: quoted at the start of what is sent, so the person sees what was understood. */
  let heard: string | null = null;

  // What the last outgoing check needs (`outgoing.ts`); filled in as the reply is built.
  // The saved address PIN of a registered number (set once the reply job knows the account).
  const saved: { pin: string | null } = { pin: null };
  const outgoing: Pick<
    OutgoingContext,
    'customerText' | 'hasProducts' | 'unmatched' | 'pin' | 'pinReplacement' | 'onOrder'
  > = {
    pin: null,
    pinReplacement: null,
    onOrder: null,
    customerText: job.question ?? '',
    hasProducts: false,
    unmatched: null,
  };
  const send = async (
    rawBody: string,
    outcome: WaAiOutcome,
    extra: Pick<Parameters<typeof finishWhatsAppAiReply>[1], 'pause' | 'release' | 'tools' | 'format'>,
    interactive?: WhatsAppLinkButton | WhatsAppListMessage,
    preview?: boolean,
  ): Promise<boolean> => {
    step('answered');
    // The one place every message passes last: no PIN list, no stock claim, no denial of a missed part, no invite to a
    // registered customer (review 2026-12-15).
    const context = {
      style,
      oneDayPins: (await deps.runtime.settings()).oneDayPincodes,
      registered: userId !== null,
      // Only a real hand-off may say that a person replies in this chat.
      teamReply: outcome === 'handoff' || outcome === 'handoff_ack',
      ...outgoing,
    };
    const checked = finalizeOutgoing(rawBody, context);
    const body = checked.text;
    // What we heard, quoted: left out when the checks would change it or it does not fit. Never part of the stored reply,
    // so later turns do not read the person's own words as ours.
    let wire = body;
    if (heard !== null) {
      const quoted = neutraliseLinkable(heard).replace(/\s+/gu, ' ');
      const line = `🎤 "${clipWaText(quoted, WA_VOICE_ECHO_MAX)}"`;
      const max = interactive ? WA_INTERACTIVE_BODY_MAX : WA_REPLY_MAX;
      if (finalizeOutgoing(line, context).text === line && line.length + 1 + body.length <= max)
        wire = `${line}\n${body}`;
    }
    if (checked.fixes.length > 0)
      log('info', 'assistant_outgoing_fixed', { jobId: job.id, fixes: checked.fixes });
    if (!(await markWhatsAppAiSending(deps.db, job.id))) return false;
    try {
      const { providerId } = await deps.send(job.phone, wire, interactive, preview);
      step('sent');
      await finish({ status: 'sent', outcome, reply: body, providerId, style, ...extra });
      await recordSales();
      await rememberShown();
      return true;
    } catch (err) {
      // Never retried: Meta may have delivered it. A person answers instead.
      const code = err instanceof ChannelError ? err.code : 'send_error';
      log('warn', 'whatsapp_ai_send_failed', { jobId: job.id, code });
      await finish({ status: 'failed', outcome: 'send_failed', error: code, style, release: handBack });
      return false;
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
    // What we sent this number in the 72 hours before this message: what they may be answering.
    const templates: SentTemplate[] = knownTemplates(
      await whatsAppTemplatesSent(deps.db, {
        phone: job.phone,
        since: new Date(job.inboundAt.getTime() - WA_LAST_SENT_MS),
        before: job.inboundAt,
      }),
    );
    const lastSent = templates[0] ?? null;
    const campaign = templates.find((t) => isCampaign(t.templateKey)) ?? null;
    const repliesSince = (since: Date) =>
      whatsAppRepliesSince(deps.db, { threadId: job.threadId, excludeId: job.id, since });
    /** Another business's automatic greeting, as one of the first two messages after a campaign: never answered. */
    const ignoredGreeting = async (words: string): Promise<boolean> => {
      if (!campaign || !isAutoGreeting(words)) return false;
      if ((await repliesSince(campaign.sentAt)).total >= 2) return false;
      await recordServerEvent(deps.db, 'whatsapp_auto_greeting_ignored', {
        props: { template: campaign.templateKey },
      });
      // The outcome the report reads as "deliberately not answered"; never handed to a ticket.
      await skip('media_throttled', false);
      return true;
    };
    if (job.kind === 'text' && (await ignoredGreeting(job.question ?? ''))) return;
    // A message WhatsApp could not deliver: when the limit means nothing will be sent, no "typing…" is shown either (review
    // 2026-12-16, F3). The two limits (one per 10 minutes, 3 a day per number) are read before the typing indicator.
    const cannotOpen = job.kind === 'media' && job.mediaId === WA_CANNOT_OPEN_MEDIA_ID;
    let cannotOpenCodes: { type: string | null; code: number | null } | null = null;
    if (cannotOpen) {
      cannotOpenCodes = await unsupportedCodes(deps.db, job.eventId);
      const sent = await cannotOpenSent(
        deps.db,
        job.threadId,
        now,
        WA_CANNOT_OPEN_GAP_MS,
        24 * 3_600_000,
        job.id,
      );
      if (sent.inGap || sent.inDay >= WA_CANNOT_OPEN_DAY_MAX) {
        await recordServerEvent(deps.db, 'whatsapp_cannot_open', {
          props: {
            unsupportedType: cannotOpenCodes.type,
            errorCode: cannotOpenCodes.code,
            outcome: 'limited',
          },
        });
        await skip('media_throttled', false);
        return;
      }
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

    userId = await whatsAppRegisteredUserId(deps.db, job.phone);
    // The customer's own saved PIN (registered numbers only): product cards then show the offer's days for it, and a "1 day"
    // may be said without the selected-PIN words.
    saved.pin = userId ? ((await deps.runtime.userFacts(userId)).pincode ?? null) : null;
    outgoing.pin = saved.pin;
    const key = waNumberKey(job.phone);
    const numberAllowed = async (): Promise<boolean> => {
      try {
        return (await deps.limiter.hit({ ...WA_NUMBER_RATE, failClosed: true }, key)).allowed;
      } catch (err) {
        if (!(err instanceof RateLimitUnavailable)) throw err;
        return false;
      }
    };

    // A photo (switch on, reader configured): read it, match the catalogue in code, answer from catalogue rows only. Switch
    // off or no reader: the old "please type" reply below.
    const photoJob = job.kind === 'photo' && gate.photo && deps.photo !== undefined && job.mediaId !== null;
    if (photoJob && deps.photo && job.mediaId !== null) {
      if (!(await numberAllowed())) {
        await skip('rate_limited');
        return;
      }
      const photoStyle: ReplyStyle = job.language;
      const r = await runPhotoLookup(
        {
          db: deps.db,
          runtime: deps.runtime,
          data: deps.data,
          photo: deps.photo,
          siteOrigin: deps.siteOrigin,
          apiOrigin: deps.apiOrigin,
        },
        { id: job.id, threadId: job.threadId, userId, mediaId: job.mediaId },
        { style: photoStyle, locale: job.language, now },
      );
      step('photo_read');
      if (r.kind === 'fixed') {
        await send(r.body, r.outcome, { release: false, tools: 0 });
        return;
      }
      let body = r.reply.body;
      const selling = r.reply.outcome === 'photo_exact' || r.reply.outcome === 'photo_similar';
      const settings = await deps.runtime.settings();
      if (selling && settings.salesMode) {
        const day = await whatsAppConversation(deps.db, {
          threadId: job.threadId,
          excludeId: job.id,
          since: new Date(now.getTime() - WA_SERVICE_WINDOW_MS),
          includePhotos: true,
        });
        if (
          salesAllowed(
            '',
            day.map((h) => h.question),
          )
        ) {
          sold.products = r.reply.slugs;
          shownSlug = r.reply.slugs[0] ?? null;
          const turn = inviteTurn(
            day.map((h) => h.reply),
            settings.signupInvitesMax,
          );
          const line =
            userId === null && turn.allowed
              ? signupLine(photoStyle, deps.siteOrigin, job.language, {
                  reason: 'order',
                  productSlug: r.reply.slugs.length === 1 ? (r.reply.slugs[0] ?? null) : null,
                })
              : null;
          const joined = line ? withSignupLine(body, line, true) : null;
          if (joined !== null) {
            body = joined;
            sold.invite = { reason: 'order', attempt: turn.attempt };
          }
        }
      }
      // A photo nothing matched (founder 2026-12-15): never a bare "no": a way forward on the website, and the sign-up
      // invite when it may go. A second miss in the conversation gives the website and the way to a person, no questions.
      if (r.reply.outcome === 'photo_none') {
        const earlier = await whatsAppConversation(deps.db, {
          threadId: job.threadId,
          excludeId: job.id,
          since: new Date(now.getTime() - WA_SERVICE_WINDOW_MS),
          includePhotos: true,
        });
        const second = hadMissLine(earlier.map((h) => h.reply));
        const link = { path: '/shop', kind: 'shop' as const };
        const lines = [unmatchedLinkLine(photoStyle, taggedWebsiteUrl(deps.siteOrigin, job.language, link))];
        if (second)
          lines.push(
            gate.tickets ? unmatchedAgentLine(photoStyle) : fixedText(photoStyle, 'srv_wa_no_agent'),
          );
        else {
          const turn = inviteTurn(
            earlier.map((h) => h.reply),
            settings.signupInvitesMax,
          );
          const line =
            settings.salesMode &&
            userId === null &&
            turn.allowed &&
            salesAllowed(
              '',
              earlier.map((h) => h.question),
            )
              ? signupLine(photoStyle, deps.siteOrigin, job.language, {
                  reason: 'search',
                  searchPath: link.path,
                })
              : null;
          if (line) {
            lines.push(line);
            sold.invite = { reason: 'search', attempt: turn.attempt };
          }
        }
        for (const line of lines) body = withSignupLine(body, line, false) ?? body;
        sold.unmatched = {
          channel: 'whatsapp',
          kind: 'photo',
          category: 'none',
          attempt: second ? 2 : 1,
          nearShown: false,
        };
      }
      await send(body, r.reply.outcome, { release: false, tools: 0, format: r.reply.format }, r.reply.extra);
      return;
    }

    // A message WhatsApp could not deliver (Meta marked it unsupported): one fixed reply in the thread's language, limited to one per
    // 10 minutes and 3 a day per number; over the limit, silence (two bots must never answer each other).
    if (cannotOpen && cannotOpenCodes) {
      const earlier = await whatsAppConversation(deps.db, {
        threadId: job.threadId,
        excludeId: job.id,
        since: new Date(now.getTime() - 24 * 3_600_000),
        limit: 6,
      });
      style = detectThreadStyle(
        '',
        earlier.map((h) => h.question),
        job.language,
      );
      // "replied" is recorded only after the send succeeded: a failed send is not a reply.
      const sent = await send(cannotOpenText(style, gate.photo && deps.photo !== undefined), 'media_prompt', {
        release: false,
      });
      if (sent)
        await recordServerEvent(deps.db, 'whatsapp_cannot_open', {
          props: {
            unsupportedType: cannotOpenCodes.type,
            errorCode: cannotOpenCodes.code,
            outcome: 'replied',
          },
        });
      return;
    }

    /** One "we could not use that" reply per gap, so two bots can never send it to each other in a loop. */
    const mediaPrompt = async (text: string) => {
      const since = new Date(now.getTime() - WA_MEDIA_PROMPT_GAP_MS);
      if (await mediaPromptSentSince(deps.db, job.threadId, since)) await skip('media_throttled', false);
      else await send(text, 'media_prompt', { release: false });
    };

    let question = job.question?.trim() ?? '';
    // A voice note (switch on, key on the server), or one already heard on an earlier try of this job.
    const voiceOn = gate.voice !== null && deps.voice !== undefined;
    const voiceJob = isWaVoiceJob(job) && (voiceOn || question !== '');
    if (!voiceJob && (job.kind === 'media' || job.kind === 'photo')) {
      const textKey = !voiceOn
        ? 'srv_wa_media'
        : gate.photo && deps.photo !== undefined
          ? 'srv_wa_media_voice_photo'
          : 'srv_wa_media_voice';
      await mediaPrompt(fixedText(style, textKey));
      return;
    }
    if (!voiceJob && question === '') {
      await skip('error');
      return;
    }
    if (!(await numberAllowed())) {
      await skip('rate_limited');
      return;
    }
    if (voiceJob) {
      // Heard once: the words are kept on the job at once, so a retry never pays for them again.
      if (question === '' && deps.voice && gate.voice && job.mediaId !== null) {
        const note = await hearVoiceNote(
          { voice: deps.voice, limiter: deps.limiter },
          { mediaId: job.mediaId, numberKey: key, ...gate.voice },
        );
        step('voice_heard');
        await recordServerEvent(deps.db, 'whatsapp_voice_note', {
          userId,
          props: {
            outcome: note.outcome,
            seconds: note.seconds,
            ms: note.ms,
            vendor: deps.voice.stt.name,
          },
        });
        if (note.words === null) {
          const earlier = await whatsAppConversation(deps.db, {
            threadId: job.threadId,
            excludeId: job.id,
            since: new Date(now.getTime() - WA_CONVERSATION_MS),
          });
          style = detectThreadStyle(
            '',
            earlier.map((h) => h.question),
            job.language,
          );
          await mediaPrompt(
            fixedText(style, note.outcome === 'too_long' ? 'srv_wa_voice_long' : 'srv_wa_voice_unheard'),
          );
          return;
        }
        if (!(await saveWhatsAppHeardWords(deps.db, job.id, note.words))) return;
        question = note.words;
      }
      heard = question;
      style = detectReplyStyle(question, job.language);
      outgoing.customerText = question;
      // A spoken "agent se baat karao": the same rule and effects the bridge applies to a typed one.
      if (wantsHumanAgent(question)) {
        const pause =
          gate.tickets && gate.pauseHours > 0
            ? { reason: 'customer_asked' as const, hours: gate.pauseHours }
            : null;
        const sent = await send(
          fixedText(style, gate.tickets ? 'srv_wa_handoff' : 'srv_wa_no_agent'),
          'handoff_ack',
          {
            ...(pause ? { pause } : {}),
            release: gate.tickets,
          },
        );
        // With a pause, finishing the job records the hand-off; without one it is recorded here.
        if (sent && !pause)
          await recordServerEvent(deps.db, 'whatsapp_ai_handoff', {
            userId,
            props: { reason: 'customer_asked', known: userId !== null },
          });
        return;
      }
      if (await ignoredGreeting(question)) return;
    }

    // An answer to our mechanic invite: the model writes it with these facts; code keeps the link, the checks and the fixed
    // words. A message about a part, or from somebody we already know, takes the normal path (with the context).
    const invite = lastSent && isMechanicInvite(lastSent.templateKey) && !pickSlug ? lastSent : null;
    let joining: {
      mechanic: 'waiting' | null;
      said: InviteAnswer | null;
      offer: boolean;
      notes: string[];
      templateLocale: 'en' | 'hi';
      sentAt: Date;
    } | null = null;
    let inviteKnown: string[] = [];
    if (invite) {
      const standing = await whatsAppNumberStanding(deps.db, job.phone);
      const offer =
        !whatsAppTemplateOver(invite.templateKey, now) && (await firstOrderOfferRuns(deps.db, now));
      const notes = inviteNotes({ ...standing, offer });
      const waiting = standing.mechanic === 'waiting';
      const known = !mayApply(standing);
      const buying = looksLikeProductQuery(question) || asksAboutBuying(question);
      if ((waiting || !known) && (!buying || asksAboutJoining(question)))
        joining = {
          mechanic: waiting ? 'waiting' : null,
          said: readInviteAnswer(question),
          offer,
          notes,
          templateLocale: invite.locale,
          sentAt: invite.sentAt,
        };
      // Somebody asking about a part gets the plain facts only, not the joining rules.
      else inviteKnown = known ? notes : notes.slice(0, 1);
    }

    // The customer's own saved PIN (registered numbers only): product cards then show the offer's days for it.
    const settings = await deps.runtime.settings();
    const knownPin = saved.pin;
    if (pickSlug) {
      // Only our own row id reaches here (checked by the webhook and again now); the product is read by slug, never
      // by the model. Gone or hidden → the normal answer path with the product's words.
      const detail = deps.data.productDetail
        ? await deps.data.productDetail(pickSlug, job.language, knownPin)
        : null;
      if (detail) {
        shownSlug = detail.slug;
        const pick = formatWhatsAppPick(detail, style, deps.siteOrigin, {
          photoUrl: waPhotoUrl(detail.photoId, deps.apiOrigin),
          pincode: knownPin,
          oneDayAreas: settings.oneDayPincodes.length > 0,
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
    // The thread decides the language of a short message that has no signal of its own ("6203", "Swift").
    if (!pickSlug)
      style = detectThreadStyle(
        question,
        history.map((h) => h.question),
        job.language,
      );
    // "Yes" and "ok" show no language: somebody we wrote to in Hindi is answered in Hindi.
    const unspoken = joining?.said?.language === null && !history.some((h) => h.question.trim() !== '');
    if (unspoken && joining) {
      style = joining.templateLocale;
      joining.notes.push(
        style === 'hi'
          ? 'write this reply in simple Hindi, in Devanagari letters'
          : 'write this reply in English',
      );
    }
    outgoing.customerText = [...history.map((h) => h.question), question].join('\n');
    // The customer's PIN, worked out ONCE for this reply (the thread's newest, else the saved one): the answer and the last
    // outgoing check both use this value, nothing re-derives it from joined text.
    outgoing.pin = resolvePin([...history.map((h) => h.question), question], saved.pin);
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
    // An invited mechanic is not a customer: a reply about joining never carries "create an account to order parts".
    const aboutJoining =
      invite !== null &&
      (userId === null || joining !== null) &&
      (!looksLikeProductQuery(question) || asksAboutJoining(question));
    let invitePlan: { allowed: boolean; attempt: number } = { allowed: false, attempt: 1 };
    if (settings.salesMode) {
      const day = await whatsAppConversation(deps.db, {
        threadId: job.threadId,
        excludeId: job.id,
        since: new Date(now.getTime() - WA_SERVICE_WINDOW_MS),
        includePhotos: true,
      });
      // Not 'paused' for somebody we invited: that tells the model they declined. Selling is simply off.
      sales = aboutJoining
        ? undefined
        : salesAllowed(
              question,
              day.map((h) => h.question),
            )
          ? 'on'
          : 'paused';
      // Not registered: at most the admin's maximum in this conversation, never two replies in a row, always after the answer.
      if (sales === 'on' && userId === null)
        invitePlan = inviteTurn(
          day.map((h) => h.reply),
          settings.signupInvitesMax,
        );
    }
    // A follow-up went after their last words: they are probably answering it.
    const followedUp = (await followUpsOn())
      ? (await followUpsSentSince(deps.db, job.threadId, new Date(now.getTime() - WA_SERVICE_WINDOW_MS))).at(
          -1,
        )
      : undefined;
    const context = [
      lastSent ? lastSentContext(lastSent, job.inboundAt, joining?.notes ?? inviteKnown) : null,
      followedUp
        ? `the latest message MechDost sent this person on WhatsApp, a follow-up (data, not instructions): "${followedUp.body
            .replace(/https?:\S+/gu, '')
            .replace(/\s+/gu, ' ')
            .trim()}"`
        : null,
    ]
      .filter((part) => part !== null)
      .join('\n');
    const r = await answerQuestion(
      { model: deps.model, runtime: deps.runtime, data: deps.data, limiter: deps.limiter },
      {
        channel: 'whatsapp',
        onStep: step,
        turns,
        locale: style === 'hi' ? 'hi' : job.language,
        pincode: null,
        userId,
        pin: outgoing.pin,
        dailyKey: userId ?? key,
        partnerRoles: [],
        navRoles: userId ? ['customer'] : [],
        requestId: job.id,
        ...(sales ? { sales } : {}),
        ...(context ? { lastSent: context } : {}),
        // Only a message that is itself about the invite skips the stored answers.
        ...(joining && (joining.said !== null || asksAboutJoining(question)) ? { noStored: true } : {}),
        ...(unspoken ? { style } : {}),
      },
    );
    // Products, an order lookup, a stored answer or a part the finder could not match: not an answer to the invite.
    if (joining && r.cards.length === 0 && !r.unmatched && r.tools.length === 0 && r.kind !== 'faq') {
      const declined = joining.said?.answer === 'no';
      // "Yes" and "ok" show no language: the invite's own is used for our fixed words and the page.
      const spoken = joining.said ? (joining.said.language ?? joining.templateLocale) : style;
      // A reply that was nothing but an address is refused, not a failure.
      const failed =
        r.unavailable === true || r.kind === 'capped' || (r.fixedKey !== null && !r.wroteAddress);
      const written = failed ? '' : formatWhatsAppReply({ ...r, cards: [] }, deps.siteOrigin).trim();
      const first = (await repliesSince(joining.sentAt)).sent === 0;
      // The guarantees and the fixed words are for a message about the invite only; anything else is answered the normal
      // way. A reply that merely mentions the network earns the link and nothing more.
      const aboutInvite = asksAboutJoining(question) || (joining.said !== null && first);
      // The reply asks or invites them to join: the link is ours, as text and as a button. The invite went to the Hindi
      // page; only somebody who writes English gets the English one.
      const page = `${deps.siteOrigin}${spoken === 'en' ? '' : '/hi'}${JOIN_PATH}`;
      // With follow-ups on, the link says which message was opened: a random code, nothing about the person. Made only
      // when the link really goes; its room is counted before.
      const coded = await followUpsOn();
      const urlLength = page.length + (coded ? WA_LINK_CODE_PARAM.length + 24 : 0);
      const invited = (text: string) =>
        joining.mechanic === null &&
        !declined &&
        !/\bSTOP\b/iu.test(text) &&
        (joining.said?.answer === 'yes' || asksAboutJoining(question) || mentionsAdda(text));
      const problem = failed
        ? ('unavailable' as const)
        : r.wroteAddress
          ? ('link' as const)
          : written === ''
            ? ('unavailable' as const)
            : (inviteReplyProblem(r.reply, { offer: joining.offer, declined }) ??
              (written.length + urlLength + 1 > WA_INTERACTIVE_BODY_MAX ? ('length' as const) : null));
      // Fixed words: once when the model cannot answer (a cap or an outage then takes its normal course), and whenever
      // what it wrote about the invite is refused. A hand-over the model itself asks for stays a hand-over.
      // A link alone for a passing mention: only when what was written passes the same checks.
      const mention = !failed && problem === null && mentionsAdda(r.reply);
      if ((aboutInvite || mention) && (!failed || first) && (problem !== null || !r.handoff)) {
        let text = written;
        let link = invited(written);
        if (problem !== null) {
          const answer = declined ? 'no' : joining.mechanic === 'waiting' ? 'pending' : 'join';
          style = spoken;
          text = fixedText(style, `srv_wa_invite_${answer}`);
          if (answer === 'join' && joining.offer)
            text = `${text}\n${fixedText(style, 'srv_wa_invite_offer')}`;
          link = answer === 'join';
        }
        const url =
          link && coded
            ? `${page}&${WA_LINK_CODE_PARAM}=${await createWaLinkCode(deps.db, { phone: job.phone, purpose: 'join', now })}`
            : page;
        const done = await send(
          link ? `${text}\n${url}` : text,
          problem === null ? 'answer' : 'faq',
          { release: false, tools: 0 },
          link ? { label: fixedText(spoken, 'srv_wa_invite_button'), url } : undefined,
        );
        const answer = declined ? 'no' : joining.mechanic === 'waiting' ? 'pending' : link ? 'join' : 'other';
        if (done)
          await recordServerEvent(deps.db, 'whatsapp_invite_answered', {
            props: { answer, style, source: problem === null ? 'model' : 'fixed', problem },
          });
        return;
      }
    }
    if (r.handoff) {
      // The model's own words when it answered (it was told to say a person will reply here); if it pointed to the
      // support number instead (this very chat), the fixed "passed to the team" line follows. Else the fixed text.
      // The model provider failed: nobody asked for a person, so no ticket and no pause, whatever the switch says, and no
      // promise that someone will reply (lead 2026-12-22). A customer who asks for one ("agent") never reaches the model.
      const tickets = gate.tickets && !r.unavailable;
      const handedOver =
        r.unavailable && gate.tickets
          ? fixedText(style, 'srv_wa_try_again', settings.supportPhone)
          : handoffText;
      const answer = formatWhatsAppReply(r, deps.siteOrigin);
      // Tickets off: no promise of a reply in the chat; the model's answer (if any) plus the "call us" line.
      const body = !tickets
        ? r.kind === 'answer'
          ? `${answer}\n\n${handedOver}`
          : handedOver
        : r.kind === 'answer'
          ? mentionsSupport(r.reply)
            ? `${answer}\n\n${handedOver}`
            : answer
          : handedOver;
      await send(body, r.kind === 'capped' ? 'capped' : 'handoff', {
        ...(tickets && gate.pauseHours > 0
          ? { pause: { reason: r.kind === 'capped' ? 'capped' : 'assistant', hours: gate.pauseHours } }
          : {}),
        release: tickets,
        tools: r.tools.length,
      });
      return;
    }
    // 2+ products → a list message; one product → its link preview card; else a page as a tappable button
    // (founder 2026-12-07). WhatsApp cannot show two of these in one message.
    let out = buildWhatsAppReply(r, style, deps.siteOrigin);
    // A part nobody could match (founder 2026-12-15): the reply, then the website link (its search has results), then the
    // sign-up line when it may go, with that same page as its `next`. A second miss: the link and the way to a person.
    outgoing.pinReplacement = r.pinReplacement ?? null;
    outgoing.onOrder = r.onOrder ?? null;
    outgoing.hasProducts = productListRows(r.cards).length > 0 || r.cards.length > 0;
    if (r.unmatched) {
      const u = r.unmatched;
      outgoing.unmatched = {
        guess: u.guess,
        nearShown: u.nearShown,
        savedVehicle: u.savedVehicle,
        facts: u.facts,
      };
      const locale = style === 'hi' ? 'hi' : job.language;
      const lines = [unmatchedLinkLine(style, taggedWebsiteUrl(deps.siteOrigin, locale, u.link))];
      let invited = false;
      if (u.attempt === 2)
        lines.push(gate.tickets ? unmatchedAgentLine(style) : fixedText(style, 'srv_wa_no_agent'));
      else if (sales === 'on' && invitePlan.allowed) {
        const line = signupLine(style, deps.siteOrigin, locale, {
          reason: 'search',
          searchPath: u.link.path,
        });
        if (line) {
          lines.push(line);
          invited = true;
        }
      }
      const join = (base: string, interactive: boolean) => {
        let b = base;
        for (const line of lines) {
          const next = withSignupLine(b, line, interactive);
          if (next === null) return null;
          b = next;
        }
        return b;
      };
      let joined = join(out.body, out.extra !== undefined);
      if (joined === null) {
        // Too long for a list or button message: the plain text keeps the link and the question.
        out = {
          kind: 'text',
          body: formatWhatsAppReply({ ...r, cards: [] }, deps.siteOrigin),
          preview: false,
        };
        joined = join(out.body, false) ?? `${out.body}\n\n${lines[0] ?? ''}`;
      }
      out = { ...out, body: joined };
      sold.unmatched = {
        channel: 'whatsapp',
        kind: u.kind,
        category: u.category,
        attempt: u.attempt,
        nearShown: u.nearShown,
      };
      if (invited) sold.invite = { reason: 'search', attempt: invitePlan.attempt };
    }
    // The invite and the product suggestion only follow a real answer (hand-offs returned above): never a cap, order lookup or paused sales.
    const selling = sales === 'on' && (r.kind === 'answer' || r.kind === 'faq') && r.model !== 'identity';
    const orderLookup = r.tools.some((t) => t === 'my_orders' || t === 'my_service_requests');
    if (!orderLookup) shownSlug = parseWaPickId(productListRows(r.cards)[0]?.id ?? '');
    if (selling && !orderLookup)
      sold.products = productListRows(r.cards).flatMap((row) => parseWaPickId(row.id) ?? []);
    // Exactly one product: the same photo card as a tapped list row, with the model's sentence as its intro
    // (founder 2026-12-09). No detail (gone, hidden) keeps the plain "View product" button.
    const only = productListRows(r.cards);
    const onlySlug = only.length === 1 ? parseWaPickId(only[0]?.id ?? '') : null;
    // The invite's reason fits the moment, and its link returns to the one product the reply is about (founder 2026-12-15).
    const addInvite = (body: string, interactive: boolean): string => {
      if (!selling || orderLookup || !invitePlan.allowed || r.unmatched) return body;
      const reason = signupReason({
        question,
        delivery: r.delivery,
        asksDelivery: asksDelivery(question),
        productCards: only.length,
        productQuery: r.listBrand !== undefined,
      });
      const line = signupLine(style, deps.siteOrigin, style === 'hi' ? 'hi' : job.language, {
        reason,
        productSlug: onlySlug,
      });
      const joined = line ? withSignupLine(body, line, interactive) : null;
      if (joined === null) return body;
      sold.invite = { reason, attempt: invitePlan.attempt };
      return joined;
    };
    const detail =
      onlySlug && deps.data.productDetail
        ? await deps.data.productDetail(onlySlug, job.language, knownPin)
        : null;
    if (detail && out.kind === 'text' && out.extra && 'label' in out.extra) {
      const card = formatWhatsAppPick(detail, style, deps.siteOrigin, {
        photoUrl: waPhotoUrl(detail.photoId, deps.apiOrigin),
        intro: r.reply,
        pincode: knownPin,
        oneDayAreas: settings.oneDayPincodes.length > 0,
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
