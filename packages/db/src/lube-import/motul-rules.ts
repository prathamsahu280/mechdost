import type { VehicleType } from '@mechdost/shared/vehicles';
import type { LubeCategory } from './kinds';

/**
 * The hand-checked rules of the Motul import (founder 2026-12-17). Everything the plan decides by a person's reading of
 * the pages, photos and price list sits here, so it can be reviewed in one place; `motul.ts` applies it.
 */

/** Product pages that are the same product (checked on the pages, the price list and the photos); merged into one product. */
export const MOTUL_MERGES: readonly { ids: readonly string[]; name?: string; why: string }[] = [
  {
    ids: ['13795', '13796'],
    why: 'Two Motul pages for the same oil (0.9 L on one, 0.9 L and 1 L on the other); the packs are joined.',
  },
  {
    ids: ['16932', '16933'],
    why: 'Two pages, two SKUs, same pack (3.5 L), same MRP, same photo.',
  },
  {
    ids: ['69135', '69136'],
    why: 'The same Tekma Multi 15W-40 listed for trucks (1, 5, 15 L) and for light commercial vehicles (3 L, "Cargo Special").',
  },
  {
    ids: ['16934', '16935'],
    name: 'Motul 8000 Perfomax 5W-40',
    why: 'The names differ by one letter (PERFOMAX / PERFORMAX); same photo, same pack, same MRP.',
  },
  {
    ids: ['25729', '25731'],
    name: 'Motul CNG Power Plus 20W-50',
    why: 'CNGPP 20W50 and CNGPP 20W50 "1 LTR POUCH": same photo, same 1 L pouch, same MRP.',
  },
  {
    ids: ['23008', '23007'],
    name: 'Motul C1 Chain Clean',
    why: 'C1 Chain Clean in 150 ml and 400 ml: same description, same price list name ("C1 CHAIN CLEAN"), same label on the photos.',
  },
  {
    ids: ['31800', '31920'],
    name: 'Motul Fork Oil Factory Line Light/Medium 7.5W',
    why: 'Same Factory Line Light/Medium 7.5W fork oil on two pages; identical photos, 1 L.',
  },
];

/** Product pages that are left out of the catalogue altogether, with the reason. */
export const MOTUL_NOT_AUTOMOTIVE: Readonly<Record<string, string>> = {
  '72800': 'Gardening product (chainsaw oil Timber 150, 20 L); not for vehicles.',
};

/** A name the website writes wrongly or differently from the label and the price list (checked on the photo and the price list). */
export const MOTUL_NAMES: Readonly<Record<string, { name: string; why: string }>> = {
  '14460': {
    name: 'Motul 4000 Protec 10W-30',
    why: 'The website says OTEC; the can and the price list say Protec.',
  },
  '14461': {
    name: 'Motul 4000 Protec 15W-40',
    why: 'The website says OTEC; the can and the price list say Protec.',
  },
  '14462': {
    name: 'Motul 4000 Protec 20W-50',
    why: 'The website says OTEC; the can and the price list say Protec.',
  },
  '16930': {
    name: 'Motul 8000 Perfomax 0W-20',
    why: 'The website says Performax; the can and the price list say Perfomax.',
  },
  '16932': {
    name: 'Motul 8000 Perfomax 5W-30',
    why: 'The website says Performax; the can and the price list say Perfomax.',
  },
  '16934': {
    name: 'Motul 8000 Perfomax 5W-40',
    why: 'The website says Performax or Perfomax; the can and the price list say Perfomax.',
  },
  '19260': {
    name: 'Motul APP 15W-40 (Auto Power Plus)',
    why: 'The website says APP; the can and the price list say Auto Power Plus.',
  },
  '70404': {
    name: 'Motul Tekma Mega Turbo 15W-40',
    why: 'The website says Tekma Turbo; the can and the price list say Tekma Mega Turbo.',
  },
  '14706': {
    name: 'Motul 4100 Power 5W-30',
    why: 'Written "SAE 5W30" on the website; "SAE" dropped like on the can.',
  },
  '16501': { name: 'Motul 7100 4T 10W-30', why: 'Same words in another order.' },
  '35784': { name: 'Motul M1 Helmet & Visor Clean', why: 'Name as the website writes it.' },
  '57550': {
    name: 'Motul Scooter Expert 4T 10W-30',
    why: 'The price list calls it Scooter Expert LE 10W-30 and the photo says LE; the page name is kept.',
  },
};

/** Pages that were not merged although they look like another page; why. */
export const MOTUL_KEPT_APART: Readonly<Record<string, string>> = {
  '16501':
    'Looks like a second page of Motul 7100 4T 10W-30 (16704) but only this page states API SP and JASO MA2 and the 1.2 L pack, and it has no photo; kept apart as a draft for the founder to judge.',
};

/** Pages whose packs contradict each other: planned as a draft whatever the photo shows. */
export const MOTUL_UNCLEAR_PACKS: Readonly<Record<string, string>> = {
  '15525':
    'The kit is listed with no size (SKU 115477), at 0.8 L (MRP 1126) and at 0.3 kg (MRP 520) under one price list name; the founder must say which kit is sold.',
};

export interface MotulRule {
  category: LubeCategory;
  /** Overrides the vehicle types read from "Range". */
  vehicleTypes?: VehicleType[];
  typeEn?: string;
  typeHi?: string;
  hsn?: string;
}

const SPEC = (typeEn: string, typeHi: string, hsn: string): Partial<MotulRule> => ({ typeEn, typeHi, hsn });

/**
 * Pages whose category is decided by hand (Product ID): the pages with no Motul category, the care products, the additives
 * and the pages whose Range, description or photo show a different use.
 */
export const MOTUL_RULES_BY_ID: Readonly<Record<string, MotulRule>> = {
  // 300V FL Road Racing: the range says Car and Motorcycle, the description and the can say superbikes (4T).
  '13102': { category: 'motorcycle-oil', vehicleTypes: ['2W', '4W'] },
  // Blank category on the website; a 4-stroke motorcycle oil like its 10W-50 sibling.
  '96291': { category: 'motorcycle-oil' },
  // Auto Power Plus: "OEM product meant for diesel 3W vehicles".
  '19260': { category: 'diesel-engine-oil', vehicleTypes: ['3W'] },
  // CNG oils: Expert 15W50 is for CNG three-wheelers, CNG Power Plus for 3-wheelers on CNG, LPG or petrol.
  '25727': { category: 'car-engine-oil', vehicleTypes: ['3W'] },
  '25729': { category: 'car-engine-oil', vehicleTypes: ['3W'] },
  '25731': { category: 'car-engine-oil', vehicleTypes: ['3W'] },
  '34715': { category: 'tractor-agri-oils' },
  // DOT 4: "all types of disc and drum brake systems"; the pack list calls it Multi Segment (cars and motorcycles).
  '27307': { category: 'brake-fluid-fork-oil', vehicleTypes: ['4W', '2W'] },
  '41200': {
    category: 'speciality-oils',
    vehicleTypes: ['4W'],
    ...SPEC('hydraulic fluid for Citroën', 'सिट्रॉएन के लिए हाइड्रोलिक फ़्लूइड', '2710'),
  },
  '23455': { category: 'greases', vehicleTypes: ['2W'] },
  '39496': { category: 'greases' },
  '45704': { category: 'greases' },
  '27099': {
    category: 'speciality-oils',
    ...SPEC('diesel fuel system additive', 'डीज़ल फ़्यूल सिस्टम एडिटिव', '3811'),
  },
  '46554': {
    category: 'speciality-oils',
    ...SPEC('petrol fuel system additive', 'पेट्रोल फ़्यूल सिस्टम एडिटिव', '3811'),
  },
  '29316': {
    category: 'speciality-oils',
    vehicleTypes: ['4W', '2W'],
    ...SPEC('engine flush additive', 'इंजन फ़्लश एडिटिव', '3811'),
  },
  // Maintenance & Care: by what the product does.
  '19780': {
    category: 'cleaners-shampoos',
    ...SPEC('parts washer cleaner', 'पार्ट्स वॉशर क्लीनर', '3402'),
  },
  '21560': { category: 'cleaners-shampoos', ...SPEC('car and bike shampoo', 'कार और बाइक शैम्पू', '3402') },
  '23008': { category: 'cleaners-shampoos', ...SPEC('chain cleaner spray', 'चेन क्लीनर स्प्रे', '3814') },
  '20509': { category: 'cleaners-shampoos', ...SPEC('brake cleaner spray', 'ब्रेक क्लीनर स्प्रे', '3814') },
  '65802': {
    category: 'cleaners-shampoos',
    ...SPEC('electrical contact cleaner spray', 'इलेक्ट्रिकल कॉन्टैक्ट क्लीनर स्प्रे', '3814'),
  },
  '35175': { category: 'cleaners-shampoos', ...SPEC('glass cleaner', 'ग्लास क्लीनर', '3402') },
  '35783': { category: 'cleaners-shampoos', ...SPEC('helmet care kit', 'हेलमेट केयर किट', '3402') },
  '35784': {
    category: 'cleaners-shampoos',
    ...SPEC('helmet and visor cleaner', 'हेलमेट और वाइज़र क्लीनर', '3402'),
  },
  '35785': {
    category: 'cleaners-shampoos',
    ...SPEC('helmet interior cleaner', 'हेलमेट इंटीरियर क्लीनर', '3402'),
  },
  '41320': { category: 'cleaners-shampoos', ...SPEC('leather cleaner spray', 'लेदर क्लीनर स्प्रे', '3402') },
  '26505': {
    category: 'polishes-waxes',
    ...SPEC('dashboard and body shine spray', 'डैशबोर्ड और बॉडी शाइन स्प्रे', '3405'),
  },
  '58208': { category: 'polishes-waxes', ...SPEC('shine spray', 'शाइन स्प्रे', '3405') },
  '23321': { category: 'care-greases', ...SPEC('chain lubricant spray', 'चेन ल्यूब्रिकेंट स्प्रे', '3403') },
  '28503': {
    category: 'care-greases',
    ...SPEC('multi-purpose lubricant spray', 'मल्टीपर्पज़ ल्यूब्रिकेंट स्प्रे', '3403'),
  },
  '28501': {
    category: 'care-greases',
    ...SPEC('multi-purpose lubricant spray', 'मल्टीपर्पज़ ल्यूब्रिकेंट स्प्रे', '3403'),
  },
  '15525': { category: 'care-greases', ...SPEC('chain maintenance kit', 'चेन मेंटेनेंस किट', '3403') },
  '48080': { category: 'aerosol-sprays', ...SPEC('rat repellent spray', 'रैट रिपेलेंट स्प्रे', '3808') },
  '75101': { category: 'aerosol-sprays', ...SPEC('tyre repair spray', 'टायर रिपेयर स्प्रे', '3506') },
  '29090': { category: 'car-care-products', ...SPEC('engine care kit', 'इंजन केयर किट', '3811') },
  '85436': { category: 'cloths-accessories', ...SPEC('microfibre cloth', 'माइक्रोफ़ाइबर कपड़ा', '6307') },
};

/**
 * What each family is, in the first line of the description (the category's line is too general: "brake fluid or fork oil",
 * "car engine oil" for a three-wheeler CNG oil). Motorcycle and scooter oils are decided by the JASO class, see `motul.ts`.
 */
export const MOTUL_TYPE_BY_FAMILY: Readonly<Record<string, { en: string; hi: string }>> = {
  'dot-4': { en: 'brake fluid', hi: 'ब्रेक फ़्लूइड' },
  rbf: { en: 'brake and clutch fluid', hi: 'ब्रेक और क्लच फ़्लूइड' },
  'fork-oil': { en: 'fork oil', hi: 'फ़ोर्क ऑयल' },
  'gear-mega': { en: 'gear oil', hi: 'गियर ऑयल' },
  'gear-mega-utto': { en: 'tractor transmission and hydraulic oil', hi: 'ट्रैक्टर ट्रांसमिशन और हाइड्रोलिक ऑयल' },
  cvtf: { en: 'CVT transmission fluid', hi: 'सीवीटी ट्रांसमिशन फ़्लूइड' },
  dctf: { en: 'dual clutch transmission fluid', hi: 'डुअल क्लच ट्रांसमिशन फ़्लूइड' },
  'scooter-gear': { en: 'scooter gear oil', hi: 'स्कूटर गियर ऑयल' },
  'auto-cool': { en: 'antifreeze coolant concentrate', hi: 'एंटीफ़्रीज़ कूलेंट कंसंट्रेट' },
  inugel: { en: 'ready-to-use coolant', hi: 'इस्तेमाल के लिए तैयार कूलेंट' },
  motocool: { en: 'ready-to-use motorcycle coolant', hi: 'इस्तेमाल के लिए तैयार मोटरसाइकिल कूलेंट' },
  'c5-paste': { en: 'chain paste', hi: 'चेन पेस्ट' },
  'irix-long-life': { en: 'wheel bearing grease', hi: 'व्हील बेयरिंग ग्रीज़' },
  'irix-ap3': { en: 'lithium grease', hi: 'लिथियम ग्रीज़' },
  'agri-plus': { en: 'tractor engine oil', hi: 'ट्रैक्टर इंजन ऑयल' },
  'agri-super': { en: 'tractor engine oil', hi: 'ट्रैक्टर इंजन ऑयल' },
  'agri-turbo': { en: 'tractor engine oil', hi: 'ट्रैक्टर इंजन ऑयल' },
  'ds-agri': { en: 'tractor engine oil', hi: 'ट्रैक्टर इंजन ऑयल' },
  'cng-expert-three-wheeler': { en: 'CNG three-wheeler engine oil', hi: 'सीएनजी तिपहिया इंजन ऑयल' },
  'cng-power-plus': { en: 'three-wheeler engine and gearbox oil', hi: 'तिपहिया इंजन और गियरबॉक्स ऑयल' },
  'cng-expert': { en: 'CNG vehicle engine oil', hi: 'सीएनजी वाहन इंजन ऑयल' },
  app: { en: 'three-wheeler diesel engine oil', hi: 'तिपहिया डीज़ल इंजन ऑयल' },
  tekma: { en: 'heavy-duty diesel engine oil', hi: 'हेवी-ड्यूटी डीज़ल इंजन ऑयल' },
  'tekma-other': { en: 'heavy-duty diesel engine oil', hi: 'हेवी-ड्यूटी डीज़ल इंजन ऑयल' },
};

/** The text family of a product by its final name (first match wins). */
export const MOTUL_FAMILIES: readonly (readonly [RegExp, string])[] = [
  [/GP Power 4T/i, 'gp-power'],
  [/3000 4T Plus/i, '3000-plus'],
  [/300V 4T/i, '300v-4t'],
  [/300V FL Road Racing/i, '300v-road-racing'],
  [/3100 Gold/i, '3100-gold'],
  [/5100 4T/i, '5100'],
  [/7100 4T/i, '7100'],
  [/GP Matic/i, 'gp-matic'],
  [/GP Ultimate/i, 'gp-ultimate'],
  [/H-Tech 100/i, 'h-tech-100'],
  [/Run 4T/i, 'run'],
  [/Scooter Expert LE/i, 'scooter-expert-le'],
  [/Scooter Expert/i, 'scooter-expert'],
  [/Scooter LE/i, 'scooter-le'],
  [/Scooter Gear/i, 'scooter-gear'],
  [/4000 Motion Plus/i, '4000-motion-plus'],
  [/4000 Protec/i, '4000-protec'],
  [/4100 Ecomile/i, '4100-ecomile'],
  [/4100 Power/i, '4100-power'],
  [/8000 Perfomax/i, '8000-perfomax'],
  [/8000 SUV/i, '8000-suv'],
  [/X-Tec Plus/i, 'x-tec-plus'],
  [/CNG Expert 15W-50/i, 'cng-expert-three-wheeler'],
  [/CNG Expert/i, 'cng-expert'],
  [/CNG Power Plus/i, 'cng-power-plus'],
  [/\bAPP\b/, 'app'],
  [/Agri Plus/i, 'agri-plus'],
  [/Agri Super/i, 'agri-super'],
  [/Agri Turbo/i, 'agri-turbo'],
  [/DS Agri/i, 'ds-agri'],
  [/UTTO/i, 'gear-mega-utto'],
  [/Tekma Multi/i, 'tekma'],
  [/Tekma/i, 'tekma-other'],
  [/Gear Mega/i, 'gear-mega'],
  [/CVTF/i, 'cvtf'],
  [/DCTF/i, 'dctf'],
  [/LHM/i, 'lhm'],
  [/Diesel System Clean/i, 'diesel-system-clean'],
  [/Petrol System Clean/i, 'petrol-system-clean'],
  [/Engine Flush/i, 'engine-flush'],
  [/DOT 4/i, 'dot-4'],
  [/RBF/i, 'rbf'],
  [/Fork Oil/i, 'fork-oil'],
  [/Auto Cool/i, 'auto-cool'],
  [/Inugel/i, 'inugel'],
  [/Motocool/i, 'motocool'],
  [/C5 Chain Paste/i, 'c5-paste'],
  [/Irix Long Life/i, 'irix-long-life'],
  [/Irix Multi Service/i, 'irix-ap3'],
  [/C1-C2 Chain/i, 'chain-kit'],
  [/C1 Chain Clean/i, 'c1-chain-clean'],
  [/C2 Chain Lube/i, 'c2-chain-lube'],
  [/EZ Lube/i, 'ez-lube'],
  [/Shampoo/i, 'shampoo'],
  [/Brake Clean/i, 'brake-clean'],
  [/Contact Cleaner/i, 'contact-cleaner'],
  [/Glass Clean/i, 'glass-clean'],
  [/Helmet Care Kit/i, 'helmet-kit'],
  [/M1 Helmet/i, 'helmet-visor'],
  [/M2 Helmet/i, 'helmet-interior'],
  [/Leather/i, 'leather'],
  [/Dashboard/i, 'dashboard'],
  [/Shine & Go/i, 'shine-go'],
  [/Rat Repellent/i, 'rat-repellent'],
  [/Tyre Repair/i, 'tyre-repair'],
  [/Engine Care Kit/i, 'engine-care-kit'],
  [/Microfib/i, 'microfibre'],
  [/Bioclean/i, 'bioclean'],
];

/** Notes from looking at the photos (founder brief: check for wrong labels, watermarks, other brands); by Product ID. */
export const MOTUL_PHOTO_REMARKS: Readonly<Record<string, string>> = {
  '96280': 'The can carries the MotoGP logo (a third-party mark).',
  '96290': 'The can carries the MotoGP logo (a third-party mark).',
  '96291': 'The can carries the MotoGP logo (a third-party mark).',
  '96292': 'The can carries the MotoGP logo (a third-party mark).',
  '58002': 'The can shows a small "coupon" sticker.',
  '57550': 'The can shows a small "coupon" sticker.',
  '57803': 'The can shows a small "coupon" sticker.',
  '27927': 'The pail shows a "cash coupon" badge.',
  '69135': 'The 5 L can says "coupon under the cap".',
  '69136': 'The 3 L can shows a small "coupon" sticker.',
  '48899': 'The main photo shows the 800 ml can; the packs are 0.9 L and 1 L.',
  '29316': 'The main photo shows the 50 ml motorcycle bottle; the second photo shows the 250 ml car bottle.',
  '19260': 'The can is the Bajaj RE co-branded pack.',
  '25729': 'The pouch is the Bajaj RE co-branded pack.',
};
