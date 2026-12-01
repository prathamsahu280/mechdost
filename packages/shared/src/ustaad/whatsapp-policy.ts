/**
 * Mechanic Network WhatsApp: which notices go out, and when (founder 2026-12-01: "make sure we dont get spammed with
 * those templates for the mechanic network"; spec 23 § 12, spec 10). One pure function decides, from the member's recent
 * sends and activity, whether a notice is sent now, held until a time, or skipped; the database layer
 * (`packages/db/src/repo/ustaad/whatsapp.ts`) and the worker only apply the answer.
 *
 * - Urgent kinds (verified, verification update, account notice): one message per decision, never coalesced, never
 *   blocked by the per-kind cooldown, the "in the app" skip or the daily cap. They still wait for the quiet hours to end,
 *   except a ban, which goes at any hour.
 * - Chatty kinds (message request, question answered): a per-kind cooldown; events inside it are counted and sent as ONE
 *   message with the count when the window ends; nothing is sent when the member opened the network after the last event
 *   or is in the app right now; quiet hours hold them to the morning (never drop).
 * - Every network WhatsApp counts towards a daily cap per person per IST day; only chatty kinds are held by it.
 * Likes, Kaam ka, follows and new posts never use WhatsApp (bell only). Thresholds are admin settings
 * (`ustaad.notify.wa_*`, Admin → Ustaad → Settings).
 */
import type { UstaadSettingValues } from './settings';
import type { WhatsAppLocale, WhatsAppTemplateKey } from '../whatsapp';

export const USTAAD_WA_KINDS = [
  'verified',
  'verification_update',
  'message_request',
  'question_answered',
  'account_notice',
] as const;
export type UstaadWaKind = (typeof USTAAD_WA_KINDS)[number];

/** The catalogue event (`whatsapp.ts`) of each kind. */
export const USTAAD_WA_EVENT = {
  verified: 'ustaad.verified',
  verification_update: 'ustaad.verification_update',
  message_request: 'ustaad.message_request',
  question_answered: 'ustaad.question_answered',
  account_notice: 'ustaad.account_notice',
} as const satisfies Record<UstaadWaKind, WhatsAppTemplateKey>;

export const USTAAD_WA_URGENT: ReadonlySet<UstaadWaKind> = new Set([
  'verified',
  'verification_update',
  'account_notice',
]);

/** Codes for the one word-variable of a template; the words are fixed here (never member-written text). */
export const USTAAD_WA_WORDS = {
  reason: {
    needs_info: { en: 'we need a few more details', hi: 'हमें कुछ और जानकारी चाहिए' },
    not_approved: { en: 'it could not be approved this time', hi: 'इस बार इसे मंज़ूर नहीं किया जा सका' },
  },
  notice: {
    content_removed: { en: 'one of your posts was removed', hi: 'आपकी एक पोस्ट हटाई गई है' },
    strike: { en: 'you received a strike', hi: 'आपको एक स्ट्राइक मिली है' },
    banned: { en: 'your account is suspended', hi: 'आपका अकाउंट रोक दिया गया है' },
  },
} as const satisfies Record<string, Record<string, Record<WhatsAppLocale, string>>>;
export type UstaadWaReasonCode = keyof (typeof USTAAD_WA_WORDS)['reason'];
export type UstaadWaNoticeCode = keyof (typeof USTAAD_WA_WORDS)['notice'];

export interface UstaadWaSettings {
  enabled: boolean;
  requestCooldownH: number;
  answerCooldownH: number;
  /** 0 turns the "member is in the app" skip off. */
  activeSkipMin: number;
  dailyCap: number;
  quietEnabled: boolean;
  quietStartH: number;
  quietEndH: number;
}

export function ustaadWaSettingsFrom(v: Partial<UstaadSettingValues>): UstaadWaSettings {
  return {
    enabled: v['ustaad.notify.wa_enabled'] === true,
    requestCooldownH: Number(v['ustaad.notify.wa_request_cooldown_h']),
    answerCooldownH: Number(v['ustaad.notify.wa_answer_cooldown_h']),
    activeSkipMin: Number(v['ustaad.notify.wa_active_skip_min']),
    dailyCap: Number(v['ustaad.notify.wa_daily_cap']),
    quietEnabled: v['ustaad.notify.wa_quiet_enabled'] === true,
    quietStartH: Number(v['ustaad.notify.wa_quiet_start_h']),
    quietEndH: Number(v['ustaad.notify.wa_quiet_end_h']),
  };
}

export interface UstaadWaSent {
  kind: UstaadWaKind;
  at: Date;
}

export interface UstaadWaInput {
  kind: UstaadWaKind;
  /** A ban notice (an account notice that goes out at any hour). */
  ban?: boolean;
  now: Date;
  settings: UstaadWaSettings;
  /** This member's network WhatsApps already queued (at least the last 48 h; older ones are ignored anyway). */
  sent: readonly UstaadWaSent[];
  /** When the member last used the network (null = never recorded). */
  lastActiveAt: Date | null;
  /** Events counted for this notice, including the one that triggered the check. */
  pendingCount: number;
  /** When the latest counted event happened. */
  lastEventAt: Date;
}

export type UstaadWaDecision =
  | { action: 'send'; count: number; reason: 'ok' | 'urgent' }
  | { action: 'hold'; until: Date; reason: 'cooldown' | 'quiet_hours' | 'daily_cap' }
  | { action: 'skip'; reason: 'disabled' | 'seen' | 'active_in_app' };

const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;
const DAY_MS = 24 * HOUR_MS;
/** India has no daylight saving: IST is always UTC+5:30. */
const IST_OFFSET_MS = 330 * MIN_MS;

/** Start (UTC instant) of the IST day that contains `d`. */
function istDayStart(d: Date): number {
  return Math.floor((d.getTime() + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS;
}

function istHour(d: Date): number {
  return Math.floor(((d.getTime() + IST_OFFSET_MS) % DAY_MS) / HOUR_MS);
}

function inQuiet(d: Date, s: UstaadWaSettings): boolean {
  if (!s.quietEnabled || s.quietStartH === s.quietEndH) return false;
  const h = istHour(d);
  return s.quietStartH < s.quietEndH
    ? h >= s.quietStartH && h < s.quietEndH
    : h >= s.quietStartH || h < s.quietEndH;
}

/** The first moment strictly after `d` when the IST clock reads `endH:00`. */
function nextQuietEnd(d: Date, s: UstaadWaSettings): Date {
  let t = istDayStart(d) + s.quietEndH * HOUR_MS;
  if (t <= d.getTime()) t += DAY_MS;
  return new Date(t);
}

const sentOnDayOf = (sent: readonly UstaadWaSent[], at: Date): number => {
  const start = istDayStart(at);
  return sent.filter((x) => x.at.getTime() >= start && x.at.getTime() < start + DAY_MS).length;
};

export function ustaadWhatsAppDecision(i: UstaadWaInput): UstaadWaDecision {
  const { settings: s, now } = i;
  if (!s.enabled) return { action: 'skip', reason: 'disabled' };

  if (USTAAD_WA_URGENT.has(i.kind)) {
    if (!(i.kind === 'account_notice' && i.ban === true) && inQuiet(now, s))
      return { action: 'hold', until: nextQuietEnd(now, s), reason: 'quiet_hours' };
    return { action: 'send', count: 1, reason: 'urgent' };
  }

  // Chatty kinds.
  if (i.lastActiveAt && i.lastActiveAt.getTime() >= i.lastEventAt.getTime())
    return { action: 'skip', reason: 'seen' };
  if (
    s.activeSkipMin > 0 &&
    i.lastActiveAt &&
    now.getTime() - i.lastActiveAt.getTime() < s.activeSkipMin * MIN_MS
  )
    return { action: 'skip', reason: 'active_in_app' };

  const cooldownMs = (i.kind === 'message_request' ? s.requestCooldownH : s.answerCooldownH) * HOUR_MS;
  const lastSame = i.sent
    .filter((x) => x.kind === i.kind)
    .reduce<number | null>((m, x) => (m === null || x.at.getTime() > m ? x.at.getTime() : m), null);

  let candidate = now;
  let reason: 'cooldown' | 'quiet_hours' | 'daily_cap' | null = null;
  if (lastSame !== null && lastSame + cooldownMs > candidate.getTime()) {
    candidate = new Date(lastSame + cooldownMs);
    reason = 'cooldown';
  }
  // Quiet hours and the daily cap push the time forward; a few passes settle both (a cap can land in the quiet hours).
  for (let pass = 0; pass < 6; pass += 1) {
    let moved = false;
    if (inQuiet(candidate, s)) {
      candidate = nextQuietEnd(candidate, s);
      reason ??= 'quiet_hours';
      moved = true;
    }
    if (sentOnDayOf(i.sent, candidate) >= s.dailyCap) {
      candidate = new Date(istDayStart(candidate) + DAY_MS);
      reason ??= 'daily_cap';
      moved = true;
    }
    if (!moved) break;
  }
  if (candidate.getTime() > now.getTime() && reason) return { action: 'hold', until: candidate, reason };
  return { action: 'send', count: Math.max(1, i.pendingCount), reason: 'ok' };
}
