/**
 * Proposal copy (en + hi), kept in one file while this is a demo-only prototype. If an option is chosen, these move to
 * the locale files (hard rule 10) with the rest of the admin texts.
 */
interface Pair {
  en: string;
  hi: string;
}

const GROUPS: Record<string, Pair> = {
  today: { en: 'Today', hi: 'आज' },
  a_orders: { en: 'Orders & routing', hi: 'ऑर्डर और रूटिंग' },
  a_roadside: { en: 'Roadside', hi: 'रोडसाइड' },
  a_partners: { en: 'Partners', hi: 'पार्टनर' },
  a_customers: { en: 'Customers & support', hi: 'ग्राहक और सहायता' },
  a_catalogue: { en: 'Catalogue & prices', hi: 'कैटलॉग और कीमतें' },
  a_money: { en: 'Money', hi: 'पैसा' },
  a_content: { en: 'Content', hi: 'कंटेंट' },
  a_analytics: { en: 'Analytics', hi: 'एनालिटिक्स' },
  a_system: { en: 'Settings & system', hi: 'सेटिंग और सिस्टम' },
  a_me: { en: 'Me', hi: 'मेरा खाता' },
  b_home: { en: 'Home', hi: 'होम' },
  b_operate: { en: 'Operate', hi: 'संचालन' },
  b_people: { en: 'Partners & people', hi: 'पार्टनर और लोग' },
  b_catalogue: { en: 'Catalogue & offers', hi: 'कैटलॉग और ऑफ़र' },
  b_storefront: { en: 'Storefront & messages', hi: 'स्टोर और संदेश' },
  b_money: { en: 'Money & insight', hi: 'पैसा और जानकारी' },
  b_system: { en: 'System', hi: 'सिस्टम' },
};

const UI: Record<string, Pair> = {
  filterLabel: { en: 'Filter this list', hi: 'इस सूची को छाँटें' },
  filterPlaceholder: { en: 'Filter by name, code or phone', hi: 'नाम, कोड या फ़ोन से छाँटें' },
  clearAll: { en: 'Clear all', hi: 'सब हटाएँ' },
  showing: { en: 'Showing', hi: 'दिख रहे' },
  of: { en: 'of', hi: 'में से' },
  noMatch: {
    en: 'Nothing here matches. Clear the filter to see everything.',
    hi: 'यहाँ कुछ नहीं मिला। सब देखने के लिए फ़िल्टर हटाएँ।',
  },
  otherShops: { en: 'Other shops', hi: 'दूसरी दुकानें' },
  compact: { en: 'Compact', hi: 'सघन' },
  details: { en: 'Details', hi: 'विवरण' },
  showMore: { en: 'Show all', hi: 'सब दिखाएँ' },
  home: { en: 'Home', hi: 'होम' },
  todayTitle: { en: 'Today', hi: 'आज' },
  waiting: { en: 'waiting', hi: 'प्रतीक्षा में' },
  commandCentre: { en: 'Command centre', hi: 'कमांड सेंटर' },
  search: { en: 'Search or jump to…', hi: 'खोजें या सीधे जाएँ…' },
  searchShort: { en: 'Search', hi: 'खोजें' },
  menu: { en: 'Menu', hi: 'मेनू' },
  close: { en: 'Close', hi: 'बंद करें' },
  more: { en: 'More', hi: 'और' },
  needsAttention: { en: 'Needs attention', hi: 'ध्यान चाहिए' },
  inProgress: { en: 'In progress', hi: 'चल रहा है' },
  allClear: { en: 'Everything is clear', hi: 'सब कुछ साफ़ है' },
  allClearBody: {
    en: 'No queue is waiting for you. Order routing is the next place to look.',
    hi: 'कोई कतार आपका इंतज़ार नहीं कर रही। अगला देखें: ऑर्डर रूटिंग।',
  },
  open: { en: 'Open', hi: 'खोलें' },
  oldest: { en: 'oldest', hi: 'सबसे पुराना' },
  workFeed: { en: 'Waiting for you, oldest first', hi: 'आपके इंतज़ार में, सबसे पुराना पहले' },
  workspaces: { en: 'Workspaces', hi: 'वर्कस्पेस' },
  onThisPage: { en: 'On this page', hi: 'इस पेज पर' },
  viewSite: { en: 'View site', hi: 'साइट देखें' },
  demoSwitch: { en: 'Admin layout (demo)', hi: 'एडमिन लेआउट (डेमो)' },
  optOff: { en: 'Today', hi: 'आज वाला' },
  optA: { en: 'Option A', hi: 'विकल्प A' },
  optB: { en: 'Option B', hi: 'विकल्प B' },
  addSample: { en: 'Add sample queue', hi: 'नमूना कतार जोड़ें' },
  area_sell: { en: 'Selling', hi: 'बिक्री' },
  area_people: { en: 'Partners & service', hi: 'पार्टनर और सेवा' },
  area_talk: { en: 'Messages & support', hi: 'संदेश और सहायता' },
  area_platform: { en: 'Platform', hi: 'प्लेटफ़ॉर्म' },
  pages: { en: 'Pages', hi: 'पेज' },
  settingsJump: { en: 'Settings', hi: 'सेटिंग' },
  noResults: { en: 'Nothing matches.', hi: 'कुछ नहीं मिला।' },
  orderValue: { en: 'Order value', hi: 'ऑर्डर का मूल्य' },
  quick: { en: 'Go to', hi: 'यहाँ जाएँ' },
};

export type IaLocale = 'en' | 'hi';
export const groupLabel = (id: string, l: IaLocale) => GROUPS[id]?.[l] ?? id;
export const ui = (key: string, l: IaLocale) => UI[key]?.[l] ?? key;
