import type { Locator } from '@playwright/test';

/**
 * Opens the "Other shops" list of an order card when it is closed. The routing card shows the top suggestion first
 * (spec 08 "Admin shell"); every other shop is one button away. Waits for the card's shop buttons to render first.
 */
export async function openOtherShops(card: Locator): Promise<void> {
  const more = card.getByRole('button', { name: /^Other shops/ });
  const any = card.getByRole('button', { name: /^Route to / });
  await any.or(more).first().waitFor();
  if (await more.isVisible()) await more.click();
}

/** Routes an order card to a shop by name, opening "Other shops" first when the shop is not the top suggestion. */
export async function routeTo(card: Locator, shop: string): Promise<void> {
  const button = card.getByRole('button', { name: `Route to ${shop}` });
  await card
    .getByRole('button', { name: /^(Route to |Other shops)/ })
    .first()
    .waitFor();
  if (!(await button.isVisible())) await openOtherShops(card);
  await button.click();
}
