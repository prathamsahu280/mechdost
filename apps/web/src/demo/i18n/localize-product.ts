import type { DemoProduct } from '../catalogue';
import { PRODUCT_HI } from './hi-products';

/** The product with its Hindi text on `/hi` (English returns the input unchanged). Apart from `localize.ts` for the JS budget. */
export function localizeProduct(product: DemoProduct, locale: string): DemoProduct {
  const hi = locale === 'hi' ? PRODUCT_HI[product.slug] : undefined;
  if (!hi) return product;
  return {
    ...product,
    name: hi.name ?? product.name,
    spec: hi.spec,
    compatibility: hi.compatibility,
    highlights: [...hi.highlights],
  };
}
