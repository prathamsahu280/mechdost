/**
 * Switching WhatsApp updates on or off by a WhatsApp message (founder 2026-12-15: "we wont make it stop if they reply
 * STOP ... rather we can keep it something like stop notifications"). Pure rules shared by the webhook and its tests;
 * the wording of the replies is in the locale files (`waNotices.*`).
 *
 * Only a message that is, as a whole, a request about "notifications" switches anything:
 * - `stop_notifications` / `start_notifications`: "STOP NOTIFICATIONS", "notifications band karo", "नोटिफिकेशन बंद करो",
 *   "start updates", "notifications chalu karo" ... (any case, punctuation, "please", close spellings).
 * - `bare_stop`: a lone "STOP", "unsubscribe", "band karo", "बंद करो". Changes nothing; the reply explains how to stop
 *   updates and sales talk ends, as it always has.
 * - Anything else, including sentences that merely contain these words ("stop, galat part bheja", "horn band karo",
 *   "light chalu nahi ho rahi"), and a lone "start" or "chalu karo", is an ordinary message: `null`.
 */
export type OptMessage = 'stop_notifications' | 'start_notifications' | 'bare_stop';

/** Longest message looked at: a command is a few words. */
const MAX_LENGTH = 80;

/** Words that carry no meaning here (politeness, articles, "all"/"my"). */
const FILLER = new Set([
  'please',
  'plz',
  'pls',
  'plss',
  'ji',
  'jee',
  'kijiye',
  'kijiyega',
  'kripya',
  'kripaya',
  'the',
  'my',
  'all',
  'these',
  'sab',
  'sabhi',
  'mere',
  'meri',
  'कृपया',
  'जी',
  'सब',
  'सभी',
  'मेरे',
  'मेरी',
]);

/** Lower case, no nukta, chandrabindu as anusvara, "बन्द" as "बंद", punctuation and emoji as spaces. */
function normalise(text: string): string {
  const base = text
    .normalize('NFD')
    .replace(/़/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/ँ/gu, 'ं')
    .replace(/न्द/gu, 'ंद')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ');
  return base
    .split(/\s+/u)
    .filter((w) => w !== '' && !FILLER.has(w))
    .join(' ');
}

/** "notification" in the spellings people use (English, Hinglish, Hindi). */
const NOUN = '(?:notif\\w*|notificat\\w*|updates?|alerts?|नोटिफ\\S*|सूचना\\S*|अपडेट\\S*|अलर्ट\\S*)';
const EN_OFF = new RegExp(`^(?:stop|disable|pause|unsubscribe(?: from)?|turn off|switch off) ${NOUN}$`, 'u');
const EN_ON = new RegExp(`^(?:start|enable|resume|restart|turn on|switch on) ${NOUN}$`, 'u');
const ROM_DO = '(?:kar|karo|kardo|kar do|kro|krdo|karein|kare|karna|kar dijiye|kar dein)';
const ROM_OFF = new RegExp(
  `^(?:${NOUN} (?:band|bandh|bund) ${ROM_DO}|(?:band|bandh|bund) ${ROM_DO} ${NOUN})$`,
  'u',
);
const ROM_ON = new RegExp(
  `^(?:${NOUN} (?:chalu|shuru|on|start) ${ROM_DO}|(?:chalu|shuru|start) ${ROM_DO} ${NOUN})$`,
  'u',
);
const HI_DO = '(?:करो|करें|करिए|कीजिए|कर दो|कर दें|कर दीजिए|कर दीजिये|करना)';
const HI_OFF = new RegExp(`^(?:${NOUN} बंद ${HI_DO}|बंद ${HI_DO} ${NOUN})$`, 'u');
const HI_ON = new RegExp(
  `^(?:${NOUN} (?:चालू|शुरू|ऑन|स्टार्ट) ${HI_DO}|(?:चालू|शुरू|ऑन|स्टार्ट) ${HI_DO} ${NOUN})$`,
  'u',
);
/** A lone stop word (the words `assistant-sales` already reads as "no thanks"). */
const BARE = new RegExp(
  `^(?:stop(?: it| messages?| messaging| sending)?|stopp|unsubscribe|unsub|opt ?out|(?:band|bandh|bas) ${ROM_DO}|(?:बंद|बस) ${HI_DO}|रुको)$`,
  'u',
);

/** What a WhatsApp text means for the person's WhatsApp updates; `null` = an ordinary message. */
export function classifyOptMessage(text: string): OptMessage | null {
  if (text.length > MAX_LENGTH * 3) return null;
  const t = normalise(text);
  if (t === '' || t.length > MAX_LENGTH) return null;
  if (EN_OFF.test(t) || ROM_OFF.test(t) || HI_OFF.test(t)) return 'stop_notifications';
  if (EN_ON.test(t) || ROM_ON.test(t) || HI_ON.test(t)) return 'start_notifications';
  if (BARE.test(t)) return 'bare_stop';
  return null;
}
