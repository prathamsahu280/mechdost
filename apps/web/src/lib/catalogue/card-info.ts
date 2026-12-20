import { deliveryLine, type CardView } from '@/lib/catalogue/view';
import { formatPrice } from '@/lib/format';
import { productFullName } from '@/lib/product-name';

/**
 * The ⓘ quick-details of one product card, reduced to the strings the popover prints (perf 2026-12-20, spec 16
 * "Lighter shop pages"). A card used to ship the whole popover as a server-rendered element tree (about 4.5 KB of
 * HTML plus 3.3 KB of flight payload per card, twice per page for 24 cards); now only these facts cross the
 * server→client boundary and the popover is built in the browser the first time it is asked for. Keep it slim:
 * `test/card-info.test.ts` guards the key set and a byte budget.
 */
export interface CardInfo {
  /** DOM id, `info-<scope>-<slug>`. */
  id: string;
  /** Product slug, for the click event name. */
  slug: string;
  /** Accessible name of the ⓘ button ("More details about …"). */
  buttonLabel: string;
  /** Product name with brand, the popover's heading. */
  title: string;
  /** Formatted price, when the product has one. */
  price: string | null;
  /** Term and value pairs (specification, compatibility, part reference); unknown facts are left out. */
  rows: [term: string, value: string][];
  highlights: string[];
  /** The delivery sentence, when the source knows one. */
  delivery: string | null;
  /** Path of the product page, already locale-prefixed. */
  href: string;
}

/** The words that are the same on every card (heading, close, fitment note, link): one set per card, short. */
export interface CardInfoWords {
  heading: string;
  close: string;
  highlights: string;
  fitNote: string;
  openProduct: string;
}

export interface CardInfoTexts {
  info: (name: string) => string;
  specification: string;
  compatibility: string;
  sku: string;
  delivery: (d: NonNullable<ReturnType<typeof deliveryLine>>) => string;
  localeHref: (path: string) => string;
}

export function cardInfo(product: CardView, scope: string, x: CardInfoTexts): CardInfo {
  const delivery = deliveryLine(product);
  const rows: CardInfo['rows'] = [];
  if (product.spec) rows.push([x.specification, product.spec]);
  if (product.compatibility) rows.push([x.compatibility, product.compatibility]);
  if (product.sku) rows.push([x.sku, product.sku]);
  return {
    id: `info-${scope}-${product.slug}`,
    slug: product.slug,
    buttonLabel: x.info(product.name),
    title: productFullName(product.brand, product.name),
    price: product.price ? formatPrice(product.price.pricePaise) : null,
    rows,
    highlights: product.highlights,
    delivery: delivery ? x.delivery(delivery) : null,
    href: x.localeHref(`/shop/${product.slug}`),
  };
}
