/**
 * Hindi names of the DEMO products (hard rule 10), only where the name has words; brand and model stay in Latin script.
 * Its own module so the cart, checkout and order pages, which show only names, do not ship the descriptions, specs and
 * highlights of `./hi-products` (JS budget, spec 16, Q-RCPT-1 2026-12-05). `./hi-products` merges these back in.
 */
export const PRODUCT_NAME_HI: Readonly<Record<string, string>> = {
  'scooter-tubeless-tyre-90-90-12': 'ट्यूबलेस स्कूटर टायर 90/90-12',
  'car-tyre-185-65-r15': 'मिलाज़े X3 पैसेंजर कार टायर',
  'car-starter-battery-45ah': 'कार स्टार्टर बैटरी 45 Ah',
  'heavy-duty-battery-90ah': 'हेवी-ड्यूटी वाहन बैटरी 90 Ah',
  'synthetic-engine-oil-5w30-3-5l': 'फ़ुली सिंथेटिक इंजन ऑयल 5W-30 3.5 L',
  'engine-oil-filter-petrol-car': 'इंजन ऑयल फ़िल्टर',
  'diesel-fuel-filter': 'डीज़ल फ़्यूल फ़िल्टर',
  'front-wheel-bearing-kit': 'फ़्रंट व्हील बेयरिंग किट',
  'motorcycle-wheel-bearing-6301': 'व्हील बेयरिंग 6301-2RS',
  'brake-pad-set-front': 'फ़्रंट ब्रेक पैड सेट',
  'chain-sprocket-kit-150cc': 'चेन स्प्रॉकेट किट',
  'spark-plug-iridium': 'इरिडियम स्पार्क प्लग',
  'all-weather-car-floor-mats': 'ऑल-वेदर कार फ़्लोर मैट सेट',
  'two-wheeler-body-cover': 'दोपहिया प्रोटेक्टिव कवर',
  'socket-tool-set-46pc': 'वर्कशॉप सॉकेट टूल सेट 46 पीस',
  'digital-tyre-pressure-gauge': 'डिजिटल टायर प्रेशर गेज',
  'ev-12v-auxiliary-battery': 'EV ऑक्ज़िलरी बैटरी 12 V',
  'ev-portable-charger-15a': 'पोर्टेबल EV चार्जिंग केबल 15 A',
  'mrf-steel-muscle-1000r20-truck-tyre': 'स्टील मसल S3L3 10.00 R20',
  'ceat-earthmax-175-25-otr-tyre': 'अर्थमैक्स 17.5-25 ओटीआर',
  'amaron-pro-tractor-88ah-battery': 'प्रो ट्रैक्टर 12 V 88 Ah',
  'servo-agri-super-15w40-7l': 'एग्री सुपर 15W40 7.5 L',
  'exide-inva-master-150ah-inverter-battery': 'इन्वा मास्टर 12 V 150 Ah',
};
