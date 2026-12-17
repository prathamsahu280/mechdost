import type { LubeText } from './types';

/**
 * Texts of the Motul import (founder 2026-12-17, runbook `catalogue-import.md` "Motul import"). Motul's own descriptions
 * are marketing copy in capitals (some wrong for the product they sit on); these short texts are written from the facts
 * the source states (description, "Used for", "Standards", the price list name) and say nothing more. Hindi follows hard
 * rule 10: Devanagari, brand and model names and codes in Latin.
 */
export interface MotulText {
  short: LubeText;
  /** Short feature lines (highlights), English and Hindi. */
  features?: LubeText[];
}

const t = (en: string, hi: string): LubeText => ({ en, hi });

export const MOTUL_TEXTS: Readonly<Record<string, MotulText>> = {
  'gp-power': {
    short: t(
      '4-stroke motorcycle engine oil for street and road bikes, trail and off-road bikes, with the gearbox built into the engine or separate, wet or dry clutch, with or without a catalytic converter. Also used in scooters, ATVs and mopeds.',
      '4-स्ट्रोक मोटरसाइकिल इंजन ऑयल: स्ट्रीट और रोड बाइक, ट्रेल और ऑफ़-रोड बाइक के लिए, चाहे गियरबॉक्स इंजन में जुड़ा हो या अलग, वेट या ड्राई क्लच, कैटेलिटिक कन्वर्टर के साथ या उसके बिना। स्कूटर, एटीवी और मोपेड में भी चलता है।',
    ),
  },
  '3000-plus': {
    short: t(
      'Premium HC-TECH mineral oil for modern 4-stroke motorcycles. Protects the engine and gearbox better than API SL oils, keeps the engine clean by reducing carbon deposits and keeps wet-clutch performance smooth in stop-and-go riding. Compatible with BS VI emission systems.',
      'आधुनिक 4-स्ट्रोक मोटरसाइकिल के लिए प्रीमियम एचसी-टेक मिनरल ऑयल। API SL ऑयल से बेहतर इंजन और गियरबॉक्स सुरक्षा, कार्बन जमाव घटाकर इंजन साफ़ रखता है और रुक-रुककर चलने वाली राइडिंग में वेट क्लच का काम सहज रखता है। BS VI उत्सर्जन प्रणाली के अनुकूल।',
    ),
  },
  '300v-4t': {
    short: t(
      'Factory Line racing engine oil for 4-stroke motorcycles, made for tuned, high-performance engines that run over a wide range of revs and temperatures under severe conditions.',
      '4-स्ट्रोक मोटरसाइकिल के लिए फ़ैक्टरी लाइन रेसिंग इंजन ऑयल, ट्यून किए गए हाई-परफ़ॉर्मेंस इंजनों के लिए, जो कठोर हालात में आरपीएम और तापमान की बड़ी रेंज में चलते हैं।',
    ),
  },
  '300v-road-racing': {
    short: t(
      "Fully synthetic racing oil based on Motul's Double Ester technology. Recommended for superbikes and performance bikes from Yamaha, Honda, Suzuki, Ducati and others.",
      'मोटुल की डबल एस्टर तकनीक पर बना फ़ुली सिंथेटिक रेसिंग ऑयल। यामाहा, होंडा, सुज़ुकी, डुकाटी और दूसरी कंपनियों की सुपरबाइक और परफ़ॉर्मेंस बाइक के लिए सुझाया गया।',
    ),
  },
  '3100-gold': {
    short: t(
      'Technosynthese 4-stroke motorcycle engine oil that meets API SN and JASO MA2. Protects the engine and gearbox, keeps wet-clutch performance smooth and stays stable at high temperature. Made for daily city and highway riding.',
      'टेक्नोसिंथीज़ 4-स्ट्रोक मोटरसाइकिल इंजन ऑयल, API SN और JASO MA2 मानकों पर खरा। इंजन और गियरबॉक्स की सुरक्षा, वेट क्लच का सहज काम और ऊँचे तापमान पर स्थिरता। रोज़ की शहर और हाईवे राइडिंग के लिए।',
    ),
  },
  '5100': {
    short: t(
      'Technosynthese, ester-based motorcycle oil for 4-stroke street and road bikes, trail, off-road and enduro bikes, with the gearbox built in or separate, wet or dry clutch. For engines meeting Euro 2 or Euro 3 with exhaust after-treatment (catalytic converter, air injection). Other uses: street bikes without a catalytic converter, scooters, ATVs and UTVs.',
      'टेक्नोसिंथीज़, एस्टर-आधारित मोटरसाइकिल ऑयल: 4-स्ट्रोक स्ट्रीट और रोड बाइक, ट्रेल, ऑफ़-रोड और एंड्यूरो बाइक के लिए, गियरबॉक्स इंजन में जुड़ा हो या अलग, वेट या ड्राई क्लच। यूरो 2 या यूरो 3 वाले उन इंजनों के लिए जिनमें एग्ज़ॉस्ट ट्रीटमेंट (कैटेलिटिक कन्वर्टर, एयर इंजेक्शन) लगा है। अन्य उपयोग: कैटेलिटिक कन्वर्टर के बिना स्ट्रीट बाइक, स्कूटर, एटीवी और यूटीवी।',
    ),
  },
  '7100': {
    short: t(
      '100% synthetic, ester-based 4-stroke motorcycle oil for high-performance and sports bikes as well as street and road bikes, trail, off-road and enduro bikes, with the gearbox built in or separate, wet or dry clutch. For engines meeting Euro 2 or Euro 3 with exhaust after-treatment.',
      '100% सिंथेटिक, एस्टर-आधारित 4-स्ट्रोक मोटरसाइकिल ऑयल: हाई-परफ़ॉर्मेंस और स्पोर्ट्स बाइक, साथ ही स्ट्रीट और रोड बाइक, ट्रेल, ऑफ़-रोड और एंड्यूरो बाइक के लिए, गियरबॉक्स इंजन में जुड़ा हो या अलग, वेट या ड्राई क्लच। यूरो 2 या यूरो 3 वाले उन इंजनों के लिए जिनमें एग्ज़ॉस्ट ट्रीटमेंट लगा है।',
    ),
  },
  'gp-matic': {
    short: t(
      '4-stroke scooter engine oil for engines where the maker recommends JASO MB oils. Suitable for leaded or unleaded petrol and for biofuels.',
      '4-स्ट्रोक स्कूटर इंजन ऑयल, उन इंजनों के लिए जिनमें बनाने वाली कंपनी JASO MB ऑयल सुझाती है। लेडेड या अनलेडेड पेट्रोल और बायोफ़्यूल के साथ चलता है।',
    ),
  },
  'gp-ultimate': {
    short: t(
      'Engine oil for all 4-stroke motorbikes: road and off-road bikes, trail bikes, 4-stroke cross and enduro bikes, quads, scooters and mopeds.',
      'सभी 4-स्ट्रोक मोटरबाइक के लिए इंजन ऑयल: रोड और ऑफ़-रोड बाइक, ट्रेल बाइक, 4-स्ट्रोक क्रॉस और एंड्यूरो बाइक, क्वाड, स्कूटर और मोपेड।',
    ),
  },
  'h-tech-100': {
    short: t(
      '100% synthetic motorcycle oil for 4-stroke motorbike engines: road and off-road bikes, trail bikes, cross and enduro bikes, quads, scooters and mopeds.',
      '4-स्ट्रोक मोटरबाइक इंजन के लिए 100% सिंथेटिक मोटरसाइकिल ऑयल: रोड और ऑफ़-रोड बाइक, ट्रेल बाइक, क्रॉस और एंड्यूरो बाइक, क्वाड, स्कूटर और मोपेड।',
    ),
  },
  run: {
    short: t(
      'Mineral 4-stroke motorcycle engine oil that meets API SL and JASO MA2. Protects the engine and gearbox, controls oxidation and works smoothly with a wet clutch. For daily riding.',
      'मिनरल 4-स्ट्रोक मोटरसाइकिल इंजन ऑयल, API SL और JASO MA2 पर खरा। इंजन और गियरबॉक्स की सुरक्षा, ऑक्सीकरण पर नियंत्रण और वेट क्लच के साथ सहज काम। रोज़ की राइडिंग के लिए।',
    ),
  },
  'scooter-expert': {
    short: t(
      'Technosynthese 4-stroke oil made for scooters and maxi-scooters with 4-stroke engines, with or without a catalytic converter, with a wet clutch. For scooters used in the city. Suitable for leaded or unleaded petrol.',
      'टेक्नोसिंथीज़ 4-स्ट्रोक ऑयल, 4-स्ट्रोक इंजन वाले स्कूटर और मैक्सी-स्कूटर के लिए, कैटेलिटिक कन्वर्टर के साथ या बिना, वेट क्लच के साथ। शहर में चलने वाले स्कूटरों के लिए। लेडेड या अनलेडेड पेट्रोल पर चलता है।',
    ),
  },
  'scooter-expert-le': {
    short: t(
      'Premium technosynthese engine oil for modern gearless scooters. Gives better fuel economy, lower emissions and smooth running with less friction. Meets API SN and JASO MB.',
      'आधुनिक गियरलेस स्कूटरों के लिए प्रीमियम टेक्नोसिंथीज़ इंजन ऑयल। बेहतर ईंधन बचत, कम उत्सर्जन और कम घर्षण के साथ सहज चलना। API SN और JASO MB पर खरा।',
    ),
  },
  'scooter-le': {
    short: t(
      'Premium mineral engine oil made for 4-stroke gearless scooters with automatic transmission. Gives better fuel economy, easier cold starts and protection against high-temperature deposits. Meets API SN and JASO MB.',
      'ऑटोमैटिक ट्रांसमिशन वाले 4-स्ट्रोक गियरलेस स्कूटरों के लिए प्रीमियम मिनरल इंजन ऑयल। बेहतर ईंधन बचत, आसान कोल्ड स्टार्ट और ऊँचे तापमान के जमाव से सुरक्षा। API SN और JASO MB पर खरा।',
    ),
  },
  '4000-motion-plus': {
    short: t(
      'Mineral engine oil for petrol, diesel, CNG and LPG cars. Gives reliable protection and a cleaner engine in everyday driving. Recommended for vehicles where the maker advises SAE 20W40, 20W50 or 10W30 oil.',
      'पेट्रोल, डीज़ल, CNG और LPG कारों के लिए मिनरल इंजन ऑयल। रोज़ की ड्राइविंग में भरोसेमंद सुरक्षा और साफ़ इंजन। उन गाड़ियों के लिए सुझाया गया जिनमें कंपनी SAE 20W40, 20W50 या 10W30 ऑयल बताती है।',
    ),
  },
  '4000-protec': {
    short: t(
      'Mineral car engine oil made from premium base oils and modern additive technology, for quality and performance in everyday driving. Motul writes the name as "Protec" on the can and price list and as "OTEC" on its website.',
      'प्रीमियम बेस ऑयल और आधुनिक एडिटिव तकनीक से बना मिनरल कार इंजन ऑयल, रोज़ की ड्राइविंग में गुणवत्ता और परफ़ॉर्मेंस के लिए। मोटुल डिब्बे और प्राइस लिस्ट में नाम "Protec" लिखता है और अपनी वेबसाइट पर "ओटेक"।',
    ),
  },
  '4100-ecomile': {
    short: t(
      'Technosynthese car engine oil, a blend of synthetic and mineral base oils. Designed for strong protection, cleaner running and better fuel efficiency.',
      'टेक्नोसिंथीज़ कार इंजन ऑयल, सिंथेटिक और मिनरल बेस ऑयल का मिश्रण। मज़बूत सुरक्षा, साफ़ इंजन और बेहतर ईंधन दक्षता के लिए बना।',
    ),
  },
  '4100-power': {
    short: t(
      'Semi-synthetic motor oil for modern engines that need a low-viscosity oil, made from high-quality base oils and advanced additives. Meets ILSAC GF-4 for wear control, piston deposit control and cleanliness.',
      'आधुनिक इंजनों के लिए सेमी-सिंथेटिक मोटर ऑयल, जिन्हें कम चिपचिपाहट वाला ऑयल चाहिए; उच्च गुणवत्ता के बेस ऑयल और उन्नत एडिटिव से बना। घिसाव नियंत्रण, पिस्टन जमाव नियंत्रण और सफ़ाई के लिए ILSAC GF-4 पर खरा।',
    ),
  },
  '8000-perfomax': {
    short: t(
      'Fully synthetic high-performance car engine oil for strong protection, maximum cleanliness and performance in extreme driving conditions. Also written "Performax" on Motul\'s website; the can says "Perfomax".',
      'फ़ुली सिंथेटिक हाई-परफ़ॉर्मेंस कार इंजन ऑयल: कठोर ड्राइविंग हालात में मज़बूत सुरक्षा, अधिकतम सफ़ाई और परफ़ॉर्मेंस। मोटुल की वेबसाइट पर इसे "परफ़ॉर्मैक्स" भी लिखा गया है; डिब्बे पर "Perfomax" छपा है।',
    ),
  },
  '8000-suv': {
    short: t(
      'Fully synthetic high-performance engine oil for SUVs, for strong protection, maximum cleanliness and performance in extreme driving conditions.',
      'SUV के लिए फ़ुली सिंथेटिक हाई-परफ़ॉर्मेंस इंजन ऑयल: कठोर ड्राइविंग हालात में मज़बूत सुरक्षा, अधिकतम सफ़ाई और परफ़ॉर्मेंस।',
    ),
  },
  'x-tec-plus': {
    short: t(
      'High-performance engine oil made with the latest additive technology, for maximum power output without giving up reliability or engine protection.',
      'नवीनतम एडिटिव तकनीक से बना हाई-परफ़ॉर्मेंस इंजन ऑयल, जो भरोसे और इंजन सुरक्षा से समझौता किए बिना अधिकतम पावर देता है।',
    ),
  },
  'cng-expert-three-wheeler': {
    short: t(
      'Engine oil made for CNG-powered three-wheelers. Its low-consumption formula helps cut running costs and its cleaning agents keep the engine free of carbon deposits.',
      'CNG से चलने वाले तिपहिया वाहनों के लिए बना इंजन ऑयल। कम खपत वाला फ़ॉर्मूला चलाने का खर्च घटाने में मदद करता है और सफ़ाई वाले तत्व इंजन को कार्बन जमाव से मुक्त रखते हैं।',
    ),
  },
  'cng-expert': {
    short: t(
      'Engine oil made for CNG-powered vehicles. Protects against wear, keeps the engine cleaner, reduces deposits and stays reliable at high temperature. Suited to commercial fleets and heavy-duty CNG use.',
      'CNG से चलने वाले वाहनों के लिए बना इंजन ऑयल। घिसाव से सुरक्षा, साफ़ इंजन, कम जमाव और ऊँचे तापमान पर भरोसेमंद। कमर्शियल फ़्लीट और भारी CNG उपयोग के लिए।',
    ),
  },
  'cng-power-plus': {
    short: t(
      'Premium engine and gearbox oil for three-wheelers running on CNG, LPG or petrol (also written CNGPP). Approved by Bajaj Auto for the Bajaj RE range; drain interval up to 10,000 km.',
      'CNG, LPG या पेट्रोल पर चलने वाले तिपहिया वाहनों के लिए प्रीमियम इंजन और गियरबॉक्स ऑयल (इसे सीएनजीपीपी भी लिखा जाता है)। बजाज ऑटो द्वारा बजाज RE रेंज के लिए मान्य; ऑयल बदलने का अंतराल 10,000 किमी तक।',
    ),
  },
  app: {
    short: t(
      'Engine oil for diesel three-wheelers, supplied as an OEM product for Bajaj RE (Bajaj part 83020437 for the 2.5 L pack). Motul writes the name as "APP" on the site and "Auto Power Plus" on the can and price list.',
      'डीज़ल तिपहिया वाहनों के लिए इंजन ऑयल, बजाज RE के लिए OEM उत्पाद के रूप में दिया जाता है (2.5 L पैक के लिए बजाज पार्ट 83020437)। मोटुल साइट पर नाम "APP" और डिब्बे व प्राइस लिस्ट में "ऑटो पावर प्लस" लिखता है।',
    ),
  },
  'agri-plus': {
    short: t(
      "Dependable mineral engine oil for tractors, stable in India's hot and changing climate. Protects engine parts, reduces wear and helps lower maintenance cost in daily farm work.",
      'ट्रैक्टरों के लिए भरोसेमंद मिनरल इंजन ऑयल, भारत की गर्म और बदलती जलवायु में स्थिर। इंजन के पुर्ज़ों की सुरक्षा, कम घिसाव और खेती के रोज़ के काम में रखरखाव का खर्च घटाने में मदद।',
    ),
  },
  'agri-super': {
    short: t(
      'High-performance mineral engine oil for modern tractors and farm equipment, made with advanced additives. Protects the engine, lowers maintenance cost and runs reliably for up to 600 hours.',
      'आधुनिक ट्रैक्टर और खेती के उपकरणों के लिए हाई-परफ़ॉर्मेंस मिनरल इंजन ऑयल, उन्नत एडिटिव के साथ। इंजन की सुरक्षा, रखरखाव का कम खर्च और 600 घंटे तक भरोसेमंद चलना।',
    ),
  },
  'agri-turbo': {
    short: t(
      'Premium engine oil for agricultural tractors, made with superior additives to limit engine wear and lower maintenance cost. Supports up to 500 hours of farm work.',
      'खेती के ट्रैक्टरों के लिए प्रीमियम इंजन ऑयल, बेहतर एडिटिव के साथ, जो इंजन का घिसाव और रखरखाव का खर्च घटाता है। 500 घंटे तक खेती के काम में साथ देता है।',
    ),
  },
  'ds-agri': {
    short: t(
      "Engine oil for tractors working in India's extreme climate. Gives reliable engine performance, lowers maintenance cost and protects the key engine parts.",
      'भारत की चरम जलवायु में काम करने वाले ट्रैक्टरों के लिए इंजन ऑयल। भरोसेमंद इंजन परफ़ॉर्मेंस, रखरखाव का कम खर्च और ज़रूरी इंजन पुर्ज़ों की सुरक्षा।',
    ),
  },
  'gear-mega-utto': {
    short: t(
      'Premium universal tractor transmission and hydraulic oil (UTTO) for machines with wet brakes. Keeps braking smooth and noise low in tractors and construction equipment.',
      'वेट ब्रेक वाली मशीनों के लिए प्रीमियम यूनिवर्सल ट्रैक्टर ट्रांसमिशन और हाइड्रोलिक ऑयल (UTTO)। ट्रैक्टर और निर्माण उपकरणों में ब्रेकिंग सहज और आवाज़ कम रखता है।',
    ),
  },
  tekma: {
    short: t(
      'Multigrade diesel engine oil for BS II engines in heavy and light commercial vehicles, trucks, tippers, buses and off-road commercial vehicles. Reduces oil consumption and keeps the engine cleaner for longer.',
      'हेवी और लाइट कमर्शियल वाहन, ट्रक, टिपर, बस और ऑफ़-रोड कमर्शियल वाहनों के BS II इंजनों के लिए मल्टीग्रेड डीज़ल इंजन ऑयल। ऑयल की खपत घटाता है और इंजन को लंबे समय तक साफ़ रखता है।',
    ),
  },
  'tekma-other': {
    short: t(
      "Diesel engine oil from Motul's Tekma range for commercial vehicles. Motul's page gives no further description.",
      'मोटुल की टेकमा रेंज का कमर्शियल वाहनों के लिए डीज़ल इंजन ऑयल। मोटुल का पेज इससे ज़्यादा विवरण नहीं देता।',
    ),
  },
  'gear-mega': {
    short: t(
      'High-quality heavy-duty gear oil for lubrication, wear protection and smooth gear operation in manual transmissions, gearboxes and differentials working under high loads.',
      'ऊँचे लोड में चलने वाले मैनुअल ट्रांसमिशन, गियरबॉक्स और डिफ़रेंशियल में चिकनाई, घिसाव से सुरक्षा और सहज गियर संचालन के लिए उच्च गुणवत्ता का हेवी-ड्यूटी गियर ऑयल।',
    ),
  },
  cvtf: {
    short: t(
      "Technosynthese fluid for CVT gearboxes (chain and pulley or belt and pulley), suitable for CVT cars from many American, Asian and European makers. Not recommended for the CVT units of hybrid vehicles; always check the owner's manual first.",
      'सीवीटी गियरबॉक्स (चेन-पुली या बेल्ट-पुली) के लिए टेक्नोसिंथीज़ फ़्लूइड, कई अमेरिकी, एशियाई और यूरोपीय कंपनियों की सीवीटी कारों के लिए उपयुक्त। हाइब्रिड वाहनों की सीवीटी यूनिट के लिए सुझाया नहीं गया; पहले हमेशा गाड़ी का मैनुअल देखें।',
    ),
  },
  dctf: {
    short: t(
      "Technosynthese lubricant for dual clutch transmissions (double-dry and double-wet clutch designs) from ZF, Getrag and BorgWarner, used by many makers. Also fits some mechanical gearboxes that need a very low-viscosity gear oil. Always check the owner's manual first.",
      'डुअल क्लच ट्रांसमिशन (डबल-ड्राई और डबल-वेट क्लच) के लिए टेक्नोसिंथीज़ ल्यूब्रिकेंट, ZF, गेट्राग और बोर्गवार्नर के सिस्टम के लिए, जो कई कंपनियाँ इस्तेमाल करती हैं। कुछ मैकेनिकल गियरबॉक्स में भी चलता है जिन्हें बहुत कम चिपचिपाहट वाला गियर ऑयल चाहिए। पहले हमेशा गाड़ी का मैनुअल देखें।',
    ),
  },
  'scooter-gear': {
    short: t(
      'Gear oil made for the heavy-loaded transmissions of scooters and mopeds. Comes in a small pack that is easy to carry on the scooter and easy to top up.',
      'स्कूटर और मोपेड के भारी लोड वाले ट्रांसमिशन के लिए बना गियर ऑयल। छोटा पैक, जिसे स्कूटर पर रखना और ऑयल टॉप-अप करना आसान है।',
    ),
  },
  lhm: {
    short: t(
      'Mineral fluid for the hydropneumatic suspension and braking systems of Citroën vehicles only (green-painted systems, since 1966).',
      'सिर्फ़ सिट्रॉएन गाड़ियों के हाइड्रोन्यूमैटिक सस्पेंशन और ब्रेकिंग सिस्टम के लिए मिनरल फ़्लूइड (हरे रंग वाले सिस्टम, 1966 से)।',
    ),
  },
  'diesel-system-clean': {
    short: t(
      'Fuel additive that cleans the whole fuel system of diesel engines: fuel injectors, combustion chambers and other key parts. Removes deposits and contaminants that affect engine performance.',
      'डीज़ल इंजनों के पूरे फ़्यूल सिस्टम की सफ़ाई करने वाला फ़्यूल एडिटिव: फ़्यूल इंजेक्टर, कंबस्चन चैंबर और दूसरे ज़रूरी पुर्ज़े। इंजन परफ़ॉर्मेंस बिगाड़ने वाले जमाव और गंदगी हटाता है।',
    ),
  },
  'petrol-system-clean': {
    short: t(
      'Fuel additive that cleans the whole fuel system of petrol engines: fuel injectors, carburettors, intake valves and combustion chambers. Helps remove deposits, improve fuel efficiency and engine performance.',
      'पेट्रोल इंजनों के पूरे फ़्यूल सिस्टम की सफ़ाई करने वाला फ़्यूल एडिटिव: फ़्यूल इंजेक्टर, कार्बोरेटर, इनटेक वाल्व और कंबस्चन चैंबर। जमाव हटाने, ईंधन दक्षता और इंजन परफ़ॉर्मेंस सुधारने में मदद करता है।',
    ),
  },
  'engine-flush': {
    short: t(
      'Chemical additive that dissolves and removes deposits, sludge and other contaminants inside the engine. Used at an oil change. The 50 ml pack is the motorcycle and scooter version and the 250 ml pack the car and SUV version (Motul price list).',
      'इंजन के अंदर जमा गंदगी, स्लज और दूसरे जमाव को घोलकर निकालने वाला केमिकल एडिटिव। ऑयल बदलते समय इस्तेमाल होता है। 50 ml पैक मोटरसाइकिल और स्कूटर के लिए और 250 ml पैक कार और SUV के लिए है (मोटुल प्राइस लिस्ट)।',
    ),
  },
  'dot-4': {
    short: t(
      'Hydraulic brake fluid for all kinds of disc and drum brake systems. Offers good boiling points for reliable braking at extreme temperatures, steady brake performance and protection against corrosion and moisture.',
      'सभी तरह के डिस्क और ड्रम ब्रेक सिस्टम के लिए हाइड्रोलिक ब्रेक फ़्लूइड। चरम तापमान पर भरोसेमंद ब्रेकिंग के लिए अच्छा उबाल बिंदु, एकसमान ब्रेक परफ़ॉर्मेंस और जंग व नमी से सुरक्षा।',
    ),
  },
  rbf: {
    short: t(
      'Non-silicone synthetic brake and clutch fluid for all hydraulically operated systems, made to withstand the extreme temperatures of racing carbon and ceramic brakes. Exceeds DOT 3 and DOT 5.1 except for low-temperature viscosity at -40 °C.',
      'सभी हाइड्रोलिक सिस्टम के लिए नॉन-सिलिकॉन सिंथेटिक ब्रेक और क्लच फ़्लूइड, रेसिंग कार्बन और सिरेमिक ब्रेक के चरम तापमान सहने के लिए बना। -40 °C पर कम तापमान की चिपचिपाहट को छोड़कर DOT 3 और DOT 5.1 से बेहतर।',
    ),
  },
  'fork-oil': {
    short: t(
      'Hydraulic fork oil, Factory Line Light/Medium, SAE 7.5W, for racing use. Made for Showa, Kayaba, Ohlins and WP forks and any upside-down or conventional telescopic fork.',
      'फ़ैक्टरी लाइन लाइट/मीडियम फ़ोर्क ऑयल, SAE 7.5W, रेसिंग उपयोग के लिए हाइड्रोलिक फ़्लूइड। शोवा, कायाबा, ओहलिन्स और WP फ़ोर्क तथा हर तरह के अपसाइड-डाउन या सामान्य टेलीस्कोपिक फ़ोर्क के लिए बना।',
    ),
  },
  'auto-cool': {
    short: t(
      'Concentrated long-life antifreeze based on monoethylene glycol with organic acid technology (OAT), to be mixed with soft water for use. Recommended for the cooling systems of passenger cars, heavy-duty, construction, farm, garden, marine and stationary engines.',
      'मोनोएथिलीन ग्लाइकॉल पर आधारित, ऑर्गेनिक एसिड तकनीक (ओएटी) वाला गाढ़ा लॉन्ग-लाइफ़ एंटीफ़्रीज़, जिसे इस्तेमाल से पहले मुलायम पानी में मिलाया जाता है। यात्री कार, हेवी-ड्यूटी, निर्माण, खेती, बाग़वानी, समुद्री और स्थिर इंजनों के कूलिंग सिस्टम के लिए सुझाया गया।',
    ),
  },
  inugel: {
    short: t(
      'Ready-to-use coolant with anti-corrosion and anti-freeze properties that helps keep the engine at its best temperature in all weather. Protects internal parts from rust, scale and freeze damage; suitable for a wide range of vehicles.',
      'इस्तेमाल के लिए तैयार कूलेंट, जंग-रोधी और एंटीफ़्रीज़ गुणों वाला, जो हर मौसम में इंजन का तापमान सही रखने में मदद करता है। अंदरूनी पुर्ज़ों को जंग, स्केल और जमने के नुकसान से बचाता है; कई तरह की गाड़ियों के लिए उपयुक्त।',
    ),
  },
  motocool: {
    short: t(
      'Ready-to-use Hybrid Tech coolant for modern liquid-cooled motorcycles and hybrid engines. Helps prevent overheating and protects against corrosion. Nitrite-free, amine-free and phosphate-free, compatible with all types of cooling systems.',
      'आधुनिक लिक्विड-कूल्ड मोटरसाइकिल और हाइब्रिड इंजनों के लिए इस्तेमाल को तैयार हाइब्रिड टेक कूलेंट। ज़्यादा गर्म होने से बचाने में मदद करता है और जंग से सुरक्षा देता है। नाइट्राइट-मुक्त, अमीन-मुक्त और फ़ॉस्फ़ेट-मुक्त; हर तरह के कूलिंग सिस्टम के साथ चलता है।',
    ),
  },
  'c5-paste': {
    short: t(
      'Chain paste that reduces friction, protects chains from corrosion and resists water and salt. Sticks well at high speed and extreme temperature, so it suits road bikes, go-karts and fast motorcycles. Non-flammable.',
      'चेन पेस्ट, जो घर्षण घटाता है, चेन को जंग से बचाता है और पानी व नमक को सहता है। तेज़ रफ़्तार और चरम तापमान पर भी चिपका रहता है, इसलिए रोड बाइक, गो-कार्ट और तेज़ मोटरसाइकिलों के लिए ठीक है। आग नहीं पकड़ता।',
    ),
  },
  'irix-long-life': {
    short: t(
      'Premium lithium-soap grease for the wheel bearings of commercial vehicles, made for service of up to 60,000 km. A multipurpose grease that also works in chassis parts, axles, ball joints, universal joints, kingpins, bushings and disc brakes.',
      'कमर्शियल वाहनों के व्हील बेयरिंग के लिए प्रीमियम लिथियम-साबुन ग्रीज़, 60,000 किमी तक की सर्विस के लिए बना। मल्टीपर्पज़ ग्रीज़, जो चेसिस पुर्ज़ों, एक्सल, बॉल जॉइंट, यूनिवर्सल जॉइंट, किंगपिन, बुश और डिस्क ब्रेक में भी काम करता है।',
    ),
  },
  'irix-ap3': {
    short: t(
      'Superior high-temperature lithium-based grease for long-lasting lubrication in cars, commercial vehicles, farm, industrial and construction machinery. Lubricates hubs, bearings, articulations and roller bearings.',
      'कार, कमर्शियल वाहन, खेती, इंडस्ट्रियल और निर्माण मशीनों में लंबी चिकनाई के लिए उच्च गुणवत्ता का हाई-टेम्परेचर लिथियम-आधारित ग्रीज़। हब, बेयरिंग, आर्टिकुलेशन और रोलर बेयरिंग को चिकना रखता है।',
    ),
  },
  'c1-chain-clean': {
    short: t(
      'Chlorine-free degreaser for all types of motorcycle, ATV and bicycle chains. Removes encrusted oil, grease, dirt and dust, restores smooth chain movement and helps chain and sprockets last longer.',
      'हर तरह की मोटरसाइकिल, एटीवी और साइकिल चेन के लिए क्लोरीन-मुक्त डीग्रीज़र। जमा हुआ तेल, ग्रीज़, मिट्टी और धूल हटाता है, चेन की चाल सहज करता है और चेन व स्प्रोकेट की उम्र बढ़ाने में मदद करता है।',
    ),
  },
  'c2-chain-lube': {
    short: t(
      'Premium chain lubricant for motorcycle, ATV and bicycle chains. Its water- and rust-resistant formula reduces friction and power loss and gives cleaner, smoother and quieter chain operation, for daily commuting and high-performance riding.',
      'मोटरसाइकिल, एटीवी और साइकिल चेन के लिए प्रीमियम चेन ल्यूब्रिकेंट। पानी और जंग को सहने वाला फ़ॉर्मूला घर्षण और पावर लॉस घटाता है और चेन को साफ़, सहज और कम आवाज़ में चलाता है; रोज़ के सफ़र और हाई-परफ़ॉर्मेंस राइडिंग दोनों के लिए।',
    ),
  },
  'chain-kit': {
    short: t(
      'Chain maintenance set of C1 Chain Clean (chlorine-free degreaser, quick-evaporating, for O-ring, X-ring and Z-ring chains) and C2 Chain Lube for motorcycle chains, road and off-road, and for bicycles, mopeds, go-karts and ATVs.',
      'C1 चेन क्लीन (क्लोरीन-मुक्त डीग्रीज़र, जल्दी उड़ने वाला, O-रिंग, X-रिंग और Z-रिंग चेन के लिए) और C2 चेन ल्यूब का चेन मेंटेनेंस सेट, सड़क और ऑफ़-रोड मोटरसाइकिल चेन तथा साइकिल, मोपेड, गो-कार्ट और एटीवी के लिए।',
    ),
  },
  'ez-lube': {
    short: t(
      'Multi-purpose lubricant spray for levers, cables, brake axes, clutch mechanisms and chains. Leaves a protective film against corrosion, keeps moisture out of electric circuits, plugs and starters, and frees jammed nuts, bolts and cables.',
      'लीवर, केबल, ब्रेक एक्सल, क्लच मैकेनिज़्म और चेन के लिए मल्टीपर्पज़ ल्यूब्रिकेंट स्प्रे। जंग से बचाने वाली परत छोड़ता है, इलेक्ट्रिक सर्किट, प्लग और स्टार्टर को नमी से बचाता है और अटके नट, बोल्ट और केबल को खोलता है।',
    ),
  },
  shampoo: {
    short: t(
      'Car and bike body shampoo with cleaning agents that remove dirt, grime and contaminants from paint surfaces for a smooth, streak-free finish.',
      'कार और बाइक की बॉडी का शैम्पू; इसके क्लीनिंग तत्व पेंट की सतह से मिट्टी, गंदगी और दूषित कण हटाते हैं और चिकनी, धारियों-रहित फ़िनिश देते हैं।',
    ),
  },
  'brake-clean': {
    short: t(
      'Brake cleaner aerosol for motorcycles and scooters (400 ml can).',
      'मोटरसाइकिल और स्कूटर के लिए ब्रेक क्लीनर एरोसोल (400 ml का कैन)।',
    ),
  },
  'contact-cleaner': {
    short: t(
      'High-purity, fast-evaporating aerosol that cleans, degreases and removes oxidation from electrical parts, connectors and spark plugs in bikes and cars.',
      'तेज़ी से उड़ने वाला उच्च शुद्धता का एरोसोल, जो बाइक और कार के इलेक्ट्रिकल पुर्ज़ों, कनेक्टर और स्पार्क प्लग को साफ़ करता है, चिकनाई हटाता है और ऑक्सीकरण दूर करता है।',
    ),
  },
  'glass-clean': {
    short: t(
      'Premium spray for cleaning and maintaining the glass surfaces of vehicles.',
      'गाड़ियों के काँच की सफ़ाई और देखभाल के लिए प्रीमियम स्प्रे।',
    ),
  },
  'helmet-kit': {
    short: t(
      '200 ml helmet cleaning and care set. Cleans the helmet shell and visor, removes dirt and insects, removes smells inside the helmet and helps keep the visor clear, hygienic and fresh without damaging surfaces.',
      '200 ml का हेलमेट सफ़ाई और देखभाल सेट। हेलमेट के खोल और वाइज़र को साफ़ करता है, मिट्टी और कीड़े हटाता है, हेलमेट के अंदर की बदबू दूर करता है और सतह को नुकसान पहुँचाए बिना वाइज़र को साफ़, स्वच्छ और ताज़ा रखने में मदद करता है।',
    ),
  },
  'helmet-visor': {
    short: t('Helmet and visor cleaner.', 'हेलमेट और वाइज़र क्लीनर।'),
  },
  'helmet-interior': {
    short: t(
      'Deep-cleaning sanitizer that refreshes the inside of a helmet and quickly removes odours.',
      'हेलमेट के अंदर की गहरी सफ़ाई करने वाला सैनिटाइज़र, जो उसे तरोताज़ा करता है और बदबू तुरंत दूर करता है।',
    ),
  },
  leather: {
    short: t(
      'Cleaner spray for leather surfaces, for vehicles and general use.',
      'चमड़े की सतहों के लिए क्लीनर स्प्रे, गाड़ियों और आम उपयोग दोनों के लिए।',
    ),
  },
  dashboard: {
    short: t(
      'Multi-purpose spray that cleans, conditions and protects the plastic, vinyl and rubber surfaces inside and outside a vehicle.',
      'मल्टीपर्पज़ स्प्रे, जो गाड़ी के अंदर और बाहर की प्लास्टिक, विनाइल और रबर की सतहों को साफ़ करता है, उनकी देखभाल करता है और उन्हें बचाता है।',
    ),
  },
  'shine-go': {
    short: t(
      'MC Care E5 Shine & Go shine spray for motorcycles (250 ml). Motul gives no further description.',
      'मोटरसाइकिल के लिए एमसी केयर E5 शाइन एंड गो शाइन स्प्रे (250 ml)। मोटुल इससे ज़्यादा विवरण नहीं देता।',
    ),
  },
  'rat-repellent': {
    short: t(
      'Spray made with natural, plant-based ingredients. It creates an unpleasant smell and feel that keeps rats and mice from getting into a vehicle.',
      'प्राकृतिक, पौधों से बनी सामग्री वाला स्प्रे। यह अप्रिय गंध और एहसास पैदा करता है, जिससे चूहे गाड़ी में नहीं घुसते।',
    ),
  },
  'tyre-repair': {
    short: t(
      'MC Care P3 tyre repair for all motorcycle tyres, with or without inner tubes.',
      'सभी मोटरसाइकिल टायरों के लिए एमसी केयर P3 टायर रिपेयर, ट्यूब वाले और बिना ट्यूब वाले दोनों।',
    ),
  },
  'engine-care-kit': {
    short: t(
      'Compact maintenance set that cleans and protects the engine: removes deposits, reduces wear and improves overall engine efficiency.',
      'छोटा मेंटेनेंस सेट, जो इंजन को साफ़ और सुरक्षित रखता है: जमाव हटाता है, घिसाव घटाता है और इंजन की कुल दक्षता सुधारता है।',
    ),
  },
  microfibre: {
    short: t(
      'Hemless microfibre cloth with soft fibres, for polishing without micro-scratches and for wiping off stubborn residue without scratching.',
      'मुलायम रेशों वाला बिना किनारे सिलाई का माइक्रोफ़ाइबर कपड़ा, जिससे बारीक खरोंच के बिना पॉलिश की जाती है और ज़िद्दी दाग़ बिना खरोंच के पोंछे जाते हैं।',
    ),
  },
  bioclean: {
    short: t(
      'Ready-to-use parts washer cleaner and degreaser for mechanical components, machine parts and tools. A non-flammable fluid that breaks down oily and greasy dirt with micro-organisms. Made for use with the Bioclean parts washer.',
      'यांत्रिक पुर्ज़ों, मशीन के हिस्सों और औज़ारों के लिए इस्तेमाल को तैयार पार्ट्स वॉशर क्लीनर और डीग्रीज़र। आग न पकड़ने वाला फ़्लूइड, जो सूक्ष्म जीवों से तेल और ग्रीज़ की गंदगी तोड़ता है। बायोक्लीन पार्ट्स वॉशर के साथ इस्तेमाल के लिए बना।',
    ),
  },
};
