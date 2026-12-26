/**
 * The places of the running first order offer besides the home page (founder 2026-12-25: "make the offer properly branded on the shop
 * or the cart page too"), each with an on/off in Admin -> Settings, Catalogue. The home block has its switch in Home layout.
 */
export const OFFER_SPOTS = {
  /** The band on the shop, category and search pages, and the line near the price of a product. */
  shop: 'catalogue.offer_on_shop_pages',
  /** The card with the progress to the minimum, and the offer's line in the cart's total. */
  cart: 'catalogue.offer_in_cart',
} as const;
export type OfferSpot = keyof typeof OFFER_SPOTS;
export type OfferSpots = Record<OfferSpot, boolean>;
export const ALL_OFFER_SPOTS: OfferSpots = { shop: true, cart: true };

export const isOfferSpotKey = (key: string): boolean =>
  (Object.values(OFFER_SPOTS) as string[]).includes(key);
