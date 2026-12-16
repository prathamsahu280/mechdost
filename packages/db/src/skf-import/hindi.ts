/**
 * Hindi for the SKF import (hard rule 10). Part types, kit descriptions and common vehicle names are translated word by
 * word; the brand (SKF), part numbers, bearing numbers and any vehicle name without an entry stay in Latin script (they
 * are brand, model and code names). A generic word with no entry is listed as untranslated and stops a real run until it
 * is added here.
 */

/** Generic words of part types and kit descriptions (lower case). */
export const PART_WORDS_HI: Readonly<Record<string, string>> = {
  // part types
  brake: 'ब्रेक',
  brakes: 'ब्रेक',
  shoe: 'शू',
  shoes: 'शू',
  pad: 'पैड',
  pads: 'पैड',
  disc: 'डिस्क',
  drum: 'ड्रम',
  lining: 'लाइनिंग',
  linings: 'लाइनिंग',
  clutch: 'क्लच',
  plate: 'प्लेट',
  plates: 'प्लेट',
  pressure: 'प्रेशर',
  friction: 'फ़्रिक्शन',
  chain: 'चेन',
  sprocket: 'स्प्रोकेट',
  sprockets: 'स्प्रोकेट',
  kit: 'किट',
  cable: 'केबल',
  cables: 'केबल',
  accelerator: 'एक्सीलरेटर',
  throttle: 'थ्रॉटल',
  speedometer: 'स्पीडोमीटर',
  choke: 'चोक',
  steering: 'स्टीयरिंग',
  race: 'रेस',
  column: 'कॉलम',
  suspension: 'सस्पेंशन',
  belt: 'बेल्ट',
  belts: 'बेल्ट',
  drive: 'ड्राइव',
  timing: 'टाइमिंग',
  fan: 'फ़ैन',
  ribbed: 'रिब्ड',
  tensioner: 'टेंशनर',
  idler: 'आइडलर',
  pulley: 'पुली',
  shock: 'शॉक',
  absorber: 'एब्ज़ॉर्बर',
  strut: 'स्ट्रट',
  mount: 'माउंट',
  mounting: 'माउंटिंग',
  top: 'टॉप',
  ball: 'बॉल',
  joint: 'जॉइंट',
  tie: 'टाई',
  rod: 'रॉड',
  end: 'एंड',
  arm: 'आर्म',
  control: 'कंट्रोल',
  bush: 'बुश',
  link: 'लिंक',
  stabiliser: 'स्टेबिलाइज़र',
  stabilizer: 'स्टेबिलाइज़र',
  rack: 'रैक',
  boot: 'बूट',
  // bearings
  bearing: 'बेयरिंग',
  bearings: 'बेयरिंग',
  wheel: 'व्हील',
  hub: 'हब',
  unit: 'यूनिट',
  engine: 'इंजन',
  gearbox: 'गियरबॉक्स',
  gear: 'गियर',
  transmission: 'ट्रांसमिशन',
  release: 'रिलीज़',
  pilot: 'पायलट',
  deep: 'डीप',
  groove: 'ग्रूव',
  angular: 'एंगुलर',
  contact: 'कॉन्टैक्ट',
  roller: 'रोलर',
  tapered: 'टेपर्ड',
  taper: 'टेपर',
  needle: 'नीडल',
  thrust: 'थ्रस्ट',
  cylindrical: 'सिलिंड्रिकल',
  spherical: 'स्फ़ेरिकल',
  self: 'सेल्फ़',
  aligning: 'अलाइनिंग',
  sealed: 'सील्ड',
  shielded: 'शील्डेड',
  open: 'ओपन',
  insert: 'इन्सर्ट',
  pillow: 'पिलो',
  block: 'ब्लॉक',
  housing: 'हाउसिंग',
  general: 'सामान्य',
  purpose: 'उपयोग',
  // kit descriptions
  set: 'सेट',
  sets: 'सेट',
  of: 'के',
  nos: 'नग',
  no: 'नग',
  pcs: 'नग',
  pc: 'नग',
  piece: 'नग',
  pieces: 'नग',
  brg: 'बेयरिंग',
  brgs: 'बेयरिंग',
  front: 'फ्रंट',
  rear: 'रियर',
  left: 'लेफ़्ट',
  right: 'राइट',
  main: 'मेन',
  shaft: 'शाफ़्ट',
  crank: 'क्रैंक',
  cam: 'कैम',
  axle: 'एक्सल',
  with: 'के साथ',
  without: 'के बिना',
  and: 'और',
  per: 'प्रति',
  one: 'एक',
  inner: 'इनर',
  outer: 'आउटर',
  pair: 'जोड़ी',
  per_side: 'प्रति साइड',
  upper: 'अपर',
  lower: 'लोअर',
  side: 'साइड',
  both: 'दोनों',
  motorcycle: 'मोटरसाइकिल',
  scooter: 'स्कूटर',
  cvt: 'CVT',
  oil: 'ऑयल',
  seal: 'सील',
  seals: 'सील',
  spacer: 'स्पेसर',
  washer: 'वॉशर',
  nut: 'नट',
  bolt: 'बोल्ट',
  plus: 'प्लस',
  kits: 'किट',
};

const SPECIAL_HI: Readonly<Record<string, string>> = {
  'f&r': 'फ्रंट और रियर',
  '&': 'और',
  '+': '+',
};

/** Common Indian makes (lower case). */
export const MAKES_HI: Readonly<Record<string, string>> = {
  hero: 'हीरो',
  'hero motocorp': 'हीरो मोटोकॉर्प',
  'hero honda': 'हीरो होंडा',
  honda: 'होंडा',
  yamaha: 'यामाहा',
  bajaj: 'बजाज',
  suzuki: 'सुज़ुकी',
  'royal enfield': 'रॉयल एनफ़ील्ड',
  mahindra: 'महिंद्रा',
  maruti: 'मारुति',
  'maruti suzuki': 'मारुति सुज़ुकी',
  hyundai: 'हुंडई',
  tata: 'टाटा',
  toyota: 'टोयोटा',
  ford: 'फ़ोर्ड',
  renault: 'रेनो',
  nissan: 'निसान',
  kia: 'किआ',
  volkswagen: 'फ़ोक्सवैगन',
  skoda: 'स्कोडा',
  chevrolet: 'शेवरले',
  ashok: 'अशोक',
  leyland: 'लेलैंड',
  eicher: 'आयशर',
  piaggio: 'पियाजियो',
  atul: 'अतुल',
};

/** Common two-wheeler model words (lower case); a word with no entry stays in Latin script. */
export const MODEL_WORDS_HI: Readonly<Record<string, string>> = {
  splendor: 'स्प्लेंडर',
  passion: 'पैशन',
  glamour: 'ग्लैमर',
  pro: 'प्रो',
  plus: 'प्लस',
  deluxe: 'डीलक्स',
  super: 'सुपर',
  shine: 'शाइन',
  unicorn: 'यूनिकॉर्न',
  dream: 'ड्रीम',
  victor: 'विक्टर',
  fascino: 'फ़ैसिनो',
  ray: 'रे',
  platina: 'प्लैटिना',
  pulsar: 'पल्सर',
  discover: 'डिस्कवर',
  activa: 'एक्टिवा',
  jupiter: 'जुपिटर',
  apache: 'अपाचे',
  sport: 'स्पोर्ट',
  star: 'स्टार',
  city: 'सिटी',
  achiever: 'अचीवर',
  karizma: 'करिज्मा',
  hunk: 'हंक',
  pleasure: 'प्लेज़र',
  street: 'स्ट्रीट',
  sleek: 'स्लीक',
  joy: 'जॉय',
  dawn: 'डॉन',
  ambition: 'एम्बिशन',
  xtreme: 'एक्सट्रीम',
  maestro: 'मेस्ट्रो',
  destini: 'डेस्टिनी',
  swift: 'स्विफ़्ट',
  alto: 'ऑल्टो',
  bolero: 'बोलेरो',
  scorpio: 'स्कॉर्पियो',
  i10: 'i10',
};

/** Words of the vehicle names the Hindi check may leave in Latin script (all letters of 3+ in make and model texts). */
export const latinWordsOf = (text: string): string[] =>
  (text.match(/[A-Za-z]{3,}/g) ?? []).map((w) => w.toLowerCase());

/** Word-by-word Hindi of a part text; `missing` collects the generic words with no entry. Tokens with a digit stay as printed. */
export function partTextHi(text: string, missing: Set<string>): string {
  return text
    .replace(/\bset of (\d+)\b/gi, '$1 का सेट')
    .split(/(\s+)/)
    .map((tok) => {
      if (/^\s*$/.test(tok)) return tok;
      if (/[\u0900-\u097F]/.test(tok)) return tok;
      const special = SPECIAL_HI[tok.toLowerCase()];
      if (special) return special;
      if (/\d/.test(tok)) return tok;
      return tok.replace(/[A-Za-z]+/g, (w) => {
        const hit = PART_WORDS_HI[w.toLowerCase()];
        if (hit) return hit;
        if (w.length < 3) return w;
        missing.add(w.toLowerCase());
        return w;
      });
    })
    .join('');
}

/** A vehicle make or model in Hindi where its words are known; unknown words stay Latin (model names). */
export function vehicleHi(text: string, nameHi: string | null = null): string {
  if (nameHi) return nameHi;
  const whole = MAKES_HI[text.toLowerCase()];
  if (whole) return whole;
  return text.replace(/[A-Za-z]+/g, (w) => MODEL_WORDS_HI[w.toLowerCase()] ?? MAKES_HI[w.toLowerCase()] ?? w);
}
