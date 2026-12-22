import { declinesSales, hasTrouble } from '@mechdost/shared/assistant-sales';
import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import { wantsHumanAgent } from '@mechdost/shared/whatsapp-autoreply';
import { normaliseSpoken } from './part-kind';
import { hitBrandSlug, namedBrands } from './search-words';
import { isVehicleName } from './thread-facts';

/**
 * Is this message a shopping question and nothing else? (review 2026-12-22). Asked only when the model provider fails and
 * code alone must choose between showing products and giving the support number. "My battery order has not arrived" and "I
 * want to talk to a person about my Exide battery" name products too, so naming one proves nothing.
 *
 * The rule is positive: EVERY word must be one we can explain (a product, a brand, a size or part number, a vehicle, a PIN,
 * a buying phrase, a greeting). One word left over ("arrived", "warranty", "phasa", "change") means something else is going
 * on, or that we do not know, and the answer is no. There is deliberately no list of complaints to keep up to date. Words
 * about people and ownership ("my", "I have", "meri") count only inside a known phrase ("for my Activa", "do you have").
 * A wrong "no" costs a shopper one product list; a wrong "yes" sends a sales list to someone in trouble.
 */
export interface ShoppingRead {
  /** Every word is explained and a product, brand or code is named. */
  clear: boolean;
  /** Every word is explained (a greeting, a vehicle or a PIN alone too). */
  explained: boolean;
  /** Something to buy is named. */
  product: boolean;
  /** A vehicle model is named: what we show is a suggestion for it, not a confirmed fit. */
  vehicle: boolean;
  /** Part numbers, sizes, grades and capacities named: a product must show each one to be "what was asked". */
  codes: string[];
  /** Brands named, as written: the same. */
  brands: string[];
  /** The words nothing explains (tests and tuning only, never logged: the customer's words). */
  unexplained: string[];
}

const set = (words: string) => new Set(words.normalize('NFC').split(/\s+/u).filter(Boolean));

const PRODUCTS = set(`
  battery batteries inverter ups tyre tyres tire tires tube tubes oil oils tel lubricant lubricants lube grease coolant
  filter filters pad pads shoe shoes clutch belt belts cable cables gasket gaskets shocker shockers absorber horn horns
  bearing bearings chain chains sprocket sprockets plug plugs bulb bulbs wiper wipers fluid polish spray
  बैटरी बैटरियाँ बैटरियां इन्वर्टर इनवर्टर टायर टायर्स ट्यूब तेल ऑयल लुब्रिकेंट लुब्रिकेंट्स ग्रीस कूलेंट फिल्टर फ़िल्टर पैड क्लच
  बेल्ट पट्टा केबल गैस्केट शॉकर हॉर्न बेयरिंग बियरिंग चेन प्लग बल्ब वाइपर`);
/** Words that describe a product; alone they are not one ("engine" may be a problem with the engine). */
const DESCRIBES = set(`
  engine gear brake spark disc drum plate front rear tubeless radial synthetic semi fully mineral petrol diesel cng इंजन गियर ब्रेक स्पार्क प्लेट ट्यूबलेस रेडियल सिंथेटिक पेट्रोल डीजल डीज़ल`);
const BRANDS = set(`
  exide amaron servo castrol mobil hp hpcl bpcl mak iocl mrf ceat apollo jk skf motul
  एक्साइड अमारॉन अमरोन सर्वो एचपी बीपीसीएल एमआरएफ सिएट सीएट अपोलो कैस्ट्रॉल मोटुल`);
const BRAND_PAIRS = set(`tata_green hindustan_petroleum bharat_petroleum indian_oil टाटा_ग्रीन`);
/** Words that make it a question about buying. "My Activa battery" alone is not one; "my Activa battery price" is. */
const ASKS = set(`
  price prices rate rates cost costs buy purchase need want looking show list available availability stock which
  chahiye chahie chaiye chahiyen batao bataiye bataye bataiyega dikhao dikhaiye dijiye dedo daam dam keemat kimat bhav kitna
  kitne kitni milega milegi milenge milta milti lena leni kharidna kharidni kaunsa kaunsi konsa konsi
  चाहिए बताओ बताइए बताएं बताएँ बताइये दिखाओ दिखाइए दीजिए दीजिये कीमत क़ीमत दाम रेट भाव प्राइस कितना कितने कितनी मिलेगा मिलेगी मिलेंगे
  मिलता मिलती उपलब्ध लेना लेनी खरीदना खरीदनी ख़रीदना ख़रीदनी कौनसा कौनसी लिस्ट`);
/** What kind they would like; praise uses the same words, so they do not make it a question. */
const LIKES = set(`
  best good cheap cheaper cheapest options sizes genuine original new latest
  sasta sasti saste accha acchi acha achi achha achhi badhiya naya nayi naye
  सस्ता सस्ती सस्ते अच्छा अच्छी अच्छे बढ़िया नया नई नए असली`);
/** "Is", "hai": a statement ("the battery is new", "battery acchi hai") unless something makes it a question. */
const STATES = set(`is are hai hain h है हैं`);
/** Joining words that say nothing by themselves. */
const JOINS = set(`
  a an and any for in of or some the there to type types with brand brands product products item items size
  company one two three four ek koi kuch ka ke ki ko liye me mein mai aur ya bhi wala wale wali to toh
  एक कोई कुछ का के की को लिए में और या भी वाला वाले वाली तो कंपनी ब्रांड प्रोडक्ट साइज साइज़`);
const TALK = set(`
  hi hii hiii hello helo hey namaste namaskar please pls plz kindly sir madam mam ji bhai bhaiya bhaiyya bro boss
  dear yaar dost ok okay team mechdost
  नमस्ते नमस्कार हेलो हैलो हाय कृपया प्लीज प्लीज़ सर मैडम जी भाई भैया भइया यार`);
/** Thanks for something bought, or for the answer to come: only beside a question. */
const THANKS = set(`thanks thank dhanyavad shukriya धन्यवाद शुक्रिया`);
const VEHICLE_WORDS = set(`
  car cars bike bikes scooter scooty motorcycle truck tractor auto rickshaw bus suv vehicle gaadi gadi gaari gari
  कार बाइक गाड़ी स्कूटर स्कूटी ट्रक ट्रैक्टर ऑटो रिक्शा बस मोटरसाइकिल`);
const OWN = set(
  `my our mera meri mere apni apne apna hamari hamare hamara मेरा मेरी मेरे अपनी अपने अपना हमारी हमारे हमारा`,
);
const DELIVERY = set(
  `deliver delivery at on par pe pin pincode code hogi hoga डिलीवरी डिलिवरी पिन पिनकोड कोड पर होगी होगा`,
);
const QUANTITY = set(`piece pieces pcs pc nos set sets pair पीस सेट जोड़ी`);
const CODE_WORDS = set(`part number no num sku code model पार्ट नंबर नम्बर मॉडल कोड`);

/**
 * Whole phrases with people in them; the words count only here ("do you have" is a question, "I have" is not). \`_ASK_\`
 * phrases also make it a buying question. Applied to the words joined with single spaces.
 */
const ASK_PHRASES: readonly RegExp[] = [
  /\b(?:do|does)\s+(?:you|u|mechdost)\s+(?:guys\s+)?(?:have|sell|keep|stock)\b/gu,
  /\b(?:you|u)\s+have\b/gu,
  /\b(?:i|we)\s+(?:want|need|require|am\s+looking|are\s+looking|would\s+like)\b/gu,
  /\bi\s?m\s+looking\b/gu,
  /\b(?:can|could)\s+(?:i|we|you|u)\s+(?:please\s+)?(?:buy|get|show|tell|give|share)\b/gu,
  /\b(?:show|tell|give)\s+(?:me|us)\b/gu,
  /\bhow\s+(?:much|(?:can\s+i|i\s+can)\s+(?:buy|get))\b/gu,
  /\b(?:rate|price|daam|list)\s+(?:bhejo|bhej\s+do|bhejiye)\b/gu,
  /\b(?:list|rate|price|daam)\s+(?:de\s+do|do)\b|\b(?:de\s+do|de\s+dijiye|bata\s+do|dikha\s+do)\b/gu,
  /\bchahiye\s+(?:tha|thi)\b/gu,
  // "for my Activa", "meri gaadi ke liye": to buy something for it.
  /\bfor\s+(?:my|our)(?=\s+§(?:model|vehicle))/gu,
  /(?<=^|\s)(?:meri|mere|mera|apni|apne|hamari|hamare|मेरी|मेरे|मेरा|अपनी|अपने|हमारी|हमारे)(?=\s+§(?:model|vehicle)\s+(?:ke\s+liye|के\s+लिए))/gu,
  /(?:आप|आपके)\s+पास/gu,
  /\b(?:aapke|apke|aap\s+ke|tumhare)\s+(?:paas|pas)\b/gu,
  // "Kaun sa tyre", not "tyre wala kaun hai".
  /\b(?:kaun|kon)\s+s[aei]\b|कौन\s+(?:सा|सी|से)/gu,
  /(?:बता|दिखा|दे)\s+दो/gu,
  /चाहिए\s+(?:था|थी)/gu,
];
const TALK_PHRASES: readonly RegExp[] = [
  /\bgood\s+(?:morning|afternoon|evening|day)\b/gu,
  /\bhow\s+(?:are|r)\s+(?:you|u)\b/gu,
  /\b(?:kaise|kese)\s+(?:ho|hain|hai)(?:\s+aap)?\b/gu,
  /\b(?:kya\s+haal(?:\s+(?:hai|chaal))?|ram\s+ram)\b/gu,
  /(?<=\bthank)\s+(?:you|u)\b/gu,
  /\b(?:mujhe|muje|mujhko|hume|hamko|humko|hame|hamein|humein)\b/gu,
  /\bjust\b/gu,
  /\b(?:maintenance\s+free|heavy\s+duty)\b/gu,
  /(?:मुझे|मुझको|हमें|हमको)(?=\s|$)/gu,
  /(?:कैसे\s+(?:हो|हैं)(?:\s+आप)?|राम\s+राम)/gu,
  /\b(?:milega|milegi|hai|available)\s+(?:ya|or)\s+(?:nahi|nahin|not)\b/gu,
];

/** Sizes, grades and capacities, found before words are split. */
const TYRE_SIZE =
  /(?<![\p{L}\p{N}./])(?:\d{2,3}\s?\/\s?\d{2,3}(?:\s?-?\s?(?:z?r)?\s?-?\s?\d{2}(?!\d))?|\d{1,2}\.\d{2}\s?-\s?\d{2}(?!\d))/gu;
const GRADE = /(?<![\p{L}\p{N}])\d{1,2}\s?w\s?-?\s?\d{2,3}(?!\p{N})/gu;
const AMOUNT =
  /(?<![\p{L}\p{N}])\d+(?:\.\d+)?\s?(?:ah|volts?|v|ml|ltrs?|litres?|liters?|l|kgs?|kg|gm|लीटर|वोल्ट)(?![\p{L}\p{N}])/gu;
const VEHICLE_VARIANT = /^(?:\d{2,4}(?:cc)?|[1-9]g|[24]v|bs[346]|bs|iv|vi)$/u;

const OK_EMOJI = /🙏|😊|🙂|👍|👋/gu;
const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const OURS = [PRODUCTS, BRANDS, DESCRIBES, VEHICLE_WORDS, ASKS, LIKES, STATES, JOINS, TALK, THANKS];
/** Longer than this is a story, not a shopping question. */
const MAX_CHARS = 200;

const NOT_CLEAR: ShoppingRead = {
  clear: false,
  explained: false,
  product: false,
  vehicle: false,
  codes: [],
  brands: [],
  unexplained: [],
};

export function readShopping(
  text: string,
  vehicles: readonly VehicleIndexItem[],
  /** Codes the catalogue itself confirmed (they may look like a PAN or a phone number). */
  confirmed: readonly string[] = [],
): ShoppingRead {
  if (text.length > MAX_CHARS || hasTrouble(text) || declinesSales(text) || wantsHumanAgent(text))
    return NOT_CLEAR;
  let s = normaliseSpoken(
    text
      .normalize('NFC')
      .replace(/[०-९]/gu, (d) => String(DEVANAGARI_DIGITS.indexOf(d)))
      .replace(/\u200b|\u200c|\u200d|\u200e|\u200f|\ufe0f/gu, ''),
  )
    .replace(OK_EMOJI, ' ')
    .toLowerCase()
    .replace(/[’']/gu, ' ');
  // Any other picture (an angry face, a broken heart) is a word we cannot explain.
  if (/\p{Extended_Pictographic}/u.test(s)) return NOT_CLEAR;

  const codes: string[] = [];
  const takeCode = (m: string): string => {
    codes.push(m.trim());
    return ' §code ';
  };
  for (const c of confirmed) s = s.replaceAll(c.toLowerCase(), () => takeCode(c.toLowerCase()));
  s = s.replace(TYRE_SIZE, takeCode).replace(GRADE, takeCode);

  // Vehicles before amounts ("Activa 6G", "Apache 160 4V"), longest name first.
  let words = s
    .split(/[\s,;:!?()"“”।|+]+/u)
    .flatMap((w) => (/^\p{L}+(?:\/\p{L}+)+$/u.test(w) ? w.split('/') : [w]))
    .map((w) => (w.startsWith('§') ? w : w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '')))
    .filter((w) => w !== '');
  let vehicle = false;
  for (let size = 4; size >= 1; size -= 1)
    for (let i = 0; i + size <= words.length; i += 1) {
      const name = words.slice(i, i + size);
      if (name.some((w) => w.startsWith('§')) || !isVehicleName(vehicles, name.join(' '))) continue;
      // A word of ours that is also a model's name ("spark plug" is not a Chevrolet Spark).
      if (size === 1 && OURS.some((words) => words.has(name[0] ?? ''))) continue;
      words.splice(i, size, '§model');
      while (VEHICLE_VARIANT.test(words[i + 1] ?? '')) words.splice(i + 1, 1);
      vehicle = true;
    }
  words = words.map((w) => (VEHICLE_WORDS.has(w) ? '§vehicle' : w));

  s = words.join(' ').replace(AMOUNT, takeCode);
  let asks = text.includes('?');
  for (const re of ASK_PHRASES)
    s = s.replace(re, () => {
      asks = true;
      return ' ';
    });
  for (const re of TALK_PHRASES) s = s.replace(re, ' ');
  words = s.split(/\s+/u).filter((w) => w !== '');

  const pin = words.some((w) => /^[1-9]\d{5}$/u.test(w));
  const brands: string[] = [];
  const unexplained: string[] = [];
  let product = false;
  let owned = false;
  let states = false;
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i] ?? '';
    const next = words[i + 1] ?? '';
    if (w === '§code') product = true;
    else if (w === '§model' || w === '§vehicle') continue;
    else if (BRAND_PAIRS.has(`${w}_${next}`)) {
      brands.push(`${w} ${next}`);
      product = true;
      i += 1;
    } else if (BRANDS.has(w)) {
      brands.push(w);
      product = true;
    } else if (PRODUCTS.has(w)) product = true;
    else if (ASKS.has(w)) asks = true;
    else if (STATES.has(w) || THANKS.has(w)) states = true;
    // "Battery hai kya" asks; "battery ka kya" ("what about my battery?") does not say what.
    else if (
      (w === 'kya' || w === 'what' || w === 'क्या') &&
      (!/^(?:ka|ki|ke|का|की|के)$/u.test(words[i - 1] ?? '') || ASKS.has(next))
    )
      asks = true;
    else if (JOINS.has(w) || LIKES.has(w) || DESCRIBES.has(w) || TALK.has(w)) continue;
    // "for my Activa", "meri gaadi ke liye": never "my battery", "meri battery".
    else if (OWN.has(w) && next.startsWith('§') && next !== '§code') owned = true;
    // "lubricants from Servo": from a brand, not "from you".
    else if (w === 'from' && (BRANDS.has(next) || BRAND_PAIRS.has(`${next}_${words[i + 2] ?? ''}`))) continue;
    else if (pin && (DELIVERY.has(w) || /^[1-9]\d{5}$/u.test(w))) continue;
    else if (/^(?:[1-9]|1\d|20)$/u.test(w) && (PRODUCTS.has(next) || QUANTITY.has(next) || BRANDS.has(next)))
      continue;
    else if (QUANTITY.has(w) && /^(?:[1-9]|1\d|20)$/u.test(words[i - 1] ?? '')) continue;
    // The vehicle's year ("Swift ke liye 2018").
    else if (vehicle && /^(?:19|20)\d{2}$/u.test(w)) continue;
    else if (CODE_WORDS.has(w) && /^(?:§code|(?=.*\d)[a-z0-9][a-z0-9._/-]*|no|number|नंबर)$/u.test(next))
      continue;
    // Letters with digits, or a long number: a part number or a battery code ("90915-yzzd3", "z4", "6309").
    else if (/^(?=.*\d)(?:(?=.*[a-z])[a-z0-9][a-z0-9._/-]*|\d{4,9})$/u.test(w) && !/^[1-9]\d{5}$/u.test(w)) {
      codes.push(w);
      product = true;
    } else unexplained.push(w);
  }
  const explained = unexplained.length === 0;
  return {
    // "Meri gaadi ki battery", "battery acchi hai", "thanks for the battery": a statement, so it needs a question beside it.
    clear: explained && product && (asks || (!owned && !states)),
    explained,
    product,
    vehicle,
    codes,
    brands,
    unexplained,
  };
}

/** Units people write in several ways; the rest of a code must read the same on the product. */
const UNIT: readonly (readonly [RegExp, string])[] = [
  [/^(?:l|ltrs?|litres?|liters?|लीटर)$/u, '(?:l|ltrs?|litres?|liters?)'],
  [/^(?:v|volts?|वोल्ट)$/u, '(?:v|volts?)'],
  [/^(?:kgs?)$/u, 'kgs?'],
  [/^(?:gm|g)$/u, '(?:gm|g)'],
];

/** `code` as written on a product: same letters and numbers, any spaces or dashes, never inside a longer one ("180/100-17"). */
function shows(shown: string, code: string): boolean {
  const groups = code.toLowerCase().match(/\d+|\p{L}[\p{L}\p{M}]*/gu) ?? [];
  if (groups.length === 0) return false;
  const tyre = /\d\s?\//u.test(code);
  const parts = groups
    .filter((g) => !(tyre && /^z?r$/u.test(g)))
    .map((g) => UNIT.find(([re]) => re.test(g))?.[1] ?? g);
  const gap = tyre ? '[\\s./-]*(?:z?r)?[\\s-]*' : '[\\s./-]*';
  return new RegExp(`(?<![\\p{L}\\p{N}./])${parts.join(gap)}(?![\\p{L}\\p{N}])`, 'u').test(
    shown.toLowerCase(),
  );
}

/**
 * The cards that are what was asked for: every part number, size, grade, capacity and brand in the message is on the card.
 * `exact`: the catalogue matched the part number itself, which a card may not print.
 */
export function cardsAsked<T extends { title: string; subtitle: string | null }>(
  cards: readonly T[],
  asked: Pick<ShoppingRead, 'codes' | 'brands'>,
  exact: boolean,
): T[] {
  return cards.filter((c) => {
    const shown = `${c.title} ${c.subtitle ?? ''}`;
    if (!exact && !asked.codes.every((code) => shows(shown, code))) return false;
    const onCard = hitBrandSlug({ brand: c.title });
    // Two brands named ("Exide or Amaron"): a card of either is what was asked.
    return (
      asked.brands.length === 0 ||
      asked.brands.some((b) => {
        const slugs = namedBrands(b);
        return slugs.length > 0 ? onCard !== null && slugs.includes(onCard) : shows(shown, b);
      })
    );
  });
}

/** Stuck with a vehicle that does not run, in the words people use. Only chooses the roadside answer over the plain one. */
const VEHICLE_STOPPED =
  /\b(?:gaa?di|gaari|car|bike|scooty|scooter|truck|auto|tractor|engine|vehicle)\b[^.?!]{0,40}\bband\s+(?:ho|pad)\s+gay\w*|(?:गाड़ी|कार|बाइक|स्कूटी|स्कूटर|ट्रक|ऑटो|इंजन)[^।?!]{0,40}बंद\s+(?:हो|पड़)\s+ग/iu;
const STRANDED =
  /\b(?:stuck|stranded|broke(?:n)?\s+down|break\s?down|tow(?:ing)?|(?:won'?t|not|doesn'?t|isn'?t)\s+start(?:ing)?|flat\s+tyre)\b|\b(?:phan?s|fan?s)(?:a|e|i|aa)?\s+(?:hu|hoon|hun|hain|hai|gay\w*|ga(?:ya|yi))\b|\b(?:rast[ea]|raaste|highway|sadak|road)\s+(?:me|mein|pe|par)\b|\bstart\s+na?hi\w*|फँस|फंस|रास्ते\s+(?:में|पर)|सड़क\s+पर|हाईवे|हाइवे|स्टार्ट\s+नहीं/iu;
export function isStranded(text: string): boolean {
  const t = text.normalize('NFC').slice(0, 500);
  return STRANDED.test(t) || VEHICLE_STOPPED.test(t);
}
