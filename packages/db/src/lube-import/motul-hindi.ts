import { hindiName } from '../tyre-import/hindi';
import { LUBE_WORDS_HI } from './hindi';

/**
 * Hindi words of the Motul product names (hard rule 10): the generic words are Devanagari, the brand reads "मोटुल" (so a
 * customer who types "मोटुल इंजन ऑयल" finds the products), model names (Tekma, Agri, Perfomax, Irix, Run ...), grades and
 * codes stay in Latin script. Letter runs of the name, lower case; the shared lubricant words (`LUBE_WORDS_HI`) apply too.
 */
export const MOTUL_BRAND_HI = 'मोटुल';

export const MOTUL_WORDS_HI: Readonly<Record<string, string>> = {
  motul: MOTUL_BRAND_HI,
  shampoo: 'शैम्पू',
  car: 'कार',
  bike: 'बाइक',
  helmet: 'हेलमेट',
  visor: 'वाइज़र',
  clean: 'क्लीन',
  cleaner: 'क्लीनर',
  lube: 'ल्यूब',
  paste: 'पेस्ट',
  road: 'रोड',
  maintenance: 'मेंटेनेंस',
  kit: 'किट',
  care: 'केयर',
  glass: 'ग्लास',
  leather: 'लेदर',
  shine: 'शाइन',
  go: 'गो',
  dashboard: 'डैशबोर्ड',
  rat: 'रैट',
  repellent: 'रिपेलेंट',
  tyre: 'टायर',
  repair: 'रिपेयर',
  contact: 'कॉन्टैक्ट',
  electrical: 'इलेक्ट्रिकल',
  microfiber: 'माइक्रोफ़ाइबर',
  body: 'बॉडी',
  cool: 'कूल',
  longlife: 'लॉन्गलाइफ़',
  interior: 'इंटीरियर',
  system: 'सिस्टम',
  petrol: 'पेट्रोल',
  flush: 'फ़्लश',
  expert: 'एक्सपर्ट',
  scooter: 'स्कूटर',
  factory: 'फ़ैक्टरी',
  line: 'लाइन',
  light: 'लाइट',
  medium: 'मीडियम',
  liquid: 'लिक्विड',
  mega: 'मेगा',
  ultimate: 'अल्टीमेट',
  matic: 'मैटिक',
  racing: 'रेसिंग',
  red: 'रेड',
  gel: 'जेल',
  service: 'सर्विस',
  workshop: 'वर्कशॉप',
  and: 'और',
  motion: 'मोशन',
  run: 'रन',
};

const WORDS: Readonly<Record<string, string>> = { ...LUBE_WORDS_HI, ...MOTUL_WORDS_HI };

/** The Hindi form of a Motul product name ("Motul 7100 4T 10W-30" -> "मोटुल 7100 4T 10W-30"). */
export const motulNameHi = (name: string): string => hindiName(name, WORDS).replace(/\s&\s/g, ' और ');
