import {
  claimFollowUp,
  createWaLinkCode,
  finishFollowUp,
  firstFollowUpSentAt,
  followUpCandidates,
  followUpFacts,
  followUpSettings,
  firstOrderOfferRuns,
  markFollowUpSending,
  newWaLinkCode,
  nextOrderIsFirst,
  runningFirstOrderOffer,
  whatsAppAutoReplyGate,
  whatsAppFollowUpsOn,
  whatsAppNumberStanding,
  whatsAppTemplatesSent,
  type FollowUpFacts,
  type FollowUpThread,
  type Tx,
} from '@mechdost/db/repo';
import { detectThreadStyle, type ReplyStyle } from '@mechdost/shared/assistant';
import { salesAllowed } from '@mechdost/shared/assistant-sales';
import { whatsAppTemplateOver } from '@mechdost/shared/whatsapp';
import { WA_INTERACTIVE_BODY_MAX } from '@mechdost/shared/whatsapp-autoreply';
import {
  WA_FOLLOW_UP_BANNERS,
  WA_LINK_CODE_PARAM,
  followUpDue,
  followUpNumber,
  followUpSlot,
  withinSendingHours,
  type FollowUpNumber,
  type FollowUpReason,
  type FollowUpTopic,
} from '@mechdost/shared/wa-follow-up';
import { log, safeError } from '../logger';
import type { WhatsAppTextSender } from '../notify/whatsapp';
import { fixedText } from './answer';
import { isAutoGreeting } from './auto-greeting';
import { writeFollowUp, type WrittenFollowUp } from './follow-up-text';
import { asksAboutBuying, asksAboutJoining, mentionsAdda, readInviteAnswer } from './invite-reply';
import { WA_LAST_SENT_MS, isCampaign, isMechanicInvite, knownTemplates } from './last-sent';
import type { AssistantModel } from './provider';
import { paiseToMicro, type AssistantRuntime } from './runtime';
import type { AssistantData } from './tools';
import { neutraliseLinkable, rupeesText, waPhotoUrl } from './whatsapp-format';

/**
 * Follow-ups inside WhatsApp's free 24 hour window (founder 2026-12-27; spec 18 "Follow-ups"), run by the worker. Code
 * decides whether and about what, from the database at the moment of sending; the model only writes the words. A slot is
 * claimed before anything else happens and is never tried twice: a missed follow-up is better than a bad or a second one.
 */
export interface FollowUpDeps {
  db: Tx;
  model: AssistantModel;
  runtime: AssistantRuntime;
  data: AssistantData;
  send: WhatsAppTextSender;
  /** Public site origin for links (`WEB_BASE_URL`). */
  siteOrigin: string;
  /** Public https address of the API: where WhatsApp fetches a product's photo. */
  apiOrigin?: string | null;
  now?: () => Date;
}

/** Most messages one run sends, so a normal answer on the same database connection is never kept waiting. */
const SENDS_PER_RUN = 2;
/** Most quiet threads one run looks at. */
const LOOKED_AT = 200;
const HOUR = 3_600_000;
const SECOND_AFTER_MS = 22 * HOUR;
const NETWORK = /mechanic|मैकेनिक|adda|अड्ड|ustaad|उस्ताद/iu;
const PATHS = {
  join: '/partners/apply/mechanic?utm_source=whatsapp&utm_medium=bot&utm_campaign=follow-up&utm_content=join',
  part: '?utm_source=whatsapp&utm_medium=bot&utm_campaign=follow-up&utm_content=part',
};

interface Subject {
  topic: FollowUpTopic;
  style: ReplyStyle;
  campaign: boolean;
  product: { slug: string; name: string; photoId: string | null } | null;
  facts: FollowUpFacts;
}

/** Why nothing is to be said, or what it is about. Read fresh each time it is called. */
async function decide(
  deps: FollowUpDeps,
  thread: FollowUpThread,
  now: Date,
): Promise<Subject | FollowUpReason> {
  const { db } = deps;
  const facts = await followUpFacts(db, thread, now);
  const questions = facts.turns.map((t) => t.question).filter((q) => q.trim() !== '');
  const last = questions.at(-1) ?? '';
  const earlier = questions.slice(0, -1);
  const outcome = facts.turns.at(-1)?.outcome ?? '';

  if (facts.human || ['handoff', 'handoff_ack', 'capped'].includes(outcome)) return 'human';
  if (facts.staffReplied) return 'staff_replied';
  if (facts.optedOut) return 'opted_out';
  if (questions.some((q) => readInviteAnswer(q)?.answer === 'no') || !salesAllowed(last, earlier))
    return 'said_no';
  if (questions.length > 0 && questions.every(isAutoGreeting)) return 'auto_greeting';
  if (facts.formReminder) return 'form_reminder';
  const standing = await whatsAppNumberStanding(db, thread.phone);
  if (facts.member || standing.mechanic !== null || standing.otherApplication) return 'applied';

  const sent = knownTemplates(
    await whatsAppTemplatesSent(db, {
      phone: thread.phone,
      since: new Date(thread.cycleAt.getTime() - WA_LAST_SENT_MS),
      before: now,
    }),
  );
  const invite = sent.find((t) => isMechanicInvite(t.templateKey));
  const aboutJoining = (q: string) =>
    (asksAboutJoining(q) && (NETWORK.test(q) || (invite !== undefined && !asksAboutBuying(q)))) ||
    (invite !== undefined && (readInviteAnswer(q)?.answer === 'yes' || mentionsAdda(q)));
  const joining = questions.some(aboutJoining) || facts.joinLink.sent;
  // The language the assistant last answered in: "Yes" shows none, and a Hindi answer is not followed up in English letters.
  const answered = facts.turns.at(-1);
  const style =
    (answered?.reply ? answered.style : null) ?? detectThreadStyle(last, earlier, invite?.locale ?? 'en');
  const campaign = sent.some((t) => isCampaign(t.templateKey));
  const base = { style, campaign, facts };

  // The newer subject wins: a part they were shown, unless their last words were about joining.
  if (facts.shown && !(joining && aboutJoining(last))) {
    if (facts.staffOrPartner) return 'staff_or_partner';
    if (facts.orderedSince) return 'reached_goal';
    const detail = await deps.data.productDetail?.(facts.shown.slug, style === 'hi' ? 'hi' : 'en', null);
    if (!detail) return 'no_topic';
    return {
      ...base,
      topic: 'part',
      product: { slug: detail.slug, name: detail.name, photoId: detail.photoId ?? null },
    };
  }
  if (!joining) return 'no_topic';
  const topic = standing.account ? 'join_form' : facts.joinLink.opened ? 'join_account' : 'join_link';
  return { ...base, topic, product: null };
}

/** The first order offer, only while it runs and only to somebody who has not ordered. Figures from the coupon. */
async function offerFor(db: Tx, subject: Subject, now: Date): Promise<string | null> {
  if (subject.topic !== 'part') return null;
  if (!(await firstOrderOfferRuns(db, now))) return null;
  const offer = await runningFirstOrderOffer(db, now);
  if (!offer) return null;
  const { userId } = subject.facts;
  if (userId && !(await nextOrderIsFirst(db, userId))) return null;
  // Function replacers: "$" in a value is never read as a pattern.
  return fixedText(subject.style, 'srv_wa_fu_offer')
    .replace('{off}', () => rupeesText(offer.offPaise))
    .replace('{min}', () => rupeesText(offer.minSubtotalPaise));
}

/** The words, the link, the button and the picture, put together by code. Null = too long for a button message. */
async function compose(
  deps: FollowUpDeps,
  input: {
    number: FollowUpNumber;
    subject: Subject;
    written: WrittenFollowUp;
    now: Date;
  },
) {
  const { number, subject, written, now } = input;
  const { topic, style, product } = subject;
  const offer = await offerFor(deps.db, subject, now);
  // Stored only once it is certain that the message goes (`handle`).
  const code = newWaLinkCode();
  const home = `${deps.siteOrigin}${style === 'en' ? '' : '/hi'}`;
  const path = product ? `/shop/${product.slug}${PATHS.part}` : PATHS.join;
  const url = `${home}${path}&${WA_LINK_CODE_PARAM}=${code}`;
  const lines = [
    written.text,
    product
      ? fixedText(style, 'srv_wa_fu_part').replace('{name}', () => neutraliseLinkable(product.name))
      : null,
    offer,
    number === 2 ? fixedText(style, 'srv_wa_fu_last') : null,
    subject.campaign ? fixedText(style, 'srv_wa_fu_stop') : null,
    url,
  ];
  const body = lines.filter((l) => l !== null).join('\n\n');
  if (body.length > WA_INTERACTIVE_BODY_MAX) return null;

  const banner = (key: keyof typeof WA_FOLLOW_UP_BANNERS) =>
    `${deps.siteOrigin}/wa/${WA_FOLLOW_UP_BANNERS[key][style === 'hi' ? 'hi' : 'en']}`;
  // A picture only on the first one.
  let image: string | null = null;
  if (number === 1) {
    if (topic !== 'part') image = banner(topic);
    else
      image =
        waPhotoUrl(product?.photoId, deps.apiOrigin) ??
        (offer !== null && !whatsAppTemplateOver('offer.launch', now) ? banner('offer') : null);
  }
  const label =
    written.label ?? fixedText(style, topic === 'part' ? 'srv_wa_fu_button_part' : 'srv_wa_fu_button_join');
  return { body, code, link: { label, url, ...(image ? { header: { image } } : {}) } };
}

/** One claimed slot, to its end. True = a message went to Meta. */
async function handle(
  deps: FollowUpDeps,
  thread: FollowUpThread,
  number: FollowUpNumber,
  id: string,
  clock: () => Date,
): Promise<boolean> {
  const { db } = deps;
  const skip = async (reason: FollowUpReason, topic: FollowUpTopic | null = null) => {
    await finishFollowUp(db, { id, status: 'skipped', reason, topic, now: clock() });
    return false;
  };
  const first = await decide(deps, thread, clock());
  if (typeof first === 'string') return skip(first);
  const { monthMax } = await followUpSettings(db);
  if (first.facts.monthSends >= monthMax) return skip('ceiling', first.topic);
  const settings = await deps.runtime.settings();
  if (!(await deps.runtime.spend.allows(paiseToMicro(settings.dailyCostCapPaise))))
    return skip('capped', first.topic);

  let written: WrittenFollowUp | null;
  try {
    written = await writeFollowUp(
      deps.model,
      {
        topic: first.topic,
        number,
        style: first.style,
        product: first.product?.name ?? null,
        turns: first.facts.turns.map((t) => ({ question: t.question, reply: t.reply })),
        alreadySent: first.facts.sentBefore,
      },
      {
        oneDayPins: settings.oneDayPincodes,
        registered: first.facts.userId !== null,
        spent: (reply) => {
          deps.runtime.spend.add(deps.runtime.meter('assistant', reply.model, reply.usage));
        },
      },
    );
  } catch (err) {
    log('warn', 'wa_follow_up_model_failed', safeError(err));
    return skip('model_down', first.topic);
  }
  if (!written) return skip('bad_text', first.topic);

  // Writing took a while: everything is asked again, the switches too.
  const now = clock();
  const gate = await whatsAppAutoReplyGate(db, thread.phone);
  if (!gate.on || !gate.allowed || !(await whatsAppFollowUpsOn(db))) return skip('switched_off', first.topic);
  const again = await decide(deps, thread, now);
  if (typeof again === 'string') return skip(again, first.topic);
  if (again.topic !== first.topic) return skip('reached_goal', first.topic);
  const message = await compose(deps, { number, subject: again, written, now });
  if (!message) return skip('bad_text', again.topic);
  if (!(await markFollowUpSending(db, id))) return skip('replied', again.topic);
  try {
    await createWaLinkCode(db, {
      phone: thread.phone,
      purpose: again.topic === 'part' ? 'part' : 'join',
      code: message.code,
      now,
    });
    const { providerId } = await deps.send(thread.phone, message.body, message.link);
    await finishFollowUp(db, {
      id,
      status: 'sent',
      topic: again.topic,
      body: message.body,
      providerId,
      now: clock(),
    });
    return true;
  } catch (err) {
    log('warn', 'wa_follow_up_send_failed', safeError(err));
    await finishFollowUp(db, {
      id,
      status: 'failed',
      reason: 'send_failed',
      topic: again.topic,
      now: clock(),
    });
    return false;
  }
}

/** One run: at most two messages. Returns how many were sent. */
export async function runWhatsAppFollowUps(deps: FollowUpDeps): Promise<number> {
  const clock = deps.now ?? (() => new Date());
  const now = clock();
  if (!withinSendingHours(now)) return 0;
  const { db } = deps;
  if (!(await whatsAppFollowUpsOn(db))) return 0;
  const { delayMin } = await followUpSettings(db);
  const threads = await followUpCandidates(db, {
    now,
    delayMin,
    secondAfterMs: SECOND_AFTER_MS,
    limit: LOOKED_AT,
  });
  let sent = 0;
  for (const thread of threads) {
    if (sent >= SENDS_PER_RUN) break;
    try {
      const gate = await whatsAppAutoReplyGate(db, thread.phone);
      if (!gate.on || !gate.allowed) continue;
      const number = followUpNumber(thread.cycleAt, now);
      const night = followUpSlot(thread.cycleAt, number, delayMin) === null;
      if (!night) {
        const firstSentAt = number === 2 ? await firstFollowUpSentAt(db, thread) : null;
        if (followUpDue({ cycleAt: thread.cycleAt, now, delayMin, firstSentAt }) === null) continue;
      }
      const claim = await claimFollowUp(db, thread, number, now);
      if (!claim) continue;
      const refused = night ? 'quiet_hours' : claim.limit;
      if (refused) {
        await finishFollowUp(db, { id: claim.id, status: 'skipped', reason: refused, now });
        continue;
      }
      if (await handle(deps, thread, number, claim.id, clock)) sent += 1;
    } catch (err) {
      // The slot stays claimed: it is not tried again.
      log('error', 'wa_follow_up_failed', safeError(err));
    }
  }
  return sent;
}
