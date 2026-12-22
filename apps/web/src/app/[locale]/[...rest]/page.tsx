import { notFound } from 'next/navigation';

// Without it the tab title turned into the home page's once the page hydrated (found 2026-12-22).
export { generateMetadata } from '../not-found';

/** Unknown paths under a locale render the localised not-found page (next-intl pattern). */
export default function CatchAll() {
  notFound();
}
