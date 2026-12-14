import { compactAlnum } from '@mechdost/shared/search';
import type { PartPhotoReader, PhotoRead } from './photo-read';
import type { AssistantData, ProductHit } from './tools';

/**
 * From what the model read to what the catalogue says (founder 2026-12-14; spec 18 "Photo lookup", research B1 guards).
 * CODE decides, in three tiers; the model's words never reach the customer:
 * - exact: a printed number that also appears in the photo's legible text is a part number or SKU of exactly one live
 *   product, the confidence is at least 0.5, and a brand the model read agrees with the product's brand;
 * - similar: up to three products of the brand read whose words match the part type and size or grade (or a number that
 *   matched but is ambiguous or disagrees on brand): shown with "please check the label";
 * - none: nothing to show; the customer is asked for a clearer photo or the typed number.
 * A photo that is not an auto part never searches the catalogue (`not_part`).
 */
export type PhotoMatch =
  | { tier: 'exact'; product: ProductHit; number: string }
  | { tier: 'similar'; products: ProductHit[] }
  | { tier: 'none' }
  | { tier: 'not_part' };

/** Confidence under which a number match is shown as "similar", never as the exact part. */
export const EXACT_MIN_CONFIDENCE = 0.5;
const SIMILAR_MAX = 3;

/** A number counts only if it has 4 to 40 letters or digits and really appears in the lines the model says it read. */
export function verifiedNumbers(read: PhotoRead): string[] {
  const haystack = compactAlnum(read.legibleText.join(' '));
  const seen = new Set<string>();
  for (const raw of read.partNumbers) {
    const n = compactAlnum(raw);
    if (n.length >= 4 && n.length <= 40 && haystack.includes(n)) seen.add(n);
  }
  return [...seen].slice(0, 5);
}

const brandKey = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** True when the brand read and the product's brand are the same name (one contains the other: "Tata Green" / "Tata"). */
export function brandsAgree(read: string | null, product: Pick<ProductHit, 'brand' | 'brandSlug'>): boolean {
  if (read === null) return true;
  const a = brandKey(read);
  if (a === '') return true;
  return [product.brand, product.brandSlug ?? ''].some((b) => {
    const k = brandKey(b);
    return k !== '' && (k.includes(a) || a.includes(k));
  });
}

export async function matchPhoto(
  read: PhotoRead,
  data: Pick<AssistantData, 'searchProducts' | 'matchPartNumbers'>,
  ctx: { locale: 'en' | 'hi'; pincode: string | null },
): Promise<PhotoMatch> {
  if (!read.isAutoPart || read.quality === 'no_part') return { tier: 'not_part' };

  const numbers = verifiedNumbers(read);
  let weak: ProductHit[] = [];
  if (numbers.length > 0 && data.matchPartNumbers) {
    const hits = await data.matchPartNumbers({
      numbers,
      skus: read.partNumbers.map((n) => n.toUpperCase()),
      locale: ctx.locale,
      pincode: ctx.pincode,
    });
    const slugs = new Set(hits.map((h) => h.slug));
    const [only] = hits;
    if (slugs.size === 1 && only && brandsAgree(read.brand, only) && read.confidence >= EXACT_MIN_CONFIDENCE)
      return { tier: 'exact', product: only, number: numbers[0] ?? '' };
    // A number matched, but not safely enough: the product(s) are shown to be checked, never as the exact part.
    weak = hits.slice(0, SIMILAR_MAX);
  }

  if (weak.length > 0) return { tier: 'similar', products: weak };

  // No number to stand on: the brand read plus the kind of part and its size or grade, through the normal search.
  if (read.brand !== null && (read.partType !== null || read.sizeOrGrade !== null)) {
    const query = [read.brand, read.partType, read.sizeOrGrade]
      .filter((x): x is string => x !== null)
      .join(' ');
    const found = await data.searchProducts({
      query,
      vehicle: null,
      locale: ctx.locale,
      pincode: ctx.pincode,
    });
    const products = found.filter((h) => brandsAgree(read.brand, h)).slice(0, SIMILAR_MAX);
    if (products.length > 0) return { tier: 'similar', products };
  }
  return { tier: 'none' };
}

/**
 * An exact match from the cheap model's read is confirmed by one independent read of the stronger model (founder
 * 2026-12-14 eval: a battery label "40B20L" was read as "40B20R" with 0.93 confidence and matched another real product).
 * The exact tier needs both reads to quote the same number; any disagreement, failure or spent budget downgrades it to
 * "similar" (the product is still shown, to be checked against the label). An exact that already came from the stronger
 * model (it was asked because the first read was unsure) stands. Returns the match and the micro-paise spent confirming.
 */
export async function confirmExact(
  match: PhotoMatch,
  state: { model: 'fast' | 'strong'; image: Buffer },
  deps: { read: PartPhotoReader; mayRead: () => Promise<boolean>; onError?: (err: unknown) => void },
): Promise<{ match: PhotoMatch; model: 'fast' | 'strong'; costMicroPaise: number }> {
  if (match.tier !== 'exact' || state.model === 'strong')
    return { match, model: state.model, costMicroPaise: 0 };
  const downgrade: PhotoMatch = { tier: 'similar', products: [match.product] };
  if (!(await deps.mayRead())) return { match: downgrade, model: state.model, costMicroPaise: 0 };
  try {
    const second = await deps.read(state.image, 'strong');
    const agrees =
      second.read.isAutoPart &&
      verifiedNumbers(second.read).some((n) => n === compactAlnum(match.number)) &&
      brandsAgree(second.read.brand, match.product);
    return { match: agrees ? match : downgrade, model: 'strong', costMicroPaise: second.costMicroPaise };
  } catch (err) {
    deps.onError?.(err);
    return { match: downgrade, model: state.model, costMicroPaise: 0 };
  }
}
