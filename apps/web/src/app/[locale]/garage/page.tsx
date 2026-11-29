import { Suspense } from 'react';
import { GaragePage } from '@/components/garage/garage-page';

/** My Garage (spec 01): the full-screen garage. The layout supplies the fonts, look and message bundles. */
export default function Page() {
  return (
    // useSearchParams (?vehicle=) needs a Suspense boundary on a statically built page.
    <Suspense fallback={<div className="min-h-dvh" aria-hidden="true" />}>
      <GaragePage />
    </Suspense>
  );
}
