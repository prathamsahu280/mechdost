import { offerOverScript } from '@/lib/offer-over';

/**
 * Stands right before a block that promises an offer with an end (Server Component, no page JS): a copy of the page made before
 * the end does not show the offer after it. The script is inside plain HTML, so it runs while the page is read and React does
 * not touch it when the visitor comes here from another page (`FirstOrderOfferWatch` checks then).
 */
export function OfferEndGuard({ endsAt }: { endsAt: string | null }) {
  if (endsAt === null) return null;
  return <div hidden dangerouslySetInnerHTML={{ __html: `<script>${offerOverScript(endsAt)}</script>` }} />;
}
