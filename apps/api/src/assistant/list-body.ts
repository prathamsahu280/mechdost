import type { ReplyStyle } from '@mechdost/shared/assistant';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { brandDisplayName } from './search-words';

type CategoryKey = keyof typeof en.categories;
/** Shop category slugs that have a name in the locale files (`categories.<key>`). */
const CATEGORY_KEYS: Readonly<Record<string, CategoryKey>> = {
  tyres: 'tyres',
  lubricants: 'lubricants',
  batteries: 'batteries',
  bearings: 'bearings',
  filters: 'filters',
};

/** A shop category's name in the reply's language (Hinglish uses the English names), or null for a slug we do not name. */
export function categoryLabel(style: ReplyStyle, slug: string | null | undefined): string | null {
  const key = slug ? CATEGORY_KEYS[slug] : undefined;
  return key ? (style === 'hi' ? hi : en).categories[key] : null;
}

/** The catalogue search returns at most this many products (`data.ts`), so this many found may not be all of them. */
const SEARCH_STOPS_AT = 5;

type BodyKey = 'both' | 'category' | 'brand' | 'generic';

/**
 * The sentence above a WhatsApp product list when the model gave us no text (its answer was cut off, founder
 * 2026-12-09: the list said only "Matching products:"). Built from what we know: the brand and category the person
 * named and how many products are listed. Texts in the locale files (`assistant.srv_wa_list_body_*`); brand names stay
 * Latin, category names are localised, Hinglish uses the English category names in lower case.
 */
export function productListBody(
  style: ReplyStyle,
  facts: { brand: string | null; category: string | null; count: number },
): string {
  // The search stops at five: five found is not "the 5 we have".
  if (facts.count >= SEARCH_STOPS_AT)
    return style === 'hinglish'
      ? en.assistant.srv_found_products_hinglish
      : (style === 'hi' ? hi : en).assistant.srv_found_products;
  const brand = brandDisplayName(facts.brand);
  const key = facts.category ? CATEGORY_KEYS[facts.category] : undefined;
  const names = (style === 'hi' ? hi : en).categories;
  const category = key ? (style === 'hi' ? names[key] : names[key].toLowerCase()) : null;
  const which: BodyKey = brand && category ? 'both' : category ? 'category' : brand ? 'brand' : 'generic';
  const template =
    style === 'hinglish'
      ? en.assistant[`srv_wa_list_body_${which}_hinglish`]
      : (style === 'hi' ? hi : en).assistant[`srv_wa_list_body_${which}`];
  const button =
    style === 'hinglish'
      ? en.assistant.srv_wa_list_button_hinglish
      : (style === 'hi' ? hi : en).assistant.srv_wa_list_button;
  return template
    .replace('{count}', String(facts.count))
    .replace('{brand}', brand ?? '')
    .replace('{category}', category ?? '')
    .replace('{button}', button)
    .replace(/ {2,}/gu, ' ');
}
