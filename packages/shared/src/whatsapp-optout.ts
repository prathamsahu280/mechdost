/**
 * Switching WhatsApp updates on or off by a WhatsApp message (founder 2026-12-15: "we wont make it stop if they reply
 * STOP ... rather we can keep it something like stop notifications"). Pure rules shared by the webhook and its tests;
 * the wording of the replies is in the locale files (`waNotices.*`).
 *
 * Only a message that is, as a whole, a request about "notifications" switches anything:
 * - `stop_notifications` / `start_notifications`: "STOP NOTIFICATIONS", "notifications band karo", "नोटिफिकेशन बंद करो",
 *   "start updates", "notifications chalu karo" ... (any case, punctuation, "please", close spellings).
 * - `bare_stop`: a lone "STOP", "unsubscribe", "band karo", "message mat bhejo" ... Ends offers and invites for the number and sales talk;
 *   updates stay on, and the reply says so (founder 2026-12-25).
 * - `start_offers`: "START OFFERS", "offers chalu karo", "ऑफ़र चालू": the way back from a bare stop, also without an account.
 * - Anything else, including sentences that merely contain these words ("stop, galat part bheja", "horn band karo",
 *   "light chalu nahi ho rahi"), and a lone "start" or "chalu karo", is an ordinary message: `null`.
 */
export type OptMessage = 'stop_notifications' | 'start_notifications' | 'bare_stop' | 'start_offers';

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
  // How people address us; never the meaning of a command.
  'bhai',
  'bhaiya',
  'bhaiyya',
  'sir',
  'sirji',
  'madam',
  'yaar',
  'yar',
  'now',
  'ab',
  'भाई',
  'भैया',
  'सर',
  'मैडम',
  'यार',
  'अब',
  'कृपया',
  'जी',
  'सब',
  'सभी',
  'मेरे',
  'मेरी',
]);

/** Lower case, look-alike letters as plain ones, no joiners or nukta, chandrabindu as anusvara, punctuation as spaces: its words. */
export function foldWords(text: string): string[] {
  const base = text
    .normalize('NFKD')
    .replace(/\p{Cf}/gu, '')
    .replace(/़/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/ँ/gu, 'ं')
    .replace(/न्द/gu, 'ंद')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ');
  return base.split(/\s+/u).filter((w) => w !== '');
}

/**
 * Lower case, look-alike letters as plain ones, no invisible joiners (some Hindi keyboards put one into "स्टॉप"), no nukta, chandrabindu as
 * anusvara, "बन्द" as "बंद", punctuation and emoji as spaces, and "S.T.O.P" as one word.
 */
function normalise(text: string): string {
  const words = foldWords(text).filter((w) => !FILLER.has(w));
  const spelled = words.length >= 3 && words.every((w) => /^[a-z]$/u.test(w));
  return words.join(spelled ? '' : ' ');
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
/**
 * No more offers or invites, in the ways people write it (review 2026-12-25: our footer and the policy pages promise that we stop at once
 * when asked): "stop", "स्टॉप", "stop karo", "STOP STOP", "message band karo", "मैसेज मत भेजो", "offers nahi chahiye". Always the whole message;
 * `beginsWithStop` is the wider rule for somebody a campaign wrote to.
 */
const STOP_WORD = '(?:stop|stopp|sttop|स्टॉप|स्टाप|स्टोप)';
const SHUT = '(?:band|bandh|bund|बंद)';
const DO = `(?:${ROM_DO.slice(3, -1)}|kr do|kr|krna|karen|kar dena|${HI_DO.slice(3, -1)}|कर|कर देना)`;
const NO_MORE = '(?: again| any ?more)?';
/** What a campaign is, in people's words; after `normalise`, so "ऑफ़र" is "ऑफर" and "सन्देश" is "संदेश". */
const OFFER =
  '(?:messages?|messeges?|mesages?|massages?|msgs?|sms|offers?|promotions?|promos?|marketing|ads?|invites?|invitations?|मैसेज\\S*|मेसेज\\S*|संदेश\\S*|एसएमएस|ऑफर\\S*|प्रचार|विज्ञापन\\S*|न्योता|न्योते)';
const SEND = '(?:bhejo|bhejna|bhejiye|bhejiyega|bheje|bhejen|bhej|भेजो|भेजना|भेजिए|भेजिये|भेजें|भेजे)';
const NOT = '(?:mat|mt|na|मत|ना|न)';
const NOT_WANTED =
  '(?:nahi|nahin|nai|nhi|nahee|नहीं|नही) (?:chahiye|chahie|chaiye|chahiya|chaahiye|चाहिए|चाहिये)';
const HALT = '(?:rok|roko|रोक|रोको)(?: (?:do|dena|dijiye|दो|देना|दीजिए|दीजिये|दें))?';
const DONT = '(?:do not|dont|don t|never)';
const NUMBER = '(?:number|nambar|numbar|नंबर|नम्बर)';
const REMOVE = `(?:hatao|hata do|hata dijiye|hataiye|nikalo|nikal do|हटाओ|हटा दो|हटा दीजिए|हटाइए|निकालो|निकाल दो|(?:delete|remove|डिलीट)(?: ${DO})?)`;
const BARE = [
  `${STOP_WORD}(?: ${STOP_WORD})*(?: ${DO})?`,
  `${STOP_WORD}(?: it| this| messaging| sending(?: me)?)?(?: ${OFFER})?`,
  `(?:unsubscribe|unsub|opt ?out)(?: from)?(?: ${OFFER})?`,
  `no more ${OFFER}`,
  `(?:${OFFER} )?(?:${SHUT}|bas|बस) ${DO}(?: ${OFFER})?`,
  `${OFFER} (?:${SHUT}|${STOP_WORD})(?: ${DO})?`,
  `${OFFER} ${NOT} (?:${SEND}|${DO})(?: ${OFFER})?`,
  `${NOT} (?:${SEND}|${DO}) ${OFFER}`,
  `${OFFER} ${NOT_WANTED}`,
  `${OFFER} ${HALT}`,
  `${DONT} send(?: me)?(?: any)?(?: more)? ${OFFER}${NO_MORE}`,
  `${DONT} (?:message|msg|text|sms|disturb|contact)(?: me)?${NO_MORE}`,
  `(?:mera |apna |मेरा |अपना )?${NUMBER}(?: (?:list|लिस्ट|सूची))?(?: (?:se|से))? ${REMOVE}`,
  // Not "delete me": that may be about the account.
  `(?:(?:remove|delete) ${NUMBER}|remove me)(?: from(?: your)?(?: list)?)?`,
].map((p) => new RegExp(`^${p}$`, 'u'));

/** The way back: offers and invites again for this number. Not "offers chalu hai kya": that is a question. */
const GIFT = '(?:offers?|invites?|invitations?|promotions?|ऑफर\\S*|न्योता|न्योते)';
const ON = '(?:chalu|shuru|on|start|चालू|शुरू|ऑन|स्टार्ट)';
const OFFERS_ON = [
  `(?:start|enable|resume|restart|turn on|switch on) ${GIFT}`,
  `${GIFT} ${ON}(?: ${DO})?`,
  `${ON} ${DO} ${GIFT}`,
].map((p) => new RegExp(`^${p}$`, 'u'));

/** What a WhatsApp text means for the person's WhatsApp updates; `null` = an ordinary message. */
export function classifyOptMessage(text: string): OptMessage | null {
  if (text.length > MAX_LENGTH * 3) return null;
  const t = normalise(text);
  if (t === '' || t.length > MAX_LENGTH) return null;
  if (EN_OFF.test(t) || ROM_OFF.test(t) || HI_OFF.test(t)) return 'stop_notifications';
  if (EN_ON.test(t) || ROM_ON.test(t) || HI_ON.test(t)) return 'start_notifications';
  if (OFFERS_ON.some((p) => p.test(t))) return 'start_offers';
  if (BARE.some((p) => p.test(t))) return 'bare_stop';
  return null;
}

/** A message this short that begins with a stop word is a stop, when it answers a campaign. */
const SHORT_WORDS = 5;
const FIRST_WORD = /^(?:stop+|sttop|स्टॉप|स्टाप|स्टोप|unsub\w*|band|bandh|bund|बंद|mat|मत|ruko|रुको)$/u;
/** Said about nothing in particular: about an order from most people, about the message from somebody who just got one. */
const REFUSED = [`(?:mujhe |mujhko |muje |hame |मुझे |मुझको |हमें )?${NOT_WANTED}`, `${NOT} ${SEND}`, HALT].map(
  (p) => new RegExp(`^${p}$`, 'u'),
);

/**
 * The wider rule for a number that got a campaign message in the last 30 days: "stop yaar kaun ho", "nahi chahiye", "mat bhejo" end the
 * offers too. An eager stop is the safe mistake there, and the reply says how to get them again. It may still be a question or a complaint
 * ("stop, galat part bheja"), so whoever uses this rule passes the message on as well (review 2026-12-25). Never used for anybody else.
 */
export function beginsWithStop(text: string): boolean {
  if (text.length > MAX_LENGTH * 3) return false;
  const t = normalise(text);
  const words = t.split(' ');
  return (words.length <= SHORT_WORDS && FIRST_WORD.test(words[0] ?? '')) || REFUSED.some((p) => p.test(t));
}
