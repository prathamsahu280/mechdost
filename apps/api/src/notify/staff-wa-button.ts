import {
  findStaffSender,
  handleStaffTap,
  isStaffTapRateLimited,
  logStaffWaEvent,
  senderHashOf,
  type StaffReply,
} from '@mechdost/db/repo';
import type { Keyring } from '@mechdost/db/crypto';
import type { Tx } from '@mechdost/db/repo';
import { replyKeyFor, type StaffWaResult } from '@mechdost/shared/staff-wa';
import { staffReply } from '@mechdost/shared/staff-wa-words';
import { log, safeError } from '../logger';
import type { MediaHost } from '../ustaad/media/host';
import { moveUstaadMediaObjects } from '../ustaad/safety/evidence';
import type { WhatsAppTextSender } from './whatsapp';
import { verifyStaffWaToken } from './staff-wa-token';

/**
 * A staff member tapped the Approve / Route button of a staff WhatsApp alert (founder 2026-12-10; spec 13 "Actions from
 * WhatsApp"). The webhook has already verified Meta's signature on the request; this verifies the button's own token, then
 * hands the decision to the database (`handleStaffTap`: sender is one active staff member, permission and city scope right
 * now, one-time claim, the same approve / route function as the console), and answers with a short free-form message
 * inside the 24-hour window the tap opened. Rules: a number we do not know is never answered; a forged, expired or
 * foreign token gets the same short refusal and no data; every refusal is logged with its code.
 */
export const STAFF_BUTTON_PREFIX = 'v1.';

export interface StaffButtonDeps {
  db: Tx;
  /** `WA_ACTION_SECRET`; null = buttons are refused. */
  secret: string | null;
  keyring: Keyring;
  send: WhatsAppTextSender;
  /** Moves a removed held post's media out of the live bucket (as the console's Remove does); null = counted as failed. */
  mediaHost?: MediaHost | null;
  now?: () => number;
}

export async function handleStaffButton(
  deps: StaffButtonDeps,
  tap: { from: string; payload: string },
): Promise<StaffWaResult> {
  const sender = await findStaffSender(deps.db, tap.from);
  const hash = senderHashOf(tap.from);
  const refuseUnsigned = async (result: StaffWaResult): Promise<StaffWaResult> => {
    await logStaffWaEvent(deps.db, { senderHash: hash, kind: 'tap', result, staffId: sender?.id ?? null });
    log('warn', 'staff_wa_button_refused', { result });
    if (sender && !(await isStaffTapRateLimited(deps.db, tap.from))) {
      const key = replyKeyFor(result);
      if (key) await reply(deps, sender.phone, sender.locale, { key, vars: {} });
    }
    return result;
  };

  if (!deps.secret) return refuseUnsigned('bad_token');
  const nowSeconds = Math.floor((deps.now?.() ?? Date.now()) / 1000);
  const checked = verifyStaffWaToken(deps.secret, tap.payload, nowSeconds);
  if (!checked.ok) return refuseUnsigned(checked.reason);

  const outcome = await handleStaffTap(deps.db, {
    senderDigits: tap.from,
    nonce: checked.fields.nonce,
    action: checked.fields.action,
    entityId: checked.fields.entityId,
    version: checked.fields.version,
    shopId: checked.fields.shopId,
    keyring: deps.keyring,
  });
  if (outcome.result !== 'done') log('info', 'staff_wa_button_refused', { result: outcome.result });
  // A removed held post: its files leave the live bucket now, after the decision committed (a failed move is logged, never
  // thrown: the decision stands and the next decision or the purge retries, like the console).
  if (outcome.media?.length)
    await moveUstaadMediaObjects({ db: deps.db, host: deps.mediaHost }, outcome.media, 'evidence');
  if (outcome.reply && outcome.to) await reply(deps, outcome.to.phone, outcome.to.locale, outcome.reply);
  return outcome.result;
}

async function reply(
  deps: StaffButtonDeps,
  phone: string,
  locale: 'en' | 'hi',
  r: StaffReply,
): Promise<void> {
  try {
    await deps.send(
      phone,
      staffReply(locale, r.key, { ...r.vars, ...(r.reason ? { reason: r.reason } : {}) }),
    );
  } catch (error) {
    // The action is already done or refused; a reply that cannot be delivered (window closed, network) never undoes it.
    log('warn', 'staff_wa_reply_failed', safeError(error));
  }
}
