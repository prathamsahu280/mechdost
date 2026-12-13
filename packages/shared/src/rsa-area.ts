/**
 * Where roadside help is open inside the open state (founder 2026-12-10: "we need to mainly add these cities Bhilai
 * durg, Rajim aur Dhamtari arang and not jagdalpur, ambikapur those r too far"; "Pick districts in admin").
 * With `roadside.open_all_state` on, a Chhattisgarh PIN that no city serves is open only when its district is on in
 * the city's `open_districts`, or the PIN is listed in `extra_pincodes` (single PINs whose district stays off, e.g.
 * Rajim). Raipur's own PINs are never touched by this. Zod-free so the web and the repositories share one rule.
 */

/**
 * The 28 districts of the Chhattisgarh PIN seed (`packages/db/seed/cg-pincodes.json`, parity tested), English and Hindi.
 * `en` is exactly what the seed writes to `pincodes.district`, and what `rsa_city_settings.open_districts` stores.
 */
export const CG_DISTRICTS = [
  { en: 'Balod', hi: 'बालोद' },
  { en: 'Baloda Bazar', hi: 'बलौदा बाजार' },
  { en: 'Balrampur', hi: 'बलरामपुर' },
  { en: 'Bastar', hi: 'बस्तर' },
  { en: 'Bemetara', hi: 'बेमेतरा' },
  { en: 'Bijapur', hi: 'बीजापुर' },
  { en: 'Bilaspur', hi: 'बिलासपुर' },
  { en: 'Dantewada', hi: 'दंतेवाड़ा' },
  { en: 'Dhamtari', hi: 'धमतरी' },
  { en: 'Durg', hi: 'दुर्ग' },
  { en: 'Gariyaband', hi: 'गरियाबंद' },
  { en: 'Gaurella Pendra Marwahi', hi: 'गौरेला-पेंड्रा-मरवाही' },
  { en: 'Janjgir-Champa', hi: 'जांजगीर-चांपा' },
  { en: 'Jashpur', hi: 'जशपुर' },
  { en: 'Kabirdham', hi: 'कबीरधाम' },
  { en: 'Kanker', hi: 'कांकेर' },
  { en: 'Kondagaon', hi: 'कोंडागांव' },
  { en: 'Korba', hi: 'कोरबा' },
  { en: 'Korea', hi: 'कोरिया' },
  { en: 'Mahasamund', hi: 'महासमुंद' },
  { en: 'Mungeli', hi: 'मुंगेली' },
  { en: 'Narayanpur', hi: 'नारायणपुर' },
  { en: 'Raigarh', hi: 'रायगढ़' },
  { en: 'Raipur', hi: 'रायपुर' },
  { en: 'Rajnandgaon', hi: 'राजनांदगांव' },
  { en: 'Sukma', hi: 'सुकमा' },
  { en: 'Surajpur', hi: 'सूरजपुर' },
  { en: 'Surguja', hi: 'सरगुजा' },
] as const;

/** Switched on by default: Raipur (with Arang), Durg (with Bhilai and Durg) and Dhamtari. */
export const RSA_DEFAULT_OPEN_DISTRICTS: readonly string[] = ['Raipur', 'Durg', 'Dhamtari'];

/**
 * The named towns and the radius used ONCE to build the default extra-PIN list (founder 2026-12-10: "all the subpins
 * under them and near them"). Every Chhattisgarh PIN whose post-office position (median of its sub-office coordinates in
 * the India Post directory) lies within `RSA_NET_RADIUS_KM` of a town below, and whose district is off, went into
 * `RSA_DEFAULT_EXTRA_PINCODES`. It is not a live rule: the admin edits the resulting list. Positions that the
 * directory gets visibly wrong (two PINs sharing one point, or a PIN far from its own district) were left out and are
 * listed in docs/research/roadside-area-check.md for a hand check.
 */
export const RSA_NET_RADIUS_KM = 25;
export const RSA_NET_TOWNS = {
  Bhilai: { lat: 21.2092, lng: 81.4285 },
  Durg: { lat: 21.1904, lng: 81.2849 },
  Rajim: { lat: 20.9654, lng: 81.88 },
  Dhamtari: { lat: 20.7071, lng: 81.5497 },
  Arang: { lat: 21.196, lng: 81.969 },
} as const;

/**
 * Single PINs on by default whatever their district: Rajim 493885 (filed under Gariyaband, which reaches far), Nawapara
 * Rajim 493881 (its twin town across the Mahanadi), Fingeshwar 493992 (Gariyaband, 17 km from Rajim), Sikosa 491222 and
 * Dondi 491230 (Balod, next to Durg), Khamaria 491338 (Bemetara, next to Bhilai) and Mahasamund 493445 (17 km from Arang).
 */
export const RSA_DEFAULT_EXTRA_PINCODES: readonly string[] = [
  '493885',
  '493881',
  '493992',
  '491222',
  '491230',
  '491338',
  '493445',
];

/** The most single PINs an admin may list. */
export const RSA_MAX_EXTRA_PINCODES = 200;

export function isCgDistrict(name: string): boolean {
  return CG_DISTRICTS.some((d) => d.en === name);
}

/** The one availability rule for a remote PIN (availability and request creation both call this). */
export function rsaRemoteAreaOpen(
  area: { openDistricts: readonly string[]; extraPincodes: readonly string[] },
  pincode: string,
  district: string | null,
): boolean {
  if (area.extraPincodes.includes(pincode)) return true;
  if (!district) return false;
  const want = district.trim().toLowerCase();
  return area.openDistricts.some((d) => d.toLowerCase() === want);
}
